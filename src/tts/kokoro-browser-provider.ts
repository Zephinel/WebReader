import { pickLocaleText } from '../shared/i18n';
import type {
  KokoroDevicePreference,
  LocalModelStatus,
  LocalModelsConfig,
  SpeechChunk,
  UiLocale,
} from '../shared/types';
import {
  clearCacheApiEntries,
  KOKORO_VOICES_CACHE,
  measureCacheApiBytes,
  TRANSFORMERS_CACHE,
} from './model-cache';
import type { AudioPayload, SynthesizeOptions, TtsProvider } from './provider';

const KOKORO_MODEL_ID = 'onnx-community/Kokoro-82M-v1.1-zh-ONNX';
const KOKORO_VOICE_PATH = `https://huggingface.co/${KOKORO_MODEL_ID}/resolve/main/voices`;
const KOKORO_FP32_ESTIMATED_BYTES = 339_369_442;
const KOKORO_Q8_ESTIMATED_BYTES = 127_356_597;

export { KOKORO_VOICES } from '../shared/catalog';

export interface PcmValidationResult {
  valid: boolean;
  reason?: string;
  samples: Float32Array;
}

/**
 * Validates and sanitizes synthesized Float32 PCM audio.
 * Detects WebGPU FP16/driver NaN or all-zero silence corruption before sending audio to Web Audio.
 */
export function validateAndSanitizePcm(input: Float32Array): PcmValidationResult {
  if (input.length === 0) {
    return { valid: false, reason: 'empty', samples: input };
  }

  let nonFinite = 0;
  let maxAbs = 0;
  const out = new Float32Array(input.length);

  for (let i = 0; i < input.length; i += 1) {
    const v = input[i] ?? 0;
    if (!Number.isFinite(v)) {
      nonFinite += 1;
      out[i] = 0;
      continue;
    }
    const clamped = v > 1 ? 1 : v < -1 ? -1 : v;
    const abs = Math.abs(clamped);
    if (abs > maxAbs) maxAbs = abs;
    out[i] = clamped;
  }

  if (nonFinite / input.length > 0.05) {
    return { valid: false, reason: 'nan-corrupted', samples: out };
  }
  if (maxAbs < 1e-4) {
    return { valid: false, reason: 'silent', samples: out };
  }
  return { valid: true, samples: out };
}

type KokoroInstance = Awaited<
  ReturnType<(typeof import('@uzen/kokoro-js'))['KokoroTTS']['from_pretrained']>
>;

interface TransformersProgressEvent {
  status?: string;
  file?: string;
  loaded?: number;
  total?: number;
  progress?: number;
}

