import type {
  CloudTtsPresetId,
  CloudTtsProtocol,
  LlmPresetId,
  LlmProviderId,
  MiliVoiceId,
} from './types';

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

export interface CloudTtsPreset {
  id: CloudTtsPresetId;
  label: string;
  shortLabel: string;
  protocol: CloudTtsProtocol;
  baseUrl: string;
  /** Optional explicit host permission patterns (e.g. wildcard aliyuncs.com for DashScope OSS audio URLs) */
  permissionOrigins?: ReadonlyArray<string>;
  costHint: string;
  defaultModel: string;
  defaultVoice: string;
  voiceOptional?: boolean;
  voicePlaceholder?: string;
  models: ReadonlyArray<{ id: string; label: string }>;
  voices: ReadonlyArray<{ id: string; label: string }>;
}

export const CLOUD_TTS_PRESETS: ReadonlyArray<CloudTtsPreset> = [
  {
    id: 'dashscope-cn',
    label: '阿里云百炼 · 国内（Qwen-Audio-4 / Qwen3-TTS）',
    shortLabel: '百炼 Qwen',
    protocol: 'dashscope-multimodal',
    baseUrl: 'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation',
    permissionOrigins: ['https://*.aliyuncs.com/*'],
    costHint: 'Qwen3-Flash 约 ¥1.05/万字 · Qwen-Audio-4 约 ¥1.4/万字（北京区 Key）',
    defaultModel: 'qwen3-tts-flash',
    defaultVoice: 'Cherry',
    models: [
      { id: 'qwen3-tts-flash', label: 'qwen3-tts-flash（推荐 · 官方稳定极速）' },
      { id: 'qwen-audio-4-tts', label: 'qwen-audio-4-tts（SpeechSynthesizer · 138语种）' },
      { id: 'qwen-audio-3.1-tts-flash', label: 'qwen-audio-3.1-tts-flash（SpeechSynthesizer 极速）' },
      { id: 'qwen-audio-3.1-tts-plus', label: 'qwen-audio-3.1-tts-plus（SpeechSynthesizer 高表现力）' },
    ],
    voices: [
      { id: 'Cherry', label: 'Cherry · 芊悦（Qwen3 女声·阳光亲切）' },
      { id: 'Serena', label: 'Serena · 苏瑶（Qwen3 女声·温柔知性）' },
      { id: 'Ethan', label: 'Ethan · 晨煦（Qwen3 男声·清晰沉稳）' },
      { id: 'Chelsie', label: 'Chelsie · 千雪（Qwen3 女声·明亮清晰）' },
      { id: 'longanlingxin_v4', label: 'longanlingxin_v4 · 龙安灵心（v4 旗舰女声）' },
      { id: 'longanhuan_v4', label: 'longanhuan_v4 · 龙安欢（v4 女声·自然）' },
      { id: 'longanlingxi_v4', label: 'longanlingxi_v4 · 龙安灵希（v4 精品女声）' },
      { id: 'longanfengyue_v4', label: 'longanfengyue_v4 · 龙安风悦（v4 精品女声）' },
      { id: 'xunanchuan_v4', label: 'xunanchuan_v4 · 许南川（v4 磁性男声）' },
      { id: 'fangqingyue_v4', label: 'fangqingyue_v4 · 方清越（v4 解说女声）' },
      { id: 'hanjinzhou_v4', label: 'hanjinzhou_v4 · 韩劲舟（v4 解说男声）' },
      { id: 'longanlingxin_v3.1', label: 'longanlingxin_v3.1 · 龙安灵心（v3.1 女声）' },
      { id: 'longanhuan_v3.1', label: 'longanhuan_v3.1 · 龙安欢（v3.1 女声）' },
      { id: 'yeqinghe_v3.1', label: 'yeqinghe_v3.1 · 叶清禾（v3.1 女声）' },
      { id: 'xunanchuan_v3.1', label: 'xunanchuan_v3.1 · 许南川（v3.1 男声）' },
    ],
  },
  {
    id: 'dashscope-intl',
    label: '阿里云百炼 · 新加坡国际区（Qwen-Audio-4 / Qwen3-TTS）',
    shortLabel: '百炼国际',
    protocol: 'dashscope-multimodal',
    baseUrl: 'https://dashscope-intl.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation',
    permissionOrigins: ['https://*.aliyuncs.com/*'],
    costHint: 'Qwen3-Flash ~$15/M 字 · Qwen-Audio-4 ~$19.7/M 字（新加坡区 Key）',
    defaultModel: 'qwen3-tts-flash',
    defaultVoice: 'Cherry',
    models: [
      { id: 'qwen3-tts-flash', label: 'qwen3-tts-flash（推荐 · 官方稳定极速）' },
      { id: 'qwen-audio-4-tts', label: 'qwen-audio-4-tts（SpeechSynthesizer · 138语种）' },
      { id: 'qwen-audio-3.1-tts-flash', label: 'qwen-audio-3.1-tts-flash（SpeechSynthesizer 极速）' },
      { id: 'qwen-audio-3.1-tts-plus', label: 'qwen-audio-3.1-tts-plus（SpeechSynthesizer 高表现力）' },
    ],
    voices: [
      { id: 'Cherry', label: 'Cherry · 芊悦（Qwen3 女声·阳光亲切）' },
      { id: 'Serena', label: 'Serena · 苏瑶（Qwen3 女声·温柔知性）' },
      { id: 'Ethan', label: 'Ethan · 晨煦（Qwen3 男声·清晰沉稳）' },
      { id: 'Chelsie', label: 'Chelsie · 千雪（Qwen3 女声·明亮清晰）' },
      { id: 'longanlingxin_v4', label: 'longanlingxin_v4 · 龙安灵心（v4 旗舰女声）' },
      { id: 'longanhuan_v4', label: 'longanhuan_v4 · 龙安欢（v4 女声·自然）' },
      { id: 'longanlingxi_v4', label: 'longanlingxi_v4 · 龙安灵希（v4 精品女声）' },
      { id: 'longanfengyue_v4', label: 'longanfengyue_v4 · 龙安风悦（v4 精品女声）' },
      { id: 'xunanchuan_v4', label: 'xunanchuan_v4 · 许南川（v4 磁性男声）' },
      { id: 'fangqingyue_v4', label: 'fangqingyue_v4 · 方清越（v4 解说女声）' },
      { id: 'hanjinzhou_v4', label: 'hanjinzhou_v4 · 韩劲舟（v4 解说男声）' },
      { id: 'longanlingxin_v3.1', label: 'longanlingxin_v3.1 · 龙安灵心（v3.1 女声）' },
      { id: 'longanhuan_v3.1', label: 'longanhuan_v3.1 · 龙安欢（v3.1 女声）' },
      { id: 'yeqinghe_v3.1', label: 'yeqinghe_v3.1 · 叶清禾（v3.1 女声）' },
      { id: 'xunanchuan_v3.1', label: 'xunanchuan_v3.1 · 许南川（v3.1 男声）' },
    ],
  },
  {
    id: 'siliconflow',
    label: '硅基流动 SiliconFlow（CosyVoice2 / Fish-Speech）',
    shortLabel: 'SiliconFlow',
    protocol: 'openai-speech',
    baseUrl: 'https://api.siliconflow.cn/v1/audio/speech',
    costHint: '约 ¥1.5 / 万汉字（国内 api.siliconflow.cn · 可复用 AI 精筛 Key）',
    defaultModel: 'FunAudioLLM/CosyVoice2-0.5B',
    defaultVoice: 'anna',
    models: [
      { id: 'FunAudioLLM/CosyVoice2-0.5B', label: 'CosyVoice2-0.5B（推荐 · 低延迟中英）' },
      { id: 'fishaudio/fish-speech-1.5', label: 'Fish-Speech-1.5（高拟真 · 需充值余额）' },
      { id: 'fnlp/MOSS-TTSD-v0.5', label: 'MOSS-TTSD-v0.5（中英长文/对话）' },
    ],
    voices: [
      { id: 'anna', label: 'Anna（沉稳女声）' },
      { id: 'claire', label: 'Claire（温柔女声）' },
      { id: 'bella', label: 'Bella（激情女声）' },
      { id: 'diana', label: 'Diana（欢快女声）' },
      { id: 'alex', label: 'Alex（沉稳男声）' },
      { id: 'benjamin', label: 'Benjamin（低沉男声）' },
      { id: 'charles', label: 'Charles（磁性男声）' },
      { id: 'david', label: 'David（欢快男声）' },
    ],
  },
  {
    id: 'deepinfra',
    label: 'DeepInfra（Kokoro 超低价 / Qwen3 / MiMo）',
    shortLabel: 'DeepInfra',
    protocol: 'openai-speech',
    baseUrl: 'https://api.deepinfra.com/v1/openai/audio/speech',
    costHint: 'Kokoro 约 ¥0.07 / 万字 · Qwen3 约 ¥1.42 / 万字',
    defaultModel: 'hexgrad/Kokoro-82M',
    defaultVoice: 'zf_xiaoxiao',
    models: [
      { id: 'hexgrad/Kokoro-82M', label: 'Kokoro-82M（极致低价 · 约 ¥0.07/万字）' },
      { id: 'Qwen/Qwen3-TTS', label: 'Qwen3-TTS（中英高自然度 · 约 ¥1.42/万字）' },
      { id: 'XiaomiMiMo/MiMo-V2.5-tts', label: 'MiMo-V2.5-TTS（小米中英自然语音）' },
    ],
    voices: [
      { id: 'zf_xiaoxiao', label: 'zf_xiaoxiao · 晓晓（中文女声 · Kokoro）' },
      { id: 'zf_xiaobei', label: 'zf_xiaobei · 晓北（中文女声 · Kokoro）' },
      { id: 'zf_xiaoni', label: 'zf_xiaoni · 晓妮（中文女声 · Kokoro）' },
      { id: 'zf_xiaoyi', label: 'zf_xiaoyi · 晓伊（中文女声 · Kokoro）' },
      { id: 'zm_yunxi', label: 'zm_yunxi · 云希（中文男声 · Kokoro）' },
      { id: 'zm_yunjian', label: 'zm_yunjian · 云健（中文男声 · Kokoro）' },
      { id: 'af_bella', label: 'af_bella（英文女声 · Kokoro）' },
      { id: 'af_heart', label: 'af_heart（英文女声 · Kokoro）' },
      { id: 'am_michael', label: 'am_michael（英文男声 · Kokoro）' },
      { id: 'Vivian', label: 'Vivian（中文女声 · Qwen3）' },
      { id: 'Serena', label: 'Serena（中文女声·温柔 · Qwen3）' },
      { id: 'Uncle_Fu', label: 'Uncle_Fu（中文男声·醇厚 · Qwen3）' },
      { id: 'Dylan', label: 'Dylan（中文男声·自然 · Qwen3）' },
      { id: 'Eric', label: 'Eric（中文男声·活泼 · Qwen3）' },
      { id: 'Ryan', label: 'Ryan（英文男声 · Qwen3）' },
      { id: 'Aiden', label: 'Aiden（英文男声 · Qwen3）' },
      { id: 'mimo_default', label: 'mimo_default（默认 · MiMo）' },
      { id: '冰糖', label: '冰糖（中文女声 · MiMo）' },
      { id: '茉莉', label: '茉莉（中文女声 · MiMo）' },
      { id: '苏打', label: '苏打（中文男声 · MiMo）' },
      { id: '白桦', label: '白桦（中文男声 · MiMo）' },
      { id: 'Mia', label: 'Mia（英文女声 · MiMo）' },
      { id: 'Chloe', label: 'Chloe（英文女声 · MiMo）' },
      { id: 'Milo', label: 'Milo（英文男声 · MiMo）' },
    ],
  },
  {
    id: 'fish-audio',
    label: 'Fish Audio（S3 Pro / S2.1 Pro）',
    shortLabel: 'Fish Audio',
    protocol: 'fish-tts',
    baseUrl: 'https://api.fish.audio/v1/tts',
    costHint: '约 ¥3.2 / 万汉字 · 英文 ¥1.06 / 万字（含 s3-pro-free 体验层）',
    defaultModel: 's3-pro',
    defaultVoice: '',
    voiceOptional: true,
    voicePlaceholder: '可选：粘贴 Fish 音色 Reference ID（留空用默认音色）',
    models: [
      { id: 's3-pro', label: 's3-pro（推荐 · 中英旗舰）' },
      { id: 's3-pro-free', label: 's3-pro-free（免费体验层 · 仅支持 1× 原速合成）' },
      { id: 's2.1-pro', label: 's2.1-pro（低延迟）' },
      { id: 's2.1-pro-free', label: 's2.1-pro-free（免费体验层）' },
      { id: 's2-pro', label: 's2-pro（经典稳定）' },
    ],
    voices: [{ id: '', label: '默认系统音色（或下方填自定义 Reference ID）' }],
  },
  {
    id: 'stepfun',
    label: '阶跃星辰 StepFun（StepAudio 3 TTS）',
    shortLabel: 'StepFun',
    protocol: 'openai-speech',
    baseUrl: 'https://api.stepfun.com/v1/audio/speech',
    costHint: '约 ¥2.85 / 万汉字（国内直连 · 已开启 enhanced 文本规范化）',
    defaultModel: 'stepaudio-3-tts',
    defaultVoice: 'nuanxinlizi',
    models: [
      { id: 'stepaudio-3-tts', label: 'stepaudio-3-tts（推荐 · StepAudio 3）' },
      { id: 'stepaudio-2.5-tts', label: 'stepaudio-2.5-tts（兼容旧版）' },
    ],
    voices: [
      { id: 'nuanxinlizi', label: '暖心栗子 · nuanxinlizi（女声·新增推荐）' },
      { id: 'qingjuannvsheng', label: '清隽女声 · qingjuannvsheng（自然对话）' },
      { id: 'qingshunvsheng', label: '轻熟女声 · qingshunvsheng（口播/解说）' },
      { id: 'tianrunnvsheng', label: '甜润女声 · tianrunnvsheng（柔和自然）' },
      { id: 'elegantgentle-female', label: '气质温婉 · elegantgentle-female（女声）' },
      { id: 'livelybreezy-female', label: '活力轻快 · livelybreezy-female（女声）' },
      { id: 'cixingnansheng', label: '磁性男声 · cixingnansheng（官方默认）' },
      { id: 'kailangqingnian', label: '开朗青年 · kailangqingnian（男声·新增）' },
      { id: 'linjiagege', label: '邻家哥哥 · linjiagege（男声·新增）' },
      { id: 'wenrounansheng', label: '温柔男声 · wenrounansheng（解说/陪伴）' },
      { id: 'ruyananshi', label: '儒雅男士 · ruyananshi（有声书/口播）' },
      { id: 'boyinnansheng', label: '播音男声 · boyinnansheng（新闻/解说）' },
      { id: 'Lisa', label: 'Lisa（英文女声）' },
      { id: 'Nick', label: 'Nick（英文男声）' },
    ],
  },
  {
    id: 'custom',
    label: '自定义 OpenAI 兼容 /v1/audio/speech',
    shortLabel: '自定义云端',
    protocol: 'openai-speech',
    baseUrl: '',
    costHint: '兼容任意 OpenAI /v1/audio/speech 中转站或自建服务',
    defaultModel: '',
    defaultVoice: '',
    voiceOptional: true,
    voicePlaceholder: '音色 ID（如 alloy / Cherry）',
    models: [],
    voices: [],
  },
];

