import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, MLX_QWEN3_SIDECAR_PRESET } from '../src/shared/storage';
import type { SpeechChunk, WebReaderSettings } from '../src/shared/types';
import { StreamingAudioQueue, type QueueProgressEvent } from '../src/tts/audio-queue';
import { TtsRouter, type TtsProvider } from '../src/tts/provider';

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
      async (_buf, _signal, onStarted) => {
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
});
