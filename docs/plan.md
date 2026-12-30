# Plan

What is to be done. Each item links to its research.

## WebReader MVP

Research: [On-Device TTS and Web Content Extraction Research (2026-12)](research/tts-and-extraction-research.md)

Build the first usable Chromium MV3 WebReader extension following D-2 through D-5:

- **Phase 0 — Build toolchain & scaffold (D-6):** Scaffold WXT + Solid 2.0 + Tailwind CSS + Vitest and update `codeExtensions` / `pathPrefixes` / `codeToDocs` in `docaxioms.json`.
- **Phase 1 — Extraction, Sidecar/Web Speech, and Combined UI vertical slice:** Wire `Defuddle` DOM extraction with `blockId` paragraph mapping, speech preprocessing + sentence chunking, Shadow DOM Floating Mini Player + paragraph highlight/jump, expandable Chrome Side Panel, Offscreen Document audio queue, Web Speech API fallback, and OpenAI-compatible Sidecar `/v1/audio/speech` provider.
- **Phase 2 — Built-in browser on-device TTS engines:** Integrate `mili-tts` (WASM + GGUF, ~7 MB Mandarin fast start) and `Kokoro-82M-v1.1-zh` (ONNX WebGPU/WASM for mixed zh-en), automatic language-based chunk routing, and OPFS / Cache API model download & cache management UI.
- **Phase 3 — Optional LLM content refinement:** Add pluggable Layer 2 refinement across Chrome Built-in AI (Gemini Nano), local Ollama/LM Studio, and remote OpenAI-compatible APIs with block-preserving filtering and speech-friendly code/table handling.
