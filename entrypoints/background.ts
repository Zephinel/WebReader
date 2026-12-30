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

  async function broadcastState(tabId: number): Promise<void> {
    await persistSessionState();
    const { snapshot } = getSession(tabId);
    const msg: RuntimeMessage = { type: 'STATE_UPDATED', snapshot };
    chrome.tabs.sendMessage(tabId, msg).catch(() => {});
    chrome.runtime.sendMessage(msg).catch(() => {});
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
        currentChunkIndex: 0,
        currentBlockId: chunks[0]?.blockId ?? null,
      };

      const startIndex = startBlockId
        ? Math.max(0, chunks.findIndex((c) => c.blockId === startBlockId))
        : 0;

      await startPlaybackFromIndex(tabId, startIndex, null);
    } catch (err) {
      session.snapshot = {
        ...session.snapshot,
        status: 'error',
        errorMessage: err instanceof Error ? err.message : String(err),
      };
      await broadcastState(tabId);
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

  // Toolbar icon click triggers extraction and starts reading on the active tab (D-2, D-5).
  chrome.action.onClicked.addListener((tab) => {
    if (typeof tab.id !== 'number') return;
    void extractAndStart(tab.id);
  });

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
          if (session.snapshot.status === 'paused') {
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
                chunks: buildSpeechChunks(session.snapshot.document.blocks, settings.codeBlockPolicy),
              };
            }

            // If playback is currently active and the user switched mode/engine/voice,
            // debounce rapid clicks (260ms) so fast toggling doesn't pile up heavy generations,
            // while showing immediate switching feedback.
            const isLivePlayback =
              session.snapshot.status === 'playing' || session.snapshot.status === 'loading';
            if (isLivePlayback && didEngineConfigChange(prev, settings)) {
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

            if (routingChanged || chunksChanged) {
              await broadcastState(tabId);
            }
          }
          return { ok: true, settings };
        }

        case 'TEST_SIDECAR': {
          return testSidecarConnection(rawMessage.config);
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
