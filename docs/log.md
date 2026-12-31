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


## 2026-12-30 — Phase 2 built-in browser on-device TTS & Sidecar M1 optimizations

Delivered Phase 2 built-in browser on-device TTS engines (`mili-tts` WASM + `Kokoro-82M-v1.1-zh` WebGPU/WASM, decision D-4), direct Float32 PCM playback in `StreamingAudioQueue`, OPFS/Cache API model cache & download manager (`src/tts/model-cache.ts`), and Side Panel model management UI on `feat/mvp-design`. Ran `npm run test` (5 test files / 14 tests passed), `npm run typecheck`, `npm run build` (MV3 bundle with local `mili` and `ort` WASM assets), `npx --no-install docaxioms onboard`, and `npm run check` (all exited 0).

1. Implemented `MiliTtsProvider` (`src/tts/mili-tts-provider.ts`, Apache-2.0 `mili_web` WASM runtime bundled under `public/mili/`, ~7 MB GGUF weights cached in OPFS/Cache API), `KokoroBrowserProvider` (`src/tts/kokoro-browser-provider.ts`, `@uzen/kokoro-js` with local `onnxruntime-web` `.asyncify` WASM copied to `ort/` during WXT build, WebGPU FP16 with WASM Q8 fallback), `model-cache.ts` (OPFS + Cache API streaming download and cleanup), direct Float32 PCM playback in `StreamingAudioQueue`, language-aware auto-routing in `TtsRouter`, and Side Panel model download/voice/cache controls (`entrypoints/sidepanel/App.tsx`).
2. Reload the unpacked extension from `.output/chrome-mv3/` in `chrome://extensions`, open the Side Panel ->「引擎与设置」: (a) test the fast M1 Sidecar preset (`Kokoro-82M-bf16` on `127.0.0.1:8000`) to verify smooth serial-prefetched playback and play-button status transitions; (b) disable Sidecar (or switch routing to `mili-tts` / `kokoro`), click「下载 (~7 MB)」on `mili-tts` and/or「下载 (~165 MB)」on `Kokoro-82M-v1.1-zh`, and play a Chinese + English mixed article offline inside Chrome.
3. Live Chrome extension execution of Phase 2 (`mili-tts` WASM + `Kokoro-82M-v1.1-zh` Hugging Face weight download and WebGPU/WASM synthesis) was not run (requires interactive Chrome browser); `origin/main` base comparisons and `.github/workflows/docaxioms.yml` were not run (no remote yet).
4. Bundled the Apache-2.0 `mili_web` WASM runtime (~3.5 MB) in `public/mili/` and copied `onnxruntime-web`'s `ort-wasm-simd-threaded.asyncify.{mjs,wasm}` at WXT `build:done` into `.output/chrome-mv3/ort/` (rather than committing 28 MB ORT binaries to Git) so both engines comply with MV3 CSP without CDN script loads; added Hugging Face weight domains (`huggingface.co`, `*.huggingface.co`, `*.hf.co`) to `host_permissions`.
5. checks loosened or changed, for line 5 of the acceptance sheet (what waits for the owner, and what the agent records; no base profile was compared with): none
6. Confirm Phase 2 on-device engines and Sidecar Kokoro-82M playback work as expected after reloading in Chrome, and confirm whether to proceed to Phase 3 (optional LLM content refinement) or merge `feat/mvp-design` into `main` (default: verify in Chrome first, then decide Phase 3 vs merge).


## 2026-12-30 — Docaxioms gardening audit & v0.1 baseline merge to `main`

Ran a read-only gardening audit (`docaxioms/GARDEN.md` Steps 1–5) across all 5 K3 descriptions and `CURRENT.md`, fixed all 8 doc findings plus the underlying `KokoroBrowserProvider.dispose()` GPU session release bug (`model.dispose()`), verified `npm run test` (6 test files / 18 tests passed), `npm run typecheck`, `npm run build`, `npx --no-install docaxioms onboard`, and `npm run check` (all exited 0), and merged `feat/mvp-design` into `main` before branching `feat/phase3-llm-refinement`.

