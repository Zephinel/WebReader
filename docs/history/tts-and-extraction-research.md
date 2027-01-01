# On-Device TTS and Web Content Extraction Research (2026-12)

Out of date [Current](../architecture.md)

Status: closed (accepted 2027-01-01)

Research findings collected on 2026-12-30 to inform WebReader MVP architecture decisions (D-2 through D-5).

## Reference repositories verified

- **`kevinzhow/mili-tts` (Apache-2.0):** Pure-Rust Mandarin Chinese TTS with GGUF weights. Single voice is ~5.1 MB (`Q8_0`, 4.5M params) plus optional 2.0 MB `mili-yomi-zh` (`Q4_1`, 2.69M params) polyphone/prosody Transformer. Runs in-browser via WebAssembly at ~29.6×–31.5× real-time single-threaded using ~72 MiB WASM memory, with CER ~1.49%–1.70% on Seed-TTS-eval `test-zh`. Mandarin-focused (handles tech acronyms, not full English prose).
- **`inclusionAI/LLaDA3.0-Live` (Apache-2.0):** Ant Group Inclusion AI full-duplex Chinese–English speech-to-speech model (`arXiv:2612.44721`): Audio Encoder, 7.9B MoE Thinker (1.3B active), and 24 kHz Talker. Official runtime requires Linux + Python 3.12 + BF16-capable NVIDIA GPU (~18–20 GB VRAM unquantized). Not suitable as an in-browser extension engine. Talker can only serve behind a GPU server/sidecar.

## 2026-12 open-source TTS landscape

### Browser / CPU on-device engines (no discrete GPU, Tier 2 routing)

| Model | Params / Size | Runtime | Chinese & English | License | Notes |
|---|---|---|---|---|---|
| `mili-tts` | 4.5M (~7.1 MB w/ yomi) | Browser WASM (Rust + GGUF) | Mandarin primary | Apache-2.0 | Instant cold start, ~30× RT on CPU |
| `Kokoro-82M-v1.1-zh` | 82M (~92–310 MB ONNX) | Browser WebGPU / WASM (`@uzen/kokoro-js`) | Native zh-en mixed, 100+ zh voices | Apache-2.0 | Mature JS/ONNX browser stack |
| `MOSS-TTS-Nano` | ~100M | CPU / ONNX (ORT-CPU) / Rust | Native zh-en (up to 20 langs), 48 kHz + cloning | Apache-2.0 | Strong 2026 CPU-first contender to monitor for browser ONNX |
| `Supertonic 3` | ~99M | ONNX WebGPU / WASM / CPU | 31 langs + expression tags | Open RAIL-M (code MIT) | Fast ONNX runtime (check Open RAIL-M terms) |
| `NeuTTS Mini 1` | ~47M (~80 MB) | `ggml` C++ (CPU / ANE) | 9 langs incl. zh/en + offline cloning | NeuTTS Open 1.1 | Commercial threshold license |
| `Sherpa-ONNX` (Matcha / MeloTTS) | ~80 MB | Browser WASM Web Worker | Mature zh-en code-switching | Apache-2.0 / MIT | Reliable CPU fallback without WebGPU |

### Local Sidecar / workstation open-weight models (0.5B–5B, Tier 1 routing)

- **`Qwen3-TTS` (0.6B / 1.7B, Apache-2.0):** Top all-rounder with 10 languages, 3-second zero-shot cloning, and sub-100 ms streaming. The 0.6B model runs well locally on Apple Silicon via `mlx-audio` (5/8-bit quantization).
- **`OmniVoice` (k2-fsa, Qwen3-0.6B backbone, Apache-2.0):** Non-autoregressive diffusion LM supporting 600+ languages, cross-lingual cloning, and voice design. Achieves RTF down to 0.025 on GPU.
- **`VoxCPM2` (OpenBMB, ~2B, Apache-2.0):** Tokenizer-free MiniCPM-4 continuous-space architecture outputting native 48 kHz audio across 30 languages and 9 Chinese dialects.
- **`IndexTTS-2.5` (Bilibili, ~0.8B, Bilibili Model Use License):** ~6 GB VRAM minimum, disentangled emotion control, explicit Pinyin/CMU phoneme and speed control.
- **`Fun-CosyVoice3-0.5B` (Alibaba, Apache-2.0):** ~150 ms streaming latency, dialects, and instruction control.
- **`Fish Audio S2 Pro` (~4.6B–5B, Fish Audio Research License):** Top TTS Arena quality across 80+ languages (~9.1 GB VRAM), non-commercial research license.
- **`Chatterbox Multilingual / Turbo` (MIT)** and **`VibeVoice` (Microsoft):** Warm conversational cloning (MIT) and up-to-90-minute multi-speaker podcast generation (7.5 Hz tokenizer).

## Content extraction & MV3 findings

- **`Defuddle` (`kepano/defuddle`):** Modern TypeScript extractor created for Obsidian Web Clipper. Handles SPAs, code blocks, math, footnotes, and site-specific patterns (GitHub, Reddit, chat UIs) much better than legacy `@mozilla/readability`.
- **Hybrid LLM refinement:** Running `Defuddle` first avoids sending raw HTML to LLMs. An optional second pass (Chrome Built-in AI Gemini Nano, local Ollama, or remote OpenAI-compatible API) receives only candidate blocks and returns keep/skip/rewrite instructions.
- **Chromium MV3 audio/inference:** Must run inside `chrome.offscreen` (`AUDIO_PLAYBACK` + `WORKERS`) with `'wasm-unsafe-eval'` CSP and OPFS / Cache API model storage so the 30-second Service Worker idle timer never interrupts playback.
