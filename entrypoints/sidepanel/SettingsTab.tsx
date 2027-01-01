import { createMemo, createSignal, For, onSettled, Show } from 'solid-js';
import type { LlmHealthResult } from '../../src/extractor/llm-refiner';
import {
  CLOUD_TTS_PRESETS,
  formatBytes,
  getCloudPresetText,
  getLlmPresetLabel,
  getOptionLabel,
  KOKORO_VOICES,
  LLM_PROVIDER_PRESETS,
  MILI_VOICES,
  resolveCloudTtsPreset,
  resolveLlmPreset,
  SIDECAR_KOKORO_VOICES,
  SIDECAR_QWEN3_VOICES,
} from '../../src/shared/catalog';
import { getMessages } from '../../src/shared/i18n';
import {
  getCloudModelInfo,
  getLocalPresetInfo,
  getVoiceModeInfo,
} from '../../src/shared/model-info';
import { getCloudTtsStatusBadge } from '../../src/shared/state-transitions';
import {
  createRecommendedSettings,
  detectHostPlatform,
  MLX_KOKORO_SIDECAR_PRESET,
  MLX_QWEN3_SIDECAR_PRESET,
  WINDOWS_KOKORO_SIDECAR_PRESET,
  WINDOWS_QWEN3_SIDECAR_PRESET,
} from '../../src/shared/storage';
import type {
  ActiveNotice,
  CloudTtsPresetId,
  CodeBlockPolicy,
  KokoroDevicePreference,
  LlmPresetId,
  LocalModelId,
  LocalModelStatusMap,
  MiliVoiceId,
  ResolvedTheme,
  RuntimeMessage,
  ThemeMode,
  TtsRoutingMode,
  UiLanguageSetting,
  UiLocale,
  WebReaderSettings,
} from '../../src/shared/types';
import type { CloudTtsHealthResult } from '../../src/tts/cloud-tts-provider';
import { inspectLocalModelStatuses } from '../../src/tts/model-cache';
import type { SidecarHealthResult } from '../../src/tts/openai-sidecar-provider';
import { AgentLoader } from '../../src/ui/AgentLoader';
import type { AgentLoaderState } from '../../src/ui/agent-loader-engine';
import { InfoTooltip } from '../../src/ui/InfoTooltip';

const QUICK_RATES = [1.0, 1.25, 1.5, 1.75] as const;
const CUSTOM_MODEL_SENTINEL = '__custom__';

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

export interface SettingsTabProps {
  settings: WebReaderSettings;
  locale: UiLocale;
  resolvedTheme: ResolvedTheme;
  modelStatuses: LocalModelStatusMap;
  onModelStatusesChange: (
    next: LocalModelStatusMap | ((prev: LocalModelStatusMap) => LocalModelStatusMap),
  ) => void;
  onPatchSettings: (patch: Partial<WebReaderSettings>) => Promise<void>;
  onLocalNotice: (notice: ActiveNotice) => void;
}

