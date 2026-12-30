# WebReader Product Specification

Kind: Norm (decided product intent, D-2 and D-5). Implementation status: design phase; no extension code is built yet.

## Scope and platform

WebReader is a **Chromium Manifest V3 (MV3)** browser extension targeting Chrome, Edge, and Arc first (D-2).

- **Languages:** Native support for Chinese, English, and mixed Chinese–English web pages (`zh-en-mixed`), including code-switched technical articles and bilingual docs (D-2).
- **Minimal permissions:** Use `activeTab` so WebReader only reads a page's DOM after the user clicks the toolbar icon, alongside `sidePanel`, `offscreen`, and `storage`. Avoid broad host permissions (`<all_urls>`) in the core reading flow.

## User interface and reading flow

WebReader combines a lightweight in-page player with an expandable Side Panel (D-5):

1. **Toolbar icon click (default flow):** Extracts meaningful page content, highlights the active paragraph directly on the page, and shows a compact **Floating Mini Player** (isolated in Shadow DOM so page styles never break it).
   - Core controls: play/pause, previous/next paragraph, playback rate, active TTS engine badge, and an expand button.
   - Direct navigation: clicking any extracted paragraph on the page jumps playback to that paragraph.
2. **Expandable Chrome Side Panel:** Clicking the expand button (or opening the Side Panel) displays:
   - The cleaned, ad-free article text synchronized sentence-by-sentence with audio playback;
   - Content filter controls (default local rules vs optional LLM refinement / speech-friendly cleanup);
   - TTS engine switcher (Local Sidecar, `mili-tts`, `Kokoro-82M-v1.1-zh`, Web Speech fallback), voice selector, and local model download/cache management.

## Privacy and data boundaries

- **Local by default:** Default content extraction (`Defuddle`) and built-in browser TTS engines (`mili-tts`, `Kokoro-82M-v1.1-zh`, Web Speech API) execute entirely on-device. No page content leaves the browser unless the user explicitly enables a remote LLM or remote TTS endpoint.
- **On-device storage:** Downloaded TTS model weights are cached in browser storage (OPFS / Cache API) with explicit user controls to inspect and clear them. Provider settings and optional API keys are stored locally in `chrome.storage.local`.
