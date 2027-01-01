import type { CloudTtsPresetId, TtsRoutingMode, UiLocale } from './types';
import type { ModelInfoContent } from '../ui/InfoTooltip';

interface BilingualModelInfo {
  zh: ModelInfoContent;
  en: ModelInfoContent;
}

const VOICE_MODE_INFO: Record<TtsRoutingMode, BilingualModelInfo> = {
  auto: {
    zh: {
      title: '智能自动路由',
      tag: '默认推荐',
      summary: '按语种与本机环境自动挑选最佳语音引擎，兼顾速度、音质与隐私。',
      highlights: [
        '本机加速在线时优先使用，零停顿零费用',
        '中文优先离线 mili-tts，英文及混排优先离线 Kokoro',
        '未下载离线模型时自动以系统语音即时兜底',
        '永不自动调用云端 TTS，避免意外外发文本或产生费用',
      ],
    },
    en: {
      title: 'Smart Auto Routing',
      tag: 'Recommended',
      summary: 'Automatically picks the best on-device voice for each sentence, balancing quality, speed, and privacy.',
      highlights: [
        'Uses Local Acceleration first whenever your local server is online',
        'Routes Chinese to offline mili-tts and English or mixed text to offline Kokoro',
        'Falls back to System Voice instantly while offline models are not downloaded',
        'Never sends text to Cloud TTS unless you select Cloud TTS manually',
      ],
    },
  },
  'mili-tts': {
    zh: {
      title: '离线中文 · mili-tts',
      tag: '~7 MB · 纯离线',
      summary: '超轻量浏览器内置中文语音引擎（WASM + GGUF），下载一次即可离线秒开。',
      highlights: [
        '体积仅约 7 MB，首次加载快、CPU 占用低',
        '中文咬字自然流畅，音质明显优于系统语音',
        '数据完全留在本地浏览器，断网也能正常朗读',
        '专注中文普通话；纯英文句子建议配合离线双语使用',
      ],
    },
    en: {
      title: 'Offline Chinese · mili-tts',
      tag: '~7 MB · Offline',
      summary: 'Ultra-lightweight in-browser Mandarin engine (WASM + GGUF) cached locally for instant playback.',
      highlights: [
        'Tiny ~7 MB download with fast startup and low CPU overhead',
        'Clear, natural Mandarin speech that outperforms System Voice',
        'Runs 100% on-device with no network requests after download',
        'Mandarin-only; pair with Offline Bilingual for English articles',
      ],
    },
  },
  kokoro: {
    zh: {
      title: '离线双语 · Kokoro-82M',
      tag: 'WebGPU / WASM',
      summary: '开源 82M 参数多语种神经网络语音模型，在浏览器内直接合成高自然度中英双语。',
      highlights: [
        '原生支持中文、英文与中英混排技术文章，英文自动切美式音色',
        '优先使用 WebGPU (FP32, ~324 MB) 加速，兼容 WASM CPU (Q8, ~121 MB)',
        '下载后完全离线运行，可在高级设置中随时清理缓存',
      ],
    },
    en: {
      title: 'Offline Bilingual · Kokoro-82M',
      tag: 'WebGPU / WASM',
      summary: 'Open-weight 82M neural speech model running inside your browser for natural English and Chinese reading.',
      highlights: [
        'Great for English, Chinese, and code-switched technical articles',
        'Accelerates via WebGPU (FP32, ~324 MB) with WASM CPU (Q8, ~121 MB) fallback',
        'Runs 100% offline after download; cache can be cleared anytime in Advanced',
      ],
    },
  },
  sidecar: {
    zh: {
      title: '本机加速服务',
      tag: '本机 · 零费用',
      summary: '连接运行在自己电脑上的本地开源语音服务，获得接近播音级的流畅朗读体验。',
      highlights: [
        'macOS 支持 Apple Silicon mlx-audio（Kokoro-82M / Qwen3-TTS）',
        'Windows / Linux 支持 Kokoro-FastAPI (CUDA/CPU) 与 CUDA Qwen3-TTS',
        '长文预取几乎零停顿，文本完全不离开本机',
      ],
    },
    en: {
      title: 'Local Acceleration Server',
      tag: 'Local · Free',
      summary: 'Connects to a local open-weight speech server on your computer for studio-grade, zero-pause playback.',
      highlights: [
        'macOS: Apple Silicon mlx-audio (Kokoro-82M and Qwen3-TTS)',
        'Windows / Linux: Kokoro-FastAPI (CUDA/CPU) and CUDA Qwen3-TTS',
        'Instant prefetching with zero cloud fees and full local privacy',
      ],
    },
  },
  'cloud-tts': {
    zh: {
      title: '云端 TTS（按需启用）',
      tag: '手动生效',
      summary: '调用主流云端语音接口获取更丰富的拟真音色与多语种表现力。',
      highlights: [
        '内置阿里云百炼、SiliconFlow、DeepInfra、Fish Audio、StepFun 与自定义兼容接口',
        '按所选服务商费率计费，API Key 仅保存在本机浏览器',
        '不会进入智能自动路由，仅在你手动选中本模式时生效',
      ],
    },
    en: {
      title: 'Cloud TTS (Opt-in)',
      tag: 'Manual Only',
      summary: 'Uses hosted speech APIs for top-tier expressiveness, wide voice catalogs, and zero local compute load.',
      highlights: [
        'Built-in presets for Alibaba DashScope, SiliconFlow, DeepInfra, Fish Audio, StepFun, and custom endpoints',
        'Billed by your chosen provider; API keys stay strictly in local browser storage',
        'Excluded from Smart Auto so page text never leaves your device unasked',
      ],
    },
  },
  'web-speech': {
    zh: {
      title: '系统语音',
      tag: '免下载 · 零配置',
      summary: '直接调用操作系统与浏览器自带的朗读语音，无需下载模型或配置接口。',
      highlights: [
        '立即可用，不占本地缓存空间',
        '音质与可选音色取决于当前系统已安装的语音包',
        '适合作为临时兜底或离线极简朗读',
      ],
    },
    en: {
      title: 'System Voice',
      tag: 'Zero Download',
      summary: 'Uses your operating system and browser built-in voices with no downloads or setup.',
      highlights: [
        'Available immediately with zero disk cache usage',
        'Voice naturalness depends on the voice packs installed on your OS',
        'Ideal as an instant fallback when other engines are offline',
      ],
    },
  },
};

