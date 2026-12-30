# WebReader Architecture

Kind: Norm (decided architecture, D-3 and D-4) and planned design. Implementation status: design phase; no extension code is built yet.

## Content extraction pipeline

WebReader uses a **two-stage hybrid extraction pipeline** followed by speech preprocessing (D-3):

1. **Layer 1 — Default local heuristic extraction (`Defuddle`):**
   - Runs locally in the active tab's Content Script in under ~50 ms with zero token cost and zero network traffic.
   - Strips ads, navigation bars, sidebars, footers, cookie banners, and boilerplate while preserving structural blocks (headings, paragraphs, lists, quotes, code blocks) and binding each block to a stable `blockId` pointing to the original DOM element for live highlight sync.
2. **Layer 2 — Optional LLM refinement & speech rewriting:**
   - User-toggleable pass for complex pages where DOM heuristics miss inline promotions, noisy forum threads, or un-speakable layouts, or when the user wants a condensed/spoken-style pass.
   - Pluggable LLM provider interface supporting:
     - **Chrome Built-in AI** (Gemini Nano `Prompt API`, zero setup, chunked to fit its ~2K–4K token context window);
     - **Local OpenAI-compatible server** (Ollama / LM Studio on `localhost`);
     - **Remote OpenAI-compatible API** (user-supplied endpoint and API key).
   - Returns structured block filtering (`keep` / `skip` / optional spoken rewrite per `blockId`) so DOM paragraph anchors stay intact.
3. **Speech preprocessor & streaming sentence chunker:**
   - Cleans raw URLs, footnote noise, and configurable code-block/table handling (skip, summarize placeholder, or read).
   - Splits each kept block into short sentences tagged with `{ blockId, sentenceIndex, text, lang }` (`zh`, `en`, or `mixed`) so synthesis begins on sentence 1 immediately instead of waiting for the full article.

## TTS provider architecture

WebReader defines a unified `TtsProvider` contract so speech engines can be routed automatically or switched manually without changing the playback or UI layers (D-4):

- **Core interface:** `id`, `label`, `isReady()`, `prepare(onProgress)`, `listVoices()`, `synthesize(chunk, opts) -> PcmAudio`, `dispose()`.
- **Three-tier engine stack (D-4):**
  1. **Tier 1 — Local Sidecar / Remote OpenAI-compatible `/v1/audio/speech`:**
     - Primary high-fidelity path for users running local open-weight models (such as Apple Silicon MLX `Qwen3-TTS-0.6B`, `OmniVoice`, `VoxCPM2`, or `IndexTTS-2.5`) or a remote OpenAI-compatible TTS endpoint.
     - Automatically health-checked when selected; falls back cleanly if the local server is offline.
  2. **Tier 2 — Built-in browser on-device engines (dual-engine routing):**
     - **`mili-tts` (WASM + GGUF):** ~5.1 MB Q8_0 voice + ~2.0 MB `mili-yomi-zh` polyphone/prosody frontend (~72 MiB WASM memory, ~30× real-time single-threaded). Used for instant Mandarin Chinese cold start (`lang === 'zh'`).
     - **`Kokoro-82M-v1.1-zh` (ONNX Runtime Web, WebGPU with WASM fallback):** Handles English, mixed Chinese–English chunks (`lang === 'en' | 'mixed'`), and higher-fidelity bilingual voices.
     - Weights are never packaged into the extension bundle; they download on demand with progress reporting and persist in OPFS / Cache API.
  3. **Tier 3 — Web Speech API fallback:**
     - Zero-download browser fallback used while on-device weights are downloading, if a local Sidecar is unreachable, or on devices lacking WebGPU/WASM headroom.

## Extension runtime topology (MV3)

Chromium Manifest V3 enforces strict separation of responsibilities across four execution contexts:

- **Content Script (per active tab):** Runs `Defuddle`, tags readable DOM blocks with `blockId`, renders the Shadow DOM Floating Mini Player, highlights the active paragraph, and forwards user click-to-jump events.
- **Background Service Worker:** Owns session state coordination, handles toolbar icon clicks (`chrome.action.onClicked`), manages Offscreen Document and Side Panel lifecycles, and brokers typed messages between Content Script, Offscreen Document, and Side Panel.
- **Offscreen Document (`chrome.offscreen`, reasons `AUDIO_PLAYBACK` and `WORKERS`) + Web Worker:** Runs WASM/WebGPU TTS inference (`mili-tts` and `Kokoro-82M-v1.1-zh`), fetches Sidecar `/v1/audio/speech` audio, maintains a double-buffered sentence queue (synthesizing sentence `N+1` while playing sentence `N` via Web Audio API), and emits playback state events.
- **Side Panel:** Displays the cleaned article transcript synchronized to the active `blockId` / `sentenceIndex`, exposes AI filter controls, provider/voice selection, Sidecar endpoint configuration, and OPFS weight cache management.

## Key MV3 constraints to enforce

- `manifest.json` must declare `'wasm-unsafe-eval'` in `content_security_policy.extension_pages` to execute Rust/ONNX WASM runtimes.
- Audio playback and model inference must never live in the ephemeral MV3 Service Worker; all audio/inference lives in the Offscreen Document.
- Playback must stream sentence-by-sentence to keep time-to-first-audio (TTFA) near 1–2 seconds rather than blocking on whole-page synthesis.

## Build toolchain and UI stack

WebReader uses **WXT** (Vite + TypeScript) for MV3 bundling, **Solid 2.0** (`solid-js` + `@solidjs/web`) with **Tailwind CSS** for the Shadow DOM Floating Mini Player and Chrome Side Panel, and **Vitest** for unit tests (D-6). The default Sidecar configuration includes a preset for Apple Silicon `mlx-audio` running `Qwen3-TTS-0.6B` over an OpenAI-compatible `/v1/audio/speech` endpoint (D-6).
