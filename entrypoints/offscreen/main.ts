import { getCloudPresetText, resolveCloudTtsPreset } from '../../src/shared/catalog';
import { getMessages, resolveUiLocale } from '../../src/shared/i18n';
import { DEFAULT_SETTINGS } from '../../src/shared/storage';
import { resolveTheme } from '../../src/shared/theme';
import type {
  LocalModelId,
  LocalModelStatusMap,
  RuntimeMessage,
  TtsProviderId,
  WebReaderSettings,
} from '../../src/shared/types';
import { StreamingAudioQueue } from '../../src/tts/audio-queue';
import { CloudTtsProvider } from '../../src/tts/cloud-tts-provider';
import { OpenAiSidecarProvider } from '../../src/tts/openai-sidecar-provider';
import { TtsRouter, type TtsProvider } from '../../src/tts/provider';
import { WebSpeechProvider } from '../../src/tts/web-speech-provider';
import {
  WorkerLocalTtsClient,
  WorkerLocalTtsProvider,
} from '../../src/tts/worker-local-provider';

let currentSettings: WebReaderSettings = DEFAULT_SETTINGS;
let currentTabId = -1;
let currentRunId = 0;
let lastKokoroBackend: string | undefined;

function broadcastModelStatuses(statuses: LocalModelStatusMap): void {
  if (statuses.kokoro.backend) {
    lastKokoroBackend = statuses.kokoro.backend;
  }
  chrome.runtime
    .sendMessage({
      type: 'MODEL_STATUS_UPDATED',
      statuses,
    } satisfies RuntimeMessage)
    .catch(() => {});
}

// Run all local WASM (`mili-tts`) and WebGPU/ONNX (`Kokoro`) inference inside a dedicated
// Module Web Worker so Side Panel UI (which shares Chrome's extension renderer thread) stays 60fps.
const workerClient = new WorkerLocalTtsClient(
  {
    miliJsUrl: chrome.runtime.getURL('/mili/mili_web.js'),
    miliWasmUrl: chrome.runtime.getURL('/mili/mili_web_bg.wasm'),
    ortBaseUrl: chrome.runtime.getURL('/ort/'),
  },
  currentSettings.localModels,
  (statuses) => broadcastModelStatuses(statuses),
);

const sidecarProvider = new OpenAiSidecarProvider(() => currentSettings.sidecar);
const cloudTtsProvider = new CloudTtsProvider(() => currentSettings.cloudTts);
const miliProvider = new WorkerLocalTtsProvider('mili-tts', '离线中文 (mili-tts)', workerClient);
const kokoroProvider = new WorkerLocalTtsProvider(
  'kokoro',
  '离线双语 (Kokoro)',
  workerClient,
);
const webSpeechProvider = new WebSpeechProvider();

async function runModelDownload(modelId: LocalModelId): Promise<LocalModelStatusMap> {
  const statuses = await workerClient.download(
    modelId,
    resolveUiLocale(currentSettings.language),
  );
  broadcastModelStatuses(statuses);
  return statuses;
}

function describeBackend(engine: TtsProviderId): string | null {
  const locale = resolveUiLocale(currentSettings.language);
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
      return getMessages(locale).common.localShort;
    }
    case 'cloud-tts': {
      const preset = resolveCloudTtsPreset(currentSettings.cloudTts);
      return getCloudPresetText(preset, locale).shortLabel;
    }
    case 'web-speech':
      return null;
  }
}

const router = new TtsRouter(
  [sidecarProvider, cloudTtsProvider, miliProvider, kokoroProvider, webSpeechProvider],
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
    runId: currentRunId,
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
      currentRunId = message.runId ?? currentRunId + 1;
      currentSettings = message.settings;
      sidecarProvider.invalidateHealth();
      if (workerClient.hasStarted()) {
        void workerClient.updateConfig(message.settings.localModels).catch(() => {});
      } else {
        // Store latest config synchronously without spawning the worker thread unless needed.
        void workerClient.updateConfig(message.settings.localModels);
      }

      // Release Kokoro's GPU session when explicitly switching to Sidecar, Cloud TTS, or mili-tts so
      // local GPU memory (Apple Silicon unified memory / Windows CUDA VRAM) isn't shared across runtimes.
      if (
        workerClient.hasStarted() &&
        (message.settings.routingMode === 'sidecar' ||
          message.settings.routingMode === 'cloud-tts' ||
          message.settings.routingMode === 'mili-tts' ||
          message.settings.routingMode === 'web-speech')
      ) {
        void workerClient.dispose('kokoro').catch(() => {});
      }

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
    case 'OFFSCREEN_GET_SYSTEM_THEME': {
      sendResponse({ theme: resolveTheme('system') });
      return false;
    }

    case 'OFFSCREEN_PAUSE': {
      queue.pause();
      sendResponse({ ok: true });
      return false;
    }
    case 'OFFSCREEN_RESUME': {
      const tabMatches =
        typeof message.tabId !== 'number' || message.tabId === currentTabId;
      const runMatches =
        typeof message.runId !== 'number' || message.runId === currentRunId;
      const resumed = tabMatches && runMatches ? queue.resume() : false;
      sendResponse({ ok: true, resumed });
      return false;
    }
    case 'OFFSCREEN_STOP': {
      currentTabId = -1;
      currentRunId += 1;
      if (message.settings) {
        currentSettings = message.settings;
      }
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
      void workerClient
        .updateConfig(message.settings.localModels)
        .then(() => workerClient.getStatuses())
        .then((statuses) => {
          if (statuses.kokoro.backend) lastKokoroBackend = statuses.kokoro.backend;
          sendResponse({ ok: true, statuses });
        })
        .catch(() => sendResponse({ ok: false }));
      return true;
    }
    case 'OFFSCREEN_DOWNLOAD_MODEL': {
      currentSettings = message.settings;
      void workerClient
        .updateConfig(message.settings.localModels)
        .then(() => runModelDownload(message.modelId))
        .then((statuses) => sendResponse({ ok: true, statuses }))
        .catch(() => sendResponse({ ok: false }));
      return true;
    }
    case 'OFFSCREEN_CLEAR_MODEL_CACHE': {
      currentSettings = message.settings;
      void (async () => {
        await workerClient.updateConfig(message.settings.localModels);
        const statuses = await workerClient.clearCache(message.modelId);
        if (message.modelId === 'all' || message.modelId === 'kokoro') {
          lastKokoroBackend = undefined;
        }
        broadcastModelStatuses(statuses);
        sendResponse({ ok: true, statuses });
      })().catch(() => sendResponse({ ok: false }));
      return true;
    }
    case 'OFFSCREEN_REFINE_CONTENT': {
      const locale = message.locale ?? resolveUiLocale(currentSettings.language);
      void import('../../src/extractor/llm-refiner')
        .then(({ refineDocumentBlocks }) =>
          refineDocumentBlocks(message.document, message.config, { locale }),
        )
        .then((result) => sendResponse({ ok: true, result }))
        .catch((err) =>
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          }),
        );
      return true;
    }
    case 'OFFSCREEN_TEST_LLM': {
      const locale = message.locale ?? resolveUiLocale(currentSettings.language);
      void import('../../src/extractor/llm-refiner')
        .then(({ testLlmConnection }) => testLlmConnection(message.config, undefined, locale))
        .then((result) => sendResponse(result))
        .catch((err) =>
          sendResponse({
            ok: false,
            message: err instanceof Error ? err.message : String(err),
            latencyMs: 0,
          }),
        );
      return true;
    }
    default:
      return false;
  }
});
