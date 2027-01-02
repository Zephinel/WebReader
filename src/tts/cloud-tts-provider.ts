import { assertMaySendText, getHost, hasAgreedToSend, isUnencrypted } from '../shared/endpoint';
import { resolveCloudTtsPreset } from '../shared/catalog';
import { pickLocaleText } from '../shared/i18n';
import type { CloudTtsConfig, SpeechChunk, UiLocale } from '../shared/types';
import type { AudioPayload, SynthesizeOptions, TtsProvider } from './provider';

export interface CloudTtsHealthResult {
  ok: boolean;
  message: string;
  latencyMs: number;
  audio?: {
    buffer: ArrayBuffer;
    mimeType: string;
  };
}

function normalizeUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

function resolveOpenAiSpeechUrl(rawBaseUrl: string): string {
  const normalized = normalizeUrl(rawBaseUrl);
  if (/\/(audio\/speech|tts)$/i.test(normalized)) {
    return normalized;
  }
  return `${normalized}/audio/speech`;
}

function decodeBase64ToArrayBuffer(base64: string): ArrayBuffer {
  const clean = base64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function detectAudioMimeFromBytes(buffer: ArrayBuffer, fallback = 'audio/mpeg'): string {
  const view = new Uint8Array(buffer.slice(0, 12));
  // RIFF....WAVE
  if (view.length >= 4 && view[0] === 0x52 && view[1] === 0x49 && view[2] === 0x46 && view[3] === 0x46) {
    return 'audio/wav';
  }
  // OggS
  if (view.length >= 4 && view[0] === 0x4f && view[1] === 0x67 && view[2] === 0x67 && view[3] === 0x53) {
    return 'audio/ogg';
  }
  // fLaC
  if (view.length >= 4 && view[0] === 0x66 && view[1] === 0x4c && view[2] === 0x61 && view[3] === 0x43) {
    return 'audio/flac';
  }
  return fallback;
}

function formatOpenAiVoice(config: CloudTtsConfig): string {
  const voice = config.voice.trim();
  const model = config.model.trim();
  // SiliconFlow built-in voices require `${model}:${voice}` format (e.g. `FunAudioLLM/CosyVoice2-0.5B:anna`),
  // whereas user-uploaded voices already include `:` (e.g. `speech:...`).
  if (config.presetId === 'siliconflow' && voice && model && !voice.includes(':')) {
    return `${model}:${voice}`;
  }
  return voice;
}

function isDashScopeSpeechSynthesizerModel(model: string): boolean {
  const m = model.trim().toLowerCase();
  return m.startsWith('qwen-audio-') || m.startsWith('cosyvoice');
}

function resolveDashScopeTtsUrl(rawBaseUrl: string, model: string): string {
  const normalized = normalizeUrl(rawBaseUrl);
  if (isDashScopeSpeechSynthesizerModel(model)) {
    return normalized.replace(
      /\/api\/v1\/services\/aigc\/multimodal-generation\/generation$/i,
      '/api/v1/services/audio/tts/SpeechSynthesizer',
    );
  }
  return normalized;
}

/**
 * Opt-in Cloud TTS provider supporting three HTTPS wire protocols behind one `TtsProvider` (D-10):
 * - `openai-speech`: SiliconFlow, DeepInfra, StepFun, and custom `/v1/audio/speech` gateways.
 * - `dashscope-multimodal`: Alibaba Cloud Model Studio (`qwen3-tts-flash` via
 *   `multimodal-generation/generation`, and `qwen-audio-*` via `audio/tts/SpeechSynthesizer`).
 * - `fish-tts`: Fish Audio (`s3-pro`, `s3-pro-free`, `s2.1-pro`, `s2-pro` via `POST /v1/tts`).
 *
 * Excluded from `auto` routing so page text stays on-device unless explicitly selected.
 * Throws an `Error` if required credentials/settings are missing or the remote request fails.
 */
export class CloudTtsProvider implements TtsProvider {
  readonly id = 'cloud-tts' as const;
  readonly label = '云端 TTS';
  readonly mode = 'audio' as const;

  private getConfig: () => CloudTtsConfig;
  private fetchImpl: typeof fetch;

  constructor(
    getConfig: () => CloudTtsConfig,
    fetchImpl: typeof fetch = (...args) => globalThis.fetch(...args),
  ) {
    this.getConfig = getConfig;
    this.fetchImpl = fetchImpl;
  }

  async isReady(): Promise<boolean> {
    const cfg = this.getConfig();
    if (!cfg.baseUrl.trim() || !cfg.model.trim()) return false;
    if (!cfg.apiKey.trim() && cfg.presetId !== 'custom') return false;
    return !isUnencrypted(cfg.baseUrl) && hasAgreedToSend(cfg);
  }

  async synthesize(chunk: SpeechChunk, opts: SynthesizeOptions): Promise<AudioPayload> {
    const locale = opts.locale ?? 'zh';
    const cfg = this.getConfig();
    if (!cfg.baseUrl.trim()) {
      throw new Error(
        pickLocaleText(locale, '请先填写云端 TTS 接口地址', 'Enter the Cloud TTS Endpoint URL first'),
      );
    }
    if (!cfg.model.trim()) {
      throw new Error(
        pickLocaleText(locale, '请先选择或填写云端 TTS 模型', 'Select or enter a Cloud TTS model first'),
      );
    }
    if (!cfg.apiKey.trim() && cfg.presetId !== 'custom') {
      throw new Error(
        pickLocaleText(locale, '请先填写云端 TTS API Key', 'Enter your Cloud TTS API Key first'),
      );
    }

    assertMaySendText(cfg, locale);

    switch (cfg.protocol) {
      case 'dashscope-multimodal':
        return this.synthesizeDashScope(cfg, chunk, opts);
      case 'fish-tts':
        return this.synthesizeFishAudio(cfg, chunk, opts);
      case 'openai-speech':
      default:
        return this.synthesizeOpenAiSpeech(cfg, chunk, opts);
    }
  }

  private async synthesizeOpenAiSpeech(
    cfg: CloudTtsConfig,
    chunk: SpeechChunk,
    opts: SynthesizeOptions,
  ): Promise<AudioPayload> {
    const url = resolveOpenAiSpeechUrl(cfg.baseUrl);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (cfg.apiKey.trim()) {
      headers.Authorization = `Bearer ${cfg.apiKey.trim()}`;
    }

    const voice = formatOpenAiVoice(cfg);
    const model = cfg.model.trim();
    const isStepFun = cfg.presetId === 'stepfun';
    const isDeepInfraNonKokoro =
      cfg.presetId === 'deepinfra' && !model.toLowerCase().includes('kokoro');
    const speed = isStepFun
      ? Math.min(2.0, Math.max(0.5, opts.rate || 1.0))
      : Math.min(4.0, Math.max(0.25, opts.rate || 1.0));
    const payload: Record<string, unknown> = {
      model,
      input: chunk.text,
      response_format: 'mp3',
    };
    if (!isDeepInfraNonKokoro) {
      payload.speed = speed;
    }
    if (voice) {
      payload.voice = voice;
    }
    // StepFun official `POST /v1/audio/speech` has no top-level `language` field,
    // and recommends `text_normalization: 'enhanced'` for reading numbers/dates/symbols cleanly.
    if (isStepFun) {
      payload.text_normalization = 'enhanced';
    }

    const res = await this.fetchImpl(url, {
      method: 'POST',
      headers,
      signal: opts.signal,
      body: JSON.stringify(payload),
    });

    const locale = opts.locale ?? 'zh';
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(
        pickLocaleText(
          locale,
          `云端 TTS 请求失败，HTTP ${res.status}${errText ? `：${errText.slice(0, 260)}` : ''}`,
          `Cloud TTS request failed (HTTP ${res.status})${errText ? `: ${errText.slice(0, 260)}` : ''}`,
        ),
      );
    }

    const buffer = await res.arrayBuffer();
    if (buffer.byteLength === 0) {
      throw new Error(
        pickLocaleText(locale, '云端 TTS 返回了空音频数据', 'Cloud TTS returned empty audio'),
      );
    }
    const headerMime = res.headers.get('content-type')?.split(';')[0]?.trim();
    const mimeType =
      headerMime && headerMime.startsWith('audio/')
        ? headerMime
        : detectAudioMimeFromBytes(buffer);
    return { kind: 'encoded', buffer, mimeType };
  }

  private async synthesizeDashScope(
    cfg: CloudTtsConfig,
    chunk: SpeechChunk,
    opts: SynthesizeOptions,
  ): Promise<AudioPayload> {
    const model = cfg.model.trim();
    const isSpeechSynthesizer = isDashScopeSpeechSynthesizerModel(model);
    const url = resolveDashScopeTtsUrl(cfg.baseUrl, model);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey.trim()}`,
    };

    const input: Record<string, unknown> = isSpeechSynthesizer
      ? {
          text: chunk.text,
          format: 'mp3',
          sample_rate: 24000,
          rate: Math.min(2.0, Math.max(0.5, opts.rate || 1.0)),
        }
      : {
          text: chunk.text,
          language_type:
            chunk.lang === 'zh' ? 'Chinese' : chunk.lang === 'en' ? 'English' : 'Auto',
        };
    if (cfg.voice.trim()) {
      input.voice = cfg.voice.trim();
    }

    const body = {
      model,
      input,
    };

    const res = await this.fetchImpl(url, {
      method: 'POST',
      headers,
      signal: opts.signal,
      body: JSON.stringify(body),
    });

    const locale = opts.locale ?? 'zh';
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const regionHint =
        res.status === 401
          ? pickLocaleText(
              locale,
              '（北京区与新加坡区 API Key 不通用）',
              ' (Beijing and Singapore API keys are not interchangeable)',
            )
          : '';
      throw new Error(
        pickLocaleText(
          locale,
          `阿里云百炼请求失败，HTTP ${res.status}${regionHint}${errText ? `：${errText.slice(0, 260)}` : ''}`,
          `Alibaba DashScope request failed, HTTP ${res.status}${regionHint}${errText ? `: ${errText.slice(0, 260)}` : ''}`,
        ),
      );
    }

    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.startsWith('audio/')) {
      const buffer = await res.arrayBuffer();
      return { kind: 'encoded', buffer, mimeType: contentType.split(';')[0] || 'audio/wav' };
    }

    const data = (await res.json()) as {
      code?: string;
      message?: string;
      output?: {
        audio?: {
          url?: string;
          data?: string;
        };
      };
    };

    const inlineBase64 = data.output?.audio?.data;
    if (typeof inlineBase64 === 'string' && inlineBase64.trim().length > 0) {
      const buffer = decodeBase64ToArrayBuffer(inlineBase64);
      return {
        kind: 'encoded',
        buffer,
        mimeType: detectAudioMimeFromBytes(buffer, 'audio/wav'),
      };
    }

    const audioUrl = data.output?.audio?.url;
    if (typeof audioUrl === 'string' && audioUrl.trim().length > 0) {
      // DashScope names the audio file with `http://`. The same file is served over HTTPS (D-21).
      const audioRes = await this.fetchImpl(audioUrl.trim().replace(/^http:/i, 'https:'), {
        method: 'GET',
        signal: opts.signal,
      });
      if (!audioRes.ok) {
        throw new Error(
          pickLocaleText(
            locale,
            `下载百炼合成音频失败 (HTTP ${audioRes.status})`,
            `Failed to download DashScope audio (HTTP ${audioRes.status})`,
          ),
        );
      }
      const buffer = await audioRes.arrayBuffer();
      if (buffer.byteLength === 0) {
        throw new Error(
          pickLocaleText(locale, '百炼返回的音频文件为空', 'DashScope returned an empty audio file'),
        );
      }
      const audioHeaderMime = audioRes.headers.get('content-type')?.split(';')[0]?.trim();
      const mimeType =
        audioHeaderMime && audioHeaderMime.startsWith('audio/')
          ? audioHeaderMime
          : detectAudioMimeFromBytes(buffer, 'audio/wav');
      return { kind: 'encoded', buffer, mimeType };
    }

    throw new Error(
      pickLocaleText(
        locale,
        `阿里云百炼未返回音频数据${data.message ? `：${data.message}` : data.code ? ` (${data.code})` : ''}`,
        `Alibaba DashScope returned no audio data${data.message ? `: ${data.message}` : data.code ? ` (${data.code})` : ''}`,
      ),
    );
  }

  private async synthesizeFishAudio(
    cfg: CloudTtsConfig,
    chunk: SpeechChunk,
    opts: SynthesizeOptions,
  ): Promise<AudioPayload> {
    const url = normalizeUrl(cfg.baseUrl);
    const model = cfg.model.trim() || 's3-pro';
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey.trim()}`,
      model,
    };

    const body: Record<string, unknown> = {
      text: chunk.text,
      format: 'mp3',
      normalize: true,
      latency: 'balanced',
    };
    if (cfg.voice.trim()) {
      body.reference_id = cfg.voice.trim();
    }
    // Fish Audio `ProsodyControl` accepts speed in [0.5, 2.0] on paid models, whereas
    // free developer tiers (`s3-pro-free`, `s2.1-pro-free`) return HTTP 400 on custom speed.
    const clampedSpeed = Math.min(2.0, Math.max(0.5, opts.rate || 1.0));
    if (!model.toLowerCase().endsWith('-free') && Math.abs(clampedSpeed - 1.0) > 0.01) {
      body.prosody = { speed: clampedSpeed };
    }

    const res = await this.fetchImpl(url, {
      method: 'POST',
      headers,
      signal: opts.signal,
      body: JSON.stringify(body),
    });

    const locale = opts.locale ?? 'zh';
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(
        pickLocaleText(
          locale,
          `Fish Audio 请求失败，HTTP ${res.status}${errText ? `：${errText.slice(0, 260)}` : ''}`,
          `Fish Audio request failed (HTTP ${res.status})${errText ? `: ${errText.slice(0, 260)}` : ''}`,
        ),
      );
    }

    const buffer = await res.arrayBuffer();
    if (buffer.byteLength === 0) {
      throw new Error(
        pickLocaleText(locale, 'Fish Audio 返回了空音频数据', 'Fish Audio returned empty audio'),
      );
    }
    return {
      kind: 'encoded',
      buffer,
      mimeType: detectAudioMimeFromBytes(buffer, 'audio/mpeg'),
    };
  }
}

/**
 * Runs a short sample synthesis against the configured Cloud TTS endpoint (18 s timeout)
 * so the user can verify credentials, model, voice, and hear a live preview in Settings (D-10).
 * Never throws. Returns `{ ok: false, message, latencyMs }` on validation, network, or HTTP errors.
 */
export async function testCloudTtsConnection(
  config: CloudTtsConfig,
  fetchImpl: typeof fetch = (...args) => globalThis.fetch(...args),
  locale: UiLocale = 'zh',
): Promise<CloudTtsHealthResult> {
  const startedAt = Date.now();
  const preset = resolveCloudTtsPreset(config);
  const effectiveConfig: CloudTtsConfig = {
    ...config,
    protocol: config.protocol || preset.protocol,
    baseUrl: config.baseUrl.trim() || preset.baseUrl,
  };

  if (!effectiveConfig.baseUrl) {
    return {
      ok: false,
      message: pickLocaleText(locale, '请先填写接口地址', 'Enter Endpoint URL first'),
      latencyMs: 0,
    };
  }
  if (!effectiveConfig.model.trim()) {
    return {
      ok: false,
      message: pickLocaleText(locale, '请先选择或填写模型名称', 'Select or enter a model name first'),
      latencyMs: 0,
    };
  }
  if (!effectiveConfig.apiKey.trim() && effectiveConfig.presetId !== 'custom') {
    return {
      ok: false,
      message: pickLocaleText(locale, '请先填写 API Key', 'Enter API Key first'),
      latencyMs: 0,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18_000);

  try {
    // The test sends only the sample below and no page text, so it needs no agreement (D-20).
    const testConfig = { ...effectiveConfig, agreedHost: getHost(effectiveConfig.baseUrl) };
    const provider = new CloudTtsProvider(() => testConfig, fetchImpl);
    const sampleChunk: SpeechChunk = {
      index: 0,
      blockId: 'sample',
      sentenceIndex: 0,
      text: pickLocaleText(
        locale,
        '你好，WebReader 云端语音已就绪。',
        'Hello, WebReader Cloud TTS is ready.',
      ),
      lang: locale === 'en' ? 'en' : 'mixed',
    };
    const payload = await provider.synthesize(sampleChunk, {
      rate: 1.0,
      locale,
      signal: controller.signal,
    });
    const latencyMs = Date.now() - startedAt;
    if (payload.kind !== 'encoded') {
      return {
        ok: true,
        message: pickLocaleText(locale, `连接成功（${latencyMs} ms）`, `Connected (${latencyMs} ms)`),
        latencyMs,
      };
    }
    const kb = (payload.buffer.byteLength / 1024).toFixed(1);
    return {
      ok: true,
      message: pickLocaleText(
        locale,
        `合成成功（${kb} KB · ${latencyMs} ms）`,
        `Preview ready (${kb} KB · ${latencyMs} ms)`,
      ),
      latencyMs,
      audio: { buffer: payload.buffer, mimeType: payload.mimeType },
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const reason =
      err instanceof Error
        ? err.name === 'AbortError'
          ? pickLocaleText(locale, '请求超时 (>18s)', 'Request timed out (>18s)')
          : err.message
        : String(err);
    return {
      ok: false,
      message: reason,
      latencyMs,
    };
  } finally {
    clearTimeout(timer);
  }
}