Garden: 5 K3 descriptions and the stage card; 8 findings (plus 1 D-6 default-preset discrepancy reported to owner); by the agent, in a read-only session

1. Audited `AGENTS.md`, `docs/README.md`, `docs/governance.md`, `docs/architecture.md`, `docs/product.md`, and `CURRENT.md` in a separate read-only session (`research` subagent), fixed all 8 drift findings across `CURRENT.md`, `docs/architecture.md`, and `docs/product.md`, wired `model.dispose()` in `src/tts/kokoro-browser-provider.ts` so GPU memory is actually freed on engine switch, and merged `feat/mvp-design` into `main` as the v0.1 baseline.
2. Spot-check `docs/architecture.md`, `docs/product.md`, `CURRENT.md`, and `docs/log.md`, and confirm the D-6 default Sidecar preset record below.
3. `KokoroBrowserProvider.dispose()` calling `model.dispose()` was verified by typecheck/build only (not profiled in Chrome DevTools); `.github/workflows/docaxioms.yml` and `origin/main` base comparisons were not run (no remote configured yet).
4. Kept `D-6` untouched per `docaxioms/GARDEN.md` rather than silently rewriting an active owner decision to match the `Kokoro-82M-bf16` default preset chosen during live M1 benchmarking.
5. checks loosened or changed, for line 5 of the acceptance sheet (what waits for the owner, and what the agent records; no base profile was compared with): none
6. Confirm recording a new owner decision adopting `mlx-community/Kokoro-82M-bf16` as the default Sidecar preset (with `Qwen3-TTS-0.6B` kept as the secondary preset, partly superseding D-6) and adopting the streamlined Side Panel settings layout (default: record the new decision alongside Phase 3 design decisions); confirm Phase 3 LLM refinement design choices before coding.


## 2026-12-30 — Phase 3 optional LLM content refinement & decisions D-7, D-8

Recorded owner decisions D-7 (default `Kokoro-82M-bf16` Sidecar preset + streamlined Side Panel settings, partly superseding D-6) and D-8 (Phase 3 opt-in LLM refinement across Chrome Built-in AI, local Ollama/LM Studio, and remote OpenAI-compatible APIs with ad/noise filtering and spoken code/table summaries) in `docs/decisions.md`, and implemented Phase 3 on `feat/phase3-llm-refinement`. Ran `npm run test` (7 test files / 21 tests passed), `npm run typecheck`, `npm run build`, `npx --no-install docaxioms onboard`, and `npm run check` (all exited 0).

1. Implemented `src/extractor/llm-refiner.ts` (context-bounded batching for Gemini Nano, Chrome Built-in AI + local Ollama/LM Studio + remote OpenAI-compatible `/chat/completions` backends, strict JSON validation with over-skip guardrails, and connectivity probe), table block extraction in `src/extractor/dom-extractor.ts`, `spokenText` rewrite chunking in `src/extractor/speech-preprocessor.ts`, background/Offscreen orchestration (`REFINE_CONTENT`, `CLEAR_REFINEMENT`, `TEST_LLM`), and Side Panel `AI 精筛` / `还原` toolbar buttons, per-block AI badges, and collapsible `AI 正文精筛（可选）` settings drawer with per-origin optional HTTPS permission request.
2. Reload `.output/chrome-mv3/` in `chrome://extensions`, open a noisy article with inline promos or code/tables, expand Side Panel -> 「设置」-> 「AI 正文精筛（可选）」 to pick Chrome Built-in AI, Ollama/LM Studio, or a remote OpenAI-compatible API, click「测试可用性」, then click「AI 精筛」in「正文」to verify skipped noise blocks, spoken summaries, and「还原」.
3. Live Chrome execution of `AI 精筛` against real Chrome Built-in AI (Gemini Nano), Ollama/LM Studio, or a remote HTTPS endpoint was not run (requires interactive browser/model test by owner); `.github/workflows/docaxioms.yml` and `origin/main` base comparisons were not run (no remote configured yet).
4. Delegated `chrome-ai` calls to the Offscreen `Window` context so Chrome's `LanguageModel` / `ai.languageModel` API works reliably across Chrome versions, restricted `rewrite` actions to `isCode`/`isTable` blocks so prose stays verbatim, and added an 85% prose over-skip guardrail.
5. checks loosened or changed, for line 5 of the acceptance sheet (what waits for the owner, and what the agent records; no base profile was compared with): none
6. Confirm Phase 3 `AI 精筛` works cleanly in Chrome and whether to merge `feat/phase3-llm-refinement` into `main` or add post-MVP polish such as extension icons, keyboard shortcuts, or selection reading (default: verify in Chrome, then merge into `main`).

