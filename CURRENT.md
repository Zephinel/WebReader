# Current

This card says what is active, what is next and what is not verified. The [log](docs/log.md) says what was done, and the [plan](docs/plan.md) says what is open.

## Active

Phase 4 opt-in Cloud TTS (`D-10`), cross-platform Windows/Linux Sidecar support (`D-11`), `/plain-wording` unification with guardrails, `D-12` development compatibility policy, and the third docaxioms gardening audit are merged into `main`.

## Next

Choose the next post-MVP feature or release milestone (e.g., extension icons, keyboard shortcuts, selection reading, or remote repository/CI setup).

## Not verified

- Verified: `npm run test`, `npm run typecheck`, `npm run build`, `npm run check`, `plain-wording` scanner, and owner live Chrome checks of DashScope (`qwen3-tts-flash`, `qwen-audio-4-tts`) and Side Panel UI.
- Not run: live Chrome tests for SiliconFlow, DeepInfra, Fish Audio, and StepFun API keys (require credentials). Live Windows Chrome/Edge + `Kokoro-FastAPI`, `.github/workflows/docaxioms.yml`, and `origin/main` comparisons were not run.