export type LocalPresetInfoKey =
  | 'mac-kokoro'
  | 'mac-qwen3'
  | 'win-kokoro'
  | 'win-qwen3';

const LOCAL_PRESET_INFO: Record<LocalPresetInfoKey, BilingualModelInfo> = {
  'mac-kokoro': {
    zh: {
      title: 'Kokoro-82M (macOS MLX)',
      tag: '推荐 · 极速',
      summary: '在 Apple Silicon (M1+) 上可达 4–5 倍实时速度，长文连续朗读毫无停顿。',
      highlights: [
        '内存占用小，适合日常高频阅读与后台长时间播放',
        '纯英文句子自动切换 af_heart 美式女声，中英混排自然',
        '默认端口 http://127.0.0.1:8000/v1',
      ],
    },
    en: {
      title: 'Kokoro-82M (macOS MLX)',
      tag: 'Recommended · Fast',
      summary: 'Runs at 4–5× realtime on Apple Silicon (M1+) for effortless, zero-pause long-form listening.',
      highlights: [
        'Low memory footprint, ideal for all-day reading on MacBooks',
        'Auto-switches to af_heart on English sentences for smooth bilingual flow',
        'Default endpoint: http://127.0.0.1:8000/v1',
      ],
    },
  },
  'mac-qwen3': {
    zh: {
      title: 'Qwen3-TTS-0.6B (macOS MLX)',
      tag: '高表现力',
      summary: '通义千问开源 0.6B 语音模型，语气起伏与情感表现力更接近真人播讲。',
      highlights: [
        '中英双语自然连贯，适合深度长文、博客与叙事内容',
        '计算开销高于 Kokoro，建议在 M 系列 Pro/Max 芯片上使用',
        '默认端口 http://127.0.0.1:8000/v1',
      ],
    },
    en: {
      title: 'Qwen3-TTS-0.6B (macOS MLX)',
      tag: 'Expressive',
      summary: 'Open-weight 0.6B Qwen3 speech model delivering rich prosody and lifelike narration.',
      highlights: [
        'Seamless Chinese and English intonation for essays and long reads',
        'Heavier than Kokoro; works best on Apple Silicon Pro/Max chips',
        'Default endpoint: http://127.0.0.1:8000/v1',
      ],
    },
  },
  'win-kokoro': {
    zh: {
      title: 'Kokoro-FastAPI (Windows / Linux)',
      tag: '推荐 · CUDA / CPU',
      summary: '高性能本地 Kokoro 服务，支持 NVIDIA GPU 加速与纯 CPU ONNX 运行。',
      highlights: [
        '兼容标准 OpenAI /v1/audio/speech 协议，开箱即用',
        '吞吐极快，纯英文句子自动切换美式音色',
        '默认端口 http://127.0.0.1:8880/v1',
      ],
    },
    en: {
      title: 'Kokoro-FastAPI (Windows / Linux)',
      tag: 'Recommended · CUDA / CPU',
      summary: 'High-throughput local Kokoro server supporting both NVIDIA CUDA GPUs and CPU ONNX.',
      highlights: [
        'Clean OpenAI /v1/audio/speech endpoint ready out of the box',
        'Fast synthesis with automatic English voice switching on bilingual pages',
        'Default endpoint: http://127.0.0.1:8880/v1',
      ],
    },
  },
  'win-qwen3': {
    zh: {
      title: 'Qwen3-TTS-0.6B (CUDA)',
      tag: '高表现力 · GPU',
      summary: '在本地 NVIDIA CUDA 显卡上运行 Qwen3-TTS-0.6B，兼顾高拟真度与完全隐私。',
      highlights: [
        '自然的中英文韵律与停顿，播讲感强',
        '需要支持 CUDA 的独立显卡以获得流畅实时体验',
        '默认端口 http://127.0.0.1:8000/v1',
      ],
    },
    en: {
      title: 'Qwen3-TTS-0.6B (CUDA)',
      tag: 'Expressive · GPU',
      summary: 'Runs Qwen3-TTS-0.6B locally on NVIDIA CUDA GPUs for natural prosody with full privacy.',
      highlights: [
        'Human-like rhythm and phrasing across Chinese and English',
        'Requires a CUDA-capable GPU for smooth real-time playback',
        'Default endpoint: http://127.0.0.1:8000/v1',
      ],
    },
  },
};

