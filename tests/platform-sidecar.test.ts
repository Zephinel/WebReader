import { describe, expect, it, vi } from 'vitest';
import {
  createRecommendedSettings,
  detectHostPlatform,
  MLX_KOKORO_SIDECAR_PRESET,
  WINDOWS_KOKORO_SIDECAR_PRESET,
} from '../src/shared/storage';
import type { SpeechChunk } from '../src/shared/types';
import { OpenAiSidecarProvider } from '../src/tts/openai-sidecar-provider';

const zhChunk: SpeechChunk = {
  index: 0,
  blockId: 'b-1',
  sentenceIndex: 0,
  text: '你好，这是 Windows 本机加速测试。',
  lang: 'mixed',
};

const enChunk: SpeechChunk = {
  index: 1,
  blockId: 'b-2',
  sentenceIndex: 0,
  text: 'Hello from Windows local Sidecar.',
  lang: 'en',
};

describe('Cross-platform Sidecar presets and OpenAiSidecarProvider (D-11)', () => {
  it('detects Windows, macOS, and Linux host platforms accurately', () => {
    expect(detectHostPlatform('Win32')).toBe('windows');
    expect(detectHostPlatform('Windows')).toBe('windows');
    expect(detectHostPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('windows');
    expect(detectHostPlatform('MacIntel')).toBe('macos');
    expect(detectHostPlatform('macOS')).toBe('macos');
    expect(detectHostPlatform('Linux x86_64')).toBe('linux');
  });

  it('selects OS-appropriate default Sidecar preset in createRecommendedSettings', () => {
    const winSettings = createRecommendedSettings('windows');
    expect(winSettings.sidecar).toEqual(WINDOWS_KOKORO_SIDECAR_PRESET);
    expect(winSettings.sidecar.baseUrl).toBe('http://127.0.0.1:8880/v1');
    expect(winSettings.sidecar.model).toBe('kokoro');

    const macSettings = createRecommendedSettings('macos');
    expect(macSettings.sidecar).toEqual(MLX_KOKORO_SIDECAR_PRESET);
    expect(macSettings.sidecar.baseUrl).toBe('http://127.0.0.1:8000/v1');
    expect(macSettings.sidecar.model).toBe('mlx-community/Kokoro-82M-bf16');
  });

  it('sends clean OpenAI payload without `lang_code` for Windows Kokoro-FastAPI while auto-swapping English voice', async () => {
    const wavBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00]);
    const bodies: Array<Record<string, unknown>> = [];
    const urls: string[] = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      urls.push(String(input));
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(wavBytes, { status: 200, headers: { 'Content-Type': 'audio/wav' } });
    }) as unknown as typeof fetch;

    const provider = new OpenAiSidecarProvider(() => WINDOWS_KOKORO_SIDECAR_PRESET, fetchMock);
    await provider.synthesize(zhChunk, { rate: 1.0, signal: new AbortController().signal });
    await provider.synthesize(enChunk, { rate: 1.2, signal: new AbortController().signal });

    expect(urls[0]).toBe('http://127.0.0.1:8880/v1/audio/speech');
    expect(bodies[0]?.model).toBe('kokoro');
    expect(bodies[0]?.voice).toBe('zf_xiaoxiao');
    expect(bodies[0]?.lang_code).toBeUndefined();

    expect(bodies[1]?.voice).toBe('af_heart');
    expect(bodies[1]?.lang_code).toBeUndefined();
    expect(bodies[1]?.speed).toBe(1.2);
  });

  it('keeps explicit `lang_code` (`z` / `a`) for Apple Silicon mlx-audio Kokoro preset', async () => {
    const wavBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00]);
    const bodies: Array<Record<string, unknown>> = [];

    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(wavBytes, { status: 200, headers: { 'Content-Type': 'audio/wav' } });
    }) as unknown as typeof fetch;

    const provider = new OpenAiSidecarProvider(() => MLX_KOKORO_SIDECAR_PRESET, fetchMock);
    await provider.synthesize(zhChunk, { rate: 1.0, signal: new AbortController().signal });
    await provider.synthesize(enChunk, { rate: 1.0, signal: new AbortController().signal });

    expect(bodies[0]?.lang_code).toBe('z');
    expect(bodies[0]?.voice).toBe('zf_xiaoxiao');
    expect(bodies[1]?.lang_code).toBe('a');
    expect(bodies[1]?.voice).toBe('af_heart');
  });
});
