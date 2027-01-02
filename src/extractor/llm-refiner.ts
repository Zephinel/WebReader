import { assertMaySendText, isUnencrypted } from '../shared/endpoint';
import { getMessages, pickLocaleText } from '../shared/i18n';
import { formatErrorReason } from '../shared/state-transitions';
import type {
  BlockRefinement,
  LlmConfig,
  ReadableBlock,
  ReadableDocument,
  UiLocale,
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
    ? [
        '- For valuable [CODE] or [TABLE] blocks that belong to the main article, keep them in "verdicts" as "keep" AND add an entry in "rewrites": [{"blockId":"...","spokenText":"1-2句自然口语摘要","reason":"代码摘要"|"表格摘要"}]. Never rewrite normal prose paragraphs.',
      ]
    : ['- Do NOT output "rewrites".'];

  return [
    'You are a strict content editor filtering extracted web page blocks before text-to-speech audio reading.',
    'Goal: KEEP ONLY the genuine, coherent main content of this page (the actual article, encyclopedia entry body, essay, or documentation that a listener wants read aloud from start to finish), and SKIP EVERYTHING ELSE.',
    '',
    'Step 1 ("mainContentNote"): In ONE short sentence, identify what the real main body of this page is and which block IDs form it.',
    'Step 2 ("verdicts"): Classify EVERY block ID in the input as either:',
    '- "keep" — clearly part of the coherent main article / encyclopedia body.',
    '- "skip:<2-6字原因>" — NOT part of the coherent main body.',
    '',
    'You MUST mark a block as "skip:<原因>" if it is ANY of the following:',
    '1. Video / short-video / media carousel titles or descriptions (clickbait titles with "！" / "？", "【...】" video tags, fan edits, rankings, "秒懂百科" / "秒懂TA" cards).',
    '2. Embedded UGC / community / related-article feeds & teaser cards (e.g. Baidu Baike "TA说" / "分享你的世界", recommended essays/commentaries/news cards where a standalone clickbait title is followed by a 1-2 sentence excerpt jumping to unrelated opinions/subtopics instead of continuing the main body).',
    '3. Sidebar widgets, page metadata/stats/rankings, gallery captions, related-topic maps ("词条统计", "相关星图", "概述图", hot-search / software download lists).',
    '4. Site UI chrome, disambiguation links ("展开N个同名词条"), navigation, breadcrumbs, redundant short taglines repeated verbatim in the opening paragraph, ads, sponsored promos, author/WeChat/QR/newsletter CTAs, comments, copyright footers.',
    '',
    'IMPORTANT:',
    '- On noisy encyclopedia, wiki, or portal pages, 70%-95% of extracted blocks can be surrounding video strips, UGC recommendation feeds, and sidebar noise. NEVER keep noise blocks just to keep a quota; skip the entire video strip and entire recommendation feed cleanly.',
    '- Keep ALL genuine main-body headings, definitions, narrative paragraphs, informative lists, and quotes without skipping real prose.',
    ...rewriteRule,
    '',
    'Output STRICT JSON only (no markdown fences, no extra text). Format:',
    '{"mainContentNote":"《机动战士高达》百科词条正文为b-11至b-14，其余为顶部视频卡片与下方TA说推荐文章。","verdicts":{"b-1":"skip:视频卡片","b-2":"skip:视频卡片","b-11":"keep","b-15":"skip:TA说推荐"}}',
  ].join('\n');
}

function buildUserPrompt(
  doc: ReadableDocument,
  batch: ReadableBlock[],
  startOffset: number,
): string {
  const lines = batch.map((b) => {
    const kind = b.isCode ? '[CODE] ' : b.isTable ? '[TABLE] ' : '';
    const snippet = b.text.length > 450 ? `${b.text.slice(0, 450)}…` : b.text;
    return `[${b.id}] (${b.tag}) ${kind}${snippet}`;
  });
  const total = doc.blocks.length;
  const rangeLabel = `${startOffset + 1}-${startOffset + batch.length} / ${total}`;
  return [
    `Page title: ${doc.title}`,
    doc.url ? `Page URL: ${doc.url}` : '',
    `Blocks (${rangeLabel}):`,
    ...lines,
  ]
    .filter(Boolean)
    .join('\n');
}

function extractJsonPayload(raw: string, locale: UiLocale = 'zh'): unknown {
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
    throw new Error(
      pickLocaleText(
        locale,
        'AI 精筛返回的内容格式无效，请重试',
        'AI Filter returned an invalid response format. Please try again',
      ),
    );
  }
}

