import type { SpeechChunk, TtsProviderId, WebReaderSettings } from '../shared/types';

export interface SynthesizeOptions {
  rate: number;
  voice?: string;
  signal: AbortSignal;
}

export interface AudioPayload {
  kind: 'encoded';
  buffer: ArrayBuffer;
  mimeType: string;
}

export interface DirectSpeechResult {
  kind: 'direct';
}

export type TtsSynthesisOutput = AudioPayload | DirectSpeechResult;

/**
 * Unified TTS Provider contract (D-4).
 * Decoded providers return audio bytes for Offscreen Web Audio playback;
 * direct providers (such as Web Speech API) play audio natively.
 */
export interface TtsProvider {
  readonly id: TtsProviderId;
  readonly label: string;
  readonly mode: 'audio' | 'direct';
  isReady(): Promise<boolean>;
  synthesize?(chunk: SpeechChunk, opts: SynthesizeOptions): Promise<AudioPayload>;
  speakDirect?(chunk: SpeechChunk, opts: SynthesizeOptions): Promise<DirectSpeechResult>;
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
 * Routes a SpeechChunk across Tier 1 (Local Sidecar), Tier 2 (built-in on-device
 * mili-tts / Kokoro-82M-v1.1-zh), and Tier 3 (Web Speech API fallback) (D-4).
 */
export class TtsRouter {
  private providers = new Map<TtsProviderId, TtsProvider>();

  constructor(providers: TtsProvider[]) {
    for (const provider of providers) {
      this.providers.set(provider.id, provider);
    }
  }

  get(id: TtsProviderId): TtsProvider | undefined {
    return this.providers.get(id);
  }

  async resolve(chunk: SpeechChunk, settings: WebReaderSettings): Promise<RouteDecision> {
    const fallback = this.providers.get('web-speech');
    if (!fallback) {
      throw new Error('No fallback Web Speech provider registered.');
    }

    // Explicit provider selection
    if (settings.routingMode !== 'auto') {
      const selected = this.providers.get(settings.routingMode);
      if (selected && (await selected.isReady())) {
        return { provider: selected, noticeMessage: null };
      }
      return {
        provider: fallback,
        noticeMessage: `${settings.routingMode} 未就绪，已自动降级到系统 Web Speech 朗读。`,
      };
    }

    // Auto routing: Tier 1 Local Sidecar first when enabled
    if (settings.sidecar.enabled) {
      const sidecar = this.providers.get('sidecar');
      if (sidecar && (await sidecar.isReady())) {
        return { provider: sidecar, noticeMessage: null };
      }
    }

    // Tier 2: Built-in on-device routing (mili-tts for Mandarin, Kokoro for en/mixed)
    const preferredLocalId: TtsProviderId = chunk.lang === 'zh' ? 'mili-tts' : 'kokoro';
    const preferredLocal = this.providers.get(preferredLocalId);
    if (preferredLocal && (await preferredLocal.isReady())) {
      return { provider: preferredLocal, noticeMessage: null };
    }

    const alternateLocalId: TtsProviderId = chunk.lang === 'zh' ? 'kokoro' : 'mili-tts';
    const alternateLocal = this.providers.get(alternateLocalId);
    if (alternateLocal && (await alternateLocal.isReady())) {
      return { provider: alternateLocal, noticeMessage: null };
    }

    // Tier 3: Zero-download Web Speech API fallback
    const notice = settings.sidecar.enabled
      ? '本机 Sidecar 未连接，已自动降级到系统 Web Speech 朗读。'
      : null;
    return { provider: fallback, noticeMessage: notice };
  }
}
