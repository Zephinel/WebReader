# Current

This card says what is active, what is next and what is not verified. The [log](docs/log.md) says what was done, and the [plan](docs/plan.md) says what is open.

## Active

WebReader MVP v0.1 (Phases 0–2: Defuddle extraction, Apple Silicon `mlx-audio` Sidecar, dedicated Web Worker on-device `mili-tts` + `Kokoro-82M-v1.1-zh` WebGPU FP32/WASM Q8, streamlined Side Panel & live state transitions) gardened and merged to `main`; Phase 3 branch ready.

## Next

Confirm Phase 3 (optional Layer 2 LLM content refinement: Chrome Built-in AI / local Ollama / remote API) UX and privacy choices with the owner, plus confirm updating D-6's default Sidecar preset (`Kokoro-82M-bf16` default, `Qwen3-TTS-0.6B` secondary), then implement Phase 3 from `docs/plan.md`.

## Not verified

- Verified: unit tests (`npm run test`), `npm run typecheck`, `npm run build`, `npm run check`, read-only `docaxioms garden` audit, and owner live Chrome tryout of Phase 1–2 (`mili-tts`, `Kokoro-82M-v1.1-zh`, `mlx-audio` Sidecar, streamlined Side Panel, and Web Worker responsiveness).
- Not run: `KokoroBrowserProvider.dispose()` explicit `model.dispose()` call under live Chrome memory profiler (verified by typecheck & build only).
- Not run: `.github/workflows/docaxioms.yml` and `origin/main` base comparisons (no remote configured yet).
