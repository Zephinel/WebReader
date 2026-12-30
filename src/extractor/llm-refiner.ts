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
  /** Chrome Built-in AI availability state ('available' | 'downloadable' | 'downloading' | 'unavailable') */
  chromeAiAvailability?: string;
  /** Discovered model IDs from /v1/models when available */
  models?: string[];
}

export interface RefinementProgress {
  completedBatches: number;
  totalBatches: number;
  fraction: number;
  stageLabel?: string;
}

export interface RefinementResult {
  refinements: Record<string, BlockRefinement>;
  skippedCount: number;
  rewrittenCount: number;
}

interface ChromeAiDownloadMonitor {
  addEventListener(
    type: 'downloadprogress',
    listener: (event: { loaded?: number; total?: number }) => void,
  ): void;
}

interface ChromeLanguageModelSession {
  prompt(input: string, opts?: { signal?: AbortSignal }): Promise<string>;
  destroy?(): void;
}

interface ChromeLanguageModelApi {
  availability?(opts?: Record<string, unknown>): Promise<string>;
  capabilities?(): Promise<{ available?: string }>;
  create(opts?: {
    systemPrompt?: string;
    initialPrompts?: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
    expectedOutputs?: Array<{ type: 'text'; languages: string[] }>;
    temperature?: number;
    topK?: number;
    signal?: AbortSignal;
    monitor?: (monitor: ChromeAiDownloadMonitor) => void;
  }): Promise<ChromeLanguageModelSession>;
}

const CHROME_AI_OUTPUT_OPTS = {
  expectedOutputs: [{ type: 'text' as const, languages: ['en'] }],
};

function getChromeAiApi(): { api: ChromeLanguageModelApi; isModern: boolean } | null {
  const g = globalThis as unknown as {
    LanguageModel?: ChromeLanguageModelApi;
    ai?: { languageModel?: ChromeLanguageModelApi };
  };
  if (g.LanguageModel) return { api: g.LanguageModel, isModern: true };
  if (g.ai?.languageModel) return { api: g.ai.languageModel, isModern: false };
  return null;
}

async function queryChromeAiAvailability(
  api: ChromeLanguageModelApi,
  isModern: boolean,
): Promise<string> {
  if (api.availability) {
    return isModern ? api.availability(CHROME_AI_OUTPUT_OPTS) : api.availability();
  }
  const cap = await api.capabilities?.();
  return cap?.available ?? 'unavailable';
}

function hasUserActivation(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {
    userActivation?: { isActive?: boolean; hasBeenActive?: boolean };
  };
  return Boolean(nav.userActivation?.isActive);
}

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

/**
 * Splits extracted blocks into context-bounded batches so both Chrome Built-in AI
 * (Gemini Nano ~2K-4K token window) and local/remote LLMs refine long articles cleanly (D-3, D-8).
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
    ? '- For valuable [CODE] or [TABLE] blocks, you MAY output "action":"rewrite" with a concise 1-2 sentence spoken summary in "spokenText" and short "reason" ("代码摘要" or "表格摘要"). Never rewrite normal prose paragraphs.'
    : '- Never rewrite blocks; only output "skip" for noise.';

  return [
    'You filter web page blocks before text-to-speech audio reading.',
    'Mark a block as "skip" ONLY when it is NOT genuine article body prose, including:',
    '1. Video/card carousel items, clickbait video titles, video durations (e.g. "07:04"), "秒懂百科" / "秒懂TA" cards;',
    '2. Encyclopedia/site UI controls, stats, disambiguation prompts ("展开5个同名词条", "浏览次数", "编辑次数", "词条统计", "相关星图");',
    '3. Ads, sponsored promos, QR code / WeChat follow / newsletter CTAs, related-article lists, cookie/login prompts, navigation breadcrumbs.',
    'Keep real article headings, definitions, narrative paragraphs, quotes, and informative lists.',
    rewriteRule,
    'Output STRICT JSON only (no markdown fences, no extra text). Omit blocks that should be kept.',
    'Example input:',
    '[b-1] (p) 展开5个同名词条',
    '[b-2] (p) 机器人动画的终极祖师爷！47年前的高达凭什么改变世界？',
    '[b-3] (p) 《机动战士高达》是日升工作室制作的原创科幻电视动画系列，首作于1979年播出。',
    'Example output:',
    '{"decisions":[{"blockId":"b-1","action":"skip","reason":"词条UI"},{"blockId":"b-2","action":"skip","reason":"视频卡片"}]}',
  ].join('\n');
}

function buildUserPrompt(title: string, batch: ReadableBlock[]): string {
  const lines = batch.map((b) => {
    const kind = b.isCode ? '[CODE] ' : b.isTable ? '[TABLE] ' : '';
    const snippet = b.text.length > 500 ? `${b.text.slice(0, 500)}…` : b.text;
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

  // Guardrail: only protect long-prose paragraphs (>= 40 chars) from wholesale accidental deletion.
  // Short card/carousel batches (like Baidu Baike video strips) are allowed to be skipped completely.
  const longProseBlocks = batch.filter(
    (b) => !b.isCode && !b.isTable && b.text.length >= 40,
  );
  const skippedLongProse = accepted.filter((item) => {
    if (item.action !== 'skip') return false;
    const b = blockMap.get(item.blockId);
    return Boolean(b && !b.isCode && !b.isTable && b.text.length >= 40);
  });
  if (longProseBlocks.length >= 4 && skippedLongProse.length / longProseBlocks.length > 0.85) {
    return accepted.filter((item) => item.action !== 'skip');
  }

  return accepted;
}

/**
 * Triggers Chrome Built-in AI (Gemini Nano) download directly inside a user click gesture
 * in Side Panel, reporting download progress (0..1) via `onProgress`.
 */