## 2026-12-30 — Phase 3 polish, D-9 interaction redesign, long-page perf & gardening audit

Recorded owner decision D-9 (in-page floating entry button morphing into Floating Mini Player + toolbar icon directly opening Side Panel, partly superseding D-5), added verified LLM provider presets (`OpenCode Go`, `OpenCode Console/Zen`, DeepSeek, OpenAI, Gemini, Qwen, Zhipu, Kimi, OpenRouter, SiliconFlow) and one-click model deletion, overhauled Layer 2 LLM refinement (`verdicts` + `rewrites` schema, 16K/100-block holistic batching with 3-way concurrency, document-level 100%-skip guard), fixed multi-section encyclopedia truncation & `div[data-tag="paragraph"]` live DOM anchoring for auto-scroll, and eliminated long-page UI/IPC bottlenecks. Ran a read-only gardening audit (`docaxioms/GARDEN.md` Steps 1–5) across all 5 K3 descriptions and `CURRENT.md`, fixed all 8 findings, and verified `npm run test` (7 test files / 25 tests passed), `npm run typecheck`, `npm run build`, `npx --no-install docaxioms impact`, and `npm run check` (all exited 0).

Garden: 5 K3 descriptions and the stage card; 8 findings; by the agent, in a read-only session

1. Audited `AGENTS.md`, `docs/README.md`, `docs/governance.md`, `docs/architecture.md`, `docs/product.md`, and `CURRENT.md` in a separate read-only `research` subagent session (0 Decision-vs-Code contradictions, 8 findings: 3 False, 3 Stale, 1 Unmarked history, 1 Duplicated), and applied all fixes across `CURRENT.md`, `docs/architecture.md`, and `docs/product.md`.
2. Spot-check `CURRENT.md`, `docs/architecture.md`, `docs/product.md`, and `docs/log.md`.
3. Live Chrome tryout against local Ollama/LM Studio, `.github/workflows/docaxioms.yml`, and `origin/main` base comparisons were not run (no remote configured yet); remote HTTPS TTS endpoints do not yet call `ensureRemoteOriginPermission()` (remote LLM endpoints do).
4. Kept `docs/decisions.md` untouched during gardening per `docaxioms/GARDEN.md` (zero contradictions found between D-1..D-9 and current code).
5. checks loosened or changed, for line 5 of the acceptance sheet (what waits for the owner, and what the agent records; no base profile was compared with): none
6. Confirm merging `feat/phase3-llm-refinement` into `main` (default: merge into `main` now) and whether to proceed to post-MVP polish next.

## 2026-12-30 — Phase 4 opt-in Cloud TTS integration (D-10)

Merged `feat/phase3-llm-refinement` into `main`, branched `feat/cloud-tts`, recorded owner decision D-10 and `docs/research/cloud-tts-research.md`, and implemented multi-protocol opt-in Cloud TTS (`src/tts/cloud-tts-provider.ts`) plus Side Panel zero-URL provider presets and live audio sample test. Ran `npm run test` (8 test files / 30 tests passed), `npm run typecheck`, `npm run build`, and `npm run check` (all exited 0).

