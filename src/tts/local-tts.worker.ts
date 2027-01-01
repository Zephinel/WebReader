/// <reference lib="webworker" />
import { pickLocaleText } from '../shared/i18n';
import { DEFAULT_LOCAL_MODELS } from '../shared/storage';
import type {
  LocalModelId,
  LocalModelStatusMap,
  LocalModelsConfig,
  SpeechChunk,
  UiLocale,
} from '../shared/types';
import { KokoroBrowserProvider } from './kokoro-browser-provider';
import { MiliTtsProvider } from './mili-tts-provider';

export interface WorkerRuntimeUrls {
  miliJsUrl: string;
  miliWasmUrl: string;
  ortBaseUrl: string;
}

export type WorkerRequest =
  | { id: number; type: 'init'; urls: WorkerRuntimeUrls; config: LocalModelsConfig }
  | { id: number; type: 'updateConfig'; config: LocalModelsConfig }
  | { id: number; type: 'isReady'; modelId: LocalModelId }
  | { id: number; type: 'getStatuses' }
  | { id: number; type: 'download'; modelId: LocalModelId; locale?: UiLocale }
  | { id: number; type: 'clearCache'; modelId: LocalModelId | 'all' }
  | {
      id: number;
      type: 'synthesize';
      modelId: LocalModelId;
      chunk: SpeechChunk;
      rate: number;
      voice?: string;
      locale?: UiLocale;
    }
  | { id: number; type: 'cancel'; targetId: number }
  | { id: number; type: 'dispose'; modelId: LocalModelId | 'all' };

export type WorkerResponse =
  | { id: number; ok: true; value: unknown }
  | { id: number; ok: false; error: string; aborted?: boolean }
  | { type: 'statusUpdate'; statuses: LocalModelStatusMap };

let config: LocalModelsConfig = { ...DEFAULT_LOCAL_MODELS };
let miliProvider: MiliTtsProvider | null = null;
let kokoroProvider: KokoroBrowserProvider | null = null;
const activeControllers = new Map<number, AbortController>();

function ensureProviders(urls?: WorkerRuntimeUrls): {
  mili: MiliTtsProvider;
  kokoro: KokoroBrowserProvider;
} {
  if (!miliProvider) {
    miliProvider = new MiliTtsProvider(() => config, {
      runtimeUrls: urls
        ? { jsUrl: urls.miliJsUrl, wasmUrl: urls.miliWasmUrl }
        : undefined,
    });
  }
  if (!kokoroProvider) {
    kokoroProvider = new KokoroBrowserProvider(() => config, {
      ortBaseUrl: urls?.ortBaseUrl,
    });
  }
  return { mili: miliProvider, kokoro: kokoroProvider };
}

let latestStatuses: LocalModelStatusMap | null = null;

async function collectStatuses(): Promise<LocalModelStatusMap> {
  const { mili, kokoro } = ensureProviders();
  const [miliStatus, kokoroStatus] = await Promise.all([
    mili.getModelStatus(),
    kokoro.getModelStatus(),
  ]);
  latestStatuses = {
    'mili-tts': miliStatus,
    kokoro: kokoroStatus,
  };
  return latestStatuses;
}

function postInMemoryStatusUpdate(
  modelId: LocalModelId,
  nextStatus: LocalModelStatusMap[LocalModelId],
): void {
  if (!latestStatuses) {
    void collectStatuses().then((statuses) => {
      self.postMessage({ type: 'statusUpdate', statuses } satisfies WorkerResponse);
    });
    return;
  }
  latestStatuses = {
    ...latestStatuses,
    [modelId]: nextStatus,
  };
  self.postMessage({ type: 'statusUpdate', statuses: latestStatuses } satisfies WorkerResponse);
}

