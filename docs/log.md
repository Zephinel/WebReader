# Log

One short entry for each finished step, under a heading of its own with its date, `## YYYY-MM-DD`. The newest is last. An entry says what was done, what was run and what was not.

## 2026-12-30

Initialized and onboarded docaxioms (`0.1.0-alpha.7`) in `balanced` mode on `docaxioms-onboarding` (decision D-1). Ran `npx --no-install docaxioms onboard`, `npx --no-install docaxioms check`, and `npm run check` (all exited 0); project tests, CI workflow, and `origin/main` base comparisons were not run (no tests or remote yet).

1. Set up docaxioms (`0.1.0-alpha.7`) in balanced mode on branch `docaxioms-onboarding` (replaced at init: nothing), recorded D-1 in `docs/decisions.md` and `docs/governance.md`, wired `npm run check` and `.github/workflows/docaxioms.yml`, and installed Git plus all five project-level coding-agent hooks (`agy`, `claude-code`, `codex`, `pi`, `opencode`).
2. Spot-check `AGENTS.md`, `docs/governance.md`, `docs/decisions.md`, and the installed hook files, and run `npm run check` (or open a new agent session to verify the startup report).
3. Nothing was left unmoved or deleted; CI workflow `.github/workflows/docaxioms.yml`, project tests (none exist yet), and `origin/main` base comparisons were not run (no remote or code yet); the user-level `dsh` plugin was not installed.
4. Placed the D-1 mode passage and axiom-protection notes in a new `docs/governance.md`, and enabled `npm run` command checking in `docaxioms.json`.
5. checks loosened or changed, for line 5 of the acceptance sheet (what waits for the owner, and what the agent records; no base profile was compared with): none
6. Confirm whether to keep all five coding-agent hook files (default: keep all five, or delete unused ones), and approve merging `docaxioms-onboarding` into `main` after spot-checking (default: merge after spot-check).

## 2026-12-30 — WebReader MVP design and decisions (D-2 to D-5)

Owner accepted onboarding and merged `docaxioms-onboarding` into `main`, then branched `feat/mvp-design`. Recorded owner decisions D-2, D-3, D-4, and D-5 in `docs/decisions.md` with landings in `docs/product.md` and `docs/architecture.md`, added open research `docs/research/tts-and-extraction-research.md`, and created the phased MVP plan in `docs/plan.md`. Ran `npm run check` (`npx --no-install docaxioms check`); no application tests exist yet and `origin/main` base comparisons did not run (no remote yet).

## 2026-12-30 — Phase 0 scaffold & Phase 1 MVP vertical slice

Delivered Phase 0 (WXT + Solid 2.0 + Tailwind CSS v4 + Vitest scaffold, decision D-6) and Phase 1 vertical slice on `feat/mvp-design`. Ran `npm run test` (3 test files / 8 tests passed), `npm run typecheck`, `npm run build` (produced loadable MV3 bundle), `npx --no-install docaxioms onboard`, and `npm run check` (all exited 0).

1. Built the Chrome MV3 extension vertical slice on `feat/mvp-design` (WXT + Solid 2.0 + Tailwind CSS v4): `Defuddle` content extraction with live DOM paragraph anchoring, bilingual speech preprocessing/chunking, Shadow DOM Floating Mini Player + click-to-jump paragraph highlighting, Chrome Side Panel (cleaned article view, skip toggles, engine & Apple Silicon `mlx-audio` / `Qwen3-TTS-0.6B` Sidecar settings), and Offscreen double-buffered playback queue with Sidecar `/v1/audio/speech` + Web Speech fallback.
2. Load the unpacked extension from `.output/chrome-mv3/` in `chrome://extensions` (Developer Mode), open any Chinese or English article, click the WebReader toolbar icon, test play/pause, clicking paragraphs to jump, expanding the Side Panel, and optionally running `mlx-audio` on `http://127.0.0.1:8000/v1` to verify Sidecar speech.
3. Live Chrome browser tryout and real Sidecar audio synthesis were not run (require interactive Chrome & local model server); `origin/main` base comparisons did not run (no remote yet). All local Git and coding-agent hooks remain installed; user-level `dsh` plugin is not installed.
4. Used runtime content-script injection (`activeTab` + `scripting`) instead of broad `<all_urls>` host permissions, defaulted code-block speech handling to a short placeholder, and used `@solidjs/vite-plugin` directly with Vite 8 for Solid 2.0 compatibility.
5. checks loosened or changed, for line 5 of the acceptance sheet (what waits for the owner, and what the agent records; no base profile was compared with): none
6. Confirm Phase 1 works as expected in Chrome and whether to proceed directly into Phase 2 (`mili-tts` WASM + `Kokoro-82M-v1.1-zh` WebGPU/WASM built-in on-device engines; default: proceed to Phase 2 after your browser smoke test).
