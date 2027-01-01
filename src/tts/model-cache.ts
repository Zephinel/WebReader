/**
 * OPFS-first binary model cache with Cache API fallback for browser on-device TTS weights (D-4).
 *
 * - `mili-tts` `.gguf` weights are stored under OPFS directory `webreader-models/` (or Cache API
 *   `webreader-models-v1` when OPFS is unavailable).
 * - `Kokoro-82M-v1.1-zh` ONNX weights and voices are cached by `@huggingface/transformers` and
 *   `@uzen/kokoro-js` in Cache API stores (`transformers-cache`, `kokoro-voices`), which this
 *   module can inspect for size and clear on user request.
 */

import { pickLocaleText } from '../shared/i18n';
import type { UiLocale } from '../shared/types';

export { formatBytes } from '../shared/catalog';

export const MODEL_CACHE_DIR = 'webreader-models';
export const MODEL_FALLBACK_CACHE = 'webreader-models-v1';
export const TRANSFORMERS_CACHE = 'transformers-cache';
export const KOKORO_VOICES_CACHE = 'kokoro-voices';

export interface ModelBinaryStore {
  has(key: string): Promise<boolean>;
  get(key: string): Promise<Uint8Array | null>;
  put(key: string, data: Uint8Array): Promise<void>;
  delete(key: string): Promise<void>;
  list(): Promise<Array<{ key: string; size: number }>>;
  clear(prefix?: string): Promise<void>;
}

export interface DownloadProgress {
  loaded: number;
  total: number;
  fraction: number;
}

function sanitizeKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function createOpfsStore(): ModelBinaryStore | null {
  if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) {
    return null;
  }

  let cachedDirPromise: Promise<FileSystemDirectoryHandle | null> | null = null;

  function getModelDir(create: boolean): Promise<FileSystemDirectoryHandle | null> {
    if (!create && cachedDirPromise) return cachedDirPromise;
    const p = (async () => {
      try {
        const root = await navigator.storage.getDirectory();
        return await root.getDirectoryHandle(MODEL_CACHE_DIR, { create });
      } catch {
        return null;
      }
    })();
    if (create) {
      cachedDirPromise = p.then((dir) => {
        if (!dir) cachedDirPromise = null;
        return dir;
      });
      return cachedDirPromise;
    }
    cachedDirPromise = p.then((dir) => {
      if (!dir) cachedDirPromise = null;
      return dir;
    });
    return cachedDirPromise;
  }

  return {
    async has(key) {
      const dir = await getModelDir(false);
      if (!dir) return false;
      try {
        await dir.getFileHandle(sanitizeKey(key));
        return true;
      } catch {
        return false;
      }
    },

    async get(key) {
      const dir = await getModelDir(false);
      if (!dir) return null;
      try {
        const handle = await dir.getFileHandle(sanitizeKey(key));
        const file = await handle.getFile();
        return new Uint8Array(await file.arrayBuffer());
      } catch {
        return null;
      }
    },

    async put(key, data) {
      const dir = await getModelDir(true);
      if (!dir) throw new Error('OPFS unavailable');
      const handle = await dir.getFileHandle(sanitizeKey(key), { create: true });
      const writable = await handle.createWritable();
      try {
        const copy = new Uint8Array(data.byteLength);
        copy.set(data);
        await writable.write(copy);
      } finally {
        await writable.close();
      }
    },

    async delete(key) {
      const dir = await getModelDir(false);
      if (!dir) return;
      try {
        await dir.removeEntry(sanitizeKey(key));
      } catch {
        // Entry does not exist.
      }
    },

    async list() {
      const dir = await getModelDir(false);
      if (!dir) return [];
      const items: Array<{ key: string; size: number }> = [];
      const entriesFn = (dir as unknown as {
        entries?: () => AsyncIterableIterator<[string, FileSystemHandle]>;
      }).entries;
      if (!entriesFn) return items;

      for await (const [name, handle] of entriesFn.call(dir)) {
        if (handle.kind === 'file') {
          const file = await (handle as FileSystemFileHandle).getFile();
          items.push({ key: name, size: file.size });
        }
      }
      return items;
    },

    async clear(prefix?: string) {
      const dir = await getModelDir(false);
      if (!dir) return;
      const items = await this.list();
      for (const item of items) {
        if (!prefix || item.key.startsWith(sanitizeKey(prefix))) {
          await dir.removeEntry(item.key).catch(() => {});
        }
      }
    },
  };
}

