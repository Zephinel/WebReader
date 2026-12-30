# Current

This card says what is active, what is next and what is not verified. The [log](docs/log.md) says what was done, and the [plan](docs/plan.md) says what is open.

## Active

Phase 4 opt-in Cloud TTS integration (`D-10`, all 5 cloud providers verified against live official docs) and cross-platform Windows / Linux local Sidecar support (`D-11`) are implemented and built on branch `feat/cloud-tts`.

## Next

Owner reloads `.output/chrome-mv3/` in Chrome (on macOS or Windows/Edge), tests the updated Cloud TTS providers and cross-platform **本机加速** Sidecar presets, and confirms merging `feat/cloud-tts` into `main`.

## Not verified

- Verified: `npm run test` (9 files / 36 tests), `npm run typecheck`, `npm run build`, and `npm run check`; plus owner live test of DashScope `qwen3-tts-flash` in Chrome.
- Not run: live Chrome playback against SiliconFlow, DeepInfra, Fish Audio, and StepFun API keys (requires interactive credentials), live Windows Chrome/Edge + `Kokoro-FastAPI` execution, `.github/workflows/docaxioms.yml`, and `origin/main` base comparisons (no remote configured yet).