const CLOUD_MODEL_INFO: Record<string, BilingualModelInfo> = {
  'qwen3-tts-flash': {
    zh: {
      title: 'qwen3-tts-flash',
      tag: '阿里云百炼 · 推荐',
      summary: '百炼新一代极速多语种语音模型，响应稳定、价格亲民。',
      highlights: [
        '约 ¥1.05 / 万字，中英文自然清晰，适合日常高频网页朗读',
        '支持 Cherry、Serena、Ethan 等高辨识度音色',
        '注意：国内北京区与新加坡国际区 API Key 不通用',
      ],
    },
    en: {
      title: 'qwen3-tts-flash',
      tag: 'DashScope · Recommended',
      summary: 'Alibaba DashScope fast multilingual model with low latency and balanced pricing.',
      highlights: [
        'Clear, responsive Chinese and English synthesis for everyday reading',
        'Supports Cherry, Serena, Ethan, and Chelsie voices',
        'Note: Beijing and Singapore API keys are region-specific',
      ],
    },
  },
  'qwen-audio-4-tts': {
    zh: {
      title: 'qwen-audio-4-tts',
      tag: '138 语种 · 旗舰',
      summary: '基于 SpeechSynthesizer 的百炼旗舰语音模型，覆盖 138 种语言与丰富 v4 精品音色。',
      highlights: [
        '支持细腻的解说与播音腔（longanlingxin_v4、xunanchuan_v4 等）',
        '原生支持倍速调节与多语种切换，约 ¥1.4 / 万字',
      ],
    },
    en: {
      title: 'qwen-audio-4-tts',
      tag: '138 Languages · Flagship',
      summary: 'DashScope flagship SpeechSynthesizer model supporting 138 languages and studio v4 voices.',
      highlights: [
        'Rich narration and broadcast voices (longanlingxin_v4, xunanchuan_v4, and more)',
        'Native speed control and broad multilingual coverage',
      ],
    },
  },
  'qwen-audio-3.1-tts-flash': {
    zh: {
      title: 'qwen-audio-3.1-tts-flash',
      tag: '百炼 v3.1 · 极速',
      summary: 'SpeechSynthesizer 3.1 极速版本，低延迟响应，搭配 v3.1 经典音色。',
      highlights: ['首字延迟低，适合长文流式播放', '支持原生倍速参数与常用中英文音色'],
    },
    en: {
      title: 'qwen-audio-3.1-tts-flash',
      tag: 'DashScope v3.1 · Fast',
      summary: 'Fast v3.1 SpeechSynthesizer tier built for low-latency streaming playback.',
      highlights: ['Quick time-to-first-audio for long articles', 'Pairs with classic v3.1 voices and speed control'],
    },
  },
  'qwen-audio-3.1-tts-plus': {
    zh: {
      title: 'qwen-audio-3.1-tts-plus',
      tag: '百炼 v3.1 · 高表现力',
      summary: 'SpeechSynthesizer 3.1 高表现力版本，语气细节和情感层次更丰富。',
      highlights: ['适合专栏文章、故事与需要细腻语调的文本', '搭配 v3.1 精品音色与原生语速调节'],
    },
    en: {
      title: 'qwen-audio-3.1-tts-plus',
      tag: 'DashScope v3.1 · Expressive',
      summary: 'Expressive v3.1 SpeechSynthesizer tier with richer intonation and vocal nuance.',
      highlights: ['Great for essays, stories, and expressive narration', 'Pairs with v3.1 voices and speed control'],
    },
  },
  'FunAudioLLM/CosyVoice2-0.5B': {
    zh: {
      title: 'CosyVoice2-0.5B',
      tag: 'SiliconFlow · 推荐',
      summary: '低延迟高自然度中英双语语音模型，发音稳定，性价比高。',
      highlights: ['国内直连稳定，约 ¥1.5 / 万汉字', '支持 Anna、Alex 等 8 款系统音色及自定义上传音色'],
    },
    en: {
      title: 'CosyVoice2-0.5B',
      tag: 'SiliconFlow · Recommended',
      summary: 'Low-latency bilingual Chinese/English model with clean articulation and reliable speed.',
      highlights: ['Includes 8 built-in voices plus custom uploaded voices', 'Shares the same SiliconFlow API key as AI Filter'],
    },
  },
  'fishaudio/fish-speech-1.5': {
    zh: {
      title: 'Fish-Speech-1.5',
      tag: 'SiliconFlow · 高拟真',
      summary: '拟人感很强的开源语音架构，停顿与语调贴近自然口语。',
      highlights: ['适合追求真人播客质感的长文阅读', '在 SiliconFlow 上需账户有充值余额方可使用'],
    },
    en: {
      title: 'Fish-Speech-1.5',
      tag: 'SiliconFlow · Natural',
      summary: 'Highly natural open-weight speech architecture with podcast-like pauses and cadence.',
      highlights: ['Lifelike tone for long-form articles', 'Requires a paid balance on SiliconFlow'],
    },
  },
  'fnlp/MOSS-TTSD-v0.5': {
    zh: {
      title: 'MOSS-TTSD-v0.5',
      tag: 'SiliconFlow · 长文/对话',
      summary: '复旦 MOSS 团队推出的长文与对话语音模型，连贯性表现出色。',
      highlights: ['针对长段落与中英双语对话韵律优化', '适合访谈、技术解析与多段长文'],
    },
    en: {
      title: 'MOSS-TTSD-v0.5',
      tag: 'SiliconFlow · Long-form',
      summary: 'Speech model tuned for coherent long-form narration and conversational rhythm.',
      highlights: ['Strong phrasing across multi-sentence bilingual passages', 'Well suited for interviews and deep-dive posts'],
    },
  },
  'hexgrad/Kokoro-82M': {
    zh: {
      title: 'Kokoro-82M (DeepInfra)',
      tag: '极致低价 · ~¥0.07/万字',
      summary: '云端托管的 Kokoro-82M，几乎无硬件负担即可享受超低价双语朗读。',
      highlights: ['价格极低且延迟小，适合重度长文听读', '支持多款中文与美式英文 Kokoro 音色及倍速合成'],
    },
    en: {
      title: 'Kokoro-82M (DeepInfra)',
      tag: 'Ultra-low-cost · ~$0.01/10K',
      summary: 'Cloud-hosted Kokoro-82M delivering fast bilingual reading at minimal cost.',
      highlights: ['Extremely economical for heavy daily listening', 'Supports speed control and Chinese/English Kokoro voices'],
    },
  },
  'Qwen/Qwen3-TTS': {
    zh: {
      title: 'Qwen3-TTS (DeepInfra)',
      tag: '中英高自然度',
      summary: '云端运行 Qwen3-TTS，无需本地显卡即可体验高表现力中英播讲。',
      highlights: ['支持 Vivian、Serena、Ryan 等多款音色', '语调自然生动，约 ¥1.42 / 万字'],
    },
    en: {
      title: 'Qwen3-TTS (DeepInfra)',
      tag: 'Natural Bilingual',
      summary: 'Cloud-hosted Qwen3-TTS for expressive Chinese and English speech without local GPU load.',
      highlights: ['Includes Vivian, Serena, Uncle Fu, Ryan, and Aiden', 'Expressive narration for both English and Chinese pages'],
    },
  },
  'XiaomiMiMo/MiMo-V2.5-tts': {
    zh: {
      title: 'MiMo-V2.5-TTS',
      tag: '小米 · 自然双语',
      summary: '小米推出的中英自然语音模型，声音清亮柔和、听感轻松。',
      highlights: ['提供冰糖、茉莉、Mia、Milo 等中英文音色', '适合日常资讯与轻松阅读场景'],
    },
    en: {
      title: 'MiMo-V2.5-TTS',
      tag: 'Natural Bilingual',
      summary: 'Clean, approachable Chinese and English neural voice model hosted on DeepInfra.',
      highlights: ['Offers both Chinese and English voices (Mia, Chloe, Milo, and more)', 'Pleasant, relaxed listening tone for articles'],
    },
  },
  's3-pro': {
    zh: {
      title: 'Fish Audio s3-pro',
      tag: '旗舰 · 高情感',
      summary: 'Fish Audio 最新旗舰多语种模型，情感表现力与拟真度处于第一梯队。',
      highlights: ['支持语速调节与自定义 Reference ID 音色', '中英文切换丝滑，播客感极强'],
    },
    en: {
      title: 'Fish Audio s3-pro',
      tag: 'Flagship · Expressive',
      summary: 'Fish Audio flagship multilingual model with top-tier vocal realism and nuance.',
      highlights: ['Supports playback speed tuning and custom Reference ID voices', 'Seamless bilingual switching with podcast-like clarity'],
    },
  },
  's3-pro-free': {
    zh: {
      title: 'Fish Audio s3-pro-free',
      tag: '免费体验层',
      summary: '面向开发与体验的 s3-pro 免费层，便于低门槛试听效果。',
      highlights: ['仅支持 1× 原速合成（扩展会自动省略语速参数避免报错）', '可用默认音色或粘贴自定义 Reference ID'],
    },
    en: {
      title: 'Fish Audio s3-pro-free',
      tag: 'Free Tier',
      summary: 'Free developer tier of Fish Audio s3-pro for trying out the voice quality.',
      highlights: ['Synthesizes at 1× speed only (speed control is omitted automatically)', 'Works with default voice or a custom Reference ID'],
    },
  },
  's2.1-pro': {
    zh: {
      title: 'Fish Audio s2.1-pro',
      tag: '低延迟',
      summary: '兼顾响应速度与拟真度的 Fish Audio 进阶模型。',
      highlights: ['首包更快，适合逐句流式朗读', '支持语速调节与自定义 Reference ID'],
    },
    en: {
      title: 'Fish Audio s2.1-pro',
      tag: 'Low Latency',
      summary: 'Low-latency Fish Audio model balancing quick response with expressive speech.',
      highlights: ['Faster first-audio response for streaming playback', 'Supports speed control and custom Reference IDs'],
    },
  },
  's2.1-pro-free': {
    zh: {
      title: 'Fish Audio s2.1-pro-free',
      tag: '免费体验层',
      summary: 'Fish Audio s2.1-pro 免费体验层，固定 1× 原速合成。',
      highlights: ['无需付费套餐即可快速体验', '适合轻度试听与评估音色'],
    },
    en: {
      title: 'Fish Audio s2.1-pro-free',
      tag: 'Free Tier',
      summary: 'Free developer tier of Fish Audio s2.1-pro running at fixed 1× synthesis speed.',
      highlights: ['Great for quick evaluation without a paid plan', 'Supports default or custom Reference ID voices'],
    },
  },
  's2-pro': {
    zh: {
      title: 'Fish Audio s2-pro',
      tag: '经典稳定',
      summary: '经长期验证的 Fish Audio 经典稳定版本，表现均衡可靠。',
      highlights: ['支持语速调节与自定义 Reference ID', '中英文均具备良好自然度'],
    },
    en: {
      title: 'Fish Audio s2-pro',
      tag: 'Classic',
      summary: 'Proven Fish Audio classic model offering steady, balanced bilingual synthesis.',
      highlights: ['Supports speed control and custom Reference IDs', 'Reliable natural cadence across long articles'],
    },
  },
  'stepaudio-3-tts': {
    zh: {
      title: 'StepAudio 3 TTS',
      tag: '阶跃星辰 · 推荐',
      summary: '国内直连高拟真中文/英文语音模型，已自动开启增强文本规范化。',
      highlights: ['自动准确读出数字、日期、缩写与常见符号', '提供暖心栗子、磁性男声、播音男声等丰富中文口播音色'],
    },
    en: {
      title: 'StepAudio 3 TTS',
      tag: 'StepFun · Recommended',
      summary: 'Natural Chinese and English speech model with enhanced text normalization enabled.',
      highlights: ['Reads numbers, dates, and technical symbols accurately', 'Wide range of narration, broadcast, and English voices'],
    },
  },
  'stepaudio-2.5-tts': {
    zh: {
      title: 'StepAudio 2.5 TTS',
      tag: '阶跃星辰 · 兼容',
      summary: 'StepAudio 旧版兼容模型，保留原有音色与语调风格。',
      highlights: ['适合偏好旧版声音风格的用户', '同样支持增强文本规范化与倍速调节'],
    },
    en: {
      title: 'StepAudio 2.5 TTS',
      tag: 'StepFun · Legacy',
      summary: 'Previous-generation StepAudio model preserved for voice compatibility.',
      highlights: ['Retains classic StepAudio voice timbre', 'Supports enhanced text normalization and speed tuning'],
    },
  },
};

