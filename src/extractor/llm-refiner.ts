import type {
  BlockRefinement,
  LlmConfig,
  ReadableBlock,
  ReadableDocument,
} from '../shared/types';

export interface LlmHealthResult {
  ok: boolean;
  message: string;
  latencyMs: number;
}

export interface RefinementProgress {
  completedBatches: number;
  totalBatches: number;
  fraction: number;
}

export interface RefinementResult {
  refinements: Record<string, BlockRefinement>;
  skippedCount: number;
  rewrittenCount: number;
}

interface ChromeLanguageModelSession {
  prompt(input: string, opts?: { signal?: AbortSignal }): Promise<string>;
  destroy?(): void;
}

interface ChromeLanguageModelApi {
  availability?(): Promise<string>;
  capabilities?(): Promise<{ available?: string }>;
  create(opts?: {
    systemPrompt?: string;
    initialPrompts?: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
    temperature?: number;
    topK?: number;
  }): Promise<ChromeLanguageModelSession>;
}

function getChromeAiApi(): ChromeLanguageModelApi | null {
  const g = globalThis as unknown as {
    LanguageModel?: ChromeLanguageModelApi;
    ai?: { languageModel?: ChromeLanguageModelApi };
  };
  return g.LanguageModel ?? g.ai?.languageModel ?? null;
}

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

/**
 * Splits extracted blocks into context-bounded batches (default ~2800 chars)
 * so both Chrome Built-in AI (Gemini Nano ~2K-4K token window) and local/remote LLMs
 * can refine long articles cleanly without truncation (D-3, D-8).
 */
export function batchBlocksForLlm(
  blocks: ReadableBlock[],
  maxBatchChars = 2800,
  maxBlocksPerBatch = 20,
): ReadableBlock[][] {
  const batches: ReadableBlock[][] = [];
  let current: ReadableBlock[] = [];
  let chars = 0;

  for (const block of blocks) {
    const estChars = Math.min(block.text.length, 600) + 40;
    if (
      current.length > 0 &&
      (chars + estChars > maxBatchChars || current.length >= maxBlocksPerBatch)
    ) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(block);
    chars += estChars;
  }

  if (current.length > 0) {
    batches.push(current);
  }
  return batches;
}

function buildSystemPrompt(rewriteComplexBlocks: boolean): string {
  const rewriteRule = rewriteComplexBlocks
    ? `- For [CODE] or [TABLE] blocks that are valuable to the article, you MAY set "action": "rewrite" with a concise, natural spoken summary in "spokenText" (1-2 sentences matching the article's language) and short "reason" (e.g. "代码摘要" or "表格摘要"). Never rewrite normal prose paragraphs.`
    : `- Do NOT rewrite any blocks; only output "skip" for noise/ads.`;

  return [
    'You are a web-article audio-reading filter.',
    'Given numbered DOM blocks from a web article, identify ONLY blocks that should be skipped when reading aloud (inline ads, sponsored promotions, subscription/newsletter CTAs, "follow us / scan QR code / share / related articles" boilerplate, author promo footers, cookie/login notices, comment prompts, or stray navigation breadcrumbs).',
    'Keep all genuine article headings, narrative prose, quotes, and meaningful lists.',
    rewriteRule,
    'Return STRICT JSON only (no markdown fences, no commentary) with this schema:',
    '{"decisions":[{"blockId":"b-1","action":"skip","reason":"推广导流"}]}',
    'Omit blocks whose action is "keep". Keep "reason" under 10 characters in Chinese.',
  ].join('\n');
}

function buildUserPrompt(title: string, batch: ReadableBlock[]): string {
  const lines = batch.map((b) => {
    const kind = b.isCode ? '[CODE] ' : b.isTable ? '[TABLE] ' : '';
    const snippet = b.text.length > 600 ? `${b.text.slice(0, 600)}…` : b.text;
    return `[${b.id}] (${b.tag}) ${kind}${snippet}`;
  });
  return `Article title: ${title}\n\nBlocks:\n${lines.join('\n')}`;
}

function extractJsonPayload(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced?.[1] ?? trimmed).trim();

  try {
    return JSON.parse(candidate);
  } catch {
    // Try extracting the outermost JSON object or array if the model added extra prose.
    const objStart = candidate.indexOf('{');
    const objEnd = candidate.lastIndexOf('}');
    if (objStart >= 0 && objEnd > objStart) {
      return JSON.parse(candidate.slice(objStart, objEnd + 1));
    }
    const arrStart = candidate.indexOf('[');
    const arrEnd = candidate.lastIndexOf(']');
    if (arrStart >= 0 && arrEnd > arrStart) {
      return JSON.parse(candidate.slice(arrStart, arrEnd + 1));
    }
    throw new Error('LLM 返回内容不是有效 JSON');
  }
}

