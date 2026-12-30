import type { LlmPresetId, LlmProviderId, MiliVoiceId } from './types';

export const MILI_VOICES: ReadonlyArray<{ id: MiliVoiceId; label: string }> = [
  { id: 'suqing', label: '苏青（女声·清晰）' },
  { id: 'linxi', label: '林溪（女声·柔和）' },
  { id: 'luchuan', label: '陆川（男声·沉稳）' },
];

export const KOKORO_VOICES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'zf_001', label: 'zf_001（中文女声·标准）' },
  { id: 'zf_002', label: 'zf_002（中文女声·温和）' },
  { id: 'zf_018', label: 'zf_018（中文女声·明快）' },
  { id: 'zm_009', label: 'zm_009（中文男声·稳重）' },
  { id: 'zm_010', label: 'zm_010（中文男声·自然）' },
  { id: 'af_maple', label: 'af_maple（美式女声）' },
];

export const SIDECAR_KOKORO_VOICES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'zf_xiaoxiao', label: '晓晓（中文女声·自然）' },
  { id: 'zf_xiaobei', label: '晓北（中文女声·明快）' },
  { id: 'zf_xiaoni', label: '晓妮（中文女声·温柔）' },
  { id: 'zf_xiaoyi', label: '晓伊（中文女声·清晰）' },
  { id: 'zm_yunjian', label: '云健（中文男声·沉稳）' },
  { id: 'zm_yunxi', label: '云希（中文男声·青年）' },
  { id: 'zm_yunyang', label: '云扬（中文男声·播音）' },
  { id: 'af_heart', label: 'Heart（美式女声）' },
];

export const SIDECAR_QWEN3_VOICES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'Vivian', label: 'Vivian（中文女声·明亮自然）' },
  { id: 'Serena', label: 'Serena（中文女声·温柔知性）' },
  { id: 'Uncle_Fu', label: '福叔（中文男声·醇厚沉稳）' },
  { id: 'Dylan', label: 'Dylan（中文男声·自然随和）' },
  { id: 'Eric', label: 'Eric（中文男声·活泼）' },
  { id: 'Ryan', label: 'Ryan（英文男声·有力）' },
  { id: 'Aiden', label: 'Aiden（英文男声·阳光）' },
];

export interface LlmProviderPreset {
  id: LlmPresetId;
  label: string;
  group: 'local' | 'cloud' | 'custom';
  provider: LlmProviderId;
  baseUrl: string;
  defaultModel: string;
  needsApiKey: boolean;
  models: ReadonlyArray<{ id: string; label: string }>;
}

