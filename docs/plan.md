# Plan

What is to be done. Each item links to its research.

## WebReader MVP

Research: [On-Device TTS and Web Content Extraction Research (2026-12)](research/tts-and-extraction-research.md)

Build the first usable Chromium MV3 WebReader extension following D-2 through D-5:

- **Phase 0 & Phase 1 — Scaffold and Core Reading Slice (D-2 to D-6):** Built WXT + Solid 2.0 + Tailwind CSS v4 + Vitest scaffold, `Defuddle` extraction with `blockId` anchoring, and bilingual speech chunking. Added Shadow DOM Floating Mini Player, Chrome Side Panel, Offscreen serial-prefetch queue, Web Speech fallback, and OpenAI Sidecar `/v1/audio/speech` with Apple Silicon `mlx-audio` presets. (delivered 2026-12-30)
- **Phase 2 — Built-in Browser On-Device TTS (D-4):** Integrated `mili-tts` (~7 MB WASM + GGUF) and `Kokoro-82M-v1.1-zh` (`@uzen/kokoro-js` WebGPU/WASM) with direct Float32 PCM playback. Added language-based auto-routing and OPFS / Cache API model download and cache management in the Side Panel. (delivered 2026-12-30)
- **Phase 3 — Optional LLM Content Refinement (D-3, D-8):** Added pluggable Layer 2 refinement across Chrome Built-in AI (Gemini Nano), local Ollama/LM Studio, and remote OpenAI-compatible APIs. Supports block-preserving noise filtering and optional spoken code/table summaries. (delivered 2026-12-30)

## Cloud TTS Integration & Windows Support (D-10, D-11)

Research: [Cloud TTS API Research (2026-12)](research/cloud-tts-research.md)

- **Phase 4 — Opt-in Cloud TTS Presets and Adapter (`feat/cloud-tts`, D-10):** Implemented `CloudTtsProvider` across OpenAI `/v1/audio/speech`, Alibaba DashScope (`multimodal-generation/generation` and `audio/tts/SpeechSynthesizer`), and Fish Audio `/v1/tts`. Verified all 5 providers against live official API docs, added the opt-in **云端 TTS** card (excluded from `auto`), per-origin optional HTTPS permissions, preview test, and unit tests. (delivered 2026-12-30)
- **Windows / Linux Sidecar Support (`feat/cloud-tts`, D-11):** Generalized **本机加速** across macOS (`mlx-audio`) and Windows/Linux (`Kokoro-FastAPI` on `:8880` and CUDA `Qwen3-TTS` on `:8000`). Added `detectHostPlatform`, platform-switchable Side Panel presets, quick-start tips, clean OpenAI payloads for `Kokoro-FastAPI`, and `scripts/start-sidecar-windows.ps1`. (delivered 2026-12-30)
