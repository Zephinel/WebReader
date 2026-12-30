import {
  refineDocumentBlocks,
  testLlmConnection,
  type RefinementResult,
} from '../src/extractor/llm-refiner';
import { buildSpeechChunks } from '../src/extractor/speech-preprocessor';
import {
  applyModelStatusToSnapshot,
  applyProgressTransition,
  createEmptySnapshot,
  createSwitchingNotice,
  withNotice,
} from '../src/shared/state-transitions';
import { loadSettings, saveSettings } from '../src/shared/storage';
import type {
  ActiveNotice,
  PlaybackSnapshot,
  ReadableDocument,
  RuntimeMessage,
  WebReaderSettings,
} from '../src/shared/types';
import { testCloudTtsConnection } from '../src/tts/cloud-tts-provider';
import { testSidecarConnection } from '../src/tts/openai-sidecar-provider';

const OFFSCREEN_URL = '/offscreen.html';
const SESSION_STORE_KEY = 'webreader_session_state_v1';

interface TabSession {
  snapshot: PlaybackSnapshot;
}

interface PersistedSessionState {
  activeTabId: number | null;
  sessions: Record<string, PlaybackSnapshot>;
}

function didEngineConfigChange(prev: WebReaderSettings, next: WebReaderSettings): boolean {
  return (
    prev.routingMode !== next.routingMode ||
    prev.sidecar.enabled !== next.sidecar.enabled ||
    prev.sidecar.baseUrl !== next.sidecar.baseUrl ||
    prev.sidecar.model !== next.sidecar.model ||
    prev.sidecar.voice !== next.sidecar.voice ||
    prev.cloudTts.presetId !== next.cloudTts.presetId ||
    prev.cloudTts.protocol !== next.cloudTts.protocol ||
    prev.cloudTts.baseUrl !== next.cloudTts.baseUrl ||
    prev.cloudTts.model !== next.cloudTts.model ||
    prev.cloudTts.voice !== next.cloudTts.voice ||
    prev.cloudTts.apiKey !== next.cloudTts.apiKey ||
    prev.localModels.miliVoice !== next.localModels.miliVoice ||
    prev.localModels.kokoroVoice !== next.localModels.kokoroVoice ||
    prev.localModels.kokoroDevice !== next.localModels.kokoroDevice
  );
}