1. Implemented `CloudTtsProvider` (`src/tts/cloud-tts-provider.ts`) supporting three HTTPS REST wire protocols (`dashscope-multimodal` for Alibaba DashScope `qwen-audio-4-tts` / `qwen3-tts-flash` with inline base64 + `output.audio.url` download, `openai-speech` for SiliconFlow with `${model}:${voice}` auto-prefixing / DeepInfra / StepFun / Custom, and `fish-tts` for Fish Audio `s3-pro` / `s2-pro`), added built-in presets in `src/shared/catalog.ts`, kept `cloud-tts` strictly excluded from `auto` routing in `src/tts/provider.ts`, wired Offscreen/Background/Side Panel with per-origin optional HTTPS permissions (`https://*.aliyuncs.com/*` for DashScope OSS audio URLs), and added live sample synthesis preview (`测试并试听`) in `entrypoints/sidepanel/App.tsx`.
2. Reload `.output/chrome-mv3/` in `chrome://extensions`, open Side Panel -> 「设置」-> select 「云端 TTS」, pick a provider (e.g. 阿里云百炼 / SiliconFlow / DeepInfra / Fish Audio / StepFun), enter an API key, click「测试并试听」to hear the sample audio, then read a web page to confirm streaming playback and zero cloud calls when switched back to「智能自动」.
3. Live Chrome playback against real Cloud TTS API keys was not run (requires interactive user credentials); `.github/workflows/docaxioms.yml` and `origin/main` base comparisons were not run (no remote configured yet).
4. Requested wildcard `https://*.aliyuncs.com/*` in `ensureRemoteOriginPermission` for DashScope presets so Offscreen can fetch temporary `dashscope-result-*.oss-*.aliyuncs.com` audio URLs without CORS failures; kept `cloud-tts` strictly opt-in (excluded from `auto` routing) per D-10.
5. checks loosened or changed, for line 5 of the acceptance sheet (what waits for the owner, and what the agent records; no base profile was compared with): none
6. Confirm live Cloud TTS playback works cleanly in Chrome and approve merging `feat/cloud-tts` into `main` (default: verify in Chrome, then merge into `main`).

## 2026-12-30 — Cloud TTS official-doc verification & Windows Sidecar support (D-11)

Verified all 5 built-in Cloud TTS providers against their live official API docs, fixed protocol/schema/voice mismatches across Alibaba DashScope, SiliconFlow, DeepInfra, Fish Audio, and StepFun, and recorded owner decision D-11 adding cross-platform Windows and Linux local Sidecar support (`Kokoro-FastAPI` + CUDA `Qwen3-TTS`, OS-aware presets, and `scripts/start-sidecar-windows.ps1`). Ran `npm run test` (9 test files / 36 tests passed), `npm run typecheck`, `npm run build`, and `npm run check` (all exited 0).

