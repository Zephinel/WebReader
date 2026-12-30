import { DEFAULT_SETTINGS } from '../../src/shared/storage';
import type { RuntimeMessage, WebReaderSettings } from '../../src/shared/types';
import { StreamingAudioQueue } from '../../src/tts/audio-queue';
import { OpenAiSidecarProvider } from '../../src/tts/openai-sidecar-provider';
import { TtsRouter } from '../../src/tts/provider';
import { WebSpeechProvider } from '../../src/tts/web-speech-provider';

let currentSettings: WebReaderSettings = DEFAULT_SETTINGS;
let currentTabId = -1;

const sidecarProvider = new OpenAiSidecarProvider(() => currentSettings.sidecar);
const webSpeechProvider = new WebSpeechProvider();

// Phase 2 will register `mili-tts` (WASM) and `kokoro` (WebGPU/WASM) providers here.
const router = new TtsRouter([sidecarProvider, webSpeechProvider]);

const queue = new StreamingAudioQueue(router, (event) => {
  if (currentTabId < 0) return;
  const msg: RuntimeMessage = {
    type: 'OFFSCREEN_PROGRESS',
    tabId: currentTabId,
    chunkIndex: event.chunkIndex,
    blockId: event.blockId,
    activeEngine: event.activeEngine,
    status: event.status,
    noticeMessage: event.noticeMessage ?? null,
    errorMessage: event.errorMessage ?? null,
  };
  chrome.runtime.sendMessage(msg).catch(() => {});
});

chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
  switch (message.type) {
    case 'OFFSCREEN_PLAY': {
      currentTabId = message.tabId;
      currentSettings = message.settings;
      sidecarProvider.invalidateHealth();
      void queue.play(
        message.chunks,
        message.startIndex,
        message.settings,
        new Set(message.skippedBlockIds),
      );
      sendResponse({ ok: true });
      return false;
    }
    case 'OFFSCREEN_PAUSE': {
      queue.pause();
      sendResponse({ ok: true });
      return false;
    }
    case 'OFFSCREEN_RESUME': {
      queue.resume();
      sendResponse({ ok: true });
      return false;
    }
    case 'OFFSCREEN_STOP': {
      queue.stop();
      sendResponse({ ok: true });
      return false;
    }
    case 'OFFSCREEN_SET_RATE': {
      queue.setRate(message.rate);
      sendResponse({ ok: true });
      return false;
    }
    default:
      return false;
  }
});