export function SettingsTab(props: SettingsTabProps) {
  const hostPlatform = detectHostPlatform();
  const [sidecarPlatformTab, setSidecarPlatformTab] = createSignal<'macos' | 'windows'>(
    hostPlatform === 'macos' ? 'macos' : 'windows',
  );
  const [showLlmSettings, setShowLlmSettings] = createSignal(false);
  const [showAdvanced, setShowAdvanced] = createSignal(false);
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

  const m = createMemo(() => getMessages(props.locale));
  const settings = () => props.settings;

  const refreshModelStatuses = () => {
    void chrome.runtime
      .sendMessage({ type: 'GET_MODEL_STATUSES' } satisfies RuntimeMessage)
      .then(
        async (
          res:
            | { ok?: boolean; statuses?: LocalModelStatusMap; offscreenInactive?: boolean }
            | undefined,
        ) => {
          if (res?.statuses) {
            props.onModelStatusesChange(res.statuses);
            return;
          }
          // Offscreen is not running: inspect shared-origin OPFS/Cache API directly in ~2ms
          // without cold-booting an Offscreen renderer or Web Worker.
          if (res?.offscreenInactive) {
            const direct = await inspectLocalModelStatuses(settings().localModels);
            props.onModelStatusesChange(direct);
          }
        },
      )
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

  onSettled(() => {
    refreshModelStatuses();
    if (settings().sidecar.enabled) {
      probeSidecar();
    }
  });

  const runLlmTest = async () => {
    const cfg = settings().llm;
    const loc = props.locale;
    setTestingLlm(true);
    setLlmTest(null);
    try {
      if (cfg.provider === 'chrome-ai') {
        const { testLlmConnection } = await import('../../src/extractor/llm-refiner');
        const res = await testLlmConnection(cfg, undefined, loc);
        setLlmTest(res);
        return;
      }
      if (cfg.provider === 'openai-compatible') {
        const granted = await ensureRemoteOriginPermission(cfg.baseUrl);
        if (!granted) {
          setLlmTest({ ok: false, message: m().settings.llmPermissionDenied, latencyMs: 0 });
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
      const { downloadChromeAiModel } = await import('../../src/extractor/llm-refiner');
      const res = await downloadChromeAiModel((fraction) => {
        setChromeAiDownloadPct(Math.max(2, Math.round(fraction * 100)));
      }, props.locale);
      setLlmTest(res);
    } finally {
      setDownloadingChromeAi(false);
    }
  };

  const cloudTestLoaderState = (): AgentLoaderState | null => {
    if (testingCloudTts()) return 'working';
    const res = cloudTtsTest();
    if (!res) return null;
    return res.ok ? 'done' : 'error';
  };

  const llmTestLoaderState = (): AgentLoaderState | null => {
    if (testingLlm()) return 'working';
    const res = llmTest();
    if (!res) return null;
    return res.ok ? 'done' : 'error';
  };

  const sidecarTestLoaderState = (): AgentLoaderState | null => {
    if (testingSidecar()) return 'working';
    const res = sidecarTest();
    if (!res) return null;
    return res.ok ? 'done' : 'error';
  };

  const miliStatus = () => props.modelStatuses['mili-tts'];
  const kokoroStatus = () => props.modelStatuses.kokoro;
  const sidecarOnline = () => Boolean(sidecarTest()?.ok);
  const totalCachedBytes = () => miliStatus().cachedBytes + kokoroStatus().cachedBytes;

  const autoSummaryBadge = () => {
    if (settings().sidecar.enabled && sidecarOnline()) return m().settings.autoBadgeLocalOnline;
    if (miliStatus().status === 'ready' || kokoroStatus().status === 'ready') {
      return m().settings.autoBadgeOfflineReady;
    }
    return m().settings.autoBadgeSystem;
  };

  const selectRoutingMode = (mode: TtsRoutingMode) => {
    if (mode === 'sidecar') {
      const nextSidecar = { ...settings().sidecar, enabled: true };
      void props.onPatchSettings({ routingMode: 'sidecar', sidecar: nextSidecar });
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
    void props.onPatchSettings({ routingMode: mode });
  };

  const activeCloudTtsPreset = createMemo(() => resolveCloudTtsPreset(settings().cloudTts));
  const activeCloudTtsText = createMemo(() => getCloudPresetText(activeCloudTtsPreset(), props.locale));
  const cloudTtsStatusBadge = createMemo(() =>
    getCloudTtsStatusBadge(settings().cloudTts, props.locale),
  );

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
    void props.onPatchSettings({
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
          message: m().settings.cloudPermissionDenied,
          latencyMs: 0,
        });
        return;
      }
    }
    setTestingCloudTts(true);
    try {
      const { testCloudTtsConnection } = await import('../../src/tts/cloud-tts-provider');
      const res = await testCloudTtsConnection(
        {
          ...cfg,
          protocol: cfg.protocol || preset.protocol,
          baseUrl: targetUrl,
        },
        undefined,
        props.locale,
      );
      setCloudTtsTest(res);
      if (res.ok && res.audio) {
        void playPreviewAudio(res.audio.buffer).catch(() => {});
      }
    } finally {
      setTestingCloudTts(false);
    }
  };

  const setPlaybackRate = (rate: number) => {
    void props.onPatchSettings({ playbackRate: rate });
    chrome.runtime
      .sendMessage({ type: 'SET_PLAYBACK_RATE', rate } satisfies RuntimeMessage)
      .catch(() => {});
  };

  const triggerModelDownload = async (modelId: LocalModelId) => {
    props.onModelStatusesChange((prev) => ({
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
    if (res?.statuses) props.onModelStatusesChange(res.statuses);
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
    if (res?.statuses) props.onModelStatusesChange(res.statuses);

    // If the user deleted the currently pinned offline engine, switch back to auto cleanly.
    if (
      (modelId === 'all' &&
        (settings().routingMode === 'mili-tts' || settings().routingMode === 'kokoro')) ||
      settings().routingMode === modelId
    ) {
      void props.onPatchSettings({ routingMode: 'auto' });
    }

    const msg = m().settings;
    const label =
      modelId === 'all'
        ? msg.cacheTargetAll
        : modelId === 'mili-tts'
          ? msg.cacheTargetMili
          : msg.cacheTargetKokoro;
    const text = msg.cacheDeletedNotice(label, prevBytes > 0 ? formatBytes(prevBytes) : undefined);
    props.onLocalNotice({ kind: 'success', text, expiresAt: Date.now() + 3000 });
  };

  const openChromeOnDeviceInternals = () => {
    if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
      void chrome.tabs.create({ url: 'chrome://on-device-internals' });
    }
  };

  const resetToRecommended = () => {
    const recommended: WebReaderSettings = {
      ...createRecommendedSettings(),
      theme: settings().theme,
      language: settings().language,
    };
    void props.onPatchSettings(recommended).then(() => {
      refreshModelStatuses();
      probeSidecar(recommended.sidecar);
    });
  };

  const activeSidecarPreset = () =>
    settings().sidecar.model.toLowerCase().includes('qwen3') ? 'qwen3' : 'kokoro';

  const sidecarVoiceOptions = () => {
    const loc = props.locale;
    const base =
      activeSidecarPreset() === 'qwen3' ? SIDECAR_QWEN3_VOICES : SIDECAR_KOKORO_VOICES;
    const mapped = base.map((v) => ({ id: v.id, label: getOptionLabel(v, loc) }));
    const current = settings().sidecar.voice.trim();
    if (current && !mapped.some((v) => v.id.toLowerCase() === current.toLowerCase())) {
      const suffix = loc === 'en' ? ` (${m().common.custom})` : `（${m().common.custom}）`;
      return [{ id: current, label: `${current}${suffix}` }, ...mapped];
    }
    return mapped;
  };

  const activeLlmPreset = () => resolveLlmPreset(settings().llm);
  const activeLlmShortName = () => {
    const full = getLlmPresetLabel(activeLlmPreset(), props.locale);
    return full.split(/[（(]/)[0]?.trim() || full;
  };

  const llmModelOptions = () => {
    const loc = props.locale;
    const preset = activeLlmPreset();
    const items: Array<{ id: string; label: string }> = preset.models.map((item) => ({
      id: item.id,
      label: getOptionLabel(item, loc),
    }));
    const seen = new Set(items.map((item) => item.id));
    for (const id of discoveredLlmModels()) {
      if (!seen.has(id)) {
        seen.add(id);
        items.push({ id, label: id });
      }
    }
    const current = settings().llm.model.trim();
    if (current && !seen.has(current)) {
      const suffix = loc === 'en' ? ` (${m().common.current})` : `（${m().common.current}）`;
      items.unshift({ id: current, label: `${current}${suffix}` });
    }
    return items;
  };

  const selectLlmPreset = (presetId: LlmPresetId) => {
    const preset = LLM_PROVIDER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setLlmTest(null);
    setDiscoveredLlmModels([]);
    setCustomModelMode(preset.id === 'custom');
    void props.onPatchSettings({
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

  const themeOptions = createMemo<ReadonlyArray<{ id: ThemeMode; label: string }>>(() => [
    { id: 'system', label: m().settings.themeSystem },
    { id: 'light', label: m().settings.themeLight },
    { id: 'dark', label: m().settings.themeDark },
  ]);

  const languageOptions = createMemo<ReadonlyArray<{ id: UiLanguageSetting; label: string }>>(() => [
    { id: 'auto', label: m().settings.languageAuto },
    { id: 'zh', label: m().settings.languageZh },
    { id: 'en', label: m().settings.languageEn },
  ]);

  return (
    <main class="flex-1 space-y-4 overflow-y-auto px-4 py-4 text-xs">
      {/* 0. Appearance & Language */}
      <section class="space-y-2">
        <h2 class="font-semibold text-stone-800 dark:text-zinc-200">
          {m().settings.appearanceTitle}
        </h2>
        <div class="space-y-2.5 rounded-xl border border-stone-200 bg-white p-3 shadow-[0_1px_2px_rgba(28,25,23,0.03)] dark:border-zinc-800 dark:bg-zinc-900/50 dark:shadow-none">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] text-stone-600 dark:text-zinc-400">
              {m().settings.themeLabel}
            </span>
            <div class="flex rounded-lg bg-stone-100 p-0.5 text-[11px] dark:bg-zinc-950">
              <For each={themeOptions()}>
                {(opt) => (
                  <button
                    type="button"
                    onClick={() => void props.onPatchSettings({ theme: opt.id })}
                    class={[
                      'rounded-md px-2.5 py-1 transition',
                      {
                        'bg-white font-medium text-stone-950 shadow-2xs dark:bg-zinc-800 dark:text-white dark:shadow-none':
                          settings().theme === opt.id,
                        'text-stone-600 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-200':
                          settings().theme !== opt.id,
                      },
                    ]}
                  >
                    {opt.label}
                  </button>
                )}
              </For>
            </div>
          </div>

          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] text-stone-600 dark:text-zinc-400">
              {m().settings.languageLabel}
            </span>
            <div class="flex rounded-lg bg-stone-100 p-0.5 text-[11px] dark:bg-zinc-950">
              <For each={languageOptions()}>
                {(opt) => (
                  <button
                    type="button"
                    onClick={() => void props.onPatchSettings({ language: opt.id })}
                    class={[
                      'rounded-md px-2.5 py-1 transition',
                      {
                        'bg-white font-medium text-stone-950 shadow-2xs dark:bg-zinc-800 dark:text-white dark:shadow-none':
                          settings().language === opt.id,
                        'text-stone-600 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-200':
                          settings().language !== opt.id,
                      },
                    ]}
                  >
                    {opt.label}
                  </button>
                )}
              </For>
            </div>
          </div>
        </div>
      </section>

      {/* 1. Voice Engine */}
      <section class="space-y-2">
        <h2 class="font-semibold text-stone-800 dark:text-zinc-200">
          {m().settings.voiceModeTitle}
        </h2>

        {/* Smart Auto (Default) */}
        <div
          class={[
            'rounded-xl border p-3 transition-colors',
            {
              'border-amber-500/80 bg-amber-50/75 dark:border-amber-500/70 dark:bg-amber-500/8':
                settings().routingMode === 'auto',
              'border-stone-200 bg-white shadow-[0_1px_2px_rgba(28,25,23,0.03)] hover:border-stone-300 dark:border-zinc-800 dark:bg-zinc-900/50 dark:shadow-none dark:hover:border-zinc-700':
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
                <span class="font-medium text-stone-950 dark:text-white">
                  {m().routingModes.auto}
                </span>
                <span class="rounded bg-amber-500/18 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                  {m().common.recommended}
                </span>
                <InfoTooltip info={getVoiceModeInfo('auto', props.locale)} />
              </div>
              <p class="mt-0.5 text-[11px] text-stone-600 dark:text-zinc-400">
                {m().settings.autoDesc}
              </p>
            </div>
            <span class="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] text-stone-700 dark:bg-zinc-800 dark:text-zinc-300">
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
            <div class="mt-2.5 border-t border-stone-200/90 pt-2 dark:border-zinc-800/80">
              <Show
                when={miliStatus().status === 'downloading'}
                fallback={
                  <button
                    type="button"
                    onClick={() => void triggerModelDownload('mili-tts')}
                    class="w-full rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-medium text-amber-900 transition hover:bg-amber-500/25 dark:text-amber-200"
                  >
                    {m().settings.autoQuickDownloadMili}
                  </button>
                }
              >
                <div class="space-y-1">
                  <div class="flex justify-between text-[11px] text-amber-800 dark:text-amber-200">
                    <span>{m().settings.downloadingOfflineZh}</span>
                    <span>{Math.round(miliStatus().progress * 100)}%</span>
                  </div>
                  <div class="h-1.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-zinc-800">
                    <div
                      class="h-full bg-amber-500 transition-[width]"
                      style={{ width: `${Math.max(5, Math.round(miliStatus().progress * 100))}%` }}
                    />
                  </div>
                </div>
              </Show>
            </div>
          </Show>
        </div>

        {/* Offline Chinese mili-tts */}
        <div
          class={[
            'rounded-xl border p-3 transition-colors',
            {
              'border-amber-500/80 bg-amber-50/75 dark:border-amber-500/70 dark:bg-amber-500/8':
                settings().routingMode === 'mili-tts',
              'border-stone-200 bg-white shadow-[0_1px_2px_rgba(28,25,23,0.03)] hover:border-stone-300 dark:border-zinc-800 dark:bg-zinc-900/50 dark:shadow-none dark:hover:border-zinc-700':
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
              <div class="flex items-center gap-1.5">
                <span class="font-medium text-stone-900 dark:text-zinc-100">
                  {m().routingModes['mili-tts']}
                </span>
                <InfoTooltip info={getVoiceModeInfo('mili-tts', props.locale)} />
              </div>
              <p class="mt-0.5 text-[11px] text-stone-600 dark:text-zinc-400">
                {m().settings.offlineZhDesc}
              </p>
            </button>
            <Show
              when={miliStatus().status === 'ready'}
              fallback={
                <div class="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={miliStatus().status === 'downloading'}
                    onClick={() => void triggerModelDownload('mili-tts')}
                    class="rounded-md bg-stone-200/85 px-2.5 py-1 text-[11px] font-medium text-stone-900 hover:bg-stone-300/80 disabled:opacity-50 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                  >
                    {miliStatus().status === 'downloading'
                      ? `${Math.round(miliStatus().progress * 100)}%`
                      : m().common.download}
                  </button>
                  <Show when={miliStatus().cachedBytes > 0}>
                    <button
                      type="button"
                      title={m().settings.deleteCachedModelTitle}
                      onClick={() => void triggerClearCache('mili-tts')}
                      class="rounded-md border border-stone-200 px-2 py-1 text-[11px] text-stone-500 hover:border-red-400 hover:text-red-600 dark:border-zinc-800 dark:text-zinc-400 dark:hover:border-red-500/40 dark:hover:text-red-300"
                    >
                      {m().common.delete}
                    </button>
                  </Show>
                </div>
              }
            >
              <div class="flex shrink-0 items-center gap-2">
                <span class="text-[11px] text-emerald-700 dark:text-emerald-400">
                  {m().settings.readyWithSize(formatBytes(miliStatus().cachedBytes))}
                </span>
                <button
                  type="button"
                  title={m().settings.deleteMiliTitle}
                  onClick={() => void triggerClearCache('mili-tts')}
                  class="rounded-md border border-stone-200 px-2 py-0.5 text-[11px] text-stone-500 transition hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-zinc-800 dark:text-zinc-400 dark:hover:border-red-500/40 dark:hover:bg-red-950/40 dark:hover:text-red-300"
                >
                  {m().common.delete}
                </button>
              </div>
            </Show>
          </div>
          <Show when={miliStatus().status === 'downloading'}>
            <div class="mt-2 h-1 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-zinc-800">
              <div
                class="h-full bg-amber-500 transition-[width]"
                style={{ width: `${Math.max(5, Math.round(miliStatus().progress * 100))}%` }}
              />
            </div>
          </Show>
        </div>

        {/* Offline Bilingual Kokoro */}
        <div
          class={[
            'rounded-xl border p-3 transition-colors',
            {
              'border-amber-500/80 bg-amber-50/75 dark:border-amber-500/70 dark:bg-amber-500/8':
                settings().routingMode === 'kokoro',
              'border-stone-200 bg-white shadow-[0_1px_2px_rgba(28,25,23,0.03)] hover:border-stone-300 dark:border-zinc-800 dark:bg-zinc-900/50 dark:shadow-none dark:hover:border-zinc-700':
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
              <div class="flex items-center gap-1.5">
                <span class="font-medium text-stone-900 dark:text-zinc-100">
                  {m().routingModes.kokoro}
                </span>
                <InfoTooltip info={getVoiceModeInfo('kokoro', props.locale)} />
              </div>
              <p class="mt-0.5 text-[11px] text-stone-600 dark:text-zinc-400">
                {m().settings.offlineBiDesc}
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
                    class="rounded-md bg-stone-200/85 px-2.5 py-1 text-[11px] font-medium text-stone-900 hover:bg-stone-300/80 disabled:opacity-50 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                  >
                    {kokoroStatus().status === 'downloading'
                      ? `${Math.round(kokoroStatus().progress * 100)}%`
                      : m().settings.downloadWithSize(formatBytes(kokoroStatus().estimatedBytes))}
                  </button>
                  <Show when={kokoroStatus().cachedBytes > 0}>
                    <button
                      type="button"
                      title={m().settings.deleteKokoroTitle}
                      onClick={() => void triggerClearCache('kokoro')}
                      class="rounded-md border border-stone-200 px-2 py-1 text-[11px] text-stone-500 hover:border-red-400 hover:text-red-600 dark:border-zinc-800 dark:text-zinc-400 dark:hover:border-red-500/40 dark:hover:text-red-300"
                    >
                      {m().common.delete}
                    </button>
                  </Show>
                </div>
              }
            >
              <div class="flex shrink-0 items-center gap-2">
                <span class="text-[11px] text-emerald-700 dark:text-emerald-400">
                  {m().settings.readyWithSize(formatBytes(kokoroStatus().cachedBytes))}
                </span>
                <button
                  type="button"
                  title={m().settings.deleteKokoroTitle}
                  onClick={() => void triggerClearCache('kokoro')}
                  class="rounded-md border border-stone-200 px-2 py-0.5 text-[11px] text-stone-500 transition hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-zinc-800 dark:text-zinc-400 dark:hover:border-red-500/40 dark:hover:bg-red-950/40 dark:hover:text-red-300"
                >
                  {m().common.delete}
                </button>
              </div>
            </Show>
          </div>
          <Show when={kokoroStatus().status === 'downloading'}>
            <div class="mt-2 h-1 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-zinc-800">
              <div
                class="h-full bg-emerald-500 transition-[width]"
                style={{ width: `${Math.max(4, Math.round(kokoroStatus().progress * 100))}%` }}
              />
            </div>
          </Show>
          <Show when={kokoroStatus().errorMessage}>
            <p class="mt-1.5 text-[11px] text-red-600 dark:text-red-400">
              {kokoroStatus().errorMessage}
            </p>
          </Show>
        </div>

        {/* Local Acceleration (macOS MLX / Windows·Linux CUDA & CPU) */}
        <div
          class={[
            'rounded-xl border p-3 transition-colors',
            {
              'border-amber-500/80 bg-amber-50/75 dark:border-amber-500/70 dark:bg-amber-500/8':
                settings().routingMode === 'sidecar',
              'border-stone-200 bg-white shadow-[0_1px_2px_rgba(28,25,23,0.03)] hover:border-stone-300 dark:border-zinc-800 dark:bg-zinc-900/50 dark:shadow-none dark:hover:border-zinc-700':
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
              <div class="flex items-center gap-1.5">
                <span class="font-medium text-stone-900 dark:text-zinc-100">
                  {m().routingModes.sidecar}
                </span>
                <InfoTooltip info={getVoiceModeInfo('sidecar', props.locale)} />
              </div>
              <p class="mt-0.5 text-[11px] text-stone-600 dark:text-zinc-400">
                {hostPlatform === 'macos'
                  ? m().settings.localAccelDescMac
                  : m().settings.localAccelDescOther}
              </p>
            </div>
            <span
              class={[
                'shrink-0 text-[11px]',
                {
                  'text-emerald-700 dark:text-emerald-400': sidecarOnline(),
                  'text-stone-400 dark:text-zinc-500': !sidecarOnline(),
                },
              ]}
            >
              {sidecarTest()
                ? sidecarOnline()
                  ? m().settings.connected
                  : m().settings.notStarted
                : testingSidecar()
                  ? m().settings.checking
                  : m().settings.notStarted}
            </span>
          </button>
        </div>

        {/* Cloud TTS (Opt-in only) */}
        <div
          class={[
            'rounded-xl border p-3 transition-colors',
            {
              'border-amber-500/80 bg-amber-50/75 dark:border-amber-500/70 dark:bg-amber-500/8':
                settings().routingMode === 'cloud-tts',
              'border-stone-200 bg-white shadow-[0_1px_2px_rgba(28,25,23,0.03)] hover:border-stone-300 dark:border-zinc-800 dark:bg-zinc-900/50 dark:shadow-none dark:hover:border-zinc-700':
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
                <span class="font-medium text-stone-900 dark:text-zinc-100">
                  {m().routingModes['cloud-tts']}
                </span>
                <span class="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-700 dark:bg-zinc-800 dark:text-zinc-300">
                  {activeCloudTtsText().shortLabel}
                </span>
                <InfoTooltip info={getVoiceModeInfo('cloud-tts', props.locale)} />
              </div>
              <p class="mt-0.5 text-[11px] text-stone-600 dark:text-zinc-400">
                {m().settings.cloudTtsDesc}
              </p>
            </div>
            <span
              class={[
                'shrink-0 text-[11px]',
                {
                  'text-emerald-700 dark:text-emerald-400': cloudTtsStatusBadge().ready,
                  'text-stone-400 dark:text-zinc-500': !cloudTtsStatusBadge().ready,
                },
              ]}
            >
              {cloudTtsStatusBadge().label}
            </span>
          </button>
        </div>
      </section>

      {/* 2. Context-sensitive voice / preset selector */}
      <Show when={settings().routingMode !== 'web-speech'}>
        <section class="space-y-2">
          <h2 class="font-semibold text-stone-800 dark:text-zinc-200">
            {settings().routingMode === 'sidecar'
              ? m().settings.sectionLocalPreset
              : settings().routingMode === 'cloud-tts'
                ? m().settings.sectionCloudConfig
                : m().settings.sectionVoice}
          </h2>

          <Show when={settings().routingMode === 'cloud-tts'}>
            <div class="space-y-2.5 rounded-xl border border-stone-200 bg-white p-3 shadow-[0_1px_2px_rgba(28,25,23,0.03)] dark:border-zinc-800 dark:bg-zinc-900/50 dark:shadow-none">
              <label class="block space-y-1">
                <span class="text-[11px] text-stone-600 dark:text-zinc-400">
                  {m().settings.providerLabel}
                </span>
                <select
                  value={activeCloudTtsPreset().id}
                  onChange={(e) =>
                    selectCloudTtsPreset(e.currentTarget.value as CloudTtsPresetId)
                  }
                  class="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  <For each={CLOUD_TTS_PRESETS}>
                    {(preset) => (
                      <option value={preset.id}>
                        {getCloudPresetText(preset, props.locale).label}
                      </option>
                    )}
                  </For>
                </select>
                <p class="text-[10px] text-stone-500 dark:text-zinc-500">
                  {activeCloudTtsText().costHint}
                </p>
              </label>

              <Show when={activeCloudTtsPreset().id === 'custom'}>
                <label class="block space-y-1">
                  <span class="text-[11px] text-stone-600 dark:text-zinc-400">
                    {m().settings.endpointUrlOpenAiLabel}
                  </span>
                  <input
                    type="text"
                    placeholder="https://your-gateway.example.com/v1/audio/speech"
                    value={settings().cloudTts.baseUrl}
                    onInput={(e) =>
                      void props.onPatchSettings({
                        cloudTts: { ...settings().cloudTts, baseUrl: e.currentTarget.value },
                      })
                    }
                    class="w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-mono text-[11px] text-stone-900 placeholder:text-stone-400 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                </label>
              </Show>

              <label class="block space-y-1">
                <span class="text-[11px] text-stone-600 dark:text-zinc-400">
                  {m().settings.apiKeyLocalLabel}
                </span>
                <input
                  type="password"
                  placeholder="sk-..."
                  value={settings().cloudTts.apiKey}
                  onInput={(e) =>
                    void props.onPatchSettings({
                      cloudTts: { ...settings().cloudTts, apiKey: e.currentTarget.value },
                    })
                  }
                  class="w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-mono text-[11px] text-stone-900 placeholder:text-stone-400 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </label>

              <Show
                when={activeCloudTtsPreset().models.length > 0}
                fallback={
                  <label class="block space-y-1">
                    <span class="flex items-center gap-1.5 text-[11px] text-stone-600 dark:text-zinc-400">
                      <span>{m().settings.modelLabel}</span>
                      <InfoTooltip
                        info={getCloudModelInfo(
                          activeCloudTtsPreset().id,
                          settings().cloudTts.model,
                          props.locale,
                        )}
                      />
                    </span>
                    <input
                      type="text"
                      placeholder={m().settings.customCloudModelPlaceholder}
                      value={settings().cloudTts.model}
                      onInput={(e) =>
                        void props.onPatchSettings({
                          cloudTts: { ...settings().cloudTts, model: e.currentTarget.value },
                        })
                      }
                      class="w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-mono text-[11px] text-stone-900 placeholder:text-stone-400 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    />
                  </label>
                }
              >
                <label class="block space-y-1">
                  <span class="flex items-center gap-1.5 text-[11px] text-stone-600 dark:text-zinc-400">
                    <span>{m().settings.modelLabel}</span>
                    <InfoTooltip
                      info={getCloudModelInfo(
                        activeCloudTtsPreset().id,
                        settings().cloudTts.model,
                        props.locale,
                      )}
                    />
                  </span>
                  <select
                    value={
                      activeCloudTtsPreset().models.some((item) => item.id === settings().cloudTts.model)
                        ? settings().cloudTts.model
                        : CUSTOM_MODEL_SENTINEL
                    }
                    onChange={(e) => {
                      const val = e.currentTarget.value;
                      if (val === CUSTOM_MODEL_SENTINEL) {
                        void props.onPatchSettings({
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
                      void props.onPatchSettings({
                        cloudTts: { ...settings().cloudTts, model: val, voice: nextVoice },
                      });
                    }}
                    class="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    <For each={activeCloudTtsPreset().models}>
                      {(item) => <option value={item.id}>{getOptionLabel(item, props.locale)}</option>}
                    </For>
                    <option value={CUSTOM_MODEL_SENTINEL}>{m().settings.customModelOption}</option>
                  </select>
                </label>
                <Show
                  when={
                    !activeCloudTtsPreset().models.some(
                      (item) => item.id === settings().cloudTts.model,
                    )
                  }
                >
                  <input
                    type="text"
                    placeholder={m().settings.customModelPlaceholder}
                    value={settings().cloudTts.model}
                    onInput={(e) =>
                      void props.onPatchSettings({
                        cloudTts: { ...settings().cloudTts, model: e.currentTarget.value },
                      })
                    }
                    class="w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-mono text-[11px] text-stone-900 placeholder:text-stone-400 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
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
                    <span class="text-[11px] text-stone-600 dark:text-zinc-400">
                      {m().settings.voiceIdLabel}
                    </span>
                    <input
                      type="text"
                      placeholder={
                        activeCloudTtsText().voicePlaceholder ??
                        m().settings.voiceIdOptionalPlaceholder
                      }
                      value={settings().cloudTts.voice}
                      onInput={(e) =>
                        void props.onPatchSettings({
                          cloudTts: { ...settings().cloudTts, voice: e.currentTarget.value },
                        })
                      }
                      class="w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-mono text-[11px] text-stone-900 placeholder:text-stone-400 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    />
                  </label>
                }
              >
                <label class="block space-y-1">
                  <span class="text-[11px] text-stone-600 dark:text-zinc-400">
                    {m().settings.voiceLabel}
                  </span>
                  <select
                    value={
                      activeCloudTtsVoices().some((v) => v.id === settings().cloudTts.voice)
                        ? settings().cloudTts.voice
                        : CUSTOM_MODEL_SENTINEL
                    }
                    onChange={(e) => {
                      const val = e.currentTarget.value;
                      void props.onPatchSettings({
                        cloudTts: {
                          ...settings().cloudTts,
                          voice: val === CUSTOM_MODEL_SENTINEL ? '' : val,
                        },
                      });
                    }}
                    class="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    <For each={activeCloudTtsVoices()}>
                      {(v) => <option value={v.id}>{getOptionLabel(v, props.locale)}</option>}
                    </For>
                    <option value={CUSTOM_MODEL_SENTINEL}>{m().settings.customVoiceOption}</option>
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
                        ? m().settings.customVoiceDashscopePlaceholder
                        : activeCloudTtsPreset().id === 'stepfun'
                          ? m().settings.customVoiceStepfunPlaceholder
                          : activeCloudTtsPreset().id === 'siliconflow'
                            ? m().settings.customVoiceSiliconflowPlaceholder
                            : activeCloudTtsPreset().id === 'deepinfra'
                              ? m().settings.customVoiceDeepinfraPlaceholder
                              : m().settings.customVoiceGenericPlaceholder
                    }
                    value={settings().cloudTts.voice}
                    onInput={(e) =>
                      void props.onPatchSettings({
                        cloudTts: { ...settings().cloudTts, voice: e.currentTarget.value },
                      })
                    }
                    class="w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-mono text-[11px] text-stone-900 placeholder:text-stone-400 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                </Show>
              </Show>

              <div class="space-y-1.5 pt-0.5">
                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={testingCloudTts()}
                    onClick={() => void runCloudTtsTest()}
                    class="inline-flex shrink-0 items-center rounded-lg border border-stone-300 bg-stone-100 px-3 py-1.5 text-[11px] font-medium text-stone-900 transition hover:bg-stone-200 disabled:opacity-70 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                  >
                    <Show when={cloudTestLoaderState()}>
                      {(st) => (
                        <AgentLoader
                          state={st()}
                          size={15}
                          surface="button"
                          theme={props.resolvedTheme}
                          alignText
                          class="mr-1.5"
                        />
                      )}
                    </Show>
                    <span class={testingCloudTts() ? 'wr-status-shimmer' : ''}>
                      {testingCloudTts() ? m().settings.testingPreview : m().settings.testAndPreview}
                    </span>
                  </button>
                  <Show when={cloudTtsTest()?.ok}>
                    <span class="min-w-0 flex-1 truncate text-[11px] text-emerald-700 dark:text-emerald-400">
                      {cloudTtsTest()?.message}
                    </span>
                  </Show>
                </div>
                <Show when={cloudTtsTest() && !cloudTtsTest()?.ok}>
                  <p class="break-words text-[11px] leading-snug text-red-600 dark:text-red-400">
                    {cloudTtsTest()?.message}
                  </p>
                </Show>
              </div>
            </div>
          </Show>

          <Show when={settings().routingMode === 'sidecar'}>
            <div class="space-y-2.5">
              <div class="flex rounded-lg border border-stone-200 bg-stone-100 p-0.5 text-[11px] dark:border-zinc-800 dark:bg-zinc-900/70">
                <button
                  type="button"
                  onClick={() => setSidecarPlatformTab('macos')}
                  class={[
                    'flex-1 rounded-md py-1 transition',
                    {
                      'bg-white font-medium text-stone-950 shadow-2xs dark:bg-zinc-800 dark:text-white dark:shadow-none':
                        sidecarPlatformTab() === 'macos',
                      'text-stone-600 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-200':
                        sidecarPlatformTab() !== 'macos',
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
                      'bg-white font-medium text-stone-950 shadow-2xs dark:bg-zinc-800 dark:text-white dark:shadow-none':
                        sidecarPlatformTab() === 'windows',
                      'text-stone-600 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-200':
                        sidecarPlatformTab() !== 'windows',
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
                        void props.onPatchSettings({ sidecar: { ...WINDOWS_KOKORO_SIDECAR_PRESET } });
                        probeSidecar(WINDOWS_KOKORO_SIDECAR_PRESET);
                      }}
                      class={[
                        'rounded-lg border px-2.5 py-2 text-left transition',
                        {
                          'border-emerald-500/70 bg-emerald-50 text-emerald-900 dark:border-emerald-500/60 dark:bg-emerald-500/12 dark:text-emerald-200':
                            activeSidecarPreset() === 'kokoro' &&
                            settings().sidecar.baseUrl.includes('8880'),
                          'border-stone-200 bg-white text-stone-700 hover:border-stone-300 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-300 dark:hover:border-zinc-700':
                            !(
                              activeSidecarPreset() === 'kokoro' &&
                              settings().sidecar.baseUrl.includes('8880')
                            ),
                        },
                      ]}
                    >
                      <div class="flex items-center justify-between gap-1">
                        <span class="font-medium">{m().settings.presetFastTitle}</span>
                        <InfoTooltip info={getLocalPresetInfo('win-kokoro', props.locale)} />
                      </div>
                      <div class="mt-0.5 text-[10px] opacity-75">
                        {m().settings.presetFastSubOther}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void props.onPatchSettings({ sidecar: { ...WINDOWS_QWEN3_SIDECAR_PRESET } });
                        probeSidecar(WINDOWS_QWEN3_SIDECAR_PRESET);
                      }}
                      class={[
                        'rounded-lg border px-2.5 py-2 text-left transition',
                        {
                          'border-amber-500/70 bg-amber-50 text-amber-900 dark:border-amber-500/60 dark:bg-amber-500/12 dark:text-amber-200':
                            activeSidecarPreset() === 'qwen3' &&
                            !settings().sidecar.model.toLowerCase().includes('mlx'),
                          'border-stone-200 bg-white text-stone-700 hover:border-stone-300 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-300 dark:hover:border-zinc-700':
                            !(
                              activeSidecarPreset() === 'qwen3' &&
                              !settings().sidecar.model.toLowerCase().includes('mlx')
                            ),
                        },
                      ]}
                    >
                      <div class="flex items-center justify-between gap-1">
                        <span class="font-medium">{m().settings.presetExpressiveTitle}</span>
                        <InfoTooltip info={getLocalPresetInfo('win-qwen3', props.locale)} />
                      </div>
                      <div class="mt-0.5 text-[10px] opacity-75">
                        {m().settings.presetExpressiveSubOther}
                      </div>
                    </button>
                  </div>
                }
              >
                <div class="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void props.onPatchSettings({ sidecar: { ...MLX_KOKORO_SIDECAR_PRESET } });
                      probeSidecar(MLX_KOKORO_SIDECAR_PRESET);
                    }}
                    class={[
                      'rounded-lg border px-2.5 py-2 text-left transition',
                      {
                        'border-emerald-500/70 bg-emerald-50 text-emerald-900 dark:border-emerald-500/60 dark:bg-emerald-500/12 dark:text-emerald-200':
                          activeSidecarPreset() === 'kokoro' &&
                          settings().sidecar.model.toLowerCase().includes('mlx'),
                        'border-stone-200 bg-white text-stone-700 hover:border-stone-300 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-300 dark:hover:border-zinc-700':
                          !(
                            activeSidecarPreset() === 'kokoro' &&
                            settings().sidecar.model.toLowerCase().includes('mlx')
                          ),
                      },
                    ]}
                  >
                    <div class="flex items-center justify-between gap-1">
                      <span class="font-medium">{m().settings.presetFastTitle}</span>
                      <InfoTooltip info={getLocalPresetInfo('mac-kokoro', props.locale)} />
                    </div>
                    <div class="mt-0.5 text-[10px] opacity-75">
                      {m().settings.presetFastSubMac}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void props.onPatchSettings({ sidecar: { ...MLX_QWEN3_SIDECAR_PRESET } });
                      probeSidecar(MLX_QWEN3_SIDECAR_PRESET);
                    }}
                    class={[
                      'rounded-lg border px-2.5 py-2 text-left transition',
                      {
                        'border-amber-500/70 bg-amber-50 text-amber-900 dark:border-amber-500/60 dark:bg-amber-500/12 dark:text-amber-200':
                          activeSidecarPreset() === 'qwen3' &&
                          settings().sidecar.model.toLowerCase().includes('mlx'),
                        'border-stone-200 bg-white text-stone-700 hover:border-stone-300 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-300 dark:hover:border-zinc-700':
                          !(
                            activeSidecarPreset() === 'qwen3' &&
                            settings().sidecar.model.toLowerCase().includes('mlx')
                          ),
                      },
                    ]}
                  >
                    <div class="flex items-center justify-between gap-1">
                      <span class="font-medium">{m().settings.presetExpressiveTitle}</span>
                      <InfoTooltip info={getLocalPresetInfo('mac-qwen3', props.locale)} />
                    </div>
                    <div class="mt-0.5 text-[10px] opacity-75">
                      {m().settings.presetExpressiveSubMac}
                    </div>
                  </button>
                </div>
              </Show>

              <label class="block space-y-1">
                <span class="text-[11px] text-stone-600 dark:text-zinc-400">
                  {m().settings.localVoiceLabel}
                </span>
                <select
                  value={settings().sidecar.voice}
                  onChange={(e) =>
                    void props.onPatchSettings({
                      sidecar: { ...settings().sidecar, voice: e.currentTarget.value },
                    })
                  }
                  class="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  <For each={sidecarVoiceOptions()}>
                    {(voice) => <option value={voice.id}>{voice.label}</option>}
                  </For>
                </select>
              </label>

              <Show when={!sidecarOnline()}>
                <div class="space-y-1 rounded-lg border border-stone-200 bg-stone-100/80 px-2.5 py-2 text-[10px] text-stone-600 dark:border-zinc-800/80 dark:bg-zinc-950/70 dark:text-zinc-400">
                  <Show
                    when={sidecarPlatformTab() === 'macos'}
                    fallback={
                      <>
                        <p class="text-stone-800 dark:text-zinc-300">
                          {m().settings.quickStartOther}
                        </p>
                        <code class="block overflow-x-auto rounded bg-white px-2 py-1 font-mono text-[10px] text-amber-800 dark:bg-zinc-900 dark:text-amber-200/90">
                          docker run --gpus all -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-gpu:latest
                        </code>
                        <p class="text-stone-500 dark:text-zinc-500">
                          {m().settings.quickStartOtherCpuPrefix}
                          <code class="font-mono">kokoro-fastapi-cpu:latest</code>
                          {m().settings.quickStartOtherCpuMid}
                          <code class="font-mono">scripts\start-sidecar-windows.ps1</code>
                          {m().settings.quickStartOtherCpuSuffix}
                        </p>
                      </>
                    }
                  >
                    <p class="text-stone-800 dark:text-zinc-300">
                      {m().settings.quickStartMac}
                    </p>
                    <code class="block overflow-x-auto rounded bg-white px-2 py-1 font-mono text-[10px] text-amber-800 dark:bg-zinc-900 dark:text-amber-200/90">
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
                void props
                  .onPatchSettings({
                    localModels: { ...settings().localModels, miliVoice },
                  })
                  .then(() => refreshModelStatuses());
              }}
              class="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <For each={MILI_VOICES}>
                {(voice) => <option value={voice.id}>{getOptionLabel(voice, props.locale)}</option>}
              </For>
            </select>
          </Show>

          <Show when={settings().routingMode === 'kokoro'}>
            <select
              value={settings().localModels.kokoroVoice}
              onChange={(e) =>
                void props.onPatchSettings({
                  localModels: {
                    ...settings().localModels,
                    kokoroVoice: e.currentTarget.value,
                  },
                })
              }
              class="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <For each={KOKORO_VOICES}>
                {(voice) => <option value={voice.id}>{getOptionLabel(voice, props.locale)}</option>}
              </For>
            </select>
          </Show>

          <Show when={settings().routingMode === 'auto'}>
            <div class="space-y-2">
              <Show when={settings().sidecar.enabled && sidecarOnline()}>
                <label class="block space-y-1">
                  <span class="text-[11px] text-stone-600 dark:text-zinc-400">
                    {m().settings.localVoiceActiveLabel(
                      activeSidecarPreset() === 'qwen3' ? 'Qwen3-TTS' : 'Kokoro-82M',
                    )}
                  </span>
                  <select
                    value={settings().sidecar.voice}
                    onChange={(e) =>
                      void props.onPatchSettings({
                        sidecar: { ...settings().sidecar, voice: e.currentTarget.value },
                      })
                    }
                    class="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    <For each={sidecarVoiceOptions()}>
                      {(voice) => <option value={voice.id}>{voice.label}</option>}
                    </For>
                  </select>
                </label>
              </Show>
              <div class="grid grid-cols-2 gap-2">
                <label class="block space-y-1">
                  <span class="text-[11px] text-stone-600 dark:text-zinc-400">
                    {m().settings.offlineZhVoiceLabel}
                  </span>
                  <select
                    value={settings().localModels.miliVoice}
                    onChange={(e) => {
                      const miliVoice = e.currentTarget.value as MiliVoiceId;
                      void props
                        .onPatchSettings({
                          localModels: { ...settings().localModels, miliVoice },
                        })
                        .then(() => refreshModelStatuses());
                    }}
                    class="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    <For each={MILI_VOICES}>
                      {(voice) => (
                        <option value={voice.id}>{getOptionLabel(voice, props.locale)}</option>
                      )}
                    </For>
                  </select>
                </label>
                <label class="block space-y-1">
                  <span class="text-[11px] text-stone-600 dark:text-zinc-400">
                    {m().settings.offlineBiVoiceLabel}
                  </span>
                  <select
                    value={settings().localModels.kokoroVoice}
                    onChange={(e) =>
                      void props.onPatchSettings({
                        localModels: {
                          ...settings().localModels,
                          kokoroVoice: e.currentTarget.value,
                        },
                      })
                    }
                    class="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    <For each={KOKORO_VOICES}>
                      {(voice) => (
                        <option value={voice.id}>{getOptionLabel(voice, props.locale)}</option>
                      )}
                    </For>
                  </select>
                </label>
              </div>
            </div>
          </Show>
        </section>
      </Show>

      {/* 3. Reading Speed */}
      <section class="space-y-2">
        <div class="flex items-center justify-between">
          <h2 class="font-semibold text-stone-800 dark:text-zinc-200">
            {m().settings.speedTitle}
          </h2>
          <span class="tabular-nums text-stone-700 dark:text-zinc-300">
            {settings().playbackRate.toFixed(2)}×
          </span>
        </div>
        <input
          type="range"
          min="0.75"
          max="2.0"
          step="0.05"
          value={settings().playbackRate}
          onInput={(e) => setPlaybackRate(Number(e.currentTarget.value))}
          class="w-full accent-amber-600 dark:accent-amber-500"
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
                    'border-amber-500/70 bg-amber-50 font-medium text-amber-900 dark:border-amber-500/60 dark:bg-amber-500/15 dark:text-amber-200':
                      Math.abs(settings().playbackRate - rate) < 0.01,
                    'border-stone-200 bg-white text-stone-600 hover:text-stone-900 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400 dark:hover:text-zinc-200':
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

      {/* 4. AI Content Filter (Optional, collapsed by default) */}
      <section class="rounded-xl border border-stone-200 bg-white/85 dark:border-zinc-800/90 dark:bg-zinc-900/35">
        <button
          type="button"
          onClick={() => setShowLlmSettings((v) => !v)}
          class="flex w-full items-center justify-between px-3 py-2.5 text-left text-stone-800 hover:text-stone-950 dark:text-zinc-300 dark:hover:text-white"
        >
          <span class="font-medium">{m().settings.aiDrawerTitle}</span>
          <span class="text-[11px] text-stone-500 dark:text-zinc-500">
            {activeLlmShortName()}
            {settings().llm.autoRefine ? m().settings.aiAutoTag : ''} ·{' '}
            {showLlmSettings() ? m().common.collapse : m().common.expand}
          </span>
        </button>

        <Show when={showLlmSettings()}>
          <div class="space-y-3 border-t border-stone-200/80 px-3 py-3 dark:border-zinc-800/80">
            <p class="text-[11px] text-stone-600 dark:text-zinc-400">
              {m().settings.aiDrawerDesc}
            </p>

            <label class="block space-y-1">
              <span class="text-[11px] text-stone-600 dark:text-zinc-400">
                {m().settings.providerLabel}
              </span>
              <select
                value={activeLlmPreset().id}
                onChange={(e) => selectLlmPreset(e.currentTarget.value as LlmPresetId)}
                class="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              >
                <optgroup label={m().settings.aiGroupLocal}>
                  <For each={LLM_PROVIDER_PRESETS.filter((p) => p.group === 'local')}>
                    {(preset) => (
                      <option value={preset.id}>{getLlmPresetLabel(preset, props.locale)}</option>
                    )}
                  </For>
                </optgroup>
                <optgroup label={m().settings.aiGroupCloud}>
                  <For each={LLM_PROVIDER_PRESETS.filter((p) => p.group === 'cloud')}>
                    {(preset) => (
                      <option value={preset.id}>{getLlmPresetLabel(preset, props.locale)}</option>
                    )}
                  </For>
                </optgroup>
                <optgroup label={m().settings.aiGroupCustom}>
                  <For each={LLM_PROVIDER_PRESETS.filter((p) => p.group === 'custom')}>
                    {(preset) => (
                      <option value={preset.id}>{getLlmPresetLabel(preset, props.locale)}</option>
                    )}
                  </For>
                </optgroup>
              </select>
            </label>

            <Show when={activeLlmPreset().id !== 'chrome-ai'}>
              <div class="space-y-2">
                <Show when={activeLlmPreset().id === 'custom'}>
                  <label class="block space-y-1">
                    <span class="text-[11px] text-stone-600 dark:text-zinc-400">
                      {m().settings.endpointUrlLabel}
                    </span>
                    <input
                      type="text"
                      value={settings().llm.baseUrl}
                      onInput={(e) =>
                        void props.onPatchSettings({
                          llm: { ...settings().llm, baseUrl: e.currentTarget.value },
                        })
                      }
                      placeholder="https://api.example.com/v1"
                      class="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-stone-900 placeholder:text-stone-400 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    />
                  </label>
                </Show>

                <Show
                  when={activeLlmPreset().id !== 'custom' && !customModelMode()}
                  fallback={
                    <label class="block space-y-1">
                      <div class="flex items-center justify-between">
                        <span class="text-[11px] text-stone-600 dark:text-zinc-400">
                          {m().settings.modelLabel}
                        </span>
                        <Show when={activeLlmPreset().id !== 'custom'}>
                          <button
                            type="button"
                            onClick={() => setCustomModelMode(false)}
                            class="text-[10px] text-amber-700 hover:underline dark:text-amber-300"
                          >
                            {m().settings.backToModelList}
                          </button>
                        </Show>
                      </div>
                      <input
                        type="text"
                        value={settings().llm.model}
                        onInput={(e) =>
                          void props.onPatchSettings({
                            llm: { ...settings().llm, model: e.currentTarget.value },
                          })
                        }
                        placeholder={m().settings.enterModelIdPlaceholder}
                        class="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-stone-900 placeholder:text-stone-400 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                      />
                    </label>
                  }
                >
                  <label class="block space-y-1">
                    <span class="text-[11px] text-stone-600 dark:text-zinc-400">
                      {m().settings.modelLabel}
                    </span>
                    <select
                      value={settings().llm.model}
                      onChange={(e) => {
                        const val = e.currentTarget.value;
                        if (val === CUSTOM_MODEL_SENTINEL) {
                          setCustomModelMode(true);
                          return;
                        }
                        void props.onPatchSettings({
                          llm: { ...settings().llm, model: val },
                        });
                      }}
                      class="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                    >
                      <For each={llmModelOptions()}>
                        {(item) => <option value={item.id}>{item.label}</option>}
                      </For>
                      <option value={CUSTOM_MODEL_SENTINEL}>
                        {m().settings.customModelOption}
                      </option>
                    </select>
                  </label>
                </Show>

                <Show when={activeLlmPreset().needsApiKey}>
                  <label class="block space-y-1">
                    <div class="flex items-center justify-between">
                      <span class="text-[11px] text-stone-600 dark:text-zinc-400">
                        {m().settings.apiKeyLabel}
                      </span>
                      <span class="text-[10px] text-stone-500 dark:text-zinc-500">
                        {m().common.localOnlyKeyHint}
                      </span>
                    </div>
                    <input
                      type="password"
                      value={settings().llm.apiKey}
                      onInput={(e) =>
                        void props.onPatchSettings({
                          llm: { ...settings().llm, apiKey: e.currentTarget.value },
                        })
                      }
                      placeholder="sk-..."
                      class="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-stone-900 placeholder:text-stone-400 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    />
                  </label>
                </Show>
              </div>
            </Show>

            <div class="space-y-1.5">
              <label class="flex cursor-pointer items-center gap-2 text-[11px] text-stone-700 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={settings().llm.autoRefine}
                  onChange={(e) =>
                    void props.onPatchSettings({
                      llm: { ...settings().llm, autoRefine: e.currentTarget.checked },
                    })
                  }
                  class="accent-amber-600 dark:accent-amber-500"
                />
                {m().settings.autoRefineCheckbox}
              </label>
              <label class="flex cursor-pointer items-center gap-2 text-[11px] text-stone-700 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={settings().llm.rewriteComplexBlocks}
                  onChange={(e) =>
                    void props.onPatchSettings({
                      llm: {
                        ...settings().llm,
                        rewriteComplexBlocks: e.currentTarget.checked,
                      },
                    })
                  }
                  class="accent-amber-600 dark:accent-amber-500"
                />
                {m().settings.rewriteComplexCheckbox}
              </label>
            </div>

            <div class="space-y-2 pt-0.5">
              <div class="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={testingLlm() || downloadingChromeAi()}
                  onClick={() => void runLlmTest()}
                  class="inline-flex items-center rounded-lg border border-stone-300 bg-stone-100 px-2.5 py-1 text-[11px] font-medium text-stone-900 hover:bg-stone-200 disabled:opacity-70 dark:border-transparent dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                >
                  <Show when={llmTestLoaderState()}>
                    {(st) => (
                      <AgentLoader
                        state={st()}
                        size={15}
                        surface="button"
                        theme={props.resolvedTheme}
                        alignText
                        class="mr-1.5"
                      />
                    )}
                  </Show>
                  <span class={testingLlm() ? 'wr-status-shimmer' : ''}>
                    {testingLlm() ? m().settings.checking : m().settings.testAvailability}
                  </span>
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
                      ? m().settings.downloadingPct(chromeAiDownloadPct())
                      : m().settings.downloadGeminiNano}
                  </button>
                </Show>
              </div>

              <Show when={downloadingChromeAi()}>
                <div class="h-1.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-zinc-800">
                  <div
                    class="h-full bg-amber-500 transition-[width]"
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
                        'text-emerald-700 dark:text-emerald-400': result().ok,
                        'text-red-600 dark:text-red-400': !result().ok,
                      },
                    ]}
                  >
                    {result().message}
                  </p>
                )}
              </Show>

              <Show when={settings().llm.provider === 'chrome-ai'}>
                <div class="space-y-1.5 rounded-lg border border-stone-200 bg-stone-100/75 px-2.5 py-2 text-[11px] text-stone-600 dark:border-zinc-800/80 dark:bg-zinc-950/60 dark:text-zinc-400">
                  <p class="leading-snug">{m().settings.geminiNanoNote}</p>
                  <div class="flex items-center justify-between gap-2">
                    <span>{m().settings.geminiNanoManaged}</span>
                    <button
                      type="button"
                      onClick={() => openChromeOnDeviceInternals()}
                      class="shrink-0 rounded border border-stone-300 bg-white px-2 py-0.5 text-stone-700 hover:border-red-400 hover:text-red-600 dark:border-zinc-700 dark:bg-transparent dark:text-zinc-300 dark:hover:border-red-500/40 dark:hover:text-red-300"
                    >
                      {m().settings.manageOrDelete}
                    </button>
                  </div>
                </div>
              </Show>
            </div>
          </div>
        </Show>
      </section>

      {/* 5. Collapsible Advanced & Cache */}
      <section class="rounded-xl border border-stone-200 bg-white/85 dark:border-zinc-800/90 dark:bg-zinc-900/35">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          class="flex w-full items-center justify-between px-3 py-2.5 text-left text-stone-800 hover:text-stone-950 dark:text-zinc-300 dark:hover:text-white"
        >
          <span class="font-medium">{m().settings.advancedDrawerTitle}</span>
          <span class="text-[11px] text-stone-500 dark:text-zinc-500">
            {totalCachedBytes() > 0 ? `${formatBytes(totalCachedBytes())} · ` : ''}
            {showAdvanced() ? m().common.collapse : m().common.expand}
          </span>
        </button>

        <Show when={showAdvanced()}>
          <div class="space-y-4 border-t border-stone-200/80 px-3 py-3 dark:border-zinc-800/80">
            {/* Quick actions */}
            <div class="flex items-center justify-between gap-2">
              <div class="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => selectRoutingMode('web-speech')}
                  class={[
                    'rounded-lg border px-2.5 py-1.5 text-[11px] transition',
                    {
                      'border-amber-500/70 bg-amber-50 font-medium text-amber-900 dark:border-amber-500/60 dark:bg-amber-500/15 dark:text-amber-200':
                        settings().routingMode === 'web-speech',
                      'border-stone-200 bg-white text-stone-600 hover:bg-stone-100 hover:text-stone-900 dark:border-zinc-800 dark:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200':
                        settings().routingMode !== 'web-speech',
                    },
                  ]}
                >
                  {m().routingModes['web-speech']}
                </button>
                <InfoTooltip info={getVoiceModeInfo('web-speech', props.locale)} />
              </div>
              <button
                type="button"
                onClick={() => resetToRecommended()}
                class="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-[11px] text-stone-700 hover:bg-stone-100 dark:border-zinc-700 dark:bg-transparent dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                {m().settings.resetDefaults}
              </button>
            </div>

            {/* Code block policy */}
            <label class="block space-y-1">
              <span class="text-stone-600 dark:text-zinc-400">
                {m().settings.codePolicyLabel}
              </span>
              <select
                value={settings().codeBlockPolicy}
                onChange={(e) =>
                  void props.onPatchSettings({
                    codeBlockPolicy: e.currentTarget.value as CodeBlockPolicy,
                  })
                }
                class="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              >
                <option value="placeholder">{m().settings.codePolicyPlaceholder}</option>
                <option value="skip">{m().settings.codePolicySkip}</option>
                <option value="read">{m().settings.codePolicyRead}</option>
              </select>
            </label>

            {/* Offline model cache & backend */}
            <div class="space-y-2 border-t border-stone-200/80 pt-3 dark:border-zinc-800/70">
              <div class="flex items-center justify-between">
                <span class="font-medium text-stone-800 dark:text-zinc-300">
                  {m().settings.offlineCacheTitle}
                </span>
                <Show when={totalCachedBytes() > 0}>
                  <button
                    type="button"
                    onClick={() => void triggerClearCache('all')}
                    class="text-[11px] text-red-600 hover:text-red-500 dark:text-red-400 dark:hover:text-red-300"
                  >
                    {m().settings.deleteAllWithSize(formatBytes(totalCachedBytes()))}
                  </button>
                </Show>
              </div>

              <div class="flex items-center justify-between text-[11px] text-stone-600 dark:text-zinc-400">
                <span>{m().settings.offlineZhCacheRow(formatBytes(miliStatus().cachedBytes))}</span>
                <Show when={miliStatus().cachedBytes > 0}>
                  <button
                    type="button"
                    onClick={() => void triggerClearCache('mili-tts')}
                    class="text-stone-500 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                  >
                    {m().common.delete}
                  </button>
                </Show>
              </div>

              <div class="flex items-center justify-between text-[11px] text-stone-600 dark:text-zinc-400">
                <span>
                  {m().settings.offlineBiCacheRow(
                    formatBytes(kokoroStatus().cachedBytes),
                    kokoroStatus().backend,
                  )}
                </span>
                <Show when={kokoroStatus().cachedBytes > 0}>
                  <button
                    type="button"
                    onClick={() => void triggerClearCache('kokoro')}
                    class="text-stone-500 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                  >
                    {m().common.delete}
                  </button>
                </Show>
              </div>

              <label class="block space-y-1 pt-1">
                <span class="text-[11px] text-stone-600 dark:text-zinc-400">
                  {m().settings.kokoroBackendLabel}
                </span>
                <select
                  value={settings().localModels.kokoroDevice}
                  onChange={(e) => {
                    const kokoroDevice = e.currentTarget.value as KokoroDevicePreference;
                    void props
                      .onPatchSettings({
                        localModels: { ...settings().localModels, kokoroDevice },
                      })
                      .then(() => refreshModelStatuses());
                  }}
                  class="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-[11px] text-stone-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  <option value="auto">{m().settings.kokoroBackendAuto}</option>
                  <option value="webgpu">{m().settings.kokoroBackendWebgpu}</option>
                  <option value="wasm">{m().settings.kokoroBackendWasm}</option>
                </select>
              </label>
            </div>

            {/* Local acceleration service parameters */}
            <div class="space-y-2 border-t border-stone-200/80 pt-3 dark:border-zinc-800/70">
              <div class="flex items-center justify-between">
                <span class="font-medium text-stone-800 dark:text-zinc-300">
                  {m().settings.localServiceParamsTitle}
                </span>
                <label class="flex cursor-pointer items-center gap-1.5 text-[11px] text-stone-600 dark:text-zinc-400">
                  <input
                    type="checkbox"
                    checked={settings().sidecar.enabled}
                    onChange={(e) =>
                      void props.onPatchSettings({
                        sidecar: { ...settings().sidecar, enabled: e.currentTarget.checked },
                      })
                    }
                    class="accent-amber-600 dark:accent-amber-500"
                  />
                  {m().settings.preferLocalInAuto}
                </label>
              </div>

              <label class="block space-y-1">
                <span class="text-[11px] text-stone-600 dark:text-zinc-400">
                  {m().settings.endpointUrlLabel}
                </span>
                <input
                  type="text"
                  value={settings().sidecar.baseUrl}
                  onInput={(e) =>
                    void props.onPatchSettings({
                      sidecar: { ...settings().sidecar, baseUrl: e.currentTarget.value },
                    })
                  }
                  placeholder={
                    hostPlatform === 'macos'
                      ? 'http://127.0.0.1:8000/v1'
                      : 'http://127.0.0.1:8880/v1'
                  }
                  class="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-stone-900 placeholder:text-stone-400 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </label>

              <div class="grid grid-cols-2 gap-2">
                <label class="block space-y-1">
                  <span class="text-[11px] text-stone-600 dark:text-zinc-400">
                    {m().settings.modelLabel}
                  </span>
                  <input
                    type="text"
                    value={settings().sidecar.model}
                    onInput={(e) =>
                      void props.onPatchSettings({
                        sidecar: { ...settings().sidecar, model: e.currentTarget.value },
                      })
                    }
                    class="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-stone-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </label>
                <label class="block space-y-1">
                  <span class="text-[11px] text-stone-600 dark:text-zinc-400">
                    {m().settings.voiceLabel}
                  </span>
                  <input
                    type="text"
                    value={settings().sidecar.voice}
                    onInput={(e) =>
                      void props.onPatchSettings({
                        sidecar: { ...settings().sidecar, voice: e.currentTarget.value },
                      })
                    }
                    class="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-stone-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </label>
              </div>

              <label class="block space-y-1">
                <span class="text-[11px] text-stone-600 dark:text-zinc-400">
                  {m().settings.apiKeyOptionalLocalLabel}
                </span>
                <input
                  type="password"
                  value={settings().sidecar.apiKey}
                  onInput={(e) =>
                    void props.onPatchSettings({
                      sidecar: { ...settings().sidecar, apiKey: e.currentTarget.value },
                    })
                  }
                  class="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-stone-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </label>

              <div class="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={testingSidecar()}
                  onClick={() => probeSidecar()}
                  class="inline-flex items-center rounded-lg border border-stone-300 bg-stone-100 px-2.5 py-1 text-[11px] font-medium text-stone-900 hover:bg-stone-200 disabled:opacity-70 dark:border-transparent dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                >
                  <Show when={sidecarTestLoaderState()}>
                    {(st) => (
                      <AgentLoader
                        state={st()}
                        size={15}
                        surface="button"
                        theme={props.resolvedTheme}
                        alignText
                        class="mr-1.5"
                      />
                    )}
                  </Show>
                  <span class={testingSidecar() ? 'wr-status-shimmer' : ''}>
                    {testingSidecar() ? m().settings.checking : m().settings.testConnection}
                  </span>
                </button>
                <Show when={sidecarTest()}>
                  {(result) => (
                    <span
                      class={[
                        'truncate text-[11px]',
                        {
                          'text-emerald-700 dark:text-emerald-400': result().ok,
                          'text-red-600 dark:text-red-400': !result().ok,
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
  );
}

export default SettingsTab;
