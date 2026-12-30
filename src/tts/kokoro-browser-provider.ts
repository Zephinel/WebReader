import type {
  KokoroDevicePreference,
  LocalModelStatus,
  LocalModelsConfig,
  SpeechChunk,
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
const KOKORO_FP16_ESTIMATED_BYTES = 165_000_000;
const KOKORO_Q8_ESTIMATED_BYTES = 128_000_000;

export const KOKORO_VOICES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'zf_001', label: 'zf_001（中文女声·标准）' },
  { id: 'zf_002', label: 'zf_002（中文女声·温和）' },
  { id: 'zf_018', label: 'zf_018（中文女声·明快）' },
  { id: 'zm_009', label: 'zm_009（中文男声·稳重）' },
  { id: 'zm_010', label: 'zm_010（中文男声·自然）' },
  { id: 'af_maple', label: 'af_maple（美式女声）' },
];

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
 * (`onnx-community/Kokoro-82M-v1.1-zh-ONNX`, WebGPU FP16 with WASM Q8 fallback) (D-4).
 *
 * - ONNX Runtime WASM binaries are loaded from local extension assets (`/ort/`) to
 *   satisfy Chrome MV3 CSP (`script-src 'self' 'wasm-unsafe-eval'`).
 * - ONNX weights and voice embeddings download on demand from Hugging Face and persist
 *   in Chrome Cache API (`transformers-cache` + `kokoro-voices`).
 */
export class KokoroBrowserProvider implements TtsProvider {
  readonly id = 'kokoro' as const;
  readonly label = 'Kokoro-82M-v1.1-zh 端侧中英';
  readonly mode = 'audio' as const;

  private getConfig: () => LocalModelsConfig;
  private tts: KokoroInstance | null = null;
  private activeBackend: string | undefined;
  private loadPromise: Promise<KokoroInstance> | null = null;
  private downloadPromise: Promise<LocalModelStatus> | null = null;
  private currentStatus: LocalModelStatus = {
    id: 'kokoro',
    label: 'Kokoro-82M-v1.1-zh（中英混排）',
    status: 'not-downloaded',
    progress: 0,
    cachedBytes: 0,
    estimatedBytes: KOKORO_FP16_ESTIMATED_BYTES,
    backend: undefined,
    errorMessage: null,
  };

  constructor(getConfig: () => LocalModelsConfig) {
    this.getConfig = getConfig;
  }

  private async measureCachedBytes(): Promise<{ bytes: number; hasOnnxWeight: boolean }> {
    const [tf, voices] = await Promise.all([
      measureCacheApiBytes(TRANSFORMERS_CACHE, 'Kokoro-82M-v1.1-zh-ONNX'),
      measureCacheApiBytes(KOKORO_VOICES_CACHE),
    ]);
    // ONNX model weight alone is >= 120 MB; checking > 50 MB confirms weights are cached.
    return {
      bytes: tf.bytes + voices.bytes,
      hasOnnxWeight: tf.bytes > 50_000_000,
    };
  }

  async isReady(): Promise<boolean> {
    if (this.tts) return true;
    const { hasOnnxWeight } = await this.measureCachedBytes();
    return hasOnnxWeight;
  }

  async getModelStatus(): Promise<LocalModelStatus> {
    if (this.currentStatus.status === 'downloading') {
      return { ...this.currentStatus };
    }
    const { bytes, hasOnnxWeight } = await this.measureCachedBytes();
    const ready = Boolean(this.tts) || hasOnnxWeight;
    this.currentStatus = {
      ...this.currentStatus,
      status: ready ? 'ready' : this.currentStatus.status === 'error' ? 'error' : 'not-downloaded',
      progress: ready ? 1 : 0,
      cachedBytes: bytes,
      backend: this.activeBackend ?? this.currentStatus.backend,
    };
    return { ...this.currentStatus };
  }