async function detectWebGpuAvailable(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {
    gpu?: { requestAdapter(): Promise<unknown | null> };
  };
  if (!nav.gpu?.requestAdapter) return false;
  try {
    const adapter = await nav.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

/**
 * Browser on-device mixed Chinese-English TTS powered by `@uzen/kokoro-js`
 * (`onnx-community/Kokoro-82M-v1.1-zh-ONNX`, WebGPU FP32 with WASM Q8 fallback) (D-4).
 *
 * - Uses `fp32` on WebGPU (recommended by `@uzen/kokoro-js`). This avoids WebGPU `fp16` iSTFT
 *   `atan2` underflow into `NaN`/silence.
 * - Automatically validates PCM output and falls back to `wasm` (`q8`) if a GPU driver
 *   produces `NaN` or silent waveforms.
 * - ONNX Runtime WASM binaries are loaded from local extension assets (`/ort/`) to
 *   satisfy Chrome MV3 CSP (`script-src 'self' 'wasm-unsafe-eval'`).
 */
export class KokoroBrowserProvider implements TtsProvider {
  readonly id = 'kokoro' as const;
  readonly label = '离线双语 (Kokoro)';
  readonly mode = 'audio' as const;

  private getConfig: () => LocalModelsConfig;
  private ortBaseUrl?: string;
  private tts: KokoroInstance | null = null;
  private activeBackend: 'webgpu-fp32' | 'wasm-q8' | undefined;
  private loadedDevicePref: KokoroDevicePreference | null = null;
  private forceWasmFallback = false;
  private loadPromise: Promise<KokoroInstance> | null = null;
  private downloadPromise: Promise<LocalModelStatus> | null = null;
  private cachedMetrics: { key: string; bytes: number; hasTargetWeight: boolean } | null = null;
  private currentStatus: LocalModelStatus = {
    id: 'kokoro',
    label: 'Kokoro-82M-v1.1-zh（中英混排）',
    status: 'not-downloaded',
    progress: 0,
    cachedBytes: 0,
    estimatedBytes: KOKORO_FP32_ESTIMATED_BYTES,
    backend: undefined,
    errorMessage: null,
  };

  constructor(
    getConfig: () => LocalModelsConfig,
    options?: { ortBaseUrl?: string },
  ) {
    this.getConfig = getConfig;
    this.ortBaseUrl = options?.ortBaseUrl;
  }

  private async resolveTargetVariant(): Promise<{
    useWebGpu: boolean;
    targetFileFragment: string;
    estimatedBytes: number;
  }> {
    const pref = this.getConfig().kokoroDevice;
    const useWebGpu =
      !this.forceWasmFallback && pref !== 'wasm' && (await detectWebGpuAvailable());
    return useWebGpu
      ? {
          useWebGpu: true,
          targetFileFragment: 'Kokoro-82M-v1.1-zh-ONNX/resolve/main/onnx/model.onnx',
          estimatedBytes: KOKORO_FP32_ESTIMATED_BYTES,
        }
      : {
          useWebGpu: false,
          targetFileFragment: 'Kokoro-82M-v1.1-zh-ONNX/resolve/main/onnx/model_quantized.onnx',
          estimatedBytes: KOKORO_Q8_ESTIMATED_BYTES,
        };
  }

  private async measureCachedBytes(force = false): Promise<{
    bytes: number;
    hasTargetWeight: boolean;
    estimatedBytes: number;
  }> {
    const target = await this.resolveTargetVariant();
    if (!force && this.cachedMetrics && this.cachedMetrics.key === target.targetFileFragment) {
      return {
        bytes: this.cachedMetrics.bytes,
        hasTargetWeight: this.cachedMetrics.hasTargetWeight,
        estimatedBytes: target.estimatedBytes,
      };
    }
    const [tf, voices] = await Promise.all([
      measureCacheApiBytes(
        TRANSFORMERS_CACHE,
        'Kokoro-82M-v1.1-zh-ONNX',
        target.targetFileFragment,
      ),
      measureCacheApiBytes(KOKORO_VOICES_CACHE),
    ]);
    const bytes = tf.bytes + voices.bytes;
    this.cachedMetrics = {
      key: target.targetFileFragment,
      bytes,
      hasTargetWeight: tf.hasRequiredFragment,
    };
    return {
      bytes,
      hasTargetWeight: tf.hasRequiredFragment,
      estimatedBytes: target.estimatedBytes,
    };
  }

  async isReady(): Promise<boolean> {
    const pref = this.getConfig().kokoroDevice;
    if (this.tts && this.loadedDevicePref === pref) return true;
    const { hasTargetWeight } = await this.measureCachedBytes();
    return hasTargetWeight;
  }

  async getModelStatus(): Promise<LocalModelStatus> {
    if (this.currentStatus.status === 'downloading') {
      return { ...this.currentStatus };
    }
    const { bytes, hasTargetWeight, estimatedBytes } = await this.measureCachedBytes();
    const pref = this.getConfig().kokoroDevice;
    const ready = (Boolean(this.tts) && this.loadedDevicePref === pref) || hasTargetWeight;
    this.currentStatus = {
      ...this.currentStatus,
      status: ready ? 'ready' : this.currentStatus.status === 'error' ? 'error' : 'not-downloaded',
      progress: ready ? 1 : 0,
      cachedBytes: bytes,
      estimatedBytes,
      backend: this.activeBackend ?? (ready ? (estimatedBytes > 200_000_000 ? 'webgpu-fp32' : 'wasm-q8') : undefined),
    };
    return { ...this.currentStatus };
  }

  private async loadRuntime(
    devicePref: KokoroDevicePreference,
    onProgress: ((fraction: number) => void) | undefined,
    locale: UiLocale,
  ): Promise<KokoroInstance> {
    if (this.tts && this.loadedDevicePref === devicePref) {
      return this.tts;
    }
    if (this.tts && this.loadedDevicePref !== devicePref) {
      await this.dispose();
    }
    if (this.loadPromise) return this.loadPromise;

    this.loadPromise = (async () => {
      const [{ KokoroTTS, env }, { env: transformersEnv, LogLevel }] = await Promise.all([
        import('@uzen/kokoro-js'),
        import('@huggingface/transformers'),
      ]);
      // Suppress benign upstream `logger.warn` noise (e.g. `style_text_to_speech_2` fallback
      // and Cache API skipping `chrome-extension://` ORT assets) so chrome://extensions stays clean.
      transformersEnv.logLevel = LogLevel.ERROR;
      env.allowLocalModels = false;

      const ortBase =
        this.ortBaseUrl ??
        (typeof chrome !== 'undefined' && chrome.runtime?.getURL
          ? chrome.runtime.getURL('/ort/')
          : undefined);
      if (ortBase) {
        // Override Transformers.js default CDN wasmPaths with extension-bundled ORT files.
        env.wasmPaths = {
          mjs: `${ortBase}ort-wasm-simd-threaded.asyncify.mjs`,
          wasm: `${ortBase}ort-wasm-simd-threaded.asyncify.wasm`,
        } as unknown as string;
      }

      const fileTotals = new Map<string, { loaded: number; total: number }>();
      let lastEmit = 0;

      const handleProgress = (info: TransformersProgressEvent) => {
        if (!onProgress) return;
        const file = info.file || 'model';
        if (typeof info.loaded === 'number' && typeof info.total === 'number' && info.total > 0) {
          fileTotals.set(file, { loaded: info.loaded, total: info.total });
        } else if (info.status === 'done') {
          const prev = fileTotals.get(file);
          if (prev) fileTotals.set(file, { loaded: prev.total, total: prev.total });
        }

        const now = Date.now();
        if (now - lastEmit < 100 && info.status !== 'done') return;
        lastEmit = now;

        let loadedSum = 0;
        let totalSum = 0;
        for (const item of fileTotals.values()) {
          loadedSum += item.loaded;
          totalSum += item.total;
        }
        if (totalSum > 0) {
          onProgress(Math.min(0.98, loadedSum / totalSum));
        }
      };

      const webgpuAvailable =
        !this.forceWasmFallback && devicePref !== 'wasm' && (await detectWebGpuAvailable());

      const attempts: Array<{
        device: 'webgpu' | 'wasm';
        dtype: 'fp32' | 'q8';
        label: 'webgpu-fp32' | 'wasm-q8';
      }> = webgpuAvailable
        ? [
            { device: 'webgpu', dtype: 'fp32', label: 'webgpu-fp32' },
            { device: 'wasm', dtype: 'q8', label: 'wasm-q8' },
          ]
        : [{ device: 'wasm', dtype: 'q8', label: 'wasm-q8' }];

      let lastError: unknown;
      for (const attempt of attempts) {
        try {
          this.currentStatus = {
            ...this.currentStatus,
            estimatedBytes:
              attempt.dtype === 'fp32' ? KOKORO_FP32_ESTIMATED_BYTES : KOKORO_Q8_ESTIMATED_BYTES,
          };
          const instance = await KokoroTTS.from_pretrained(KOKORO_MODEL_ID, {
            device: attempt.device,
            dtype: attempt.dtype,
            voicePath: KOKORO_VOICE_PATH,
            progress_callback: handleProgress as unknown as Parameters<
              typeof KokoroTTS.from_pretrained
            >[1] extends { progress_callback?: infer P }
              ? P
              : never,
          });
          this.tts = instance;
          this.activeBackend = attempt.label;
          this.loadedDevicePref = devicePref;
          return instance;
        } catch (err) {
          lastError = err;
          console.warn(`[WebReader] Kokoro init failed on ${attempt.label}:`, err);
        }
      }

      throw lastError instanceof Error
        ? lastError
        : new Error(pickLocaleText(locale, 'Kokoro 初始化失败', 'Kokoro failed to initialize'));
    })().finally(() => {
      this.loadPromise = null;
    });

    return this.loadPromise;
  }

  async downloadModel(
    onStatus?: (status: LocalModelStatus) => void,
    locale: UiLocale = 'zh',
  ): Promise<LocalModelStatus> {
    if (this.downloadPromise) return this.downloadPromise;

    this.downloadPromise = (async () => {
      const emit = (patch: Partial<LocalModelStatus>) => {
        this.currentStatus = { ...this.currentStatus, ...patch };
        onStatus?.({ ...this.currentStatus });
      };

      emit({ status: 'downloading', progress: 0.01, errorMessage: null });

      try {
        await this.loadRuntime(
          this.getConfig().kokoroDevice,
          (fraction) => {
            emit({ status: 'downloading', progress: Math.max(0.01, fraction) });
          },
          locale,
        );

        // Pre-warm the selected voice + English fallback voice into `kokoro-voices` cache.
        const selectedVoice = this.getConfig().kokoroVoice || 'zf_001';
        const voicesToWarm = Array.from(new Set([selectedVoice, 'af_maple']));
        if (typeof caches !== 'undefined') {
          const cache = await caches.open(KOKORO_VOICES_CACHE).catch(() => null);
          for (const voice of voicesToWarm) {
            const url = `${KOKORO_VOICE_PATH}/${voice}.bin`;
            if (cache && !(await cache.match(url))) {
              const res = await fetch(url);
              if (res.ok) {
                await cache.put(url, res);
              }
            }
          }
        }

        const { bytes, estimatedBytes } = await this.measureCachedBytes(true);
        emit({
          status: 'ready',
          progress: 1,
          cachedBytes: bytes,
          estimatedBytes,
          backend: this.activeBackend,
          errorMessage: null,
        });
        return { ...this.currentStatus };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const { bytes, estimatedBytes } = await this.measureCachedBytes(true);
        emit({
          status: 'error',
          progress: 0,
          cachedBytes: bytes,
          estimatedBytes,
          errorMessage: message,
        });
        return { ...this.currentStatus };
      } finally {
        this.downloadPromise = null;
      }
    })();

    return this.downloadPromise;
  }

  async clearModelCache(): Promise<LocalModelStatus> {
    await this.dispose();
    this.forceWasmFallback = false;
    this.cachedMetrics = null;
    await Promise.all([
      clearCacheApiEntries(TRANSFORMERS_CACHE, 'Kokoro-82M-v1.1-zh-ONNX'),
      clearCacheApiEntries(KOKORO_VOICES_CACHE),
    ]);
    this.activeBackend = undefined;
    const target = await this.resolveTargetVariant();
    this.currentStatus = {
      ...this.currentStatus,
      status: 'not-downloaded',
      progress: 0,
      cachedBytes: 0,
      estimatedBytes: target.estimatedBytes,
      backend: undefined,
      errorMessage: null,
    };
    return { ...this.currentStatus };
  }

  private async runGenerate(
    tts: KokoroInstance,
    chunk: SpeechChunk,
    opts: SynthesizeOptions,
  ): Promise<{ samples: Float32Array; sampleRate: number }> {
    const preferredVoice = opts.voice || this.getConfig().kokoroVoice || 'zf_001';
    const voice =
      chunk.lang === 'en' && !preferredVoice.startsWith('af_') && !preferredVoice.startsWith('bf_')
        ? 'af_maple'
        : preferredVoice;

    const raw = await tts.generate(chunk.text, {
      voice: voice as Parameters<typeof tts.generate>[1] extends { voice?: infer V } ? V : never,
      speed: 1.0,
    });

    const channel = Array.isArray(raw.audio) ? raw.audio[0] : raw.audio;
    if (!channel) {
      throw new Error(
        pickLocaleText(opts.locale ?? 'zh', 'Kokoro 返回了空音频数据', 'Kokoro returned empty audio'),
      );
    }
    return { samples: channel, sampleRate: raw.sampling_rate };
  }

  async synthesize(chunk: SpeechChunk, opts: SynthesizeOptions): Promise<AudioPayload> {
    if (opts.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const locale = opts.locale ?? 'zh';
    const pref = this.getConfig().kokoroDevice;
    let tts = await this.loadRuntime(pref, undefined, locale);
    if (opts.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    let generated = await this.runGenerate(tts, chunk, opts);
    if (opts.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    let checked = validateAndSanitizePcm(generated.samples);

    // If WebGPU driver produced NaN or silence, automatically fall back to WASM Q8 and retry once.
    if (!checked.valid && this.activeBackend === 'webgpu-fp32' && pref !== 'webgpu') {
      console.warn(
        `[WebReader] Kokoro WebGPU output invalid (${checked.reason}); falling back to WASM Q8.`,
      );
      this.forceWasmFallback = true;
      await this.dispose();
      tts = await this.loadRuntime('wasm', undefined, locale);
      if (opts.signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      generated = await this.runGenerate(tts, chunk, opts);
      checked = validateAndSanitizePcm(generated.samples);
    }

    if (!checked.valid) {
      const reasonMapZh: Record<string, string> = {
        empty: '音频为空',
        silent: '输出无声',
        'nan-corrupted': '数据异常',
      };
      const reasonMapEn: Record<string, string> = {
        empty: 'empty audio',
        silent: 'silent output',
        'nan-corrupted': 'corrupted waveform',
      };
      const reasonLabel =
        locale === 'en'
          ? ((checked.reason && reasonMapEn[checked.reason]) || 'invalid output')
          : ((checked.reason && reasonMapZh[checked.reason]) || '输出异常');
      throw new Error(
        pickLocaleText(
          locale,
          `Kokoro 音频合成异常（${reasonLabel}）`,
          `Kokoro audio synthesis error (${reasonLabel})`,
        ),
      );
    }

    return {
      kind: 'pcm',
      samples: checked.samples,
      sampleRate: generated.sampleRate,
    };
  }

  async dispose(): Promise<void> {
    const active = this.tts;
    this.tts = null;
    this.loadPromise = null;
    this.loadedDevicePref = null;
    if (active) {
      try {
        await (active as unknown as { model?: { dispose?: () => Promise<void> } }).model?.dispose?.();
      } catch {
        // Ignore ONNX/WebGPU dispose errors.
      }
    }
  }
}
