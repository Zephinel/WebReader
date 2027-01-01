import { createEffect, createMemo, createSignal, For, onCleanup, onSettled, Show } from 'solid-js';
import { getMessages, resolveUiLocale } from '../../src/shared/i18n';
import {
  createEmptySnapshot,
  formatEngineStatusLine,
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
  syncToolbarTheme,
} from '../../src/shared/theme';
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
      // Defer toolbar icon IPC until after Chrome's Side Panel slide-open animation completes
      // so browser toolbar icon decoding never drops open-animation frames.
      const timer = setTimeout(() => syncToolbarTheme(theme), 320);
      return () => clearTimeout(timer);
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
        <div class="flex min-w-0 flex-1 items-center gap-2.5 pr-2">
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
            <h1 class="text-sm font-semibold leading-tight tracking-tight text-stone-950 dark:text-white">
              WebReader
            </h1>
            <div
              role="status"
              aria-live="polite"
              class="mt-0.5 flex items-center gap-1.5 text-[11px] text-stone-500 dark:text-zinc-400"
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
                class={[
                  'truncate',
                  snapshot().status === 'error' ? 'text-red-600 dark:text-red-400' : '',
                  isBusy() || isRefining() ? 'wr-status-shimmer' : '',
                ]}
              >
                {activeEngineLabel()}
              </span>
              <Show when={(isBusy() || isRefining()) && stepElapsedSec() >= 0.5}>
                <span class="shrink-0 tabular-nums text-stone-400 dark:text-zinc-500">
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
            class="flex h-7 w-7 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 shadow-2xs transition hover:border-stone-300 hover:text-stone-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:shadow-none dark:hover:border-zinc-700 dark:hover:text-zinc-100"
          >
            <Show
              when={resolvedTheme() === 'dark'}
              fallback={
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  class="h-3.5 w-3.5"
                >
                  <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                </svg>
              }
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                class="h-3.5 w-3.5"
              >
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2" />
                <path d="M12 20v2" />
                <path d="m4.93 4.93 1.41 1.41" />
                <path d="m17.66 17.66 1.41 1.41" />
                <path d="M2 12h2" />
                <path d="M20 12h2" />
                <path d="m6.34 17.66-1.41 1.41" />
                <path d="m19.07 4.93-1.41 1.41" />
              </svg>
            </Show>
          </button>

          <div class="flex rounded-lg bg-stone-200/75 p-0.5 text-xs dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => setTab('reader')}
              class={[
                'rounded-md px-2.5 py-1 transition',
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
                'rounded-md px-2.5 py-1 transition',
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
        <div class="flex flex-wrap items-center gap-1.5 border-b border-stone-200/90 bg-stone-50 px-4 py-2.5 dark:border-zinc-800/80 dark:bg-zinc-950">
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
              class="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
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
              <span>{isPlaying() ? m().reader.pause : m().reader.startReading}</span>
            </button>

            <Show when={isActivelySpeaking() || snapshot().status === 'paused' || isBusy() || isRefining()}>
              <button
                type="button"
                title={m().floating.stopReading}
                aria-label={m().floating.stopReading}
                onClick={() =>
                  chrome.runtime.sendMessage({ type: 'STOP_READING' } satisfies RuntimeMessage).catch(() => {})
                }
                class="flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 transition hover:bg-stone-100 hover:text-stone-950 dark:border-zinc-800 dark:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="h-3.5 w-3.5" aria-hidden="true">
                  <path d="M6 5H18C18.5523 5 19 5.44772 19 6V18C19 18.5523 18.5523 19 18 19H6C5.44772 19 5 18.5523 5 18V6C5 5.44772 5.44772 5 6 5Z" />
                </svg>
              </button>
            </Show>

            <Show when={isActivelySpeaking()}>
              <AudioWaveform
                active={true}
                rate={settings().playbackRate}
                size="sm"
              />
            </Show>
          </div>

          <button
            type="button"
            onClick={() => chrome.runtime.sendMessage({ type: 'STEP_PARAGRAPH', delta: -1 } satisfies RuntimeMessage).catch(() => {})}
            class="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-700 hover:bg-stone-100 dark:border-zinc-800 dark:bg-transparent dark:text-zinc-300 dark:hover:bg-zinc-900"
          >
            {m().reader.prevParagraph}
          </button>

          <button
            type="button"
            onClick={() => chrome.runtime.sendMessage({ type: 'STEP_PARAGRAPH', delta: 1 } satisfies RuntimeMessage).catch(() => {})}
            class="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-700 hover:bg-stone-100 dark:border-zinc-800 dark:bg-transparent dark:text-zinc-300 dark:hover:bg-zinc-900"
          >
            {m().reader.nextParagraph}
          </button>

          <div class="ml-auto flex items-center gap-1.5">
            <Show when={currentDoc()}>
              <button
                type="button"
                disabled={isRefining()}
                onClick={() => void triggerAiRefine()}
                title={m().reader.aiFilterTitle}
                class={[
                  'inline-flex items-center rounded-lg border px-2 py-1.5 text-xs font-medium transition-[background-color,border-color,color] duration-300 disabled:cursor-wait',
                  {
                    'border-amber-500/60 bg-amber-50 text-amber-900 dark:border-amber-500/45 dark:bg-zinc-900 dark:text-amber-200':
                      isRefining(),
                    'border-emerald-500/50 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-500/12 dark:text-emerald-200 dark:hover:bg-emerald-500/20':
                      !isRefining() && snapshot().refinementStatus === 'done',
                    'border-red-500/45 bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300':
                      !isRefining() && snapshot().refinementStatus === 'error',
                    'border-amber-500/45 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200 dark:hover:bg-amber-500/20':
                      !isRefining() &&
                      snapshot().refinementStatus !== 'done' &&
                      snapshot().refinementStatus !== 'error',
                  },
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
                        surface="ai-button"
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
                  onClick={() =>
                    chrome.runtime
                      .sendMessage({ type: 'CLEAR_REFINEMENT' } satisfies RuntimeMessage)
                      .catch(() => {})
                  }
                  class="rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs text-stone-600 hover:bg-stone-100 hover:text-stone-900 dark:border-zinc-800 dark:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
                >
                  {m().reader.restore}
                </button>
              </Show>
            </Show>

            <button
              type="button"
              onClick={() => chrome.runtime.sendMessage({ type: 'START_READING' } satisfies RuntimeMessage).catch(() => {})}
              class="rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs text-stone-600 hover:bg-stone-100 hover:text-stone-900 dark:border-zinc-800 dark:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
            >
              {m().reader.reExtract}
            </button>
          </div>
        </div>

        <main class="flex-1 space-y-2 overflow-y-auto px-4 py-3">
          <Show
            when={currentDoc()}
            fallback={
              <div class="rounded-xl border border-dashed border-stone-300 bg-white/70 p-6 text-center text-xs text-stone-500 dark:border-zinc-800 dark:bg-transparent dark:text-zinc-400">
                <p class="mb-3">{m().reader.emptyPrompt}</p>
                <button
                  type="button"
                  onClick={() => chrome.runtime.sendMessage({ type: 'START_READING' } satisfies RuntimeMessage).catch(() => {})}
                  class="rounded-lg bg-amber-500 px-3 py-1.5 font-medium text-zinc-950 hover:bg-amber-400"
                >
                  {m().reader.extractAndRead}
                </button>
              </div>
            }
          >
            {(doc) => (
              <>
                <div class="flex items-start justify-between gap-2 pb-1">
                  <div class="min-w-0">
                    <h2 class="text-sm font-semibold text-stone-950 dark:text-white">
                      {doc().title}
                    </h2>
                    <Show when={doc().byline}>
                      <p class="mt-0.5 text-[11px] text-stone-500 dark:text-zinc-400">
                        {doc().byline}
                      </p>
                    </Show>
                  </div>
                  <Show when={skippedSet().size > 0}>
                    <button
                      type="button"
                      onClick={() => setHideSkipped((v) => !v)}
                      class={[
                        'shrink-0 rounded-md border px-2 py-0.5 text-[10px] transition',
                        {
                          'border-amber-500/60 bg-amber-50 text-amber-800 dark:border-amber-500/50 dark:bg-amber-500/15 dark:text-amber-200':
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
                          'group flex items-start gap-2 rounded-xl border p-2.5 text-xs leading-relaxed',
                          {
                            'border-amber-500/80 bg-amber-50/90 text-stone-950 shadow-2xs dark:border-amber-500/70 dark:bg-amber-500/12 dark:text-white dark:shadow-none':
                              isActive(),
                            'border-stone-200/90 bg-white text-stone-700 hover:border-stone-300 dark:border-zinc-800/80 dark:bg-zinc-900/60 dark:text-zinc-300 dark:hover:border-zinc-700':
                              !isActive(),
                            'opacity-45 line-through': isSkipped(),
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
                            <span class="mr-1.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-zinc-800 dark:text-amber-300">
                              {m().reader.badgeCode}
                            </span>
                          </Show>
                          <Show when={block.isTable}>
                            <span class="mr-1.5 rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-800 dark:bg-zinc-800 dark:text-sky-300">
                              {m().reader.badgeTable}
                            </span>
                          </Show>
                          <Show when={refinement()?.action === 'skip'}>
                            <span class="mr-1.5 inline-block rounded bg-amber-500/18 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 no-underline dark:bg-amber-500/20 dark:text-amber-300">
                              {m().reader.badgeAiSkipped(refinement()?.reason)}
                            </span>
                          </Show>
                          <Show when={refinement()?.action === 'rewrite'}>
                            <span class="mr-1.5 inline-block rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                              {m().reader.badgeAiSummary}
                            </span>
                          </Show>
                          {displayText}
                          <Show when={refinement()?.action === 'rewrite' && refinement()?.spokenText}>
                            <p class="mt-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] text-emerald-900 dark:border-emerald-500/25 dark:bg-emerald-950/40 dark:text-emerald-200">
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
                            class="shrink-0 rounded px-1.5 py-0.5 text-[10px] text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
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
                      class="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-[11px] text-stone-700 hover:border-stone-300 hover:text-stone-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:text-white"
                    >
                      {m().reader.loadMore(remainingBlockCount())}
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisibleBlockLimit(filteredBlocks().length)}
                      class="rounded-lg border border-stone-200/80 bg-white/70 px-2.5 py-1.5 text-[11px] text-stone-600 hover:text-stone-900 dark:border-zinc-800/70 dark:bg-transparent dark:text-zinc-400 dark:hover:text-zinc-200"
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
