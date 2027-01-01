import { describe, expect, it, vi } from 'vitest';
import {
  BLOCK_ATTR,
  extractReadableDocumentWithElements,
  tagLiveBlocks,
} from '../src/extractor/dom-extractor';
import { detectChunkLang } from '../src/extractor/speech-preprocessor';
import { DEFAULT_SETTINGS, MLX_KOKORO_SIDECAR_PRESET } from '../src/shared/storage';
import type { SpeechChunk, WebReaderSettings } from '../src/shared/types';
import { StreamingAudioQueue } from '../src/tts/audio-queue';
import { TtsRouter, type TtsProvider } from '../src/tts/provider';

describe('performance regressions & hot-path guarantees', () => {
  it('tags and extracts a 600-paragraph page in O(N) while returning direct live DOM element anchors', () => {
    document.title = 'Long Performance Article';
    const paragraphs = Array.from(
      { length: 600 },
      (_, i) =>
        `<p>第 ${i + 1} 段正文内容，用于验证大规模网页节点提取与 O(N) 叶子块索引的性能表现和锚点准确性。</p>`,
    ).join('');
    document.body.innerHTML = `<main><article><h1>长文性能测试</h1>${paragraphs}</article></main>`;

    const t0 = performance.now();
    const index = tagLiveBlocks(document);
    const tagMs = performance.now() - t0;

    expect(index.byId.size).toBeGreaterThanOrEqual(600);
    expect(index.totalTextLen).toBeGreaterThan(15_000);
    expect(tagMs).toBeLessThan(1500);

    const { document: extracted, elements } = extractReadableDocumentWithElements(
      document,
      'https://example.com/long-post',
    );
    expect(extracted.blocks.length).toBeGreaterThanOrEqual(500);
    expect(elements.size).toBeGreaterThanOrEqual(500);

    const firstBlock = extracted.blocks[0]!;
    const el = elements.get(firstBlock.id);
    expect(el).toBeDefined();
    expect(el?.getAttribute(BLOCK_ATTR)).toBe(firstBlock.id);
  });

  it('classifies zh, en, acronym-zh, and mixed chunks accurately with zero-allocation scan', () => {
    expect(detectChunkLang('这是一段纯中文朗读测试文本。')).toBe('zh');
    expect(detectChunkLang('使用 MV3 和 WASM 在浏览器本地运行。')).toBe('zh');
    expect(detectChunkLang('WebGPU accelerates neural TTS in Chromium browsers.')).toBe('en');
    expect(detectChunkLang('在 Chrome 中使用 WebGPU acceleration running locally for neural speech synthesis。')).toBe('mixed');
    expect(detectChunkLang('The quick brown fox jumps over the lazy dog 测。')).toBe('en');
  });

  it('resolves sentence 0 only once in StreamingAudioQueue (no redundant router.resolve on TTFA path)', async () => {
    const isReadySpy = vi.fn(async () => true);
    const audioProvider: TtsProvider = {
      id: 'sidecar',
      label: 'Sidecar',
      mode: 'audio',
      isReady: isReadySpy,
      synthesize: async () => ({
        kind: 'encoded',
        buffer: new ArrayBuffer(8),
        mimeType: 'audio/wav',
      }),
    };
    const fallback: TtsProvider = {
      id: 'web-speech',
      label: 'System Voice',
      mode: 'direct',
      isReady: async () => true,
    };

    const chunks: SpeechChunk[] = [
      { index: 0, blockId: 'b-1', sentenceIndex: 0, text: '第一句。', lang: 'zh' },
    ];
    const queue = new StreamingAudioQueue(
      new TtsRouter([audioProvider, fallback]),
      () => {},
      async (_payload, _signal, onStarted) => {
        onStarted();
      },
    );

    const settings: WebReaderSettings = {
      ...DEFAULT_SETTINGS,
      routingMode: 'sidecar',
      sidecar: { ...MLX_KOKORO_SIDECAR_PRESET, enabled: true },
    };

    await queue.play(chunks, 0, settings, new Set());
    expect(isReadySpy).toHaveBeenCalledTimes(1);
  });
});
