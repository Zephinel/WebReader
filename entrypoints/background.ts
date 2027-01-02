import {
  refineDocumentBlocks,
  testLlmConnection,
  type RefinementResult,
} from '../src/extractor/llm-refiner';
import { buildSpeechChunks } from '../src/extractor/speech-preprocessor';
import { getMessages, resolveUiLocale } from '../src/shared/i18n';
import {
  applyModelStatusToSnapshot,
  applyProgressTransition,
  canResumePausedPlayback,
  createEmptySnapshot,
  createSwitchingNotice,
  didEngineConfigChange,
  sidePanelWindowHash,
  withNotice,
} from '../src/shared/state-transitions';
import { loadSettings, saveSettings } from '../src/shared/storage';
import { ICON_PATHS_BY_THEME } from '../src/shared/theme';
import type {
  ActiveNotice,
  PlaybackSnapshot,
  PlaybackTick,
  ReadableDocument,
  ResolvedTheme,
  RuntimeMessage,
  WebReaderSettings,
} from '../src/shared/types';
import { testCloudTtsConnection } from '../src/tts/cloud-tts-provider';
import { testSidecarConnection } from '../src/tts/openai-sidecar-provider';

const OFFSCREEN_URL = '/offscreen.html';
const SESSION_META_KEY = 'webreader_session_meta_v2';
const SESSION_TAB_PREFIX = 'webreader_tab_';
const RESOLVED_THEME_STORE_KEY = 'webreader_resolved_theme_v1';
const SYSTEM_THEME_READ_KEY = 'webreader_system_theme_read_v1';

function tabSessionKey(tabId: number): string {
  return `${SESSION_TAB_PREFIX}${tabId}`;
}

interface TabSession {
  snapshot: PlaybackSnapshot;
  runGeneration: number;
  docVersion: number;
  /** Settings snapshot used when the active/paused Offscreen queue started; null once invalidated. */
  runSettings: WebReaderSettings | null;
}

interface PersistedSessionMeta {
  activeTabId: number | null;
}

