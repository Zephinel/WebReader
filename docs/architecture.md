# WebReader Architecture

Kind: Norm (decided architecture, D-3, D-4, D-6, D-7, D-8, D-9, D-10, D-11) and Description of implemented Phase 0–4 modules.

## Content extraction pipeline

WebReader uses a **two-stage hybrid extraction pipeline** followed by speech preprocessing (D-3):

1. **Layer 1 — Default local heuristic extraction (`src/extractor/dom-extractor.ts`, implemented):**
   - Runs `Defuddle` inside the active tab's Content Script. It stamps live DOM blocks (headings, paragraphs, lists, blockquotes, `pre`, `table`, and paragraph-role `div`s) with `data-webreader-block` (`blockId`) and O(1) text indices for highlight, auto-scroll, and click-to-jump. Uses single-pass extraction without content-pattern truncation on multi-section wiki/encyclopedia layouts (and safety-retries on truncated pages) and falls back to semantic live-DOM extraction if `Defuddle` returns empty content.
2. **Layer 2 — Optional LLM refinement & spoken rewriting (`src/extractor/llm-refiner.ts`, implemented, D-3, D-8):**
   - Triggered interactively from the Side Panel or automatically after extraction when `settings.llm.autoRefine` is enabled. Interactive `chrome-ai` runs directly in the Side Panel (`APPLY_REFINEMENT`) to keep user activation, while `ollama` and remote APIs run via Background (`REFINE_CONTENT`).
   - Supports three backends behind one contract:
     - **Chrome Built-in AI** (Gemini Nano `LanguageModel` / `ai.languageModel`, run directly in the Side Panel `Window` on interactive clicks/tests and delegated to the Offscreen `Window` context for background-initiated `autoRefine`);
     - **Local OpenAI-compatible server** (Ollama / LM Studio on `localhost`);
     - **Remote OpenAI-compatible API** (built-in provider presets in `src/shared/catalog.ts` or custom endpoint + API key, requesting optional HTTPS host permission per origin on click).
   - Batches blocks per provider budget (`1,600` chars / `12` blocks serial for `chrome-ai`, or `16,000` chars / `100` blocks with 3-way concurrency for `ollama` and remote APIs). Parses `{ mainContentNote, verdicts, rewrites }` (with legacy `{ decisions }` fallback), enforces a document-level 100%-skip guard, and preserves `blockId` anchors.
3. **Speech preprocessor & streaming sentence chunker (`src/extractor/speech-preprocessor.ts`, implemented):**
   - Strips bare URLs and citation brackets, and applies Phase 3 `spokenText` rewrites or code-block policies (`skip`, `placeholder`, `read`) while keeping `blockId`. Splits text into short streaming sentences (up to 120 chars) tagged with `{ blockId, sentenceIndex, text, lang }` (`zh`, `en`, or `mixed`).

## TTS provider architecture

WebReader defines a unified `TtsProvider` contract so speech engines can be routed automatically or switched manually without changing the playback or UI layers (D-4):

