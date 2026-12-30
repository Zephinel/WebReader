# WebReader Architecture

Kind: Norm (decided architecture, D-3, D-4, D-6) and Description of implemented Phase 0–1 modules. Phase 2 built-in WASM/WebGPU providers and Phase 3 LLM refinement remain planned.

## Content extraction pipeline

WebReader uses a **two-stage hybrid extraction pipeline** followed by speech preprocessing (D-3):

1. **Layer 1 — Default local heuristic extraction (`src/extractor/dom-extractor.ts`, implemented):**
   - Uses `Defuddle` in the active tab's Content Script while stamping live DOM blocks with `data-webreader-block` (`blockId`) so extracted paragraphs remain anchored for live highlight and click-to-jump. Falls back to semantic live-DOM extraction if `Defuddle` returns empty content.
2. **Layer 2 — Optional LLM refinement & speech rewriting (planned, Phase 3):**
   - User-toggleable pass for complex pages where DOM heuristics miss inline promotions, noisy forum threads, or un-speakable layouts, or when the user wants a condensed/spoken-style pass.
   - Pluggable LLM provider interface supporting:
     - **Chrome Built-in AI** (Gemini Nano `Prompt API`, zero setup, chunked to fit its ~2K–4K token context window);
     - **Local OpenAI-compatible server** (Ollama / LM Studio on `localhost`);
     - **Remote OpenAI-compatible API** (user-supplied endpoint and API key).
   - Returns structured block filtering (`keep` / `skip` / optional spoken rewrite per `blockId`) so DOM paragraph anchors stay intact.
3. **Speech preprocessor & streaming sentence chunker (`src/extractor/speech-preprocessor.ts`, implemented):**
   - Strips bare URLs and citation brackets, applies configurable code-block handling (`skip`, `placeholder`, or `read`), splits text into short streaming sentences (up to 120 chars), and tags each chunk with `{ blockId, sentenceIndex, text, lang }` (`zh`, `en`, or `mixed`).

## TTS provider architecture

WebReader defines a unified `TtsProvider` contract so speech engines can be routed automatically or switched manually without changing the playback or UI layers (D-4):

- **Core interface (`src/tts/provider.ts`, implemented):** `TtsProvider` supports decoded audio synthesis (`mode: 'audio'`) and native direct playback (`mode: 'direct'`), orchestrated by `TtsRouter` and `StreamingAudioQueue` (`src/tts/audio-queue.ts`, prefetch depth 2).
- **Three-tier engine stack (D-4):**
  1. **Tier 1 — Local Sidecar / Remote OpenAI-compatible `/v1/audio/speech` (`src/tts/openai-sidecar-provider.ts`, implemented):**
     - Primary high-fidelity path for users running local open-weight models (such as Apple Silicon MLX `Qwen3-TTS-0.6B`, `OmniVoice`, `VoxCPM2`, or `IndexTTS-2.5`) or a remote OpenAI-compatible TTS endpoint.
     - Automatically health-checked when selected; falls back cleanly to Web Speech if unreachable.
  2. **Tier 2 — Built-in browser on-device engines (planned, Phase 2; routing hooks already wired in `TtsRouter`):**
     - **`mili-tts` (WASM + GGUF):** ~5.1 MB Q8_0 voice + ~2.0 MB `mili-yomi-zh` polyphone/prosody frontend (~72 MiB WASM memory, ~30× real-time single-threaded). Used for instant Mandarin Chinese cold start (`lang === 'zh'`).
     - **`Kokoro-82M-v1.1-zh` (ONNX Runtime Web, WebGPU with WASM fallback):** Handles English, mixed Chinese–English chunks (`lang === 'en' | 'mixed'`), and higher-fidelity bilingual voices.
     - Weights are never packaged into the extension bundle; they download on demand with progress reporting and persist in OPFS / Cache API.
  3. **Tier 3 — Web Speech API fallback (`src/tts/web-speech-provider.ts`, implemented):**
     - Zero-download browser fallback used while on-device weights are downloading, if a local Sidecar is unreachable, or on devices lacking WebGPU/WASM headroom.

## Extension runtime topology (MV3)

Chromium Manifest V3 enforces strict separation of responsibilities across four execution contexts:

- **Content Script (`entrypoints/reader.content/index.tsx`):** Runtime-injected via `activeTab` + `scripting`; runs `Defuddle`, tags readable DOM blocks with `blockId`, renders the Shadow DOM Floating Mini Player (`src/ui/FloatingPlayer.tsx`), highlights the active paragraph, and forwards click-to-jump events.
- **Background Service Worker (`entrypoints/background.ts`):** Owns per-tab session state, handles toolbar icon clicks (`chrome.action.onClicked`), manages Offscreen Document and Side Panel lifecycles, and brokers typed messages (`src/shared/types.ts`).
- **Offscreen Document (`entrypoints/offscreen/main.ts`, reasons `AUDIO_PLAYBACK` and `WORKERS`):** Runs `TtsRouter` and `StreamingAudioQueue`, fetches Sidecar `/v1/audio/speech` audio, plays decoded audio via Web Audio API (or Web Speech fallback), and emits progress events. Phase 2 will add Web Worker WASM/WebGPU execution for `mili-tts` and `Kokoro-82M-v1.1-zh`.
- **Side Panel (`entrypoints/sidepanel/App.tsx`):** Displays the cleaned article transcript synchronized to the active `blockId`, per-paragraph skip toggles, provider/Sidecar configuration (`src/shared/storage.ts`), and reading preferences.

## Key MV3 constraints to enforce

- `manifest.json` must declare `'wasm-unsafe-eval'` in `content_security_policy.extension_pages` to execute Rust/ONNX WASM runtimes.
- Audio playback and model inference must never live in the ephemeral MV3 Service Worker; all audio/inference lives in the Offscreen Document.
- Playback must stream sentence-by-sentence to keep time-to-first-audio (TTFA) near 1–2 seconds rather than blocking on whole-page synthesis.

## Build toolchain and UI stack

WebReader uses **WXT** (Vite + TypeScript) for MV3 bundling, **Solid 2.0** (`solid-js` + `@solidjs/web`) with **Tailwind CSS** for the Shadow DOM Floating Mini Player and Chrome Side Panel, and **Vitest** for unit tests (D-6). The default Sidecar configuration includes a preset for Apple Silicon `mlx-audio` running `Qwen3-TTS-0.6B` over an OpenAI-compatible `/v1/audio/speech` endpoint (D-6).
