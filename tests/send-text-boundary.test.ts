import { describe, expect, it, vi } from 'vitest';
import { refineDocumentBlocks, testLlmConnection } from '../src/extractor/llm-refiner';
import { applyCloudTtsPreset, applyLlmPreset, CLOUD_TTS_PRESETS, LLM_PROVIDER_PRESETS } from '../src/shared/catalog';
import { describeDestination, needsAgreement } from '../src/shared/endpoint';
import { MESSAGES } from '../src/shared/i18n';
import { getCloudTtsStatusBadge } from '../src/shared/state-transitions';
import { DEFAULT_CLOUD_TTS_CONFIG, DEFAULT_LLM_CONFIG } from '../src/shared/storage';
import type { CloudTtsConfig, LlmConfig, ReadableDocument, SpeechChunk } from '../src/shared/types';
import { CloudTtsProvider, testCloudTtsConnection } from '../src/tts/cloud-tts-provider';

const chunk: SpeechChunk = {
  index: 0,
  blockId: 'b-1',
  sentenceIndex: 0,
  text: 'Private article text',
  lang: 'en',
};
const doc: ReadableDocument = {
  title: 'Private title',
  url: 'https://example.com/private',
  blocks: [{ id: 'b-1', tag: 'p', text: 'Private article text', isCode: false }],
};

const tts = (baseUrl: string, agreedHost: string): CloudTtsConfig => ({
  ...DEFAULT_CLOUD_TTS_CONFIG,
  presetId: 'custom',
  protocol: 'openai-speech',
  baseUrl,
  agreedHost,
  model: 'm',
  apiKey: 'sk-secret',
});
const llm = (baseUrl: string, agreedHost: string): LlmConfig => ({
  ...DEFAULT_LLM_CONFIG,
  provider: 'openai-compatible',
  presetId: 'custom',
  baseUrl,
  agreedHost,
  model: 'm',
  apiKey: 'sk-secret',
});

const speak = (config: CloudTtsConfig, fetchImpl: typeof fetch) =>
  new CloudTtsProvider(() => config, fetchImpl).synthesize(chunk, {
    rate: 1,
    locale: 'en',
    signal: new AbortController().signal,
  });
const audioFetch = () => vi.fn(async () => new Response(new Uint8Array(8))) as unknown as typeof fetch;
const refineFetch = () =>
  vi.fn(
    async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: '{"decisions":[]}' } }] })),
  ) as unknown as typeof fetch;

const { unencryptedAddress, agreementMissing } = MESSAGES.en.runtime;

describe('where page text may be sent (D-20, D-21)', () => {
  it.each([
    'http://192.168.1.20:8000/v1',
    'http://tts.example.com/v1',
    'HTTP://tts.example.com/v1',
    'http://localhost.example.com/v1',
    'http://localhost@tts.example.com/v1',
  ])('sends nothing to %s, also after the user agreed and in a connection test', async (url) => {
    const host = new URL(url).host;
    const fetchImpl = vi.fn() as unknown as typeof fetch;

    await expect(speak(tts(url, host), fetchImpl)).rejects.toThrow(unencryptedAddress);
    expect(await new CloudTtsProvider(() => tts(url, host), fetchImpl).isReady()).toBe(false);
    expect((await testCloudTtsConnection(tts(url, host), fetchImpl, 'en')).message).toBe(unencryptedAddress);
    await expect(
      refineDocumentBlocks(doc, llm(url, host), { fetchImpl, locale: 'en' }),
    ).rejects.toThrow(unencryptedAddress);
    expect((await testLlmConnection(llm(url, host), fetchImpl, 'en')).message).toBe(unencryptedAddress);

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(needsAgreement(tts(url, ''))).toBe(false);
    expect(getCloudTtsStatusBadge(tts(url, host), 'en').ready).toBe(false);
  });

  it.each(['', 'other.example.com'])('sends no page text when the user agreed to "%s"', async (agreed) => {
    const url = 'https://api.example.com/v1';
    const fetchImpl = vi.fn() as unknown as typeof fetch;

    await expect(speak(tts(url, agreed), fetchImpl)).rejects.toThrow(agreementMissing);
    expect(await new CloudTtsProvider(() => tts(url, agreed), fetchImpl).isReady()).toBe(false);
    await expect(
      refineDocumentBlocks(doc, llm(url, agreed), { fetchImpl, locale: 'en' }),
    ).rejects.toThrow(agreementMissing);

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(needsAgreement(tts(url, agreed))).toBe(true);
    expect(getCloudTtsStatusBadge(tts(url, agreed), 'en')).toEqual({
      ready: false,
      label: MESSAGES.en.settings.cloudBadgeAgreement,
    });
  });

  it('sends page text after the user agreed, and to this computer without asking', async () => {
    for (const [url, agreed] of [
      ['https://api.example.com/v1', 'api.example.com'],
      ['http://127.0.0.1:9000/v1', ''],
      ['http://localhost:9000/v1', ''],
      ['http://[::1]:9000/v1', ''],
    ] as const) {
      const ttsFetch = audioFetch();
      await speak(tts(url, agreed), ttsFetch);
      expect(ttsFetch).toHaveBeenCalledTimes(1);

      const llmFetch = refineFetch();
      await refineDocumentBlocks(doc, llm(url, agreed), { fetchImpl: llmFetch });
      expect(llmFetch).toHaveBeenCalled();
      expect(needsAgreement(tts(url, agreed))).toBe(false);
    }
  });

  it('tests the voice with the sample sentence only, before the user agrees', async () => {
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      expect(JSON.parse(String(init?.body)).input).toBe('Hello, WebReader Cloud TTS is ready.');
      return new Response(new Uint8Array(8));
    }) as unknown as typeof fetch;
    const result = await testCloudTtsConnection(tts('https://api.example.com/v1', ''), fetchImpl, 'en');
    expect(result.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('asks again for every other cloud provider', () => {
    const agreedTts = { ...DEFAULT_CLOUD_TTS_CONFIG, agreedHost: 'dashscope.aliyuncs.com' };
    expect(needsAgreement(agreedTts)).toBe(false);
    for (const preset of CLOUD_TTS_PRESETS.filter((p) => p.baseUrl && !p.baseUrl.includes('//dashscope.aliyuncs.com'))) {
      expect(needsAgreement(applyCloudTtsPreset(agreedTts, preset)), preset.id).toBe(true);
    }
    for (const preset of LLM_PROVIDER_PRESETS.filter((p) => p.baseUrl)) {
      expect(needsAgreement(applyLlmPreset(DEFAULT_LLM_CONFIG, preset)), preset.id).toBe(preset.group === 'cloud');
    }
  });

  it('names the provider and the host', () => {
    expect(describeDestination('通义千问（阿里云百炼）', 'https://dashscope.aliyuncs.com/v1')).toBe(
      '通义千问 (dashscope.aliyuncs.com)',
    );
    expect(describeDestination(null, 'https://tts.example.com:8443/v1')).toBe('tts.example.com:8443');
  });
});
