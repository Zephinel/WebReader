# Current

This card says what is active, what is next and what is not verified. The [log](docs/log.md) says what was done, and the [plan](docs/plan.md) says what is open.

## Active

Phase 4 opt-in Cloud TTS integration (`D-10`) is implemented and built on branch `feat/cloud-tts`: multi-protocol `CloudTtsProvider` (Alibaba DashScope `qwen-audio-4-tts` / `qwen3-tts-flash` Beijing & Singapore, SiliconFlow, DeepInfra, Fish Audio, StepFun, and Custom OpenAI-compatible) plus dedicated **云端 TTS** voice-mode card in Side Panel (excluded from default `auto` routing).

## Next

Owner reloads `.output/chrome-mv3/` in Chrome, selects **云端 TTS** in Side Panel Settings, enters an API key (e.g. DashScope / SiliconFlow / DeepInfra / Fish Audio / StepFun), clicks **测试并试听** and reads a page live; then confirm merging `feat/cloud-tts` into `main`.

## Not verified

- Verified: `npm run test` (8 files / 30 tests), `npm run typecheck`, `npm run build`, and `npm run check`.
- Not run: live Chrome playback against real Cloud TTS API keys (requires interactive credentials test by owner), `.github/workflows/docaxioms.yml`, and `origin/main` base comparisons (no remote configured yet).
