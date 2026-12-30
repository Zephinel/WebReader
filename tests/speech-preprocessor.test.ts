import { describe, expect, it } from 'vitest';
import {
  buildSpeechChunks,
  cleanTextForSpeech,
  detectChunkLang,
  splitIntoSentences,
} from '../src/extractor/speech-preprocessor';
import type { ReadableBlock } from '../src/shared/types';

describe('speech-preprocessor', () => {
  it('classifies zh, en, and mixed sentences accurately', () => {
    expect(detectChunkLang('这是一个纯中文句子，用来测试语种识别。')).toBe('zh');
    expect(detectChunkLang('使用 MV3 和 WASM 在浏览器端运行语音合成。')).toBe('zh');
    expect(detectChunkLang('This is an English paragraph for testing TTS routing.')).toBe('en');
    expect(
      detectChunkLang('我们在 Chrome extension 中集成 Kokoro-82M 和 Defuddle 来处理 bilingual articles。'),
    ).toBe('mixed');
  });

  it('strips raw URLs and citation markers', () => {
    expect(
      cleanTextForSpeech('详情见 https://example.com/path?a=1 参考说明[12]。'),
    ).toBe('详情见 参考说明。');
  });

  it('splits bilingual long paragraphs into streaming chunks within maxLen', () => {
    const text =
      '第一句话介绍背景。第二句话说明架构设计！Third sentence explains streaming playback. Fourth sentence verifies splitting.';
    const sentences = splitIntoSentences(text, 60);
    expect(sentences.length).toBeGreaterThanOrEqual(3);
    for (const s of sentences) {
      expect(s.length).toBeLessThanOrEqual(60);
    }
  });

  it('applies code block policies (skip, placeholder, read)', () => {
    const blocks: ReadableBlock[] = [
      { id: 'b-1', tag: 'p', text: '下面是示例代码。', isCode: false },
      { id: 'b-2', tag: 'pre', text: 'const x = 42; console.log(x);', isCode: true },
    ];

    expect(buildSpeechChunks(blocks, 'skip').map((c) => c.blockId)).toEqual(['b-1']);

    const placeholderChunks = buildSpeechChunks(blocks, 'placeholder');
    expect(placeholderChunks).toHaveLength(2);
    expect(placeholderChunks[1]?.text).toContain('代码示例');

    const readChunks = buildSpeechChunks(blocks, 'read');
    const codeText = readChunks
      .filter((c) => c.blockId === 'b-2')
      .map((c) => c.text)
      .join(' ');
    expect(codeText).toContain('const x = 42');
    expect(codeText).toContain('console.log(x)');
  });
});