// Serialize heavy synthesis calls inside the worker so rapid switches never pile up GPU/WASM work.
let synthChain: Promise<void> = Promise.resolve();

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;

  if (req.type === 'cancel') {
    activeControllers.get(req.targetId)?.abort();
    activeControllers.delete(req.targetId);
    return;
  }

  if (req.type === 'init') {
    config = { ...req.config };
    ensureProviders(req.urls);
    self.postMessage({ id: req.id, ok: true, value: true } satisfies WorkerResponse);
    return;
  }

  if (req.type === 'updateConfig') {
    config = { ...req.config };
    self.postMessage({ id: req.id, ok: true, value: true } satisfies WorkerResponse);
    return;
  }

  if (req.type === 'synthesize') {
    const controller = new AbortController();
    activeControllers.set(req.id, controller);

    synthChain = synthChain
      .catch(() => {})
      .then(async () => {
        if (controller.signal.aborted) {
          self.postMessage({
            id: req.id,
            ok: false,
            error: 'Aborted',
            aborted: true,
          } satisfies WorkerResponse);
          return;
        }
        try {
          const { mili, kokoro } = ensureProviders();
          const provider = req.modelId === 'mili-tts' ? mili : kokoro;
          const payload = await provider.synthesize(req.chunk, {
            rate: req.rate,
            voice: req.voice,
            locale: req.locale,
            signal: controller.signal,
          });
          if (controller.signal.aborted) {
            self.postMessage({
              id: req.id,
              ok: false,
              error: 'Aborted',
              aborted: true,
            } satisfies WorkerResponse);
            return;
          }
          if (payload.kind !== 'pcm') {
            throw new Error(
              pickLocaleText(
                req.locale ?? 'zh',
                '离线语音返回了无效音频格式',
                'Offline voice returned an invalid audio format',
              ),
            );
          }
          // Zero-copy structured transfer when `payload.samples` already owns its full ArrayBuffer.
          const ownsFullBuffer =
            payload.samples.byteOffset === 0 &&
            payload.samples.byteLength === payload.samples.buffer.byteLength &&
            payload.samples.buffer instanceof ArrayBuffer;
          const samples = ownsFullBuffer
            ? payload.samples
            : new Float32Array(payload.samples);
          self.postMessage(
            {
              id: req.id,
              ok: true,
              value: {
                kind: 'pcm',
                samples,
                sampleRate: payload.sampleRate,
              },
            } satisfies WorkerResponse,
            [samples.buffer],
          );
        } catch (err) {
          const isAbort = err instanceof DOMException && err.name === 'AbortError';
          self.postMessage({
            id: req.id,
            ok: false,
            error: err instanceof Error ? err.message : String(err),
            aborted: isAbort,
          } satisfies WorkerResponse);
        } finally {
          activeControllers.delete(req.id);
        }
      });
    return;
  }

  void (async () => {
    try {
      const { mili, kokoro } = ensureProviders();
      switch (req.type) {
        case 'isReady': {
          const ready =
            req.modelId === 'mili-tts' ? await mili.isReady() : await kokoro.isReady();
          self.postMessage({ id: req.id, ok: true, value: ready } satisfies WorkerResponse);
          return;
        }
        case 'getStatuses': {
          const statuses = await collectStatuses();
          self.postMessage({ id: req.id, ok: true, value: statuses } satisfies WorkerResponse);
          return;
        }
        case 'download': {
          await collectStatuses();
          const target = req.modelId === 'mili-tts' ? mili : kokoro;
          await target.downloadModel(
            (status) => postInMemoryStatusUpdate(req.modelId, status),
            req.locale,
          );
          const statuses = await collectStatuses();
          self.postMessage({ type: 'statusUpdate', statuses } satisfies WorkerResponse);
          self.postMessage({ id: req.id, ok: true, value: statuses } satisfies WorkerResponse);
          return;
        }
        case 'clearCache': {
          if (req.modelId === 'all' || req.modelId === 'mili-tts') {
            await mili.clearModelCache();
          }
          if (req.modelId === 'all' || req.modelId === 'kokoro') {
            await kokoro.clearModelCache();
          }
          const statuses = await collectStatuses();
          self.postMessage({ type: 'statusUpdate', statuses } satisfies WorkerResponse);
          self.postMessage({ id: req.id, ok: true, value: statuses } satisfies WorkerResponse);
          return;
        }
        case 'dispose': {
          if (req.modelId === 'all' || req.modelId === 'mili-tts') {
            await mili.dispose();
          }
          if (req.modelId === 'all' || req.modelId === 'kokoro') {
            await kokoro.dispose();
          }
          self.postMessage({ id: req.id, ok: true, value: true } satisfies WorkerResponse);
          return;
        }
      }
    } catch (err) {
      self.postMessage({
        id: req.id,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      } satisfies WorkerResponse);
    }
  })();
};
