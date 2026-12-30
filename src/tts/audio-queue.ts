import type {
  PlaybackStatus,
  SpeechChunk,
  TtsProviderId,
  WebReaderSettings,
} from '../shared/types';
import type { AudioPayload, TtsProvider, TtsRouter } from './provider';

export interface QueueProgressEvent {
  chunkIndex: number;
  blockId: string;
  activeEngine: TtsProviderId;
  status: PlaybackStatus;
  noticeMessage?: string | null;
  errorMessage?: string | null;
}

/**
 * Double-buffered sentence playback controller running inside the MV3 Offscreen Document.
 * Synthesizes upcoming sentences ahead of playback (`prefetchDepth = 2`) for decoded audio
 * providers while supporting immediate cancellation on jump/stop.
 */
export class StreamingAudioQueue {
  private router: TtsRouter;
  private onProgress: (event: QueueProgressEvent) => void;
  private audioCtx: AudioContext | null = null;
  private currentSource: AudioBufferSourceNode | null = null;
  private activeDirectProvider: TtsProvider | null = null;
  private abortController: AbortController | null = null;
  private paused = false;
  private rate = 1.0;
  private generation = 0;

  constructor(router: TtsRouter, onProgress: (event: QueueProgressEvent) => void) {
    this.router = router;
    this.onProgress = onProgress;
  }

  private ensureAudioContext(): AudioContext {
    if (!this.audioCtx) {
      this.audioCtx = new AudioContext();
    }
    return this.audioCtx;
  }

  setRate(rate: number): void {
    this.rate = rate;
    if (this.currentSource) {
      this.currentSource.playbackRate.value = rate;
    }
  }

  pause(): void {
    this.paused = true;
    if (this.audioCtx && this.audioCtx.state === 'running') {
      void this.audioCtx.suspend();
    }
    this.activeDirectProvider?.pause?.();
  }