/**
 * Parses and validates LLM JSON decisions against the batch's actual blocks.
 * Enforces safety guardrails so hallucinated IDs or accidental over-skipping never break reading.
 */
export function parseRefinementResponse(
  rawText: string,
  batch: ReadableBlock[],
  rewriteComplexBlocks: boolean,
): BlockRefinement[] {
  const parsed = extractJsonPayload(rawText) as
    | { decisions?: unknown; items?: unknown }
    | unknown[];

  const rawList = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.decisions)
      ? parsed.decisions
      : Array.isArray(parsed?.items)
        ? parsed.items
        : [];

  const blockMap = new Map(batch.map((b) => [b.id, b]));
  const accepted: BlockRefinement[] = [];
  const seen = new Set<string>();

  for (const entry of rawList) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const blockId = typeof obj.blockId === 'string' ? obj.blockId.trim() : '';
    const block = blockMap.get(blockId);
    if (!block || seen.has(blockId)) continue;

    const action = obj.action;
    const reason =
      typeof obj.reason === 'string' && obj.reason.trim()
        ? obj.reason.trim().slice(0, 16)
        : undefined;

    if (action === 'skip') {
      seen.add(blockId);
      accepted.push({
        blockId,
        action: 'skip',
        reason: reason ?? '噪音/推广',
      });
    } else if (
      action === 'rewrite' &&
      rewriteComplexBlocks &&
      (block.isCode || block.isTable) &&
      typeof obj.spokenText === 'string' &&
      obj.spokenText.trim().length >= 4
    ) {
      seen.add(blockId);
      accepted.push({
        blockId,
        action: 'rewrite',
        reason: reason ?? (block.isTable ? '表格摘要' : '代码摘要'),
        spokenText: obj.spokenText.trim(),
      });
    }
  }

  // Guardrail: if the LLM tried to skip almost all prose in a substantial batch, ignore skips.
  const proseBlocks = batch.filter((b) => !b.isCode && !b.isTable);
  const skippedProse = accepted.filter((item) => {
    if (item.action !== 'skip') return false;
    const b = blockMap.get(item.blockId);
    return Boolean(b && !b.isCode && !b.isTable);
  });
  if (proseBlocks.length >= 4 && skippedProse.length / proseBlocks.length > 0.85) {
    return accepted.filter((item) => item.action !== 'skip');
  }

  return accepted;
}

async function promptChromeAi(
  systemPrompt: string,
  userPrompt: string,
  signal?: AbortSignal,
): Promise<string> {
  const api = getChromeAiApi();
  if (!api) {
    throw new Error('当前 Chrome 未启用内置 AI (Prompt API)，请在设置中改用本机 Ollama 或远程 API');
  }

  const avail = api.availability
    ? await api.availability()
    : (await api.capabilities?.())?.available;
  if (avail === 'no' || avail === 'unavailable') {
    throw new Error('Chrome 内置 AI (Gemini Nano) 在当前设备不可用，请切换本机 Ollama 或远程 API');
  }

  const session = await api.create({
    systemPrompt,
    initialPrompts: [{ role: 'system', content: systemPrompt }],
    temperature: 0.1,
    topK: 3,
  });
  try {
    return await session.prompt(userPrompt, { signal });
  } finally {
    session.destroy?.();
  }
}

async function promptOpenAiCompatible(
  config: LlmConfig,
  systemPrompt: string,
  userPrompt: string,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<string> {
  const baseUrl = normalizeBaseUrl(config.baseUrl);
  if (!baseUrl) {
    throw new Error('请先填写 LLM Base URL');
  }
  const model = config.model.trim();
  if (!model) {
    throw new Error('请先填写 LLM Model 名称');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  }

  const buildBody = (withResponseFormat: boolean) =>
    JSON.stringify({
      model,
      temperature: 0.1,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      ...(withResponseFormat ? { response_format: { type: 'json_object' } } : {}),
    });

  let res = await fetchImpl(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    signal,
    body: buildBody(true),
  });

  // Some local OpenAI-compatible servers reject `response_format: { type: 'json_object' }`.
  if (res.status === 400) {
    res = await fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      signal,
      body: buildBody(false),
    });
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `LLM 请求失败 (HTTP ${res.status}${errText ? `: ${errText.slice(0, 80)}` : ''})`,
    );
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('LLM 未返回有效文本内容');
  }
  return content;
}