/**
 * Parses and validates LLM JSON verdicts/decisions against the batch's actual blocks.
 * Supports both the primary `{ verdicts, rewrites }` schema (explicit keep/skip per block)
 * and legacy `{ decisions }` arrays, enforcing strict blockId and code/table rewrite checks.
 * Throws an `Error` if `rawText` does not contain valid JSON.
 */
export function parseRefinementResponse(
  rawText: string,
  batch: ReadableBlock[],
  rewriteComplexBlocks: boolean,
  locale: UiLocale = 'zh',
): BlockRefinement[] {
  const parsed = extractJsonPayload(rawText, locale) as
    | {
        verdicts?: Record<string, unknown>;
        rewrites?: unknown;
        decisions?: unknown;
        items?: unknown;
      }
    | unknown[];

  const defaultSkipReason = pickLocaleText(locale, '非正文噪音', 'Noise');
  const defaultTableReason = pickLocaleText(locale, '表格摘要', 'Table summary');
  const defaultCodeReason = pickLocaleText(locale, '代码摘要', 'Code summary');

  const blockMap = new Map(batch.map((b) => [b.id, b]));
  const acceptedMap = new Map<string, BlockRefinement>();

  // 1. Primary schema: { verdicts: { "b-1": "keep" | "skip:原因" }, rewrites?: [...] }
  if (parsed && !Array.isArray(parsed) && parsed.verdicts && typeof parsed.verdicts === 'object') {
    for (const [rawId, rawVal] of Object.entries(parsed.verdicts)) {
      const blockId = rawId.trim();
      if (!blockMap.has(blockId) || typeof rawVal !== 'string') continue;
      const val = rawVal.trim();
      if (/^skip(?:\s*[:：\-]\s*(.*))?$/i.test(val)) {
        const match = val.match(/^skip(?:\s*[:：\-]\s*(.*))?$/i);
        const reason = match?.[1]?.trim().slice(0, 16) || defaultSkipReason;
        acceptedMap.set(blockId, { blockId, action: 'skip', reason });
      }
    }
  }

  if (
    rewriteComplexBlocks &&
    parsed &&
    !Array.isArray(parsed) &&
    Array.isArray(parsed.rewrites)
  ) {
    for (const entry of parsed.rewrites) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Record<string, unknown>;
      const blockId = typeof obj.blockId === 'string' ? obj.blockId.trim() : '';
      const block = blockMap.get(blockId);
      if (!block || (!block.isCode && !block.isTable)) continue;
      if (typeof obj.spokenText !== 'string' || obj.spokenText.trim().length < 4) continue;
      const reason =
        typeof obj.reason === 'string' && obj.reason.trim()
          ? obj.reason.trim().slice(0, 16)
          : block.isTable
            ? defaultTableReason
            : defaultCodeReason;
      acceptedMap.set(blockId, {
        blockId,
        action: 'rewrite',
        reason,
        spokenText: obj.spokenText.trim(),
      });
    }
  }

  // 2. Legacy / fallback schema: { decisions: [...] } or top-level array
  const rawList = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.decisions)
      ? parsed.decisions
      : Array.isArray(parsed?.items)
        ? parsed.items
        : [];

  for (const entry of rawList) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const blockId = typeof obj.blockId === 'string' ? obj.blockId.trim() : '';
    const block = blockMap.get(blockId);
    if (!block || acceptedMap.has(blockId)) continue;

    const action = obj.action;
    const reason =
      typeof obj.reason === 'string' && obj.reason.trim()
        ? obj.reason.trim().slice(0, 16)
        : undefined;

    if (action === 'skip') {
      acceptedMap.set(blockId, {
        blockId,
        action: 'skip',
        reason: reason ?? defaultSkipReason,
      });
    } else if (
      action === 'rewrite' &&
      rewriteComplexBlocks &&
      (block.isCode || block.isTable) &&
      typeof obj.spokenText === 'string' &&
      obj.spokenText.trim().length >= 4
    ) {
      acceptedMap.set(blockId, {
        blockId,
        action: 'rewrite',
        reason: reason ?? (block.isTable ? defaultTableReason : defaultCodeReason),
        spokenText: obj.spokenText.trim(),
      });
    }
  }

  return Array.from(acceptedMap.values());
}

/**
 * Triggers Chrome Built-in AI (Gemini Nano) download directly inside a user click gesture
 * in Side Panel, reporting download progress (`[0, 1]`) via `onProgress`.
 */
