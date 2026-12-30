# WebReader Product Specification

Kind: Norm (decided product intent, D-2 and D-5) and Description of implemented Phase 1–2 behavior. Phase 3 optional LLM refinement is not yet implemented.

## Scope and platform

WebReader is a **Chromium Manifest V3 (MV3)** browser extension targeting Chrome, Edge, and Arc first (D-2).

- **Languages:** Native support for Chinese, English, and mixed Chinese–English web pages (`zh-en-mixed`), including code-switched technical articles and bilingual docs (D-2).
- **Minimal permissions:** Uses `activeTab` and `scripting` so WebReader only injects `entrypoints/reader.content/index.tsx` and reads a page's DOM after the user clicks the toolbar icon, alongside `sidePanel`, `offscreen`, and `storage`. Host permissions are limited to localhost Sidecar (`http://localhost/*`, `http://127.0.0.1/*`) and Hugging Face model weight downloads (`https://huggingface.co/*`, `https://*.huggingface.co/*`, `https://*.hf.co/*`), with optional host permissions for user-configured remote endpoints.

## User interface and reading flow

WebReader combines a lightweight in-page player with an expandable Side Panel (D-5):

1. **Toolbar icon click (implemented in `entrypoints/reader.content/index.tsx` and `src/ui/FloatingPlayer.tsx`):** Extracts meaningful page content, highlights the active paragraph directly on the page, and shows a compact **Floating Mini Player** (isolated in Shadow DOM so page styles never break it).
   - Core controls: play/pause, previous/next paragraph, playback rate, active TTS engine badge (`Sidecar`, `mili-tts`, `Kokoro`, `Web Speech`), and an expand button.
   - Direct navigation: clicking any extracted paragraph on the page jumps playback to that paragraph.
2. **Expandable Chrome Side Panel (implemented in `entrypoints/sidepanel/App.tsx`):** Clicking the expand button (or opening the Side Panel) displays two tabs — **正文** (cleaned, ad-free article synced to active paragraph playback with per-paragraph skip toggles) and **设置**:
   - **Minimal primary settings screen (zero-config optimal default):**
     - **Voice mode cards** (default **智能自动**: auto-uses local Sidecar `mlx-audio` + `Kokoro-82M` when online, otherwise routes to on-device `mili-tts` for Mandarin / `Kokoro-82M-v1.1-zh` for mixed zh-en, falling back silently to Web Speech while uncached, with one-click 7 MB Mandarin download prompt; plus explicit **浏览器离线·中文极速**, **浏览器离线·中英双语**, and **本机 Mac 加速** cards with inline download progress and live status badges);
     - **Context-sensitive voice / preset selector** (shows only the relevant voice or Sidecar preset for the selected mode);
     - **Playback rate slider** with quick presets (`1.0×` / `1.25×` / `1.5×` / `1.75×`).
   - **Collapsible 「高级设置与缓存」 drawer (collapsed by default):** one-click reset to recommended defaults, Web Speech-only toggle, code-block policy, per-model cache size and clear controls (`mili-tts` ~7 MB, `Kokoro-82M-v1.1-zh` ~121 MB WASM Q8 / ~324 MB WebGPU FP32), Kokoro WebGPU/WASM backend selector, and custom Sidecar endpoint / API key / connectivity test. Planned for Phase 3: optional LLM content refinement controls.

## Privacy and data boundaries

- **Local by default:** Default content extraction (`Defuddle`) and built-in browser TTS engines (`mili-tts`, `Kokoro-82M-v1.1-zh`, Web Speech API) execute entirely on-device. No page content leaves the browser unless the user explicitly enables a remote LLM or remote TTS endpoint.
- **On-device storage:** Downloaded TTS model weights are cached in browser storage (OPFS / Cache API) with explicit user controls in the Side Panel to inspect and clear them. Provider settings and optional API keys are stored locally in `chrome.storage.local`.