function createCacheApiStore(): ModelBinaryStore | null {
  if (typeof caches === 'undefined') return null;
  const cacheUrl = (key: string) => `https://webreader.local/models/${encodeURIComponent(sanitizeKey(key))}`;

  return {
    async has(key) {
      const cache = await caches.open(MODEL_FALLBACK_CACHE);
      return Boolean(await cache.match(cacheUrl(key)));
    },

    async get(key) {
      const cache = await caches.open(MODEL_FALLBACK_CACHE);
      const res = await cache.match(cacheUrl(key));
      if (!res) return null;
      return new Uint8Array(await res.arrayBuffer());
    },

    async put(key, data) {
      const cache = await caches.open(MODEL_FALLBACK_CACHE);
      const copy = new Uint8Array(data.byteLength);
      copy.set(data);
      await cache.put(
        cacheUrl(key),
        new Response(copy, {
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Length': String(copy.byteLength),
          },
        }),
      );
    },

    async delete(key) {
      const cache = await caches.open(MODEL_FALLBACK_CACHE);
      await cache.delete(cacheUrl(key));
    },

    async list() {
      const cache = await caches.open(MODEL_FALLBACK_CACHE);
      const requests = await cache.keys();
      const items: Array<{ key: string; size: number }> = [];
      for (const req of requests) {
        const res = await cache.match(req);
        if (!res) continue;
        const headerLen = Number(res.headers.get('Content-Length') ?? '0');
        const size = headerLen > 0 ? headerLen : (await res.blob()).size;
        const rawKey = decodeURIComponent(req.url.split('/models/')[1] ?? req.url);
        items.push({ key: rawKey, size });
      }
      return items;
    },

    async clear(prefix?: string) {
      const cache = await caches.open(MODEL_FALLBACK_CACHE);
      const requests = await cache.keys();
      const sanitizedPrefix = prefix ? sanitizeKey(prefix) : undefined;
      for (const req of requests) {
        const rawKey = decodeURIComponent(req.url.split('/models/')[1] ?? req.url);
        if (!sanitizedPrefix || rawKey.startsWith(sanitizedPrefix)) {
          await cache.delete(req);
        }
      }
    },
  };
}

export function createMemoryModelStore(): ModelBinaryStore {
  const map = new Map<string, Uint8Array>();
  return {
    async has(key) {
      return map.has(sanitizeKey(key));
    },
    async get(key) {
      const buf = map.get(sanitizeKey(key));
      return buf ? new Uint8Array(buf) : null;
    },
    async put(key, data) {
      map.set(sanitizeKey(key), new Uint8Array(data));
    },
    async delete(key) {
      map.delete(sanitizeKey(key));
    },
    async list() {
      return Array.from(map.entries()).map(([key, data]) => ({
        key,
        size: data.byteLength,
      }));
    },
    async clear(prefix?: string) {
      const sanitizedPrefix = prefix ? sanitizeKey(prefix) : undefined;
      for (const key of Array.from(map.keys())) {
        if (!sanitizedPrefix || key.startsWith(sanitizedPrefix)) {
          map.delete(key);
        }
      }
    },
  };
}

/**
 * Returns the best available persistent store: OPFS primary, Cache API secondary, memory fallback.
 */
export function createDefaultModelStore(): ModelBinaryStore {
  const opfs = createOpfsStore();
  const cacheApi = createCacheApiStore();
  if (!opfs && !cacheApi) return createMemoryModelStore();
  if (!opfs) return cacheApi!;
  if (!cacheApi) return opfs;

  // Prefer OPFS; fall back to Cache API if OPFS throws at runtime (e.g. incognito/quota restrictions).
  return {
    async has(key) {
      return (await opfs.has(key)) || (await cacheApi.has(key));
    },
    async get(key) {
      return (await opfs.get(key)) ?? (await cacheApi.get(key));
    },
    async put(key, data) {
      try {
        await opfs.put(key, data);
      } catch {
        await cacheApi.put(key, data);
      }
    },
    async delete(key) {
      await Promise.all([opfs.delete(key), cacheApi.delete(key)]);
    },
    async list() {
      const [opfsItems, cacheItems] = await Promise.all([opfs.list(), cacheApi.list()]);
      const merged = new Map<string, number>();
      for (const item of cacheItems) merged.set(item.key, item.size);
      for (const item of opfsItems) merged.set(item.key, item.size);
      return Array.from(merged.entries()).map(([key, size]) => ({ key, size }));
    },
    async clear(prefix?: string) {
      await Promise.all([opfs.clear(prefix), cacheApi.clear(prefix)]);
    },
  };
}

