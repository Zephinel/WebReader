import { createEffect, createMemo, createSignal, For, onCleanup, onSettled, Show } from 'solid-js';
import { getLlmPresetLabel, resolveLlmPreset } from '../../src/shared/catalog';
import { describeDestination, getHost, needsAgreement } from '../../src/shared/endpoint';
import { getMessages, resolveUiLocale } from '../../src/shared/i18n';
import {
  createEmptySnapshot,
  formatEngineStatusLine,
  sidePanelWindowHash,
} from '../../src/shared/state-transitions';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  mergeSettings,
  STORAGE_KEY,
} from '../../src/shared/storage';
import {
  applyDocumentTheme,
  detectSystemDark,
  getExtensionIconSrc,
  resolveTheme,
  subscribeSystemTheme,
} from '../../src/shared/theme';
import { EmptyArticle } from './EmptyArticle';
import { SendAgreement } from './SendAgreement';
import type {
  ActiveNotice,
  LocalModelStatusMap,
  PlaybackSnapshot,
  PlaybackTick,
  RuntimeMessage,
  ThemeMode,
  WebReaderSettings,
} from '../../src/shared/types';
import { AgentLoader } from '../../src/ui/AgentLoader';
import type { AgentLoaderState } from '../../src/ui/agent-loader-engine';
import { AudioWaveform } from '../../src/ui/AudioWaveform';
import { NoticeBanner } from '../../src/ui/NoticeBanner';
import type { SettingsTab as SettingsTabFn } from './SettingsTab';

const SESSION_META_KEY = 'webreader_session_meta_v2';
const SESSION_TAB_PREFIX = 'webreader_tab_';

/**
 * O(1) reactive key selector for Solid 2.0: switching `source()` notifies ONLY the
 * previous and next active key subscribers (2 DOM nodes instead of all N list items).
 */
function createKeySelector<T>(source: () => T): (key: T) => () => boolean {
  const entries = new Map<T, { get: () => boolean; set: (v: boolean) => void; refs: number }>();
  let activeKey: T = source();

  createEffect(
    () => source(),
    (nextKey) => {
      const prevKey = activeKey;
      activeKey = nextKey;
      if (prevKey !== nextKey) {
        entries.get(prevKey)?.set(false);
        entries.get(nextKey)?.set(true);
      }
    },
  );

  return (key: T) => {
    let entry = entries.get(key);
    if (!entry) {
      const [get, set] = createSignal(activeKey === key);
      entry = { get, set, refs: 0 };
      entries.set(key, entry);
    }
    entry.refs += 1;
    onCleanup(() => {
      entry!.refs -= 1;
      if (entry!.refs <= 0) entries.delete(key);
    });
    return entry.get;
  };
}

// Apply system theme immediately before Solid mounts, then refine once persisted settings load.
applyDocumentTheme(resolveTheme(DEFAULT_SETTINGS.theme, detectSystemDark()));

// Kick off lightweight initial state fetches at module load so Side Panel paints immediately.
const eagerSettingsPromise: Promise<WebReaderSettings> = loadSettings().then((s) => {
  applyDocumentTheme(resolveTheme(s.theme, detectSystemDark()));
  return s;
});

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

// Read ONLY the active tab's lightweight session entry (~1 tab, no chunks) instead of all tabs.
const eagerSessionPromise: Promise<PlaybackSnapshot | null> =
  typeof chrome !== 'undefined' && chrome.storage?.session
    ? chrome.storage.session
        .get(SESSION_META_KEY)
        .then(async (metaData) => {
          const meta = metaData[SESSION_META_KEY] as { activeTabId?: number | null } | undefined;
          if (!meta || typeof meta.activeTabId !== 'number') return null;
          const tabKey = `${SESSION_TAB_PREFIX}${meta.activeTabId}`;
          const tabData = await chrome.storage.session.get(tabKey);
          return (tabData[tabKey] as PlaybackSnapshot | undefined) ?? null;
        })
        .catch(() => null)
    : Promise.resolve(null);

const EMPTY_SNAPSHOT: PlaybackSnapshot = createEmptySnapshot(null);

const INITIAL_MODEL_STATUSES: LocalModelStatusMap = {
  'mili-tts': {
    id: 'mili-tts',
    label: 'mili-tts',
    status: 'not-downloaded',
    progress: 0,
    cachedBytes: 0,
    estimatedBytes: 7_023_776,
    backend: 'wasm-simd',
    errorMessage: null,
  },
  kokoro: {
    id: 'kokoro',
    label: 'Kokoro-82M-v1.1-zh',
    status: 'not-downloaded',
    progress: 0,
    cachedBytes: 0,
    estimatedBytes: 339_369_442,
    backend: undefined,
    errorMessage: null,
  },
};

