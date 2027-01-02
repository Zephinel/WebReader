import type {
  CloudTtsConfig,
  LlmConfig,
  LocalModelsConfig,
  SidecarConfig,
  WebReaderSettings,
} from './types';

export const STORAGE_KEY = 'webreader_settings_v1';

export type HostPlatform = 'macos' | 'windows' | 'linux';

/**
 * Detects the host OS safely across browser windows, MV3 service workers, offscreen documents,
 * and Node/Vitest environments so default local Sidecar presets match the user's platform (D-11).
 * Pass `overrideHint` to classify an explicit platform or user-agent string. Defaults to `'macos'`
 * when the host platform cannot be identified.
 */
export function detectHostPlatform(overrideHint?: string): HostPlatform {
  let raw = overrideHint;
  if (raw === undefined && typeof navigator !== 'undefined') {
    const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
    raw = nav.userAgentData?.platform || nav.platform || nav.userAgent || '';
  }
  const hint = (raw ?? '').toLowerCase();
  if (hint.includes('win')) return 'windows';
  if (hint.includes('mac') || hint.includes('darwin')) return 'macos';
  if (hint.includes('linux') || hint.includes('x11') || hint.includes('cros')) return 'linux';
  return 'macos';
}

/**
 * Fast Apple Silicon M1+ preset using `mlx-audio` + `Kokoro-82M-bf16` (~4-5x real-time on M1) (D-7).
 * Enabled by default on macOS so `auto` routing seamlessly accelerates whenever the local Sidecar is running.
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

/**
 * Default Windows / Linux local Sidecar preset targeting `Kokoro-FastAPI` (CUDA GPU or CPU ONNX)
 * on its standard OpenAI-compatible port `127.0.0.1:8880/v1` (D-11).
 */
export const WINDOWS_KOKORO_SIDECAR_PRESET: SidecarConfig = {
  enabled: true,
  baseUrl: 'http://127.0.0.1:8880/v1',
  model: 'kokoro',
  voice: 'zf_xiaoxiao',
  apiKey: '',
};

/**
 * High-expressiveness Windows / Linux CUDA Sidecar preset targeting a local OpenAI-compatible
 * `Qwen3-TTS-0.6B` server on `127.0.0.1:8000/v1` (D-11).
 */
export const WINDOWS_QWEN3_SIDECAR_PRESET: SidecarConfig = {
  enabled: true,
  baseUrl: 'http://127.0.0.1:8000/v1',
  model: 'Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice',
  voice: 'Vivian',
  apiKey: '',
};

export function getDefaultSidecarPreset(platform: HostPlatform = detectHostPlatform()): SidecarConfig {
  return platform === 'macos'
    ? { ...MLX_KOKORO_SIDECAR_PRESET }
    : { ...WINDOWS_KOKORO_SIDECAR_PRESET };
}

export const DEFAULT_LOCAL_MODELS: LocalModelsConfig = {
  miliVoice: 'suqing',
  kokoroVoice: 'zf_001',
  kokoroDevice: 'auto',
};

export const DEFAULT_CLOUD_TTS_CONFIG: CloudTtsConfig = {
  presetId: 'dashscope-cn',
  protocol: 'dashscope-multimodal',
  baseUrl: 'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation',
  agreedHost: '',
  model: 'qwen3-tts-flash',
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
  agreedHost: '',
  model: OLLAMA_LLM_PRESET.model,
  apiKey: '',
};

export const DEFAULT_SETTINGS: WebReaderSettings = {
  theme: 'system',
  language: 'auto',
  routingMode: 'auto',
  playbackRate: 1.0,
  codeBlockPolicy: 'placeholder',
  autoScroll: true,
  sidecar: getDefaultSidecarPreset(),
  cloudTts: { ...DEFAULT_CLOUD_TTS_CONFIG },
  localModels: { ...DEFAULT_LOCAL_MODELS },
  llm: { ...DEFAULT_LLM_CONFIG },
};

export function createRecommendedSettings(
  platform: HostPlatform = detectHostPlatform(),
): WebReaderSettings {
  return {
    ...DEFAULT_SETTINGS,
    sidecar: getDefaultSidecarPreset(platform),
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

let cachedSettings: WebReaderSettings | null = null;
let inflightLoad: Promise<WebReaderSettings> | null = null;
let storageListenerAttached = false;

function ensureStorageCacheListener(): void {
  if (storageListenerAttached) return;
  try {
    if (typeof chrome === 'undefined' || !chrome.storage?.onChanged?.addListener) return;
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local' || !changes[STORAGE_KEY]) return;
      const next = changes[STORAGE_KEY].newValue as Partial<WebReaderSettings> | undefined;
      cachedSettings = next ? mergeSettings(DEFAULT_SETTINGS, next) : createRecommendedSettings();
    });
    storageListenerAttached = true;
  } catch {
    // Ignore invalidated extension context after extension reload.
  }
}

/**
 * Returns the cached `WebReaderSettings` in memory if already hydrated, falling back to
 * `chrome.storage.local` once per extension context lifecycle and staying synced via
 * `chrome.storage.onChanged`. Eliminates repeated storage IPC round-trips on hot paths.
 */
export async function loadSettings(): Promise<WebReaderSettings> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    return createRecommendedSettings();
  }
  ensureStorageCacheListener();
  if (cachedSettings) return cachedSettings;
  if (!inflightLoad) {
    try {
      inflightLoad = chrome.storage.local
        .get(STORAGE_KEY)
        .then((result) => {
          const stored = result[STORAGE_KEY] as Partial<WebReaderSettings> | undefined;
          cachedSettings = stored
            ? mergeSettings(DEFAULT_SETTINGS, stored)
            : createRecommendedSettings();
          return cachedSettings;
        })
        .catch(() => createRecommendedSettings())
        .finally(() => {
          inflightLoad = null;
        });
    } catch {
      return createRecommendedSettings();
    }
  }
  return inflightLoad;
}

export async function saveSettings(
  patch: Partial<WebReaderSettings>,
): Promise<WebReaderSettings> {
  const current = await loadSettings();
  const next = mergeSettings(current, patch);
  cachedSettings = next;
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.set({ [STORAGE_KEY]: next });
  }
  return next;
}
