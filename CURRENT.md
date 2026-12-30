# Current

This card says what is active, what is next and what is not verified. The [log](docs/log.md) says what was done, and the [plan](docs/plan.md) says what is open.

## Active

WebReader Phase 3 (optional Layer 2 LLM ad/noise refinement and spoken code/table summaries across Chrome Built-in AI, local Ollama/LM Studio, and remote OpenAI-compatible APIs, D-8) delivered on branch `feat/phase3-llm-refinement` along with D-7.

## Next

Owner reloads `.output/chrome-mv3/` in Chrome to try `AI 精筛` with Chrome Built-in AI, Ollama/LM Studio, or a remote OpenAI-compatible API; then merge `feat/phase3-llm-refinement` into `main` or decide post-MVP polish (extension icons, keyboard shortcuts, selection reading).

## Not verified

- Verified: `npm run test`, `npm run typecheck`, `npm run build`, and `npm run check`.
- Not run: live Chrome tryout of Phase 3 `AI 精筛` against real Chrome Built-in AI (Gemini Nano), local Ollama/LM Studio, or a remote HTTPS OpenAI-compatible API (requires interactive browser/endpoint test by owner).
- Not run: `.github/workflows/docaxioms.yml` and `origin/main` base comparisons (no remote configured yet).