  resume(): void {
    this.paused = false;
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }
    this.activeDirectProvider?.resume?.();
  }

  stop(): void {
    this.generation += 1;
    this.paused = false;
    this.abortController?.abort();
    this.abortController = null;
    if (this.currentSource) {
      try {
        this.currentSource.stop();
      } catch {
        // Ignore already-stopped source.
      }
      this.currentSource.disconnect();
      this.currentSource = null;
    }
    this.activeDirectProvider?.stop?.();
    this.activeDirectProvider = null;
  }

  async play(
    chunks: SpeechChunk[],
    startIndex: number,
    settings: WebReaderSettings,
    skippedBlockIds: Set<string>,
  ): Promise<void> {
    this.stop();
    const runId = ++this.generation;
    const controller = new AbortController();
    this.abortController = controller;
    this.rate = settings.playbackRate;

    const playable = chunks
      .slice(Math.max(0, startIndex))
      .filter((c) => !skippedBlockIds.has(c.blockId));

    if (playable.length === 0) {
      this.onProgress({
        chunkIndex: 0,
        blockId: '',
        activeEngine: 'web-speech',
        status: 'idle',
      });
      return;
    }

    const prefetchCache = new Map<
      number,
      Promise<{ payload: AudioPayload; providerId: TtsProviderId; notice: string | null }>
    >();

    const schedulePrefetch = (pos: number) => {
      const target = playable[pos];
      if (!target || prefetchCache.has(pos)) return;
      const task = (async () => {
        const decision = await this.router.resolve(target, settings);
        if (decision.provider.mode !== 'audio' || !decision.provider.synthesize) {
          throw new Error('NOT_PREFETCHABLE');
        }
        const payload = await decision.provider.synthesize(target, {
          rate: this.rate,
          voice: settings.sidecar.voice,
          signal: controller.signal,
        });
        return { payload, providerId: decision.provider.id, notice: decision.noticeMessage };
      })();
      // Prevent unhandled rejection if aborted or skipped before awaited.
      task.catch(() => {});
      prefetchCache.set(pos, task);
    };

    try {
      for (let pos = 0; pos < playable.length; pos += 1) {
        if (controller.signal.aborted || runId !== this.generation) return;

        const chunk = playable[pos];
        if (!chunk) continue;
        const decision = await this.router.resolve(chunk, settings);
        if (controller.signal.aborted || runId !== this.generation) return;

        if (decision.provider.mode === 'audio' && decision.provider.synthesize) {
          // Prefetch next 2 sentences while synthesizing/playing current sentence.
          schedulePrefetch(pos + 1);
          schedulePrefetch(pos + 2);

          this.onProgress({
            chunkIndex: chunk.index,
            blockId: chunk.blockId,
            activeEngine: decision.provider.id,
            status: 'loading',
            noticeMessage: decision.noticeMessage,
          });

          let payload: AudioPayload;
          let activeEngine: TtsProviderId = decision.provider.id;
          let notice = decision.noticeMessage;

          try {
            const prefetched = prefetchCache.get(pos);
            if (prefetched) {
              const res = await prefetched;
              payload = res.payload;
              activeEngine = res.providerId;
              notice = res.notice;
              prefetchCache.delete(pos);
            } else {
              payload = await decision.provider.synthesize(chunk, {
                rate: this.rate,
                voice: settings.sidecar.voice,
                signal: controller.signal,
              });
            }
          } catch (err) {
            if (controller.signal.aborted || runId !== this.generation) return;
            // Graceful runtime fallback to Web Speech API if Sidecar fails mid-session.
            const fallback = this.router.get('web-speech');
            if (fallback?.speakDirect) {
              this.onProgress({
                chunkIndex: chunk.index,
                blockId: chunk.blockId,
                activeEngine: 'web-speech',
                status: 'playing',
                noticeMessage: `音频合成失败（${err instanceof Error ? err.message : 'network'}），已切换系统 Web Speech 继续朗读。`,
              });
              this.activeDirectProvider = fallback;
              await fallback.speakDirect(chunk, { rate: this.rate, signal: controller.signal });
              this.activeDirectProvider = null;
              continue;
            }
            throw err;
          }

          if (controller.signal.aborted || runId !== this.generation) return;

          this.onProgress({
            chunkIndex: chunk.index,
            blockId: chunk.blockId,
            activeEngine,
            status: this.paused ? 'paused' : 'playing',
            noticeMessage: notice,
          });

          await this.playEncodedAudio(payload.buffer, controller.signal);
        } else if (decision.provider.speakDirect) {
          this.onProgress({
            chunkIndex: chunk.index,
            blockId: chunk.blockId,
            activeEngine: decision.provider.id,
            status: this.paused ? 'paused' : 'playing',
            noticeMessage: decision.noticeMessage,
          });

          this.activeDirectProvider = decision.provider;
          await decision.provider.speakDirect(chunk, {
            rate: this.rate,
            signal: controller.signal,
          });
          this.activeDirectProvider = null;
        }
      }

      if (!controller.signal.aborted && runId === this.generation) {
        const last = playable[playable.length - 1];
        this.onProgress({
          chunkIndex: last?.index ?? 0,
          blockId: last?.blockId ?? '',
          activeEngine: 'web-speech',
          status: 'idle',
          noticeMessage: null,
        });
      }
    } catch (err) {
      if (controller.signal.aborted || runId !== this.generation) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const current = playable[0];
      this.onProgress({
        chunkIndex: current?.index ?? 0,
        blockId: current?.blockId ?? '',
        activeEngine: 'web-speech',
        status: 'error',
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private async playEncodedAudio(buffer: ArrayBuffer, signal: AbortSignal): Promise<void> {
    const ctx = this.ensureAudioContext();
    if (ctx.state === 'suspended' && !this.paused) {
      await ctx.resume();
    }

    const decoded = await ctx.decodeAudioData(buffer.slice(0));
    if (signal.aborted) return;

    await new Promise<void>((resolve, reject) => {
      const source = ctx.createBufferSource();
      source.buffer = decoded;
      source.playbackRate.value = this.rate;
      source.connect(ctx.destination);
      this.currentSource = source;

      const onAbort = () => {
        try {
          source.stop();
        } catch {
          // Ignore.
        }
        source.disconnect();
        this.currentSource = null;
        reject(new DOMException('Aborted', 'AbortError'));
      };
      signal.addEventListener('abort', onAbort, { once: true });

      source.onended = () => {
        signal.removeEventListener('abort', onAbort);
        source.disconnect();
        if (this.currentSource === source) this.currentSource = null;
        resolve();
      };

      source.start(0);
    });
  }
}