export async function testLlmConnection(
  config: LlmConfig,
  fetchImpl: typeof fetch = (...args) => globalThis.fetch(...args),
): Promise<LlmHealthResult> {
  const startedAt = Date.now();

  if (config.provider === 'chrome-ai') {
    const api = getChromeAiApi();
    const latencyMs = Date.now() - startedAt;
    if (!api) {
      return {
        ok: false,
        message: '未检测到 Chrome 内置 AI（可在 chrome://flags 开启 Prompt API，或改用 Ollama / 远程 API）',
        latencyMs,
      };
    }
    try {
      const avail = api.availability
        ? await api.availability()
        : (await api.capabilities?.())?.available;
      if (avail === 'available' || avail === 'readily') {
        return { ok: true, message: 'Chrome 内置 AI (Gemini Nano) 已就绪', latencyMs };
      }
      if (avail === 'downloadable' || avail === 'downloading' || avail === 'after-download') {
        return {
          ok: true,
          message: `Chrome 内置 AI 可用（状态：${avail}，首次精筛时自动下载）`,
          latencyMs,
        };
      }
      return {
        ok: false,
        message: `Chrome 内置 AI 当前不可用（状态：${avail ?? 'unknown'}）`,
        latencyMs,
      };
    } catch (err) {
      return {
        ok: false,
        message: `检测 Chrome 内置 AI 失败（${err instanceof Error ? err.message : String(err)}）`,
        latencyMs,
      };
    }
  }

  const baseUrl = normalizeBaseUrl(config.baseUrl);
  if (!baseUrl) {
    return { ok: false, message: '请输入 Base URL（例如 http://127.0.0.1:11434/v1）', latencyMs: 0 };
  }

  const controller = new AbortController();
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(baseUrl);
  const timer = setTimeout(() => controller.abort(), isLocal ? 2000 : 5000);

  try {
    const headers: Record<string, string> = {};
    if (config.apiKey.trim()) {
      headers.Authorization = `Bearer ${config.apiKey.trim()}`;
    }

    const res = await fetchImpl(`${baseUrl}/models`, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    const latencyMs = Date.now() - startedAt;

    if (res.ok) {
      const data = (await res.json().catch(() => null)) as { data?: unknown[] } | null;
      const count = Array.isArray(data?.data) ? data.data.length : null;
      return {
        ok: true,
        message:
          count !== null
            ? `连接成功（发现 ${count} 个模型，${latencyMs} ms）`
            : `连接成功（HTTP ${res.status}，${latencyMs} ms）`,
        latencyMs,
      };
    }
    if (res.status === 404) {
      return {
        ok: true,
        message: `服务端口可达（HTTP 404，${latencyMs} ms）`,
        latencyMs,
      };
    }
    return {
      ok: false,
      message: `服务返回 HTTP ${res.status}，请检查地址或 API Key`,
      latencyMs,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const reason = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      message: `无法连接到 ${baseUrl}（${reason}）`,
      latencyMs,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Runs Layer 2 LLM refinement across a ReadableDocument in context-safe batches,
 * returning block-level skip/rewrite annotations that preserve DOM `blockId` anchors (D-3, D-8).
 */
export async function refineDocumentBlocks(
  doc: ReadableDocument,
  config: LlmConfig,
  options: {
    signal?: AbortSignal;
    onProgress?: (progress: RefinementProgress) => void;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<RefinementResult> {
  const batches = batchBlocksForLlm(doc.blocks);
  if (batches.length === 0) {
    return { refinements: {}, skippedCount: 0, rewrittenCount: 0 };
  }

  const doFetch =
    options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args));
  const systemPrompt = buildSystemPrompt(config.rewriteComplexBlocks);
  const refinements: Record<string, BlockRefinement> = {};

  for (let i = 0; i < batches.length; i += 1) {
    if (options.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const batch = batches[i]!;
    options.onProgress?.({
      completedBatches: i,
      totalBatches: batches.length,
      fraction: Math.max(0.05, i / batches.length),
    });

    const userPrompt = buildUserPrompt(doc.title, batch);
    const raw =
      config.provider === 'chrome-ai'
        ? await promptChromeAi(systemPrompt, userPrompt, options.signal)
        : await promptOpenAiCompatible(config, systemPrompt, userPrompt, doFetch, options.signal);

    const decisions = parseRefinementResponse(raw, batch, config.rewriteComplexBlocks);
    for (const item of decisions) {
      refinements[item.blockId] = item;
    }
  }

  options.onProgress?.({
    completedBatches: batches.length,
    totalBatches: batches.length,
    fraction: 1,
  });

  let skippedCount = 0;
  let rewrittenCount = 0;
  for (const item of Object.values(refinements)) {
    if (item.action === 'skip') skippedCount += 1;
    if (item.action === 'rewrite') rewrittenCount += 1;
  }

  return { refinements, skippedCount, rewrittenCount };
}
