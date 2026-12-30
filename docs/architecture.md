# WebReader Architecture

Kind: Norm (decided architecture, D-3, D-4, D-6, D-7, D-8) and Description of implemented Phase 0–3 modules.

## Content extraction pipeline

WebReader uses a **two-stage hybrid extraction pipeline** followed by speech preprocessing (D-3):

1. **Layer 1 — Default local heuristic extraction (`src/extractor/dom-extractor.ts`, implemented):**
   - Uses `Defuddle` in the active tab's Content Script while stamping live DOM blocks (including `pre` code blocks and `table` elements) with `data-webreader-block` (`blockId`) so extracted paragraphs remain anchored for live highlight and click-to-jump. Falls back to semantic live-DOM extraction if `Defuddle` returns empty content.
2. **Layer 2 — Optional LLM refinement & spoken rewriting (`src/extractor/llm-refiner.ts`, implemented, D-3, D-8):**
   - Opt-in pass triggered on demand from the Side Panel (`REFINE_CONTENT`) or optionally right after extraction (`settings.llm.autoRefine`).
   - Supports three backends behind one contract:
     - **Chrome Built-in AI** (Gemini Nano `LanguageModel` / `ai.languageModel`, delegated to the Offscreen `Window` context);
     - **Local OpenAI-compatible server** (Ollama / LM Studio on `localhost`);
     - **Remote OpenAI-compatible API** (user-supplied endpoint and API key, requesting optional HTTPS host permission per origin on click).
   - Batches blocks to fit small context windows (~2,800 chars/batch), validates strict JSON decisions (`skip` / `rewrite`) with over-skip guardrails, and preserves `blockId` DOM anchors.
3. **Speech preprocessor & streaming sentence chunker (`src/extractor/speech-preprocessor.ts`, implemented):**
   - Strips bare URLs and citation brackets, applies Phase 3 `spokenText` rewrites when present (while preserving `blockId`) or configurable code-block handling (`skip`, `placeholder`, or `read`), splits text into short streaming sentences (up to 120 chars), and tags each chunk with `{ blockId, sentenceIndex, text, lang }` (`zh`, `en`, or `mixed`).

## TTS provider architecture

WebReader defines a unified `TtsProvider` contract so speech engines can be routed automatically or switched manually without changing the playback or UI layers (D-4):

- **Core interface (`src/tts/provider.ts`, implemented):** `TtsProvider` supports audio synthesis returning encoded audio or raw Float32 PCM (`mode: 'audio'`), native direct playback (`mode: 'direct'`), and optional on-device weight lifecycle hooks (`getModelStatus`, `downloadModel`, `clearModelCache`). `TtsRouter` resolves each chunk across Tiers 1–3 and triggers background model download with immediate Web Speech fallback when an uncached on-device engine is explicitly selected.
- **Streaming audio queue (`src/tts/audio-queue.ts`, implemented):** Synthesizes sentence 0 exclusively first for minimal time-to-first-audio (TTFA), emits `playing` as soon as Web Audio playback starts, plays both encoded audio (`decodeAudioData`) and direct `Float32Array` PCM (`AudioContext.createBuffer`), and runs a serial background prefetcher (`concurrency = 1`, `prefetchAhead = 2`) during playback to prevent local GPU/WASM contention.
- **Model cache manager (`src/tts/model-cache.ts`, implemented):** Persists on-device weights in OPFS (`webreader-models/`) with Cache API fallback, streams downloads with progress updates, and inspects/clears both OPFS and Transformers.js / Kokoro Cache API stores (`transformers-cache`, `kokoro-voices`).
- **Three-tier engine stack (D-4):**
  1. **Tier 1 — Local Sidecar / Remote OpenAI-compatible `/v1/audio/speech` (`src/tts/openai-sidecar-provider.ts`, implemented):**
     - Primary high-fidelity path for users running local open-weight models (`mlx-audio` on Apple Silicon with `Kokoro-82M-bf16` and `Qwen3-TTS-0.6B` presets, `OmniVoice`, or `VoxCPM2`) or a remote OpenAI-compatible TTS endpoint.
     - Health-checked (1.5 s timeout, cached 60 s, invalidated on playback start) and attaches matching `lang_code` / voice for Kokoro Sidecar models. In `auto` mode, an unreachable Sidecar silently falls through to Tier 2 then Tier 3; in explicit `sidecar` mode, it falls back directly to Tier 3 (`web-speech`) with a notice.
  2. **Tier 2 — Built-in browser on-device engines (implemented, Phase 2):**
     - **`mili-tts` (`src/tts/mili-tts-provider.ts`, WASM + GGUF):** Bundles Apache-2.0 `mili_web` WASM runtime under `public/mili/` for MV3 CSP compliance; downloads `mili-yomi-zh-q4_1.gguf` (~1.9 MB) + `mili-tts-zh-{suqing,linxi,luchuan}-q8_0.gguf` (~4.8 MB) on demand into OPFS/Cache API. Preferred automatically for Mandarin Chinese (`lang === 'zh'`).
     - **`Kokoro-82M-v1.1-zh` (`src/tts/kokoro-browser-provider.ts`, `@uzen/kokoro-js` + ONNX Runtime Web):** Bundles local `onnxruntime-web` `.asyncify` WASM assets into extension output (`/ort/`) for MV3 CSP compliance; downloads `onnx-community/Kokoro-82M-v1.1-zh-ONNX` (WebGPU `fp32` ~324 MB to avoid WebGPU `fp16` iSTFT `NaN` silence, with automatic WASM `q8` ~121 MB fallback and PCM NaN/silence validation) and voice embeddings into Cache API. Preferred automatically for English and mixed Chinese–English (`lang === 'en' | 'mixed'`).
  3. **Tier 3 — Web Speech API fallback (`src/tts/web-speech-provider.ts`, implemented):**
     - Zero-download browser fallback used while on-device weights are downloading, if a local Sidecar is unreachable, or when no on-device model is cached yet.