/**
 * Streams a remote binary file with progress callbacks and caches it in `store`.
 * Returns immediately with `fraction: 1` on a cache hit. Throws an `Error` if the HTTP
 * response is non-2xx or the downloaded payload is empty.
 */
export async function fetchAndCacheBinary(
  store: ModelBinaryStore,
  key: string,
  url: string,
  options: {
    expectedBytes?: number;
    onProgress?: (progress: DownloadProgress) => void;
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
    locale?: UiLocale;
  } = {},
): Promise<Uint8Array> {
  const locale = options.locale ?? 'zh';
  const cached = await store.get(key);
  if (cached && cached.byteLength > 0) {
    options.onProgress?.({
      loaded: cached.byteLength,
      total: cached.byteLength,
      fraction: 1,
    });
    return cached;
  }

  const doFetch = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args));
  const res = await doFetch(url, { signal: options.signal });
  if (!res.ok) {
    throw new Error(
      pickLocaleText(
        locale,
        `模型下载失败（HTTP ${res.status}）`,
        `Model download failed (HTTP ${res.status})`,
      ),
    );
  }

  const headerTotal = Number(res.headers.get('Content-Length') ?? '0');
  const total = headerTotal > 0 ? headerTotal : (options.expectedBytes ?? 0);

  let bytes: Uint8Array;
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let loaded = 0;
    let lastEmit = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        parts.push(value);
        loaded += value.byteLength;
        const now = Date.now();
        if (now - lastEmit >= 80 || (total > 0 && loaded >= total)) {
          lastEmit = now;
          options.onProgress?.({
            loaded,
            total: Math.max(total, loaded),
            fraction: total > 0 ? Math.min(1, loaded / total) : 0,
          });
        }
      }
    }

    bytes = new Uint8Array(loaded);
    let offset = 0;
    for (const part of parts) {
      bytes.set(part, offset);
      offset += part.byteLength;
    }
  } else {
    bytes = new Uint8Array(await res.arrayBuffer());
  }

  if (bytes.byteLength === 0) {
    throw new Error(
      pickLocaleText(
        locale,
        '下载的模型文件为空，请重试',
        'The downloaded model file is empty. Try again',
      ),
    );
  }

  await store.put(key, bytes);
  options.onProgress?.({
    loaded: bytes.byteLength,
    total: bytes.byteLength,
    fraction: 1,
  });
  return bytes;
}

/**
 * Counts cached entries and total bytes in `cacheName` matching an optional URL substring.
 * Sets `hasRequiredFragment` to `true` only when a matching entry containing `requiredFragment`
 * exceeds 50 MB (verifying full ONNX weight files rather than small metadata). Returns zeros if
 * Cache API is unavailable or unreadable.
 */
export async function measureCacheApiBytes(
  cacheName: string,
  urlFilter?: string,
  requiredFragment?: string,
): Promise<{ count: number; bytes: number; hasRequiredFragment: boolean }> {
  if (typeof caches === 'undefined') {
    return { count: 0, bytes: 0, hasRequiredFragment: false };
  }
  try {
    const hasCache = await caches.has(cacheName);
    if (!hasCache) return { count: 0, bytes: 0, hasRequiredFragment: false };
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    let count = 0;
    let bytes = 0;
    let hasRequiredFragment = false;
    for (const req of keys) {
      if (urlFilter && !req.url.includes(urlFilter)) continue;
      count += 1;
      const matchesRequired = Boolean(requiredFragment && req.url.includes(requiredFragment));
      const res = await cache.match(req);
      if (!res) continue;
      const contentLen = Number(res.headers.get('Content-Length') ?? '0');
      let entrySize = contentLen;
      if (entrySize <= 0) {
        const blob = await res.blob();
        entrySize = blob.size;
      }
      bytes += entrySize;
      if (matchesRequired && entrySize > 50_000_000) {
        hasRequiredFragment = true;
      }
    }
    return { count, bytes, hasRequiredFragment };
  } catch {
    return { count: 0, bytes: 0, hasRequiredFragment: false };
  }
}