// Render only a fast viewport-sized slice during Chrome's ~250ms Side Panel slide-open
// animation, then expand to 80 blocks once the slide-in settles for zero resize jank.
const INITIAL_FIRST_PAINT_BLOCKS = 18;
const INITIAL_VISIBLE_BLOCKS = 80;
const VISIBLE_BLOCKS_STEP = 120;

let settingsTabLoaderPromise: Promise<typeof SettingsTabFn> | null = null;
function loadSettingsTabComponent(): Promise<typeof SettingsTabFn> {
  if (!settingsTabLoaderPromise) {
    settingsTabLoaderPromise = import('./SettingsTab').then((mod) => mod.SettingsTab);
  }
  return settingsTabLoaderPromise;
}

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

function applyTickToSnapshot(prev: PlaybackSnapshot, tick: PlaybackTick): PlaybackSnapshot {
  return {
    ...prev,
    tabId: tick.tabId,
    docVersion: tick.docVersion,
    status: tick.status,
    routingMode: tick.routingMode,
    totalChunks: tick.totalChunks,
    currentChunkIndex: tick.currentChunkIndex,
    currentBlockId: tick.currentBlockId,
    activeEngine: tick.activeEngine,
    activeBackend: tick.activeBackend,
    refinementStatus: tick.refinementStatus,
    errorMessage: tick.errorMessage,
    notice: tick.notice,
    noticeMessage: tick.noticeMessage,
  };
}

async function ensureRemoteOriginPermission(baseUrl: string): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.permissions?.request) return true;
  try {
    const parsed = new URL(baseUrl.trim());
    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1'
    ) {
      return true;
    }
    const origins = [`${parsed.origin}/*`];
    const already = await chrome.permissions.contains({ origins });
    if (already) return true;
    return await chrome.permissions.request({ origins });
  } catch {
    return true;
  }
}

