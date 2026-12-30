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
    defaultModel: 'qwen2.5:7b',
    needsApiKey: false,
    models: [
      { id: 'qwen2.5:7b', label: 'qwen2.5:7b（中文推荐）' },
      { id: 'qwen3:8b', label: 'qwen3:8b' },
      { id: 'llama3.2:3b', label: 'llama3.2:3b（轻量极速）' },
      { id: 'gemma3:4b', label: 'gemma3:4b' },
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
    id: 'deepseek',
    label: 'DeepSeek',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    needsApiKey: true,
    models: [
      { id: 'deepseek-chat', label: 'deepseek-chat（V3 · 推荐）' },
      { id: 'deepseek-reasoner', label: 'deepseek-reasoner（R1）' },
    ],
  },
  {
    id: 'openai',
    label: 'OpenAI',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    needsApiKey: true,
    models: [
      { id: 'gpt-4o-mini', label: 'gpt-4o-mini（推荐·极速）' },
      { id: 'gpt-4.1-mini', label: 'gpt-4.1-mini' },
      { id: 'gpt-4.1-nano', label: 'gpt-4.1-nano（极速低价）' },
      { id: 'gpt-4o', label: 'gpt-4o' },
    ],
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash',
    needsApiKey: true,
    models: [
      { id: 'gemini-2.5-flash', label: 'gemini-2.5-flash（推荐）' },
      { id: 'gemini-2.5-flash-lite', label: 'gemini-2.5-flash-lite（极速）' },
      { id: 'gemini-2.0-flash', label: 'gemini-2.0-flash' },
    ],
  },
  {
    id: 'qwen',
    label: '通义千问（阿里百炼）',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-turbo',
    needsApiKey: true,
    models: [
      { id: 'qwen-turbo', label: 'qwen-turbo（推荐·极速低价）' },
      { id: 'qwen-plus', label: 'qwen-plus' },
      { id: 'qwen-max', label: 'qwen-max' },
    ],
  },
  {
    id: 'zhipu',
    label: '智谱 GLM',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4-flash',
    needsApiKey: true,
    models: [
      { id: 'glm-4-flash', label: 'glm-4-flash（免费·极速）' },
      { id: 'glm-4-air', label: 'glm-4-air' },
      { id: 'glm-4-plus', label: 'glm-4-plus' },
    ],
  },
  {
    id: 'kimi',
    label: 'Kimi（Moonshot）',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'moonshot-v1-8k',
    needsApiKey: true,
    models: [
      { id: 'moonshot-v1-8k', label: 'moonshot-v1-8k（推荐）' },
      { id: 'kimi-k2-0711-preview', label: 'kimi-k2-0711-preview' },
    ],
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemini-2.5-flash',
    needsApiKey: true,
    models: [
      { id: 'google/gemini-2.5-flash', label: 'google/gemini-2.5-flash（推荐）' },
      { id: 'deepseek/deepseek-chat', label: 'deepseek/deepseek-chat' },
      { id: 'openai/gpt-4o-mini', label: 'openai/gpt-4o-mini' },
      { id: 'anthropic/claude-3.5-haiku', label: 'anthropic/claude-3.5-haiku' },
    ],
  },
  {
    id: 'siliconflow',
    label: '硅基流动（SiliconFlow）',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'Qwen/Qwen2.5-7B-Instruct',
    needsApiKey: true,
    models: [
      { id: 'Qwen/Qwen2.5-7B-Instruct', label: 'Qwen2.5-7B-Instruct（极速）' },
      { id: 'deepseek-ai/DeepSeek-V3', label: 'DeepSeek-V3' },
      { id: 'Qwen/Qwen3-8B', label: 'Qwen3-8B' },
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
