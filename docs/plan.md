# Plan

What is to be done. Each item links to its research.

## WebReader MVP

Research: [On-Device TTS and Web Content Extraction Research (2026-12)](research/tts-and-extraction-research.md)

Build the first usable Chromium MV3 WebReader extension following D-2 through D-5:

- **Phase 0 & Phase 1 — Scaffold and Extraction / Sidecar / Web Speech / Combined UI vertical slice (D-2 to D-6):** WXT + Solid 2.0 + Tailwind CSS v4 + Vitest scaffold, `Defuddle` DOM extraction with `blockId` anchoring, speech preprocessing/chunking, Shadow DOM Floating Mini Player + paragraph highlight/jump, Chrome Side Panel, Offscreen double-buffered playback queue, Web Speech fallback, and OpenAI-compatible Sidecar `/v1/audio/speech` provider with Apple Silicon `mlx-audio` + `Qwen3-TTS-0.6B` preset. (delivered 2026-12-30)
- **Phase 2 — Built-in browser on-device TTS engines:** Integrate `mili-tts` (WASM + GGUF, ~7 MB Mandarin fast start) and `Kokoro-82M-v1.1-zh` (ONNX WebGPU/WASM for mixed zh-en), automatic language-based chunk routing, and OPFS / Cache API model download & cache management UI.
- **Phase 3 — Optional LLM content refinement:** Add pluggable Layer 2 refinement across Chrome Built-in AI (Gemini Nano), local Ollama/LM Studio, and remote OpenAI-compatible APIs with block-preserving filtering and speech-friendly code/table handling.
