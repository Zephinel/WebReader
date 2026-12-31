import { formatSynthesisFallbackNotice } from '../shared/state-transitions';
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

interface SynthesizedItem {
  payload: AudioPayload;
  providerId: TtsProviderId;
  notice: string | null;
}

export type AudioPlayerFn = (
  payload: AudioPayload,
  signal: AbortSignal,
  onStarted: () => void,
) => Promise<void>;

function voiceForProvider(providerId: TtsProviderId, settings: WebReaderSettings): string | undefined {
  switch (providerId) {
    case 'sidecar':
      return settings.sidecar.voice;
    case 'mili-tts':
      return settings.localModels.miliVoice;
    case 'kokoro':
      return settings.localModels.kokoroVoice;
    default:
      return undefined;
  }
}

/**
 * Streaming sentence playback controller running inside the MV3 Offscreen Document.
 *
 * Scheduling strategy optimized for single-GPU / CPU local TTS:
 * 1. Synthesize the current sentence exclusively first (zero contention on TTFA).
 * 2. The instant playback starts, run a serial background prefetcher (concurrency = 1,
 *    up to `prefetchAhead = 2` sentences ahead) so upcoming sentences generate while
 *    the current sentence plays without fighting over the GPU or local TTS worker thread.
 * 3. Emit `status: 'playing'` right when audio output actually starts.
 * 4. Play both encoded audio (WAV/MP3 from Sidecar or Cloud TTS) and raw Float32 PCM
 *    (from on-device mili-tts / Kokoro-82M-v1.1-zh) through Web Audio API.
 */
export class StreamingAudioQueue {
  private router: TtsRouter;
  private onProgress: (event: QueueProgressEvent) => void;
  private customPlayer?: AudioPlayerFn;
  private audioCtx: AudioContext | null = null;
  private currentSource: AudioBufferSourceNode | null = null;
  private activeDirectProvider: TtsProvider | null = null;
  private abortController: AbortController | null = null;
  private paused = false;
  private rate = 1.0;
  private generation = 0;
  private prefetchAhead = 2;

