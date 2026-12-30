# Current

This card says what is active, what is next and what is not verified. The [log](docs/log.md) says what was done, and the [plan](docs/plan.md) says what is open.

## Active

WebReader MVP Phase 0 & Phase 1 delivered on branch `feat/mvp-design` (awaiting owner browser tryout before Phase 2 on-device WASM/WebGPU TTS integration).

## Next

Owner loads the unpacked MV3 build in Chrome to verify extraction, Floating Mini Player, Side Panel, and Sidecar/Web Speech playback; then start Phase 2 (`mili-tts` + `Kokoro-82M-v1.1-zh`) in `docs/plan.md`.

## Not verified

- Verified: `npm run test`, `npm run typecheck`, `npm run build`, and `npm run check`.
- Not run: live Chrome extension tryout (toolbar click, Shadow DOM floating bar, Side Panel sync, real Web Speech & `mlx-audio` Sidecar audio output) — requires interactive browser load by owner.
- Not run: `.github/workflows/docaxioms.yml` and `origin/main` base comparisons (no remote configured yet).
