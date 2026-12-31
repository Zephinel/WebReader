import { createMemo, createSignal, For, onSettled, Show } from 'solid-js';
import {
  downloadChromeAiModel,
  refineDocumentBlocks,
  testLlmConnection,
  type LlmHealthResult,
} from '../../src/extractor/llm-refiner';
import {
  CLOUD_TTS_PRESETS,
  formatBytes,
  KOKORO_VOICES,
  LLM_PROVIDER_PRESETS,
  MILI_VOICES,
  resolveCloudTtsPreset,
  resolveLlmPreset,
  SIDECAR_KOKORO_VOICES,
  SIDECAR_QWEN3_VOICES,
} from '../../src/shared/catalog';
import {
  createEmptySnapshot,
  formatEngineStatusLine,
  getCloudTtsStatusBadge,
} from '../../src/shared/state-transitions';
import {
  createRecommendedSettings,
  DEFAULT_SETTINGS,
  detectHostPlatform,
  mergeSettings,
  MLX_KOKORO_SIDECAR_PRESET,
  MLX_QWEN3_SIDECAR_PRESET,
  WINDOWS_KOKORO_SIDECAR_PRESET,
  WINDOWS_QWEN3_SIDECAR_PRESET,
} from '../../src/shared/storage';
import type {
  CloudTtsPresetId,
  CodeBlockPolicy,
  KokoroDevicePreference,
  LlmPresetId,
  LocalModelId,
  LocalModelStatusMap,
  MiliVoiceId,
  PlaybackSnapshot,
  RuntimeMessage,
  TtsRoutingMode,
  WebReaderSettings,
} from '../../src/shared/types';
import {
  testCloudTtsConnection,
  type CloudTtsHealthResult,
} from '../../src/tts/cloud-tts-provider';
import type { SidecarHealthResult } from '../../src/tts/openai-sidecar-provider';
import { NoticeBanner } from '../../src/ui/NoticeBanner';

const SESSION_STORE_KEY = 'webreader_session_state_v1';

// Kick off initial state fetch at module load (before Solid mounts) so Side Panel paints immediately.
const eagerStatePromise: Promise<
  { snapshot?: PlaybackSnapshot; settings?: WebReaderSettings } | undefined
> =
  typeof chrome !== 'undefined' && chrome.runtime?.sendMessage
    ? (chrome.runtime
        .sendMessage({ type: 'GET_STATE' } satisfies RuntimeMessage)
        .catch(() => undefined) as Promise<
        { snapshot?: PlaybackSnapshot; settings?: WebReaderSettings } | undefined
      >)
    : Promise.resolve(undefined);

const eagerSessionPromise: Promise<PlaybackSnapshot | null> =
  typeof chrome !== 'undefined' && chrome.storage?.session
    ? chrome.storage.session
        .get(SESSION_STORE_KEY)
        .then((data) => {
          const saved = data[SESSION_STORE_KEY] as
            | { activeTabId?: number | null; sessions?: Record<string, PlaybackSnapshot> }
            | undefined;
          if (!saved || typeof saved.activeTabId !== 'number') return null;
          return saved.sessions?.[String(saved.activeTabId)] ?? null;
        })
        .catch(() => null)
    : Promise.resolve(null);

const EMPTY_SNAPSHOT: PlaybackSnapshot = createEmptySnapshot(null);

const INITIAL_MODEL_STATUSES: LocalModelStatusMap = {
  'mili-tts': {
    id: 'mili-tts',
    label: 'mili-tts（中文极速）',
    status: 'not-downloaded',
    progress: 0,
    cachedBytes: 0,
    estimatedBytes: 7_023_776,
    backend: 'wasm-simd',
    errorMessage: null,
  },
  kokoro: {
    id: 'kokoro',
    label: 'Kokoro-82M-v1.1-zh（中英混排）',
    status: 'not-downloaded',
    progress: 0,
    cachedBytes: 0,
    estimatedBytes: 339_369_442,
    backend: undefined,
    errorMessage: null,
  },
};

const QUICK_RATES = [1.0, 1.25, 1.5, 1.75] as const;
const CUSTOM_MODEL_SENTINEL = '__custom__';
const INITIAL_VISIBLE_BLOCKS = 80;
const VISIBLE_BLOCKS_STEP = 120;

function isSameDocument(
  a: PlaybackSnapshot['document'],
  b: PlaybackSnapshot['document'],
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.url !== b.url || a.title !== b.title || a.blocks.length !== b.blocks.length) {
    return false;
  }
  const len = a.blocks.length;
  if (len === 0) return true;
  return (
    a.blocks[0]?.id === b.blocks[0]?.id &&
    a.blocks[len - 1]?.id === b.blocks[len - 1]?.id &&
    a.blocks[0]?.text === b.blocks[0]?.text
  );
}

function sameStringArray(a?: string[], b?: string[]): boolean {
  const listA = a ?? [];
  const listB = b ?? [];
  if (listA === listB) return true;
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i += 1) {
    if (listA[i] !== listB[i]) return false;
  }
  return true;
}

function mergeSnapshotPreservingDoc(
  prev: PlaybackSnapshot,
  next: PlaybackSnapshot,
): PlaybackSnapshot {
  const prevRefinements = prev.refinements ?? {};
  const nextRefinements = next.refinements ?? {};
  const prevSkipped = prev.skippedBlockIds ?? [];
  const nextSkipped = next.skippedBlockIds ?? [];

  const sameDoc = isSameDocument(prev.document, next.document);
  const sameSkipped = sameStringArray(prevSkipped, nextSkipped);
  const sameRefinementStatus =
    prev.refinementStatus === next.refinementStatus &&
    Object.keys(prevRefinements).length === Object.keys(nextRefinements).length;

  return {
    ...EMPTY_SNAPSHOT,
    ...next,
    document: sameDoc ? prev.document : next.document,
    skippedBlockIds: sameSkipped ? prevSkipped : nextSkipped,
    refinements: sameDoc && sameRefinementStatus ? prevRefinements : nextRefinements,
  };
}

async function ensureRemoteOriginPermission(
  baseUrl: string,
  extraOrigins?: ReadonlyArray<string>,
): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.permissions?.request) return true;
  try {
    const origins = new Set<string>();
    if (extraOrigins && extraOrigins.length > 0) {
      for (const o of extraOrigins) origins.add(o);
    } else {
      const parsed = new URL(baseUrl.trim());
      if (
        parsed.protocol !== 'https:' ||
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1'
      ) {
        return true;
      }
      origins.add(`${parsed.origin}/*`);
    }
    const list = Array.from(origins);
    const already = await chrome.permissions.contains({ origins: list });
    if (already) return true;
    return await chrome.permissions.request({ origins: list });
  } catch {
    return true;
  }
}

async function playPreviewAudio(buffer: ArrayBuffer): Promise<void> {
  if (typeof AudioContext === 'undefined') return;
  const ctx = new AudioContext();
  try {
    const decoded = await ctx.decodeAudioData(buffer.slice(0));
    const source = ctx.createBufferSource();
    source.buffer = decoded;
    source.connect(ctx.destination);
    await new Promise<void>((resolve) => {
      source.onended = () => resolve();
      source.start();
    });
  } finally {
    await ctx.close().catch(() => {});
  }
}

