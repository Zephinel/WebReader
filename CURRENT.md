# Current

This card says what is active, what is next and what is not verified. The [log](docs/log.md) says what was done, and the [plan](docs/plan.md) says what is open.

## Active

WebReader Phase 2 (built-in browser on-device TTS: `mili-tts` WASM + `Kokoro-82M-v1.1-zh` WebGPU/WASM + OPFS/Cache API manager) and Sidecar M1 `Kokoro-82M-bf16` / serial-prefetch upgrades delivered on `feat/mvp-design`.

## Next

Owner reloads the unpacked build from `.output/chrome-mv3/` in Chrome to test both Sidecar (`mlx-audio` + `Kokoro-82M-bf16`) and built-in on-device models (`mili-tts` and `Kokoro-82M-v1.1-zh`), then decide whether to start Phase 3 (optional LLM content refinement) in `docs/plan.md`.

## Not verified

- Verified: `npm run test` (5 files / 14 tests), `npm run typecheck`, `npm run build` (MV3 bundle with local `mili` and `ort` WASM assets), `npm run check`, and live local `mlx-audio` `Kokoro-82M-bf16` M1 benchmark (~4–5× real-time).
- Not run: live Chrome extension tryout of Phase 2 on-device `mili-tts` / `Kokoro-82M-v1.1-zh` download, WebGPU/WASM inference, and reloaded Sidecar playback — requires interactive Chrome load by owner.
- Not run: `.github/workflows/docaxioms.yml` and `origin/main` base comparisons (no remote configured yet).
