import { pickLocaleText } from '../shared/i18n';
import type {
  LocalModelStatus,
  LocalModelsConfig,
  MiliVoiceId,
  SpeechChunk,
  UiLocale,
} from '../shared/types';
import {
  createDefaultModelStore,
  fetchAndCacheBinary,
  type ModelBinaryStore,
} from './model-cache';
import type { AudioPayload, SynthesizeOptions, TtsProvider } from './provider';

const HF_REV = '71f78eee0a7c6c8b4baec279e146149ae69ad8e4';
const HF_BASE = `https://huggingface.co/kevinzhow/mili-tts/resolve/${HF_REV}`;

const YOMI_KEY = 'mili-yomi-zh-q4_1.gguf';
const YOMI_URL = `${HF_BASE}/mili-yomi-zh/mili-yomi-zh-q4_1.gguf`;
const YOMI_BYTES = 1_969_088;

const VOICE_BYTES = 5_054_688;
const ESTIMATED_TOTAL_BYTES = YOMI_BYTES + VOICE_BYTES;

export { MILI_VOICES } from '../shared/catalog';

function voiceKey(voice: MiliVoiceId): string {
  return `mili-tts-zh-${voice}-q8_0.gguf`;
}

function voiceUrl(voice: MiliVoiceId): string {
  return `${HF_BASE}/mili-tts-zh/mili-tts-zh-${voice}-q8_0.gguf`;
}

interface MiliSpeechHandle {
  audio(): Float32Array;
  durations(): Uint32Array;
  free(): void;
}

interface MiliInstance {
  sample_rate(): number;
  hop(): number;
  load_yomi(gguf: Uint8Array): void;
  load_voice(): number;
  read(text: string): string;
  speak(
    symbols: string[],
    tones: Uint8Array,
    model: number,
    speaker: number,
    speed: number,
    pitch: number,
    energy: number,
  ): MiliSpeechHandle;
  free(): void;
}

interface MiliWasmModule {
  default(opts: { module_or_path: string }): Promise<unknown>;
  Mili: new () => MiliInstance;
  reserve(length: number): number;
  wasm_memory(): WebAssembly.Memory;
}

interface MiliSentence {
  symbols: string[];
  tones: number[];
}

function limitPeak(audio: Float32Array): void {
  let peak = 0;
  for (let i = 0; i < audio.length; i += 1) {
    const abs = Math.abs(audio[i] ?? 0);
    if (abs > peak) peak = abs;
  }
  if (peak > 0.99) {
    const scale = 0.99 / peak;
    for (let i = 0; i < audio.length; i += 1) {
      audio[i] = (audio[i] ?? 0) * scale;
    }
  }
}

/**
 * Browser on-device Mandarin Chinese TTS powered by `kevinzhow/mili-tts` (~7 MB GGUF + WASM) (D-4).
 *
 * - WASM engine (`mili_web.js` + `mili_web_bg.wasm`) is packaged locally in extension assets (`public/mili/`)
 *   to comply with Chrome MV3 CSP (`script-src 'self' 'wasm-unsafe-eval'`).
 * - Model weights (`.gguf`) download on demand from Hugging Face and persist in OPFS / Cache API.
 */
export class MiliTtsProvider implements TtsProvider {
  readonly id = 'mili-tts' as const;
  readonly label = '离线中文 (mili-tts)';
  readonly mode = 'audio' as const;

  private getConfig: () => LocalModelsConfig;
  private store: ModelBinaryStore;
  private fetchImpl?: typeof fetch;
  private runtimeUrls?: { jsUrl: string; wasmUrl: string };
  private wasmModule: MiliWasmModule | null = null;
  private mili: MiliInstance | null = null;
  private loadedVoices = new Map<MiliVoiceId, number>();
  private initPromise: Promise<void> | null = null;
  private downloadPromise: Promise<LocalModelStatus> | null = null;
  private currentStatus: LocalModelStatus = {
    id: 'mili-tts',
    label: 'mili-tts（中文极速）',
    status: 'not-downloaded',
    progress: 0,
    cachedBytes: 0,
    estimatedBytes: ESTIMATED_TOTAL_BYTES,
    backend: 'wasm-simd',
    errorMessage: null,
  };