export default defineBackground(() => {
  const sessions = new Map<number, TabSession>();
  const hydratedTabs = new Set<number>();
  const dirtyTabs = new Set<number>();
  let metaDirty = false;
  let activeTabId: number | null = null;
  let offscreenCreating: Promise<void> | null = null;
  let offscreenClosing: Promise<void> | null = null;
  /** True once anything other than the startup theme check has asked for the offscreen document. */
  let offscreenNeeded = false;
  let metaHydrated = false;
  let rerouteTimer: ReturnType<typeof setTimeout> | null = null;
  let persistTimer: ReturnType<typeof setTimeout> | null = null;

  function toContentSnapshot(snapshot: PlaybackSnapshot, docVersion: number): PlaybackSnapshot {
    // Webpage FloatingPlayer only renders title, progress counts, engine badge, and notices —
    // never ship hundreds of KB of document blocks / chunks to the webpage main thread.
    return {
      ...snapshot,
      docVersion,
      document: snapshot.document
        ? {
            title: snapshot.document.title,
            url: snapshot.document.url,
            byline: snapshot.document.byline,
            blocks: [],
          }
        : null,
      chunks: [],
      totalChunks: snapshot.chunks.length || snapshot.totalChunks || 0,
      skippedBlockIds: [],
      refinements: {},
    };
  }

  function toSidePanelSnapshot(snapshot: PlaybackSnapshot, docVersion: number): PlaybackSnapshot {
    // Side Panel never reads `chunks`; omitting it cuts IPC and session storage payloads dramatically.
    return {
      ...snapshot,
      docVersion,
      chunks: [],
      totalChunks: snapshot.chunks.length || snapshot.totalChunks || 0,
    };
  }

  function toPlaybackTick(snapshot: PlaybackSnapshot, docVersion: number): PlaybackTick {
    return {
      tabId: snapshot.tabId,
      docVersion,
      status: snapshot.status,
      routingMode: snapshot.routingMode,
      totalChunks: snapshot.chunks.length || snapshot.totalChunks || 0,
      currentChunkIndex: snapshot.currentChunkIndex,
      currentBlockId: snapshot.currentBlockId,
      activeEngine: snapshot.activeEngine,
      activeBackend: snapshot.activeBackend,
      refinementStatus: snapshot.refinementStatus,
      errorMessage: snapshot.errorMessage,
      notice: snapshot.notice,
      noticeMessage: snapshot.noticeMessage,
    };
  }

  function clearPendingReroute(): void {
    if (rerouteTimer !== null) {
      clearTimeout(rerouteTimer);
      rerouteTimer = null;
    }
  }

  async function hydrateMetaFromSessionStorage(): Promise<void> {
    if (metaHydrated || !chrome.storage?.session) return;
    metaHydrated = true;
    try {
      const data = await chrome.storage.session.get(SESSION_META_KEY);
      const saved = data[SESSION_META_KEY] as PersistedSessionMeta | undefined;
      if (saved && typeof saved.activeTabId === 'number') {
        activeTabId = saved.activeTabId;
      }
    } catch {
      // Ignore storage.session errors in restricted environments.
    }
  }

  async function hydrateTabSession(tabId: number): Promise<TabSession> {
    if (!hydratedTabs.has(tabId) && chrome.storage?.session) {
      hydratedTabs.add(tabId);
      if (!sessions.has(tabId)) {
        try {
          const key = tabSessionKey(tabId);
          const data = await chrome.storage.session.get(key);
          const snap = data[key] as PlaybackSnapshot | undefined;
          if (snap && !sessions.has(tabId)) {
            sessions.set(tabId, {
              snapshot: {
                ...createEmptySnapshot(tabId),
                ...snap,
              },
              runGeneration: 0,
              docVersion: snap.docVersion ?? 1,
              runSettings: null,
            });
          }
        } catch {
          // Ignore storage.session errors.
        }
      }
    }
    return getSession(tabId);
  }

  async function ensureChunksHydrated(session: TabSession, settings: WebReaderSettings): Promise<void> {
    if (session.snapshot.chunks.length > 0 || !session.snapshot.document?.blocks.length) return;
    const locale = resolveUiLocale(settings.language);
    session.snapshot = {
      ...session.snapshot,
      chunks: buildSpeechChunks(
        session.snapshot.document.blocks,
        settings.codeBlockPolicy,
        session.snapshot.refinements,
        locale,
      ),
    };
  }

  async function persistDirtySessionState(): Promise<void> {
    if (!chrome.storage?.session) return;
    const payload: Record<string, unknown> = {};
    if (metaDirty) {
      metaDirty = false;
      payload[SESSION_META_KEY] = { activeTabId } satisfies PersistedSessionMeta;
    }
    if (dirtyTabs.size > 0) {
      const ids = Array.from(dirtyTabs);
      dirtyTabs.clear();
      for (const id of ids) {
        const session = sessions.get(id);
        if (session) {
          payload[tabSessionKey(id)] = toSidePanelSnapshot(session.snapshot, session.docVersion);
        }
      }
    }
    if (Object.keys(payload).length === 0) return;
    try {
      await chrome.storage.session.set(payload);
    } catch {
      // Ignore quota/session storage failures.
    }
  }

  function getSession(tabId: number): TabSession {
    let session = sessions.get(tabId);
    if (!session) {
      session = {
        snapshot: createEmptySnapshot(tabId),
        runGeneration: 0,
        docVersion: 1,
        runSettings: null,
      };
      sessions.set(tabId, session);
    }
    return session;
  }

  async function hasOffscreenDocument(): Promise<boolean> {
    if (!chrome.offscreen || !chrome.runtime?.getContexts) return false;
    const offscreenUrl = chrome.runtime.getURL(OFFSCREEN_URL);
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [offscreenUrl],
    });
    return contexts.length > 0;
  }

  async function ensureOffscreenDocument(forThemeCheck = false): Promise<void> {
    if (!chrome.offscreen) return;
    if (!forThemeCheck) offscreenNeeded = true;
    if (offscreenClosing) await offscreenClosing;
    if (await hasOffscreenDocument()) return;

    if (!offscreenCreating) {
      offscreenCreating = chrome.offscreen
        .createDocument({
          url: OFFSCREEN_URL,
          reasons: [
            chrome.offscreen.Reason.AUDIO_PLAYBACK,
            chrome.offscreen.Reason.WORKERS,
            chrome.offscreen.Reason.MATCH_MEDIA,
          ],
          justification: 'Run local/on-device TTS inference, stream Web Audio playback and read the system theme.',
        })
        .finally(() => {
          offscreenCreating = null;
        });
    }
    await offscreenCreating;
  }

  function schedulePersistSessionState(tabId?: number, markMeta = false): void {
    if (!chrome.storage?.session) return;
    if (typeof tabId === 'number') dirtyTabs.add(tabId);
    if (markMeta) metaDirty = true;
    if (persistTimer !== null) return;
    persistTimer = setTimeout(() => {
      persistTimer = null;
      void persistDirtySessionState();
    }, 350);
  }

  async function isSidePanelOpenBeside(tabId: number): Promise<boolean> {
    try {
      const [tab, panels] = await Promise.all([
        chrome.tabs.get(tabId),
        chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL'] }),
      ]);
      // Chrome reports windowId -1 for a Side Panel, so the panel puts its window in its URL.
      return panels.some((panel) => panel.documentUrl?.endsWith(sidePanelWindowHash(tab.windowId)));
    } catch {
      return false;
    }
  }

  /** Updates the page's player. While the Side Panel is open beside it, only the panel shows notices. */
  async function sendStateToPage(tabId: number): Promise<void> {
    const panelShowsNotices = await isSidePanelOpenBeside(tabId);
    const { snapshot, docVersion } = getSession(tabId);
    const content = toContentSnapshot(snapshot, docVersion);
    await chrome.tabs
      .sendMessage(tabId, {
        type: 'STATE_UPDATED',
        snapshot: panelShowsNotices
          ? { ...content, notice: null, noticeMessage: null, errorMessage: null }
          : content,
      } satisfies RuntimeMessage)
      .catch(() => {});
  }

  async function broadcastState(tabId: number, full = false): Promise<void> {
    const session = getSession(tabId);
    if (full) {
      session.docVersion += 1;
    }
    schedulePersistSessionState(tabId, true);
    const { snapshot, docVersion } = session;
    const runtimeMsg: RuntimeMessage = full
      ? { type: 'STATE_UPDATED', snapshot: toSidePanelSnapshot(snapshot, docVersion) }
      : { type: 'STATE_TICK', tick: toPlaybackTick(snapshot, docVersion) };
    void sendStateToPage(tabId);
    chrome.runtime.sendMessage(runtimeMsg).catch(() => {});
  }

  async function ensureReaderInjected(tabId: number): Promise<void> {
    try {
      const pong = await chrome.tabs.sendMessage(tabId, { type: 'PING_READER' });
      if (pong?.ok) return;
    } catch {
      // Reader script not yet injected on this tab.
    }

    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content-scripts/reader.js'],
    });
  }

  async function startPlaybackFromIndex(
    tabId: number,
    startIndex: number,
    initialNotice?: ActiveNotice | null,
    expectedGen?: number,
    broadcastFull = false,
  ): Promise<void> {
    clearPendingReroute();
    const session = await hydrateTabSession(tabId);
    const myGen = expectedGen ?? ++session.runGeneration;
    if (session.runGeneration !== myGen) return;

    const settings = await loadSettings();
    if (session.runGeneration !== myGen) return;

    await ensureChunksHydrated(session, settings);
    const { chunks, skippedBlockIds } = session.snapshot;

    if (chunks.length === 0) {
      const m = getMessages(resolveUiLocale(settings.language));
      session.runSettings = null;
      session.snapshot = {
        ...session.snapshot,
        routingMode: settings.routingMode,
        status: 'error',
        errorMessage: m.runtime.noReadableContent,
      };
      await broadcastState(tabId, broadcastFull);
      return;
    }

    const clampedIndex = Math.max(0, Math.min(startIndex, chunks.length - 1));
    const targetChunk = chunks[clampedIndex];
    if (!targetChunk) return;
    activeTabId = tabId;

    session.snapshot = withNotice(
      {
        ...session.snapshot,
        routingMode: settings.routingMode,
        status: 'loading',
        currentChunkIndex: clampedIndex,
        currentBlockId: targetChunk.blockId,
        errorMessage: null,
      },
      initialNotice !== undefined ? initialNotice : session.snapshot.notice,
    );
    await broadcastState(tabId, broadcastFull);

    await ensureOffscreenDocument();
    if (session.runGeneration !== myGen) return;

    session.runSettings = settings;
    await chrome.runtime.sendMessage({
      type: 'OFFSCREEN_PLAY',
      tabId,
      runId: myGen,
      chunks,
      startIndex: clampedIndex,
      settings,
      skippedBlockIds,
    } satisfies RuntimeMessage);
  }

  async function extractAndStart(tabId: number, startBlockId?: string): Promise<void> {
    clearPendingReroute();
    const session = getSession(tabId);
    const myGen = ++session.runGeneration;
    const settings = await loadSettings();
    if (session.runGeneration !== myGen) return;

    activeTabId = tabId;
    session.snapshot = withNotice(
      {
        ...session.snapshot,
        routingMode: settings.routingMode,
        status: 'extracting',
        errorMessage: null,
      },
      null,
    );
    await broadcastState(tabId);

    try {
      await ensureReaderInjected(tabId);
      if (session.runGeneration !== myGen) return;

      const response = (await chrome.tabs.sendMessage(tabId, {
        type: 'EXTRACT_PAGE',
      } satisfies RuntimeMessage)) as
        | { ok: boolean; aborted?: boolean; document?: ReadableDocument; error?: string }
        | undefined;

      if (session.runGeneration !== myGen || response?.aborted) return;

      const locale = resolveUiLocale(settings.language);
      if (!response?.ok || !response.document) {
        throw new Error(response?.error || getMessages(locale).runtime.extractionFailed);
      }

      const chunks = buildSpeechChunks(
        response.document.blocks,
        settings.codeBlockPolicy,
        undefined,
        locale,
      );

      session.snapshot = {
        ...session.snapshot,
        routingMode: settings.routingMode,
        document: response.document,
        chunks,
        skippedBlockIds: [],
        refinementStatus: 'idle',
        refinements: {},
        currentChunkIndex: 0,
        currentBlockId: chunks[0]?.blockId ?? null,
      };

      if (settings.llm.autoRefine) {
        await refineTabDocument(tabId, { restartPlayback: false, quiet: true });
        if (session.runGeneration !== myGen) return;
      }

      const activeChunks = session.snapshot.chunks;
      const startIndex = startBlockId
        ? Math.max(0, activeChunks.findIndex((c) => c.blockId === startBlockId))
        : 0;

      await startPlaybackFromIndex(tabId, startIndex, undefined, myGen, true);
    } catch (err) {
      if (session.runGeneration !== myGen) return;
      session.snapshot = {
        ...session.snapshot,
        status: 'error',
        errorMessage: err instanceof Error ? err.message : String(err),
      };
      await broadcastState(tabId);
    }
  }

  async function runLlmRefinement(
    doc: ReadableDocument,
    config: WebReaderSettings['llm'],
    locale: ReturnType<typeof resolveUiLocale>,
    onProgress: (p: {
      completedBatches: number;
      totalBatches: number;
      fraction: number;
      stageLabel?: string;
    }) => void,
  ): Promise<RefinementResult> {
    if (config.provider === 'chrome-ai') {
      // Chrome Built-in AI (`LanguageModel` / `ai.languageModel`) is reliably available in Window
      // contexts, so delegate to the Offscreen Document when running `chrome-ai`.
      await ensureOffscreenDocument();
      onProgress({ completedBatches: 0, totalBatches: 1, fraction: 0.25 });
      const res = (await chrome.runtime.sendMessage({
        type: 'OFFSCREEN_REFINE_CONTENT',
        document: doc,
        config,
        locale,
      } satisfies RuntimeMessage)) as
        | { ok: boolean; result?: RefinementResult; error?: string }
        | undefined;
      if (!res?.ok || !res.result) {
        throw new Error(res?.error || getMessages(locale).runtime.chromeAiRefineFailed);
      }
      return res.result;
    }

    return refineDocumentBlocks(doc, config, { onProgress, locale });
  }

  async function applyRefinementResult(
    tabId: number,
    result: RefinementResult,
    options: { restartPlayback: boolean; quiet?: boolean },
  ): Promise<void> {
    const session = getSession(tabId);
    const doc = session.snapshot.document;
    if (!doc) return;
    const settings = await loadSettings();
    const locale = resolveUiLocale(settings.language);
    const m = getMessages(locale);

    // Replace previous AI-skipped IDs while preserving any blocks manually skipped by the user.
    const prevAiSkipped = new Set(
      Object.values(session.snapshot.refinements)
        .filter((r) => r.action === 'skip')
        .map((r) => r.blockId),
    );
    const mergedSkipped = new Set(
      session.snapshot.skippedBlockIds.filter((id) => !prevAiSkipped.has(id)),
    );
    for (const item of Object.values(result.refinements)) {
      if (item.action === 'skip') {
        mergedSkipped.add(item.blockId);
      }
    }

    const nextChunks = buildSpeechChunks(
      doc.blocks,
      settings.codeBlockPolicy,
      result.refinements,
      locale,
    );

    const summaryParts: string[] = [];
    if (result.skippedCount > 0) summaryParts.push(m.runtime.aiRefineDoneSkipped(result.skippedCount));
    if (result.rewrittenCount > 0) summaryParts.push(m.runtime.aiRefineDoneRewritten(result.rewrittenCount));
    const summaryText =
      summaryParts.length > 0
        ? m.runtime.aiRefineDoneSummary(summaryParts)
        : m.runtime.aiRefineDoneClean;

    const prevBlockId = session.snapshot.currentBlockId;
    const nextChunkIdx = prevBlockId
      ? Math.max(0, nextChunks.findIndex((c) => c.blockId === prevBlockId))
      : 0;

    session.snapshot = withNotice(
      {
        ...session.snapshot,
        chunks: nextChunks,
        skippedBlockIds: Array.from(mergedSkipped),
        refinementStatus: 'done',
        refinements: result.refinements,
        currentChunkIndex: nextChunkIdx,
        currentBlockId: nextChunks[nextChunkIdx]?.blockId ?? null,
      },
      options.quiet ? null : { kind: 'success', text: summaryText, expiresAt: Date.now() + 4000 },
    );
    await broadcastState(tabId, true);

    const isLive =
      session.snapshot.status === 'playing' || session.snapshot.status === 'loading';
    if (options.restartPlayback && isLive) {
      await startPlaybackFromIndex(tabId, nextChunkIdx, session.snapshot.notice);
    } else if (session.snapshot.status === 'paused') {
      session.runGeneration += 1;
      session.runSettings = null;
      await chrome.runtime.sendMessage({ type: 'OFFSCREEN_STOP' } satisfies RuntimeMessage).catch(() => {});
    }
  }

  async function refineTabDocument(
    tabId: number,
    options: { restartPlayback: boolean; quiet?: boolean },
  ): Promise<{ ok: boolean; error?: string }> {
    const session = getSession(tabId);
    const doc = session.snapshot.document;
    const settings = await loadSettings();
    const locale = resolveUiLocale(settings.language);
    const m = getMessages(locale);

    if (!doc || doc.blocks.length === 0) {
      return { ok: false, error: m.runtime.aiRefineNoContent };
    }

    // Rely on the ambient rainbow sweep/ripple loading animation instead of an intrusive progress toast.
    session.snapshot = withNotice(
      {
        ...session.snapshot,
        refinementStatus: 'refining',
      },
      null,
    );
    await broadcastState(tabId);

    try {
      const result = await runLlmRefinement(doc, settings.llm, locale, () => {});

      await applyRefinementResult(tabId, result, options);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      session.snapshot = withNotice(
        {
          ...session.snapshot,
          refinementStatus: 'error',
        },
        { kind: 'warning', text: m.runtime.aiRefineFailed(msg) },
      );
      await broadcastState(tabId);
      return { ok: false, error: msg };
    }
  }

  async function resolveTargetTabId(
    sender: chrome.runtime.MessageSender,
    explicit?: number,
  ): Promise<number | null> {
    if (typeof explicit === 'number') return explicit;
    if (typeof sender.tab?.id === 'number') return sender.tab.id;
    if (activeTabId !== null) return activeTabId;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab?.id ?? null;
  }

  let lastAppliedToolbarTheme: ResolvedTheme | null = null;

  async function applyToolbarIcon(theme: ResolvedTheme): Promise<void> {
    if (lastAppliedToolbarTheme === theme) return;
    lastAppliedToolbarTheme = theme;
    try {
      await chrome.action?.setIcon?.({ path: ICON_PATHS_BY_THEME[theme] });
    } catch {
      // Ignore setIcon errors in unsupported contexts or before icons are ready.
    }
    try {
      // Kept across browser restarts, because Chrome goes back to the manifest icon each time.
      await chrome.storage?.local?.set?.({ [RESOLVED_THEME_STORE_KEY]: theme });
    } catch {
      // Ignore storage errors.
    }
  }

  /**
   * Reads the system theme in the offscreen document, because a Service Worker has no `matchMedia`.
   * Runs once per browser session and closes the document again unless something else needs it.
   */
  async function readSystemThemeOnce(): Promise<ResolvedTheme | null> {
    const done = await chrome.storage.session.get(SYSTEM_THEME_READ_KEY);
    if (done[SYSTEM_THEME_READ_KEY] || !chrome.offscreen) return null;
    const alreadyOpen = await hasOffscreenDocument();
    await ensureOffscreenDocument(true);
    const res = (await chrome.runtime.sendMessage({
      type: 'OFFSCREEN_GET_SYSTEM_THEME',
    } satisfies RuntimeMessage)) as { theme?: ResolvedTheme } | undefined;
    if (!alreadyOpen && !offscreenNeeded) {
      offscreenClosing = chrome.offscreen
        .closeDocument()
        .catch(() => {})
        .finally(() => {
          offscreenClosing = null;
        });
    }
    if (!res?.theme) return null;
    await chrome.storage.session.set({ [SYSTEM_THEME_READ_KEY]: true });
    return res.theme;
  }

  // Chrome starts this worker on browser start, install and reload only if these have a listener.
  // The icon itself is set below, on every start of the worker.
  chrome.runtime.onStartup.addListener(() => {});
  chrome.runtime.onInstalled.addListener(() => {});

  // Restore the toolbar icon from the chosen or last seen theme, then correct it from the system.
  void (async () => {
    try {
      const settings = await loadSettings();
      if (settings.theme === 'light' || settings.theme === 'dark') {
        await applyToolbarIcon(settings.theme);
        return;
      }
      const cached = await chrome.storage?.local?.get?.(RESOLVED_THEME_STORE_KEY);
      const savedTheme = cached?.[RESOLVED_THEME_STORE_KEY] as ResolvedTheme | undefined;
      if (savedTheme === 'light' || savedTheme === 'dark') {
        await applyToolbarIcon(savedTheme);
      }
      const systemTheme = await readSystemThemeOnce();
      if (systemTheme && (await loadSettings()).theme === 'system') {
        await applyToolbarIcon(systemTheme);
      }
    } catch {
      // Ignore startup icon sync errors.
    }
  })();

  // Toolbar icon click directly opens/toggles the Chrome Side Panel (D-9).
  void chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true }).catch(() => {});

  chrome.tabs.onRemoved.addListener((tabId) => {
    sessions.delete(tabId);
    hydratedTabs.delete(tabId);
    dirtyTabs.delete(tabId);
    chrome.storage?.session?.remove?.(tabSessionKey(tabId)).catch(() => {});
    if (activeTabId === tabId) {
      activeTabId = null;
      schedulePersistSessionState(undefined, true);
      chrome.runtime.sendMessage({ type: 'OFFSCREEN_STOP' } satisfies RuntimeMessage).catch(() => {});
    }
  });

  chrome.runtime.onMessage.addListener((rawMessage: RuntimeMessage, sender, sendResponse) => {
    if (rawMessage.type === 'STATE_UPDATED' || rawMessage.type === 'STATE_TICK') {
      return false;
    }

    // Mirror live model download progress into the active tab's notice banner so
    // both Side Panel and Floating Player reflect progress & clear automatically when ready.
    if (rawMessage.type === 'MODEL_STATUS_UPDATED') {
      void (async () => {
        await hydrateMetaFromSessionStorage();
        if (activeTabId === null) return;
        const settings = await loadSettings();
        const locale = resolveUiLocale(settings.language);
        const session = await hydrateTabSession(activeTabId);
        const updated = applyModelStatusToSnapshot(session.snapshot, rawMessage.statuses, Date.now(), locale);
        if (updated) {
          session.snapshot = updated;
          await broadcastState(activeTabId, false);
        }
      })();
      return false;
    }

    // Must invoke chrome.sidePanel.open() synchronously before any `await` so Chrome preserves
    // the originating click's user-gesture token.
    if (rawMessage.type === 'OPEN_SIDEPANEL') {
      if (typeof sender.tab?.id === 'number' && chrome.sidePanel?.open) {
        chrome.sidePanel
          .open({ tabId: sender.tab.id })
          .then(() => sendResponse({ ok: true }))
          .catch((err) => {
            console.error('[WebReader] sidePanel.open failed:', err);
            sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
          });
        return true;
      }
      sendResponse({ ok: false, error: getMessages(resolveUiLocale('auto')).runtime.cannotOpenSidePanel });
      return false;
    }

    const handle = async (): Promise<unknown> => {
      await hydrateMetaFromSessionStorage();
      switch (rawMessage.type) {
        case 'GET_STATE': {
          const tabId = await resolveTargetTabId(sender, rawMessage.tabId);
          const settings = await loadSettings();
          if (tabId !== null) {
            const session = await hydrateTabSession(tabId);
            const snapshot = toSidePanelSnapshot(
              { ...session.snapshot, routingMode: settings.routingMode },
              session.docVersion,
            );
            return { snapshot, settings };
          }
          return { snapshot: createEmptySnapshot(null, settings.routingMode), settings };
        }

        case 'SIDE_PANEL_OPENED': {
          const tabId = await resolveTargetTabId(sender);
          if (tabId === null) return { ok: false };
          await hydrateTabSession(tabId);
          await sendStateToPage(tabId);
          return { ok: true };
        }

        case 'START_READING': {
          const tabId = await resolveTargetTabId(sender);
          if (tabId === null) return { ok: false };
          await extractAndStart(tabId, rawMessage.startBlockId);
          return { ok: true };
        }

        case 'PAUSE_READING': {
          const hadPendingReroute = rerouteTimer !== null;
          clearPendingReroute();
          const tabId = await resolveTargetTabId(sender);
          if (tabId === null) return { ok: false };
          const session = await hydrateTabSession(tabId);
          session.snapshot = hadPendingReroute
            ? withNotice(
                {
                  ...session.snapshot,
                  status: 'paused',
                  activeEngine: null,
                  activeBackend: null,
                },
                null,
              )
            : { ...session.snapshot, status: 'paused' };
          await chrome.runtime.sendMessage({ type: 'OFFSCREEN_PAUSE' } satisfies RuntimeMessage).catch(() => {});
          await broadcastState(tabId);
          return { ok: true };
        }

        case 'RESUME_READING': {
          const tabId = await resolveTargetTabId(sender);
          if (tabId === null) return { ok: false };
          const session = await hydrateTabSession(tabId);
          const settings = await loadSettings();
          if (canResumePausedPlayback(session.snapshot, settings, session.runSettings)) {
            const res = (await chrome.runtime
              .sendMessage({
                type: 'OFFSCREEN_RESUME',
                tabId,
                runId: session.runGeneration,
              } satisfies RuntimeMessage)
              .catch(() => undefined)) as { ok?: boolean; resumed?: boolean } | undefined;
            if (res?.resumed) {
              session.snapshot = { ...session.snapshot, status: 'playing' };
              await broadcastState(tabId);
              return { ok: true };
            }
          }
          await startPlaybackFromIndex(tabId, session.snapshot.currentChunkIndex);
          return { ok: true };
        }

        case 'STOP_READING': {
          clearPendingReroute();
          const tabId = await resolveTargetTabId(sender);
          if (tabId === null) return { ok: false };
          const session = await hydrateTabSession(tabId);
          session.runGeneration += 1;
          session.runSettings = null;
          session.snapshot = withNotice(
            {
              ...session.snapshot,
              status: 'idle',
              currentBlockId: null,
              errorMessage: null,
            },
            null,
          );
          await chrome.runtime.sendMessage({ type: 'OFFSCREEN_STOP' } satisfies RuntimeMessage).catch(() => {});
          await broadcastState(tabId);
          return { ok: true };
        }

        case 'JUMP_TO_BLOCK': {
          const tabId = await resolveTargetTabId(sender);
          if (tabId === null) return { ok: false };
          const session = await hydrateTabSession(tabId);
          await ensureChunksHydrated(session, await loadSettings());
          const idx = session.snapshot.chunks.findIndex((c) => c.blockId === rawMessage.blockId);
          if (idx >= 0) {
            await startPlaybackFromIndex(tabId, idx, null);
          }
          return { ok: true };
        }

        case 'JUMP_TO_CHUNK': {
          const tabId = await resolveTargetTabId(sender);
          if (tabId === null) return { ok: false };
          await startPlaybackFromIndex(tabId, rawMessage.chunkIndex, null);
          return { ok: true };
        }

        case 'STEP_PARAGRAPH': {
          const tabId = await resolveTargetTabId(sender);
          if (tabId === null) return { ok: false };
          const session = await hydrateTabSession(tabId);
          await ensureChunksHydrated(session, await loadSettings());
          const blocks = session.snapshot.document?.blocks ?? [];
          if (blocks.length === 0) return { ok: false };

          const currentBlockIdx = blocks.findIndex((b) => b.id === session.snapshot.currentBlockId);
          const nextBlockIdx = Math.max(
            0,
            Math.min(blocks.length - 1, (currentBlockIdx < 0 ? 0 : currentBlockIdx) + rawMessage.delta),
          );
          const nextBlock = blocks[nextBlockIdx];
          if (!nextBlock) return { ok: false };
          const chunkIdx = session.snapshot.chunks.findIndex((c) => c.blockId === nextBlock.id);
          if (chunkIdx >= 0) {
            await startPlaybackFromIndex(tabId, chunkIdx, null);
          }
          return { ok: true };
        }

        case 'TOGGLE_SKIP_BLOCK': {
          const tabId = await resolveTargetTabId(sender);
          if (tabId === null) return { ok: false };
          const session = await hydrateTabSession(tabId);
          const existing = new Set(session.snapshot.skippedBlockIds);
          if (existing.has(rawMessage.blockId)) {
            existing.delete(rawMessage.blockId);
          } else {
            existing.add(rawMessage.blockId);
          }
          session.snapshot = { ...session.snapshot, skippedBlockIds: Array.from(existing) };
          if (session.snapshot.status === 'paused') {
            session.runGeneration += 1;
            session.runSettings = null;
            await chrome.runtime.sendMessage({ type: 'OFFSCREEN_STOP' } satisfies RuntimeMessage).catch(() => {});
          }
          await broadcastState(tabId, true);
          return { ok: true };
        }

        case 'SET_PLAYBACK_RATE': {
          const settings = await saveSettings({ playbackRate: rawMessage.rate });
          await chrome.runtime
            .sendMessage({ type: 'OFFSCREEN_SET_RATE', rate: settings.playbackRate } satisfies RuntimeMessage)
            .catch(() => {});
          return { ok: true, settings };
        }

        case 'SYNC_RESOLVED_THEME': {
          const settings = await loadSettings();
          const effective: ResolvedTheme =
            settings.theme === 'light' || settings.theme === 'dark'
              ? settings.theme
              : rawMessage.theme;
          await applyToolbarIcon(effective);
          return { ok: true };
        }

        case 'UPDATE_SETTINGS': {
          const prev = await loadSettings();
          const settings: WebReaderSettings = await saveSettings(rawMessage.patch);
          if (settings.theme === 'light' || settings.theme === 'dark') {
            await applyToolbarIcon(settings.theme);
          }
          const locale = resolveUiLocale(settings.language);
          const m = getMessages(locale);
          const engineChanged = didEngineConfigChange(prev, settings);

          // Invalidate every paused session and stop/sync Offscreen immediately on any engine
          // config change so a stale queue (e.g. Cloud TTS after switching to auto or clearing
          // the API key) can never prefetch or resume later.
          if (engineChanged) {
            clearPendingReroute();
            for (const other of sessions.values()) {
              if (other.snapshot.status === 'paused') {
                other.runGeneration += 1;
                other.runSettings = null;
                other.snapshot = {
                  ...other.snapshot,
                  activeEngine: null,
                  activeBackend: null,
                };
              }
            }
            await chrome.runtime
              .sendMessage({ type: 'OFFSCREEN_STOP', settings } satisfies RuntimeMessage)
              .catch(() => {});
          }

          const tabId = await resolveTargetTabId(sender);
          if (tabId !== null) {
            const session = await hydrateTabSession(tabId);
            const routingChanged = prev.routingMode !== settings.routingMode;
            const languageChanged = prev.language !== settings.language;
            const chunksChanged =
              (prev.codeBlockPolicy !== settings.codeBlockPolicy || languageChanged) &&
              Boolean(session.snapshot.document);

            if (routingChanged) {
              session.snapshot = {
                ...session.snapshot,
                routingMode: settings.routingMode,
              };
            }

            // Re-chunk if code-block policy or language changed on an active document.
            if (chunksChanged && session.snapshot.document) {
              session.snapshot = {
                ...session.snapshot,
                chunks: buildSpeechChunks(
                  session.snapshot.document.blocks,
                  settings.codeBlockPolicy,
                  session.snapshot.refinements,
                  locale,
                ),
              };
            }

            // If playback is currently active and the user switched mode/engine/voice,
            // Offscreen is already stopped above; debounce restart (260ms) so rapid clicks
            // don't pile up heavy generations, while showing immediate switching feedback.
            const isLivePlayback =
              session.snapshot.status === 'playing' || session.snapshot.status === 'loading';
            const isPausedPlayback = session.snapshot.status === 'paused';
            if (isLivePlayback && engineChanged) {
              session.runGeneration += 1;
              session.runSettings = null;
              const switchNotice = createSwitchingNotice(settings.routingMode, settings, locale);
              session.snapshot = withNotice(session.snapshot, switchNotice);
              await broadcastState(tabId);

              const targetTabId = tabId;
              rerouteTimer = setTimeout(() => {
                rerouteTimer = null;
                const liveSession = getSession(targetTabId);
                if (
                  liveSession.snapshot.status === 'playing' ||
                  liveSession.snapshot.status === 'loading'
                ) {
                  void startPlaybackFromIndex(
                    targetTabId,
                    liveSession.snapshot.currentChunkIndex,
                    liveSession.snapshot.notice,
                  );
                }
              }, 260);
              return { ok: true, settings };
            }

            if (isPausedPlayback && engineChanged) {
              session.runGeneration += 1;
              session.runSettings = null;
              session.snapshot = {
                ...session.snapshot,
                activeEngine: null,
                activeBackend: null,
              };
            } else if (isPausedPlayback && chunksChanged) {
              session.runGeneration += 1;
              session.runSettings = null;
              await chrome.runtime
                .sendMessage({ type: 'OFFSCREEN_STOP', settings } satisfies RuntimeMessage)
                .catch(() => {});
            }

            let noticeCleared = false;
            if (engineChanged && session.snapshot.notice?.kind === 'warning') {
              const cloudJustConfigured =
                settings.routingMode === 'cloud-tts' &&
                Boolean(settings.cloudTts.apiKey.trim()) &&
                !prev.cloudTts.apiKey.trim();
              session.snapshot = withNotice(
                session.snapshot,
                cloudJustConfigured
                  ? {
                      kind: 'success',
                      text: m.runtime.cloudConfiguredNotice,
                      expiresAt: Date.now() + 2600,
                    }
                  : null,
              );
              noticeCleared = true;
            }

            if (routingChanged || chunksChanged || noticeCleared || (isPausedPlayback && engineChanged)) {
              await broadcastState(tabId);
            }
          }
          return { ok: true, settings };
        }

        case 'TEST_SIDECAR': {
          const settings = await loadSettings();
          return testSidecarConnection(rawMessage.config, undefined, resolveUiLocale(settings.language));
        }

        case 'TEST_CLOUD_TTS': {
          const settings = await loadSettings();
          const result = await testCloudTtsConnection(
            rawMessage.config,
            undefined,
            resolveUiLocale(settings.language),
          );
          return { ok: result.ok, message: result.message, latencyMs: result.latencyMs };
        }

        case 'TEST_LLM': {
          const settings = await loadSettings();
          const locale = resolveUiLocale(settings.language);
          if (rawMessage.config.provider === 'chrome-ai') {
            await ensureOffscreenDocument();
            return chrome.runtime.sendMessage({
              type: 'OFFSCREEN_TEST_LLM',
              config: rawMessage.config,
              locale,
            } satisfies RuntimeMessage);
          }
          return testLlmConnection(rawMessage.config, undefined, locale);
        }

        case 'REFINE_CONTENT': {
          const settings = await loadSettings();
          const tabId = await resolveTargetTabId(sender);
          if (tabId === null) {
            return { ok: false, error: getMessages(resolveUiLocale(settings.language)).runtime.noActiveTab };
          }
          return refineTabDocument(tabId, { restartPlayback: true });
        }

        case 'APPLY_REFINEMENT': {
          const settings = await loadSettings();
          const tabId = await resolveTargetTabId(sender);
          if (tabId === null) {
            return { ok: false, error: getMessages(resolveUiLocale(settings.language)).runtime.noActiveTab };
          }
          await applyRefinementResult(
            tabId,
            {
              refinements: rawMessage.refinements,
              skippedCount: rawMessage.skippedCount,
              rewrittenCount: rawMessage.rewrittenCount,
            },
            { restartPlayback: true },
          );
          return { ok: true };
        }

        case 'CLEAR_REFINEMENT': {
          const tabId = await resolveTargetTabId(sender);
          if (tabId === null) return { ok: false };
          const session = await hydrateTabSession(tabId);
          const doc = session.snapshot.document;
          if (!doc) return { ok: false };
          const settings = await loadSettings();
          const locale = resolveUiLocale(settings.language);
          const aiSkipped = new Set(
            Object.values(session.snapshot.refinements)
              .filter((r) => r.action === 'skip')
              .map((r) => r.blockId),
          );
          const keptSkipped = session.snapshot.skippedBlockIds.filter((id) => !aiSkipped.has(id));
          const restoredChunks = buildSpeechChunks(
            doc.blocks,
            settings.codeBlockPolicy,
            undefined,
            locale,
          );
          const prevBlockId = session.snapshot.currentBlockId;
          const nextIdx = prevBlockId
            ? Math.max(0, restoredChunks.findIndex((c) => c.blockId === prevBlockId))
            : 0;
          session.snapshot = withNotice(
            {
              ...session.snapshot,
              chunks: restoredChunks,
              skippedBlockIds: keptSkipped,
              refinementStatus: 'idle',
              refinements: {},
              currentChunkIndex: nextIdx,
            },
            { kind: 'info', text: getMessages(locale).runtime.aiRestored, expiresAt: Date.now() + 2500 },
          );
          await broadcastState(tabId, true);
          if (session.snapshot.status === 'playing' || session.snapshot.status === 'loading') {
            await startPlaybackFromIndex(tabId, nextIdx, session.snapshot.notice);
          } else if (session.snapshot.status === 'paused') {
            session.runGeneration += 1;
            session.runSettings = null;
            await chrome.runtime.sendMessage({ type: 'OFFSCREEN_STOP' } satisfies RuntimeMessage).catch(() => {});
          }
          return { ok: true };
        }

        case 'GET_MODEL_STATUSES': {
          // Avoid spawning an Offscreen Document + TTS Web Worker just to check disk caches;
          // when Offscreen is inactive, Side Panel inspects OPFS/Cache API directly on the same origin.
          if (!(await hasOffscreenDocument())) {
            return { ok: true, offscreenInactive: true };
          }
          const settings = await loadSettings();
          return chrome.runtime.sendMessage({
            type: 'OFFSCREEN_GET_MODEL_STATUSES',
            settings,
          } satisfies RuntimeMessage);
        }

        case 'DOWNLOAD_MODEL': {
          const settings = await loadSettings();
          await ensureOffscreenDocument();
          return chrome.runtime.sendMessage({
            type: 'OFFSCREEN_DOWNLOAD_MODEL',
            modelId: rawMessage.modelId,
            settings,
          } satisfies RuntimeMessage);
        }

        case 'CLEAR_MODEL_CACHE': {
          const settings = await loadSettings();
          await ensureOffscreenDocument();
          return chrome.runtime.sendMessage({
            type: 'OFFSCREEN_CLEAR_MODEL_CACHE',
            modelId: rawMessage.modelId,
            settings,
          } satisfies RuntimeMessage);
        }

        case 'OFFSCREEN_PROGRESS': {
          const targetTabId = rawMessage.tabId >= 0 ? rawMessage.tabId : activeTabId;
          if (targetTabId === null) return { ok: true };
          const session = await hydrateTabSession(targetTabId);
          // Drop stale progress events from a stopped or superseded playback run so a closed
          // Floating Mini Player can never spontaneously re-expand and resume.
          if (session.snapshot.status === 'idle') return { ok: true };
          if (
            typeof rawMessage.runId === 'number' &&
            session.runGeneration > 0 &&
            rawMessage.runId !== session.runGeneration
          ) {
            return { ok: true };
          }
          activeTabId = targetTabId;
          const settings = await loadSettings();
          session.snapshot = applyProgressTransition(
            session.snapshot,
            rawMessage,
            Date.now(),
            resolveUiLocale(settings.language),
          );
          await broadcastState(targetTabId);
          return { ok: true };
        }

        default:
          return { ok: false };
      }
    };

    void handle().then(sendResponse);
    return true;
  });
});