export async function downloadChromeAiModel(
  onProgress?: (fraction: number) => void,
  locale: UiLocale = 'zh',
): Promise<LlmHealthResult> {
  const startedAt = Date.now();
  const handle = getChromeAiApi();
  if (!handle) {
    return {
      ok: false,
      message: pickLocaleText(
        locale,
        '当前 Chrome 未启用内置 AI (Prompt API)',
        'Chrome Built-in AI (Prompt API) is not enabled in this browser',
      ),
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
      message: pickLocaleText(
        locale,
        'Chrome 内置 AI (Gemini Nano) 已下载就绪',
        'Chrome Built-in AI (Gemini Nano) is downloaded and ready',
      ),
      latencyMs: Date.now() - startedAt,
      chromeAiAvailability: 'available',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      message: pickLocaleText(locale, `下载失败：${msg}`, `Download failed: ${msg}`),
      latencyMs: Date.now() - startedAt,
      chromeAiAvailability: 'downloadable',
    };
  }
}

async function createChromeAiSession(
  systemPrompt: string,
  onDownloadProgress?: (fraction: number) => void,
  signal?: AbortSignal,
  locale: UiLocale = 'zh',
): Promise<ChromeLanguageModelSession> {
  const handle = getChromeAiApi();
  if (!handle) {
    throw new Error(
      pickLocaleText(
        locale,
        '当前 Chrome 未启用内置 AI (Prompt API)，请改用本机 Ollama 或云端 API',
        'Chrome Built-in AI (Prompt API) is not enabled. Use local Ollama or a Cloud API instead',
      ),
    );
  }

  const avail = await queryChromeAiAvailability(handle.api, handle.isModern);
  if (avail === 'no' || avail === 'unavailable') {
    throw new Error(
      pickLocaleText(
        locale,
        'Chrome 内置 AI (Gemini Nano) 在当前设备不可用，请切换本机 Ollama 或云端 API',
        'Chrome Built-in AI (Gemini Nano) is unavailable on this device. Switch to local Ollama or a Cloud API',
      ),
    );
  }

  if ((avail === 'downloadable' || avail === 'after-download') && !hasUserActivation()) {
    throw new Error(
      pickLocaleText(
        locale,
        'Chrome 内置 AI 尚未下载。请打开「设置」→「AI 正文精筛（可选）」，先点击「测试可用性」再点击「下载 Gemini Nano」，或在「正文」页手动点击「AI 精筛」',
        'Chrome Built-in AI is not downloaded yet. Open Settings → AI Content Filter (Optional), click Test Availability then Download Gemini Nano, or click AI Filter on the Article tab',
      ),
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

async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string,
  locale: UiLocale = 'zh',
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new Error(
                pickLocaleText(
                  locale,
                  `${label}超时（>${Math.round(ms / 1000)}s）`,
                  `${label} timed out (>${Math.round(ms / 1000)}s)`,
                ),
              ),
            ),
          ms,
        );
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
  locale: UiLocale = 'zh',
): Promise<string> {
  const baseUrl = normalizeBaseUrl(config.baseUrl);
  if (!baseUrl) {
    throw new Error(
      pickLocaleText(locale, '请先填写 AI 精筛接口地址', 'Enter the AI Filter Endpoint URL first'),
    );
  }
  assertMaySendText(config, locale);
  const model = config.model.trim();
  if (!model) {
    throw new Error(
      pickLocaleText(locale, '请先选择或填写模型名称', 'Select or enter a model name first'),
    );
  }

  const headers = buildProviderHeaders(config, true);
  const timeoutLabel = pickLocaleText(locale, 'AI 精筛', 'AI Filter');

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
    timeoutLabel,
    locale,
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
      timeoutLabel,
      locale,
    );
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      pickLocaleText(
        locale,
        `AI 精筛请求失败，HTTP ${res.status}${errText ? `：${errText.slice(0, 120)}` : ''}`,
        `AI Filter request failed (HTTP ${res.status})${errText ? `: ${errText.slice(0, 120)}` : ''}`,
      ),
    );
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error(
      pickLocaleText(locale, 'AI 精筛未返回有效内容', 'AI Filter returned empty content'),
    );
  }
  return content;
}

/**
 * Checks whether the configured AI refinement backend (Chrome Built-in AI, local Ollama/LM Studio,
 * or remote OpenAI-compatible API) is reachable, returning discovered model IDs when available.
 */