  private async loadRuntime(
    devicePref: KokoroDevicePreference,
    onProgress?: (fraction: number) => void,
  ): Promise<KokoroInstance> {
    if (this.tts) return this.tts;
    if (this.loadPromise) return this.loadPromise;

    this.loadPromise = (async () => {
      const { KokoroTTS, env } = await import('@uzen/kokoro-js');
      env.allowLocalModels = false;

      if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
        const ortBase = chrome.runtime.getURL('/ort/');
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
        devicePref !== 'wasm' && (await detectWebGpuAvailable());

      const attempts: Array<{ device: 'webgpu' | 'wasm'; dtype: 'fp16' | 'q8'; label: string }> =
        webgpuAvailable
          ? [
              { device: 'webgpu', dtype: 'fp16', label: 'webgpu-fp16' },
              { device: 'wasm', dtype: 'q8', label: 'wasm-q8' },
            ]
          : [{ device: 'wasm', dtype: 'q8', label: 'wasm-q8' }];

      let lastError: unknown;
      for (const attempt of attempts) {
        try {
          this.currentStatus = {
            ...this.currentStatus,
            estimatedBytes:
              attempt.dtype === 'fp16' ? KOKORO_FP16_ESTIMATED_BYTES : KOKORO_Q8_ESTIMATED_BYTES,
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
          return instance;
        } catch (err) {
          lastError = err;
          console.warn(`[WebReader] Kokoro init failed on ${attempt.label}:`, err);
        }
      }

      throw lastError instanceof Error
        ? lastError
        : new Error('Kokoro-82M-v1.1-zh 初始化失败。');
    })().finally(() => {
      this.loadPromise = null;
    });

    return this.loadPromise;
  }

  async downloadModel(onStatus?: (status: LocalModelStatus) => void): Promise<LocalModelStatus> {
    if (this.downloadPromise) return this.downloadPromise;

    this.downloadPromise = (async () => {
      const emit = (patch: Partial<LocalModelStatus>) => {
        this.currentStatus = { ...this.currentStatus, ...patch };
        onStatus?.({ ...this.currentStatus });
      };

      emit({ status: 'downloading', progress: 0.01, errorMessage: null });

      try {
        await this.loadRuntime(this.getConfig().kokoroDevice, (fraction) => {
          emit({ status: 'downloading', progress: Math.max(0.01, fraction) });
        });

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

        const { bytes } = await this.measureCachedBytes();
        emit({
          status: 'ready',
          progress: 1,
          cachedBytes: bytes,
          backend: this.activeBackend,
          errorMessage: null,
        });
        return { ...this.currentStatus };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const { bytes } = await this.measureCachedBytes();
        emit({
          status: 'error',
          progress: 0,
          cachedBytes: bytes,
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
    await Promise.all([
      clearCacheApiEntries(TRANSFORMERS_CACHE, 'Kokoro-82M-v1.1-zh-ONNX'),
      clearCacheApiEntries(KOKORO_VOICES_CACHE),
    ]);
    this.activeBackend = undefined;
    this.currentStatus = {
      ...this.currentStatus,
      status: 'not-downloaded',
      progress: 0,
      cachedBytes: 0,
      backend: undefined,
      errorMessage: null,
    };
    return { ...this.currentStatus };
  }

  async synthesize(chunk: SpeechChunk, opts: SynthesizeOptions): Promise<AudioPayload> {
    if (opts.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const tts = await this.loadRuntime(this.getConfig().kokoroDevice);
    if (opts.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const preferredVoice = opts.voice || this.getConfig().kokoroVoice || 'zf_001';
    // Use an English voice for pure English chunks so the English espeak phonemizer runs.
    const voice =
      chunk.lang === 'en' && !preferredVoice.startsWith('af_') && !preferredVoice.startsWith('bf_')
        ? 'af_maple'
        : preferredVoice;

    // Synthesize at 1.0x; StreamingAudioQueue controls live playbackRate via Web Audio.
    const raw = await tts.generate(chunk.text, {
      voice: voice as Parameters<typeof tts.generate>[1] extends { voice?: infer V } ? V : never,
      speed: 1.0,
    });

    if (opts.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const samples = Array.isArray(raw.audio) ? raw.audio[0] : raw.audio;
    if (!samples || samples.length === 0) {
      throw new Error('Kokoro 返回了空音频数据');
    }

    return {
      kind: 'pcm',
      samples,
      sampleRate: raw.sampling_rate,
    };
  }

  async dispose(): Promise<void> {
    this.tts = null;
    this.loadPromise = null;
  }
}
