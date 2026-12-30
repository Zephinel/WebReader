import type { SidecarConfig, SpeechChunk } from '../shared/types';
import type { AudioPayload, SynthesizeOptions, TtsProvider } from './provider';

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

export interface SidecarHealthResult {
  ok: boolean;
  message: string;
  latencyMs: number;
}

export async function testSidecarConnection(
  config: SidecarConfig,
  fetchImpl: typeof fetch = (...args) => globalThis.fetch(...args),
): Promise<SidecarHealthResult> {
  const baseUrl = normalizeBaseUrl(config.baseUrl);
  if (!baseUrl) {
    return { ok: false, message: '请输入 Sidecar Base URL（例如 http://127.0.0.1:8000/v1）', latencyMs: 0 };
  }

  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    const headers: Record<string, string> = {};
    if (config.apiKey.trim()) {
      headers.Authorization = `Bearer ${config.apiKey.trim()}`;
    }

    const res = await fetchImpl(`${baseUrl}/models`, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });

    const latencyMs = Date.now() - startedAt;
    if (res.ok || res.status === 404) {
      // Some lightweight /v1/audio/speech servers don't implement /v1/models (returning 404),
      // which still confirms the local HTTP port is reachable.
      return {
        ok: true,
        message: `连接成功（HTTP ${res.status}，${latencyMs} ms）`,
        latencyMs,
      };
    }

    return {
      ok: false,
      message: `服务返回 HTTP ${res.status}，请检查端点或 API Key`,
      latencyMs,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const reason = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      message: `无法连接到 ${baseUrl}（${reason}）`,
      latencyMs,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Tier 1 TTS provider calling any OpenAI-compatible `/v1/audio/speech` server,
 * including Apple Silicon `mlx-audio` running `Qwen3-TTS-0.6B`, OmniVoice, or VoxCPM2 (D-4, D-6).
 */
export class OpenAiSidecarProvider implements TtsProvider {
  readonly id = 'sidecar' as const;
  readonly label = 'Local Sidecar (OpenAI API)';
  readonly mode = 'audio' as const;

  private getConfig: () => SidecarConfig;
  private fetchImpl: typeof fetch;
  private lastHealthyAt = 0;
  private lastHealthy = false;

  constructor(
    getConfig: () => SidecarConfig,
    fetchImpl: typeof fetch = (...args) => globalThis.fetch(...args),
  ) {
    this.getConfig = getConfig;
    this.fetchImpl = fetchImpl;
  }

  invalidateHealth(): void {
    this.lastHealthyAt = 0;
  }

  async isReady(): Promise<boolean> {
    const config = this.getConfig();
    if (!config.enabled || !normalizeBaseUrl(config.baseUrl)) return false;

    const now = Date.now();
    if (now - this.lastHealthyAt < 60_000) {
      return this.lastHealthy;
    }

    const probe = await testSidecarConnection(config, this.fetchImpl);
    this.lastHealthyAt = now;
    this.lastHealthy = probe.ok;
    return probe.ok;
  }

  async synthesize(chunk: SpeechChunk, opts: SynthesizeOptions): Promise<AudioPayload> {
    const config = this.getConfig();
    const baseUrl = normalizeBaseUrl(config.baseUrl);
    if (!baseUrl) {
      throw new Error('Sidecar baseUrl is empty.');
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (config.apiKey.trim()) {
      headers.Authorization = `Bearer ${config.apiKey.trim()}`;
    }

    const model = config.model || 'tts-1';
    const isKokoro = model.toLowerCase().includes('kokoro');
    let voice = opts.voice || config.voice || (isKokoro ? 'zf_xiaoxiao' : 'Vivian');

    // Kokoro requires matching lang_code (`z` for Mandarin, `a` for American English)
    // and pairs best with an English voice on pure English chunks.
    const bodyPayload: Record<string, unknown> = {
      model,
      input: chunk.text,
      voice,
      response_format: 'wav',
      speed: opts.rate,
    };

    if (isKokoro) {
      if (chunk.lang === 'en') {
        bodyPayload.lang_code = 'a';
        if (/^z[fm]_/.test(voice)) {
          bodyPayload.voice = 'af_heart';
        }
      } else {
        bodyPayload.lang_code = 'z';
      }
    }

    const doFetch = this.fetchImpl;
    const res = await doFetch(`${baseUrl}/audio/speech`, {
      method: 'POST',
      headers,
      signal: opts.signal,
      body: JSON.stringify(bodyPayload),
    });

    if (!res.ok) {
      this.lastHealthy = false;
      this.lastHealthyAt = Date.now();
      throw new Error(`Sidecar /audio/speech failed with HTTP ${res.status}`);
    }

    const buffer = await res.arrayBuffer();
    if (buffer.byteLength === 0) {
      throw new Error('Sidecar returned empty audio payload.');
    }
    const mimeType = res.headers.get('content-type') || 'audio/wav';
    return {
      kind: 'encoded',
      buffer,
      mimeType,
    };
  }
}