export async function testLlmConnection(
  config: LlmConfig,
  fetchImpl: typeof fetch = (...args) => globalThis.fetch(...args),
  locale: UiLocale = 'zh',
): Promise<LlmHealthResult> {
  const startedAt = Date.now();

  if (config.provider === 'chrome-ai') {
    const handle = getChromeAiApi();
    const latencyMs = Date.now() - startedAt;
    if (!handle) {
      return {
        ok: false,
        message: pickLocaleText(
          locale,
          '未检测到 Chrome 内置 AI（可在 chrome://flags 开启 Prompt API，或改用本机 Ollama / 云端 API）',
          'Chrome Built-in AI not detected (enable Prompt API in chrome://flags, or use local Ollama / Cloud API)',
        ),
        latencyMs,
        chromeAiAvailability: 'unavailable',
      };
    }
    try {
      const avail = await queryChromeAiAvailability(handle.api, handle.isModern);
      if (avail === 'available' || avail === 'readily') {
        return {
          ok: true,
          message: pickLocaleText(
            locale,
            'Chrome 内置 AI (Gemini Nano) 已就绪',
            'Chrome Built-in AI (Gemini Nano) is ready',
          ),
          latencyMs,
          chromeAiAvailability: 'available',
        };
      }
      if (avail === 'downloadable' || avail === 'downloading' || avail === 'after-download') {
        return {
          ok: true,
          message: pickLocaleText(
            locale,
            'Chrome 内置 AI 尚未下载，请点击「下载 Gemini Nano」后再启用精筛',
            'Chrome Built-in AI is not downloaded yet. Click Download Gemini Nano to enable it',
          ),
          latencyMs,
          chromeAiAvailability: avail === 'downloading' ? 'downloading' : 'downloadable',
        };
      }
      return {
        ok: false,
        message: pickLocaleText(
          locale,
          'Chrome 内置 AI 当前在此设备不可用',
          'Chrome Built-in AI is unavailable on this device',
        ),
        latencyMs,
        chromeAiAvailability: 'unavailable',
      };
    } catch (err) {
      const reason = formatErrorReason(err, undefined, locale);
      return {
        ok: false,
        message: pickLocaleText(
          locale,
          `检测 Chrome 内置 AI 失败（${reason}）`,
          `Failed to check Chrome Built-in AI (${reason})`,
        ),
        latencyMs,
        chromeAiAvailability: 'unavailable',
      };
    }
  }

  const baseUrl = normalizeBaseUrl(config.baseUrl);
  if (!baseUrl) {
    return {
      ok: false,
      message: pickLocaleText(
        locale,
        '请填写接口地址（例如 http://127.0.0.1:11434/v1）',
        'Enter Endpoint URL (e.g. http://127.0.0.1:11434/v1)',
      ),
      latencyMs: 0,
    };
  }
  if (isUnencrypted(baseUrl)) {
    return { ok: false, message: getMessages(locale).runtime.unencryptedAddress, latencyMs: 0 };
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
            ? pickLocaleText(
                locale,
                `连接成功（发现 ${count} 个模型，${latencyMs} ms）`,
                `Connected (${count} models found, ${latencyMs} ms)`,
              )
            : pickLocaleText(
                locale,
                `连接成功（HTTP ${res.status}，${latencyMs} ms）`,
                `Connected (HTTP ${res.status}, ${latencyMs} ms)`,
              ),
        latencyMs,
        models,
      };
    }
    if (res.status === 404) {
      return {
        ok: true,
        message: pickLocaleText(
          locale,
          `服务端口可达（HTTP 404，${latencyMs} ms）`,
          `Endpoint reachable (HTTP 404, ${latencyMs} ms)`,
        ),
        latencyMs,
      };
    }
    return {
      ok: false,
      message: pickLocaleText(
        locale,
        `服务返回 HTTP ${res.status}，请检查接口地址或 API Key`,
        `Server returned HTTP ${res.status}. Check Endpoint URL or API Key`,
      ),
      latencyMs,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const reason = formatErrorReason(err, undefined, locale);
    return {
      ok: false,
      message: pickLocaleText(
        locale,
        `无法连接 ${baseUrl}（${reason}）`,
        `Cannot reach ${baseUrl} (${reason})`,
      ),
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
    locale?: UiLocale;
  } = {},
): Promise<RefinementResult> {
  const locale = options.locale ?? 'zh';
  const isSmallLocal = config.provider === 'chrome-ai';
  // Give cloud & local Ollama models holistic whole-page visibility (up to 100 blocks / 16K chars)
  // so they can see the real article alongside surrounding video strips and recommendation feeds.
  const batches = batchBlocksForLlm(
    doc.blocks,
    isSmallLocal ? 1600 : 16000,
    isSmallLocal ? 12 : 100,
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
          stageLabel: pickLocaleText(
            locale,
            `正在下载 Chrome 内置 AI (${Math.round(fraction * 100)}%)…`,
            `Downloading Chrome Built-in AI (${Math.round(fraction * 100)}%)…`,
          ),
        });
      },
      options.signal,
      locale,
    );

    try {
      let parseFailures = 0;
      let offset = 0;
      for (let i = 0; i < batches.length; i += 1) {
        if (options.signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        const batch = batches[i]!;
        options.onProgress?.({
          completedBatches: i,
          totalBatches: batches.length,
          fraction: Math.max(0.05, i / batches.length),
          stageLabel: pickLocaleText(
            locale,
            `正在用 Chrome 内置 AI 精筛 (${i + 1}/${batches.length})…`,
            `Filtering with Chrome Built-in AI (${i + 1}/${batches.length})…`,
          ),
        });

        const session =
          i === 0
            ? warmup
            : await createChromeAiSession(systemPrompt, undefined, options.signal, locale);
        try {
          const raw = await withTimeout(
            session.prompt(buildUserPrompt(doc, batch, offset), { signal: options.signal }),
            35_000,
            pickLocaleText(locale, 'Chrome 内置 AI 精筛', 'Chrome Built-in AI Filter'),
            locale,
          );
          const decisions = parseRefinementResponse(raw, batch, config.rewriteComplexBlocks, locale);
          for (const item of decisions) {
            refinements[item.blockId] = item;
          }
        } catch {
          parseFailures += 1;
        } finally {
          if (i > 0) session.destroy?.();
        }
        offset += batch.length;
      }
      if (parseFailures === batches.length) {
        throw new Error(
          pickLocaleText(
            locale,
            'Chrome 内置 Gemini Nano 未能输出有效过滤结果（其对中文复杂页面支持有限，建议在设置中改用 OpenCode Go / DeepSeek / 本机 Ollama）',
            'Chrome Built-in Gemini Nano could not produce a valid filter result. Try OpenCode Go, DeepSeek, or local Ollama in Settings',
          ),
        );
      }
    } finally {
      warmup.destroy?.();
    }
  } else {
    // Run multi-batch cloud/Ollama refinement with bounded concurrency (up to 3 in-flight)
    // so long encyclopedias/articles refine ~3x faster while respecting rate limits.
    const batchOffsets: number[] = [];
    let acc = 0;
    for (const batch of batches) {
      batchOffsets.push(acc);
      acc += batch.length;
    }

    const concurrency = Math.min(3, batches.length);
    let nextIndex = 0;
    let completed = 0;

    options.onProgress?.({
      completedBatches: 0,
      totalBatches: batches.length,
      fraction: 0.05,
      stageLabel: pickLocaleText(
        locale,
        `正在用 AI 精筛正文 (1/${batches.length})…`,
        `Running AI Filter (1/${batches.length})…`,
      ),
    });

    const worker = async () => {
      while (true) {
        if (options.signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        const i = nextIndex;
        nextIndex += 1;
        if (i >= batches.length) return;

        const batch = batches[i]!;
        const userPrompt = buildUserPrompt(doc, batch, batchOffsets[i] ?? 0);
        const raw = await promptOpenAiCompatible(
          config,
          systemPrompt,
          userPrompt,
          doFetch,
          options.signal,
          locale,
        );
        const decisions = parseRefinementResponse(raw, batch, config.rewriteComplexBlocks, locale);
        for (const item of decisions) {
          refinements[item.blockId] = item;
        }
        completed += 1;
        options.onProgress?.({
          completedBatches: completed,
          totalBatches: batches.length,
          fraction: Math.max(0.08, completed / batches.length),
          stageLabel:
            completed < batches.length
              ? pickLocaleText(
                  locale,
                  `正在用 AI 精筛正文 (${completed}/${batches.length})…`,
                  `Running AI Filter (${completed}/${batches.length})…`,
                )
              : pickLocaleText(
                  locale,
                  `AI 精筛完成 (${batches.length}/${batches.length})`,
                  `AI Filter complete (${batches.length}/${batches.length})`,
                ),
        });
      }
    };

    await Promise.all(Array.from({ length: concurrency }, () => worker()));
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

  // Document-level sanity guard: never let an aberrant response wipe out 100% of a multi-block page.
  if (doc.blocks.length >= 2 && skippedCount >= doc.blocks.length) {
    throw new Error(
      pickLocaleText(
        locale,
        'AI 误将全部段落标记为跳过，已自动保留原文',
        'AI Filter mistakenly marked all paragraphs to skip; original article preserved',
      ),
    );
  }

  return { refinements, skippedCount, rewrittenCount };
}
