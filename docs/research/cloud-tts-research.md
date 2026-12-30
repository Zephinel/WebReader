# Cloud TTS API Research (2026-12)

Status: open (Cloud TTS Integration)
Kind: Research (dated 2026-12-30; supports Cloud TTS integration in [Plan](../plan.md) and decision D-10).

## Goal

Evaluate cost-effective cloud TTS APIs available as of December 2026 for Chinese, English, and mixed Chinese–English (`zh-en-mixed`) web article reading inside a Chrome MV3 extension using single-key HTTPS REST requests (zero heavy SDKs, per-origin optional HTTPS permissions).

## Cost and protocol comparison (normalized to CNY per 10,000 Chinese characters)

Baseline: `1 USD ≈ ¥7.1`; 10,000 Chinese characters ≈ 30,000 UTF-8 bytes (~35–45 minutes of audio).

| Provider | Candidate models | Approx. cost / 10K zh chars | HTTP protocol | Notes |
|---|---|---:|---|---|
| **DeepInfra** | `hexgrad/Kokoro-82M`, `Qwen/Qwen3-TTS`, `XiaomiMiMo/MiMo-V2.5-tts` | ¥0.07 (Kokoro) / ¥1.42 (Qwen3) | OpenAI `POST /v1/openai/audio/speech` | Ultra-low-cost Kokoro (`zf_xiaoxiao`, `zm_yunxi`, etc.) plus hosted Qwen3-TTS and MiMo-V2.5-TTS; omit `speed` for non-Kokoro models |
| **Alibaba DashScope** | `qwen-audio-4-tts` (released 2026-12-30), `qwen3-tts-flash`, `qwen-audio-3.1-tts-*` | ¥1.40 (Qwen4) / ~¥1.05 (Flash) | `qwen3-tts-flash`: `POST /api/v1/services/aigc/multimodal-generation/generation`; `qwen-audio-*`: `POST /api/v1/services/audio/tts/SpeechSynthesizer` | 138 languages + 24 dialects; separate Beijing (`dashscope.aliyuncs.com`) and Singapore (`dashscope-intl.aliyuncs.com`) keys; `_v4` voices required for `qwen-audio-4-tts` |
| **SiliconFlow** | `FunAudioLLM/CosyVoice2-0.5B`, `fishaudio/fish-speech-1.5`, `fnlp/MOSS-TTSD-v0.5` | ~¥1.50 (CosyVoice2) | OpenAI `POST /v1/audio/speech` | Direct China access (`api.siliconflow.cn`); system voices use `${model}:${voice}` format; shares API key with SiliconFlow LLM preset |
| **StepFun** | `stepaudio-3-tts`, `stepaudio-2.5-tts` | ~¥2.85 (¥95/M chars, CJK × 3) | OpenAI `POST /v1/audio/speech` | No top-level `language` parameter; recommends `text_normalization: "enhanced"` and official Chinese voices (`nuanxinlizi`, `qingjuannvsheng`, `cixingnansheng`, etc.) |
| **Fish Audio** | `s3-pro`, `s3-pro-free`, `s2.1-pro`, `s2.1-pro-free`, `s2-pro` | ~¥3.20 zh / ~¥1.06 en ($15/M UTF-8 bytes) | Native REST `POST /v1/tts` (`model` header, returns binary MP3) | Supports `prosody.speed` (`[0.5, 2.0]`) on paid models; `-free` tiers reject custom speed with HTTP 400 and must omit `prosody` |
| **MiniMax** | `speech-2.8-turbo`, `speech-2.8-hd` | ¥8.5 (Turbo) / ¥14.2 (HD) | Native REST `/v1/t2a_v2` (CJK × 2) | High emotional fidelity, pricier for daily long-form reading |
| **Volcengine Doubao** | Seed-TTS 2.0 / 3.0 | ¥1.5–¥3.0 | Multi-credential (`AppID + Token + ResourceID`) | Strong Chinese quality, higher setup friction in a pure extension UI |

## Official documentation verification (2026-12-30)

All 5 built-in cloud providers were verified directly against their live official API documentation:

- **Alibaba Bailian DashScope**: `https://docs.bailian.console.aliyun.com/zh/model-studio/qwen-audio-tts-http-api.md`, `qwen-audio-tts-voice-list.md`, `non-realtime-tts-user-guide.md`, `base-url.md`
- **SiliconFlow**: `https://docs.siliconflow.com/cn/api-reference/audio/create-speech`, `https://docs.siliconflow.com/cn/userguide/capabilities/text-to-speech`
- **DeepInfra**: `https://api.deepinfra.com/v1/openai/models`, `/models/hexgrad/Kokoro-82M`, `/models/Qwen/Qwen3-TTS`, `/models/XiaomiMiMo/MiMo-V2.5-tts`
- **Fish Audio**: `https://docs.fish.audio/api-reference/endpoint/openapi-v1/text-to-speech.md`
- **StepFun**: `https://platform.stepfun.com/docs/zh/api-reference/audio/create-audio.md`, `guides/models/stepaudio-3-tts.md`, `guides/developer/tts.md`

## Providers excluded from default presets

- **OpenAI legacy standalone TTS (`tts-1`, `tts-1-hd`, `gpt-4o-mini-tts`):** Scheduled for shutdown on 2027-01-06 in favor of token-billed Realtime APIs.
- **ElevenLabs / Cartesia Sonic 3.6:** High quality/speed but ¥26–¥200+ per 10K characters makes daily long-article reading expensive.

## Recommended first-batch integration (decided in D-10)

1. Ship presets for **Alibaba DashScope (Beijing & Singapore)**, **SiliconFlow**, **DeepInfra**, **Fish Audio**, **StepFun**, and **Custom OpenAI-compatible `/v1/audio/speech`** behind a single `CloudTtsProvider` adapter supporting three wire protocols (`openai-speech`, `dashscope-multimodal`, `fish-tts`).
2. Expose **云端 TTS** as an explicit voice-mode card (`routingMode: 'cloud-tts'`), excluded from default `auto` routing so page text never leaves the device or incurs cloud billing unless explicitly selected, with per-origin optional HTTPS permissions requested on user gesture.