export function getVoiceModeInfo(mode: TtsRoutingMode, locale: UiLocale = 'zh'): ModelInfoContent {
  return VOICE_MODE_INFO[mode][locale];
}

export function getLocalPresetInfo(
  preset: LocalPresetInfoKey,
  locale: UiLocale = 'zh',
): ModelInfoContent {
  return LOCAL_PRESET_INFO[preset][locale];
}

export function getCloudModelInfo(
  presetId: CloudTtsPresetId,
  modelId: string,
  locale: UiLocale = 'zh',
): ModelInfoContent {
  const exact = CLOUD_MODEL_INFO[modelId.trim()];
  if (exact) return exact[locale];

  const title = modelId.trim() || (locale === 'en' ? 'Custom Cloud Model' : '自定义云端模型');
  if (locale === 'en') {
    return {
      title,
      tag: presetId === 'custom' ? 'Custom Endpoint' : 'Cloud Model',
      summary: 'Synthesizes speech remotely using your configured Cloud TTS endpoint and voice ID.',
      highlights: [
        'Compatible with OpenAI /v1/audio/speech or provider-specific REST APIs',
        'Page text is sent only when Cloud TTS mode is explicitly selected',
      ],
    };
  }
  return {
    title,
    tag: presetId === 'custom' ? '自定义接口' : '云端模型',
    summary: '通过你配置的云端 TTS 接口地址与音色 ID 进行远端语音合成。',
    highlights: [
      '支持标准 OpenAI /v1/audio/speech 或所选服务商协议',
      '仅在手动选中「云端 TTS」模式时才会发送文本',
    ],
  };
}
