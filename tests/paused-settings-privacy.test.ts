import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyCloudTtsPreset, CLOUD_TTS_PRESETS } from '../src/shared/catalog';
import { DEFAULT_CLOUD_TTS_CONFIG, DEFAULT_SETTINGS, STORAGE_KEY } from '../src/shared/storage';
import type {
  ReadableDocument,
  RuntimeMessage,
  SpeechChunk,
  WebReaderSettings,
} from '../src/shared/types';
import { StreamingAudioQueue, type QueueProgressEvent } from '../src/tts/audio-queue';
import { CloudTtsProvider } from '../src/tts/cloud-tts-provider';
import { TtsRouter, type TtsProvider } from '../src/tts/provider';

type RuntimeMessageListener = (
  message: RuntimeMessage,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void,
) => boolean | void;

interface Harness {
  send: (message: RuntimeMessage) => Promise<unknown>;
  cloudFetchSpy: ReturnType<typeof vi.fn>;
  localSpokenChunks: string[];
  offscreenMessages: RuntimeMessage[];
  finishCurrentAudio: () => void;
  getPlaybackCount: () => number;
  cleanup: () => void;
}

const SAMPLE_DOC: ReadableDocument = {
  title: 'Private Article',
  url: 'https://example.com/private',
  blocks: [
    { id: 'b-1', tag: 'p', text: '第一段私密正文内容。', isCode: false },
    { id: 'b-2', tag: 'p', text: '第二段私密正文内容。', isCode: false },
    { id: 'b-3', tag: 'p', text: '第三段私密正文内容。', isCode: false },
    { id: 'b-4', tag: 'p', text: '第四段私密正文内容。', isCode: false },
  ],
};