export async function clearCacheApiEntries(
  cacheName: string,
  urlFilter?: string,
): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    if (!urlFilter) {
      await caches.delete(cacheName);
      return;
    }
    const hasCache = await caches.has(cacheName);
    if (!hasCache) return;
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    for (const req of keys) {
      if (req.url.includes(urlFilter)) {
        await cache.delete(req);
      }
    }
  } catch {
    // Ignore cache API errors.
  }
}

const MILI_YOMI_FILE = 'mili-yomi-zh-q4_1.gguf';
const MILI_ESTIMATED_BYTES = 7_023_776;
const KOKORO_FP32_BYTES = 339_369_442;
const KOKORO_Q8_BYTES = 127_356_597;

/**
 * Lightweight, zero-WASM inspection of local on-device model caches directly from
 * OPFS / Cache API. Allows Side Panel to display accurate model status without
 * spawning an Offscreen Document or TTS Web Worker when idle.
 */
export async function inspectLocalModelStatuses(
  localModels: { miliVoice: string; kokoroDevice: 'auto' | 'webgpu' | 'wasm' },
): Promise<import('../shared/types').LocalModelStatusMap> {
  const store = createDefaultModelStore();
  const voiceFile = `mili-tts-zh-${localModels.miliVoice || 'suqing'}-q8_0.gguf`;

  let useWebGpu = false;
  if (localModels.kokoroDevice !== 'wasm' && typeof navigator !== 'undefined') {
    const nav = navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown | null> } };
    if (nav.gpu?.requestAdapter) {
      useWebGpu = Boolean(await nav.gpu.requestAdapter().catch(() => null));
    }
  }

  const kokoroFragment = useWebGpu
    ? 'Kokoro-82M-v1.1-zh-ONNX/resolve/main/onnx/model.onnx'
    : 'Kokoro-82M-v1.1-zh-ONNX/resolve/main/onnx/model_quantized.onnx';
  const kokoroEstimated = useWebGpu ? KOKORO_FP32_BYTES : KOKORO_Q8_BYTES;

  const [miliItems, tfCache, voicesCache] = await Promise.all([
    store.list().catch(() => []),
    measureCacheApiBytes(TRANSFORMERS_CACHE, 'Kokoro-82M-v1.1-zh-ONNX', kokoroFragment),
    measureCacheApiBytes(KOKORO_VOICES_CACHE),
  ]);

  let miliBytes = 0;
  let hasYomi = false;
  let hasVoice = false;
  for (const item of miliItems) {
    if (item.key.startsWith('mili-')) {
      miliBytes += item.size;
      if (item.key === MILI_YOMI_FILE) hasYomi = true;
      if (item.key === voiceFile) hasVoice = true;
    }
  }
  const miliReady = hasYomi && hasVoice;

  const kokoroBytes = tfCache.bytes + voicesCache.bytes;
  const kokoroReady = tfCache.hasRequiredFragment;

  return {
    'mili-tts': {
      id: 'mili-tts',
      label: 'mili-tts',
      status: miliReady ? 'ready' : 'not-downloaded',
      progress: miliReady ? 1 : 0,
      cachedBytes: miliBytes,
      estimatedBytes: MILI_ESTIMATED_BYTES,
      backend: 'wasm-simd',
      errorMessage: null,
    },
    kokoro: {
      id: 'kokoro',
      label: 'Kokoro-82M-v1.1-zh',
      status: kokoroReady ? 'ready' : 'not-downloaded',
      progress: kokoroReady ? 1 : 0,
      cachedBytes: kokoroBytes,
      estimatedBytes: kokoroEstimated,
      backend: kokoroReady ? (useWebGpu ? 'webgpu-fp32' : 'wasm-q8') : undefined,
      errorMessage: null,
    },
  };
}