export function App() {
  const [tab, setTab] = createSignal<'reader' | 'settings'>('reader');
  const [SettingsTabComp, setSettingsTabComp] = createSignal<typeof SettingsTabFn | null>(null);
  const [stepElapsedSec, setStepElapsedSec] = createSignal(0);
  const [visibleBlockLimit, setVisibleBlockLimit] = createSignal(INITIAL_FIRST_PAINT_BLOCKS);
  const [hideSkipped, setHideSkipped] = createSignal(false);
  const [snapshot, setSnapshot] = createSignal<PlaybackSnapshot>(EMPTY_SNAPSHOT);
  const [settings, setSettings] = createSignal<WebReaderSettings>(DEFAULT_SETTINGS);
  const [systemDark, setSystemDark] = createSignal<boolean>(detectSystemDark());
  const [modelStatuses, setModelStatuses] = createSignal<LocalModelStatusMap>(INITIAL_MODEL_STATUSES);
  const [localRefining, setLocalRefining] = createSignal(false);

  const locale = createMemo(() => resolveUiLocale(settings().language));
  const m = createMemo(() => getMessages(locale()));
  const resolvedTheme = createMemo(() => resolveTheme(settings().theme, systemDark()));

  createEffect(
    () => resolvedTheme(),
    (theme) => {
      applyDocumentTheme(theme);
    },
  );

  createEffect(
    () => locale(),
    (loc) => {
      if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.lang = loc === 'en' ? 'en' : 'zh-CN';
      }
    },
  );

  const openSettingsTab = () => {
    setTab('settings');
    if (!SettingsTabComp()) {
      void loadSettingsTabComponent().then((Comp) => setSettingsTabComp(() => Comp));
    }
  };

  const [askAiAgreement, setAskAiAgreement] = createSignal(false);

  const agreeToAiFilter = async () => {
    const cfg = settings().llm;
    setAskAiAgreement(false);
    const granted = await ensureRemoteOriginPermission(cfg.baseUrl);
    await patchSettings({ llm: { ...cfg, agreedHost: getHost(cfg.baseUrl) } });
    if (granted) await triggerAiRefine();
  };

  const triggerAiRefine = async () => {
    const cfg = settings().llm;
    const doc = snapshot().document;
    const loc = locale();
    const msg = getMessages(loc);
    if (!doc) return;

    // Run Chrome Built-in AI directly in the Side Panel window so Chrome's user-activation
    // gesture is preserved when `LanguageModel` is `downloadable` or prompts interactively.
    if (cfg.provider === 'chrome-ai') {
      setLocalRefining(true);
      setSnapshot((prev) => ({
        ...prev,
        refinementStatus: 'refining',
        notice: null,
        noticeMessage: null,
      }));
      try {
        const { refineDocumentBlocks } = await import('../../src/extractor/llm-refiner');
        const result = await refineDocumentBlocks(doc, cfg, { locale: loc });
        await chrome.runtime.sendMessage({
          type: 'APPLY_REFINEMENT',
          refinements: result.refinements,
          skippedCount: result.skippedCount,
          rewrittenCount: result.rewrittenCount,
        } satisfies RuntimeMessage);
      } catch (err) {
        const errText = err instanceof Error ? err.message : String(err);
        const failText = msg.runtime.aiRefineFailed(errText);
        setSnapshot((prev) => ({
          ...prev,
          refinementStatus: 'error',
          notice: { kind: 'warning', text: failText },
          noticeMessage: failText,
        }));
      } finally {
        setLocalRefining(false);
      }
      return;
    }

    if (needsAgreement(cfg)) {
      setAskAiAgreement(true);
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
    let resolvedSettings = false;
    let resyncInFlight = false;

    const unsubscribeTheme = subscribeSystemTheme((isDark) => setSystemDark(isDark));

    // Tell the background which window this panel is in, so the page's player stops repeating notices.
    void chrome.windows
      ?.getCurrent()
      .then((win) => {
        if (typeof win.id !== 'number') return;
        history.replaceState(null, '', sidePanelWindowHash(win.id));
        return chrome.runtime.sendMessage({ type: 'SIDE_PANEL_OPENED' } satisfies RuntimeMessage);
      })
      .catch(() => {});

    // Expand initial block window from 18 -> 80 right after Side Panel finishes sliding open.
    const expandTimer = setTimeout(() => {
      setVisibleBlockLimit((n) => Math.max(n, INITIAL_VISIBLE_BLOCKS));
    }, 240);

    void eagerSettingsPromise.then((loaded) => {
      if (!resolvedSettings) {
        setSettings(mergeSettings(DEFAULT_SETTINGS, loaded));
      }
    });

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
      if (res?.settings) {
        resolvedSettings = true;
        setSettings(mergeSettings(DEFAULT_SETTINGS, res.settings));
      }
    });

    const requestFullResync = () => {
      if (resyncInFlight) return;
      resyncInFlight = true;
      void chrome.runtime
        .sendMessage({ type: 'GET_STATE' } satisfies RuntimeMessage)
        .then((res: { snapshot?: PlaybackSnapshot } | undefined) => {
          if (res?.snapshot) {
            setSnapshot((prev) => mergeSnapshotPreservingDoc(prev, res.snapshot!));
          }
        })
        .catch(() => {})
        .finally(() => {
          resyncInFlight = false;
        });
    };

    const onMessage = (message: RuntimeMessage) => {
      if (message.type === 'STATE_TICK') {
        resolvedFromBackground = true;
        let needsFullSync = false;
        setSnapshot((prev) => {
          if (
            prev.tabId !== null &&
            message.tick.tabId !== null &&
            prev.tabId !== message.tick.tabId
          ) {
            needsFullSync = true;
          } else if (
            typeof prev.docVersion === 'number' &&
            prev.docVersion !== message.tick.docVersion
          ) {
            needsFullSync = true;
          }
          return applyTickToSnapshot(prev, message.tick);
        });
        if (needsFullSync) {
          requestFullResync();
        }
      } else if (message.type === 'STATE_UPDATED') {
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

    const onStorageChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'local' || !changes[STORAGE_KEY]?.newValue) return;
      resolvedSettings = true;
      setSettings(
        mergeSettings(DEFAULT_SETTINGS, changes[STORAGE_KEY].newValue as Partial<WebReaderSettings>),
      );
    };

    chrome.runtime?.onMessage?.addListener(onMessage);
    chrome.storage?.onChanged?.addListener(onStorageChanged);
    return () => {
      clearTimeout(expandTimer);
      unsubscribeTheme();
      chrome.runtime?.onMessage?.removeListener(onMessage);
      chrome.storage?.onChanged?.removeListener(onStorageChanged);
    };
  });

  // Fine-grained memos decouple high-frequency playback ticks from the article block list.
  const currentDoc = createMemo(() => snapshot().document);
  const currentBlockId = createMemo(() => snapshot().currentBlockId);
  const currentRefinements = createMemo(() => snapshot().refinements);
  const currentSkippedIds = createMemo(() => snapshot().skippedBlockIds);
  const isBlockActive = createKeySelector(currentBlockId);

  const isPlaying = createMemo(
    () => snapshot().status === 'playing' || snapshot().status === 'loading',
  );
  const isActivelySpeaking = createMemo(() => snapshot().status === 'playing');
  const isBusy = createMemo(
    () => snapshot().status === 'extracting' || snapshot().status === 'loading',
  );
  const isRefining = createMemo(
    () => localRefining() || snapshot().refinementStatus === 'refining',
  );

  const activeStepKey = createMemo(() => {
    if (isRefining()) return 'refining';
    if (snapshot().status === 'extracting') return 'extracting';
    if (snapshot().status === 'loading') return `loading:${snapshot().currentChunkIndex}`;
    return null;
  });

  createEffect(
    () => activeStepKey(),
    (key) => {
      setStepElapsedSec(0);
      if (!key) return;
      const started = Date.now();
      const timer = setInterval(() => {
        setStepElapsedSec((Date.now() - started) / 1000);
      }, 100);
      return () => clearInterval(timer);
    },
  );

  const playButtonLoaderState = createMemo<AgentLoaderState | null>(() => {
    if (isRefining()) return 'thinking';
    if (isBusy()) return 'working';
    if (snapshot().status === 'error') return 'error';
    return null;
  });

  const aiButtonLoaderState = createMemo<AgentLoaderState | null>(() => {
    if (isRefining()) return 'thinking';
    if (snapshot().refinementStatus === 'done') return 'done';
    if (snapshot().refinementStatus === 'error') return 'error';
    return null;
  });

  const skippedSet = createMemo(() => new Set(currentSkippedIds()));
  const filteredBlocks = createMemo(() => {
    const blocks = currentDoc()?.blocks ?? [];
    if (!hideSkipped()) return blocks;
    const skipped = skippedSet();
    return blocks.filter((b) => !skipped.has(b.id));
  });
  const effectiveVisibleLimit = createMemo(() => {
    const list = filteredBlocks();
    const limit = visibleBlockLimit();
    const activeId = currentBlockId();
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

  const patchSettings = async (patch: Partial<WebReaderSettings>) => {
    // Apply optimistically so controls update in-place with zero async flicker.
    setSettings((prev) => mergeSettings(prev, patch));
    const res = (await chrome.runtime.sendMessage({
      type: 'UPDATE_SETTINGS',
      patch,
    } satisfies RuntimeMessage)) as { ok: boolean; settings?: WebReaderSettings } | undefined;
    if (res?.settings) setSettings(mergeSettings(DEFAULT_SETTINGS, res.settings));
  };

  const toggleQuickTheme = () => {
    const next: ThemeMode = resolvedTheme() === 'dark' ? 'light' : 'dark';
    void patchSettings({ theme: next });
  };

  const handleLocalNotice = (notice: ActiveNotice) => {
    setSnapshot((prev) => ({
      ...prev,
      notice,
      noticeMessage: notice.text,
    }));
  };

  const activeEngineLabel = () => formatEngineStatusLine(snapshot(), locale());

  return (
    <div class="relative flex h-screen flex-col bg-stone-50 text-stone-900 dark:bg-zinc-950 dark:text-zinc-100">
      <header class="flex items-center justify-between border-b border-stone-200 bg-stone-50/95 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950">
        <div class="flex min-w-0 flex-1 items-center gap-3 pr-2">
          <img
            src={getExtensionIconSrc(resolvedTheme(), 128)}
            alt=""
            width="36"
            height="36"
            decoding="async"
            draggable={false}
            class="h-9 w-9 shrink-0 select-none"
          />
          <div class="min-w-0 flex-1">
            <h1 class="text-sm font-semibold leading-tight text-stone-950 dark:text-white">
              WebReader
            </h1>
            <div
              role="status"
              aria-live="polite"
              class="mt-0.5 flex items-center gap-1.5 text-xs text-stone-500 dark:text-zinc-400"
            >
              <span
                class={[
                  'h-1.5 w-1.5 shrink-0 rounded-full',
                  {
                    'bg-emerald-500 dark:bg-emerald-400': snapshot().status === 'playing' && !isRefining(),
                    'animate-pulse bg-amber-500 dark:bg-amber-400': isBusy() || isRefining(),
                    'bg-red-500 dark:bg-red-400': snapshot().status === 'error',
                    'bg-stone-400 dark:bg-zinc-600':
                      (snapshot().status === 'idle' || snapshot().status === 'paused') && !isRefining(),
                  },
                ]}
              />
              <span
                title={activeEngineLabel()}
                class={[
                  'truncate',
                  snapshot().status === 'error' ? 'text-red-600 dark:text-red-400' : '',
                  isBusy() || isRefining() ? 'wr-status-shimmer' : '',
                ]}
              >
                {activeEngineLabel()}
              </span>
              <Show when={(isBusy() || isRefining()) && stepElapsedSec() >= 0.5}>
                <span class="shrink-0 tabular-nums text-stone-500 dark:text-zinc-400">
                  {stepElapsedSec().toFixed(1)}s
                </span>
              </Show>
            </div>
          </div>
        </div>

        <div class="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            title={
              resolvedTheme() === 'dark' ? m().header.switchToLight : m().header.switchToDark
            }
            aria-label={
              resolvedTheme() === 'dark' ? m().header.switchToLight : m().header.switchToDark
            }
            onClick={() => toggleQuickTheme()}
            class="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 transition hover:border-stone-300 hover:text-stone-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:text-zinc-100"
          >
            <Show when={resolvedTheme() === 'dark'} fallback={
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="h-4 w-4" aria-hidden="true">
                <path d="M10 7C10 10.866 13.134 14 17 14C18.9584 14 20.729 13.1957 21.9995 11.8995C22 11.933 22 11.9665 22 12C22 17.5228 17.5228 22 12 22C6.47715 22 2 17.5228 2 12C2 6.47715 6.47715 2 12 2C12.0335 2 12.067 2 12.1005 2.00049C10.8043 3.27098 10 5.04157 10 7ZM4 12C4 16.4183 7.58172 20 12 20C15.0583 20 17.7158 18.2839 19.062 15.7621C18.3945 15.9187 17.7035 16 17 16C12.0294 16 8 11.9706 8 7C8 6.29648 8.08133 5.60547 8.2379 4.938C5.71611 6.28423 4 8.9417 4 12Z" />
              </svg>
            }>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="h-4 w-4" aria-hidden="true">
                <path d="M12 18C8.68629 18 6 15.3137 6 12C6 8.68629 8.68629 6 12 6C15.3137 6 18 8.68629 18 12C18 15.3137 15.3137 18 12 18ZM12 16C14.2091 16 16 14.2091 16 12C16 9.79086 14.2091 8 12 8C9.79086 8 8 9.79086 8 12C8 14.2091 9.79086 16 12 16ZM11 1H13V4H11V1ZM11 20H13V23H11V20ZM3.51472 4.92893L4.92893 3.51472L7.05025 5.63604L5.63604 7.05025L3.51472 4.92893ZM16.9497 18.364L18.364 16.9497L20.4853 19.0711L19.0711 20.4853L16.9497 18.364ZM19.0711 3.51472L20.4853 4.92893L18.364 7.05025L16.9497 5.63604L19.0711 3.51472ZM5.63604 16.9497L7.05025 18.364L4.92893 20.4853L3.51472 19.0711L5.63604 16.9497ZM23 11V13H20V11H23ZM4 11V13H1V11H4Z" />
              </svg>
            </Show>
          </button>

          <div class="flex rounded-lg bg-stone-200/75 p-0.5 text-[13px] dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => setTab('reader')}
              class={[
                'h-7 rounded-md px-3 transition',
                {
                  'bg-white font-medium text-stone-950 shadow-2xs dark:bg-zinc-800 dark:text-white dark:shadow-none':
                    tab() === 'reader',
                  'text-stone-600 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-200':
                    tab() !== 'reader',
                },
              ]}
            >
              {m().header.tabReader}
            </button>
            <button
              type="button"
              onMouseEnter={() => void loadSettingsTabComponent()}
              onFocus={() => void loadSettingsTabComponent()}
              onClick={() => openSettingsTab()}
              class={[
                'h-7 rounded-md px-3 transition',
                {
                  'bg-white font-medium text-stone-950 shadow-2xs dark:bg-zinc-800 dark:text-white dark:shadow-none':
                    tab() === 'settings',
                  'text-stone-600 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-200':
                    tab() !== 'settings',
                },
              ]}
            >
              {m().header.tabSettings}
            </button>
          </div>
        </div>
      </header>

      {/* Overlay toast so notices never shift Side Panel content up/down */}
      <div class="pointer-events-none fixed inset-x-3 bottom-3 z-50">
        <div class="pointer-events-auto">
          <NoticeBanner
            notice={snapshot().notice}
            errorMessage={snapshot().errorMessage}
            variant="pill"
            locale={locale()}
          />
        </div>
      </div>

      <Show when={tab() === 'reader'}>
        <div class="flex flex-wrap items-center gap-1.5 border-b border-stone-200/90 bg-stone-50 px-4 py-2 dark:border-zinc-800/80 dark:bg-zinc-950">
          <div class="inline-flex items-center gap-1.5">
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
              class="inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-500 px-3 text-[13px] font-medium text-zinc-950 transition hover:bg-amber-400"
            >
              <span aria-hidden="true" class="relative inline-flex h-4 w-4 shrink-0 items-center justify-center">
                <Show
                  when={playButtonLoaderState()}
                  fallback={
                    <Show
                      when={isActivelySpeaking()}
                      fallback={
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="h-3.5 w-3.5">
                          <path d="M19.376 12.4161L8.77735 19.4818C8.54759 19.635 8.23715 19.5729 8.08397 19.3432C8.02922 19.261 8 19.1645 8 19.0658V4.93433C8 4.65818 8.22386 4.43433 8.5 4.43433C8.59871 4.43433 8.69522 4.46355 8.77735 4.5183L19.376 11.584C19.6057 11.7372 19.6678 12.0477 19.5146 12.2774C19.478 12.3323 19.4309 12.3795 19.376 12.4161Z" />
                        </svg>
                      }
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="h-3.5 w-3.5">
                        <path d="M6 5H8V19H6V5ZM16 5H18V19H16V5Z" />
                      </svg>
                    </Show>
                  }
                >
                  {(st) => (
                    <AgentLoader
                      state={st()}
                      size={17}
                      surface="amber"
                      theme={resolvedTheme()}
                    />
                  )}
                </Show>
              </span>
              <span>
                {isPlaying()
                  ? m().reader.pause
                  : snapshot().status === 'paused'
                    ? m().reader.resume
                    : m().reader.startReading}
              </span>
            </button>

            <Show when={isActivelySpeaking() || snapshot().status === 'paused' || isBusy() || isRefining()}>
              <button
                type="button"
                title={m().floating.stopReading}
                aria-label={m().floating.stopReading}
                onClick={() =>
                  chrome.runtime.sendMessage({ type: 'STOP_READING' } satisfies RuntimeMessage).catch(() => {})
                }
                class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 transition hover:bg-stone-100 hover:text-stone-950 dark:border-zinc-800 dark:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="h-3.5 w-3.5" aria-hidden="true">
                  <path d="M6 5H18C18.5523 5 19 5.44772 19 6V18C19 18.5523 18.5523 19 18 19H6C5.44772 19 5 18.5523 5 18V6C5 5.44772 5.44772 5 6 5Z" />
                </svg>
              </button>
            </Show>
          </div>

          <Show when={currentDoc()}>
            <button
              type="button"
              title={m().floating.prevParagraph}
              aria-label={m().floating.prevParagraph}
              onClick={() => chrome.runtime.sendMessage({ type: 'STEP_PARAGRAPH', delta: -1 } satisfies RuntimeMessage).catch(() => {})}
              class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 transition hover:bg-stone-100 hover:text-stone-950 dark:border-zinc-800 dark:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="h-4 w-4" aria-hidden="true">
                <path d="M10.8284 12.0007L15.7782 16.9504L14.364 18.3646L8 12.0007L14.364 5.63672L15.7782 7.05093L10.8284 12.0007Z" />
              </svg>
            </button>

            <button
              type="button"
              title={m().floating.nextParagraph}
              aria-label={m().floating.nextParagraph}
              onClick={() => chrome.runtime.sendMessage({ type: 'STEP_PARAGRAPH', delta: 1 } satisfies RuntimeMessage).catch(() => {})}
              class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 transition hover:bg-stone-100 hover:text-stone-950 dark:border-zinc-800 dark:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="h-4 w-4" aria-hidden="true">
                <path d="M13.1717 12.0007L8.22192 7.05093L9.63614 5.63672L16.0001 12.0007L9.63614 18.3646L8.22192 16.9504L13.1717 12.0007Z" />
              </svg>
            </button>
          </Show>

          <div class="ml-auto flex items-center gap-1.5">
            <Show when={currentDoc()}>
              <button
                type="button"
                disabled={isRefining()}
                onClick={() => void triggerAiRefine()}
                title={m().reader.aiFilterTitle}
                class={[
                  'inline-flex h-8 items-center rounded-lg border px-3 text-[13px] transition-colors duration-150 disabled:cursor-wait',
                  !isRefining() && snapshot().refinementStatus === 'error'
                    ? 'border-red-500/45 bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300'
                    : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100 hover:text-stone-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100',
                ]}
              >
                <span
                  aria-hidden="true"
                  class={[
                    'inline-flex items-center overflow-hidden transition-[max-width,margin,opacity] duration-250',
                    aiButtonLoaderState() ? 'mr-1.5 max-w-5 opacity-100' : 'mr-0 max-w-0 opacity-0',
                  ]}
                >
                  <Show when={aiButtonLoaderState()}>
                    {(st) => (
                      <AgentLoader
                        state={st()}
                        size={16}
                        surface="card"
                        theme={resolvedTheme()}
                        alignText
                      />
                    )}
                  </Show>
                </span>
                <span class={isRefining() ? 'wr-status-shimmer' : ''}>
                  {isRefining() ? m().reader.aiFiltering : m().reader.aiFilter}
                </span>
              </button>
              <Show when={snapshot().refinementStatus === 'done'}>
                <button
                  type="button"
                  title={m().reader.restoreTitle}
                  aria-label={m().reader.restoreTitle}
                  onClick={() =>
                    chrome.runtime
                      .sendMessage({ type: 'CLEAR_REFINEMENT' } satisfies RuntimeMessage)
                      .catch(() => {})
                  }
                  class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 transition hover:bg-stone-100 hover:text-stone-950 dark:border-zinc-800 dark:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="h-4 w-4" aria-hidden="true">
                    <path d="M5.82843 6.99955L8.36396 9.53509L6.94975 10.9493L2 5.99955L6.94975 1.0498L8.36396 2.46402L5.82843 4.99955H13C17.4183 4.99955 21 8.58127 21 12.9996C21 17.4178 17.4183 20.9996 13 20.9996H4V18.9996H13C16.3137 18.9996 19 16.3133 19 12.9996C19 9.68584 16.3137 6.99955 13 6.99955H5.82843Z" />
                  </svg>
                </button>
              </Show>
              <button
                type="button"
                title={m().reader.reExtract}
                aria-label={m().reader.reExtract}
                onClick={() => chrome.runtime.sendMessage({ type: 'START_READING' } satisfies RuntimeMessage).catch(() => {})}
                class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 transition hover:bg-stone-100 hover:text-stone-950 dark:border-zinc-800 dark:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="h-4 w-4" aria-hidden="true">
                  <path d="M5.46257 4.43262C7.21556 2.91688 9.5007 2 12 2C17.5228 2 22 6.47715 22 12C22 14.1361 21.3302 16.1158 20.1892 17.7406L17 12H20C20 7.58172 16.4183 4 12 4C9.84982 4 7.89777 4.84827 6.46023 6.22842L5.46257 4.43262ZM18.5374 19.5674C16.7844 21.0831 14.4993 22 12 22C6.47715 22 2 17.5228 2 12C2 9.86386 2.66979 7.88416 3.8108 6.25944L7 12H4C4 16.4183 7.58172 20 12 20C14.1502 20 16.1022 19.1517 17.5398 17.7716L18.5374 19.5674Z" />
                </svg>
              </button>
            </Show>
          </div>
        </div>

        <Show when={askAiAgreement() && currentDoc() && needsAgreement(settings().llm)}>
          <div class="border-b border-stone-200 px-4 py-3 dark:border-zinc-800">
            <SendAgreement
              text={m().settings.aiFilterAgreement(
                describeDestination(
                  resolveLlmPreset(settings().llm).id === 'custom'
                    ? null
                    : getLlmPresetLabel(resolveLlmPreset(settings().llm), locale()),
                  settings().llm.baseUrl,
                ),
              )}
              action={m().settings.agree}
              onAgree={() => void agreeToAiFilter()}
            />
          </div>
        </Show>

        <main class="flex-1 space-y-1 overflow-y-auto px-4 py-4">
          <Show
            when={currentDoc()}
            fallback={
              <EmptyArticle text={m().reader.emptyPrompt} />
            }
          >
            {(doc) => (
              <>
                <div class="flex items-start justify-between gap-2 px-3 pb-3">
                  <div class="min-w-0">
                    <h2 class="text-sm font-semibold text-stone-950 dark:text-white">
                      {doc().title}
                    </h2>
                    <Show when={doc().byline}>
                      <p class="mt-0.5 text-xs text-stone-500 dark:text-zinc-400">
                        {doc().byline}
                      </p>
                    </Show>
                  </div>
                  <Show when={skippedSet().size > 0}>
                    <button
                      type="button"
                      onClick={() => setHideSkipped((v) => !v)}
                      class={[
                        'h-6 shrink-0 rounded-md border px-2 text-xs transition',
                        {
                          'border-stone-300 bg-stone-200/75 text-stone-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100':
                            hideSkipped(),
                          'border-stone-200 bg-white text-stone-600 hover:text-stone-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200':
                            !hideSkipped(),
                        },
                      ]}
                    >
                      {hideSkipped()
                        ? m().reader.hiddenFiltered(skippedSet().size)
                        : m().reader.hideFiltered(skippedSet().size)}
                    </button>
                  </Show>
                </div>

                <For each={visibleBlocks()}>
                  {(block) => {
                    const refinement = () => currentRefinements()?.[block.id];
                    const isActive = isBlockActive(block.id);
                    const isSkipped = () => skippedSet().has(block.id);
                    const displayText =
                      block.isTable && block.text.length > 260
                        ? `${block.text.slice(0, 260)}…`
                        : block.text;
                    return (
                      <div
                        style={{
                          'content-visibility': 'auto',
                          'contain-intrinsic-size': 'auto 68px',
                          contain: 'layout style',
                        }}
                        class={[
                          'flex items-start gap-2 rounded-lg px-3 py-2 text-[13px] leading-relaxed',
                          isActive()
                            ? 'bg-amber-500/20 text-stone-950 dark:text-white'
                            : 'text-stone-700 hover:bg-stone-200/50 dark:text-zinc-300 dark:hover:bg-zinc-900',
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
                            <span class="mr-1.5 inline-block rounded bg-stone-200/75 px-1.5 text-xs text-stone-700 dark:bg-zinc-800 dark:text-zinc-300">
                              {m().reader.badgeCode}
                            </span>
                          </Show>
                          <Show when={block.isTable}>
                            <span class="mr-1.5 inline-block rounded bg-stone-200/75 px-1.5 text-xs text-stone-700 dark:bg-zinc-800 dark:text-zinc-300">
                              {m().reader.badgeTable}
                            </span>
                          </Show>
                          <Show when={refinement()?.action === 'skip'}>
                            <span class="mr-1.5 inline-block rounded bg-stone-200/75 px-1.5 text-xs text-stone-700 dark:bg-zinc-800 dark:text-zinc-300">
                              {m().reader.badgeAiSkipped(refinement()?.reason)}
                            </span>
                          </Show>
                          <Show when={refinement()?.action === 'rewrite'}>
                            <span class="mr-1.5 inline-block rounded bg-stone-200/75 px-1.5 text-xs text-stone-700 dark:bg-zinc-800 dark:text-zinc-300">
                              {m().reader.badgeAiSummary}
                            </span>
                          </Show>
                          <span class={isSkipped() ? 'text-stone-500 line-through dark:text-zinc-400' : ''}>
                            {displayText}
                          </span>
                          <Show when={refinement()?.action === 'rewrite' && refinement()?.spokenText}>
                            <p class="mt-1 text-xs text-stone-600 dark:text-zinc-400">
                              {m().reader.spokenPrefix(refinement()?.spokenText ?? '')}
                            </p>
                          </Show>
                        </button>

                        <div class="flex shrink-0 flex-col items-end gap-1">
                          <Show when={isActive() && isActivelySpeaking()}>
                            <AudioWaveform
                              active={true}
                              rate={settings().playbackRate}
                              size="sm"
                            />
                          </Show>
                          <button
                            type="button"
                            title={
                              isSkipped()
                                ? m().reader.restoreBlockTitle
                                : m().reader.skipBlockTitle
                            }
                            onClick={() =>
                              chrome.runtime
                                .sendMessage({ type: 'TOGGLE_SKIP_BLOCK', blockId: block.id } satisfies RuntimeMessage)
                                .catch(() => {})
                            }
                            class="-mr-1.5 h-5 shrink-0 rounded px-1.5 text-xs text-stone-600 hover:bg-stone-200/75 hover:text-stone-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                          >
                            {isSkipped()
                              ? m().reader.restoreBlock
                              : m().reader.skipBlock}
                          </button>
                        </div>
                      </div>
                    );
                  }}
                </For>

                <Show when={remainingBlockCount() > 0}>
                  <div class="flex items-center justify-center gap-2 pt-2 pb-12">
                    <button
                      type="button"
                      onClick={() => setVisibleBlockLimit((n) => n + VISIBLE_BLOCKS_STEP)}
                      class="h-8 rounded-lg border border-stone-200 bg-white px-3 text-xs text-stone-700 hover:border-stone-300 hover:text-stone-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:text-white"
                    >
                      {m().reader.loadMore(remainingBlockCount())}
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisibleBlockLimit(filteredBlocks().length)}
                      class="h-8 rounded-lg border border-stone-200/80 bg-white/70 px-3 text-xs text-stone-600 hover:text-stone-900 dark:border-zinc-800/70 dark:bg-transparent dark:text-zinc-400 dark:hover:text-zinc-200"
                    >
                      {m().reader.expandAll}
                    </button>
                  </div>
                </Show>
              </>
            )}
          </Show>
        </main>
      </Show>

      <Show when={tab() === 'settings'}>
        <Show when={SettingsTabComp()}>
          {(Comp) => {
            const SettingsComponent = Comp();
            return (
              <SettingsComponent
                settings={settings()}
                locale={locale()}
                resolvedTheme={resolvedTheme()}
                modelStatuses={modelStatuses()}
                onModelStatusesChange={setModelStatuses}
                onPatchSettings={patchSettings}
                onLocalNotice={handleLocalNotice}
              />
            );
          }}
        </Show>
      </Show>
    </div>
  );
}