async function createBackgroundOffscreenHarness(
  initialSettings: WebReaderSettings,
): Promise<Harness> {
  vi.resetModules();

  const localStore: Record<string, unknown> = { [STORAGE_KEY]: initialSettings };
  const sessionStore: Record<string, unknown> = {};
  const storageListeners: Array<
    (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void
  > = [];
  const runtimeListeners: RuntimeMessageListener[] = [];

  let offscreenSettings: WebReaderSettings = initialSettings;
  let offscreenTabId = -1;
  let offscreenRunId = 0;
  let offscreenOpen = false;
  let playAudioStartCount = 0;
  let currentAudioRelease: (() => void) | null = null;
  const offscreenMessages: RuntimeMessage[] = [];
  const localSpokenChunks: string[] = [];

  const cloudFetchSpy = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
    const wavBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00]);
    const b64 = btoa(String.fromCharCode(...wavBytes));
    return new Response(JSON.stringify({ output: { audio: { data: b64 } } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as unknown as typeof fetch;

  const cloudProvider = new CloudTtsProvider(() => offscreenSettings.cloudTts, cloudFetchSpy);
  const webSpeechProvider: TtsProvider = {
    id: 'web-speech',
    label: '系统语音',
    mode: 'direct',
    isReady: async () => true,
    speakDirect: async (chunk: SpeechChunk, opts) => {
      localSpokenChunks.push(chunk.text);
      await new Promise<void>((resolve) => {
        if (opts.signal.aborted) {
          resolve();
          return;
        }
        const onAbort = () => resolve();
        opts.signal.addEventListener('abort', onAbort, { once: true });
        setTimeout(() => {
          opts.signal.removeEventListener('abort', onAbort);
          resolve();
        }, 5);
      });
      return { kind: 'direct' };
    },
  };

  let dispatchToBackground: (msg: RuntimeMessage) => Promise<unknown>;

  const router = new TtsRouter([cloudProvider, webSpeechProvider]);
  const queue = new StreamingAudioQueue(
    router,
    (event: QueueProgressEvent) => {
      if (offscreenTabId < 0) return;
      void dispatchToBackground({
        type: 'OFFSCREEN_PROGRESS',
        tabId: offscreenTabId,
        runId: offscreenRunId,
        chunkIndex: event.chunkIndex,
        blockId: event.blockId,
        activeEngine: event.activeEngine,
        activeBackend: event.activeEngine === 'cloud-tts' ? '阿里云百炼' : null,
        status: event.status,
        noticeMessage: event.noticeMessage ?? null,
        errorMessage: event.errorMessage ?? null,
      });
    },
    async (_payload, signal, onStarted) => {
      playAudioStartCount += 1;
      onStarted();
      await new Promise<void>((resolve, reject) => {
        if (signal.aborted) {
          reject(new DOMException('Aborted', 'AbortError'));
          return;
        }
        const onAbort = () => {
          currentAudioRelease = null;
          reject(new DOMException('Aborted', 'AbortError'));
        };
        signal.addEventListener('abort', onAbort, { once: true });
        currentAudioRelease = () => {
          signal.removeEventListener('abort', onAbort);
          currentAudioRelease = null;
          resolve();
        };
      });
    },
  );

  // Mirror `entrypoints/offscreen/main.ts` message handling.
  const handleOffscreenMessage = (message: RuntimeMessage): unknown => {
    offscreenMessages.push(message);
    switch (message.type) {
      case 'OFFSCREEN_PLAY':
        offscreenTabId = message.tabId;
        offscreenRunId = message.runId ?? offscreenRunId + 1;
        offscreenSettings = message.settings;
        void queue
          .play(message.chunks, message.startIndex, message.settings, new Set(message.skippedBlockIds))
          .catch(() => {});
        return { ok: true };
      case 'OFFSCREEN_PAUSE':
        queue.pause();
        return { ok: true };
      case 'OFFSCREEN_RESUME': {
        const tabMatches =
          typeof message.tabId !== 'number' || message.tabId === offscreenTabId;
        const runMatches =
          typeof message.runId !== 'number' || message.runId === offscreenRunId;
        const resumed = tabMatches && runMatches ? Boolean(queue.resume()) : false;
        return { ok: true, resumed };
      }
      case 'OFFSCREEN_STOP':
        offscreenTabId = -1;
        offscreenRunId += 1;
        if (message.settings) {
          offscreenSettings = message.settings;
        }
        queue.stop();
        return { ok: true };
      case 'OFFSCREEN_GET_SYSTEM_THEME':
        return { theme: 'light' };
      default:
        return undefined;
    }
  };

  dispatchToBackground = (message: RuntimeMessage) =>
    new Promise((resolve) => {
      let responded = false;
      const done = (val?: unknown) => {
        if (responded) return;
        responded = true;
        resolve(val);
      };
      for (const listener of runtimeListeners) {
        const asyncRes = listener(message, {} as chrome.runtime.MessageSender, done);
        if (asyncRes === true) return;
      }
      done(undefined);
    });

  const chromeMock = {
    runtime: {
      getURL: (p: string) => `chrome-extension://test${p}`,
      getContexts: async ({ contextTypes }: { contextTypes: string[] }) => {
        if (contextTypes.includes('OFFSCREEN_DOCUMENT')) {
          return offscreenOpen ? [{ documentUrl: 'chrome-extension://test/offscreen.html' }] : [];
        }
        return [];
      },
      onStartup: { addListener: () => {} },
      onInstalled: { addListener: () => {} },
      onMessage: {
        addListener: (fn: RuntimeMessageListener) => runtimeListeners.push(fn),
        removeListener: (fn: RuntimeMessageListener) => {
          const idx = runtimeListeners.indexOf(fn);
          if (idx >= 0) runtimeListeners.splice(idx, 1);
        },
      },
      sendMessage: async (message: RuntimeMessage) => {
        if (message.type.startsWith('OFFSCREEN_')) {
          return handleOffscreenMessage(message);
        }
        return undefined;
      },
    },
    storage: {
      local: {
        get: async (key: string) => ({ [key]: localStore[key] }),
        set: async (items: Record<string, unknown>) => {
          const changes: Record<string, chrome.storage.StorageChange> = {};
          for (const [k, v] of Object.entries(items)) {
            changes[k] = { oldValue: localStore[k], newValue: v };
            localStore[k] = v;
          }
          for (const fn of storageListeners) fn(changes, 'local');
        },
      },
      session: {
        get: async (key: string) => ({ [key]: sessionStore[key] }),
        set: async (items: Record<string, unknown>) => {
          Object.assign(sessionStore, items);
        },
        remove: async (key: string) => {
          delete sessionStore[key];
        },
      },
      onChanged: {
        addListener: (
          fn: (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void,
        ) => storageListeners.push(fn),
      },
    },
    offscreen: {
      Reason: {
        AUDIO_PLAYBACK: 'AUDIO_PLAYBACK',
        WORKERS: 'WORKERS',
        MATCH_MEDIA: 'MATCH_MEDIA',
      },
      createDocument: async () => {
        offscreenOpen = true;
      },
      closeDocument: async () => {
        offscreenOpen = false;
      },
    },
    tabs: {
      query: async () => [{ id: 1, windowId: 1 }],
      get: async (tabId: number) => ({ id: tabId, windowId: 1 }),
      sendMessage: async (_tabId: number, message: RuntimeMessage | { type: 'PING_READER' }) => {
        if (message.type === 'PING_READER') return { ok: true };
        if (message.type === 'EXTRACT_PAGE') return { ok: true, document: SAMPLE_DOC };
        return { ok: true };
      },
      onRemoved: { addListener: () => {} },
    },
    scripting: { executeScript: async () => {} },
    action: { setIcon: async () => {} },
    sidePanel: { setPanelBehavior: async () => {} },
  };

  vi.stubGlobal('chrome', chromeMock);
  vi.stubGlobal('defineBackground', (init: () => void) => init);

  const bgModule = await import('../entrypoints/background');
  const initBackground = bgModule.default as unknown as () => void;
  initBackground();

  // Let startup theme sync settle.
  await new Promise((r) => setTimeout(r, 10));

  return {
    send: dispatchToBackground,
    cloudFetchSpy: cloudFetchSpy as unknown as ReturnType<typeof vi.fn>,
    localSpokenChunks,
    offscreenMessages,
    finishCurrentAudio: () => {
      currentAudioRelease?.();
    },
    getPlaybackCount: () => playAudioStartCount,
    cleanup: () => {
      queue.stop();
      vi.unstubAllGlobals();
    },
  };
}

async function waitFor(predicate: () => boolean, timeoutMs = 1000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out waiting for condition');
    }
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe('paused settings privacy regression', () => {
  let activeHarness: Harness | null = null;

  afterEach(() => {
    activeHarness?.cleanup();
    activeHarness = null;
  });

  const cloudSettings: WebReaderSettings = {
    ...DEFAULT_SETTINGS,
    routingMode: 'cloud-tts',
    sidecar: { ...DEFAULT_SETTINGS.sidecar, enabled: false },
    cloudTts: {
      ...DEFAULT_CLOUD_TTS_CONFIG,
      apiKey: 'sk-secret-key',
    },
  };

  it('never sends article text to Cloud TTS after pausing, switching to auto, and resuming', async () => {
    activeHarness = await createBackgroundOffscreenHarness(cloudSettings);

    await activeHarness.send({ type: 'START_READING' });
    await waitFor(() => activeHarness!.getPlaybackCount() >= 1);

    // Pause reading while on Cloud TTS, then settle any in-flight work before changing settings.
    await activeHarness.send({ type: 'PAUSE_READING' });
    await new Promise((r) => setTimeout(r, 30));
    const cloudCallsAtPause = activeHarness.cloudFetchSpy.mock.calls.length;

    // Switch to Smart Auto while paused.
    await activeHarness.send({ type: 'UPDATE_SETTINGS', patch: { routingMode: 'auto' } });

    // Resume reading: must restart on local engine and NEVER hit Cloud TTS again.
    await activeHarness.send({ type: 'RESUME_READING' });
    // Release any audio if an old run had remained alive so subsequent chunks would run.
    activeHarness.finishCurrentAudio();
    await waitFor(() => activeHarness!.localSpokenChunks.length >= 2);

    expect(activeHarness.cloudFetchSpy.mock.calls.length).toBe(cloudCallsAtPause);
    expect(activeHarness.localSpokenChunks[0]).toBe(SAMPLE_DOC.blocks[0]!.text);
  });

  it('never sends article text to Cloud TTS after pausing, clearing the API key, and resuming', async () => {
    activeHarness = await createBackgroundOffscreenHarness(cloudSettings);

    await activeHarness.send({ type: 'START_READING' });
    await waitFor(() => activeHarness!.getPlaybackCount() >= 1);

    await activeHarness.send({ type: 'PAUSE_READING' });
    await new Promise((r) => setTimeout(r, 30));
    const cloudCallsAtPause = activeHarness.cloudFetchSpy.mock.calls.length;

    // Clear API key while paused.
    await activeHarness.send({
      type: 'UPDATE_SETTINGS',
      patch: { cloudTts: { ...cloudSettings.cloudTts, apiKey: '' } },
    });

    // Resume reading: must detect cleared key, fall back to local System Voice, and make 0 cloud calls.
    await activeHarness.send({ type: 'RESUME_READING' });
    activeHarness.finishCurrentAudio();
    await waitFor(() => activeHarness!.localSpokenChunks.length >= 2);

    expect(activeHarness.cloudFetchSpy.mock.calls.length).toBe(cloudCallsAtPause);
  });

  it('never sends article text to the previous Cloud TTS provider after pausing, switching provider preset (clearing key), and resuming', async () => {
    activeHarness = await createBackgroundOffscreenHarness(cloudSettings);

    await activeHarness.send({ type: 'START_READING' });
    await waitFor(() => activeHarness!.getPlaybackCount() >= 1);

    await activeHarness.send({ type: 'PAUSE_READING' });
    await new Promise((r) => setTimeout(r, 30));
    const cloudCallsAtPause = activeHarness.cloudFetchSpy.mock.calls.length;

    const siliconflow = CLOUD_TTS_PRESETS.find((p) => p.id === 'siliconflow')!;
    const switchedCloud = applyCloudTtsPreset(cloudSettings.cloudTts, siliconflow);
    expect(switchedCloud.apiKey).toBe('');

    await activeHarness.send({
      type: 'UPDATE_SETTINGS',
      patch: { cloudTts: switchedCloud },
    });

    await activeHarness.send({ type: 'RESUME_READING' });
    activeHarness.finishCurrentAudio();
    await waitFor(() => activeHarness!.localSpokenChunks.length >= 2);

    expect(activeHarness.cloudFetchSpy.mock.calls.length).toBe(cloudCallsAtPause);
  });

  it('stops Cloud TTS immediately if user switches to auto while playing and pauses during the debounce window', async () => {
    activeHarness = await createBackgroundOffscreenHarness(cloudSettings);

    await activeHarness.send({ type: 'START_READING' });
    await waitFor(() => activeHarness!.getPlaybackCount() >= 1);

    // Switch to auto while actively playing, then pause within the 260ms debounce window.
    await activeHarness.send({ type: 'UPDATE_SETTINGS', patch: { routingMode: 'auto' } });
    await activeHarness.send({ type: 'PAUSE_READING' });
    await new Promise((r) => setTimeout(r, 30));
    const cloudCallsAfterPause = activeHarness.cloudFetchSpy.mock.calls.length;

    await activeHarness.send({ type: 'RESUME_READING' });
    activeHarness.finishCurrentAudio();
    await waitFor(() => activeHarness!.localSpokenChunks.length >= 2);

    expect(activeHarness.cloudFetchSpy.mock.calls.length).toBe(cloudCallsAfterPause);
  });

  it('keeps seamless in-place resume when only non-engine settings (e.g. theme) change while paused', async () => {
    activeHarness = await createBackgroundOffscreenHarness(cloudSettings);

    await activeHarness.send({ type: 'START_READING' });
    await waitFor(() => activeHarness!.getPlaybackCount() >= 1);

    await activeHarness.send({ type: 'PAUSE_READING' });
    await activeHarness.send({ type: 'UPDATE_SETTINGS', patch: { theme: 'dark' } });

    const playsBeforeResume = activeHarness.offscreenMessages.filter(
      (m) => m.type === 'OFFSCREEN_PLAY',
    ).length;

    await activeHarness.send({ type: 'RESUME_READING' });

    const playsAfterResume = activeHarness.offscreenMessages.filter(
      (m) => m.type === 'OFFSCREEN_PLAY',
    ).length;
    const resumesAfter = activeHarness.offscreenMessages.filter(
      (m) => m.type === 'OFFSCREEN_RESUME',
    ).length;

    expect(playsAfterResume).toBe(playsBeforeResume);
    expect(resumesAfter).toBe(1);
  });
});