  constructor(
    router: TtsRouter,
    onProgress: (event: QueueProgressEvent) => void,
    customPlayer?: AudioPlayerFn,
  ) {
    this.router = router;
    this.onProgress = onProgress;
    this.customPlayer = customPlayer;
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

    const readyCache = new Map<number, SynthesizedItem>();
    const inFlight = new Map<number, Promise<SynthesizedItem>>();
    let currentPlayingPos = 0;
    let prefetchLoopRunning = false;

    const synthesizeAt = (pos: number): Promise<SynthesizedItem> => {
      const existing = inFlight.get(pos);
      if (existing) return existing;

      const target = playable[pos];
      if (!target) {
        return Promise.reject(new Error('OUT_OF_RANGE'));
      }

      const task = (async (): Promise<SynthesizedItem> => {
        const decision = await this.router.resolve(target, settings);
        if (decision.provider.mode !== 'audio' || !decision.provider.synthesize) {
          throw new Error('NOT_AUDIO_PROVIDER');
        }
        const payload = await decision.provider.synthesize(target, {
          rate: this.rate,
          voice: voiceForProvider(decision.provider.id, settings),
          signal: controller.signal,
        });
        const item: SynthesizedItem = {
          payload,
          providerId: decision.provider.id,
          notice: decision.noticeMessage,
        };
        readyCache.set(pos, item);
        return item;
      })();

      const cleanup = () => {
        inFlight.delete(pos);
      };
      task.then(cleanup, cleanup);
      inFlight.set(pos, task);
      return task;
    };

    /**
     * Serial background prefetcher (concurrency = 1): fills up to `prefetchAhead`
     * sentences ahead of `currentPlayingPos` one at a time while audio is playing.
     */
    const pumpPrefetch = () => {
      if (prefetchLoopRunning || controller.signal.aborted || runId !== this.generation) return;
      prefetchLoopRunning = true;

      void (async () => {
        try {
          while (!controller.signal.aborted && runId === this.generation) {
            let nextPos: number | null = null;
            const upper = Math.min(playable.length - 1, currentPlayingPos + this.prefetchAhead);
            for (let p = currentPlayingPos + 1; p <= upper; p += 1) {
              if (!readyCache.has(p) && !inFlight.has(p)) {
                nextPos = p;
                break;
              }
            }
            if (nextPos === null) break;
            try {
              await synthesizeAt(nextPos);
            } catch {
              // Stop background prefetching on provider error; foreground loop will handle fallback.
              break;
            }
          }
        } finally {
          prefetchLoopRunning = false;
        }
      })();
    };

    try {
      for (let pos = 0; pos < playable.length; pos += 1) {
        if (controller.signal.aborted || runId !== this.generation) return;

        currentPlayingPos = pos;
        const chunk = playable[pos];
        if (!chunk) continue;

        // If already prefetched, play immediately without flashing 'loading'.
        const cached = readyCache.get(pos);
        if (cached) {
          readyCache.delete(pos);
          await this.playAudioAndNotify(
            chunk,
            cached,
            controller.signal,
            runId,
            () => pumpPrefetch(),
          );
          continue;
        }

        const decision = await this.router.resolve(chunk, settings);
        if (controller.signal.aborted || runId !== this.generation) return;

        if (decision.provider.mode === 'audio' && decision.provider.synthesize) {
          this.onProgress({
            chunkIndex: chunk.index,
            blockId: chunk.blockId,
            activeEngine: decision.provider.id,
            status: 'loading',
            noticeMessage: decision.noticeMessage,
          });

          let item: SynthesizedItem;
          try {
            item = await synthesizeAt(pos);
            readyCache.delete(pos);
          } catch (err) {
            if (controller.signal.aborted || runId !== this.generation) return;
            const fallback = this.router.get('web-speech');
            if (fallback?.speakDirect) {
              this.onProgress({
                chunkIndex: chunk.index,
                blockId: chunk.blockId,
                activeEngine: 'web-speech',
                status: 'playing',
                noticeMessage: formatSynthesisFallbackNotice(
                  err instanceof Error ? err.message : '网络异常',
                ),
              });
              this.activeDirectProvider = fallback;
              await fallback.speakDirect(chunk, { rate: this.rate, signal: controller.signal });
              this.activeDirectProvider = null;
              continue;
            }
            throw err;
          }

          if (controller.signal.aborted || runId !== this.generation) return;

          await this.playAudioAndNotify(
            chunk,
            item,
            controller.signal,
            runId,
            () => pumpPrefetch(),
          );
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

  private async playAudioAndNotify(
    chunk: SpeechChunk,
    item: SynthesizedItem,
    signal: AbortSignal,
    runId: number,
    onPlaybackStarted: () => void,
  ): Promise<void> {
    const notifyStarted = () => {
      if (signal.aborted || runId !== this.generation) return;
      this.onProgress({
        chunkIndex: chunk.index,
        blockId: chunk.blockId,
        activeEngine: item.providerId,
        status: this.paused ? 'paused' : 'playing',
        noticeMessage: item.notice,
      });
      onPlaybackStarted();
    };

    if (this.customPlayer) {
      await this.customPlayer(item.payload, signal, notifyStarted);
      return;
    }

    await this.playPayload(item.payload, signal, notifyStarted);
  }

  private async playPayload(
    payload: AudioPayload,
    signal: AbortSignal,
    onStarted: () => void,
  ): Promise<void> {
    const ctx = this.ensureAudioContext();
    if (ctx.state === 'suspended' && !this.paused) {
      await ctx.resume();
    }

    let decoded: AudioBuffer;
    if (payload.kind === 'pcm') {
      if (payload.samples.length === 0) {
        onStarted();
        return;
      }
      decoded = ctx.createBuffer(1, payload.samples.length, payload.sampleRate);
      decoded.getChannelData(0).set(payload.samples);
    } else {
      decoded = await ctx.decodeAudioData(payload.buffer.slice(0));
    }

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
      onStarted();
    });
  }
}
