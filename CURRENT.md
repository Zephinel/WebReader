# Current

This card says what is active, what is next and what is not verified. The [log](docs/log.md) says what was done, and the [plan](docs/plan.md) says what is open.

## Active

WebReader Phase 3 (optional Layer 2 LLM ad/noise refinement and spoken code/table summaries, D-8), streamlined settings & default Kokoro Sidecar preset (D-7), in-page floating entry button + toolbar-to-Side-Panel interaction (D-9), and long-page extraction/IPC/Side-Panel performance hardening are delivered and verified on branch `feat/phase3-llm-refinement`.

## Next

Merge `feat/phase3-llm-refinement` into `main` once approved by the owner, then decide post-MVP polish (extension icons, keyboard shortcuts, selection reading, or infinite-scroll incremental extraction).

## Not verified

- Verified: `npm run test` (7 files / 25 tests), `npm run typecheck`, `npm run build`, `npm run check`, read-only `docaxioms garden` audit, and owner's live Chrome tryout (floating entry button, Side Panel, local `mlx-audio` Sidecar, and cloud LLM `AI 精筛` on multi-section pages).
- Not run: live Chrome tryout against local Ollama/LM Studio, `.github/workflows/docaxioms.yml`, and `origin/main` base comparisons (no remote configured yet).