  constructor(
    getConfig: () => LocalModelsConfig,
    options?: {
      store?: ModelBinaryStore;
      fetchImpl?: typeof fetch;
      runtimeUrls?: { jsUrl: string; wasmUrl: string };
    },
  ) {
    this.getConfig = getConfig;
    this.store = options?.store ?? createDefaultModelStore();
    this.fetchImpl = options?.fetchImpl;
    this.runtimeUrls = options?.runtimeUrls;
  }

  private resolveVoice(override?: string): MiliVoiceId {
    const candidate = override || this.getConfig().miliVoice;
    if (candidate === 'suqing' || candidate === 'luchuan' || candidate === 'linxi') {
      return candidate;
    }
    return 'suqing';
  }

  private async measureCachedBytes(): Promise<number> {
    const items = await this.store.list();
    return items
      .filter((item) => item.key.startsWith('mili-'))
      .reduce((sum, item) => sum + item.size, 0);
  }

  async isReady(): Promise<boolean> {
    const voice = this.resolveVoice();
    if (this.mili && this.loadedVoices.has(voice)) return true;
    const [hasYomi, hasVoice] = await Promise.all([
      this.store.has(YOMI_KEY),
      this.store.has(voiceKey(voice)),
    ]);
    return hasYomi && hasVoice;
  }

  async getModelStatus(): Promise<LocalModelStatus> {
    if (this.currentStatus.status === 'downloading') {
      return { ...this.currentStatus };
    }
    const [ready, cachedBytes] = await Promise.all([this.isReady(), this.measureCachedBytes()]);
    this.currentStatus = {
      ...this.currentStatus,
      status: ready ? 'ready' : this.currentStatus.status === 'error' ? 'error' : 'not-downloaded',
      progress: ready ? 1 : 0,
      cachedBytes,
    };
    return { ...this.currentStatus };
  }

