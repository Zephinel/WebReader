import { DEFAULT_SETTINGS } from '../../src/shared/storage';
import type {
  LocalModelId,
  LocalModelStatusMap,
  RuntimeMessage,
  TtsProviderId,
  WebReaderSettings,
} from '../../src/shared/types';
import { StreamingAudioQueue } from '../../src/tts/audio-queue';
import { KokoroBrowserProvider } from '../../src/tts/kokoro-browser-provider';
import { MiliTtsProvider } from '../../src/tts/mili-tts-provider';
import { OpenAiSidecarProvider } from '../../src/tts/openai-sidecar-provider';
import { TtsRouter, type TtsProvider } from '../../src/tts/provider';
import { WebSpeechProvider } from '../../src/tts/web-speech-provider';

let currentSettings: WebReaderSettings = DEFAULT_SETTINGS;
let currentTabId = -1;
let lastKokoroBackend: string | undefined;

const sidecarProvider = new OpenAiSidecarProvider(() => currentSettings.sidecar);
const miliProvider = new MiliTtsProvider(() => currentSettings.localModels);
const kokoroProvider = new KokoroBrowserProvider(() => currentSettings.localModels);
const webSpeechProvider = new WebSpeechProvider();

async function collectModelStatuses(): Promise<LocalModelStatusMap> {
  const [mili, kokoro] = await Promise.all([
    miliProvider.getModelStatus(),
    kokoroProvider.getModelStatus(),
  ]);
  if (kokoro.backend) {
    lastKokoroBackend = kokoro.backend;
  }
  return {
    'mili-tts': mili,
    kokoro,
  };
}

function broadcastModelStatuses(statuses: LocalModelStatusMap): void {
  chrome.runtime
    .sendMessage({
      type: 'MODEL_STATUS_UPDATED',
      statuses,
    } satisfies RuntimeMessage)
    .catch(() => {});
}

async function runModelDownload(modelId: LocalModelId): Promise<LocalModelStatusMap> {
  const target = modelId === 'mili-tts' ? miliProvider : kokoroProvider;
  await target.downloadModel(() => {
    void collectModelStatuses().then(broadcastModelStatuses);
  });
  const finalStatuses = await collectModelStatuses();
  broadcastModelStatuses(finalStatuses);
  return finalStatuses;
}

function describeBackend(engine: TtsProviderId): string | null {
  switch (engine) {
    case 'mili-tts':
      return 'WASM';
    case 'kokoro':
      if (lastKokoroBackend === 'webgpu-fp32') return 'WebGPU';
      if (lastKokoroBackend === 'wasm-q8') return 'WASM';
      return currentSettings.localModels.kokoroDevice === 'wasm' ? 'WASM' : 'WebGPU';
    case 'sidecar': {
      const m = currentSettings.sidecar.model.toLowerCase();
      if (m.includes('kokoro')) return 'Kokoro-82M';
      if (m.includes('qwen3')) return 'Qwen3-TTS';
      return '本机';
    }
    case 'web-speech':
      return null;
  }
}

const router = new TtsRouter(
  [sidecarProvider, miliProvider, kokoroProvider, webSpeechProvider],
  {
    onAutoDownload: (provider: TtsProvider) => {
      if (provider.id === 'mili-tts' || provider.id === 'kokoro') {
        void runModelDownload(provider.id);
      }
    },
  },
);

const queue = new StreamingAudioQueue(router, (event) => {
  if (currentTabId < 0) return;
  const msg: RuntimeMessage = {
    type: 'OFFSCREEN_PROGRESS',
    tabId: currentTabId,
    chunkIndex: event.chunkIndex,
    blockId: event.blockId,
    activeEngine: event.activeEngine,
    activeBackend: describeBackend(event.activeEngine),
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
      void queue
        .play(
          message.chunks,
          message.startIndex,
          message.settings,
          new Set(message.skippedBlockIds),
        )
        .catch(() => {});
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
    case 'OFFSCREEN_GET_MODEL_STATUSES': {
      currentSettings = message.settings;
      void collectModelStatuses().then((statuses) => sendResponse({ ok: true, statuses }));
      return true;
    }
    case 'OFFSCREEN_DOWNLOAD_MODEL': {
      currentSettings = message.settings;
      void runModelDownload(message.modelId).then((statuses) =>
        sendResponse({ ok: true, statuses }),
      );
      return true;
    }
    case 'OFFSCREEN_CLEAR_MODEL_CACHE': {
      currentSettings = message.settings;
      void (async () => {
        if (message.modelId === 'all' || message.modelId === 'mili-tts') {
          await miliProvider.clearModelCache();
        }
        if (message.modelId === 'all' || message.modelId === 'kokoro') {
          await kokoroProvider.clearModelCache();
          lastKokoroBackend = undefined;
        }
        const statuses = await collectModelStatuses();
        broadcastModelStatuses(statuses);
        sendResponse({ ok: true, statuses });
      })();
      return true;
    }
    default:
      return false;
  }
});