export function resolveCloudTtsPreset(config?: {
  presetId?: CloudTtsPresetId;
  baseUrl?: string;
}): CloudTtsPreset {
  if (!config) return CLOUD_TTS_PRESETS[0]!;
  if (config.presetId) {
    const exact = CLOUD_TTS_PRESETS.find((p) => p.id === config.presetId);
    if (exact) return exact;
  }
  const normalized = (config.baseUrl ?? '').trim().replace(/\/+$/, '').toLowerCase();
  const byUrl = CLOUD_TTS_PRESETS.find(
    (p) => p.baseUrl && p.baseUrl.toLowerCase() === normalized,
  );
  return byUrl ?? CLOUD_TTS_PRESETS[0]!;
}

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
    label: '通义千问（阿里云百炼）',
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

export function resolveLlmPreset(config?: {
  provider?: LlmProviderId;
  presetId?: LlmPresetId;
  baseUrl?: string;
}): LlmProviderPreset {
  if (!config) return LLM_PROVIDER_PRESETS[0]!;
  if (config.presetId) {
    const exact = LLM_PROVIDER_PRESETS.find((p) => p.id === config.presetId);
    if (exact) return exact;
  }
  if (config.provider === 'chrome-ai') {
    return LLM_PROVIDER_PRESETS[0]!;
  }
  const normalizedUrl = (config.baseUrl ?? '').trim().replace(/\/+$/, '').toLowerCase();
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