export function App() {
  const hostPlatform = detectHostPlatform();
  const [tab, setTab] = createSignal<'reader' | 'settings'>('reader');
  const [sidecarPlatformTab, setSidecarPlatformTab] = createSignal<'macos' | 'windows'>(
    hostPlatform === 'macos' ? 'macos' : 'windows',
  );
  const [showLlmSettings, setShowLlmSettings] = createSignal(false);
  const [showAdvanced, setShowAdvanced] = createSignal(false);
  const [visibleBlockLimit, setVisibleBlockLimit] = createSignal(INITIAL_VISIBLE_BLOCKS);
  const [hideSkipped, setHideSkipped] = createSignal(false);
  const [snapshot, setSnapshot] = createSignal<PlaybackSnapshot>(EMPTY_SNAPSHOT);
  const [settings, setSettings] = createSignal<WebReaderSettings>(DEFAULT_SETTINGS);
  const [modelStatuses, setModelStatuses] = createSignal<LocalModelStatusMap>(INITIAL_MODEL_STATUSES);
  const [sidecarTest, setSidecarTest] = createSignal<SidecarHealthResult | null>(null);
  const [testingSidecar, setTestingSidecar] = createSignal(false);
  const [cloudTtsTest, setCloudTtsTest] = createSignal<CloudTtsHealthResult | null>(null);
  const [testingCloudTts, setTestingCloudTts] = createSignal(false);
  const [llmTest, setLlmTest] = createSignal<LlmHealthResult | null>(null);
  const [testingLlm, setTestingLlm] = createSignal(false);
  const [discoveredLlmModels, setDiscoveredLlmModels] = createSignal<string[]>([]);
  const [customModelMode, setCustomModelMode] = createSignal(false);
  const [downloadingChromeAi, setDownloadingChromeAi] = createSignal(false);
  const [chromeAiDownloadPct, setChromeAiDownloadPct] = createSignal(0);
  const [localRefining, setLocalRefining] = createSignal(false);

  const refreshModelStatuses = () => {
    void chrome.runtime
      .sendMessage({ type: 'GET_MODEL_STATUSES' } satisfies RuntimeMessage)
      .then((res: { ok?: boolean; statuses?: LocalModelStatusMap } | undefined) => {
        if (res?.statuses) setModelStatuses(res.statuses);
      })
      .catch(() => {});
  };

  const probeSidecar = (cfg = settings().sidecar) => {
    if (!cfg.baseUrl.trim()) {
      setSidecarTest(null);
      return;
    }
    setTestingSidecar(true);
    void chrome.runtime
      .sendMessage({ type: 'TEST_SIDECAR', config: cfg } satisfies RuntimeMessage)
      .then((res: SidecarHealthResult | undefined) => {
        if (res) setSidecarTest(res);
      })
      .catch(() => {})
      .finally(() => setTestingSidecar(false));
  };

  const runLlmTest = async () => {
    const cfg = settings().llm;
    setTestingLlm(true);
    setLlmTest(null);
    try {
      if (cfg.provider === 'chrome-ai') {
        const res = await testLlmConnection(cfg);
        setLlmTest(res);
        return;
      }
      if (cfg.provider === 'openai-compatible') {
        const granted = await ensureRemoteOriginPermission(cfg.baseUrl);
        if (!granted) {
          setLlmTest({ ok: false, message: '未授予该域名的访问权限，请允许后重试', latencyMs: 0 });
          return;
        }
      }
      const res = (await chrome.runtime.sendMessage({
        type: 'TEST_LLM',
        config: cfg,
      } satisfies RuntimeMessage)) as LlmHealthResult | undefined;
      if (res) {
        setLlmTest(res);
        if (res.models && res.models.length > 0) {
          setDiscoveredLlmModels(res.models);
        }
      }
    } finally {
      setTestingLlm(false);
    }
  };

  const triggerChromeAiDownload = async () => {
    setDownloadingChromeAi(true);
    setChromeAiDownloadPct(2);
    try {
      const res = await downloadChromeAiModel((fraction) => {
        setChromeAiDownloadPct(Math.max(2, Math.round(fraction * 100)));
      });
      setLlmTest(res);
    } finally {
      setDownloadingChromeAi(false);
    }
  };

  const triggerAiRefine = async () => {
    const cfg = settings().llm;
    const doc = snapshot().document;
    if (!doc) return;

    // Run Chrome Built-in AI directly in the Side Panel window so Chrome's user-activation
    // gesture is preserved when `LanguageModel` is `downloadable` or prompts interactively.
    if (cfg.provider === 'chrome-ai') {
      setLocalRefining(true);
      setSnapshot((prev) => ({
        ...prev,
        refinementStatus: 'refining',
        notice: { kind: 'progress', text: '正在连接 Chrome 内置 AI…', progress: 0.08 },
        noticeMessage: '正在连接 Chrome 内置 AI…',
      }));
      try {
        const result = await refineDocumentBlocks(doc, cfg, {
          onProgress: (p) => {
            const text =
              p.stageLabel ||
              `正在用 Chrome 内置 AI 精筛 (${Math.min(p.completedBatches + 1, p.totalBatches)}/${p.totalBatches})…`;
            setSnapshot((prev) => ({
              ...prev,
              notice: { kind: 'progress', text, progress: p.fraction },
              noticeMessage: text,
            }));
          },
        });
        await chrome.runtime.sendMessage({
          type: 'APPLY_REFINEMENT',
          refinements: result.refinements,
          skippedCount: result.skippedCount,
          rewrittenCount: result.rewrittenCount,
        } satisfies RuntimeMessage);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setSnapshot((prev) => ({
          ...prev,
          refinementStatus: 'error',
          notice: { kind: 'warning', text: `AI 精筛未完成：${msg}` },
          noticeMessage: `AI 精筛未完成：${msg}`,
        }));
      } finally {
        setLocalRefining(false);
      }
      return;
    }

    if (cfg.provider === 'openai-compatible') {
      const granted = await ensureRemoteOriginPermission(cfg.baseUrl);
      if (!granted) return;
    }
    await chrome.runtime
      .sendMessage({ type: 'REFINE_CONTENT' } satisfies RuntimeMessage)
      .catch(() => {});
  };

  onSettled(() => {
    let resolvedFromBackground = false;

    void eagerSessionPromise.then((cached) => {
      if (cached && !resolvedFromBackground) {
        setSnapshot((prev) => mergeSnapshotPreservingDoc(prev, { ...prev, ...cached }));
      }
    });

    void eagerStatePromise.then((res) => {
      resolvedFromBackground = true;
      if (res?.snapshot) {
        setSnapshot((prev) => mergeSnapshotPreservingDoc(prev, res.snapshot!));
      }
      if (res?.settings) setSettings(mergeSettings(DEFAULT_SETTINGS, res.settings));
    });

    const onMessage = (message: RuntimeMessage) => {
      if (message.type === 'STATE_UPDATED') {
        resolvedFromBackground = true;
        setSnapshot((prev) => {
          const sameDoc = isSameDocument(prev.document, message.snapshot.document);
          if (!sameDoc) {
            setVisibleBlockLimit(INITIAL_VISIBLE_BLOCKS);
          }
          return mergeSnapshotPreservingDoc(prev, message.snapshot);
        });
      } else if (message.type === 'MODEL_STATUS_UPDATED') {
        setModelStatuses(message.statuses);
      }
    };
    chrome.runtime.onMessage.addListener(onMessage);
    return () => chrome.runtime.onMessage.removeListener(onMessage);
  });

  const isPlaying = () => snapshot().status === 'playing' || snapshot().status === 'loading';
  const skippedSet = createMemo(() => new Set(snapshot().skippedBlockIds));
  const filteredBlocks = createMemo(() => {
    const blocks = snapshot().document?.blocks ?? [];
    if (!hideSkipped()) return blocks;
    const skipped = skippedSet();
    return blocks.filter((b) => !skipped.has(b.id));
  });
  const effectiveVisibleLimit = createMemo(() => {
    const list = filteredBlocks();
    const limit = visibleBlockLimit();
    const activeId = snapshot().currentBlockId;
    if (!activeId) return limit;
    const activeIdx = list.findIndex((b) => b.id === activeId);
    if (activeIdx >= limit) return activeIdx + 40;
    return limit;
  });
  const visibleBlocks = createMemo(() =>
    filteredBlocks().slice(0, effectiveVisibleLimit()),
  );
  const remainingBlockCount = createMemo(() =>
    Math.max(0, filteredBlocks().length - visibleBlocks().length),
  );
  const miliStatus = () => modelStatuses()['mili-tts'];
  const kokoroStatus = () => modelStatuses().kokoro;
  const sidecarOnline = () => Boolean(sidecarTest()?.ok);
  const totalCachedBytes = () => miliStatus().cachedBytes + kokoroStatus().cachedBytes;

  const autoSummaryBadge = () => {
    if (settings().sidecar.enabled && sidecarOnline()) return '本机在线';
    if (miliStatus().status === 'ready' || kokoroStatus().status === 'ready') return '离线已就绪';
    return '系统语音';
  };

  const patchSettings = async (patch: Partial<WebReaderSettings>) => {
    // Apply optimistically so controls update in-place with zero async flicker.
    setSettings((prev) => mergeSettings(prev, patch));
    const res = (await chrome.runtime.sendMessage({
      type: 'UPDATE_SETTINGS',
      patch,
    } satisfies RuntimeMessage)) as { ok: boolean; settings?: WebReaderSettings } | undefined;
    if (res?.settings) setSettings(mergeSettings(DEFAULT_SETTINGS, res.settings));
  };

  const selectRoutingMode = (mode: TtsRoutingMode) => {
    if (mode === 'sidecar') {
      const nextSidecar = { ...settings().sidecar, enabled: true };
      void patchSettings({ routingMode: 'sidecar', sidecar: nextSidecar });
      probeSidecar(nextSidecar);
      return;
    }
    if (mode === 'cloud-tts') {
      const cfg = settings().cloudTts;
      const preset = resolveCloudTtsPreset(cfg);
      if (cfg.baseUrl.trim()) {
        void ensureRemoteOriginPermission(cfg.baseUrl, preset.permissionOrigins);
      }
    }
    void patchSettings({ routingMode: mode });
  };

  const activeCloudTtsPreset = createMemo(() => resolveCloudTtsPreset(settings().cloudTts));
  const cloudTtsStatusBadge = createMemo(() => getCloudTtsStatusBadge(settings().cloudTts));

  const activeCloudTtsVoices = createMemo(() => {
    const preset = activeCloudTtsPreset();
    const model = settings().cloudTts.model.trim().toLowerCase();
    if (preset.id === 'dashscope-cn' || preset.id === 'dashscope-intl') {
      if (model.startsWith('qwen-audio-4')) {
        return preset.voices.filter((v) => v.id.endsWith('_v4'));
      }
      if (model.startsWith('qwen-audio-3.1')) {
        return preset.voices.filter((v) => v.id.endsWith('_v3.1'));
      }
      return preset.voices.filter((v) => !v.id.includes('_v'));
    }
    if (preset.id === 'deepinfra') {
      if (model.includes('mimo')) {
        return preset.voices.filter((v) => v.label.includes('MiMo'));
      }
      if (model.includes('qwen')) {
        return preset.voices.filter((v) => v.label.includes('Qwen3'));
      }
      if (model.includes('kokoro')) {
        return preset.voices.filter((v) => v.label.includes('Kokoro'));
      }
    }
    return preset.voices;
  });

  const selectCloudTtsPreset = (presetId: CloudTtsPresetId) => {
    const preset = CLOUD_TTS_PRESETS.find((p) => p.id === presetId) ?? CLOUD_TTS_PRESETS[0]!;
    setCloudTtsTest(null);
    const prev = settings().cloudTts;
    void patchSettings({
      cloudTts: {
        ...prev,
        presetId: preset.id,
        protocol: preset.protocol,
        baseUrl: preset.id === 'custom' ? prev.baseUrl : preset.baseUrl,
        model: preset.defaultModel || prev.model,
        voice: preset.id === 'custom' ? prev.voice : preset.defaultVoice,
      },
    });
  };

  const runCloudTtsTest = async () => {
    const cfg = settings().cloudTts;
    const preset = resolveCloudTtsPreset(cfg);
    const targetUrl = cfg.baseUrl.trim() || preset.baseUrl;
    if (targetUrl) {
      const granted = await ensureRemoteOriginPermission(targetUrl, preset.permissionOrigins);
      if (!granted) {
        setCloudTtsTest({
          ok: false,
          message: '未授予该云端域名的访问权限，请允许后重试',
          latencyMs: 0,
        });
        return;
      }
    }
    setTestingCloudTts(true);
    try {
      const res = await testCloudTtsConnection({
        ...cfg,
        protocol: cfg.protocol || preset.protocol,
        baseUrl: targetUrl,
      });
      setCloudTtsTest(res);
      if (res.ok && res.audio) {
        void playPreviewAudio(res.audio.buffer).catch(() => {});
      }
    } finally {
      setTestingCloudTts(false);
    }
  };

  const setPlaybackRate = (rate: number) => {
    void patchSettings({ playbackRate: rate });
    chrome.runtime
      .sendMessage({ type: 'SET_PLAYBACK_RATE', rate } satisfies RuntimeMessage)
      .catch(() => {});
  };

  const triggerModelDownload = async (modelId: LocalModelId) => {
    setModelStatuses((prev) => ({
      ...prev,
      [modelId]: {
        ...prev[modelId],
        status: 'downloading',
        progress: Math.max(0.02, prev[modelId].progress),
        errorMessage: null,
      },
    }));
    const res = (await chrome.runtime
      .sendMessage({ type: 'DOWNLOAD_MODEL', modelId } satisfies RuntimeMessage)
      .catch(() => undefined)) as { ok?: boolean; statuses?: LocalModelStatusMap } | undefined;
    if (res?.statuses) setModelStatuses(res.statuses);
  };

  const triggerClearCache = async (modelId: LocalModelId | 'all') => {
    const prevBytes =
      modelId === 'all'
        ? totalCachedBytes()
        : modelId === 'mili-tts'
          ? miliStatus().cachedBytes
          : kokoroStatus().cachedBytes;
    const res = (await chrome.runtime
      .sendMessage({ type: 'CLEAR_MODEL_CACHE', modelId } satisfies RuntimeMessage)
      .catch(() => undefined)) as { ok?: boolean; statuses?: LocalModelStatusMap } | undefined;
    if (res?.statuses) setModelStatuses(res.statuses);

    // If the user deleted the currently pinned offline engine, switch back to auto cleanly.
    if (
      (modelId === 'all' &&
        (settings().routingMode === 'mili-tts' || settings().routingMode === 'kokoro')) ||
      settings().routingMode === modelId
    ) {
      void patchSettings({ routingMode: 'auto' });
    }

    const label =
      modelId === 'all'
        ? '全部离线模型'
        : modelId === 'mili-tts'
          ? '离线中文模型 (mili-tts)'
          : '离线双语模型 (Kokoro)';
    const text = `已删除 ${label}${prevBytes > 0 ? `（释放 ${formatBytes(prevBytes)}）` : ''}`;
    setSnapshot((prev) => ({
      ...prev,
      notice: { kind: 'success', text, expiresAt: Date.now() + 3000 },
      noticeMessage: text,
    }));
  };

  const openChromeOnDeviceInternals = () => {
    if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
      void chrome.tabs.create({ url: 'chrome://on-device-internals' });
    }
  };

  const resetToRecommended = () => {
    const recommended = createRecommendedSettings();
    void patchSettings(recommended).then(() => {
      refreshModelStatuses();
      probeSidecar(recommended.sidecar);
    });
  };

  const activeSidecarPreset = () =>
    settings().sidecar.model.toLowerCase().includes('qwen3') ? 'qwen3' : 'kokoro';

  const sidecarVoiceOptions = () => {
    const base =
      activeSidecarPreset() === 'qwen3' ? SIDECAR_QWEN3_VOICES : SIDECAR_KOKORO_VOICES;
    const current = settings().sidecar.voice.trim();
    if (current && !base.some((v) => v.id.toLowerCase() === current.toLowerCase())) {
      return [{ id: current, label: `${current}（自定义）` }, ...base];
    }
    return base;
  };

  const activeLlmPreset = () => resolveLlmPreset(settings().llm);

  const llmModelOptions = () => {
    const preset = activeLlmPreset();
    const items: Array<{ id: string; label: string }> = [...preset.models];
    const seen = new Set(items.map((m) => m.id));
    for (const id of discoveredLlmModels()) {
      if (!seen.has(id)) {
        seen.add(id);
        items.push({ id, label: id });
      }
    }
    const current = settings().llm.model.trim();
    if (current && !seen.has(current)) {
      items.unshift({ id: current, label: `${current}（当前）` });
    }
    return items;
  };

  const selectLlmPreset = (presetId: LlmPresetId) => {
    const preset = LLM_PROVIDER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setLlmTest(null);
    setDiscoveredLlmModels([]);
    setCustomModelMode(preset.id === 'custom');
    void patchSettings({
      llm: {
        ...settings().llm,
        presetId: preset.id,
        provider: preset.provider,
        baseUrl: preset.id === 'custom' ? settings().llm.baseUrl : preset.baseUrl,
        model: preset.defaultModel || settings().llm.model,
        apiKey: preset.needsApiKey ? settings().llm.apiKey : '',
      },
    });
  };

  const activeEngineLabel = () => formatEngineStatusLine(snapshot());

  return (
    <div class="relative flex h-screen flex-col bg-zinc-950 text-zinc-100">
      <header class="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
        <div class="flex min-w-0 flex-1 items-center gap-2.5 pr-2">
          <img
            src="/icon/128.png"
            alt=""
            width="36"
            height="36"
            draggable={false}
            class="h-9 w-9 shrink-0 select-none"
          />
          <div class="min-w-0 flex-1">
            <h1 class="text-sm font-semibold leading-tight tracking-tight text-white">WebReader</h1>
            <div class="mt-0.5 flex items-center gap-1.5 text-[11px] text-zinc-400">
              <span
                class={[
                  'h-1.5 w-1.5 shrink-0 rounded-full',
                  {
                    'bg-emerald-400': snapshot().status === 'playing',
                    'animate-pulse bg-amber-400':
                      snapshot().status === 'loading' || snapshot().status === 'extracting',
                    'bg-red-400': snapshot().status === 'error',
                    'bg-zinc-600':
                      snapshot().status === 'idle' || snapshot().status === 'paused',
                  },
                ]}
              />
              <span class="truncate">{activeEngineLabel()}</span>
            </div>
          </div>
        </div>
        <div class="flex rounded-lg bg-zinc-900 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setTab('reader')}
            class={[
              'rounded-md px-2.5 py-1 transition',
              {
                'bg-zinc-800 text-white': tab() === 'reader',
                'text-zinc-400 hover:text-zinc-200': tab() !== 'reader',
              },
            ]}
          >
            正文
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('settings');
              refreshModelStatuses();
              if (settings().sidecar.enabled) probeSidecar();
            }}
            class={[
              'rounded-md px-2.5 py-1 transition',
              {
                'bg-zinc-800 text-white': tab() === 'settings',
                'text-zinc-400 hover:text-zinc-200': tab() !== 'settings',
              },
            ]}
          >
            设置
          </button>
        </div>
      </header>

      {/* Overlay toast so notices never shift Side Panel content up/down */}
      <div class="pointer-events-none fixed inset-x-3 bottom-3 z-50">
        <div class="pointer-events-auto">
          <NoticeBanner
            notice={snapshot().notice}
            errorMessage={snapshot().errorMessage}
            variant="pill"
          />
        </div>
      </div>

      <Show when={tab() === 'reader'}>
        <div class="flex items-center gap-2 border-b border-zinc-800/80 px-4 py-2.5">
          <button
            type="button"
            onClick={() => {
              const status = snapshot().status;
              if (status === 'playing' || status === 'loading') {
                chrome.runtime.sendMessage({ type: 'PAUSE_READING' } satisfies RuntimeMessage).catch(() => {});
              } else if (status === 'paused') {
                chrome.runtime.sendMessage({ type: 'RESUME_READING' } satisfies RuntimeMessage).catch(() => {});
              } else {
                chrome.runtime.sendMessage({ type: 'START_READING' } satisfies RuntimeMessage).catch(() => {});
              }
            }}
            class="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
          >
            {isPlaying() ? '暂停' : '开始朗读'}
          </button>

          <button
            type="button"
            onClick={() => chrome.runtime.sendMessage({ type: 'STEP_PARAGRAPH', delta: -1 } satisfies RuntimeMessage).catch(() => {})}
            class="rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900"
          >
            上一段
          </button>

          <button
            type="button"
            onClick={() => chrome.runtime.sendMessage({ type: 'STEP_PARAGRAPH', delta: 1 } satisfies RuntimeMessage).catch(() => {})}
            class="rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900"
          >
            下一段
          </button>

          <div class="ml-auto flex items-center gap-1.5">
            <Show when={snapshot().document}>
              <button
                type="button"
                disabled={localRefining() || snapshot().refinementStatus === 'refining'}
                onClick={() => void triggerAiRefine()}
                title="用 AI 过滤广告/推广并口语化代码与表格"
                class={[
                  'rounded-lg border px-2 py-1.5 text-xs font-medium transition disabled:opacity-50',
                  {
                    'border-emerald-500/50 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20':
                      snapshot().refinementStatus === 'done',
                    'border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20':
                      snapshot().refinementStatus !== 'done',
                  },
                ]}
              >
                {localRefining() || snapshot().refinementStatus === 'refining' ? '精筛中…' : 'AI 精筛'}
              </button>
              <Show when={snapshot().refinementStatus === 'done'}>
                <button
                  type="button"
                  title="还原为 AI 精筛前的原始正文"
                  onClick={() =>
                    chrome.runtime
                      .sendMessage({ type: 'CLEAR_REFINEMENT' } satisfies RuntimeMessage)
                      .catch(() => {})
                  }
                  class="rounded-lg border border-zinc-800 px-2 py-1.5 text-xs text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
                >
                  还原
                </button>
              </Show>
            </Show>

            <button
              type="button"
              onClick={() => chrome.runtime.sendMessage({ type: 'START_READING' } satisfies RuntimeMessage).catch(() => {})}
              class="rounded-lg border border-zinc-800 px-2 py-1.5 text-xs text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
            >
              重新提取
            </button>
          </div>
        </div>

        <main class="flex-1 space-y-2 overflow-y-auto px-4 py-3">
          <Show
            when={snapshot().document}
            fallback={
              <div class="rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-400">
                <p class="mb-3">尚未提取当前网页正文。</p>
                <button
                  type="button"
                  onClick={() => chrome.runtime.sendMessage({ type: 'START_READING' } satisfies RuntimeMessage).catch(() => {})}
                  class="rounded-lg bg-amber-500 px-3 py-1.5 font-medium text-zinc-950 hover:bg-amber-400"
                >
                  提取并朗读当前页
                </button>
              </div>
            }
          >
            {(doc) => (
              <>
                <div class="flex items-start justify-between gap-2 pb-1">
                  <div class="min-w-0">
                    <h2 class="text-sm font-semibold text-white">{doc().title}</h2>
                    <Show when={doc().byline}>
                      <p class="mt-0.5 text-[11px] text-zinc-400">{doc().byline}</p>
                    </Show>
                  </div>
                  <Show when={skippedSet().size > 0}>
                    <button
                      type="button"
                      onClick={() => setHideSkipped((v) => !v)}
                      class={[
                        'shrink-0 rounded-md border px-2 py-0.5 text-[10px] transition',
                        {
                          'border-amber-500/50 bg-amber-500/15 text-amber-200': hideSkipped(),
                          'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200':
                            !hideSkipped(),
                        },
                      ]}
                    >
                      {hideSkipped()
                        ? `已隐藏 ${skippedSet().size} 段`
                        : `隐藏已过滤 (${skippedSet().size})`}
                    </button>
                  </Show>
                </div>

                <For each={visibleBlocks()}>
                  {(block) => {
                    const refinement = () => snapshot().refinements?.[block.id];
                    const displayText =
                      block.isTable && block.text.length > 260
                        ? `${block.text.slice(0, 260)}…`
                        : block.text;
                    return (
                      <div
                        style={{
                          'content-visibility': 'auto',
                          'contain-intrinsic-size': 'auto 68px',
                        }}
                        class={[
                          'group flex items-start gap-2 rounded-xl border p-2.5 text-xs leading-relaxed',
                          {
                            'border-amber-500/70 bg-amber-500/12 text-white': snapshot().currentBlockId === block.id,
                            'border-zinc-800/80 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700':
                              snapshot().currentBlockId !== block.id,
                            'opacity-45 line-through': skippedSet().has(block.id),
                          },
                        ]}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            chrome.runtime
                              .sendMessage({ type: 'JUMP_TO_BLOCK', blockId: block.id } satisfies RuntimeMessage)
                              .catch(() => {})
                          }
                          class="flex-1 text-left"
                        >
                          <Show when={block.isCode}>
                            <span class="mr-1.5 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-amber-300">
                              代码
                            </span>
                          </Show>
                          <Show when={block.isTable}>
                            <span class="mr-1.5 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-sky-300">
                              表格
                            </span>
                          </Show>
                          <Show when={refinement()?.action === 'skip'}>
                            <span class="mr-1.5 inline-block rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300 no-underline">
                              AI 过滤 · {refinement()?.reason || '噪音'}
                            </span>
                          </Show>
                          <Show when={refinement()?.action === 'rewrite'}>
                            <span class="mr-1.5 inline-block rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                              AI 口语摘要
                            </span>
                          </Show>
                          {displayText}
                          <Show when={refinement()?.action === 'rewrite' && refinement()?.spokenText}>
                            <p class="mt-1.5 rounded-lg border border-emerald-500/25 bg-emerald-950/40 px-2 py-1 text-[11px] text-emerald-200">
                              朗读版：{refinement()?.spokenText}
                            </p>
                          </Show>
                        </button>

                        <button
                          type="button"
                          title={skippedSet().has(block.id) ? '恢复朗读此段' : '跳过此段'}
                          onClick={() =>
                            chrome.runtime
                              .sendMessage({ type: 'TOGGLE_SKIP_BLOCK', blockId: block.id } satisfies RuntimeMessage)
                              .catch(() => {})
                          }
                          class="shrink-0 rounded px-1.5 py-0.5 text-[10px] text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
                        >
                          {skippedSet().has(block.id) ? '恢复' : '跳过'}
                        </button>
                      </div>
                    );
                  }}
                </For>

                <Show when={remainingBlockCount() > 0}>
                  <div class="flex items-center justify-center gap-2 pt-2 pb-12">
                    <button
                      type="button"
                      onClick={() => setVisibleBlockLimit((n) => n + VISIBLE_BLOCKS_STEP)}
                      class="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-[11px] text-zinc-300 hover:border-zinc-700 hover:text-white"
                    >
                      加载更多（剩余 {remainingBlockCount()} 段）
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisibleBlockLimit(filteredBlocks().length)}
                      class="rounded-lg border border-zinc-800/70 px-2.5 py-1.5 text-[11px] text-zinc-400 hover:text-zinc-200"
                    >
                      展开全部
                    </button>
                  </div>
                </Show>
              </>
            )}
          </Show>
        </main>
      </Show>

      <Show when={tab() === 'settings'}>
        <main class="flex-1 space-y-4 overflow-y-auto px-4 py-4 text-xs">
          {/* 1. 语音方案 */}
          <section class="space-y-2">
            <h2 class="font-semibold text-zinc-200">语音方案</h2>

            {/* 智能自动（默认推荐） */}
            <div
              class={[
                'rounded-xl border p-3 transition',
                {
                  'border-amber-500/70 bg-amber-500/8': settings().routingMode === 'auto',
                  'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700':
                    settings().routingMode !== 'auto',
                },
              ]}
            >
              <button
                type="button"
                onClick={() => selectRoutingMode('auto')}
                class="flex w-full items-start justify-between gap-2 text-left"
              >
                <div>
                  <div class="flex items-center gap-1.5">
                    <span class="font-medium text-white">智能自动</span>
                    <span class="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                      推荐
                    </span>
                  </div>
                  <p class="mt-0.5 text-[11px] text-zinc-400">
                    本机在线优先加速，否则自动用离线语音，未下载时系统语音兜底
                  </p>
                </div>
                <span class="shrink-0 rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-300">
                  {autoSummaryBadge()}
                </span>
              </button>

              <Show
                when={
                  settings().routingMode === 'auto' &&
                  miliStatus().status !== 'ready' &&
                  !sidecarOnline()
                }
              >
                <div class="mt-2.5 border-t border-zinc-800/80 pt-2">
                  <Show
                    when={miliStatus().status === 'downloading'}
                    fallback={
                      <button
                        type="button"
                        onClick={() => void triggerModelDownload('mili-tts')}
                        class="w-full rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-medium text-amber-200 transition hover:bg-amber-500/25"
                      >
                        一键下载离线中文语音（仅 7 MB，音质远超系统语音）
                      </button>
                    }
                  >
                    <div class="space-y-1">
                      <div class="flex justify-between text-[11px] text-amber-200">
                        <span>正在下载离线中文语音…</span>
                        <span>{Math.round(miliStatus().progress * 100)}%</span>
                      </div>
                      <div class="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                        <div
                          class="h-full bg-amber-500 transition-all"
                          style={{ width: `${Math.max(5, Math.round(miliStatus().progress * 100))}%` }}
                        />
                      </div>
                    </div>
                  </Show>
                </div>
              </Show>
            </div>

            {/* 离线中文 mili-tts */}
            <div
              class={[
                'rounded-xl border p-3 transition',
                {
                  'border-amber-500/70 bg-amber-500/8': settings().routingMode === 'mili-tts',
                  'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700':
                    settings().routingMode !== 'mili-tts',
                },
              ]}
            >
              <div class="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => selectRoutingMode('mili-tts')}
                  class="flex-1 text-left"
                >
                  <div class="font-medium text-zinc-100">离线中文</div>
                  <p class="mt-0.5 text-[11px] text-zinc-400">mili-tts · 约 7 MB · 秒开流畅</p>
                </button>
                <Show
                  when={miliStatus().status === 'ready'}
                  fallback={
                    <div class="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={miliStatus().status === 'downloading'}
                        onClick={() => void triggerModelDownload('mili-tts')}
                        class="rounded-md bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-50"
                      >
                        {miliStatus().status === 'downloading'
                          ? `${Math.round(miliStatus().progress * 100)}%`
                          : '下载'}
                      </button>
                      <Show when={miliStatus().cachedBytes > 0}>
                        <button
                          type="button"
                          title="删除已缓存的模型文件"
                          onClick={() => void triggerClearCache('mili-tts')}
                          class="rounded-md border border-zinc-800 px-2 py-1 text-[11px] text-zinc-400 hover:border-red-500/40 hover:text-red-300"
                        >
                          删除
                        </button>
                      </Show>
                    </div>
                  }
                >
                  <div class="flex shrink-0 items-center gap-2">
                    <span class="text-[11px] text-emerald-400">
                      已就绪 · {formatBytes(miliStatus().cachedBytes)}
                    </span>
                    <button
                      type="button"
                      title="删除本地缓存的 mili-tts 模型"
                      onClick={() => void triggerClearCache('mili-tts')}
                      class="rounded-md border border-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400 transition hover:border-red-500/40 hover:bg-red-950/40 hover:text-red-300"
                    >
                      删除
                    </button>
                  </div>
                </Show>
              </div>
              <Show when={miliStatus().status === 'downloading'}>
                <div class="mt-2 h-1 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    class="h-full bg-amber-500 transition-all"
                    style={{ width: `${Math.max(5, Math.round(miliStatus().progress * 100))}%` }}
                  />
                </div>
              </Show>
            </div>

            {/* 离线双语 Kokoro */}
            <div
              class={[
                'rounded-xl border p-3 transition',
                {
                  'border-amber-500/70 bg-amber-500/8': settings().routingMode === 'kokoro',
                  'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700':
                    settings().routingMode !== 'kokoro',
                },
              ]}
            >
              <div class="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => selectRoutingMode('kokoro')}
                  class="flex-1 text-left"
                >
                  <div class="font-medium text-zinc-100">离线双语</div>
                  <p class="mt-0.5 text-[11px] text-zinc-400">
                    Kokoro-82M · 适合中英混排长文
                  </p>
                </button>
                <Show
                  when={kokoroStatus().status === 'ready'}
                  fallback={
                    <div class="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={kokoroStatus().status === 'downloading'}
                        onClick={() => void triggerModelDownload('kokoro')}
                        class="rounded-md bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-50"
                      >
                        {kokoroStatus().status === 'downloading'
                          ? `${Math.round(kokoroStatus().progress * 100)}%`
                          : `下载 (${formatBytes(kokoroStatus().estimatedBytes)})`}
                      </button>
                      <Show when={kokoroStatus().cachedBytes > 0}>
                        <button
                          type="button"
                          title="删除已缓存的 Kokoro 模型文件"
                          onClick={() => void triggerClearCache('kokoro')}
                          class="rounded-md border border-zinc-800 px-2 py-1 text-[11px] text-zinc-400 hover:border-red-500/40 hover:text-red-300"
                        >
                          删除
                        </button>
                      </Show>
                    </div>
                  }
                >
                  <div class="flex shrink-0 items-center gap-2">
                    <span class="text-[11px] text-emerald-400">
                      已就绪 · {formatBytes(kokoroStatus().cachedBytes)}
                    </span>
                    <button
                      type="button"
                      title="删除本地缓存的 Kokoro 模型"
                      onClick={() => void triggerClearCache('kokoro')}
                      class="rounded-md border border-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400 transition hover:border-red-500/40 hover:bg-red-950/40 hover:text-red-300"
                    >
                      删除
                    </button>
                  </div>
                </Show>
              </div>
              <Show when={kokoroStatus().status === 'downloading'}>
                <div class="mt-2 h-1 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    class="h-full bg-emerald-500 transition-all"
                    style={{ width: `${Math.max(4, Math.round(kokoroStatus().progress * 100))}%` }}
                  />
                </div>
              </Show>
              <Show when={kokoroStatus().errorMessage}>
                <p class="mt-1.5 text-[11px] text-red-400">{kokoroStatus().errorMessage}</p>
              </Show>
            </div>

            {/* 本机加速（跨平台 macOS MLX / Windows·Linux CUDA & CPU） */}
            <div
              class={[
                'rounded-xl border p-3 transition',
                {
                  'border-amber-500/70 bg-amber-500/8': settings().routingMode === 'sidecar',
                  'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700':
                    settings().routingMode !== 'sidecar',
                },
              ]}
            >
              <button
                type="button"
                onClick={() => selectRoutingMode('sidecar')}
                class="flex w-full items-center justify-between gap-2 text-left"
              >
                <div>
                  <div class="font-medium text-zinc-100">本机加速</div>
                  <p class="mt-0.5 text-[11px] text-zinc-400">
                    {hostPlatform === 'macos'
                      ? 'macOS mlx-audio · Apple Silicon 极速零停顿'
                      : 'Windows / Linux · Kokoro-FastAPI (CUDA/CPU) 零停顿'}
                  </p>
                </div>
                <span
                  class={[
                    'shrink-0 text-[11px]',
                    {
                      'text-emerald-400': sidecarOnline(),
                      'text-zinc-500': !sidecarOnline(),
                    },
                  ]}
                >
                  {sidecarTest()
                    ? sidecarOnline()
                      ? '已连接'
                      : '未启动'
                    : testingSidecar()
                      ? '检测中…'
                      : '未启动'}
                </span>
              </button>
            </div>

            {/* 云端 TTS（按需启用，不进入智能自动） */}
            <div
              class={[
                'rounded-xl border p-3 transition',
                {
                  'border-amber-500/70 bg-amber-500/8': settings().routingMode === 'cloud-tts',
                  'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700':
                    settings().routingMode !== 'cloud-tts',
                },
              ]}
            >
              <button
                type="button"
                onClick={() => selectRoutingMode('cloud-tts')}
                class="flex w-full items-center justify-between gap-2 text-left"
              >
                <div>
                  <div class="flex items-center gap-1.5">
                    <span class="font-medium text-zinc-100">云端 TTS</span>
                    <span class="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">
                      {activeCloudTtsPreset().shortLabel}
                    </span>
                  </div>
                  <p class="mt-0.5 text-[11px] text-zinc-400">
                    Qwen-Audio-4 / CosyVoice2 / Kokoro / Fish · 仅手动切换生效
                  </p>
                </div>
                <span
                  class={[
                    'shrink-0 text-[11px]',
                    {
                      'text-emerald-400': cloudTtsStatusBadge().ready,
                      'text-zinc-500': !cloudTtsStatusBadge().ready,
                    },
                  ]}
                >
                  {cloudTtsStatusBadge().label}
                </span>
              </button>
            </div>
          </section>

          {/* 2. 当前音色 / 预设（按选中方案只显示最相关的 1 项） */}
          <Show when={settings().routingMode !== 'web-speech'}>
            <section class="space-y-2">
              <h2 class="font-semibold text-zinc-200">
                {settings().routingMode === 'sidecar'
                  ? '本机模型预设'
                  : settings().routingMode === 'cloud-tts'
                    ? '云端 TTS 配置'
                    : '音色'}
              </h2>

              <Show when={settings().routingMode === 'cloud-tts'}>
                <div class="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
                  <label class="block space-y-1">
                    <span class="text-[11px] text-zinc-400">服务商</span>
                    <select
                      value={activeCloudTtsPreset().id}
                      onChange={(e) =>
                        selectCloudTtsPreset(e.currentTarget.value as CloudTtsPresetId)
                      }
                      class="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
                    >
                      <For each={CLOUD_TTS_PRESETS}>
                        {(preset) => <option value={preset.id}>{preset.label}</option>}
                      </For>
                    </select>
                    <p class="text-[10px] text-zinc-500">{activeCloudTtsPreset().costHint}</p>
                  </label>

                  <Show when={activeCloudTtsPreset().id === 'custom'}>
                    <label class="block space-y-1">
                      <span class="text-[11px] text-zinc-400">
                        接口地址（兼容 OpenAI /v1/audio/speech）
                      </span>
                      <input
                        type="text"
                        placeholder="https://your-gateway.example.com/v1/audio/speech"
                        value={settings().cloudTts.baseUrl}
                        onInput={(e) =>
                          void patchSettings({
                            cloudTts: { ...settings().cloudTts, baseUrl: e.currentTarget.value },
                          })
                        }
                        class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-[11px] text-zinc-100"
                      />
                    </label>
                  </Show>

                  <label class="block space-y-1">
                    <span class="text-[11px] text-zinc-400">API Key（仅保存在本机浏览器）</span>
                    <input
                      type="password"
                      placeholder="sk-..."
                      value={settings().cloudTts.apiKey}
                      onInput={(e) =>
                        void patchSettings({
                          cloudTts: { ...settings().cloudTts, apiKey: e.currentTarget.value },
                        })
                      }
                      class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-[11px] text-zinc-100"
                    />
                  </label>

                  <Show
                    when={activeCloudTtsPreset().models.length > 0}
                    fallback={
                      <label class="block space-y-1">
                        <span class="text-[11px] text-zinc-400">模型</span>
                        <input
                          type="text"
                          placeholder="例如 qwen-audio-4-tts / kokoro"
                          value={settings().cloudTts.model}
                          onInput={(e) =>
                            void patchSettings({
                              cloudTts: { ...settings().cloudTts, model: e.currentTarget.value },
                            })
                          }
                          class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-[11px] text-zinc-100"
                        />
                      </label>
                    }
                  >
                    <label class="block space-y-1">
                      <span class="text-[11px] text-zinc-400">模型</span>
                      <select
                        value={
                          activeCloudTtsPreset().models.some((m) => m.id === settings().cloudTts.model)
                            ? settings().cloudTts.model
                            : CUSTOM_MODEL_SENTINEL
                        }
                        onChange={(e) => {
                          const val = e.currentTarget.value;
                          if (val === CUSTOM_MODEL_SENTINEL) {
                            void patchSettings({
                              cloudTts: { ...settings().cloudTts, model: '' },
                            });
                            return;
                          }
                          const preset = activeCloudTtsPreset();
                          let nextVoice = settings().cloudTts.voice;
                          if (preset.id === 'deepinfra') {
                            const lower = val.toLowerCase();
                            if (lower.includes('mimo')) {
                              nextVoice = '冰糖';
                            } else if (lower.includes('qwen')) {
                              nextVoice = 'Vivian';
                            } else if (lower.includes('kokoro')) {
                              nextVoice = 'zf_xiaoxiao';
                            }
                          } else if (preset.id === 'dashscope-cn' || preset.id === 'dashscope-intl') {
                            const lower = val.toLowerCase();
                            if (lower.startsWith('qwen-audio-4') && !nextVoice.endsWith('_v4')) {
                              nextVoice = 'longanlingxin_v4';
                            } else if (
                              lower.startsWith('qwen-audio-3.1') &&
                              !nextVoice.endsWith('_v3.1')
                            ) {
                              nextVoice = 'longanlingxin_v3.1';
                            } else if (!lower.startsWith('qwen-audio-') && nextVoice.includes('_v')) {
                              nextVoice = 'Cherry';
                            }
                          }
                          setCloudTtsTest(null);
                          void patchSettings({
                            cloudTts: { ...settings().cloudTts, model: val, voice: nextVoice },
                          });
                        }}
                        class="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
                      >
                        <For each={activeCloudTtsPreset().models}>
                          {(m) => <option value={m.id}>{m.label}</option>}
                        </For>
                        <option value={CUSTOM_MODEL_SENTINEL}>自定义模型名…</option>
                      </select>
                    </label>
                    <Show
                      when={
                        !activeCloudTtsPreset().models.some(
                          (m) => m.id === settings().cloudTts.model,
                        )
                      }
                    >
                      <input
                        type="text"
                        placeholder="输入自定义模型 ID"
                        value={settings().cloudTts.model}
                        onInput={(e) =>
                          void patchSettings({
                            cloudTts: { ...settings().cloudTts, model: e.currentTarget.value },
                          })
                        }
                        class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-[11px] text-zinc-100"
                      />
                    </Show>
                  </Show>

                  <Show
                    when={
                      activeCloudTtsPreset().voices.length > 0 &&
                      !activeCloudTtsPreset().voiceOptional
                    }
                    fallback={
                      <label class="block space-y-1">
                        <span class="text-[11px] text-zinc-400">音色 ID</span>
                        <input
                          type="text"
                          placeholder={
                            activeCloudTtsPreset().voicePlaceholder ?? '音色 ID（可选）'
                          }
                          value={settings().cloudTts.voice}
                          onInput={(e) =>
                            void patchSettings({
                              cloudTts: { ...settings().cloudTts, voice: e.currentTarget.value },
                            })
                          }
                          class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-[11px] text-zinc-100"
                        />
                      </label>
                    }
                  >
                    <label class="block space-y-1">
                      <span class="text-[11px] text-zinc-400">音色</span>
                      <select
                        value={
                          activeCloudTtsVoices().some((v) => v.id === settings().cloudTts.voice)
                            ? settings().cloudTts.voice
                            : CUSTOM_MODEL_SENTINEL
                        }
                        onChange={(e) => {
                          const val = e.currentTarget.value;
                          void patchSettings({
                            cloudTts: {
                              ...settings().cloudTts,
                              voice: val === CUSTOM_MODEL_SENTINEL ? '' : val,
                            },
                          });
                        }}
                        class="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
                      >
                        <For each={activeCloudTtsVoices()}>
                          {(v) => <option value={v.id}>{v.label}</option>}
                        </For>
                        <option value={CUSTOM_MODEL_SENTINEL}>自定义音色 ID…</option>
                      </select>
                    </label>
                    <Show
                      when={
                        !activeCloudTtsVoices().some(
                          (v) => v.id === settings().cloudTts.voice,
                        )
                      }
                    >
                      <input
                        type="text"
                        placeholder={
                          activeCloudTtsPreset().id.startsWith('dashscope')
                            ? '输入百炼音色 ID（如 longanlingxin_v4）'
                            : activeCloudTtsPreset().id === 'stepfun'
                              ? '输入阶跃星辰音色 ID（如 nuanxinlizi）'
                              : activeCloudTtsPreset().id === 'siliconflow'
                                ? '输入硅基流动音色 ID（如 anna 或 speech:my-voice）'
                                : activeCloudTtsPreset().id === 'deepinfra'
                                  ? '输入 DeepInfra 音色 ID（如 zf_xiaoxiao / Vivian）'
                                  : '输入平台音色 ID'
                        }
                        value={settings().cloudTts.voice}
                        onInput={(e) =>
                          void patchSettings({
                            cloudTts: { ...settings().cloudTts, voice: e.currentTarget.value },
                          })
                        }
                        class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-[11px] text-zinc-100"
                      />
                    </Show>
                  </Show>

                  <div class="space-y-1.5 pt-0.5">
                    <div class="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={testingCloudTts()}
                        onClick={() => void runCloudTtsTest()}
                        class="shrink-0 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-[11px] font-medium text-zinc-100 transition hover:bg-zinc-700 disabled:opacity-50"
                      >
                        {testingCloudTts() ? '合成试听中…' : '测试并试听'}
                      </button>
                      <Show when={cloudTtsTest()?.ok}>
                        <span class="min-w-0 flex-1 truncate text-[11px] text-emerald-400">
                          {cloudTtsTest()?.message}
                        </span>
                      </Show>
                    </div>
                    <Show when={cloudTtsTest() && !cloudTtsTest()?.ok}>
                      <p class="break-words text-[11px] leading-snug text-red-400">
                        {cloudTtsTest()?.message}
                      </p>
                    </Show>
                  </div>
                </div>
              </Show>

              <Show when={settings().routingMode === 'sidecar'}>
                <div class="space-y-2.5">
                  <div class="flex rounded-lg border border-zinc-800 bg-zinc-900/70 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setSidecarPlatformTab('macos')}
                      class={[
                        'flex-1 rounded-md py-1 transition',
                        {
                          'bg-zinc-800 font-medium text-white': sidecarPlatformTab() === 'macos',
                          'text-zinc-400 hover:text-zinc-200': sidecarPlatformTab() !== 'macos',
                        },
                      ]}
                    >
                      macOS (MLX)
                    </button>
                    <button
                      type="button"
                      onClick={() => setSidecarPlatformTab('windows')}
                      class={[
                        'flex-1 rounded-md py-1 transition',
                        {
                          'bg-zinc-800 font-medium text-white': sidecarPlatformTab() === 'windows',
                          'text-zinc-400 hover:text-zinc-200': sidecarPlatformTab() !== 'windows',
                        },
                      ]}
                    >
                      Windows / Linux
                    </button>
                  </div>

                  <Show
                    when={sidecarPlatformTab() === 'macos'}
                    fallback={
                      <div class="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            void patchSettings({ sidecar: { ...WINDOWS_KOKORO_SIDECAR_PRESET } });
                            probeSidecar(WINDOWS_KOKORO_SIDECAR_PRESET);
                          }}
                          class={[
                            'rounded-lg border px-2.5 py-2 text-left transition',
                            {
                              'border-emerald-500/60 bg-emerald-500/12 text-emerald-200':
                                activeSidecarPreset() === 'kokoro' &&
                                settings().sidecar.baseUrl.includes('8880'),
                              'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700':
                                !(
                                  activeSidecarPreset() === 'kokoro' &&
                                  settings().sidecar.baseUrl.includes('8880')
                                ),
                            },
                          ]}
                        >
                          <div class="font-medium">极速流畅（推荐）</div>
                          <div class="mt-0.5 text-[10px] opacity-75">
                            Kokoro-FastAPI · :8880
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void patchSettings({ sidecar: { ...WINDOWS_QWEN3_SIDECAR_PRESET } });
                            probeSidecar(WINDOWS_QWEN3_SIDECAR_PRESET);
                          }}
                          class={[
                            'rounded-lg border px-2.5 py-2 text-left transition',
                            {
                              'border-amber-500/60 bg-amber-500/12 text-amber-200':
                                activeSidecarPreset() === 'qwen3' &&
                                !settings().sidecar.model.toLowerCase().includes('mlx'),
                              'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700':
                                !(
                                  activeSidecarPreset() === 'qwen3' &&
                                  !settings().sidecar.model.toLowerCase().includes('mlx')
                                ),
                            },
                          ]}
                        >
                          <div class="font-medium">高表现力</div>
                          <div class="mt-0.5 text-[10px] opacity-75">Qwen3-TTS · CUDA :8000</div>
                        </button>
                      </div>
                    }
                  >
                    <div class="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          void patchSettings({ sidecar: { ...MLX_KOKORO_SIDECAR_PRESET } });
                          probeSidecar(MLX_KOKORO_SIDECAR_PRESET);
                        }}
                        class={[
                          'rounded-lg border px-2.5 py-2 text-left transition',
                          {
                            'border-emerald-500/60 bg-emerald-500/12 text-emerald-200':
                              activeSidecarPreset() === 'kokoro' &&
                              settings().sidecar.model.toLowerCase().includes('mlx'),
                            'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700':
                              !(
                                activeSidecarPreset() === 'kokoro' &&
                                settings().sidecar.model.toLowerCase().includes('mlx')
                              ),
                          },
                        ]}
                      >
                        <div class="font-medium">极速流畅（推荐）</div>
                        <div class="mt-0.5 text-[10px] opacity-75">Kokoro-82M · M1 4×实时</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void patchSettings({ sidecar: { ...MLX_QWEN3_SIDECAR_PRESET } });
                          probeSidecar(MLX_QWEN3_SIDECAR_PRESET);
                        }}
                        class={[
                          'rounded-lg border px-2.5 py-2 text-left transition',
                          {
                            'border-amber-500/60 bg-amber-500/12 text-amber-200':
                              activeSidecarPreset() === 'qwen3' &&
                              settings().sidecar.model.toLowerCase().includes('mlx'),
                            'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700':
                              !(
                                activeSidecarPreset() === 'qwen3' &&
                                settings().sidecar.model.toLowerCase().includes('mlx')
                              ),
                          },
                        ]}
                      >
                        <div class="font-medium">高表现力</div>
                        <div class="mt-0.5 text-[10px] opacity-75">Qwen3-TTS · Pro/Max</div>
                      </button>
                    </div>
                  </Show>

                  <label class="block space-y-1">
                    <span class="text-[11px] text-zinc-400">本机音色</span>
                    <select
                      value={settings().sidecar.voice}
                      onChange={(e) =>
                        void patchSettings({
                          sidecar: { ...settings().sidecar, voice: e.currentTarget.value },
                        })
                      }
                      class="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
                    >
                      <For each={sidecarVoiceOptions()}>
                        {(voice) => <option value={voice.id}>{voice.label}</option>}
                      </For>
                    </select>
                  </label>

                  <Show when={!sidecarOnline()}>
                    <div class="space-y-1 rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-2.5 py-2 text-[10px] text-zinc-400">
                      <Show
                        when={sidecarPlatformTab() === 'macos'}
                        fallback={
                          <>
                            <p class="text-zinc-300">Windows / Linux 快速启动本机 Kokoro-FastAPI：</p>
                            <code class="block overflow-x-auto rounded bg-zinc-900 px-2 py-1 font-mono text-[10px] text-amber-200/90">
                              docker run --gpus all -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-gpu:latest
                            </code>
                            <p class="text-zinc-500">
                              无 NVIDIA 显卡可改用 <code class="font-mono">kokoro-fastapi-cpu:latest</code>，或运行仓库内的 <code class="font-mono">scripts\start-sidecar-windows.ps1</code>。
                            </p>
                          </>
                        }
                      >
                        <p class="text-zinc-300">macOS Apple Silicon 快速启动本机 mlx-audio：</p>
                        <code class="block overflow-x-auto rounded bg-zinc-900 px-2 py-1 font-mono text-[10px] text-amber-200/90">
                          python -m mlx_audio.server --host 127.0.0.1 --port 8000
                        </code>
                      </Show>
                    </div>
                  </Show>
                </div>
              </Show>

              <Show when={settings().routingMode === 'mili-tts'}>
                <select
                  value={settings().localModels.miliVoice}
                  onChange={(e) => {
                    const miliVoice = e.currentTarget.value as MiliVoiceId;
                    void patchSettings({
                      localModels: { ...settings().localModels, miliVoice },
                    }).then(() => refreshModelStatuses());
                  }}
                  class="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
                >
                  <For each={MILI_VOICES}>
                    {(voice) => <option value={voice.id}>{voice.label}</option>}
                  </For>
                </select>
              </Show>

              <Show when={settings().routingMode === 'kokoro'}>
                <select
                  value={settings().localModels.kokoroVoice}
                  onChange={(e) =>
                    void patchSettings({
                      localModels: {
                        ...settings().localModels,
                        kokoroVoice: e.currentTarget.value,
                      },
                    })
                  }
                  class="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
                >
                  <For each={KOKORO_VOICES}>
                    {(voice) => <option value={voice.id}>{voice.label}</option>}
                  </For>
                </select>
              </Show>

              <Show when={settings().routingMode === 'auto'}>
                <div class="space-y-2">
                  <Show when={settings().sidecar.enabled && sidecarOnline()}>
                    <label class="block space-y-1">
                      <span class="text-[11px] text-zinc-400">
                        本机音色（当前生效 · {activeSidecarPreset() === 'qwen3' ? 'Qwen3-TTS' : 'Kokoro-82M'}）
                      </span>
                      <select
                        value={settings().sidecar.voice}
                        onChange={(e) =>
                          void patchSettings({
                            sidecar: { ...settings().sidecar, voice: e.currentTarget.value },
                          })
                        }
                        class="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100"
                      >
                        <For each={sidecarVoiceOptions()}>
                          {(voice) => <option value={voice.id}>{voice.label}</option>}
                        </For>
                      </select>
                    </label>
                  </Show>
                  <div class="grid grid-cols-2 gap-2">
                    <label class="block space-y-1">
                      <span class="text-[11px] text-zinc-400">离线中文音色</span>
                      <select
                        value={settings().localModels.miliVoice}
                        onChange={(e) => {
                          const miliVoice = e.currentTarget.value as MiliVoiceId;
                          void patchSettings({
                            localModels: { ...settings().localModels, miliVoice },
                          }).then(() => refreshModelStatuses());
                        }}
                        class="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100"
                      >
                        <For each={MILI_VOICES}>
                          {(voice) => <option value={voice.id}>{voice.label}</option>}
                        </For>
                      </select>
                    </label>
                    <label class="block space-y-1">
                      <span class="text-[11px] text-zinc-400">离线双语音色</span>
                      <select
                        value={settings().localModels.kokoroVoice}
                        onChange={(e) =>
                          void patchSettings({
                            localModels: {
                              ...settings().localModels,
                              kokoroVoice: e.currentTarget.value,
                            },
                          })
                        }
                        class="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100"
                      >
                        <For each={KOKORO_VOICES}>
                          {(voice) => <option value={voice.id}>{voice.label}</option>}
                        </For>
                      </select>
                    </label>
                  </div>
                </div>
              </Show>
            </section>
          </Show>

          {/* 3. 朗读语速 */}
          <section class="space-y-2">
            <div class="flex items-center justify-between">
              <h2 class="font-semibold text-zinc-200">朗读语速</h2>
              <span class="tabular-nums text-zinc-300">{settings().playbackRate.toFixed(2)}×</span>
            </div>
            <input
              type="range"
              min="0.75"
              max="2.0"
              step="0.05"
              value={settings().playbackRate}
              onInput={(e) => setPlaybackRate(Number(e.currentTarget.value))}
              class="w-full accent-amber-500"
            />
            <div class="flex gap-1.5">
              <For each={QUICK_RATES}>
                {(rate) => (
                  <button
                    type="button"
                    onClick={() => setPlaybackRate(rate)}
                    class={[
                      'flex-1 rounded-md border py-1 text-[11px] tabular-nums transition',
                      {
                        'border-amber-500/60 bg-amber-500/15 text-amber-200':
                          Math.abs(settings().playbackRate - rate) < 0.01,
                        'border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:text-zinc-200':
                          Math.abs(settings().playbackRate - rate) >= 0.01,
                      },
                    ]}
                  >
                    {rate}×
                  </button>
                )}
              </For>
            </div>
          </section>

          {/* 4. AI 正文精筛（可选，默认折叠保持主屏极简） */}
          <section class="rounded-xl border border-zinc-800/90 bg-zinc-900/35">
            <button
              type="button"
              onClick={() => setShowLlmSettings((v) => !v)}
              class="flex w-full items-center justify-between px-3 py-2.5 text-left text-zinc-300 hover:text-white"
            >
              <span class="font-medium">AI 正文精筛（可选）</span>
              <span class="text-[11px] text-zinc-500">
                {activeLlmPreset().label.split('（')[0]}
                {settings().llm.autoRefine ? ' · 自动' : ''} · {showLlmSettings() ? '收起 ▴' : '展开 ▾'}
              </span>
            </button>

            <Show when={showLlmSettings()}>
              <div class="space-y-3 border-t border-zinc-800/80 px-3 py-3">
                <p class="text-[11px] text-zinc-400">
                  过滤正文内嵌软广、导流和噪音，并可为代码块/表格生成口语摘要。默认按需在「正文」页点击触发。
                </p>

                <label class="block space-y-1">
                  <span class="text-[11px] text-zinc-400">服务商</span>
                  <select
                    value={activeLlmPreset().id}
                    onChange={(e) => selectLlmPreset(e.currentTarget.value as LlmPresetId)}
                    class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100"
                  >
                    <optgroup label="本地免费（零外发）">
                      <For each={LLM_PROVIDER_PRESETS.filter((p) => p.group === 'local')}>
                        {(preset) => <option value={preset.id}>{preset.label}</option>}
                      </For>
                    </optgroup>
                    <optgroup label="常见云端（填 Key 选模型即可）">
                      <For each={LLM_PROVIDER_PRESETS.filter((p) => p.group === 'cloud')}>
                        {(preset) => <option value={preset.id}>{preset.label}</option>}
                      </For>
                    </optgroup>
                    <optgroup label="高级">
                      <For each={LLM_PROVIDER_PRESETS.filter((p) => p.group === 'custom')}>
                        {(preset) => <option value={preset.id}>{preset.label}</option>}
                      </For>
                    </optgroup>
                  </select>
                </label>

                <Show when={activeLlmPreset().id !== 'chrome-ai'}>
                  <div class="space-y-2">
                    <Show when={activeLlmPreset().id === 'custom'}>
                      <label class="block space-y-1">
                        <span class="text-[11px] text-zinc-400">接口地址</span>
                        <input
                          type="text"
                          value={settings().llm.baseUrl}
                          onInput={(e) =>
                            void patchSettings({
                              llm: { ...settings().llm, baseUrl: e.currentTarget.value },
                            })
                          }
                          placeholder="https://api.example.com/v1"
                          class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
                        />
                      </label>
                    </Show>

                    <Show
                      when={activeLlmPreset().id !== 'custom' && !customModelMode()}
                      fallback={
                        <label class="block space-y-1">
                          <div class="flex items-center justify-between">
                            <span class="text-[11px] text-zinc-400">模型</span>
                            <Show when={activeLlmPreset().id !== 'custom'}>
                              <button
                                type="button"
                                onClick={() => setCustomModelMode(false)}
                                class="text-[10px] text-amber-300 hover:underline"
                              >
                                返回列表选择
                              </button>
                            </Show>
                          </div>
                          <input
                            type="text"
                            value={settings().llm.model}
                            onInput={(e) =>
                              void patchSettings({
                                llm: { ...settings().llm, model: e.currentTarget.value },
                              })
                            }
                            placeholder="输入模型 ID（如 qwen2.5:7b）"
                            class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
                          />
                        </label>
                      }
                    >
                      <label class="block space-y-1">
                        <span class="text-[11px] text-zinc-400">模型</span>
                        <select
                          value={settings().llm.model}
                          onChange={(e) => {
                            const val = e.currentTarget.value;
                            if (val === CUSTOM_MODEL_SENTINEL) {
                              setCustomModelMode(true);
                              return;
                            }
                            void patchSettings({
                              llm: { ...settings().llm, model: val },
                            });
                          }}
                          class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100"
                        >
                          <For each={llmModelOptions()}>
                            {(m) => <option value={m.id}>{m.label}</option>}
                          </For>
                          <option value={CUSTOM_MODEL_SENTINEL}>自定义模型 ID…</option>
                        </select>
                      </label>
                    </Show>

                    <Show when={activeLlmPreset().needsApiKey}>
                      <label class="block space-y-1">
                        <div class="flex items-center justify-between">
                          <span class="text-[11px] text-zinc-400">API Key</span>
                          <span class="text-[10px] text-zinc-500">仅保存在本机浏览器</span>
                        </div>
                        <input
                          type="password"
                          value={settings().llm.apiKey}
                          onInput={(e) =>
                            void patchSettings({
                              llm: { ...settings().llm, apiKey: e.currentTarget.value },
                            })
                          }
                          placeholder="sk-..."
                          class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
                        />
                      </label>
                    </Show>
                  </div>
                </Show>

                <div class="space-y-1.5">
                  <label class="flex cursor-pointer items-center gap-2 text-[11px] text-zinc-300">
                    <input
                      type="checkbox"
                      checked={settings().llm.autoRefine}
                      onChange={(e) =>
                        void patchSettings({
                          llm: { ...settings().llm, autoRefine: e.currentTarget.checked },
                        })
                      }
                    />
                    提取页面后自动执行 AI 精筛
                  </label>
                  <label class="flex cursor-pointer items-center gap-2 text-[11px] text-zinc-300">
                    <input
                      type="checkbox"
                      checked={settings().llm.rewriteComplexBlocks}
                      onChange={(e) =>
                        void patchSettings({
                          llm: {
                            ...settings().llm,
                            rewriteComplexBlocks: e.currentTarget.checked,
                          },
                        })
                      }
                    />
                    代码块与表格生成口语化摘要
                  </label>
                </div>

                <div class="space-y-2 pt-0.5">
                  <div class="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={testingLlm() || downloadingChromeAi()}
                      onClick={() => void runLlmTest()}
                      class="rounded-lg bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-50"
                    >
                      {testingLlm() ? '检测中…' : '测试可用性'}
                    </button>
                    <Show
                      when={
                        settings().llm.provider === 'chrome-ai' &&
                        (llmTest()?.chromeAiAvailability === 'downloadable' ||
                          llmTest()?.chromeAiAvailability === 'downloading' ||
                          downloadingChromeAi())
                      }
                    >
                      <button
                        type="button"
                        disabled={downloadingChromeAi()}
                        onClick={() => void triggerChromeAiDownload()}
                        class="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-medium text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
                      >
                        {downloadingChromeAi()
                          ? `下载中 ${chromeAiDownloadPct()}%`
                          : '下载 Gemini Nano'}
                      </button>
                    </Show>
                  </div>

                  <Show when={downloadingChromeAi()}>
                    <div class="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div
                        class="h-full bg-amber-500 transition-all"
                        style={{ width: `${chromeAiDownloadPct()}%` }}
                      />
                    </div>
                  </Show>

                  <Show when={llmTest()}>
                    {(result) => (
                      <p
                        class={[
                          'text-[11px] leading-snug',
                          {
                            'text-emerald-400': result().ok,
                            'text-red-400': !result().ok,
                          },
                        ]}
                      >
                        {result().message}
                      </p>
                    )}
                  </Show>

                  <Show when={settings().llm.provider === 'chrome-ai'}>
                    <div class="space-y-1.5 rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-2.5 py-2 text-[11px] text-zinc-400">
                      <p class="leading-snug text-zinc-400">
                        注：Chrome 内置 Gemini Nano 目前官方支持英/日/欧语，中文复杂网页精筛建议改用 OpenCode Go / DeepSeek / 本机 Ollama。
                      </p>
                      <div class="flex items-center justify-between gap-2">
                        <span>Gemini Nano 由 Chrome 全局管理</span>
                        <button
                          type="button"
                          onClick={() => openChromeOnDeviceInternals()}
                          class="shrink-0 rounded border border-zinc-700 px-2 py-0.5 text-zinc-300 hover:border-red-500/40 hover:text-red-300"
                        >
                          管理/删除
                        </button>
                      </div>
                    </div>
                  </Show>
                </div>
              </div>
            </Show>
          </section>

          {/* 5. 折叠的高级设置与缓存 */}
          <section class="rounded-xl border border-zinc-800/90 bg-zinc-900/35">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              class="flex w-full items-center justify-between px-3 py-2.5 text-left text-zinc-300 hover:text-white"
            >
              <span class="font-medium">高级设置与缓存</span>
              <span class="text-[11px] text-zinc-500">
                {totalCachedBytes() > 0 ? `${formatBytes(totalCachedBytes())} · ` : ''}
                {showAdvanced() ? '收起 ▴' : '展开 ▾'}
              </span>
            </button>

            <Show when={showAdvanced()}>
              <div class="space-y-4 border-t border-zinc-800/80 px-3 py-3">
                {/* 快捷操作 */}
                <div class="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => selectRoutingMode('web-speech')}
                    class={[
                      'rounded-lg border px-2.5 py-1.5 text-[11px] transition',
                      {
                        'border-amber-500/60 bg-amber-500/15 text-amber-200':
                          settings().routingMode === 'web-speech',
                        'border-zinc-800 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200':
                          settings().routingMode !== 'web-speech',
                      },
                    ]}
                  >
                    系统语音
                  </button>
                  <button
                    type="button"
                    onClick={() => resetToRecommended()}
                    class="rounded-lg border border-zinc-700 px-2.5 py-1.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
                  >
                    恢复推荐默认
                  </button>
                </div>

                {/* 代码块策略 */}
                <label class="block space-y-1">
                  <span class="text-zinc-400">代码块朗读策略</span>
                  <select
                    value={settings().codeBlockPolicy}
                    onChange={(e) =>
                      void patchSettings({
                        codeBlockPolicy: e.currentTarget.value as CodeBlockPolicy,
                      })
                    }
                    class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100"
                  >
                    <option value="placeholder">读简短提示（“此处有一段代码示例，已跳过”）</option>
                    <option value="skip">完全跳过代码块</option>
                    <option value="read">逐行朗读代码</option>
                  </select>
                </label>

                {/* 离线模型后端与缓存清理 */}
                <div class="space-y-2 border-t border-zinc-800/70 pt-3">
                  <div class="flex items-center justify-between">
                    <span class="font-medium text-zinc-300">离线模型缓存</span>
                    <Show when={totalCachedBytes() > 0}>
                      <button
                        type="button"
                        onClick={() => void triggerClearCache('all')}
                        class="text-[11px] text-red-400 hover:text-red-300"
                      >
                        删除全部 ({formatBytes(totalCachedBytes())})
                      </button>
                    </Show>
                  </div>

                  <div class="flex items-center justify-between text-[11px] text-zinc-400">
                    <span>离线中文 (mili-tts)：{formatBytes(miliStatus().cachedBytes)}</span>
                    <Show when={miliStatus().cachedBytes > 0}>
                      <button
                        type="button"
                        onClick={() => void triggerClearCache('mili-tts')}
                        class="text-zinc-400 hover:text-zinc-200"
                      >
                        删除
                      </button>
                    </Show>
                  </div>

                  <div class="flex items-center justify-between text-[11px] text-zinc-400">
                    <span>
                      离线双语 (Kokoro)：{formatBytes(kokoroStatus().cachedBytes)}
                      {kokoroStatus().backend ? ` (${kokoroStatus().backend})` : ''}
                    </span>
                    <Show when={kokoroStatus().cachedBytes > 0}>
                      <button
                        type="button"
                        onClick={() => void triggerClearCache('kokoro')}
                        class="text-zinc-400 hover:text-zinc-200"
                      >
                        删除
                      </button>
                    </Show>
                  </div>

                  <label class="block space-y-1 pt-1">
                    <span class="text-[11px] text-zinc-400">Kokoro 推理后端</span>
                    <select
                      value={settings().localModels.kokoroDevice}
                      onChange={(e) => {
                        const kokoroDevice = e.currentTarget.value as KokoroDevicePreference;
                        void patchSettings({
                          localModels: { ...settings().localModels, kokoroDevice },
                        }).then(() => refreshModelStatuses());
                      }}
                      class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-[11px] text-zinc-100"
                    >
                      <option value="auto">自动（WebGPU FP32 优先）</option>
                      <option value="webgpu">WebGPU (FP32, ~324 MB)</option>
                      <option value="wasm">WASM CPU (Q8, ~121 MB)</option>
                    </select>
                  </label>
                </div>

                {/* 本机加速服务自定义参数 */}
                <div class="space-y-2 border-t border-zinc-800/70 pt-3">
                  <div class="flex items-center justify-between">
                    <span class="font-medium text-zinc-300">本机加速服务参数</span>
                    <label class="flex cursor-pointer items-center gap-1.5 text-[11px] text-zinc-400">
                      <input
                        type="checkbox"
                        checked={settings().sidecar.enabled}
                        onChange={(e) =>
                          void patchSettings({
                            sidecar: { ...settings().sidecar, enabled: e.currentTarget.checked },
                          })
                        }
                      />
                      智能自动时优先连接
                    </label>
                  </div>

                  <label class="block space-y-1">
                    <span class="text-[11px] text-zinc-400">接口地址</span>
                    <input
                      type="text"
                      value={settings().sidecar.baseUrl}
                      onInput={(e) =>
                        void patchSettings({
                          sidecar: { ...settings().sidecar, baseUrl: e.currentTarget.value },
                        })
                      }
                      placeholder={
                        hostPlatform === 'macos'
                          ? 'http://127.0.0.1:8000/v1'
                          : 'http://127.0.0.1:8880/v1'
                      }
                      class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
                    />
                  </label>

                  <div class="grid grid-cols-2 gap-2">
                    <label class="block space-y-1">
                      <span class="text-[11px] text-zinc-400">模型</span>
                      <input
                        type="text"
                        value={settings().sidecar.model}
                        onInput={(e) =>
                          void patchSettings({
                            sidecar: { ...settings().sidecar, model: e.currentTarget.value },
                          })
                        }
                        class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
                      />
                    </label>
                    <label class="block space-y-1">
                      <span class="text-[11px] text-zinc-400">音色</span>
                      <input
                        type="text"
                        value={settings().sidecar.voice}
                        onInput={(e) =>
                          void patchSettings({
                            sidecar: { ...settings().sidecar, voice: e.currentTarget.value },
                          })
                        }
                        class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
                      />
                    </label>
                  </div>

                  <label class="block space-y-1">
                    <span class="text-[11px] text-zinc-400">API Key（本机可留空）</span>
                    <input
                      type="password"
                      value={settings().sidecar.apiKey}
                      onInput={(e) =>
                        void patchSettings({
                          sidecar: { ...settings().sidecar, apiKey: e.currentTarget.value },
                        })
                      }
                      class="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
                    />
                  </label>

                  <div class="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      disabled={testingSidecar()}
                      onClick={() => probeSidecar()}
                      class="rounded-lg bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-50"
                    >
                      {testingSidecar() ? '检测中…' : '测试连接'}
                    </button>
                    <Show when={sidecarTest()}>
                      {(result) => (
                        <span
                          class={[
                            'truncate text-[11px]',
                            {
                              'text-emerald-400': result().ok,
                              'text-red-400': !result().ok,
                            },
                          ]}
                        >
                          {result().message}
                        </span>
                      )}
                    </Show>
                  </div>
                </div>
              </div>
            </Show>
          </section>
        </main>
      </Show>
    </div>
  );
}