1. Aligned all 5 Cloud TTS providers with live official docs: DashScope (`qwen-audio-*` via `/api/v1/services/audio/tts/SpeechSynthesizer` + `_v4`/`_v3.1` voices; `qwen3-tts-flash` via `multimodal-generation/generation`), StepFun (removed invalid `language` param, added `text_normalization: 'enhanced'`, replaced English placeholder voices with verified official Chinese voice IDs like `nuanxinlizi`/`cixingnansheng`), Fish Audio (added `normalize: true`, `latency: 'balanced'`, and `prosody.speed` on paid tiers only so `-free` tiers never hit HTTP 400), DeepInfra (added `XiaomiMiMo/MiMo-V2.5-tts`, omitted `speed` on non-Kokoro models), and SiliconFlow (aligned models to `FunAudioLLM/CosyVoice2-0.5B`, `fishaudio/fish-speech-1.5`, `fnlp/MOSS-TTSD-v0.5`). Added Windows/Linux support (`detectHostPlatform`, `WINDOWS_KOKORO_SIDECAR_PRESET`, `WINDOWS_QWEN3_SIDECAR_PRESET`, OS-aware **本机加速** Side Panel UI + quick-start tips, clean OpenAI payload for `Kokoro-FastAPI`, and `scripts/start-sidecar-windows.ps1`).
2. Reload `.output/chrome-mv3/` in Chrome/Edge (macOS or Windows), test Cloud TTS providers and switch between `macOS (MLX)` / `Windows / Linux` presets under **本机加速**; on Windows, optionally run `scripts/start-sidecar-windows.ps1` to launch local `Kokoro-FastAPI` on `127.0.0.1:8880`.
3. Live API tests for SiliconFlow, DeepInfra, Fish Audio, and StepFun (require user API keys), live Windows Chrome/Edge + `Kokoro-FastAPI` execution, `.github/workflows/docaxioms.yml`, and `origin/main` base comparisons were not run.
4. Restricted `lang_code` injection in `OpenAiSidecarProvider` to `mlx` Kokoro models while keeping automatic `zf_*` → `af_heart` pure-English voice switching for both `mlx-audio` and `Kokoro-FastAPI` so Windows/Linux servers receive pure OpenAI `/v1/audio/speech` payloads.
5. checks loosened or changed, for line 5 of the acceptance sheet (what waits for the owner, and what the agent records; no base profile was compared with): none
6. Confirm testing on macOS/Windows and approve merging `feat/cloud-tts` into `main` (default: verify in browser, then merge into `main`).

## 2026-12-30 — Plain-wording audit, UI/doc unification, and wording guardrails

Audited UI copy, developer docs, and public doc comments via `/plain-wording`, unified user-facing Chinese terminology with owner approval, fixed doc/comment truth gaps and error-punctuation edge cases, and added automated wording guardrails (`plain-wording.json`, `tests/plain-wording.test.ts`). Ran `scan_wording.py` (0 findings on `docs` and `doc-comments`), `npm run test` (10 test files / 41 tests passed), `npm run typecheck`, `npm run build`, and `npm run check` (all exited 0).

1. Unified UI vocabulary across Side Panel, Floating Mini Player, status bar, and runtime notices (`离线中文` / `离线双语`, `本机加速`, `系统语音`, `接口地址`, `删除`), localized raw English runtime errors, added `trimTrailingPunctuation` and `formatSynthesisFallbackNotice` in `src/shared/state-transitions.ts`, hid `0 / 0` during extraction, fixed Chrome AI download guidance and per-provider custom voice placeholders, tightened long/semicolon-chained sentences across `docs/*.md` and `CURRENT.md`, fixed `docs/product.md` / `docs/architecture.md` Cloud TTS omissions, updated public JSDoc comments, and added `plain-wording.json` + `tests/plain-wording.test.ts`.
2. Reload `.output/chrome-mv3/` in Chrome/Edge and spot-check the Side Panel settings cards, Floating Mini Player badge, and fallback error notices.
3. Live Chrome/Edge visual check of the updated Chinese labels, `.github/workflows/docaxioms.yml`, and `origin/main` base comparisons were not run.
4. Kept `Sidecar` as an optional parenthetical only in the Advanced settings drawer (`本机加速服务参数（Sidecar）`) and preserved technical terms (`Sidecar`, `Web Speech API`, `on-device`) in developer docs per `plain-wording` surface boundaries.
5. checks loosened or changed, for line 5 of the acceptance sheet (what waits for the owner, and what the agent records; no base profile was compared with): none
6. Confirm the unified UI labels in Chrome/Edge and approve merging `feat/cloud-tts` into `main` (default: verify in browser, then merge into `main`).

## 2026-12-31 — Plain-wording two-pass subagent review & final hardening

Ran two independent read-only `/plain-wording` subagent reviews on `feat/cloud-tts`, resolved all 14 findings from pass 1 plus the remaining 1 Medium and 3 Low items from pass 2 (0 High / 0 Medium / 0 Low remaining), and strengthened the wording test fence across all 22 UI files. Ran `scan_wording.py` (0 findings on `docs` and `doc-comments`), `npm run test` (10 test files / 43 tests passed), `npm run typecheck`, `npm run build`, and `npm run check` (all exited 0).