export async function downloadChromeAiModel(
  onProgress?: (fraction: number) => void,
): Promise<LlmHealthResult> {
  const startedAt = Date.now();
  const handle = getChromeAiApi();
  if (!handle) {
    return {
      ok: false,
      message: '当前 Chrome 未启用内置 AI (Prompt API)',
      latencyMs: 0,
      chromeAiAvailability: 'unavailable',
    };
  }

  try {
    const createOpts = handle.isModern
      ? {
          ...CHROME_AI_OUTPUT_OPTS,
          temperature: 0.1,
          topK: 3,
          monitor(m: ChromeAiDownloadMonitor) {
            m.addEventListener('downloadprogress', (e) => {
              const loaded = typeof e.loaded === 'number' ? e.loaded : 0;
              const total = typeof e.total === 'number' && e.total > 0 ? e.total : 1;
              const fraction = total === 1 && loaded <= 1 ? loaded : loaded / total;
              onProgress?.(Math.max(0.01, Math.min(1, fraction)));
            });
          },
        }
      : {
          monitor(m: ChromeAiDownloadMonitor) {
            m.addEventListener('downloadprogress', (e) => {
              const loaded = typeof e.loaded === 'number' ? e.loaded : 0;
              const total = typeof e.total === 'number' && e.total > 0 ? e.total : 1;
              const fraction = total === 1 && loaded <= 1 ? loaded : loaded / total;
              onProgress?.(Math.max(0.01, Math.min(1, fraction)));
            });
          },
        };

    const session = await handle.api.create(createOpts);
    session.destroy?.();
    onProgress?.(1);
    return {
      ok: true,
      message: 'Chrome 内置 AI (Gemini Nano) 已下载就绪',
      latencyMs: Date.now() - startedAt,
      chromeAiAvailability: 'available',
    };
  } catch (err) {
    return {
      ok: false,
      message: `下载失败：${err instanceof Error ? err.message : String(err)}`,
      latencyMs: Date.now() - startedAt,
      chromeAiAvailability: 'downloadable',
    };
  }
}