export default defineBackground(() => {
  const sessions = new Map<number, TabSession>();
  let activeTabId: number | null = null;
  let offscreenCreating: Promise<void> | null = null;
  let hydrated = false;
  let rerouteTimer: ReturnType<typeof setTimeout> | null = null;
  let persistTimer: ReturnType<typeof setTimeout> | null = null;

  function toContentSnapshot(snapshot: PlaybackSnapshot): PlaybackSnapshot {
    // Webpage FloatingPlayer only renders title, progress counts, engine badge, and notices —
    // never ship hundreds of KB of document blocks / chunks to the webpage main thread.
    return {
      ...snapshot,
      document: snapshot.document
        ? {
            title: snapshot.document.title,
            url: snapshot.document.url,
            byline: snapshot.document.byline,
            blocks: [],
          }
        : null,
      chunks: [],
      totalChunks: snapshot.chunks.length,
      skippedBlockIds: [],
      refinements: {},
    };
  }

  function clearPendingReroute(): void {
    if (rerouteTimer !== null) {
      clearTimeout(rerouteTimer);
      rerouteTimer = null;
    }
  }

  async function hydrateFromSessionStorage(): Promise<void> {
    if (hydrated || !chrome.storage?.session) return;
    hydrated = true;
    try {
      const data = await chrome.storage.session.get(SESSION_STORE_KEY);
      const saved = data[SESSION_STORE_KEY] as PersistedSessionState | undefined;
      if (!saved) return;
      if (typeof saved.activeTabId === 'number') {
        activeTabId = saved.activeTabId;
      }
      for (const [key, snap] of Object.entries(saved.sessions ?? {})) {
        const id = Number(key);
        if (!Number.isNaN(id) && !sessions.has(id)) {
          sessions.set(id, {
            snapshot: {
              ...createEmptySnapshot(id),
              ...snap,
            },
          });
        }
      }
    } catch {
      // Ignore storage.session errors in restricted environments.
    }
  }

  async function persistSessionState(): Promise<void> {
    if (!chrome.storage?.session) return;
    const record: Record<string, PlaybackSnapshot> = {};
    for (const [id, session] of sessions.entries()) {
      record[String(id)] = session.snapshot;
    }
    try {
      await chrome.storage.session.set({
        [SESSION_STORE_KEY]: { activeTabId, sessions: record } satisfies PersistedSessionState,
      });
    } catch {
      // Ignore quota/session storage failures.
    }
  }

  function getSession(tabId: number): TabSession {
    let session = sessions.get(tabId);
    if (!session) {
      session = { snapshot: createEmptySnapshot(tabId) };
      sessions.set(tabId, session);
    }
    return session;
  }

  async function ensureOffscreenDocument(): Promise<void> {
    if (!chrome.offscreen) return;
    const offscreenUrl = chrome.runtime.getURL(OFFSCREEN_URL);
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [offscreenUrl],
    });
    if (contexts.length > 0) return;

    if (!offscreenCreating) {
      offscreenCreating = chrome.offscreen
        .createDocument({
          url: OFFSCREEN_URL,
          reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK, chrome.offscreen.Reason.WORKERS],
          justification: 'Run local/on-device TTS inference and stream Web Audio playback.',
        })
        .finally(() => {
          offscreenCreating = null;
        });
    }
    await offscreenCreating;
  }

  function schedulePersistSessionState(): void {
    if (!chrome.storage?.session) return;
    if (persistTimer !== null) return;
    persistTimer = setTimeout(() => {
      persistTimer = null;
      void persistSessionState();
    }, 350);
  }

  async function broadcastState(tabId: number): Promise<void> {
    schedulePersistSessionState();
    const { snapshot } = getSession(tabId);
    const contentMsg: RuntimeMessage = {
      type: 'STATE_UPDATED',
      snapshot: toContentSnapshot(snapshot),
    };
    const fullMsg: RuntimeMessage = { type: 'STATE_UPDATED', snapshot };
    chrome.tabs.sendMessage(tabId, contentMsg).catch(() => {});
    chrome.runtime.sendMessage(fullMsg).catch(() => {});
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
  ): Promise<void> {
    clearPendingReroute();
    const session = getSession(tabId);
    const settings = await loadSettings();
    const { chunks, skippedBlockIds } = session.snapshot;

    if (chunks.length === 0) {
      session.snapshot = {
        ...session.snapshot,
        routingMode: settings.routingMode,
        status: 'error',
        errorMessage: '当前页面未提取到可朗读的正文内容。',
      };
      await broadcastState(tabId);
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
    await broadcastState(tabId);

    await ensureOffscreenDocument();
    await chrome.runtime.sendMessage({
      type: 'OFFSCREEN_PLAY',
      tabId,
      chunks,
      startIndex: clampedIndex,
      settings,
      skippedBlockIds,
    } satisfies RuntimeMessage);
  }

  async function extractAndStart(tabId: number, startBlockId?: string): Promise<void> {
    const session = getSession(tabId);
    const settings = await loadSettings();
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
      const response = (await chrome.tabs.sendMessage(tabId, {
        type: 'EXTRACT_PAGE',
      } satisfies RuntimeMessage)) as
        | { ok: boolean; document?: ReadableDocument; error?: string }
        | undefined;

      if (!response?.ok || !response.document) {
        throw new Error(response?.error || '页面正文提取失败');
      }

      const chunks = buildSpeechChunks(response.document.blocks, settings.codeBlockPolicy);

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
        await refineTabDocument(tabId, { restartPlayback: false });
      }

      const activeChunks = session.snapshot.chunks;
      const startIndex = startBlockId
        ? Math.max(0, activeChunks.findIndex((c) => c.blockId === startBlockId))
        : 0;

      await startPlaybackFromIndex(tabId, startIndex);
    } catch (err) {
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
      } satisfies RuntimeMessage)) as
        | { ok: boolean; result?: RefinementResult; error?: string }
        | undefined;
      if (!res?.ok || !res.result) {
        throw new Error(res?.error || 'Chrome 内置 AI 精筛失败');
      }
      return res.result;
    }

    return refineDocumentBlocks(doc, config, { onProgress });
  }

  async function applyRefinementResult(
    tabId: number,
    result: RefinementResult,
    options: { restartPlayback: boolean },
  ): Promise<void> {
    const session = getSession(tabId);
    const doc = session.snapshot.document;
    if (!doc) return;
    const settings = await loadSettings();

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
    );

    const summaryParts: string[] = [];
    if (result.skippedCount > 0) summaryParts.push(`跳过 ${result.skippedCount} 段噪音`);
    if (result.rewrittenCount > 0) summaryParts.push(`口语化 ${result.rewrittenCount} 段代码/表格`);
    const summaryText =
      summaryParts.length > 0
        ? `AI 精筛完成：${summaryParts.join('，')}`
        : 'AI 精筛完成：正文很干净，未发现明显广告噪音';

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
      { kind: 'success', text: summaryText, expiresAt: Date.now() + 4000 },
    );
    await broadcastState(tabId);

    const isLive =
      session.snapshot.status === 'playing' || session.snapshot.status === 'loading';
    if (options.restartPlayback && isLive) {
      await startPlaybackFromIndex(tabId, nextChunkIdx, session.snapshot.notice);
    }
  }

  async function refineTabDocument(
    tabId: number,
    options: { restartPlayback: boolean },
  ): Promise<{ ok: boolean; error?: string }> {
    const session = getSession(tabId);
    const doc = session.snapshot.document;
    if (!doc || doc.blocks.length === 0) {
      return { ok: false, error: '当前页面尚未提取正文，请先提取再精筛。' };
    }

    const settings = await loadSettings();
    session.snapshot = withNotice(
      {
        ...session.snapshot,
        refinementStatus: 'refining',
      },
      { kind: 'progress', text: '正在用 AI 精筛正文…', progress: 0.1 },
    );
    await broadcastState(tabId);

    try {
      const result = await runLlmRefinement(doc, settings.llm, (p) => {
        session.snapshot = withNotice(session.snapshot, {
          kind: 'progress',
          text:
            p.stageLabel ||
            `正在用 AI 精筛正文 (${Math.min(p.completedBatches + 1, p.totalBatches)}/${p.totalBatches})…`,
          progress: p.fraction,
        });
        void broadcastState(tabId);
      });

      await applyRefinementResult(tabId, result, options);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      session.snapshot = withNotice(
        {
          ...session.snapshot,
          refinementStatus: 'error',
        },
        { kind: 'warning', text: `AI 精筛未完成：${msg}` },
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

  // Toolbar icon click directly opens/toggles the Chrome Side Panel (D-9).
  void chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true }).catch(() => {});

  chrome.tabs.onRemoved.addListener((tabId) => {
    sessions.delete(tabId);
    if (activeTabId === tabId) {
      activeTabId = null;
      chrome.runtime.sendMessage({ type: 'OFFSCREEN_STOP' } satisfies RuntimeMessage).catch(() => {});
    }
  });

  chrome.runtime.onMessage.addListener((rawMessage: RuntimeMessage, sender, sendResponse) => {
    if (rawMessage.type === 'STATE_UPDATED') {
      return false;
    }

    // Mirror live model download progress into the active tab's notice banner so
    // both Side Panel and Floating Player reflect progress & clear automatically when ready.
    if (rawMessage.type === 'MODEL_STATUS_UPDATED') {
      void (async () => {
        await hydrateFromSessionStorage();
        if (activeTabId === null) return;
        const session = getSession(activeTabId);
        const updated = applyModelStatusToSnapshot(session.snapshot, rawMessage.statuses);
        if (updated) {
          session.snapshot = updated;
          await broadcastState(activeTabId);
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
      sendResponse({ ok: false, error: '无法获取当前标签页，无法打开侧边栏。' });
      return false;
    }

    const handle = async (): Promise<unknown> => {
      await hydrateFromSessionStorage();
      switch (rawMessage.type) {
        case 'GET_STATE': {
          const tabId = await resolveTargetTabId(sender, rawMessage.tabId);
          const settings = await loadSettings();
          const snapshot =
            tabId !== null
              ? { ...getSession(tabId).snapshot, routingMode: settings.routingMode }
              : createEmptySnapshot(null, settings.routingMode);
          return { snapshot, settings };
        }

        case 'START_READING': {
          const tabId = await resolveTargetTabId(sender);
          if (tabId === null) return { ok: false };
          await extractAndStart(tabId, rawMessage.startBlockId);
          return { ok: true };
        }

        case 'PAUSE_READING': {
          clearPendingReroute();
          const tabId = await resolveTargetTabId(sender);
          if (tabId === null) return { ok: false };
          const session = getSession(tabId);
          session.snapshot = { ...session.snapshot, status: 'paused' };
          await chrome.runtime.sendMessage({ type: 'OFFSCREEN_PAUSE' } satisfies RuntimeMessage).catch(() => {});
          await broadcastState(tabId);
          return { ok: true };
        }

        case 'RESUME_READING': {
          const tabId = await resolveTargetTabId(sender);
          if (tabId === null) return { ok: false };
          const session = getSession(tabId);
          const needsReroute =
            session.snapshot.routingMode !== 'auto' &&
            session.snapshot.activeEngine !== null &&
            session.snapshot.activeEngine !== session.snapshot.routingMode;
          if (session.snapshot.status === 'paused' && !needsReroute) {
            session.snapshot = { ...session.snapshot, status: 'playing' };
            await chrome.runtime.sendMessage({ type: 'OFFSCREEN_RESUME' } satisfies RuntimeMessage).catch(() => {});
            await broadcastState(tabId);
          } else {
            await startPlaybackFromIndex(tabId, session.snapshot.currentChunkIndex);
          }
          return { ok: true };
        }

        case 'STOP_READING': {
          clearPendingReroute();
          const tabId = await resolveTargetTabId(sender);
          if (tabId === null) return { ok: false };
          const session = getSession(tabId);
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
          const session = getSession(tabId);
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
          const session = getSession(tabId);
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
          const session = getSession(tabId);
          const existing = new Set(session.snapshot.skippedBlockIds);
          if (existing.has(rawMessage.blockId)) {
            existing.delete(rawMessage.blockId);
          } else {
            existing.add(rawMessage.blockId);
          }
          session.snapshot = { ...session.snapshot, skippedBlockIds: Array.from(existing) };
          await broadcastState(tabId);
          return { ok: true };
        }

        case 'SET_PLAYBACK_RATE': {
          const settings = await saveSettings({ playbackRate: rawMessage.rate });
          await chrome.runtime
            .sendMessage({ type: 'OFFSCREEN_SET_RATE', rate: settings.playbackRate } satisfies RuntimeMessage)
            .catch(() => {});
          return { ok: true, settings };
        }

        case 'UPDATE_SETTINGS': {
          const prev = await loadSettings();
          const settings: WebReaderSettings = await saveSettings(rawMessage.patch);
          const tabId = await resolveTargetTabId(sender);
          if (tabId !== null) {
            const session = getSession(tabId);
            const routingChanged = prev.routingMode !== settings.routingMode;
            const chunksChanged =
              prev.codeBlockPolicy !== settings.codeBlockPolicy && Boolean(session.snapshot.document);

            if (routingChanged) {
              session.snapshot = {
                ...session.snapshot,
                routingMode: settings.routingMode,
              };
            }

            // Re-chunk if code-block policy changed on an active document.
            if (chunksChanged && session.snapshot.document) {
              session.snapshot = {
                ...session.snapshot,
                chunks: buildSpeechChunks(
                  session.snapshot.document.blocks,
                  settings.codeBlockPolicy,
                  session.snapshot.refinements,
                ),
              };
            }

            // If playback is currently active and the user switched mode/engine/voice,
            // debounce rapid clicks (260ms) so fast toggling doesn't pile up heavy generations,
            // while showing immediate switching feedback.
            const engineChanged = didEngineConfigChange(prev, settings);
            const isLivePlayback =
              session.snapshot.status === 'playing' || session.snapshot.status === 'loading';
            if (isLivePlayback && engineChanged) {
              const switchNotice = createSwitchingNotice(settings.routingMode, settings);
              session.snapshot = withNotice(session.snapshot, switchNotice);
              await broadcastState(tabId);

              clearPendingReroute();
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
                      text: '云端 TTS 已配置完成，点击朗读即可生效',
                      expiresAt: Date.now() + 2600,
                    }
                  : null,
              );
              noticeCleared = true;
            }

            if (routingChanged || chunksChanged || noticeCleared) {
              await broadcastState(tabId);
            }
          }
          return { ok: true, settings };
        }

        case 'TEST_SIDECAR': {
          return testSidecarConnection(rawMessage.config);
        }

        case 'TEST_CLOUD_TTS': {
          const result = await testCloudTtsConnection(rawMessage.config);
          return { ok: result.ok, message: result.message, latencyMs: result.latencyMs };
        }

        case 'TEST_LLM': {
          if (rawMessage.config.provider === 'chrome-ai') {
            await ensureOffscreenDocument();
            return chrome.runtime.sendMessage({
              type: 'OFFSCREEN_TEST_LLM',
              config: rawMessage.config,
            } satisfies RuntimeMessage);
          }
          return testLlmConnection(rawMessage.config);
        }

        case 'REFINE_CONTENT': {
          const tabId = await resolveTargetTabId(sender);
          if (tabId === null) return { ok: false, error: '未找到活动标签页' };
          return refineTabDocument(tabId, { restartPlayback: true });
        }

        case 'APPLY_REFINEMENT': {
          const tabId = await resolveTargetTabId(sender);
          if (tabId === null) return { ok: false, error: '未找到活动标签页' };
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
          const session = getSession(tabId);
          const doc = session.snapshot.document;
          if (!doc) return { ok: false };
          const settings = await loadSettings();
          const aiSkipped = new Set(
            Object.values(session.snapshot.refinements)
              .filter((r) => r.action === 'skip')
              .map((r) => r.blockId),
          );
          const keptSkipped = session.snapshot.skippedBlockIds.filter((id) => !aiSkipped.has(id));
          const restoredChunks = buildSpeechChunks(doc.blocks, settings.codeBlockPolicy);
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
            { kind: 'info', text: '已还原为原始提取正文', expiresAt: Date.now() + 2500 },
          );
          await broadcastState(tabId);
          if (session.snapshot.status === 'playing' || session.snapshot.status === 'loading') {
            await startPlaybackFromIndex(tabId, nextIdx, session.snapshot.notice);
          }
          return { ok: true };
        }

        case 'GET_MODEL_STATUSES': {
          const settings = await loadSettings();
          await ensureOffscreenDocument();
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
          activeTabId = targetTabId;
          const session = getSession(targetTabId);
          session.snapshot = applyProgressTransition(session.snapshot, rawMessage);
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