1. Aligned Cloud TTS card badge truth (`getCloudTtsStatusBadge` now strictly matches `CloudTtsProvider.isReady()`), localized `WebSpeechProvider` labels/errors (including `SpeechSynthesisErrorCode` mapping and preventing self-fallback loops), unified `wxt.config.ts` manifest metadata and Side Panel copy (zero `Sidecar`/`Web Speech`/`LLM`/`JSON`/backtick leaks), added `formatErrorReason` for clean `AbortError` and punctuation normalization, aligned `Tier 1`/`Tier 2` research headings and public JSDoc contracts, and upgraded `tests/plain-wording.test.ts` + `plain-wording.json` to scan all 22 UI files (including nested template expressions and `caseSensitive` parity).
2. Reload `.output/chrome-mv3/` in Chrome/Edge to verify the updated labels, badges, and error messages.
3. Live Chrome/Edge interactive visual verification, `.github/workflows/docaxioms.yml`, and `origin/main` base comparisons were not run.
4. Set `"caseSensitive": true` on `"Sidecar"` in `plain-wording.json` so internal `'sidecar'` routing enum literals do not trigger false positives when running `scan_wording.py` directly on TypeScript sources.
5. checks loosened or changed, for line 5 of the acceptance sheet (what waits for the owner, and what the agent records; no base profile was compared with): none
6. Confirm the final extension build in Chrome/Edge and approve merging `feat/cloud-tts` into `main` (default: verify in browser, then merge into `main`).

## 2026-12-31 — Recorded development compatibility policy (D-12)

Recorded owner decision D-12 (no backward-compatibility shims or automatic migrations for old settings/model IDs during active development) in `docs/governance.md#compatibility-policy` and `docs/decisions.md`. Ran `scan_wording.py` (0 findings on `docs`) and `npm run check` (exited 0); no code tests needed re-running because only documentation changed, and `origin/main` base comparisons were not run (no remote yet).

## 2026-12-31 — Docaxioms gardening audit #3 & merge of `feat/cloud-tts` into `main`

Ran a read-only gardening audit (`docaxioms/GARDEN.md` Steps 1–5) across all 5 K3 descriptions and `CURRENT.md`, fixed all 5 findings, verified `scan_wording.py`, `npm run test` (10 test files / 43 tests passed), `npm run typecheck`, `npm run build`, `npx --no-install docaxioms impact`, and `npm run check` (all exited 0), and merged `feat/cloud-tts` into `main` with owner approval.

Garden: 5 K3 descriptions and the stage card; 5 findings (plus 1 D-10 SiliconFlow preset discrepancy reported to owner); by the agent, in a read-only session

1. Audited `AGENTS.md`, `docs/README.md`, `docs/governance.md`, `docs/architecture.md`, `docs/product.md`, and `CURRENT.md` in a separate read-only `research` subagent session (5 findings: 1 False, 3 Stale, 1 Duplicated; plus 1 `D-10` SiliconFlow preset discrepancy), fixed all 4 findings in `docs/architecture.md` and 1 in `CURRENT.md`, and merged `feat/cloud-tts` (Cloud TTS `D-10`, Windows Sidecar `D-11`, `/plain-wording` unification, `D-12`, and Side Panel select styling) into `main`.
2. Spot-check `docs/architecture.md`, `CURRENT.md`, and `docs/log.md`, and confirm the `D-10` SiliconFlow preset record on line 6.
3. Live Chrome tests for SiliconFlow, DeepInfra, Fish Audio, and StepFun API keys, live Windows Chrome/Edge + `Kokoro-FastAPI` execution, `.github/workflows/docaxioms.yml`, and `origin/main` base comparisons were not run (no remote configured yet).
4. Kept `D-10` untouched during gardening per `docaxioms/GARDEN.md` rather than silently rewriting an active owner decision to match `fnlp/MOSS-TTSD-v0.5`.
5. checks loosened or changed, for line 5 of the acceptance sheet (what waits for the owner, and what the agent records; no base profile was compared with): none
6. Confirm whether to record an owner decision updating `D-10`'s SiliconFlow preset list from `IndexTTS-2` to `fnlp/MOSS-TTSD-v0.5` (default: record the update in `docs/decisions.md` since `docs.siliconflow.com` officially documents `fnlp/MOSS-TTSD-v0.5`, or restore `IndexTTS-2` if preferred).

