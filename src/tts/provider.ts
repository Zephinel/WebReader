import type {
  LocalModelStatus,
  SpeechChunk,
  TtsProviderId,
  WebReaderSettings,
} from '../shared/types';

export interface SynthesizeOptions {
  rate: number;
  voice?: string;
  signal: AbortSignal;
}

export type AudioPayload =
  | {
      kind: 'encoded';
      buffer: ArrayBuffer;
      mimeType: string;
    }
  | {
      kind: 'pcm';
      samples: Float32Array;
      sampleRate: number;
    };

export interface DirectSpeechResult {
  kind: 'direct';
}

export type TtsSynthesisOutput = AudioPayload | DirectSpeechResult;

/**
 * Unified TTS Provider contract (D-4).
 * Audio providers return encoded bytes or raw Float32 PCM for Offscreen Web Audio playback;
 * direct providers (such as Web Speech API) play audio natively.
 */
export interface TtsProvider {
  readonly id: TtsProviderId;
  readonly label: string;
  readonly mode: 'audio' | 'direct';
  isReady(): Promise<boolean>;
  synthesize?(chunk: SpeechChunk, opts: SynthesizeOptions): Promise<AudioPayload>;
  speakDirect?(chunk: SpeechChunk, opts: SynthesizeOptions): Promise<DirectSpeechResult>;
  /** Optional lifecycle hooks for downloadable on-device models (Phase 2). */
  getModelStatus?(): Promise<LocalModelStatus>;
  downloadModel?(onStatus?: (status: LocalModelStatus) => void): Promise<LocalModelStatus>;
  clearModelCache?(): Promise<LocalModelStatus>;
  pause?(): void;
  resume?(): void;
  stop?(): void;
  dispose?(): Promise<void>;
}

export interface RouteDecision {
  provider: TtsProvider;
  noticeMessage: string | null;
}

/**
 * Routes each SpeechChunk across local Tier 1 (Sidecar), Tier 2 (on-device
 * `mili-tts` and `Kokoro-82M-v1.1-zh`), Tier 3 (Web Speech API fallback), or
 * explicit opt-in Cloud TTS (D-4, D-10). Never routes to `cloud-tts` in `auto` mode.
 */
export class TtsRouter {
  private providers = new Map<TtsProviderId, TtsProvider>();
  private onAutoDownload?: (provider: TtsProvider) => void;

  constructor(
    providers: TtsProvider[],
    options?: { onAutoDownload?: (provider: TtsProvider) => void },
  ) {
    for (const provider of providers) {
      this.providers.set(provider.id, provider);
    }
    this.onAutoDownload = options?.onAutoDownload;
  }

  get(id: TtsProviderId): TtsProvider | undefined {
    return this.providers.get(id);
  }

  async resolve(chunk: SpeechChunk, settings: WebReaderSettings): Promise<RouteDecision> {
    const fallback = this.providers.get('web-speech');
    if (!fallback) {
      throw new Error('系统语音引擎不可用');
    }

    // Explicit provider selection
    if (settings.routingMode !== 'auto') {
      const selected = this.providers.get(settings.routingMode);
      if (selected && (await selected.isReady())) {
        return { provider: selected, noticeMessage: null };
      }

      // If the user explicitly chose a downloadable on-device model that isn't cached yet,
      // trigger background download while speaking immediately via Web Speech.
      if (selected?.downloadModel) {
        this.onAutoDownload?.(selected);
        return {
          provider: fallback,
          noticeMessage: `正在后台准备 ${selected.label}，先用系统语音朗读，完成后自动切换`,
        };
      }

      return {
        provider: fallback,
        noticeMessage:
          settings.routingMode === 'web-speech'
            ? '当前浏览器不支持系统语音朗读'
            : settings.routingMode === 'sidecar'
              ? '本机加速未连接，已改用系统语音朗读'
              : settings.routingMode === 'cloud-tts'
                ? '云端 TTS 配置不完整（请检查接口地址、模型与 API Key），已改用系统语音朗读'
                : `${selected?.label ?? settings.routingMode} 尚未就绪，已改用系统语音朗读`,
      };
    }

    // Auto routing: Tier 1 Local Sidecar first when enabled
    if (settings.sidecar.enabled) {
      const sidecar = this.providers.get('sidecar');
      if (sidecar && (await sidecar.isReady())) {
        return { provider: sidecar, noticeMessage: null };
      }
    }

    // Tier 2: Built-in on-device routing:
    // - Pure Chinese (`zh`): mili-tts (~7 MB WASM) -> Kokoro-82M-v1.1-zh
    // - Mixed (`mixed`): Kokoro-82M-v1.1-zh -> mili-tts
    // - Pure English (`en`): Kokoro-82M-v1.1-zh only (never route pure English to Mandarin-only mili-tts)
    const candidateOrder: TtsProviderId[] =
      chunk.lang === 'zh'
        ? ['mili-tts', 'kokoro']
        : chunk.lang === 'mixed'
          ? ['kokoro', 'mili-tts']
          : ['kokoro'];

    for (const candidateId of candidateOrder) {
      const candidate = this.providers.get(candidateId);
      if (candidate && (await candidate.isReady())) {
        return { provider: candidate, noticeMessage: null };
      }
    }

    // Tier 3: Zero-download Web Speech API fallback (silent in auto mode so users without a Sidecar aren't nagged).
    return { provider: fallback, noticeMessage: null };
  }
}
