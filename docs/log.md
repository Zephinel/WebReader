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
