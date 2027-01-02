import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, MLX_QWEN3_SIDECAR_PRESET } from '../src/shared/storage';
import type { SpeechChunk, WebReaderSettings } from '../src/shared/types';
import { StreamingAudioQueue, type QueueProgressEvent } from '../src/tts/audio-queue';
import { TtsRouter, type AudioPayload, type TtsProvider } from '../src/tts/provider';

function makeChunks(count: number): SpeechChunk[] {
  return Array.from({ length: count }, (_, i) => ({
    index: i,
    blockId: `b-${i + 1}`,
    sentenceIndex: 0,
    text: `第 ${i + 1} 句测试文本。`,
    lang: 'zh',
  }));
}

describe('StreamingAudioQueue', () => {
  it('synthesizes sentence 0 alone first, switches to playing on audio start, and serially prefetches ahead while playing', async () => {
    const timeline: string[] = [];
    let concurrentSynth = 0;
    let maxConcurrentSynth = 0;

    const audioProvider: TtsProvider = {
      id: 'sidecar',
      label: 'Sidecar',
      mode: 'audio',
      isReady: async () => true,
      synthesize: async (chunk) => {
        concurrentSynth += 1;
        maxConcurrentSynth = Math.max(maxConcurrentSynth, concurrentSynth);
        timeline.push(`synth-start:${chunk.index}`);
        await new Promise((r) => setTimeout(r, 15));
        timeline.push(`synth-done:${chunk.index}`);
        concurrentSynth -= 1;
        return { kind: 'encoded', buffer: new ArrayBuffer(8), mimeType: 'audio/wav' };
      },
    };

    const webSpeechFallback: TtsProvider = {
      id: 'web-speech',
      label: 'Web Speech',
      mode: 'direct',
      isReady: async () => true,
    };

    const events: QueueProgressEvent[] = [];
    let playCall = 0;
    const queue = new StreamingAudioQueue(
      new TtsRouter([audioProvider, webSpeechFallback]),
      (event) => events.push(event),
      async (_payload, _signal, onStarted) => {
        const idx = playCall++;
        timeline.push(`play-start:${idx}`);
        onStarted();
        // Give background prefetcher time to run while sentence `idx` is playing.
        await new Promise((r) => setTimeout(r, 45));
        timeline.push(`play-end:${idx}`);
      },
    );

    const settings: WebReaderSettings = {
      ...DEFAULT_SETTINGS,
      routingMode: 'auto',
      sidecar: { ...MLX_QWEN3_SIDECAR_PRESET, enabled: true },
    };

    await queue.play(makeChunks(3), 0, settings, new Set());

    // Never runs concurrent synthesis calls against a single local GPU.
    expect(maxConcurrentSynth).toBe(1);

    // Sentence 0 finished synthesizing BEFORE sentence 1 even started synthesizing.
    expect(timeline.indexOf('synth-done:0')).toBeLessThan(timeline.indexOf('synth-start:1'));

    // Sentence 1 started synthesizing WHILE sentence 0 was playing (true background prefetch).
    expect(timeline.indexOf('synth-start:1')).toBeGreaterThan(timeline.indexOf('play-start:0'));
    expect(timeline.indexOf('synth-start:1')).toBeLessThan(timeline.indexOf('play-end:0'));

    // UI transitions from 'loading' -> 'playing' for sentence 0, and prefetched sentence 1 goes straight to 'playing'.
    const statusesFor0 = events.filter((e) => e.chunkIndex === 0).map((e) => e.status);
    expect(statusesFor0).toEqual(['loading', 'playing']);
    const statusesFor1 = events.filter((e) => e.chunkIndex === 1).map((e) => e.status);
    expect(statusesFor1).toEqual(['playing']);
  });

  it('delivers raw Float32 PCM payloads and provider-specific voices for on-device engines', async () => {
    const receivedPayloads: AudioPayload[] = [];
    const receivedVoices: Array<string | undefined> = [];

    const miliStub: TtsProvider = {
      id: 'mili-tts',
      label: 'mili-tts',
      mode: 'audio',
      isReady: async () => true,
      synthesize: async (_chunk, opts) => {
        receivedVoices.push(opts.voice);
        return {
          kind: 'pcm',
          samples: new Float32Array([0.1, -0.1, 0.2, -0.2]),
          sampleRate: 24000,
        };
      },
    };

    const webSpeechFallback: TtsProvider = {
      id: 'web-speech',
      label: 'Web Speech',
      mode: 'direct',
      isReady: async () => true,
    };

    const queue = new StreamingAudioQueue(
      new TtsRouter([miliStub, webSpeechFallback]),
      () => {},
      async (payload, _signal, onStarted) => {
        receivedPayloads.push(payload);
        onStarted();
      },
    );

    const settings: WebReaderSettings = {
      ...DEFAULT_SETTINGS,
      routingMode: 'mili-tts',
      localModels: {
        ...DEFAULT_SETTINGS.localModels,
        miliVoice: 'linxi',
      },
    };

    await queue.play(makeChunks(1), 0, settings, new Set());

    expect(receivedVoices).toEqual(['linxi']);
    expect(receivedPayloads).toHaveLength(1);
    expect(receivedPayloads[0]?.kind).toBe('pcm');
    if (receivedPayloads[0]?.kind === 'pcm') {
      expect(receivedPayloads[0].sampleRate).toBe(24000);
      expect(receivedPayloads[0].samples.length).toBe(4);
    }
  });

  it('does not leak an unhandled AbortError rejection when stop() aborts in-flight synthesis', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);

    try {
      const slowProvider: TtsProvider = {
        id: 'sidecar',
        label: 'Sidecar',
        mode: 'audio',
        isReady: async () => true,
        synthesize: (_chunk, opts) =>
          new Promise((_resolve, reject) => {
            opts.signal.addEventListener(
              'abort',
              () => reject(new DOMException('signal is aborted without reason', 'AbortError')),
              { once: true },
            );
          }),
      };

      const webSpeechFallback: TtsProvider = {
        id: 'web-speech',
        label: 'Web Speech',
        mode: 'direct',
        isReady: async () => true,
      };

      const queue = new StreamingAudioQueue(
        new TtsRouter([slowProvider, webSpeechFallback]),
        () => {},
      );

      const settings: WebReaderSettings = {
        ...DEFAULT_SETTINGS,
        routingMode: 'sidecar',
      };

      const playPromise = queue.play(makeChunks(2), 0, settings, new Set());
      await new Promise((r) => setTimeout(r, 15));
      queue.stop();
      await playPromise;
      await new Promise((r) => setTimeout(r, 15));

      expect(unhandled).toHaveLength(0);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  it('halts background prefetching while paused, resumes prefetch on resume(), and rejects resume() after stop()', async () => {
    const synthesizedIndices: number[] = [];
    let playbackStartedCount = 0;

    const provider: TtsProvider = {
      id: 'sidecar',
      label: 'Sidecar',
      mode: 'audio',
      isReady: async () => true,
      synthesize: async (chunk) => {
        synthesizedIndices.push(chunk.index);
        await new Promise((r) => setTimeout(r, 25));
        return { kind: 'encoded', buffer: new ArrayBuffer(8), mimeType: 'audio/wav' };
      },
    };
    const webSpeechFallback: TtsProvider = {
      id: 'web-speech',
      label: 'Web Speech',
      mode: 'direct',
      isReady: async () => true,
    };

    const queue = new StreamingAudioQueue(
      new TtsRouter([provider, webSpeechFallback]),
      () => {},
      async (_payload, signal, onStarted) => {
        playbackStartedCount += 1;
        onStarted();
        await new Promise<void>((_resolve, reject) => {
          const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
          signal.addEventListener('abort', onAbort, { once: true });
        });
      },
    );

    const settings: WebReaderSettings = {
      ...DEFAULT_SETTINGS,
      routingMode: 'sidecar',
    };

    const playPromise = queue.play(makeChunks(4), 0, settings, new Set());
    // Wait until sentence 0 starts playing (and immediately pause before chunk 2 can be prefetched).
    while (playbackStartedCount < 1) {
      await new Promise((r) => setTimeout(r, 5));
    }
    queue.pause();
    await new Promise((r) => setTimeout(r, 80));

    // Chunk 1 may already have started before pause(), but chunk 2 must NOT start while paused.
    expect(synthesizedIndices).not.toContain(2);

    // Resuming returns true and restarts background prefetch for chunk 2.
    expect(queue.resume()).toBe(true);
    await new Promise((r) => setTimeout(r, 80));
    expect(synthesizedIndices).toContain(2);

    // Stopping invalidates resume().
    queue.stop();
    expect(queue.resume()).toBe(false);
    await playPromise;
  });
});