  async downloadModel(
    onStatus?: (status: LocalModelStatus) => void,
    locale: UiLocale = 'zh',
  ): Promise<LocalModelStatus> {
    if (this.downloadPromise) {
      return this.downloadPromise;
    }

    const voice = this.resolveVoice();
    this.downloadPromise = (async () => {
      let yomiLoaded = 0;
      let voiceLoaded = 0;

      const emit = (patch: Partial<LocalModelStatus>) => {
        this.currentStatus = { ...this.currentStatus, ...patch };
        onStatus?.({ ...this.currentStatus });
      };

      emit({ status: 'downloading', progress: 0.02, errorMessage: null });

      try {
        await Promise.all([
          fetchAndCacheBinary(this.store, YOMI_KEY, YOMI_URL, {
            expectedBytes: YOMI_BYTES,
            fetchImpl: this.fetchImpl,
            locale,
            onProgress: (p) => {
              yomiLoaded = p.loaded;
              emit({
                status: 'downloading',
                progress: Math.min(0.95, (yomiLoaded + voiceLoaded) / ESTIMATED_TOTAL_BYTES),
              });
            },
          }),
          fetchAndCacheBinary(this.store, voiceKey(voice), voiceUrl(voice), {
            expectedBytes: VOICE_BYTES,
            fetchImpl: this.fetchImpl,
            locale,
            onProgress: (p) => {
              voiceLoaded = p.loaded;
              emit({
                status: 'downloading',
                progress: Math.min(0.95, (yomiLoaded + voiceLoaded) / ESTIMATED_TOTAL_BYTES),
              });
            },
          }),
        ]);

        // Initialize WASM runtime immediately so first synthesis is instant.
        await this.ensureInitialized(voice, locale);
        const cachedBytes = await this.measureCachedBytes();
        emit({
          status: 'ready',
          progress: 1,
          cachedBytes,
          backend: 'wasm-simd',
          errorMessage: null,
        });
        return { ...this.currentStatus };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const cachedBytes = await this.measureCachedBytes();
        emit({
          status: 'error',
          progress: 0,
          cachedBytes,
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
    await this.store.clear('mili-');
    this.currentStatus = {
      ...this.currentStatus,
      status: 'not-downloaded',
      progress: 0,
      cachedBytes: 0,
      errorMessage: null,
    };
    return { ...this.currentStatus };
  }

  private async ensureInitialized(voice: MiliVoiceId, locale: UiLocale): Promise<number> {
    if (!this.mili) {
      if (!this.initPromise) {
        this.initPromise = (async () => {
          const jsUrl =
            this.runtimeUrls?.jsUrl ??
            (typeof chrome !== 'undefined' && chrome.runtime?.getURL
              ? chrome.runtime.getURL('/mili/mili_web.js')
              : '/mili/mili_web.js');
          const wasmUrl =
            this.runtimeUrls?.wasmUrl ??
            (typeof chrome !== 'undefined' && chrome.runtime?.getURL
              ? chrome.runtime.getURL('/mili/mili_web_bg.wasm')
              : '/mili/mili_web_bg.wasm');

          const mod = (await import(/* @vite-ignore */ jsUrl)) as MiliWasmModule;
          await mod.default({ module_or_path: wasmUrl });
          const instance = new mod.Mili();

          const yomiBytes = await fetchAndCacheBinary(this.store, YOMI_KEY, YOMI_URL, {
            expectedBytes: YOMI_BYTES,
            fetchImpl: this.fetchImpl,
            locale,
          });
          instance.load_yomi(yomiBytes);

          this.wasmModule = mod;
          this.mili = instance;
        })().finally(() => {
          this.initPromise = null;
        });
      }
      await this.initPromise;
    }

    const existing = this.loadedVoices.get(voice);
    if (existing !== undefined) return existing;

    if (!this.wasmModule || !this.mili) {
      throw new Error(
        pickLocaleText(locale, 'mili-tts 运行时初始化失败', 'mili-tts runtime failed to initialize'),
      );
    }

    const voiceBytes = await fetchAndCacheBinary(this.store, voiceKey(voice), voiceUrl(voice), {
      expectedBytes: VOICE_BYTES,
      fetchImpl: this.fetchImpl,
      locale,
    });

    const ptr = this.wasmModule.reserve(voiceBytes.byteLength);
    new Uint8Array(this.wasmModule.wasm_memory().buffer, ptr, voiceBytes.byteLength).set(voiceBytes);
    const modelIndex = this.mili.load_voice();
    // Tiny warmup so first real sentence starts without JIT stutter.
    this.mili.speak(['<bos>', 'a', '<eos>'], new Uint8Array([0, 1, 0]), modelIndex, 0, 1, 0, 0).free();
    this.loadedVoices.set(voice, modelIndex);
    return modelIndex;
  }

  async synthesize(chunk: SpeechChunk, opts: SynthesizeOptions): Promise<AudioPayload> {
    const locale = opts.locale ?? 'zh';
    if (opts.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const voice = this.resolveVoice(opts.voice);
    const modelIndex = await this.ensureInitialized(voice, locale);
    if (opts.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (!this.mili) {
      throw new Error(
        pickLocaleText(locale, 'mili-tts 引擎未初始化', 'mili-tts engine is not initialized'),
      );
    }

    const sentences = JSON.parse(this.mili.read(chunk.text)) as MiliSentence[];
    const segments: Float32Array[] = [];
    let totalSamples = 0;

    for (const sentence of sentences) {
      if (opts.signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      if (!sentence.symbols || sentence.symbols.length === 0) continue;
      // Synthesize at 1.0x; StreamingAudioQueue controls live playbackRate via Web Audio.
      const speech = this.mili.speak(
        sentence.symbols,
        Uint8Array.from(sentence.tones),
        modelIndex,
        0,
        1.0,
        0,
        0,
      );
      try {
        const audio = speech.audio();
        if (audio.length > 0) {
          const copy = new Float32Array(audio.length);
          copy.set(audio);
          segments.push(copy);
          totalSamples += copy.length;
        }
      } finally {
        speech.free();
      }
    }

    if (totalSamples === 0) {
      throw new Error(
        pickLocaleText(
          locale,
          'mili-tts 无法朗读该纯外文/符号片段',
          'mili-tts cannot speak this non-Chinese or symbol-only segment',
        ),
      );
    }

    const merged = new Float32Array(totalSamples);
    let offset = 0;
    for (const seg of segments) {
      merged.set(seg, offset);
      offset += seg.length;
    }
    limitPeak(merged);

    return {
      kind: 'pcm',
      samples: merged,
      sampleRate: this.mili.sample_rate(),
    };
  }

  async dispose(): Promise<void> {
    if (this.mili) {
      try {
        this.mili.free();
      } catch {
        // Ignore WASM free error.
      }
      this.mili = null;
    }
    this.loadedVoices.clear();
  }
}