## 2026-12-31 — Recorded D-13 aligning SiliconFlow presets with official docs

Owner confirmed following SiliconFlow's official TTS documentation (`FunAudioLLM/CosyVoice2-0.5B`, `fishaudio/fish-speech-1.5`, `fnlp/MOSS-TTSD-v0.5`). Recorded decision D-13 in `docs/decisions.md` (partly superseding D-10), updated `docs/architecture.md#tts-provider-architecture` and `CURRENT.md`. Ran `scan_wording.py` (0 findings on `docs`) and `npm run check` (exited 0); no code changed and `origin/main` comparisons were not run.

## 2026-12-31 — Extension icons (`C2-R3-B1` continuous squircle)

Designed and exported WebReader's Chromium MV3 extension icons from owner-selected `C2-R3-B1` (deep twilight indigo folded page with floating distilled text/illustration card, muted flanking filtered-out cards, and frosted-amber 3-bar soundwave) using Apple G2 continuous-corner squircles, measured optical visual centering (`+13..16px` horizontal, `-4px` vertical in 1024px space), size-calibrated optical zoom, directional parallax surface lighting with specular top rim and grounded shadow (for `48`/`128`/`1024`), and Lanczos-3 downscaling. Added `public/icon/{16,32,48,128}.png`, high-res masters `assets/icon-1024.png` and `assets/icon-source-1024.jpg`, explicit `icons` + `action.default_icon` entries in `wxt.config.ts`, and rendered `/icon/128.png` in the Side Panel header (`entrypoints/sidepanel/App.tsx`, plus `/icon/32.png` favicon in `entrypoints/sidepanel/index.html`). Ran `npm run test` (10 test files / 43 tests passed), `npm run typecheck`, `npm run build` (verified `.output/chrome-mv3/manifest.json` and bundled `icon/*.png`), and `npm run check` (all exited 0); live Chrome/Edge visual inspection and `origin/main` base comparisons were not run.

1. Exported `public/icon/{16,32,48,128}.png` plus `assets/icon-1024.png` and `assets/icon-source-1024.jpg` from `C2-R3-B1` with Apple continuous corners, subtle parallax rim/lighting depth, and per-size optical alignment; wired `icons` and `action.default_icon` in `wxt.config.ts` and added the brand icon to the Side Panel header (`entrypoints/sidepanel/App.tsx`) and `entrypoints/sidepanel/index.html`.
2. Reload `.output/chrome-mv3/` in `chrome://extensions` and check the icon in the Chrome/Edge toolbar (both light and dark themes), extension management card, and Side Panel header.
3. Live Chrome/Edge toolbar rendering, `.github/workflows/docaxioms.yml`, and `origin/main` base comparisons were not run.
4. Placed the `1024×1024` masters under `assets/` (outside `public/`) so the production MV3 bundle only ships the lightweight `16/32/48/128` PNGs (~34 kB total), and omitted outer drop shadow at `16px`/`32px` so small toolbar pixels stay crisp.
5. checks loosened or changed, for line 5 of the acceptance sheet (what waits for the owner, and what the agent records; no base profile was compared with): none
6. Confirm the icon looks right after reloading in Chrome/Edge (default: keep as-is and commit when ready; let me know if you want the icon also shown in the Side Panel header or tweaked at any size).