- **Core interface (`src/tts/provider.ts`, implemented):** `TtsProvider` supports audio synthesis returning encoded audio or raw Float32 PCM (`mode: 'audio'`), native direct playback (`mode: 'direct'`), and optional on-device weight lifecycle hooks (`getModelStatus`, `downloadModel`, `clearModelCache`). `TtsRouter` resolves each chunk across local Tiers 1–3 or explicit opt-in `cloud-tts`, triggering background downloads with Web Speech fallback for uncached on-device engines.
- **Streaming audio queue (`src/tts/audio-queue.ts`, implemented):** Synthesizes sentence 0 alone first for minimal time-to-first-audio (TTFA) and emits `playing` as soon as Web Audio output starts. Plays encoded audio (`decodeAudioData`) and Float32 PCM (`AudioContext.createBuffer`), while serially prefetching (`concurrency = 1`, `prefetchAhead = 2`) to prevent GPU/WASM contention.
- **Model cache manager (`src/tts/model-cache.ts`, implemented):** Persists on-device weights in OPFS (`webreader-models/`) with Cache API fallback and streams downloads with progress callbacks. Inspects and clears both OPFS and Transformers.js / Kokoro Cache API stores (`transformers-cache`, `kokoro-voices`).
- **Three-tier local stack + opt-in Cloud TTS (D-4, D-10, D-11):**
  1. **Tier 1 — Local Sidecar OpenAI-compatible `/v1/audio/speech` (`src/tts/openai-sidecar-provider.ts`, implemented):**
     - Supports local open-weight models across platforms using the OS-aware presets in [Build toolchain and UI stack](#build-toolchain-and-ui-stack) (`mlx-audio`, `Kokoro-FastAPI`, CUDA `Qwen3-TTS`, `OmniVoice`, `VoxCPM2`, D-11). Remote HTTPS OpenAI-compatible gateways belong to Opt-in Cloud TTS (`custom` preset) so optional host permissions are requested per origin.
     - Health-checked (1.5 s timeout, cached 60 s, invalidated on playback start) and auto-swaps Mandarin Kokoro voices to `af_heart` on pure English chunks. Attaches `lang_code` (`z` / `a`) for `mlx-audio` Kokoro models while keeping clean OpenAI payloads for `Kokoro-FastAPI`. In `auto` mode, an unreachable Sidecar falls through to Tier 2 then Tier 3. In explicit `sidecar` mode, it falls back directly to Tier 3 (`web-speech`) with a notice.
  2. **Tier 2 — Built-in browser on-device engines (implemented, Phase 2):**
     - **`mili-tts` (`src/tts/mili-tts-provider.ts`, WASM + GGUF):** Bundles Apache-2.0 `mili_web` WASM runtime under `public/mili/` for MV3 CSP compliance. Downloads `mili-yomi-zh-q4_1.gguf` (~1.9 MB) and `mili-tts-zh-{suqing,linxi,luchuan}-q8_0.gguf` (~4.8 MB) on demand into OPFS/Cache API. Preferred automatically for Mandarin Chinese (`lang === 'zh'`).
     - **`Kokoro-82M-v1.1-zh` (`src/tts/kokoro-browser-provider.ts`, `@uzen/kokoro-js` + ONNX Runtime Web):** Bundles local `onnxruntime-web` `.asyncify` WASM assets into `/ort/` for MV3 CSP compliance. Downloads `onnx-community/Kokoro-82M-v1.1-zh-ONNX` (WebGPU `fp32` ~324 MB to avoid `fp16` `NaN` silence, with WASM `q8` ~121 MB fallback and PCM validation) and voice embeddings into Cache API. Preferred automatically for English and mixed Chinese–English (`lang === 'en' | 'mixed'`).
  3. **Tier 3 — Web Speech API fallback (`src/tts/web-speech-provider.ts`, implemented):**
     - Zero-download browser fallback used while on-device weights are downloading, if a local Sidecar or explicit Cloud TTS endpoint is unavailable, or when no on-device model is cached yet.
  4. **Opt-in Cloud TTS (`src/tts/cloud-tts-provider.ts`, D-10, D-13):**
     - Activated **only** when `routingMode === 'cloud-tts'` (never probed or called in `auto` mode so page text stays on-device and incurs zero cloud fees by default).
     - Adapts three HTTPS REST protocols behind one `TtsProvider` (`id: 'cloud-tts'`). Supports OpenAI `/audio/speech` (SiliconFlow `CosyVoice2-0.5B` / `fish-speech-1.5` / `MOSS-TTSD-v0.5`, DeepInfra, StepFun, Custom), Alibaba DashScope (`multimodal-generation/generation` and `audio/tts/SpeechSynthesizer`), and Fish Audio `/v1/tts` (`model` header, `prosody.speed` on paid tiers only). Requests per-origin optional HTTPS permissions on click (including `https://*.aliyuncs.com/*` for DashScope OSS audio URLs).

## Extension runtime topology (MV3)

Chromium Manifest V3 enforces strict separation of responsibilities across four execution contexts:

- **Content Script (`entrypoints/reader.content/index.tsx`):** Runs on `http(s)` top-level pages (`runAt: 'document_idle'`) to mount the Shadow DOM floating entry button and GPU-animated Floating Mini Player (`src/ui/FloatingPlayer.tsx`, D-9). Executes `Defuddle` on demand (`EXTRACT_PAGE`), caches tagged DOM elements in `blockElMap` for O(1) highlight and smooth auto-scroll, and forwards click-to-jump events.
- **Background Service Worker (`entrypoints/background.ts`):** Sets `openPanelOnActionClick: true` so toolbar clicks open the Side Panel directly (D-9) and persists per-tab state to `chrome.storage.session` (350 ms debounce). Sends lightweight content snapshots (`totalChunks`, empty `blocks`/`chunks`) to pages, applies transitions (`src/shared/state-transitions.ts`, 260 ms switch debounce), manages Offscreen lifecycles, and brokers typed messages (`src/shared/types.ts`).
- **Offscreen Document (`entrypoints/offscreen/main.ts`, reasons `AUDIO_PLAYBACK` and `WORKERS`):** Hosts `OpenAiSidecarProvider`, `CloudTtsProvider`, `WebSpeechProvider`, `TtsRouter`, `StreamingAudioQueue`, and a Module Web Worker (`src/tts/local-tts.worker.ts`, proxied by `src/tts/worker-local-provider.ts`). The Worker runs `MiliTtsProvider` and `KokoroBrowserProvider` off the shared renderer thread so the Side Panel stays responsive. Calls `KokoroBrowserProvider.dispose()` to free GPU memory when switching explicitly to `sidecar`, `cloud-tts`, `mili-tts`, or `web-speech`.
- **Side Panel (`entrypoints/sidepanel/App.tsx`):** Reads `chrome.storage.session` and `GET_STATE` eagerly for instant open, preserving document identity across `STATE_UPDATED` ticks with progressive windowing (`80` blocks, `content-visibility: auto`, hide-filtered toggle). Runs interactive `chrome-ai` calls in its `Window` context and hosts streamlined settings and cache controls (`src/shared/storage.ts`, `src/shared/catalog.ts`).

## Key MV3 constraints to enforce

- `manifest.json` must declare `'wasm-unsafe-eval'` in `content_security_policy.extension_pages` and package all executable WASM/JS glue (`public/mili/`, `/ort/`) locally inside the extension, while downloading only data weights (`.gguf`, `.onnx`, `.bin`) on demand.
- Reading playback audio and TTS or background `autoRefine` inference must never live in the ephemeral MV3 Service Worker. They run in the Offscreen Document (with WASM/WebGPU inside its Module Web Worker), while interactive `chrome-ai` and Cloud TTS preview audio run in the Side Panel `Window`. Progress events carry `tabId` so SW restarts preserve status updates.

## Build toolchain and UI stack

WebReader bundles MV3 with **WXT** (Vite + TypeScript), builds UI with **Solid 2.0** (`solid-js`, `@solidjs/web`) and **Tailwind CSS**, and tests with **Vitest** (D-6). Cross-platform Sidecar presets live in `src/shared/storage.ts` using `detectHostPlatform`. macOS defaults to Apple Silicon `mlx-audio` (`Kokoro-82M-bf16` primary, `Qwen3-TTS-0.6B` secondary), while Windows and Linux default to `Kokoro-FastAPI` (`127.0.0.1:8880/v1`, `kokoro`, with CUDA `Qwen3-TTS` secondary and `scripts/start-sidecar-windows.ps1`, D-6, D-7, D-11).
