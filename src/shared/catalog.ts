import type {
  CloudTtsConfig,
  CloudTtsPresetId,
  CloudTtsProtocol,
  LlmConfig,
  LlmPresetId,
  LlmProviderId,
  MiliVoiceId,
  UiLocale,
} from './types';

export interface LocalizedOption<T extends string = string> {
  id: T;
  label: string;
  labelEn?: string;
}

export function getOptionLabel(option: LocalizedOption, locale: UiLocale = 'zh'): string {
  return locale === 'en' && option.labelEn ? option.labelEn : option.label;
}

export const MILI_VOICES: ReadonlyArray<LocalizedOption<MiliVoiceId>> = [
  { id: 'suqing', label: '苏青（女声·清晰）', labelEn: 'Suqing (Female · Clear)' },
  { id: 'linxi', label: '林溪（女声·柔和）', labelEn: 'Linxi (Female · Soft)' },
  { id: 'luchuan', label: '陆川（男声·沉稳）', labelEn: 'Luchuan (Male · Calm)' },
];

export const KOKORO_VOICES: ReadonlyArray<LocalizedOption> = [
  { id: 'zf_001', label: 'zf_001（中文女声·标准）', labelEn: 'zf_001 (Chinese Female · Standard)' },
  { id: 'zf_002', label: 'zf_002（中文女声·温和）', labelEn: 'zf_002 (Chinese Female · Gentle)' },
  { id: 'zf_018', label: 'zf_018（中文女声·明快）', labelEn: 'zf_018 (Chinese Female · Bright)' },
  { id: 'zm_009', label: 'zm_009（中文男声·稳重）', labelEn: 'zm_009 (Chinese Male · Steady)' },
  { id: 'zm_010', label: 'zm_010（中文男声·自然）', labelEn: 'zm_010 (Chinese Male · Natural)' },
  { id: 'af_maple', label: 'af_maple（美式女声）', labelEn: 'af_maple (US English Female)' },
];

export const SIDECAR_KOKORO_VOICES: ReadonlyArray<LocalizedOption> = [
  { id: 'zf_xiaoxiao', label: '晓晓（中文女声·自然）', labelEn: 'Xiaoxiao (Chinese Female · Natural)' },
  { id: 'zf_xiaobei', label: '晓北（中文女声·明快）', labelEn: 'Xiaobei (Chinese Female · Bright)' },
  { id: 'zf_xiaoni', label: '晓妮（中文女声·温柔）', labelEn: 'Xiaoni (Chinese Female · Gentle)' },
  { id: 'zf_xiaoyi', label: '晓伊（中文女声·清晰）', labelEn: 'Xiaoyi (Chinese Female · Clear)' },
  { id: 'zm_yunjian', label: '云健（中文男声·沉稳）', labelEn: 'Yunjian (Chinese Male · Calm)' },
  { id: 'zm_yunxi', label: '云希（中文男声·青年）', labelEn: 'Yunxi (Chinese Male · Young)' },
  { id: 'zm_yunyang', label: '云扬（中文男声·播音）', labelEn: 'Yunyang (Chinese Male · Broadcast)' },
  { id: 'af_heart', label: 'Heart（美式女声）', labelEn: 'Heart (US English Female)' },
];

export const SIDECAR_QWEN3_VOICES: ReadonlyArray<LocalizedOption> = [
  { id: 'Vivian', label: 'Vivian（中文女声·明亮自然）', labelEn: 'Vivian (Chinese Female · Bright)' },
  { id: 'Serena', label: 'Serena（中文女声·温柔知性）', labelEn: 'Serena (Chinese Female · Warm)' },
  { id: 'Uncle_Fu', label: '福叔（中文男声·醇厚沉稳）', labelEn: 'Uncle Fu (Chinese Male · Deep)' },
  { id: 'Dylan', label: 'Dylan（中文男声·自然随和）', labelEn: 'Dylan (Chinese Male · Natural)' },
  { id: 'Eric', label: 'Eric（中文男声·活泼）', labelEn: 'Eric (Chinese Male · Lively)' },
  { id: 'Ryan', label: 'Ryan（英文男声·有力）', labelEn: 'Ryan (English Male · Strong)' },
  { id: 'Aiden', label: 'Aiden（英文男声·阳光）', labelEn: 'Aiden (English Male · Bright)' },
];

export interface CloudTtsPreset {
  id: CloudTtsPresetId;
  label: string;
  labelEn: string;
  shortLabel: string;
  shortLabelEn: string;
  protocol: CloudTtsProtocol;
  baseUrl: string;
  /** Optional explicit host permission patterns (e.g. wildcard aliyuncs.com for DashScope OSS audio URLs) */
  permissionOrigins?: ReadonlyArray<string>;
  costHint: string;
  costHintEn: string;
  defaultModel: string;
  defaultVoice: string;
  voiceOptional?: boolean;
  voicePlaceholder?: string;
  voicePlaceholderEn?: string;
  models: ReadonlyArray<LocalizedOption>;
  voices: ReadonlyArray<LocalizedOption>;
}

