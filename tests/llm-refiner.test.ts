import { describe, expect, it, vi } from 'vitest';
import {
  batchBlocksForLlm,
  parseRefinementResponse,
  refineDocumentBlocks,
  testLlmConnection,
} from '../src/extractor/llm-refiner';
import { buildSpeechChunks } from '../src/extractor/speech-preprocessor';
import { DEFAULT_LLM_CONFIG, OLLAMA_LLM_PRESET } from '../src/shared/storage';
import type { ReadableBlock, ReadableDocument } from '../src/shared/types';

const sampleBlocks: ReadableBlock[] = [
  { id: 'b-1', tag: 'h1', text: 'WebReader 架构设计', isCode: false },
  { id: 'b-2', tag: 'p', text: '关注微信公众号并回复 666 领取优惠券！', isCode: false },
  { id: 'b-3', tag: 'p', text: '本文介绍浏览器端侧语音合成的线程隔离方案。', isCode: false },
  { id: 'b-4', tag: 'pre', text: 'const worker = new Worker("./tts.worker.ts");', isCode: true },
  { id: 'b-5', tag: 'table', text: '引擎 | 大小；mili-tts | 7 MB；Kokoro | 324 MB', isCode: false, isTable: true },
  { id: 'b-6', tag: 'p', text: '通过独立 Worker 可以保证侧边栏在推理期间依然流畅。', isCode: false },
];

describe('llm-refiner', () => {
  it('batches long block lists within Gemini Nano context budgets', () => {
    const many: ReadableBlock[] = Array.from({ length: 15 }, (_, i) => ({
      id: `b-${i + 1}`,
      tag: 'p',
      text: '甲'.repeat(400),
      isCode: false,
    }));
    const batches = batchBlocksForLlm(many, 1500, 10);
    expect(batches.length).toBeGreaterThanOrEqual(4);
    expect(batches.flat().map((b) => b.id)).toEqual(many.map((b) => b.id));
  });

  it('parses fenced JSON, rejects hallucinated IDs, restricts rewrites to code/tables, and guards against over-skipping', () => {
    const raw = [
      '```json',
      JSON.stringify({
        decisions: [
          { blockId: 'b-2', action: 'skip', reason: '推广导流' },
          { blockId: 'b-4', action: 'rewrite', reason: '代码摘要', spokenText: '这段代码启动了一个独立的语音推理 Worker 线程。' },
          { blockId: 'b-3', action: 'rewrite', reason: '不应改写正文', spokenText: '尝试改写正文' },
          { blockId: 'b-999', action: 'skip', reason: '幻觉ID' },
        ],
      }),
      '```',
    ].join('\n');

    const parsed = parseRefinementResponse(raw, sampleBlocks, true);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual({ blockId: 'b-2', action: 'skip', reason: '推广导流' });
    expect(parsed[1]).toEqual({
      blockId: 'b-4',
      action: 'rewrite',
      reason: '代码摘要',
      spokenText: '这段代码启动了一个独立的语音推理 Worker 线程。',
    });

    // Guardrail: skipping 100% of 4 prose blocks is rejected.
    const overSkipRaw = JSON.stringify({
      decisions: [
        { blockId: 'b-1', action: 'skip' },
        { blockId: 'b-2', action: 'skip' },
        { blockId: 'b-3', action: 'skip' },
        { blockId: 'b-6', action: 'skip' },
      ],
    });
    expect(parseRefinementResponse(overSkipRaw, sampleBlocks, true)).toEqual([]);
  });

  it('refines via OpenAI-compatible API with HTTP 400 response_format fallback and applies spoken rewrites preserving blockId', async () => {
    let calls = 0;
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/models')) {
        return new Response(JSON.stringify({ data: [{ id: 'qwen2.5:7b' }] }), { status: 200 });
      }
      calls += 1;
      const body = JSON.parse(String(init?.body));
      if (calls === 1 && body.response_format) {
        return new Response('response_format unsupported', { status: 400 });
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  decisions: [
                    { blockId: 'b-2', action: 'skip', reason: '公众号推广' },
                    {
                      blockId: 'b-5',
                      action: 'rewrite',
                      reason: '表格摘要',
                      spokenText: '表格对比了两个引擎的体积：mili-tts 约 7 兆，Kokoro 约 324 兆。',
                    },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const cfg = { ...DEFAULT_LLM_CONFIG, ...OLLAMA_LLM_PRESET };
    const health = await testLlmConnection(cfg, mockFetch);
    expect(health.ok).toBe(true);
    expect(health.message).toContain('1 个模型');

    const doc: ReadableDocument = {
      title: 'WebReader 架构设计',
      url: 'https://example.com/post',
      blocks: sampleBlocks,
    };

    const result = await refineDocumentBlocks(doc, cfg, { fetchImpl: mockFetch });
    expect(calls).toBe(2); // Retried once without response_format
    expect(result.skippedCount).toBe(1);
    expect(result.rewrittenCount).toBe(1);

    const chunks = buildSpeechChunks(sampleBlocks, 'placeholder', result.refinements);
    const tableChunk = chunks.find((c) => c.blockId === 'b-5');
    expect(tableChunk?.text).toContain('mili-tts 约 7 兆');
  });
});
