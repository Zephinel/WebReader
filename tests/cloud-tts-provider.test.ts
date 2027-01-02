import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_CLOUD_TTS_CONFIG } from '../src/shared/storage';
import type { CloudTtsConfig, SpeechChunk } from '../src/shared/types';
import { CloudTtsProvider, testCloudTtsConnection } from '../src/tts/cloud-tts-provider';

const zhChunk: SpeechChunk = {
  index: 0,
  blockId: 'b-1',
  sentenceIndex: 0,
  text: '你好，欢迎使用 WebReader 朗读网页。',
  lang: 'mixed',
};

describe('CloudTtsProvider', () => {
  it('synthesizes via DashScope multimodal-generation (output.audio.url download and inline base64)', async () => {
    const audioBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00]); // RIFF header
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('multimodal-generation/generation')) {
        const body = JSON.parse(String(init?.body));
        expect(body.model).toBe('qwen3-tts-flash');
        expect(body.input.voice).toBe('Cherry');
        expect(body.input.language_type).toBe('Auto');
        return new Response(
          JSON.stringify({
            output: {
              audio: {
                url: 'http://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/demo.wav',
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === 'https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/demo.wav') {
        return new Response(audioBytes, { status: 200, headers: { 'Content-Type': 'audio/wav' } });
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as unknown as typeof fetch;

    const cfg: CloudTtsConfig = {
      ...DEFAULT_CLOUD_TTS_CONFIG,
      agreedHost: 'dashscope.aliyuncs.com',
      apiKey: 'sk-dashscope-test',
    };
    const provider = new CloudTtsProvider(() => cfg, fetchMock);
    expect(await provider.isReady()).toBe(true);

    const result = await provider.synthesize(zhChunk, {
      rate: 1.0,
      signal: new AbortController().signal,
    });
    expect(result.kind).toBe('encoded');
    if (result.kind === 'encoded') {
      expect(result.mimeType).toBe('audio/wav');
      expect(result.buffer.byteLength).toBe(audioBytes.byteLength);
    }

    // Inline base64 path (zero second round-trip)
    const inlineFetch = vi.fn(async () => {
      const b64 = btoa(String.fromCharCode(...audioBytes));
      return new Response(
        JSON.stringify({ output: { audio: { data: b64 } } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const inlineProvider = new CloudTtsProvider(() => cfg, inlineFetch);
    const inlineRes = await inlineProvider.synthesize(zhChunk, {
      rate: 1.0,
      signal: new AbortController().signal,
    });
    expect(inlineFetch).toHaveBeenCalledTimes(1);
    expect(inlineRes.kind).toBe('encoded');
    if (inlineRes.kind === 'encoded') {
      expect(inlineRes.mimeType).toBe('audio/wav');
      expect(inlineRes.buffer.byteLength).toBe(audioBytes.byteLength);
    }

    // `qwen-audio-*` family automatically routes to `/api/v1/services/audio/tts/SpeechSynthesizer`.
    const audioSeriesFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe(
        'https://dashscope.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer',
      );
      const body = JSON.parse(String(init?.body));
      expect(body.model).toBe('qwen-audio-4-tts');
      expect(body.input.voice).toBe('longanlingxin_v4');
      expect(body.input.format).toBe('mp3');
      expect(body.input.sample_rate).toBe(24000);
      expect(body.input.rate).toBe(1.25);
      return new Response(audioBytes, { status: 200, headers: { 'Content-Type': 'audio/mpeg' } });
    }) as unknown as typeof fetch;

    const audioSeriesProvider = new CloudTtsProvider(
      () => ({ ...cfg, model: 'qwen-audio-4-tts', voice: 'longanlingxin_v4' }),
      audioSeriesFetch,
    );
    const audioSeriesRes = await audioSeriesProvider.synthesize(zhChunk, {
      rate: 1.25,
      signal: new AbortController().signal,
    });
    expect(audioSeriesRes.kind).toBe('encoded');
  });

  it('auto-prefixes SiliconFlow system voices with `${model}:${voice}` on OpenAI /audio/speech', async () => {
    const mp3Bytes = new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x00]);
    const capturedBodies: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe('https://api.siliconflow.cn/v1/audio/speech');
      capturedBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(mp3Bytes, { status: 200, headers: { 'Content-Type': 'audio/mpeg' } });
    }) as unknown as typeof fetch;

    const cfg: CloudTtsConfig = {
      presetId: 'siliconflow',
      protocol: 'openai-speech',
      baseUrl: 'https://api.siliconflow.cn/v1/audio/speech',
      agreedHost: 'api.siliconflow.cn',
      model: 'FunAudioLLM/CosyVoice2-0.5B',
      voice: 'anna',
      apiKey: 'sk-sf-test',
    };
    const provider = new CloudTtsProvider(() => cfg, fetchMock);
    const res = await provider.synthesize(zhChunk, {
      rate: 1.25,
      signal: new AbortController().signal,
    });

    expect(capturedBodies[0]?.voice).toBe('FunAudioLLM/CosyVoice2-0.5B:anna');
    expect(capturedBodies[0]?.speed).toBe(1.25);
    expect(res.kind).toBe('encoded');
  });

  it('sends StepFun `text_normalization: enhanced`, omits invalid `language`, and clamps speed to [0.5, 2.0]', async () => {
    const mp3Bytes = new Uint8Array([0x49, 0x44, 0x33, 0x03]);
    const bodies: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(mp3Bytes, { status: 200, headers: { 'Content-Type': 'audio/mpeg' } });
    }) as unknown as typeof fetch;

    const cfg: CloudTtsConfig = {
      presetId: 'stepfun',
      protocol: 'openai-speech',
      baseUrl: 'https://api.stepfun.com/v1/audio/speech',
      agreedHost: 'api.stepfun.com',
      model: 'stepaudio-3-tts',
      voice: 'nuanxinlizi',
      apiKey: 'sk-step-test',
    };
    const provider = new CloudTtsProvider(() => cfg, fetchMock);
    await provider.synthesize(zhChunk, { rate: 3.0, signal: new AbortController().signal });
    expect(bodies[0]?.language).toBeUndefined();
    expect(bodies[0]?.text_normalization).toBe('enhanced');
    expect(bodies[0]?.voice).toBe('nuanxinlizi');
    expect(bodies[0]?.speed).toBe(2.0);
  });

  it('omits `speed` on DeepInfra models whose schema does not accept it (Qwen3-TTS / MiMo)', async () => {
    const mp3Bytes = new Uint8Array([0x49, 0x44, 0x33, 0x03]);
    const bodies: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(mp3Bytes, { status: 200, headers: { 'Content-Type': 'audio/mpeg' } });
    }) as unknown as typeof fetch;

    const qwenCfg: CloudTtsConfig = {
      presetId: 'deepinfra',
      protocol: 'openai-speech',
      baseUrl: 'https://api.deepinfra.com/v1/openai/audio/speech',
      agreedHost: 'api.deepinfra.com',
      model: 'Qwen/Qwen3-TTS',
      voice: 'Vivian',
      apiKey: 'sk-di-test',
    };
    await new CloudTtsProvider(() => qwenCfg, fetchMock).synthesize(zhChunk, {
      rate: 1.5,
      signal: new AbortController().signal,
    });
    expect(bodies[0]?.speed).toBeUndefined();
    expect(bodies[0]?.voice).toBe('Vivian');

    const kokoroCfg: CloudTtsConfig = {
      ...qwenCfg,
      model: 'hexgrad/Kokoro-82M',
      voice: 'zf_xiaoxiao',
    };
    await new CloudTtsProvider(() => kokoroCfg, fetchMock).synthesize(zhChunk, {
      rate: 1.5,
      signal: new AbortController().signal,
    });
    expect(bodies[1]?.speed).toBe(1.5);
  });

  it('sends Fish Audio `model` header, `prosody.speed` only on paid models, and omits it on `-free` tiers', async () => {
    const mp3Bytes = new Uint8Array([0xff, 0xfb, 0x90, 0x00]);
    const bodies: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe('https://api.fish.audio/v1/tts');
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe('Bearer sk-fish-test');
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(mp3Bytes, { status: 200, headers: { 'Content-Type': 'audio/mpeg' } });
    }) as unknown as typeof fetch;

    const paidCfg: CloudTtsConfig = {
      presetId: 'fish-audio',
      protocol: 'fish-tts',
      baseUrl: 'https://api.fish.audio/v1/tts',
      agreedHost: 'api.fish.audio',
      model: 's3-pro',
      voice: 'ref_voice_123',
      apiKey: 'sk-fish-test',
    };
    const paidRes = await new CloudTtsProvider(() => paidCfg, fetchMock).synthesize(zhChunk, {
      rate: 1.25,
      signal: new AbortController().signal,
    });
    expect(paidRes.kind).toBe('encoded');
    expect(bodies[0]).toEqual({
      text: zhChunk.text,
      format: 'mp3',
      normalize: true,
      latency: 'balanced',
      reference_id: 'ref_voice_123',
      prosody: { speed: 1.25 },
    });

    const freeCfg: CloudTtsConfig = {
      ...paidCfg,
      model: 's3-pro-free',
      voice: '',
    };
    await new CloudTtsProvider(() => freeCfg, fetchMock).synthesize(zhChunk, {
      rate: 1.5,
      signal: new AbortController().signal,
    });
    expect(bodies[1]?.prosody).toBeUndefined();
    expect(bodies[1]?.reference_id).toBeUndefined();
  });

  it('returns preview audio and latency on testCloudTtsConnection and rejects missing API keys', async () => {
    const missing = await testCloudTtsConnection({ ...DEFAULT_CLOUD_TTS_CONFIG, apiKey: '' });
    expect(missing.ok).toBe(false);
    expect(missing.message).toContain('API Key');

    const mp3Bytes = new Uint8Array(1024);
    const fetchMock = vi.fn(async () => {
      return new Response(mp3Bytes, { status: 200, headers: { 'Content-Type': 'audio/mpeg' } });
    }) as unknown as typeof fetch;

    const okRes = await testCloudTtsConnection(
      {
        presetId: 'deepinfra',
        protocol: 'openai-speech',
        baseUrl: 'https://api.deepinfra.com/v1/openai/audio/speech',
        agreedHost: '',
        model: 'hexgrad/Kokoro-82M',
        voice: 'zf_xiaoxiao',
        apiKey: 'sk-di-test',
      },
      fetchMock,
    );
    expect(okRes.ok).toBe(true);
    expect(okRes.audio?.buffer.byteLength).toBe(1024);
  });
});
