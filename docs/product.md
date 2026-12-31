# WebReader Product Specification

Kind: Norm (decided product intent, D-2, D-5, D-7, D-8, D-9, D-10, D-11) and Description of implemented Phase 1–4 behavior.

## Scope and platform

WebReader is a **Chromium Manifest V3 (MV3)** browser extension targeting Chrome, Edge, and Arc across **macOS, Windows, and Linux** (D-2, D-11).

- **Languages:** Native support for Chinese, English, and mixed Chinese–English web pages (`zh-en-mixed`), including code-switched technical articles and bilingual docs (D-2).
- **Minimal permissions:** Mounts only the lightweight Shadow DOM floating entry button on `http(s)` top-level pages (`entrypoints/reader.content/index.tsx`, `runAt: 'document_idle'`). Page content stays unread until the user clicks the floating button or triggers reading from the Side Panel. Extension permissions are `activeTab`, `scripting`, `sidePanel`, `offscreen`, and `storage`. Host permissions cover localhost Sidecar (`http://localhost/*`, `http://127.0.0.1/*`) and Hugging Face weights (`https://huggingface.co/*`, `https://*.huggingface.co/*`, `https://*.hf.co/*`). Optional host permissions are requested per HTTPS origin for remote LLM or Cloud TTS endpoints.

## User interface and reading flow

WebReader combines an animated in-page floating entry button / Mini Player with a toolbar-triggered Side Panel (D-5, D-9):

1. **In-page Floating Entry Button → Animated Floating Mini Player (`entrypoints/reader.content/index.tsx`, `src/ui/FloatingPlayer.tsx`, D-9):** Top-level web pages show a compact bottom-right floating entry button inside Shadow DOM so page styles never break it. Clicking the button extracts main content, starts reading, highlights the active paragraph on the page, and expands into the **Floating Mini Player**. Clicking `×` stops reading and collapses back into the entry button.
   - Core controls include play/pause, previous/next paragraph, playback rate, and a live engine/backend badge (`本机加速`, `云端 TTS`, `mili-tts`, `Kokoro`, `系统语音`, with backend or `合成中` phase). The bar also includes an expand button (`正文`), a close button (`×`), and an auto-expiring status pill (`src/ui/NoticeBanner.tsx`).
   - Direct navigation: clicking any extracted paragraph on the page jumps playback to that paragraph.
2. **Chrome Toolbar Icon → Side Panel (`entrypoints/background.ts`, `entrypoints/sidepanel/App.tsx`, D-9):** Clicking the toolbar icon opens or toggles the Chrome Side Panel. Users can also open it from the Floating Mini Player's `正文` button. It shows a live status header (`mode → engine (backend) · phase`), an overlay toast (`src/ui/NoticeBanner.tsx`), and two tabs — **正文** (D-8) and **设置** (D-7):
   - **正文 tab:** Shows cleaned article blocks synced to playback with per-paragraph skip toggles, progressive rendering, and a hide-filtered toggle for long pages. Users can run one-click `AI 精筛` or `还原` and inspect inline `AI 过滤` / `AI 口语摘要` badges.
   - **Voice mode cards:** Default **智能自动** follows the three-tier local stack in [Architecture](architecture.md#tts-provider-architecture) and offers a one-click 7 MB download prompt when uncached. Explicit cards cover **离线中文**, **离线双语**, **本机加速** (OS-aware: macOS `mlx-audio` or Windows/Linux `Kokoro-FastAPI`, D-11), and opt-in **云端 TTS** (excluded from `auto`, D-10). Cards show download progress, cached size, `删除` controls, and live connection badges.
   - **Context-sensitive voice / preset selector:** Displays only the controls relevant to the active mode. Sidecar mode offers `macOS (MLX)` and `Windows / Linux` presets with quick-start hints and `scripts/start-sidecar-windows.ps1` ([Architecture](architecture.md#build-toolchain-and-ui-stack), D-7, D-11). Cloud TTS mode exposes zero-URL presets in `src/shared/catalog.ts` (DashScope Beijing/Singapore, SiliconFlow, DeepInfra, Fish Audio, StepFun, Custom) with API key, model, voice, and live preview controls (D-10).
   - **Playback rate slider** with quick presets (`1.0×` / `1.25×` / `1.5×` / `1.75×`).
   - **Collapsible 「AI 正文精筛（可选）」 drawer (D-8, collapsed by default):** Provides zero-URL presets (`src/shared/catalog.ts`) for Chrome Built-in AI (with `chrome://on-device-internals` link), local Ollama/LM Studio, and major cloud LLM APIs, plus a custom option. Includes auto-refine toggle, code/table spoken-summary toggle, and availability test.
   - **Collapsible 「高级设置与缓存」 drawer (collapsed by default):** Includes one-click reset to recommended defaults, `系统语音` switch, code-block policy, and per-model cache deletion controls. It also provides the Kokoro WebGPU/WASM selector and custom Sidecar endpoint / API key / connectivity test fields.

## Privacy and data boundaries

- **Local by default:** Default extraction (`Defuddle`), built-in TTS (`mili-tts`, `Kokoro-82M-v1.1-zh`, Web Speech API), and auto-detected localhost Sidecar (`127.0.0.1:8000` on macOS, `127.0.0.1:8880` on Windows/Linux, D-11) run on-device. No page content leaves the user's device unless the user explicitly enables a remote LLM or remote TTS endpoint.
- **On-device storage:** Downloaded TTS model weights are cached in browser storage (OPFS / Cache API) with explicit user controls in the Side Panel to inspect and delete them. Provider settings and optional API keys are stored locally in `chrome.storage.local`.
