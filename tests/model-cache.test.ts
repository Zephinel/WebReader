import { describe, expect, it, vi } from 'vitest';
import {
  createMemoryModelStore,
  fetchAndCacheBinary,
  formatBytes,
  type DownloadProgress,
} from '../src/tts/model-cache';

describe('model-cache', () => {
  it('streams binary payloads with progress, caches them, and serves subsequent reads without network', async () => {
    const store = createMemoryModelStore();
    const chunkA = new Uint8Array([1, 2, 3, 4]);
    const chunkB = new Uint8Array([5, 6, 7, 8]);

    const mockFetch = vi.fn(async () => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(chunkA);
          controller.enqueue(chunkB);
          controller.close();
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { 'Content-Length': '8' },
      });
    }) as unknown as typeof fetch;

    const progressEvents: DownloadProgress[] = [];
    const first = await fetchAndCacheBinary(
      store,
      'mili-yomi-zh-q4_1.gguf',
      'https://huggingface.co/test.gguf',
      {
        fetchImpl: mockFetch,
        onProgress: (p) => progressEvents.push(p),
      },
    );

    expect(Array.from(first)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(progressEvents.at(-1)?.fraction).toBe(1);
    expect(await store.has('mili-yomi-zh-q4_1.gguf')).toBe(true);

    // Second call should read from cache with zero network requests.
    const second = await fetchAndCacheBinary(
      store,
      'mili-yomi-zh-q4_1.gguf',
      'https://huggingface.co/test.gguf',
      { fetchImpl: mockFetch },
    );
    expect(Array.from(second)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Prefix clear removes matching entries only.
    await store.put('other-model.bin', new Uint8Array([9]));
    await store.clear('mili-');
    expect(await store.has('mili-yomi-zh-q4_1.gguf')).toBe(false);
    expect(await store.has('other-model.bin')).toBe(true);
  });

  it('reports download failures in the UI language (D-14)', async () => {
    const load = (res: Response, locale?: 'zh' | 'en') =>
      fetchAndCacheBinary(createMemoryModelStore(), 'k', 'https://huggingface.co/x.gguf', {
        fetchImpl: (async () => res) as unknown as typeof fetch,
        locale,
      });
    await expect(load(new Response('', { status: 503 }), 'en')).rejects.toThrow(
      'Model download failed (HTTP 503)',
    );
    await expect(load(new Response('', { status: 503 }))).rejects.toThrow('模型下载失败（HTTP 503）');
    await expect(load(new Response(new Uint8Array()), 'en')).rejects.toThrow(
      'The downloaded model file is empty',
    );
  });

  it('formats byte sizes cleanly for Side Panel UI', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(7_023_776)).toBe('6.7 MB');
    expect(formatBytes(165_000_000)).toBe('157 MB');
  });
});
