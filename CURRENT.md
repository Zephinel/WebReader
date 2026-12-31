# Current

This card says what is active, what is next and what is not verified. The [log](docs/log.md) says what was done, and the [plan](docs/plan.md) says what is open.

## Active

Phase 4 opt-in Cloud TTS (`D-10`), cross-platform Windows/Linux Sidecar support (`D-11`), and `/plain-wording` copy/doc unification with automated wording guardrails are built on `feat/cloud-tts`.

## Next

Owner reloads `.output/chrome-mv3/` in Chrome or Edge, spot-checks the unified UI labels, Cloud TTS providers, and **本机加速** presets, then confirms merging `feat/cloud-tts` into `main`.

## Not verified

- Verified: `npm run test`, `npm run typecheck`, `npm run build`, `npm run check`, `plain-wording` scanner, and owner live test of DashScope `qwen3-tts-flash`.
- Not run: live Chrome tests for SiliconFlow, DeepInfra, Fish Audio, and StepFun API keys (require credentials). Live Windows Chrome/Edge + `Kokoro-FastAPI`, `.github/workflows/docaxioms.yml`, and `origin/main` comparisons were not run.
