import type {
  BlockRefinement,
  ChunkLang,
  CodeBlockPolicy,
  ReadableBlock,
  SpeechChunk,
} from '../shared/types';

const CJK_RE = /[\u4e00-\u9fff\u3400-\u4dbf]/g;
const LATIN_WORD_RE = /[A-Za-z]{2,}/g;
const URL_RE = /https?:\/\/[^\s)）\]>]+/gi;
const CITATION_RE = /\[\d{1,3}\]/g;

/**
 * Classifies a speech chunk as Chinese, English, or mixed zh-en for TTS routing (D-2, D-4).
 */
export function detectChunkLang(text: string): ChunkLang {
  const cjkMatches = text.match(CJK_RE) ?? [];
  const latinWords = text.match(LATIN_WORD_RE) ?? [];
  const cjkCount = cjkMatches.length;
  const latinWordCount = latinWords.length;

  if (cjkCount === 0) return 'en';
  if (latinWordCount === 0) return 'zh';

  // Treat short tech acronyms inside Chinese text (e.g. "使用 MV3 和 WASM") as zh
  // unless English words make up a meaningful portion of the sentence.
  const latinCharCount = latinWords.reduce((sum, w) => sum + w.length, 0);
  const ratio = latinCharCount / (cjkCount * 2 + latinCharCount);
  if (ratio < 0.22 && latinWordCount <= 3) return 'zh';
  if (cjkCount <= 2 && latinWordCount >= 4) return 'en';
  return 'mixed';
}

/**
 * Normalizes raw paragraph text so it sounds natural when spoken aloud.
 */
export function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(URL_RE, ' ')
    .replace(CITATION_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitLongClause(clause: string, maxLen: number): string[] {
  if (clause.length <= maxLen) return [clause];
  const parts = clause
    .split(/(?<=[，,、；;：:])\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  const result: string[] = [];
  let buffer = '';
  for (const part of parts) {
    if (buffer && buffer.length + part.length + 1 > maxLen) {
      result.push(buffer.trim());
      buffer = part;
    } else {
      buffer = buffer ? `${buffer} ${part}`.replace(/\s+(?=[，。！？、；：])/g, '') : part;
    }
  }
  if (buffer.trim()) result.push(buffer.trim());

  // Final hard split if a single unbroken segment still exceeds maxLen.
  const bounded: string[] = [];
  for (const item of result) {
    if (item.length <= maxLen) {
      bounded.push(item);
      continue;
    }
    for (let i = 0; i < item.length; i += maxLen) {
      const slice = item.slice(i, i + maxLen).trim();
      if (slice) bounded.push(slice);
    }
  }
  return bounded;
}

/**
 * Splits cleaned text into short streaming sentences (default <= 120 chars)
 * across both Chinese and English punctuation boundaries.
 */
export function splitIntoSentences(text: string, maxLen = 120): string[] {
  const cleaned = cleanTextForSpeech(text);
  if (!cleaned) return [];

  const rawSentences = cleaned
    .split(/(?<=[。！？!?；;])|(?<=\.)\s+(?=[A-Z0-9\u4e00-\u9fff"“'‘(（])/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const sentence of rawSentences) {
    const pieces = splitLongClause(sentence, maxLen);
    for (const piece of pieces) {
      // Merge very short trailing fragments into the previous chunk when room allows.
      const prev = chunks[chunks.length - 1];
      if (prev && piece.length < 10 && prev.length + piece.length + 1 <= maxLen) {
        chunks[chunks.length - 1] = `${prev} ${piece}`.replace(/\s+(?=[。！？，、])/g, '');
      } else {
        chunks.push(piece);
      }
    }
  }

  return chunks;
}

/**
 * Converts extracted blocks into streamable SpeechChunks obeying the code-block policy
 * and optional Phase 3 LLM spoken rewrites while preserving DOM `blockId` anchors.
 */
export function buildSpeechChunks(
  blocks: ReadableBlock[],
  codeBlockPolicy: CodeBlockPolicy = 'placeholder',
  refinements?: Record<string, BlockRefinement>,
): SpeechChunk[] {
  const chunks: SpeechChunk[] = [];
  let globalIndex = 0;

  for (const block of blocks) {
    const refinement = refinements?.[block.id];
    const hasSpokenRewrite =
      refinement?.action === 'rewrite' &&
      typeof refinement.spokenText === 'string' &&
      refinement.spokenText.trim().length > 0;

    if (hasSpokenRewrite) {
      const sentences = splitIntoSentences(refinement.spokenText!);
      sentences.forEach((sentence, sentenceIndex) => {
        chunks.push({
          index: globalIndex++,
          blockId: block.id,
          sentenceIndex,
          text: sentence,
          lang: detectChunkLang(sentence),
        });
      });
      continue;
    }

    if (block.isCode) {
      if (codeBlockPolicy === 'skip') continue;
      if (codeBlockPolicy === 'placeholder') {
        chunks.push({
          index: globalIndex++,
          blockId: block.id,
          sentenceIndex: 0,
          text: '此处有一段代码示例，已跳过。',
          lang: 'zh',
        });
        continue;
      }
    }

    const sentences = splitIntoSentences(block.text);
    sentences.forEach((sentence, sentenceIndex) => {
      chunks.push({
        index: globalIndex++,
        blockId: block.id,
        sentenceIndex,
        text: sentence,
        lang: detectChunkLang(sentence),
      });
    });
  }

  return chunks;
}