export const LLM_PROVIDER_PRESETS: ReadonlyArray<LlmProviderPreset> = [
  {
    id: 'chrome-ai',
    label: 'Chrome 内置 AI（Gemini Nano，免 Key）',
    group: 'local',
    provider: 'chrome-ai',
    baseUrl: '',
    defaultModel: 'gemini-nano',
    needsApiKey: false,
    models: [],
  },
  {
    id: 'ollama',
    label: '本机 Ollama（localhost:11434）',
    group: 'local',
    provider: 'ollama',
    baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'qwen3:8b',
    needsApiKey: false,
    models: [
      { id: 'qwen3:8b', label: 'qwen3:8b（中文推荐）' },
      { id: 'qwen2.5:7b', label: 'qwen2.5:7b' },
      { id: 'gemma3:4b', label: 'gemma3:4b（轻量极速）' },
    ],
  },
  {
    id: 'lm-studio',
    label: '本机 LM Studio（localhost:1234）',
    group: 'local',
    provider: 'ollama',
    baseUrl: 'http://127.0.0.1:1234/v1',
    defaultModel: 'local-model',
    needsApiKey: false,
    models: [{ id: 'local-model', label: 'local-model（当前加载模型）' }],
  },
  {
    id: 'opencode-go',
    label: 'OpenCode Go（包月订阅）',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://opencode.ai/inference/go/openai/v1',
    defaultModel: 'deepseek-v4.1-flash',
    needsApiKey: true,
    models: [
      { id: 'deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash（推荐）' },
      { id: 'deepseek-v4.1-flash-fast', label: 'DeepSeek V4.1 Flash Fast（极速）' },
      { id: 'glm-5.3-flash', label: 'GLM-5.3 Flash（极速）' },
      { id: 'kimi-k3.2-flash', label: 'Kimi K3.2 Flash（极速）' },
      { id: 'mimo-v2.6-flash', label: 'MiMo-V2.6 Flash' },
      { id: 'minimax-m3.1-flash', label: 'MiniMax M3.1 Flash' },
      { id: 'glm-5.4', label: 'GLM-5.4' },
      { id: 'kimi-k3.1-pro', label: 'Kimi K3.1 Pro' },
      { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro' },
    ],
  },
  {
    id: 'opencode-zen',
    label: 'OpenCode Console / Zen（含免费模型）',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://opencode.ai/inference/openai/v1',
    defaultModel: 'deepseek-v4.1-flash-free',
    needsApiKey: true,
    models: [
      { id: 'deepseek-v4.1-flash-free', label: 'DeepSeek V4.1 Flash Free（免费）' },
      { id: 'mimo-v2.6-flash-free', label: 'MiMo-V2.6 Flash Free（免费）' },
      { id: 'big-pickle', label: 'Big Pickle（免费）' },
      { id: 'deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash' },
      { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
      { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5' },
    ],
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://api.deepseek.com',
    defaultModel: 'deepseek-flash',
    needsApiKey: true,
    models: [
      { id: 'deepseek-flash', label: 'deepseek-flash（V4.1 Flash · 推荐）' },
      { id: 'deepseek-v4-pro', label: 'deepseek-v4-pro（V4 Pro）' },
    ],
  },
  {
    id: 'openai',
    label: 'OpenAI',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-6-luna',
    needsApiKey: true,
    models: [
      { id: 'gpt-6-luna', label: 'gpt-6-luna（推荐·轻量极速）' },
      { id: 'gpt-6.1-terra', label: 'gpt-6.1-terra' },
      { id: 'gpt-6.2-sol', label: 'gpt-6.2-sol' },
      { id: 'gpt-6.3-astra', label: 'gpt-6.3-astra' },
    ],
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-3.8-flash',
    needsApiKey: true,
    models: [
      { id: 'gemini-3.8-flash', label: 'gemini-3.8-flash（推荐·极速）' },
      { id: 'gemini-3.6-flash', label: 'gemini-3.6-flash（稳定）' },
      { id: 'gemini-4-neon', label: 'gemini-4-neon' },
      { id: 'gemini-4-argon', label: 'gemini-4-argon' },
    ],
  },
  {
    id: 'qwen',
    label: '通义千问（阿里百炼）',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen3.8-flash',
    needsApiKey: true,
    models: [
      { id: 'qwen3.8-flash', label: 'qwen3.8-flash（推荐·极速）' },
      { id: 'qwen3.6-flash', label: 'qwen3.6-flash' },
      { id: 'qwen3.7-plus', label: 'qwen3.7-plus' },
      { id: 'qwen3.8-max', label: 'qwen3.8-max' },
      { id: 'qwen4-max', label: 'qwen4-max' },
    ],
  },
  {
    id: 'zhipu',
    label: '智谱 GLM（BigModel）',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-5.3-flash',
    needsApiKey: true,
    models: [
      { id: 'glm-5.3-flash', label: 'glm-5.3-flash（推荐·极速）' },
      { id: 'glm-5.3', label: 'glm-5.3' },
      { id: 'glm-5.4', label: 'glm-5.4' },
    ],
  },
  {
    id: 'kimi',
    label: 'Kimi（Moonshot）',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'kimi-k3.2-flash',
    needsApiKey: true,
    models: [
      { id: 'kimi-k3.2-flash', label: 'kimi-k3.2-flash（推荐·极速）' },
      { id: 'kimi-k3.1-pro-highspeed', label: 'kimi-k3.1-pro-highspeed' },
      { id: 'kimi-k3.1-pro', label: 'kimi-k3.1-pro' },
      { id: 'kimi-k3', label: 'kimi-k3' },
    ],
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'deepseek/deepseek-v4.1-flash',
    needsApiKey: true,
    models: [
      { id: 'deepseek/deepseek-v4.1-flash', label: 'deepseek/deepseek-v4.1-flash（推荐）' },
      { id: 'z-ai/glm-5.3:free', label: 'z-ai/glm-5.3:free（免费）' },
      { id: 'nvidia/nemotron-3.5-lightning:free', label: 'nemotron-3.5-lightning:free（免费极速）' },
    ],
  },
  {
    id: 'siliconflow',
    label: '硅基流动（SiliconFlow）',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'deepseek-ai/DeepSeek-V4.1-Flash-1214',
    needsApiKey: true,
    models: [
      { id: 'deepseek-ai/DeepSeek-V4.1-Flash-1214', label: 'DeepSeek-V4.1-Flash-1214（推荐）' },
      { id: 'MiniMax-M3.1-Flash', label: 'MiniMax-M3.1-Flash（极速）' },
      { id: 'Qwen/Qwen3-8B', label: 'Qwen/Qwen3-8B（轻量）' },
    ],
  },
  {
    id: 'custom',
    label: '自定义 OpenAI 兼容接口',
    group: 'custom',
    provider: 'openai-compatible',
    baseUrl: '',
    defaultModel: '',
    needsApiKey: true,
    models: [],
  },
];

export function resolveLlmPreset(config: {
  provider: LlmProviderId;
  presetId?: LlmPresetId;
  baseUrl: string;
}): LlmProviderPreset {
  if (config.presetId) {
    const exact = LLM_PROVIDER_PRESETS.find((p) => p.id === config.presetId);
    if (exact) return exact;
  }
  if (config.provider === 'chrome-ai') {
    return LLM_PROVIDER_PRESETS[0]!;
  }
  const normalizedUrl = config.baseUrl.trim().replace(/\/+$/, '').toLowerCase();
  const byUrl = LLM_PROVIDER_PRESETS.find(
    (p) => p.baseUrl && p.baseUrl.toLowerCase() === normalizedUrl,
  );
  if (byUrl) return byUrl;
  if (config.provider === 'ollama') {
    return LLM_PROVIDER_PRESETS.find((p) => p.id === 'ollama')!;
  }
  return LLM_PROVIDER_PRESETS.find((p) => p.id === 'custom')!;
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}
