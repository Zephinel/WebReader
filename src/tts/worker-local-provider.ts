import { pickLocaleText } from '../shared/i18n';
import type {
  LocalModelId,
  LocalModelStatus,
  LocalModelStatusMap,
  LocalModelsConfig,
  SpeechChunk,
  UiLocale,
} from '../shared/types';
import type { WorkerRequest, WorkerResponse, WorkerRuntimeUrls } from './local-tts.worker';
import type { AudioPayload, SynthesizeOptions, TtsProvider } from './provider';

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type WorkerCallPayload = DistributiveOmit<WorkerRequest, 'id'>;

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
}

/**
 * Main-thread RPC client for the dedicated on-device TTS Web Worker.
 * Keeps all WASM (`mili-tts`) and WebGPU/ONNX (`Kokoro-82M-v1.1-zh`) inference off the
 * shared Chrome extension renderer thread so Side Panel UI stays smooth at 60fps.
 */
export class WorkerLocalTtsClient {
  private worker: Worker | null = null;
  private urls: WorkerRuntimeUrls;
  private latestConfig: LocalModelsConfig;
  private latestLocale: UiLocale = 'zh';
  private nextId = 1;
  private pending = new Map<number, PendingCall>();
  private onStatusUpdate?: (statuses: LocalModelStatusMap) => void;
  private lastStatuses: LocalModelStatusMap | null = null;
  private readyPromise: Promise<void> | null = null;

  constructor(
    urls: WorkerRuntimeUrls,
    initialConfig: LocalModelsConfig,
    onStatusUpdate?: (statuses: LocalModelStatusMap) => void,
  ) {
    this.urls = urls;
    this.latestConfig = { ...initialConfig };
    this.onStatusUpdate = onStatusUpdate;
  }

  hasStarted(): boolean {
    return this.worker !== null;
  }

  /**
   * Lazily spawns the Module Web Worker only when an on-device TTS operation is
   * actually needed, avoiding an extra thread & bundle parse for Sidecar / Cloud / Web Speech users.
   */
  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL('./local-tts.worker.ts', import.meta.url), {
      type: 'module',
    });

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      if ('type' in msg && msg.type === 'statusUpdate') {
        this.lastStatuses = msg.statuses;
        this.onStatusUpdate?.(msg.statuses);
        return;
      }
      if ('id' in msg) {
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        if (msg.ok) {
          entry.resolve(msg.value);
        } else if (msg.aborted) {
          entry.reject(new DOMException(msg.error || 'Aborted', 'AbortError'));
        } else {
          entry.reject(new Error(msg.error));
        }
      }
    };

    worker.onerror = (err) => {
      const message =
        err.message ||
        pickLocaleText(this.latestLocale, '离线语音合成线程异常', 'Offline voice worker failed');
      for (const entry of this.pending.values()) {
        entry.reject(new Error(message));
      }
      this.pending.clear();
    };

    this.worker = worker;
    this.readyPromise = this.callRaw(worker, {
      type: 'init',
      urls: this.urls,
      config: this.latestConfig,
    }).then(() => {});
    return worker;
  }

  private callRaw(worker: Worker, req: WorkerCallPayload): Promise<unknown> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage({ ...req, id });
    });
  }

  private async call<T>(req: WorkerCallPayload): Promise<T> {
    const worker = this.ensureWorker();
    if (this.readyPromise) await this.readyPromise;
    return (await this.callRaw(worker, req)) as T;
  }

  getCachedStatuses(): LocalModelStatusMap | null {
    return this.lastStatuses;
  }

  async updateConfig(config: LocalModelsConfig): Promise<void> {
    this.latestConfig = { ...config };
    if (!this.worker) return;
    await this.call({ type: 'updateConfig', config });
  }

  async isReady(modelId: LocalModelId): Promise<boolean> {
    return this.call<boolean>({ type: 'isReady', modelId });
  }

  async getStatuses(): Promise<LocalModelStatusMap> {
    const statuses = await this.call<LocalModelStatusMap>({ type: 'getStatuses' });
    this.lastStatuses = statuses;
    return statuses;
  }

  async download(modelId: LocalModelId, locale: UiLocale = 'zh'): Promise<LocalModelStatusMap> {
    this.latestLocale = locale;
    const statuses = await this.call<LocalModelStatusMap>({ type: 'download', modelId, locale });
    this.lastStatuses = statuses;
    return statuses;
  }

  async clearCache(modelId: LocalModelId | 'all'): Promise<LocalModelStatusMap> {
    const statuses = await this.call<LocalModelStatusMap>({ type: 'clearCache', modelId });
    this.lastStatuses = statuses;
    return statuses;
  }

  async dispose(modelId: LocalModelId | 'all'): Promise<void> {
    if (!this.worker) return;
    await this.call({ type: 'dispose', modelId });
  }

  async synthesize(
    modelId: LocalModelId,
    chunk: SpeechChunk,
    opts: SynthesizeOptions,
  ): Promise<AudioPayload> {
    if (opts.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    if (opts.locale) this.latestLocale = opts.locale;
    const worker = this.ensureWorker();
    if (this.readyPromise) await this.readyPromise;
    const id = this.nextId++;

    return new Promise<AudioPayload>((resolve, reject) => {
      const onAbort = () => {
        worker.postMessage({
          id: this.nextId++,
          type: 'cancel',
          targetId: id,
        } satisfies WorkerRequest);
        const entry = this.pending.get(id);
        if (entry) {
          this.pending.delete(id);
          entry.reject(new DOMException('Aborted', 'AbortError'));
        }
      };

      opts.signal.addEventListener('abort', onAbort, { once: true });

      this.pending.set(id, {
        resolve: (value) => {
          opts.signal.removeEventListener('abort', onAbort);
          resolve(value as AudioPayload);
        },
        reject: (err) => {
          opts.signal.removeEventListener('abort', onAbort);
          reject(err);
        },
      });

      worker.postMessage({
        id,
        type: 'synthesize',
        modelId,
        chunk,
        rate: opts.rate,
        voice: opts.voice,
        locale: opts.locale,
      } satisfies WorkerRequest);
    });
  }
}

/**
 * TtsProvider adapter delegating synthesis and weight management to `WorkerLocalTtsClient`.
 */
export class WorkerLocalTtsProvider implements TtsProvider {
  readonly id: LocalModelId;
  readonly label: string;
  readonly mode = 'audio' as const;
  private client: WorkerLocalTtsClient;

  constructor(id: LocalModelId, label: string, client: WorkerLocalTtsClient) {
    this.id = id;
    this.label = label;
    this.client = client;
  }

  isReady(): Promise<boolean> {
    return this.client.isReady(this.id);
  }

  synthesize(chunk: SpeechChunk, opts: SynthesizeOptions): Promise<AudioPayload> {
    return this.client.synthesize(this.id, chunk, opts);
  }

  async getModelStatus(): Promise<LocalModelStatus> {
    const map = await this.client.getStatuses();
    return map[this.id];
  }

  async downloadModel(
    _onStatus?: (status: LocalModelStatus) => void,
    locale?: UiLocale,
  ): Promise<LocalModelStatus> {
    const map = await this.client.download(this.id, locale);
    return map[this.id];
  }

  async clearModelCache(): Promise<LocalModelStatus> {
    const map = await this.client.clearCache(this.id);
    return map[this.id];
  }

  dispose(): Promise<void> {
    return this.client.dispose(this.id);
  }
}