async function createChromeAiSession(
  systemPrompt: string,
  onDownloadProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<ChromeLanguageModelSession> {
  const handle = getChromeAiApi();
  if (!handle) {
    throw new Error('当前 Chrome 未启用内置 AI (Prompt API)，请改用本机 Ollama 或远程 API');
  }

  const avail = await queryChromeAiAvailability(handle.api, handle.isModern);
  if (avail === 'no' || avail === 'unavailable') {
    throw new Error('Chrome 内置 AI (Gemini Nano) 在当前设备不可用，请切换本机 Ollama 或远程 API');
  }

  if ((avail === 'downloadable' || avail === 'after-download') && !hasUserActivation()) {
    throw new Error(
      'Chrome 内置 AI 尚未下载，请先到「设置 → AI 正文精筛」点击「下载 Gemini Nano」（或在正文页手动点击「AI 精筛」）',
    );
  }

  const monitor = onDownloadProgress
    ? (m: ChromeAiDownloadMonitor) => {
        m.addEventListener('downloadprogress', (e) => {
          const loaded = typeof e.loaded === 'number' ? e.loaded : 0;
          const total = typeof e.total === 'number' && e.total > 0 ? e.total : 1;
          const fraction = total === 1 && loaded <= 1 ? loaded : loaded / total;
          onDownloadProgress(Math.max(0.01, Math.min(0.99, fraction)));
        });
      }
    : undefined;

  if (handle.isModern) {
    return handle.api.create({
      ...CHROME_AI_OUTPUT_OPTS,
      initialPrompts: [{ role: 'system', content: systemPrompt }],
      temperature: 0.1,
      topK: 3,
      signal,
      monitor,
    });
  }

  return handle.api.create({
    systemPrompt,
    temperature: 0.1,
    topK: 3,
    signal,
    monitor,
  });
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label}超时（>${Math.round(ms / 1000)}s）`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function resolveModelsDiscoveryUrl(baseUrl: string): string {
  const normalized = normalizeBaseUrl(baseUrl);
  // OpenCode Inference exposes its live model catalog at `/inference/go/v1/models` and
  // `/inference/v1/models`, whereas chat completions live under `/openai/v1`.
  if (normalized === 'https://opencode.ai/inference/go/openai/v1') {
    return 'https://opencode.ai/inference/go/v1/models';
  }
  if (normalized === 'https://opencode.ai/inference/openai/v1') {
    return 'https://opencode.ai/inference/v1/models';
  }
  return `${normalized}/models`;
}

function buildProviderHeaders(config: LlmConfig, includeContentType: boolean): Record<string, string> {
  const headers: Record<string, string> = {};
  if (includeContentType) {
    headers['Content-Type'] = 'application/json';
  }
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  }
  // OpenCode Go expects a stable session identifier header on requests.
  if (config.baseUrl.includes('opencode.ai/inference/go')) {
    headers['x-opencode-session'] = 'ses_webreader';
  }
  return headers;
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

  const headers = buildProviderHeaders(config, true);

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

  let res = await withTimeout(
    fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      signal,
      body: buildBody(true),
    }),
    45_000,
    'LLM 精筛',
  );

  if (res.status === 400) {
    res = await withTimeout(
      fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        signal,
        body: buildBody(false),
      }),
      45_000,
      'LLM 精筛',
    );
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
    const handle = getChromeAiApi();
    const latencyMs = Date.now() - startedAt;
    if (!handle) {
      return {
        ok: false,
        message: '未检测到 Chrome 内置 AI（可在 chrome://flags 开启 Prompt API，或改用 Ollama / 远程 API）',
        latencyMs,
        chromeAiAvailability: 'unavailable',
      };
    }
    try {
      const avail = await queryChromeAiAvailability(handle.api, handle.isModern);
      if (avail === 'available' || avail === 'readily') {
        return {
          ok: true,
          message: 'Chrome 内置 AI (Gemini Nano) 已就绪',
          latencyMs,
          chromeAiAvailability: 'available',
        };
      }
      if (avail === 'downloadable' || avail === 'downloading' || avail === 'after-download') {
        return {
          ok: true,
          message: 'Chrome 内置 AI 尚未下载，请点击右侧「下载 Gemini Nano」后再启用精筛',
          latencyMs,
          chromeAiAvailability: avail === 'downloading' ? 'downloading' : 'downloadable',
        };
      }
      return {
        ok: false,
        message: `Chrome 内置 AI 当前不可用（状态：${avail}）`,
        latencyMs,
        chromeAiAvailability: 'unavailable',
      };
    } catch (err) {
      return {
        ok: false,
        message: `检测 Chrome 内置 AI 失败（${err instanceof Error ? err.message : String(err)}）`,
        latencyMs,
        chromeAiAvailability: 'unavailable',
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
    const headers = buildProviderHeaders(config, false);
    const modelsUrl = resolveModelsDiscoveryUrl(baseUrl);

    const res = await fetchImpl(modelsUrl, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    const latencyMs = Date.now() - startedAt;

    if (res.ok) {
      const data = (await res.json().catch(() => null)) as
        | {
            data?: Array<{
              id?: string;
              type?: string;
              api?: { 'chat-completions'?: { base_url?: string } };
            }>;
          }
        | null;
      const isOpenCode = baseUrl.includes('opencode.ai/inference');
      const models = Array.isArray(data?.data)
        ? data.data
            .filter((m) => {
              if (!m?.id) return false;
              if (m.id.includes('embedding')) return false;
              if (isOpenCode && m.api && !m.api['chat-completions']?.base_url) return false;
              return true;
            })
            .map((m) => m.id!)
            .slice(0, 30)
        : undefined;
      const count = models ? models.length : null;
      return {
        ok: true,
        message:
          count !== null
            ? `连接成功（发现 ${count} 个模型，${latencyMs} ms）`
            : `连接成功（HTTP ${res.status}，${latencyMs} ms）`,
        latencyMs,
        models,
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
  const isSmallLocal = config.provider === 'chrome-ai';
  const batches = batchBlocksForLlm(
    doc.blocks,
    isSmallLocal ? 1600 : 2800,
    isSmallLocal ? 12 : 20,
  );
  if (batches.length === 0) {
    return { refinements: {}, skippedCount: 0, rewrittenCount: 0 };
  }

  const doFetch =
    options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args));
  const systemPrompt = buildSystemPrompt(config.rewriteComplexBlocks);
  const refinements: Record<string, BlockRefinement> = {};

  if (config.provider === 'chrome-ai') {
    // Reuse one session per batch (or create fresh per batch after download) with explicit download progress.
    const warmup = await createChromeAiSession(
      systemPrompt,
      (fraction) => {
        options.onProgress?.({
          completedBatches: 0,
          totalBatches: batches.length,
          fraction: fraction * 0.5,
          stageLabel: `正在下载 Chrome 内置 AI (${Math.round(fraction * 100)}%)…`,
        });
      },
      options.signal,
    );

    try {
      let parseFailures = 0;
      for (let i = 0; i < batches.length; i += 1) {
        if (options.signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        const batch = batches[i]!;
        options.onProgress?.({
          completedBatches: i,
          totalBatches: batches.length,
          fraction: Math.max(0.05, i / batches.length),
          stageLabel: `正在用 Chrome 内置 AI 精筛 (${i + 1}/${batches.length})…`,
        });

        const session =
          i === 0 ? warmup : await createChromeAiSession(systemPrompt, undefined, options.signal);
        try {
          const raw = await withTimeout(
            session.prompt(buildUserPrompt(doc.title, batch), { signal: options.signal }),
            35_000,
            'Chrome 内置 AI 精筛',
          );
          const decisions = parseRefinementResponse(raw, batch, config.rewriteComplexBlocks);
          for (const item of decisions) {
            refinements[item.blockId] = item;
          }
        } catch {
          parseFailures += 1;
        } finally {
          if (i > 0) session.destroy?.();
        }
      }
      if (parseFailures === batches.length) {
        throw new Error(
          'Chrome 内置 Gemini Nano 未能输出有效过滤结果（其对中文复杂页面支持有限，建议在设置中改用 OpenCode Go / DeepSeek / 本机 Ollama）',
        );
      }
    } finally {
      warmup.destroy?.();
    }
  } else {
    for (let i = 0; i < batches.length; i += 1) {
      if (options.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      const batch = batches[i]!;
      options.onProgress?.({
        completedBatches: i,
        totalBatches: batches.length,
        fraction: Math.max(0.05, i / batches.length),
        stageLabel: `正在用 AI 精筛正文 (${i + 1}/${batches.length})…`,
      });

      const userPrompt = buildUserPrompt(doc.title, batch);
      const raw = await promptOpenAiCompatible(
        config,
        systemPrompt,
        userPrompt,
        doFetch,
        options.signal,
      );
      const decisions = parseRefinementResponse(raw, batch, config.rewriteComplexBlocks);
      for (const item of decisions) {
        refinements[item.blockId] = item;
      }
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
