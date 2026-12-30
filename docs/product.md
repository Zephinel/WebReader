# WebReader Product Specification

Kind: Norm (decided product intent, D-2, D-5, D-7, D-8, D-9, D-10, D-11) and Description of implemented Phase 1–4 behavior.

## Scope and platform

WebReader is a **Chromium Manifest V3 (MV3)** browser extension targeting Chrome, Edge, and Arc across **macOS, Windows, and Linux** (D-2, D-11).

- **Languages:** Native support for Chinese, English, and mixed Chinese–English web pages (`zh-en-mixed`), including code-switched technical articles and bilingual docs (D-2).
- **Minimal permissions:** Mounts only the lightweight Shadow DOM floating entry button on `http(s)` top-level pages (`entrypoints/reader.content/index.tsx`, `runAt: 'document_idle'`) without reading page content until the user clicks the floating button or triggers reading from the Side Panel; alongside `activeTab`, `scripting`, `sidePanel`, `offscreen`, and `storage`. Host permissions are limited to localhost Sidecar (`http://localhost/*`, `http://127.0.0.1/*`) and Hugging Face model weight downloads (`https://huggingface.co/*`, `https://*.huggingface.co/*`, `https://*.hf.co/*`), with optional host permissions requested per HTTPS origin when configuring remote LLM or Cloud TTS endpoints.

## User interface and reading flow

WebReader combines an animated in-page floating entry button / Mini Player with a toolbar-triggered Side Panel (D-5, D-9):

1. **In-page Floating Entry Button → Animated Floating Mini Player (implemented in `entrypoints/reader.content/index.tsx` and `src/ui/FloatingPlayer.tsx`, D-9):** Every top-level web page shows a compact bottom-right floating entry button (isolated in Shadow DOM so page styles never break it). Clicking the button immediately extracts meaningful page content, starts reading, highlights the active paragraph directly on the page, and smoothly morphs/expands the button into the fixed-width **Floating Mini Player** (clicking `×` stops reading and smoothly collapses back into the entry button).
   - Core controls: play/pause, previous/next paragraph, playback rate, live status dot + engine/backend badge (`Sidecar`, `mili-tts`, `Kokoro`, `系统语音`, with backend or `合成中` phase), expand button (`正文`), collapse/close button (`×`), and auto-expiring / live-progress status pill (`src/ui/NoticeBanner.tsx`).
   - Direct navigation: clicking any extracted paragraph on the page jumps playback to that paragraph.
2. **Chrome Toolbar Icon → Side Panel (implemented in `entrypoints/background.ts` and `entrypoints/sidepanel/App.tsx`, D-9):** Clicking the browser toolbar extension icon directly opens/toggles the Chrome Side Panel (also reachable via the Floating Mini Player's `正文` button). It displays a live status header (`mode → engine (backend) · phase`), an overlay toast banner (`src/ui/NoticeBanner.tsx`), and two tabs — **正文** (cleaned, ad-free article synced to active paragraph playback with per-paragraph skip toggles, progressive rendering + hide-filtered toggle for long pages, one-click `AI 精筛` + `还原` buttons, and inline `AI 过滤` / `AI 口语摘要` badges per block, D-8) and **设置** (D-7):
   - **Minimal primary settings screen:**
     - **Voice mode cards:** default **智能自动** (follows the three-tier local routing stack in [Architecture](architecture.md#tts-provider-architecture), with a one-click 7 MB Mandarin download prompt when uncached), plus explicit **浏览器离线 · 中文极速**, **浏览器离线 · 中英双语**, **本机加速** (OS-aware: macOS `mlx-audio` / Windows & Linux `Kokoro-FastAPI` CUDA·CPU, D-11), and opt-in **云端 TTS** (D-10, excluded from `auto` routing) cards with inline download progress, cached size, one-click model deletion (`删除`), and live status badges;
     - **Context-sensitive voice / preset selector:** displays only the voice dropdown, platform-switchable Sidecar presets (`macOS (MLX)` and `Windows / Linux`, with quick-start command hints and `scripts/start-sidecar-windows.ps1`, [Architecture](architecture.md#build-toolchain-and-ui-stack), D-7, D-11), or Cloud TTS preset / API key / model / voice / test controls (`src/shared/catalog.ts`, D-10: Alibaba DashScope `qwen-audio-4-tts` & `qwen3-tts-flash` Beijing/Singapore, SiliconFlow, DeepInfra, Fish Audio, StepFun, Custom) relevant to the active mode;
     - **Playback rate slider** with quick presets (`1.0×` / `1.25×` / `1.5×` / `1.75×`).
   - **Collapsible 「AI 正文精筛（可选）」 drawer (D-8, collapsed by default):** built-in provider presets (`src/shared/catalog.ts`: Chrome Built-in AI Gemini Nano with one-click download and `chrome://on-device-internals` removal link, local Ollama / LM Studio, OpenCode Go & OpenCode Console/Zen, DeepSeek, OpenAI, Google Gemini, Qwen/DashScope, Zhipu GLM, Kimi, OpenRouter, SiliconFlow — requiring only API key + model selection with no manual URL typing, plus a custom endpoint option), opt-in auto-refine toggle, complex code/table spoken-summary toggle, and availability test.
   - **Collapsible 「高级设置与缓存」 drawer (collapsed by default):** one-click reset to recommended defaults, Web Speech-only toggle, code-block policy, per-model cache inspection and clear controls, Kokoro WebGPU/WASM backend selector, and custom Sidecar endpoint / API key / connectivity test.

## Privacy and data boundaries

- **Local by default:** Default content extraction (`Defuddle`), built-in browser TTS engines (`mili-tts`, `Kokoro-82M-v1.1-zh`, Web Speech API), and auto-detected localhost Sidecar (`127.0.0.1:8000` on macOS or `127.0.0.1:8880` on Windows/Linux, D-11) execute entirely on-device. No page content leaves the user's device unless the user explicitly enables a remote LLM or remote TTS endpoint.
- **On-device storage:** Downloaded TTS model weights are cached in browser storage (OPFS / Cache API) with explicit user controls in the Side Panel to inspect and clear them. Provider settings and optional API keys are stored locally in `chrome.storage.local`.
