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
2. **Expandable Chrome Side Panel (implemented in `entrypoints/sidepanel/App.tsx`):** Clicking the expand button (or opening the Side Panel) displays:
   - The cleaned, ad-free article text synchronized with active paragraph playback and per-paragraph skip toggles;
   - TTS engine router (`auto`, `mili-tts`, `kokoro`, `sidecar`, `web-speech`);
   - **On-device offline model manager:** download status, live progress bars, voice pickers, WebGPU/WASM backend selector, cached size readouts, and one-click cache clearing for `mili-tts` (~7 MB Mandarin) and `Kokoro-82M-v1.1-zh` (~121 MB WASM Q8 / ~324 MB WebGPU FP32 bilingual);
   - Local Sidecar configuration with one-click Apple Silicon `mlx-audio` presets (`Kokoro-82M-bf16` fast M1 preset and `Qwen3-TTS-0.6B` high-expressiveness preset) and connectivity test;
   - Reading preferences (playback rate and code-block policy). Planned for Phase 3: optional LLM content refinement controls.

## Privacy and data boundaries

- **Local by default:** Default content extraction (`Defuddle`) and built-in browser TTS engines (`mili-tts`, `Kokoro-82M-v1.1-zh`, Web Speech API) execute entirely on-device. No page content leaves the browser unless the user explicitly enables a remote LLM or remote TTS endpoint.
- **On-device storage:** Downloaded TTS model weights are cached in browser storage (OPFS / Cache API) with explicit user controls in the Side Panel to inspect and clear them. Provider settings and optional API keys are stored locally in `chrome.storage.local`.
