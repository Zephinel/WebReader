import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, MLX_QWEN3_SIDECAR_PRESET } from '../src/shared/storage';
import type { SpeechChunk, WebReaderSettings } from '../src/shared/types';
import { OpenAiSidecarProvider, testSidecarConnection } from '../src/tts/openai-sidecar-provider';
import { TtsRouter, type TtsProvider } from '../src/tts/provider';

function makeStubProvider(id: TtsProvider['id'], ready: boolean): TtsProvider {
  return {
    id,
    label: id,
    mode: id === 'web-speech' ? 'direct' : 'audio',
    isReady: async () => ready,
  };
}

const zhChunk: SpeechChunk = {
  index: 0,
  blockId: 'b-1',
  sentenceIndex: 0,
  text: '你好，这是一段中文正文。',
  lang: 'zh',
};

const enChunk: SpeechChunk = {
  index: 1,
  blockId: 'b-2',
  sentenceIndex: 0,
  text: 'Hello, this is an English sentence.',
  lang: 'en',
};

describe('TtsRouter and OpenAiSidecarProvider', () => {
  it('prefers healthy Sidecar when enabled in auto mode, and falls back cleanly when offline', async () => {
    const settings: WebReaderSettings = {
      ...DEFAULT_SETTINGS,
      routingMode: 'auto',
      sidecar: { ...MLX_QWEN3_SIDECAR_PRESET, enabled: true },
    };

    const onlineRouter = new TtsRouter([
      makeStubProvider('sidecar', true),
      makeStubProvider('mili-tts', true),
      makeStubProvider('kokoro', true),
      makeStubProvider('web-speech', true),
    ]);
    const onlineDecision = await onlineRouter.resolve(zhChunk, settings);
    expect(onlineDecision.provider.id).toBe('sidecar');
    expect(onlineDecision.noticeMessage).toBeNull();

    const offlineRouter = new TtsRouter([
      makeStubProvider('sidecar', false),
      makeStubProvider('web-speech', true),
    ]);
    const offlineDecision = await offlineRouter.resolve(zhChunk, settings);
    expect(offlineDecision.provider.id).toBe('web-speech');
    expect(offlineDecision.noticeMessage).toContain('Sidecar');
  });

  it('routes Mandarin to mili-tts and English to kokoro when on-device engines are ready', async () => {
    const settings: WebReaderSettings = {
      ...DEFAULT_SETTINGS,
      routingMode: 'auto',
      sidecar: { ...MLX_QWEN3_SIDECAR_PRESET, enabled: false },
    };

    const router = new TtsRouter([
      makeStubProvider('sidecar', false),
      makeStubProvider('mili-tts', true),
      makeStubProvider('kokoro', true),
      makeStubProvider('web-speech', true),
    ]);

    expect((await router.resolve(zhChunk, settings)).provider.id).toBe('mili-tts');
    expect((await router.resolve(enChunk, settings)).provider.id).toBe('kokoro');
  });

  it('posts OpenAI-compatible payload to /audio/speech and checks health via /models', async () => {
    const fakeAudio = new Uint8Array([1, 2, 3, 4]).buffer;
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/models')) {
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      }
      expect(url).toBe('http://127.0.0.1:8000/v1/audio/speech');
      expect(init?.method).toBe('POST');
      const body = JSON.parse(String(init?.body));
      expect(body.model).toBe(MLX_QWEN3_SIDECAR_PRESET.model);
      expect(body.input).toBe(zhChunk.text);
      return new Response(fakeAudio, {
        status: 200,
        headers: { 'content-type': 'audio/mpeg' },
      });
    }) as unknown as typeof fetch;

    const cfg = { ...MLX_QWEN3_SIDECAR_PRESET, enabled: true };
    const health = await testSidecarConnection(cfg, mockFetch);
    expect(health.ok).toBe(true);

    const provider = new OpenAiSidecarProvider(() => cfg, mockFetch);
    expect(await provider.isReady()).toBe(true);

    const payload = await provider.synthesize(zhChunk, {
      rate: 1.2,
      signal: new AbortController().signal,
    });
    expect(payload.kind).toBe('encoded');
    expect(payload.buffer.byteLength).toBe(4);
  });

  it('invokes fetch without binding `this` to the provider instance (prevents Window Illegal invocation)', async () => {
    const fakeAudio = new Uint8Array([9, 8]).buffer;
    const strictWindowFetch = function (this: unknown) {
      if (this instanceof OpenAiSidecarProvider) {
        throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
      }
      return Promise.resolve(
        new Response(fakeAudio, { status: 200, headers: { 'content-type': 'audio/wav' } }),
      );
    } as unknown as typeof fetch;

    const cfg = { ...MLX_QWEN3_SIDECAR_PRESET, enabled: true };
    const provider = new OpenAiSidecarProvider(() => cfg, strictWindowFetch);
    const payload = await provider.synthesize(zhChunk, {
      rate: 1.0,
      signal: new AbortController().signal,
    });
    expect(payload.buffer.byteLength).toBe(2);
  });
});
