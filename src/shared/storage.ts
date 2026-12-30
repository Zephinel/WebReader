import type {
  CloudTtsConfig,
  LlmConfig,
  LocalModelsConfig,
  SidecarConfig,
  WebReaderSettings,
} from './types';

export const STORAGE_KEY = 'webreader_settings_v1';

/**
 * Fast Apple Silicon M1+ preset using `mlx-audio` + `Kokoro-82M-bf16` (~4-5x real-time on M1) (D-7).
 * Enabled by default so `auto` routing seamlessly accelerates whenever the local Sidecar is running.
 */
export const MLX_KOKORO_SIDECAR_PRESET: SidecarConfig = {
  enabled: true,
  baseUrl: 'http://127.0.0.1:8000/v1',
  model: 'mlx-community/Kokoro-82M-bf16',
  voice: 'zf_xiaoxiao',
  apiKey: '',
};

/**
 * High-expressiveness Sidecar preset targeting Apple Silicon `mlx-audio` running
 * `Qwen3-TTS-0.6B` over an OpenAI-compatible `/v1/audio/speech` endpoint (D-6, D-7).
 */
export const MLX_QWEN3_SIDECAR_PRESET: SidecarConfig = {
  enabled: true,
  baseUrl: 'http://127.0.0.1:8000/v1',
  model: 'mlx-community/Qwen3-TTS-12Hz-0.6B-CustomVoice-8bit',
  voice: 'Vivian',
  apiKey: '',
};

export const DEFAULT_LOCAL_MODELS: LocalModelsConfig = {
  miliVoice: 'suqing',
  kokoroVoice: 'zf_001',
  kokoroDevice: 'auto',
};

export const DEFAULT_CLOUD_TTS_CONFIG: CloudTtsConfig = {
  presetId: 'dashscope-cn',
  protocol: 'dashscope-multimodal',
  baseUrl: 'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation',
  model: 'qwen-audio-4-tts',
  voice: 'Cherry',
  apiKey: '',
};

export const OLLAMA_LLM_PRESET: Pick<LlmConfig, 'provider' | 'baseUrl' | 'model' | 'apiKey'> = {
  provider: 'ollama',
  baseUrl: 'http://127.0.0.1:11434/v1',
  model: 'qwen2.5:7b',
  apiKey: '',
};

export const LM_STUDIO_LLM_PRESET: Pick<LlmConfig, 'provider' | 'baseUrl' | 'model' | 'apiKey'> = {
  provider: 'ollama',
  baseUrl: 'http://127.0.0.1:1234/v1',
  model: 'local-model',
  apiKey: '',
};

export const DEFAULT_LLM_CONFIG: LlmConfig = {
  autoRefine: false,
  rewriteComplexBlocks: true,
  provider: 'chrome-ai',
  baseUrl: OLLAMA_LLM_PRESET.baseUrl,
  model: OLLAMA_LLM_PRESET.model,
  apiKey: '',
};

export const DEFAULT_SETTINGS: WebReaderSettings = {
  routingMode: 'auto',
  playbackRate: 1.0,
  codeBlockPolicy: 'placeholder',
  autoScroll: true,
  sidecar: { ...MLX_KOKORO_SIDECAR_PRESET },
  cloudTts: { ...DEFAULT_CLOUD_TTS_CONFIG },
  localModels: { ...DEFAULT_LOCAL_MODELS },
  llm: { ...DEFAULT_LLM_CONFIG },
};

export function createRecommendedSettings(): WebReaderSettings {
  return {
    ...DEFAULT_SETTINGS,
    sidecar: { ...MLX_KOKORO_SIDECAR_PRESET },
    cloudTts: { ...DEFAULT_CLOUD_TTS_CONFIG },
    localModels: { ...DEFAULT_LOCAL_MODELS },
    llm: { ...DEFAULT_LLM_CONFIG },
  };
}

export function mergeSettings(
  current: WebReaderSettings,
  patch: Partial<WebReaderSettings>,
): WebReaderSettings {
  return {
    ...current,
    ...patch,
    sidecar: patch.sidecar
      ? { ...current.sidecar, ...patch.sidecar }
      : { ...current.sidecar },
    cloudTts: patch.cloudTts
      ? { ...current.cloudTts, ...patch.cloudTts }
      : { ...current.cloudTts },
    localModels: patch.localModels
      ? { ...current.localModels, ...patch.localModels }
      : { ...current.localModels },
    llm: patch.llm
      ? { ...current.llm, ...patch.llm }
      : { ...current.llm },
  };
}

export async function loadSettings(): Promise<WebReaderSettings> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    return createRecommendedSettings();
  }
  const result = await chrome.storage.local.get(STORAGE_KEY);
  const stored = result[STORAGE_KEY] as Partial<WebReaderSettings> | undefined;
  if (!stored) {
    return createRecommendedSettings();
  }
  return mergeSettings(DEFAULT_SETTINGS, stored);
}

export async function saveSettings(
  patch: Partial<WebReaderSettings>,
): Promise<WebReaderSettings> {
  const current = await loadSettings();
  const next = mergeSettings(current, patch);
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.set({ [STORAGE_KEY]: next });
  }
  return next;
}
