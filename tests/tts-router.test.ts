import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, MLX_QWEN3_SIDECAR_PRESET } from '../src/shared/storage';
import type { SpeechChunk, WebReaderSettings } from '../src/shared/types';
import { validateAndSanitizePcm } from '../src/tts/kokoro-browser-provider';
import { OpenAiSidecarProvider, testSidecarConnection } from '../src/tts/openai-sidecar-provider';
import { TtsRouter, type TtsProvider } from '../src/tts/provider';

function makeStubProvider(
  id: TtsProvider['id'],
  ready: boolean,
  extra?: Partial<TtsProvider>,
): TtsProvider {
  return {
    id,
    label: id,
    mode: id === 'web-speech' ? 'direct' : 'audio',
    isReady: async () => ready,
    ...extra,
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

const mixedChunk: SpeechChunk = {
  index: 2,
  blockId: 'b-3',
  sentenceIndex: 0,
  text: '使用 WebGPU 在 Chrome Offscreen Document 里运行模型。',
  lang: 'mixed',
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
    const offlineAutoDecision = await offlineRouter.resolve(zhChunk, settings);
    expect(offlineAutoDecision.provider.id).toBe('web-speech');
    expect(offlineAutoDecision.noticeMessage).toBeNull();

    const offlineExplicitDecision = await offlineRouter.resolve(zhChunk, {
      ...settings,
      routingMode: 'sidecar',
    });
    expect(offlineExplicitDecision.provider.id).toBe('web-speech');
    expect(offlineExplicitDecision.noticeMessage).toContain('Sidecar');
  });

  it('routes Mandarin to mili-tts, English and mixed to kokoro, and never sends pure English to mili-tts', async () => {
    const settings: WebReaderSettings = {
      ...DEFAULT_SETTINGS,
      routingMode: 'auto',
      sidecar: { ...MLX_QWEN3_SIDECAR_PRESET, enabled: false },
    };

    const bothReady = new TtsRouter([
      makeStubProvider('sidecar', false),
      makeStubProvider('mili-tts', true),
      makeStubProvider('kokoro', true),
      makeStubProvider('web-speech', true),
    ]);

    expect((await bothReady.resolve(zhChunk, settings)).provider.id).toBe('mili-tts');
    expect((await bothReady.resolve(enChunk, settings)).provider.id).toBe('kokoro');
    expect((await bothReady.resolve(mixedChunk, settings)).provider.id).toBe('kokoro');

    // When only mili-tts is cached, pure English falls back to web-speech instead of Mandarin-only mili-tts.
    const miliOnly = new TtsRouter([
      makeStubProvider('sidecar', false),
      makeStubProvider('mili-tts', true),
      makeStubProvider('kokoro', false),
      makeStubProvider('web-speech', true),
    ]);

    expect((await miliOnly.resolve(zhChunk, settings)).provider.id).toBe('mili-tts');
    expect((await miliOnly.resolve(enChunk, settings)).provider.id).toBe('web-speech');
  });

  it('triggers background download and falls back to Web Speech when explicit on-device model is not yet cached', async () => {
    const onAutoDownload = vi.fn();
    const miliStub = makeStubProvider('mili-tts', false, {
      downloadModel: vi.fn(),
    });
    const router = new TtsRouter(
      [miliStub, makeStubProvider('web-speech', true)],
      { onAutoDownload },
    );

    const decision = await router.resolve(zhChunk, {
      ...DEFAULT_SETTINGS,
      routingMode: 'mili-tts',
    });

    expect(decision.provider.id).toBe('web-speech');
    expect(decision.noticeMessage).toContain('正在后台准备');
    expect(onAutoDownload).toHaveBeenCalledWith(miliStub);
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
    if (payload.kind === 'encoded') {
      expect(payload.buffer.byteLength).toBe(4);
    }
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
    expect(payload.kind).toBe('encoded');
    if (payload.kind === 'encoded') {
      expect(payload.buffer.byteLength).toBe(2);
    }
  });

  it('rejects NaN-corrupted and silent Kokoro PCM waveforms while sanitizing valid audio', () => {
    const nanPcm = new Float32Array([Number.NaN, Number.NaN, Number.NaN, Number.NaN]);
    expect(validateAndSanitizePcm(nanPcm).valid).toBe(false);
    expect(validateAndSanitizePcm(nanPcm).reason).toBe('nan-corrupted');

    const silentPcm = new Float32Array([0, 0, 0, 0]);
    expect(validateAndSanitizePcm(silentPcm).valid).toBe(false);
    expect(validateAndSanitizePcm(silentPcm).reason).toBe('silent');

    const validPcm = new Float32Array([0.25, -0.5, 1.5, -1.5]);
    const checked = validateAndSanitizePcm(validPcm);
    expect(checked.valid).toBe(true);
    expect(Array.from(checked.samples)).toEqual([0.25, -0.5, 1, -1]);
  });

  it('excludes cloud-tts from auto routing and uses it only when explicitly selected (D-10)', async () => {
    const cloudReady = makeStubProvider('cloud-tts', true);
    const router = new TtsRouter([
      makeStubProvider('sidecar', false),
      cloudReady,
      makeStubProvider('mili-tts', false),
      makeStubProvider('kokoro', false),
      makeStubProvider('web-speech', true),
    ]);

    // In `auto` mode, even when cloud-tts is ready and all local tiers are offline, never leak text to cloud-tts.
    const autoDecision = await router.resolve(zhChunk, {
      ...DEFAULT_SETTINGS,
      routingMode: 'auto',
    });
    expect(autoDecision.provider.id).toBe('web-speech');

    // When user explicitly selects `cloud-tts`, route directly to cloud-tts.
    const explicitDecision = await router.resolve(zhChunk, {
      ...DEFAULT_SETTINGS,
      routingMode: 'cloud-tts',
    });
    expect(explicitDecision.provider.id).toBe('cloud-tts');
    expect(explicitDecision.noticeMessage).toBeNull();

    // When explicit `cloud-tts` lacks credentials, fall back cleanly with a notice.
    const unconfiguredRouter = new TtsRouter([
      makeStubProvider('cloud-tts', false),
      makeStubProvider('web-speech', true),
    ]);
    const fallbackDecision = await unconfiguredRouter.resolve(zhChunk, {
      ...DEFAULT_SETTINGS,
      routingMode: 'cloud-tts',
    });
    expect(fallbackDecision.provider.id).toBe('web-speech');
    expect(fallbackDecision.noticeMessage).toContain('云端 TTS');
  });
});