## Extension runtime topology (MV3)

Chromium Manifest V3 enforces strict separation of responsibilities across four execution contexts:

- **Content Script (`entrypoints/reader.content/index.tsx`):** Declared on `http(s)` top-level pages (`runAt: 'document_idle'`) to render the Shadow DOM floating entry button that smoothly animates into the Floating Mini Player (`src/ui/FloatingPlayer.tsx`, D-9); runs `Defuddle` only on demand when triggered (`EXTRACT_PAGE`), tags readable DOM blocks with `blockId`, highlights the active paragraph without redundant reflows, and forwards click-to-jump events.
- **Background Service Worker (`entrypoints/background.ts`):** Configures `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` so toolbar clicks open the Side Panel directly (D-9), owns per-tab session state persisted in `chrome.storage.session` across SW restarts, applies state transitions (`src/shared/state-transitions.ts`) with a 260 ms live-switch debounce, manages Offscreen Document lifecycles, and brokers typed messages (`src/shared/types.ts`).
- **Offscreen Document (`entrypoints/offscreen/main.ts`, reasons `AUDIO_PLAYBACK` and `WORKERS`):** Hosts `OpenAiSidecarProvider`, `WebSpeechProvider`, `TtsRouter`, `StreamingAudioQueue`, and a dedicated Module Web Worker (`src/tts/local-tts.worker.ts`, proxied via `src/tts/worker-local-provider.ts`) that executes `MiliTtsProvider` (WASM) and `KokoroBrowserProvider` (WebGPU/ONNX) off the shared extension renderer thread so Side Panel UI stays responsive while models load or synthesize. Calls `KokoroBrowserProvider.dispose()` (releasing the underlying ONNX/WebGPU session) when switching explicitly to `sidecar`, `mili-tts`, or `web-speech`.
- **Side Panel (`entrypoints/sidepanel/App.tsx`):** Eagerly reads `chrome.storage.session` + `GET_STATE` for instant open, displays the cleaned article transcript synchronized to the active `blockId` with per-paragraph skip toggles, and provides the streamlined settings screen and collapsible advanced/cache controls (`src/shared/storage.ts`, `src/shared/catalog.ts`).

## Key MV3 constraints to enforce

- `manifest.json` must declare `'wasm-unsafe-eval'` in `content_security_policy.extension_pages` and package all executable WASM/JS glue (`public/mili/`, `/ort/`) locally inside the extension, while downloading only data weights (`.gguf`, `.onnx`, `.bin`) on demand.
- Audio playback and model inference must never live in the ephemeral MV3 Service Worker; all audio/inference lives in the Offscreen Document (with WASM/WebGPU isolated in its Module Web Worker), and progress events carry `tabId` so SW restarts never drop playback status updates.

## Build toolchain and UI stack

WebReader uses **WXT** (Vite + TypeScript) for MV3 bundling, **Solid 2.0** (`solid-js` + `@solidjs/web`) with **Tailwind CSS** for the Shadow DOM Floating Mini Player and Chrome Side Panel, and **Vitest** for unit tests (D-6). Built-in Apple Silicon `mlx-audio` Sidecar presets live in `src/shared/storage.ts`, defaulting to `Kokoro-82M-bf16` with `Qwen3-TTS-0.6B` as the secondary preset (D-6, D-7).