export function getCloudPresetText(preset: CloudTtsPreset, locale: UiLocale = 'zh') {
  return {
    label: locale === 'en' ? preset.labelEn : preset.label,
    shortLabel: locale === 'en' ? preset.shortLabelEn : preset.shortLabel,
    costHint: locale === 'en' ? preset.costHintEn : preset.costHint,
    voicePlaceholder:
      locale === 'en'
        ? (preset.voicePlaceholderEn ?? preset.voicePlaceholder)
        : preset.voicePlaceholder,
  };
}

export const CLOUD_TTS_PRESETS: ReadonlyArray<CloudTtsPreset> = [
  {
    id: 'dashscope-cn',
    label: '阿里云百炼 · 国内（Qwen-Audio-4 / Qwen3-TTS）',
    labelEn: 'Alibaba DashScope · China (Qwen-Audio-4 / Qwen3-TTS)',
    shortLabel: '百炼 Qwen',
    shortLabelEn: 'DashScope CN',
    protocol: 'dashscope-multimodal',
    baseUrl: 'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation',
    permissionOrigins: ['https://*.aliyuncs.com/*'],
    costHint: 'Qwen3-Flash 约 ¥1.05/万字 · Qwen-Audio-4 约 ¥1.4/万字（北京区 Key）',
    costHintEn: 'Qwen3-Flash ~¥1.05/10K chars · Qwen-Audio-4 ~¥1.4/10K chars (Beijing Key)',
    defaultModel: 'qwen3-tts-flash',
    defaultVoice: 'Cherry',
    models: [
      { id: 'qwen3-tts-flash', label: 'qwen3-tts-flash（推荐 · 官方稳定极速）', labelEn: 'qwen3-tts-flash (Recommended · Fast)' },
      { id: 'qwen-audio-4-tts', label: 'qwen-audio-4-tts（SpeechSynthesizer · 138语种）', labelEn: 'qwen-audio-4-tts (SpeechSynthesizer · 138 langs)' },
      { id: 'qwen-audio-3.1-tts-flash', label: 'qwen-audio-3.1-tts-flash（SpeechSynthesizer 极速）', labelEn: 'qwen-audio-3.1-tts-flash (SpeechSynthesizer Fast)' },
      { id: 'qwen-audio-3.1-tts-plus', label: 'qwen-audio-3.1-tts-plus（SpeechSynthesizer 高表现力）', labelEn: 'qwen-audio-3.1-tts-plus (SpeechSynthesizer Expressive)' },
    ],
    voices: [
      { id: 'Cherry', label: 'Cherry · 芊悦（Qwen3 女声·阳光亲切）', labelEn: 'Cherry (Qwen3 Female · Bright)' },
      { id: 'Serena', label: 'Serena · 苏瑶（Qwen3 女声·温柔知性）', labelEn: 'Serena (Qwen3 Female · Warm)' },
      { id: 'Ethan', label: 'Ethan · 晨煦（Qwen3 男声·清晰沉稳）', labelEn: 'Ethan (Qwen3 Male · Calm)' },
      { id: 'Chelsie', label: 'Chelsie · 千雪（Qwen3 女声·明亮清晰）', labelEn: 'Chelsie (Qwen3 Female · Clear)' },
      { id: 'longanlingxin_v4', label: 'longanlingxin_v4 · 龙安灵心（v4 旗舰女声）', labelEn: 'longanlingxin_v4 (v4 Flagship Female)' },
      { id: 'longanhuan_v4', label: 'longanhuan_v4 · 龙安欢（v4 女声·自然）', labelEn: 'longanhuan_v4 (v4 Natural Female)' },
      { id: 'longanlingxi_v4', label: 'longanlingxi_v4 · 龙安灵希（v4 精品女声）', labelEn: 'longanlingxi_v4 (v4 Studio Female)' },
      { id: 'longanfengyue_v4', label: 'longanfengyue_v4 · 龙安风悦（v4 精品女声）', labelEn: 'longanfengyue_v4 (v4 Expressive Female)' },
      { id: 'xunanchuan_v4', label: 'xunanchuan_v4 · 许南川（v4 磁性男声）', labelEn: 'xunanchuan_v4 (v4 Warm Male)' },
      { id: 'fangqingyue_v4', label: 'fangqingyue_v4 · 方清越（v4 解说女声）', labelEn: 'fangqingyue_v4 (v4 Narrator Female)' },
      { id: 'hanjinzhou_v4', label: 'hanjinzhou_v4 · 韩劲舟（v4 解说男声）', labelEn: 'hanjinzhou_v4 (v4 Narrator Male)' },
      { id: 'longanlingxin_v3.1', label: 'longanlingxin_v3.1 · 龙安灵心（v3.1 女声）', labelEn: 'longanlingxin_v3.1 (v3.1 Female)' },
      { id: 'longanhuan_v3.1', label: 'longanhuan_v3.1 · 龙安欢（v3.1 女声）', labelEn: 'longanhuan_v3.1 (v3.1 Female)' },
      { id: 'yeqinghe_v3.1', label: 'yeqinghe_v3.1 · 叶清禾（v3.1 女声）', labelEn: 'yeqinghe_v3.1 (v3.1 Female)' },
      { id: 'xunanchuan_v3.1', label: 'xunanchuan_v3.1 · 许南川（v3.1 男声）', labelEn: 'xunanchuan_v3.1 (v3.1 Male)' },
    ],
  },
  {
    id: 'dashscope-intl',
    label: '阿里云百炼 · 新加坡国际区（Qwen-Audio-4 / Qwen3-TTS）',
    labelEn: 'Alibaba DashScope · Singapore Intl (Qwen-Audio-4 / Qwen3-TTS)',
    shortLabel: '百炼国际',
    shortLabelEn: 'DashScope Intl',
    protocol: 'dashscope-multimodal',
    baseUrl: 'https://dashscope-intl.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation',
    permissionOrigins: ['https://*.aliyuncs.com/*'],
    costHint: 'Qwen3-Flash ~$15/M 字 · Qwen-Audio-4 ~$19.7/M 字（新加坡区 Key）',
    costHintEn: 'Qwen3-Flash ~$15/M chars · Qwen-Audio-4 ~$19.7/M chars (Singapore Key)',
    defaultModel: 'qwen3-tts-flash',
    defaultVoice: 'Cherry',
    models: [
      { id: 'qwen3-tts-flash', label: 'qwen3-tts-flash（推荐 · 官方稳定极速）', labelEn: 'qwen3-tts-flash (Recommended · Fast)' },
      { id: 'qwen-audio-4-tts', label: 'qwen-audio-4-tts（SpeechSynthesizer · 138语种）', labelEn: 'qwen-audio-4-tts (SpeechSynthesizer · 138 langs)' },
      { id: 'qwen-audio-3.1-tts-flash', label: 'qwen-audio-3.1-tts-flash（SpeechSynthesizer 极速）', labelEn: 'qwen-audio-3.1-tts-flash (SpeechSynthesizer Fast)' },
      { id: 'qwen-audio-3.1-tts-plus', label: 'qwen-audio-3.1-tts-plus（SpeechSynthesizer 高表现力）', labelEn: 'qwen-audio-3.1-tts-plus (SpeechSynthesizer Expressive)' },
    ],
    voices: [
      { id: 'Cherry', label: 'Cherry · 芊悦（Qwen3 女声·阳光亲切）', labelEn: 'Cherry (Qwen3 Female · Bright)' },
      { id: 'Serena', label: 'Serena · 苏瑶（Qwen3 女声·温柔知性）', labelEn: 'Serena (Qwen3 Female · Warm)' },
      { id: 'Ethan', label: 'Ethan · 晨煦（Qwen3 男声·清晰沉稳）', labelEn: 'Ethan (Qwen3 Male · Calm)' },
      { id: 'Chelsie', label: 'Chelsie · 千雪（Qwen3 女声·明亮清晰）', labelEn: 'Chelsie (Qwen3 Female · Clear)' },
      { id: 'longanlingxin_v4', label: 'longanlingxin_v4 · 龙安灵心（v4 旗舰女声）', labelEn: 'longanlingxin_v4 (v4 Flagship Female)' },
      { id: 'longanhuan_v4', label: 'longanhuan_v4 · 龙安欢（v4 女声·自然）', labelEn: 'longanhuan_v4 (v4 Natural Female)' },
      { id: 'longanlingxi_v4', label: 'longanlingxi_v4 · 龙安灵希（v4 精品女声）', labelEn: 'longanlingxi_v4 (v4 Studio Female)' },
      { id: 'longanfengyue_v4', label: 'longanfengyue_v4 · 龙安风悦（v4 精品女声）', labelEn: 'longanfengyue_v4 (v4 Expressive Female)' },
      { id: 'xunanchuan_v4', label: 'xunanchuan_v4 · 许南川（v4 磁性男声）', labelEn: 'xunanchuan_v4 (v4 Warm Male)' },
      { id: 'fangqingyue_v4', label: 'fangqingyue_v4 · 方清越（v4 解说女声）', labelEn: 'fangqingyue_v4 (v4 Narrator Female)' },
      { id: 'hanjinzhou_v4', label: 'hanjinzhou_v4 · 韩劲舟（v4 解说男声）', labelEn: 'hanjinzhou_v4 (v4 Narrator Male)' },
      { id: 'longanlingxin_v3.1', label: 'longanlingxin_v3.1 · 龙安灵心（v3.1 女声）', labelEn: 'longanlingxin_v3.1 (v3.1 Female)' },
      { id: 'longanhuan_v3.1', label: 'longanhuan_v3.1 · 龙安欢（v3.1 女声）', labelEn: 'longanhuan_v3.1 (v3.1 Female)' },
      { id: 'yeqinghe_v3.1', label: 'yeqinghe_v3.1 · 叶清禾（v3.1 女声）', labelEn: 'yeqinghe_v3.1 (v3.1 Female)' },
      { id: 'xunanchuan_v3.1', label: 'xunanchuan_v3.1 · 许南川（v3.1 男声）', labelEn: 'xunanchuan_v3.1 (v3.1 Male)' },
    ],
  },
  {
    id: 'siliconflow',
    label: '硅基流动 SiliconFlow（CosyVoice2 / Fish-Speech）',
    labelEn: 'SiliconFlow (CosyVoice2 / Fish-Speech)',
    shortLabel: 'SiliconFlow',
    shortLabelEn: 'SiliconFlow',
    protocol: 'openai-speech',
    baseUrl: 'https://api.siliconflow.cn/v1/audio/speech',
    costHint: '约 ¥1.5 / 万汉字（国内 api.siliconflow.cn · 可复用 AI 精筛 Key）',
    costHintEn: '~¥1.5 / 10K chars (api.siliconflow.cn · shares key with AI Filter)',
    defaultModel: 'FunAudioLLM/CosyVoice2-0.5B',
    defaultVoice: 'anna',
    models: [
      { id: 'FunAudioLLM/CosyVoice2-0.5B', label: 'CosyVoice2-0.5B（推荐 · 低延迟中英）', labelEn: 'CosyVoice2-0.5B (Recommended · Low-latency)' },
      { id: 'fishaudio/fish-speech-1.5', label: 'Fish-Speech-1.5（高拟真 · 需充值余额）', labelEn: 'Fish-Speech-1.5 (Natural · Paid balance)' },
      { id: 'fnlp/MOSS-TTSD-v0.5', label: 'MOSS-TTSD-v0.5（中英长文/对话）', labelEn: 'MOSS-TTSD-v0.5 (Long-form & dialogue)' },
    ],
    voices: [
      { id: 'anna', label: 'Anna（沉稳女声）', labelEn: 'Anna (Calm Female)' },
      { id: 'claire', label: 'Claire（温柔女声）', labelEn: 'Claire (Gentle Female)' },
      { id: 'bella', label: 'Bella（激情女声）', labelEn: 'Bella (Expressive Female)' },
      { id: 'diana', label: 'Diana（欢快女声）', labelEn: 'Diana (Cheerful Female)' },
      { id: 'alex', label: 'Alex（沉稳男声）', labelEn: 'Alex (Calm Male)' },
      { id: 'benjamin', label: 'Benjamin（低沉男声）', labelEn: 'Benjamin (Deep Male)' },
      { id: 'charles', label: 'Charles（磁性男声）', labelEn: 'Charles (Warm Male)' },
      { id: 'david', label: 'David（欢快男声）', labelEn: 'David (Cheerful Male)' },
    ],
  },
  {
    id: 'deepinfra',
    label: 'DeepInfra（Kokoro 超低价 / Qwen3 / MiMo）',
    labelEn: 'DeepInfra (Ultra-low-cost Kokoro / Qwen3 / MiMo)',
    shortLabel: 'DeepInfra',
    shortLabelEn: 'DeepInfra',
    protocol: 'openai-speech',
    baseUrl: 'https://api.deepinfra.com/v1/openai/audio/speech',
    costHint: 'Kokoro 约 ¥0.07 / 万字 · Qwen3 约 ¥1.42 / 万字',
    costHintEn: 'Kokoro ~$0.01/10K chars · Qwen3 ~$0.20/10K chars',
    defaultModel: 'hexgrad/Kokoro-82M',
    defaultVoice: 'zf_xiaoxiao',
    models: [
      { id: 'hexgrad/Kokoro-82M', label: 'Kokoro-82M（极致低价 · 约 ¥0.07/万字）', labelEn: 'Kokoro-82M (Ultra-low-cost · ~$0.01/10K chars)' },
      { id: 'Qwen/Qwen3-TTS', label: 'Qwen3-TTS（中英高自然度 · 约 ¥1.42/万字）', labelEn: 'Qwen3-TTS (Natural bilingual · ~$0.20/10K chars)' },
      { id: 'XiaomiMiMo/MiMo-V2.5-tts', label: 'MiMo-V2.5-TTS（小米中英自然语音）', labelEn: 'MiMo-V2.5-TTS (Natural bilingual)' },
    ],
    voices: [
      { id: 'zf_xiaoxiao', label: 'zf_xiaoxiao · 晓晓（中文女声 · Kokoro）', labelEn: 'zf_xiaoxiao (Chinese Female · Kokoro)' },
      { id: 'zf_xiaobei', label: 'zf_xiaobei · 晓北（中文女声 · Kokoro）', labelEn: 'zf_xiaobei (Chinese Female · Kokoro)' },
      { id: 'zf_xiaoni', label: 'zf_xiaoni · 晓妮（中文女声 · Kokoro）', labelEn: 'zf_xiaoni (Chinese Female · Kokoro)' },
      { id: 'zf_xiaoyi', label: 'zf_xiaoyi · 晓伊（中文女声 · Kokoro）', labelEn: 'zf_xiaoyi (Chinese Female · Kokoro)' },
      { id: 'zm_yunxi', label: 'zm_yunxi · 云希（中文男声 · Kokoro）', labelEn: 'zm_yunxi (Chinese Male · Kokoro)' },
      { id: 'zm_yunjian', label: 'zm_yunjian · 云健（中文男声 · Kokoro）', labelEn: 'zm_yunjian (Chinese Male · Kokoro)' },
      { id: 'af_bella', label: 'af_bella（英文女声 · Kokoro）', labelEn: 'af_bella (English Female · Kokoro)' },
      { id: 'af_heart', label: 'af_heart（英文女声 · Kokoro）', labelEn: 'af_heart (English Female · Kokoro)' },
      { id: 'am_michael', label: 'am_michael（英文男声 · Kokoro）', labelEn: 'am_michael (English Male · Kokoro)' },
      { id: 'Vivian', label: 'Vivian（中文女声 · Qwen3）', labelEn: 'Vivian (Chinese Female · Qwen3)' },
      { id: 'Serena', label: 'Serena（中文女声·温柔 · Qwen3）', labelEn: 'Serena (Chinese Female · Qwen3)' },
      { id: 'Uncle_Fu', label: 'Uncle_Fu（中文男声·醇厚 · Qwen3）', labelEn: 'Uncle_Fu (Chinese Male · Qwen3)' },
      { id: 'Dylan', label: 'Dylan（中文男声·自然 · Qwen3）', labelEn: 'Dylan (Chinese Male · Qwen3)' },
      { id: 'Eric', label: 'Eric（中文男声·活泼 · Qwen3）', labelEn: 'Eric (Chinese Male · Qwen3)' },
      { id: 'Ryan', label: 'Ryan（英文男声 · Qwen3）', labelEn: 'Ryan (English Male · Qwen3)' },
      { id: 'Aiden', label: 'Aiden（英文男声 · Qwen3）', labelEn: 'Aiden (English Male · Qwen3)' },
      { id: 'mimo_default', label: 'mimo_default（默认 · MiMo）', labelEn: 'mimo_default (Default · MiMo)' },
      { id: '冰糖', label: '冰糖（中文女声 · MiMo）', labelEn: 'Bingtang (Chinese Female · MiMo)' },
      { id: '茉莉', label: '茉莉（中文女声 · MiMo）', labelEn: 'Moli (Chinese Female · MiMo)' },
      { id: '苏打', label: '苏打（中文男声 · MiMo）', labelEn: 'Suda (Chinese Male · MiMo)' },
      { id: '白桦', label: '白桦（中文男声 · MiMo）', labelEn: 'Baihua (Chinese Male · MiMo)' },
      { id: 'Mia', label: 'Mia（英文女声 · MiMo）', labelEn: 'Mia (English Female · MiMo)' },
      { id: 'Chloe', label: 'Chloe（英文女声 · MiMo）', labelEn: 'Chloe (English Female · MiMo)' },
      { id: 'Milo', label: 'Milo（英文男声 · MiMo）', labelEn: 'Milo (English Male · MiMo)' },
    ],
  },
  {
    id: 'fish-audio',
    label: 'Fish Audio（S3 Pro / S2.1 Pro）',
    labelEn: 'Fish Audio (S3 Pro / S2.1 Pro)',
    shortLabel: 'Fish Audio',
    shortLabelEn: 'Fish Audio',
    protocol: 'fish-tts',
    baseUrl: 'https://api.fish.audio/v1/tts',
    costHint: '约 ¥3.2 / 万汉字 · 英文 ¥1.06 / 万字（含 s3-pro-free 体验层）',
    costHintEn: 'Includes s3-pro-free dev tier · high-expressiveness multilingual voices',
    defaultModel: 's3-pro',
    defaultVoice: '',
    voiceOptional: true,
    voicePlaceholder: '可选：粘贴 Fish 音色 Reference ID（留空用默认音色）',
    voicePlaceholderEn: 'Optional: paste a Fish Reference ID (leave blank for default voice)',
    models: [
      { id: 's3-pro', label: 's3-pro（推荐 · 中英旗舰）', labelEn: 's3-pro (Recommended · Flagship)' },
      { id: 's3-pro-free', label: 's3-pro-free（免费体验层 · 仅支持 1× 原速合成）', labelEn: 's3-pro-free (Free tier · 1× speed only)' },
      { id: 's2.1-pro', label: 's2.1-pro（低延迟）', labelEn: 's2.1-pro (Low latency)' },
      { id: 's2.1-pro-free', label: 's2.1-pro-free（免费体验层）', labelEn: 's2.1-pro-free (Free tier)' },
      { id: 's2-pro', label: 's2-pro（经典稳定）', labelEn: 's2-pro (Classic)' },
    ],
    voices: [
      {
        id: '',
        label: '默认系统音色（或下方填自定义 Reference ID）',
        labelEn: 'Default voice (or enter a Reference ID below)',
      },
    ],
  },
  {
    id: 'stepfun',
    label: '阶跃星辰 StepFun（StepAudio 3 TTS）',
    labelEn: 'StepFun (StepAudio 3 TTS)',
    shortLabel: 'StepFun',
    shortLabelEn: 'StepFun',
    protocol: 'openai-speech',
    baseUrl: 'https://api.stepfun.com/v1/audio/speech',
    costHint: '约 ¥2.85 / 万汉字（国内直连 · 已开启 enhanced 文本规范化）',
    costHintEn: '~¥2.85 / 10K chars (enhanced text normalization enabled)',
    defaultModel: 'stepaudio-3-tts',
    defaultVoice: 'nuanxinlizi',
    models: [
      { id: 'stepaudio-3-tts', label: 'stepaudio-3-tts（推荐 · StepAudio 3）', labelEn: 'stepaudio-3-tts (Recommended · StepAudio 3)' },
      { id: 'stepaudio-2.5-tts', label: 'stepaudio-2.5-tts（兼容旧版）', labelEn: 'stepaudio-2.5-tts (Legacy)' },
    ],
    voices: [
      { id: 'nuanxinlizi', label: '暖心栗子 · nuanxinlizi（女声·新增推荐）', labelEn: 'nuanxinlizi (Chinese Female · Recommended)' },
      { id: 'qingjuannvsheng', label: '清隽女声 · qingjuannvsheng（自然对话）', labelEn: 'qingjuannvsheng (Chinese Female · Natural)' },
      { id: 'qingshunvsheng', label: '轻熟女声 · qingshunvsheng（口播/解说）', labelEn: 'qingshunvsheng (Chinese Female · Narration)' },
      { id: 'tianrunnvsheng', label: '甜润女声 · tianrunnvsheng（柔和自然）', labelEn: 'tianrunnvsheng (Chinese Female · Soft)' },
      { id: 'elegantgentle-female', label: '气质温婉 · elegantgentle-female（女声）', labelEn: 'elegantgentle-female (Chinese Female · Gentle)' },
      { id: 'livelybreezy-female', label: '活力轻快 · livelybreezy-female（女声）', labelEn: 'livelybreezy-female (Chinese Female · Lively)' },
      { id: 'cixingnansheng', label: '磁性男声 · cixingnansheng（官方默认）', labelEn: 'cixingnansheng (Chinese Male · Default)' },
      { id: 'kailangqingnian', label: '开朗青年 · kailangqingnian（男声·新增）', labelEn: 'kailangqingnian (Chinese Male · Bright)' },
      { id: 'linjiagege', label: '邻家哥哥 · linjiagege（男声·新增）', labelEn: 'linjiagege (Chinese Male · Friendly)' },
      { id: 'wenrounansheng', label: '温柔男声 · wenrounansheng（解说/陪伴）', labelEn: 'wenrounansheng (Chinese Male · Warm)' },
      { id: 'ruyananshi', label: '儒雅男士 · ruyananshi（有声书/口播）', labelEn: 'ruyananshi (Chinese Male · Audiobook)' },
      { id: 'boyinnansheng', label: '播音男声 · boyinnansheng（新闻/解说）', labelEn: 'boyinnansheng (Chinese Male · Broadcast)' },
      { id: 'Lisa', label: 'Lisa（英文女声）', labelEn: 'Lisa (English Female)' },
      { id: 'Nick', label: 'Nick（英文男声）', labelEn: 'Nick (English Male)' },
    ],
  },
  {
    id: 'custom',
    label: '自定义 OpenAI 兼容 /v1/audio/speech',
    labelEn: 'Custom OpenAI-compatible /v1/audio/speech',
    shortLabel: '自定义云端',
    shortLabelEn: 'Custom Cloud',
    protocol: 'openai-speech',
    baseUrl: '',
    costHint: '兼容任意 OpenAI /v1/audio/speech 中转站或自建服务',
    costHintEn: 'Works with any OpenAI-compatible /v1/audio/speech gateway or server',
    defaultModel: '',
    defaultVoice: '',
    voiceOptional: true,
    voicePlaceholder: '音色 ID（如 alloy / Cherry）',
    voicePlaceholderEn: 'Voice ID (e.g. alloy / Cherry)',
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

/** Applies a Cloud TTS preset. Clears the API key when the provider changes (D-15). */
export function applyCloudTtsPreset(prev: CloudTtsConfig, preset: CloudTtsPreset): CloudTtsConfig {
  return {
    ...prev,
    presetId: preset.id,
    protocol: preset.protocol,
    baseUrl: preset.id === 'custom' ? prev.baseUrl : preset.baseUrl,
    model: preset.defaultModel || prev.model,
    voice: preset.id === 'custom' ? prev.voice : preset.defaultVoice,
    apiKey: resolveCloudTtsPreset(prev).id === preset.id ? prev.apiKey : '',
  };
}

export interface LlmProviderPreset {
  id: LlmPresetId;
  label: string;
  labelEn: string;
  group: 'local' | 'cloud' | 'custom';
  provider: LlmProviderId;
  baseUrl: string;
  defaultModel: string;
  needsApiKey: boolean;
  models: ReadonlyArray<LocalizedOption>;
}

export function getLlmPresetLabel(preset: LlmProviderPreset, locale: UiLocale = 'zh'): string {
  return locale === 'en' ? preset.labelEn : preset.label;
}

export const LLM_PROVIDER_PRESETS: ReadonlyArray<LlmProviderPreset> = [
  {
    id: 'chrome-ai',
    label: 'Chrome 内置 AI（Gemini Nano，免 Key）',
    labelEn: 'Chrome Built-in AI (Gemini Nano, no key)',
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
    labelEn: 'Local Ollama (localhost:11434)',
    group: 'local',
    provider: 'ollama',
    baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'qwen3:8b',
    needsApiKey: false,
    models: [
      { id: 'qwen3:8b', label: 'qwen3:8b（中文推荐）', labelEn: 'qwen3:8b (Recommended)' },
      { id: 'qwen2.5:7b', label: 'qwen2.5:7b' },
      { id: 'gemma3:4b', label: 'gemma3:4b（轻量极速）', labelEn: 'gemma3:4b (Lightweight & fast)' },
    ],
  },
  {
    id: 'lm-studio',
    label: '本机 LM Studio（localhost:1234）',
    labelEn: 'Local LM Studio (localhost:1234)',
    group: 'local',
    provider: 'ollama',
    baseUrl: 'http://127.0.0.1:1234/v1',
    defaultModel: 'local-model',
    needsApiKey: false,
    models: [
      { id: 'local-model', label: 'local-model（当前加载模型）', labelEn: 'local-model (Loaded model)' },
    ],
  },
  {
    id: 'opencode-go',
    label: 'OpenCode Go（包月订阅）',
    labelEn: 'OpenCode Go (Subscription)',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://opencode.ai/inference/go/openai/v1',
    defaultModel: 'deepseek-v4.1-flash',
    needsApiKey: true,
    models: [
      { id: 'deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash（推荐）', labelEn: 'DeepSeek V4.1 Flash (Recommended)' },
      { id: 'deepseek-v4.1-flash-fast', label: 'DeepSeek V4.1 Flash Fast（极速）', labelEn: 'DeepSeek V4.1 Flash Fast (Fast)' },
      { id: 'glm-5.3-flash', label: 'GLM-5.3 Flash（极速）', labelEn: 'GLM-5.3 Flash (Fast)' },
      { id: 'kimi-k3.2-flash', label: 'Kimi K3.2 Flash（极速）', labelEn: 'Kimi K3.2 Flash (Fast)' },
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
    labelEn: 'OpenCode Console / Zen (Includes free models)',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://opencode.ai/inference/openai/v1',
    defaultModel: 'deepseek-v4.1-flash-free',
    needsApiKey: true,
    models: [
      { id: 'deepseek-v4.1-flash-free', label: 'DeepSeek V4.1 Flash Free（免费）', labelEn: 'DeepSeek V4.1 Flash Free (Free)' },
      { id: 'mimo-v2.6-flash-free', label: 'MiMo-V2.6 Flash Free（免费）', labelEn: 'MiMo-V2.6 Flash Free (Free)' },
      { id: 'big-pickle', label: 'Big Pickle（免费）', labelEn: 'Big Pickle (Free)' },
      { id: 'deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash' },
      { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
      { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5' },
    ],
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    labelEn: 'DeepSeek',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://api.deepseek.com',
    defaultModel: 'deepseek-flash',
    needsApiKey: true,
    models: [
      { id: 'deepseek-flash', label: 'deepseek-flash（V4.1 Flash · 推荐）', labelEn: 'deepseek-flash (V4.1 Flash · Recommended)' },
      { id: 'deepseek-v4-pro', label: 'deepseek-v4-pro（V4 Pro）', labelEn: 'deepseek-v4-pro (V4 Pro)' },
    ],
  },
  {
    id: 'openai',
    label: 'OpenAI',
    labelEn: 'OpenAI',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-6-luna',
    needsApiKey: true,
    models: [
      { id: 'gpt-6-luna', label: 'gpt-6-luna（推荐·轻量极速）', labelEn: 'gpt-6-luna (Recommended · Fast)' },
      { id: 'gpt-6.1-terra', label: 'gpt-6.1-terra' },
      { id: 'gpt-6.2-sol', label: 'gpt-6.2-sol' },
      { id: 'gpt-6.3-astra', label: 'gpt-6.3-astra' },
    ],
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    labelEn: 'Google Gemini',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-3.8-flash',
    needsApiKey: true,
    models: [
      { id: 'gemini-3.8-flash', label: 'gemini-3.8-flash（推荐·极速）', labelEn: 'gemini-3.8-flash (Recommended · Fast)' },
      { id: 'gemini-3.6-flash', label: 'gemini-3.6-flash（稳定）', labelEn: 'gemini-3.6-flash (Stable)' },
      { id: 'gemini-4-neon', label: 'gemini-4-neon' },
      { id: 'gemini-4-argon', label: 'gemini-4-argon' },
    ],
  },
  {
    id: 'qwen',
    label: '通义千问（阿里云百炼）',
    labelEn: 'Qwen (Alibaba DashScope)',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen3.8-flash',
    needsApiKey: true,
    models: [
      { id: 'qwen3.8-flash', label: 'qwen3.8-flash（推荐·极速）', labelEn: 'qwen3.8-flash (Recommended · Fast)' },
      { id: 'qwen3.6-flash', label: 'qwen3.6-flash' },
      { id: 'qwen3.7-plus', label: 'qwen3.7-plus' },
      { id: 'qwen3.8-max', label: 'qwen3.8-max' },
      { id: 'qwen4-max', label: 'qwen4-max' },
    ],
  },
  {
    id: 'zhipu',
    label: '智谱 GLM（BigModel）',
    labelEn: 'Zhipu GLM (BigModel)',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-5.3-flash',
    needsApiKey: true,
    models: [
      { id: 'glm-5.3-flash', label: 'glm-5.3-flash（推荐·极速）', labelEn: 'glm-5.3-flash (Recommended · Fast)' },
      { id: 'glm-5.3', label: 'glm-5.3' },
      { id: 'glm-5.4', label: 'glm-5.4' },
    ],
  },
  {
    id: 'kimi',
    label: 'Kimi（Moonshot）',
    labelEn: 'Kimi (Moonshot)',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'kimi-k3.2-flash',
    needsApiKey: true,
    models: [
      { id: 'kimi-k3.2-flash', label: 'kimi-k3.2-flash（推荐·极速）', labelEn: 'kimi-k3.2-flash (Recommended · Fast)' },
      { id: 'kimi-k3.1-pro-highspeed', label: 'kimi-k3.1-pro-highspeed' },
      { id: 'kimi-k3.1-pro', label: 'kimi-k3.1-pro' },
      { id: 'kimi-k3', label: 'kimi-k3' },
    ],
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    labelEn: 'OpenRouter',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'deepseek/deepseek-v4.1-flash',
    needsApiKey: true,
    models: [
      { id: 'deepseek/deepseek-v4.1-flash', label: 'deepseek/deepseek-v4.1-flash（推荐）', labelEn: 'deepseek/deepseek-v4.1-flash (Recommended)' },
      { id: 'z-ai/glm-5.3:free', label: 'z-ai/glm-5.3:free（免费）', labelEn: 'z-ai/glm-5.3:free (Free)' },
      { id: 'nvidia/nemotron-3.5-lightning:free', label: 'nemotron-3.5-lightning:free（免费极速）', labelEn: 'nemotron-3.5-lightning:free (Free & fast)' },
    ],
  },
  {
    id: 'siliconflow',
    label: '硅基流动（SiliconFlow）',
    labelEn: 'SiliconFlow',
    group: 'cloud',
    provider: 'openai-compatible',
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'deepseek-ai/DeepSeek-V4.1-Flash-1214',
    needsApiKey: true,
    models: [
      { id: 'deepseek-ai/DeepSeek-V4.1-Flash-1214', label: 'DeepSeek-V4.1-Flash-1214（推荐）', labelEn: 'DeepSeek-V4.1-Flash-1214 (Recommended)' },
      { id: 'MiniMax-M3.1-Flash', label: 'MiniMax-M3.1-Flash（极速）', labelEn: 'MiniMax-M3.1-Flash (Fast)' },
      { id: 'Qwen/Qwen3-8B', label: 'Qwen/Qwen3-8B（轻量）', labelEn: 'Qwen/Qwen3-8B (Lightweight)' },
    ],
  },
  {
    id: 'custom',
    label: '自定义 OpenAI 兼容接口',
    labelEn: 'Custom OpenAI-compatible Endpoint',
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

/** Applies an LLM preset. Clears the API key when the provider changes (D-15). */
export function applyLlmPreset(prev: LlmConfig, preset: LlmProviderPreset): LlmConfig {
  return {
    ...prev,
    presetId: preset.id,
    provider: preset.provider,
    baseUrl: preset.id === 'custom' ? prev.baseUrl : preset.baseUrl,
    model: preset.defaultModel || prev.model,
    apiKey: preset.needsApiKey && resolveLlmPreset(prev).id === preset.id ? prev.apiKey : '',
  };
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
