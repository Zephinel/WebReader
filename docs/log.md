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

## 2026-12-31 — Light/dark theme and full English localization (D-14)

Recorded owner decision D-14 and implemented system-following light/dark theming (warm-paper light palette + existing dark zinc palette) and full English localization across the Side Panel, Shadow DOM Floating Mini Player, notices, runtime/TTS/AI messages, and Chrome extension manifest (`public/_locales/{en,zh_CN}/messages.json`). Ran `npm run test` (11 test files / 48 tests passed), `npm run typecheck`, `npm run build`, and `npm run check` (all exited 0); live Chrome/Edge visual checks of both themes and English UI and `origin/main` base comparisons were not run.

1. Added `ThemeMode` (`system` / `light` / `dark`) and `UiLanguageSetting` (`auto` / `zh` / `en`) to `src/shared/types.ts` and `src/shared/storage.ts`, created `src/shared/theme.ts` and `src/shared/i18n.ts`, wired Tailwind CSS v4 `@custom-variant dark` (`src/styles/tailwind.css`) across Side Panel (`entrypoints/sidepanel/App.tsx`, `style.css`, `index.html`) and Shadow DOM Floating Mini Player (`src/ui/FloatingPlayer.tsx`, `src/ui/NoticeBanner.tsx`, `entrypoints/reader.content/index.tsx`), added bilingual catalog/state/runtime localization (`src/shared/catalog.ts`, `src/shared/state-transitions.ts`, `src/extractor/{speech-preprocessor,llm-refiner}.ts`, `src/tts/*`, `entrypoints/{background,offscreen/main}.ts`), added Chrome `_locales/{en,zh_CN}/messages.json` wired in `wxt.config.ts`, added `tests/theme-and-i18n.test.ts`, and expanded `tests/plain-wording.test.ts` to cover English terminology and `_locales`.
2. Reload `.output/chrome-mv3/` in `chrome://extensions`, test the Side Panel header quick theme button and Settings → **Appearance & Language / 外观与语言** (`System / Light / Dark` and `Browser / 中文 / English`), and verify live theme/language sync on an open web page's Floating Mini Player and notices.
3. Live Chrome/Edge visual inspection of light/dark themes and English UI, Chrome toolbar `_locales` rendering under English browser language, `.github/workflows/docaxioms.yml`, and `origin/main` base comparisons were not run.
4. Used Tailwind CSS v4 `@custom-variant dark (&:where(.dark, .dark *, [data-theme="dark"], [data-theme="dark"] *))` so light/dark styles work identically in both the Side Panel document and the webpage Shadow DOM without leaking host styles, preserved the user's `theme` and `language` when clicking "Reset to Defaults", and defaulted `resolveUiLocale('auto')` to `'zh'` only in Node/Vitest without a browser hint so existing tests remain deterministic across OS locales.
5. checks loosened or changed, for line 5 of the acceptance sheet (what waits for the owner, and what the agent records; no base profile was compared with): none
6. Confirm the warm-paper light mode, header theme toggle, and English UI look right in Chrome/Edge (default: keep as-is and commit when ready).

## 2026-12-31 — Player UI polish, rainbow loading halo, waveform, TTS info tooltips, and light-theme icons

Polished the Floating Mini Player and Side Panel with aligned buttons and SVG article icon, iridescent breathing loading halos during synthesis/extraction/AI filtering, a 5-bar rate-scaled audio waveform during reading, custom hover info popovers for every TTS engine/preset/model, and a matching porcelain-light continuous-squircle icon set synced across the Side Panel header, favicon, and Chrome toolbar (`chrome.action.setIcon`). Ran `npm run test` (11 test files / 49 tests passed), `npm run typecheck`, `npm run build`, and `npm run check` (all exited 0); live Chrome/Edge visual checks and `origin/main` base comparisons were not run.

1. Aligned the Floating Mini Player speed and Side Panel trigger buttons to `h-8` and replaced the text button with the provided article SVG icon (`src/ui/FloatingPlayer.tsx`); added GPU-friendly `@property` rotating rainbow breathing glow (`src/styles/tailwind.css`) on Floating Mini Player and Side Panel active controls during synthesis/extraction/AI filtering plus a 5-bar `<AudioWaveform />` (`src/ui/AudioWaveform.tsx`) during playback; added custom viewport-clamped `<InfoTooltip />` (`src/ui/InfoTooltip.tsx`, `src/shared/model-info.ts`) across all voice modes, local presets, Cloud TTS models, and System Voice; generated matching light-theme icon assets (`assets/icon-light-1024.png`, `public/icon/light/{16,32,48,128}.png`) and wired dynamic theme-synced Side Panel header icon, favicon, and Chrome toolbar icon (`SYNC_RESOLVED_THEME` + `chrome.action.setIcon` in `entrypoints/background.ts`, `src/shared/theme.ts`).
2. Reload `.output/chrome-mv3/` in `chrome://extensions` to verify the aligned Floating Mini Player buttons, rainbow glow during audio synthesis / AI Filter, animated waveform while reading, hover `i` popovers in Settings, and light/dark icon switching in both the Side Panel header and Chrome toolbar.
3. Live Chrome/Edge rendering of the animations, popovers, and dynamic `chrome.action.setIcon` switching, `.github/workflows/docaxioms.yml`, and `origin/main` base comparisons were not run.
4. Used CSS `@property` conic-gradient animations and rate-scaled CSS `scaleY` waveform bars instead of streaming 30 fps `AnalyserNode` frames over MV3 Service Worker IPC so the Service Worker stays idle and Web Speech API playback shows the same crisp waveform; used `position: fixed` viewport-clamped tooltips so popovers never clip inside the narrow Side Panel scroll area.
5. checks loosened or changed, for line 5 of the acceptance sheet (what waits for the owner, and what the agent records; no base profile was compared with): none
6. Confirm the Floating Mini Player buttons, glow/waveform feel, TTS info tooltips, and light/dark toolbar icon look right in Chrome/Edge (default: keep as-is and commit when ready).

## 2027-01-01 — Continuous FAB morph, close race fix, locked Ripple AgentLoader, and Play/Pause/Stop controls

Replaced the separate FAB/bar fade with a single continuous `48×48 ↔ 464×58` morphing shell, fixed the close-button re-expand race via per-tab `runGeneration`/`runId` guards and hover Defuddle preloading, replaced spinners across all 4 progress surfaces with a shared 5-state `Ripple` closed-curve canvas loader (`src/ui/AgentLoader.tsx`, `src/ui/agent-loader-engine.ts`) locked to the owner's tuned constants (`thinking.spin: 0.15`, `n: 6/9/3`), kept subtle rainbow sweep + `3.5px` ripples visible throughout playback, added `2.2s` status text shimmer with tabular step seconds, removed the temporary tuning panel, and wired the owner's Play / Pause / Stop SVG controls across the Floating Mini Player and Side Panel (removing the stuck Done tick from the Play button). Ran `npm run test` (12 test files / 53 tests passed), `npm run typecheck`, `npm run build`, `npx --no-install docaxioms impact`, `npx --no-install docaxioms onboard`, and `npm run check` (all exited 0); live Chrome/Edge final sign-off of the Play/Pause/Stop controls and English UI and `origin/main` base comparisons were not run.

1. Delivered light/dark themes (`D-14`), full English UI & `_locales`, matching light-theme continuous-squircle icons + dynamic toolbar icon switching, hover `i` TTS model info popovers, smooth `48×48 ↔ 464×58` FAB-to-player morphing, close-button race fix + first-click hover preloading, understated ambient rainbow sweep + `3.5px` ripples, 5-bar animated waveform, locked `Ripple` `<AgentLoader />` across all 4 progress surfaces (temporary tuning panel removed), and crisp Play / Pause / Stop SVG controls in both the Floating Mini Player and Side Panel.
2. Reload `.output/chrome-mv3/` in `chrome://extensions`, open any Chinese or English article, test expanding/closing the Floating Mini Player, Play → Loading (Ripple) → Pause / Stop transitions, Side Panel Play/Pause/Stop + AI Filter + Settings test buttons, light/dark toggle (including toolbar icon), English UI, and TTS `i` info popovers.
3. Live Chrome/Edge final sign-off of the Play/Pause/Stop SVG controls and English UI, `.github/workflows/docaxioms.yml`, and `origin/main` base comparisons were not run (no remote configured yet). All project Git and coding-agent hooks remain installed; user-level `dsh` plugin is not installed.
4. Scoped the Play button's `<AgentLoader />` strictly to active AI filtering (`thinking`), extracting/synthesizing (`working`), and playback `error` so it hands straight back to Play/Pause SVG controls with no stuck checkmark, added a dedicated Stop button that stops reading without collapsing the Floating Mini Player (while `×` stops and collapses), and guarded against close-then-re-expand races with per-tab `runGeneration`/`runId` checks.
5. checks loosened or changed, for line 5 of the acceptance sheet (what waits for the owner, and what the agent records; no base profile was compared with): none
6. Confirm everything looks good in Chrome/Edge and whether you want me to commit all uncommitted changes on `main` now (default: commit after your quick browser check; or tell me if you want a separate feature branch or commit split).

## 2027-01-01 — Full-extension performance overhaul & synchronized halo/ripple polish (accepted by owner)

Audited and optimized all four MV3 runtime contexts to eliminate Side Panel slide-open stutter and minimize idle browser overhead: code-split `SettingsTab` (`entrypoints/sidepanel/SettingsTab.tsx`), `llm-refiner`, and `cloud-tts-provider` out of the Side Panel entry (`151.5 kB → 75.5 kB` initial JS, lazy-loading `134.4 kB` of settings/catalog/API code); removed 400+ idle `will-change: transform` GPU layers by mounting `<AudioWaveform />` only on the active playing block and applying `will-change` only when animating; added O(1) active-block reactivity (`createKeySelector`), two-stage initial list paint (`18 → 80` blocks), deferred toolbar icon sync past slide-open, and direct shared-origin OPFS/Cache API status inspection (`inspectLocalModelStatuses`) without waking Offscreen. In `entrypoints/background.ts` and `src/shared/storage.ts`, added in-memory settings caching, per-tab `chunks`-free `chrome.storage.session` persistence (with cleanup on tab close), and lightweight `STATE_TICK` delta broadcasts (~250 B vs full document+chunks). In `entrypoints/reader.content/`, extracted `Defuddle` into standalone `entrypoints/extractor.ts` (`reader.js` `279.1 kB → 104.5 kB`), scoped Tailwind v4 `@source` (`reader.css` `65.1 kB → 38.6 kB`), lazily mounted expanded `FloatingPlayer` controls and page `wheel`/`click` listeners, and converted `@property` conic-gradient animations to GPU-composited `transform: rotate()`. Synchronized Floating Mini Player rainbow halo & pixel-offset concentric ripples (`@property --wr-shell-r`, `inset: 0 → -14px`) with the `350 ms` `48×48 ↔ 464×58` morph (eliminating expand clipping and collapse gaps), tuned ripple contrast slightly richer while softer than the core halo ring, and extended circular collapse dissolve to `850 ms` (`380 ms` hold + `850 ms` fade-out). Optimized `agent-loader-engine.ts` (lazy curve precomputation, zero-reflow/zero-allocation `draw()`, `visibilitychange` rAF pause), `dom-extractor.ts` (O(N) leaf tagging, native table APIs, pre-Defuddle junk stripping, direct element map), `speech-preprocessor.ts` (zero-allocation `detectChunkLang`), and Offscreen TTS (`WorkerLocalTtsClient` lazy worker spawn, single `router.resolve()` per chunk, prefetched `AudioBuffer` pre-decoding, zero-copy PCM transfer, and in-memory download progress updates). Accepted by the owner after live Chrome verification. Ran `npm run typecheck`, `npm run build`, `npm run test` (13 files / 56 tests passed, including `tests/performance-regressions.test.ts`), `npx --no-install docaxioms onboard`, and `npm run check` (all exited 0); live API tests for SiliconFlow/DeepInfra/Fish Audio/StepFun, live Windows Chrome/Edge + `Kokoro-FastAPI`, `.github/workflows/docaxioms.yml`, and `origin/main` base comparisons were not run.

1. Delivered and owner-accepted the full-extension performance overhaul (Side Panel code-splitting, O(1) active-block selection, zero idle waveform GPU layers, delta `STATE_TICK` IPC, per-tab session storage, lazy `extractor.js` Defuddle bundle, scoped content CSS, zero-allocation `<AgentLoader />`, O(N) DOM extraction, lazy TTS Web Worker, and pre-decoded audio queue) plus synchronized Floating Mini Player halo/ripple expand/collapse morphing and `850 ms` circular fade-out.
2. Verified live by the owner in Chrome via `.output/chrome-mv3/`.
3. Live API tests for SiliconFlow/DeepInfra/Fish Audio/StepFun, live Windows Chrome/Edge + `Kokoro-FastAPI`, `.github/workflows/docaxioms.yml`, and `origin/main` base comparisons were not run. All project Git and coding-agent hooks remain installed; user-level `dsh` plugin is not installed.
4. Extracted `Defuddle` into a standalone unlisted script (`entrypoints/extractor.ts`) loaded on hover/click, switched Floating Mini Player ripples to pixel-offset `inset` with `@property --wr-shell-r` so morph speed stays locked across `48px ↔ 464px`, and added direct same-origin OPFS/Cache API status reads in Side Panel so opening Settings never cold-boots Offscreen.
5. checks loosened or changed, for line 5 of the acceptance sheet (what waits for the owner, and what the agent records; no base profile was compared with): none
6. Confirm whether to commit all uncommitted changes on `main` now (default: commit now), and whether to also mark the older delivered MVP/Phase 4 items in `docs/plan.md` as accepted (default: keep waiting until you want to close them out).

## 2027-01-01 — Owner acceptance of Phases 0–4, Windows/Linux Sidecar, and research retirement

Owner accepted all delivered items in `docs/plan.md` (Phases 0–4 and Windows/Linux Sidecar support, D-2 to D-13) alongside the light/dark + English localization (`D-14`), UI/animation polish, and performance overhaul. Cleared accepted items from `docs/plan.md`, retired `docs/research/tts-and-extraction-research.md` and `docs/research/cloud-tts-research.md` to `docs/history/` with `Out of date` banners, and updated `CURRENT.md`. Ran `npm run check` (exited 0); live external API tests for SiliconFlow/DeepInfra/Fish Audio/StepFun, live Windows Chrome/Edge + `Kokoro-FastAPI`, `.github/workflows/docaxioms.yml`, and `origin/main` base comparisons remain unrun.

## 2027-01-01 — docaxioms 0.1.0-alpha.8

Updated docaxioms from `0.1.0-alpha.7` to `0.1.0-alpha.8` with `npx --no-install docaxioms update`: `GUIDE.md`, `GARDEN.md`, their digests and the pinned version changed; the axioms and the profile keys did not. Ran `npx --no-install docaxioms check --require-base` against `origin/main`, `npm run test` and `npm run typecheck` (all exited 0). The audit that `docaxioms garden` now reports as due was not run: earlier `Garden:` lines name no documents, so all 6 documents count as due.

## 2027-01-01 — CI checkout for the SHA-256 repository

Changed `actions/checkout` from `v4` to `v7` in `.github/workflows/docaxioms.yml`. The repository uses SHA-256 object IDs, and the first CI run failed at checkout because `v4` always initializes a SHA-1 repository. The result of the workflow with `v7` was not known when this entry was committed.

## 2027-01-01 — Docaxioms gardening audit #4

Ran a read-only gardening audit (`docaxioms/GARDEN.md` Steps 1–5) of `AGENTS.md`, `CURRENT.md` and `docs/README.md`. All 5 findings were in `CURRENT.md` and are fixed: a wrong decision range for Windows/Linux Sidecar support (it is D-11), remote and CI setup still listed as next, the workflow and `origin/main` comparisons still listed as not run, and finished work and test results that this log already owns. The workflow passed on `main` with `actions/checkout@v7`. Ran `npm run test`, `npm run typecheck` and `npx --no-install docaxioms check --require-base` (all exited 0); `npm run build` was not run. `docs/architecture.md`, `docs/governance.md` and `docs/product.md` were not audited. The owner confirmed that `AI 精筛` was never tried in Chrome with local Ollama or LM Studio, so the stage card lists it as not run again.

Garden: ["AGENTS.md","CURRENT.md","docs/README.md"]; 5 findings; by the agent, in a read-only session

## 2027-01-01 — Docaxioms gardening audit #5

Ran a read-only gardening audit (`docaxioms/GARDEN.md` Steps 1–5) of `docs/architecture.md`, `docs/governance.md` and `docs/product.md`, and fixed all 11 findings: 6 in `docs/architecture.md`, 5 in `docs/product.md`, none in `docs/governance.md`. No code changed. Reported to the owner and not settled: `WebSpeechProvider` does not check `localService`, so the on-device promise for the Web Speech API is not enforced (D-10); some runtime errors exist only in Chinese (D-14); and switching the Cloud TTS or LLM preset can keep the previous provider's API key. Ran `npm run test`, `npm run typecheck`, `npx --no-install docaxioms impact` and `npx --no-install docaxioms check --require-base` (all exited 0). `npm run build`, a live browser and live TTS or LLM APIs were not run.

Garden: ["docs/architecture.md","docs/governance.md","docs/product.md"]; 11 findings; by the agent, in a read-only session

## 2027-01-01 — Fixed the code problems from gardening audit #5

The owner asked to fix all three problems that the audit reported, as proposed (D-15). `WebSpeechProvider` speaks only with on-device voices. Switching the Cloud TTS or LLM provider preset clears the API key (`applyCloudTtsPreset` and `applyLlmPreset` in `src/shared/catalog.ts`). Model download, runtime and worker errors and the title of an untitled page follow the UI language (D-14). Added `tests/web-speech-provider.test.ts` and `tests/provider-presets.test.ts`, and a case in `tests/model-cache.test.ts`; the five Web Speech tests fail against the earlier provider. Ran `npm run test`, `npm run typecheck`, `npm run build` and `npx --no-install docaxioms check --require-base` (all exited 0). Not run: the changed extension in a live browser, including System Voice with real voices.

## 2027-01-01 — README in English and Chinese

Added `README.md` and `README.zh.md` with screenshots in `docs/screenshots/`. The screenshots show the built extension in headless Chrome on macOS with a sample article and a stand-in local server that returned silent audio, so they show the interface and not real synthesis. In a fresh clone, `npm ci` and `npm run build` exited 0. The Local Acceleration commands and `npm run dev` were not run.

## 2027-01-01 — Local-only Docker command and highlight for bare containers

The quick-start command in the Side Panel publishes the `Kokoro-FastAPI` port on `127.0.0.1` only, as `scripts/start-sidecar-windows.ps1` does. Text in a bare `div`, `section` or similar container was read but not highlighted or clickable, because only standard block tags were indexed; `src/extractor/dom-extractor.ts` now matches it back to its container. Added a case in `tests/dom-extractor.test.ts` that fails against the earlier code. Ran `npm run test`, `npm run typecheck`, `npm run build` and `npx --no-install docaxioms check --require-base` (all exited 0), and saw the highlight on a bare byline in headless Chrome. The Docker command was not run.

## 2027-01-01 — MIT licence

The owner chose the MIT licence (D-16). Added `LICENSE` and the `license` field in `package.json`, and updated both READMEs and [Governance](governance.md#licence).

## 2027-01-01 — Text that was skipped

The owner asked to read text that extraction skipped. Causes, all fixed in `src/extractor/dom-extractor.ts`:

- Text beside blocks without a tag of its own, and pages that separate paragraphs with `<br><br>`, never became a block. It is now read, but not highlighted.
- Definition lists and figure captions were not in the block selector.
- `Defuddle` deletes short lists near the start or end as byline metadata. It recognises an introduction only by an ASCII colon, so Chinese pages lost more. It deletes short definition lists in the same way; they are now kept unless a term names an author or a date. It also deletes a figure whose caption has fewer than 10 characters.
- A heading was dropped when a skipped widget held the same text.

Encyclopedia fact boxes, and lists after "Share:" or "Tags:", stay skipped. Added four cases in `tests/dom-extractor.test.ts`, three of which fail against the earlier code; the fourth guards the heading case, which definition lists would have made common. Compared the earlier and new output in headless Chrome on six live pages: no page lost text except two duplicates, Baidu Baike gained seven body paragraphs, and a Paul Graham essay went from one block to 235. Ran `npm run test`, `npm run typecheck`, `npm run build` and `npx --no-install docaxioms check --require-base` (all exited 0). Real voices were not tried.

## 2027-01-01 — Articles inside a wrapper with a sidebar class

MDN articles were not read, because the class of the page wrapper contains `sidebars` and matched the widget rule. In `src/extractor/dom-extractor.ts`, an element that holds the page's main content is now never a widget. Headings that a sidebar's contents list repeats were also dropped, because they matched the list first; the search now goes on to an element of the same kind in the article. Added a case in `tests/dom-extractor.test.ts` that fails against the earlier code. In headless Chrome, two MDN pages went from 2 blocks to 34 and 60, a WordPress post regained a heading, and five other live pages did not change. Ran `npm run test`, `npm run typecheck`, `npm run build` and `npx --no-install docaxioms check --require-base` (all exited 0).

## 2027-01-01 — Interface polish: paper and highlighter

The owner asked for an audit of the interface for generic, generated-looking design, kept the player's rainbow effect, and approved the other changes (D-17). The owner also pointed at the paragraph highlight on the page.

- Highlight: the left bar is gone. The page and the Side Panel mark the current paragraph with the same amber fill, and article paragraphs no longer have card borders. Badges and the `AI 精筛` button are neutral.
- Side Panel toolbar: fits one row at 420 px in both languages, with icon buttons for previous, next, restore and re-extract. It wraps to two rows at 360 px. Without an article it shows only the start button. A paused article shows `继续` / `Resume`.
- Settings: labels had no gap to their fields, because the spacing class did not apply to inline labels. Fields share one height, and the speed slider has its own track.
- Text: the smallest size is 12 px, light grey text is darker, and a skipped paragraph's restore button is no longer struck through. Speed is written one way (`1×`). Claims such as "zero-pause" were removed from the voice cards and some info popovers.

Ran `npm run test`, `npm run typecheck`, `npm run build` and `npm run check` (all exited 0). Looked at the built Side Panel, player and page highlight in headless Chrome, light and dark, with a sample article and stand-in extension APIs, and replaced the README screenshots from the same setup. Not run: the extension loaded in a live browser, real voices, and the error, download and Cloud TTS states.

## 2027-01-01 — One notice instead of two

The owner reported that the same notice showed above the player and in the Side Panel. While the Side Panel is open in the page's window, the background now leaves notices and errors out of what it sends to the page. Chrome reports window `-1` for a Side Panel, so the panel puts its window in its own URL. The fallback notices are shorter. The reducer recognised the download notice by a phrase from its text; it now compares with the message catalog, and a new case in `tests/state-transitions.test.ts` covers it in both languages.

Ran `npm run test`, `npm run typecheck`, `npm run build` and `npm run check` (all exited 0). Loaded the built extension in headless Chrome: the page showed the notice with the panel closed, did not show it with the panel open, and still showed it in a second window without a panel. Not run: closing the panel during playback, where the notice returns to the page with the next update. Real voices were not available there.

## 2027-01-01 — Toolbar icon follows the system theme from the start, and an illustrated empty Article tab

The owner reported that the toolbar icon stayed dark on a light system until the toolbar was clicked, and chose the recommended fix. The manifest holds one icon set (dark), a Service Worker has no `matchMedia`, and only the Side Panel or a theme change on an open page reported the theme. The background now opens the Offscreen Document once per browser session to read the system theme, then closes it unless something else needs it. The last icon theme moved from session to local storage, so it survives a restart.

The owner also asked for an illustration in the middle of the empty Article tab. It is an inline SVG with light and dark colours.

Ran `npm run test`, `npm run typecheck`, `npm run build` and `npm run check` (all exited 0). Loaded the built extension in headless Chrome, and read the theme it had stored with the icon: light on a light system and dark on a forced dark one without opening the Side Panel; corrected after a restart into the other theme; a chosen light theme kept on a dark system; and the Offscreen Document kept open when a request needed it during the check. Looked at the empty tab in light, dark and a small window. Not run: a restart with a permanently installed extension (the test loaded it again after the restart), and the icon as drawn in a visible toolbar.

## 2027-01-02 — Stop leaking article text to Cloud TTS after pausing and changing settings

Fixed a privacy bug where pausing Cloud TTS playback, switching to Smart Auto or clearing the API key (or switching provider preset), and clicking Resume still sent subsequent article text to the old Cloud TTS endpoint using the paused Offscreen queue's stale settings and cached API key.

- `entrypoints/background.ts` and `src/shared/state-transitions.ts`: added `canResumePausedPlayback` and moved `didEngineConfigChange` (also covering `sidecar.apiKey`). `UPDATE_SETTINGS` now hydrates the tab session, invalidates paused runs, clears stale `activeEngine`/`activeBackend` on paused sessions, and immediately sends `OFFSCREEN_STOP` with the latest settings (also before the 260 ms live-switch debounce so pausing mid-debounce cannot leave an old Cloud TTS run alive). `RESUME_READING` only resumes in place when `canResumePausedPlayback` holds and Offscreen confirms `{ resumed: true }` for the matching `tabId` and `runId`; otherwise it restarts cleanly from the current chunk with fresh settings. Pausing after skipping/refining blocks also invalidates the paused Offscreen queue.
- `entrypoints/offscreen/main.ts` and `src/tts/audio-queue.ts`: `OFFSCREEN_STOP` overwrites cached `currentSettings` (dropping any cleared API key immediately); `OFFSCREEN_RESUME` checks `tabId`/`runId` and returns `{ ok: true, resumed }`; `StreamingAudioQueue` halts background `pumpPrefetch` while paused, suspends `AudioContext` if paused mid-synthesis, and returns a boolean from `resume()`.
- Added `tests/paused-settings-privacy.test.ts` (4 privacy cases failed red against the unfixed code and pass green after the fix) plus unit tests in `tests/state-transitions.test.ts` and `tests/audio-queue.test.ts`. Updated `docs/architecture.md`.

Ran `npm run test` (16 files / 78 tests passed), `npm run typecheck`, `npm run build`, `npx --no-install docaxioms impact`, and `npx --no-install docaxioms check --require-base` (all exited 0). Not run: live Chrome tryout with a real Cloud TTS API key.

## 2027-01-02 — Same-origin iframe extraction and invalidated-context guards

Investigated `http://localhost:27319/document/m4SQPsCESDU9RmN8RLI3f` in ego-browser: the top-level shell held only a header bar while the full document (`<main>` / `<article>`, 124 blocks) lived inside a same-origin `<iframe>`, causing `No readable article content found on this page`. Also guarded content-script extension API calls against `Uncaught Error: Extension context invalidated.` after extension reloads.

- `src/extractor/dom-extractor.ts`: when top-level extraction returns empty or sparse text (`< 200` chars), inspects visible non-noise same-origin `<iframe>` documents (up to depth 3) and adopts the richest iframe result while preserving the top-level title and URL; strips ARIA `role="toolbar"` containers (e.g. table dimension toolbars) as UI chrome and reads viewport width from each document's own `defaultView`.
- `entrypoints/reader.content/index.tsx`, `src/shared/storage.ts`, `src/shared/theme.ts`, and `src/shared/i18n.ts`: injects highlight styles and attaches click-to-jump / wheel listeners to each extracted element's `ownerDocument` (including same-origin iframes); checks `chrome.runtime?.id` and wraps `chrome.runtime.*`, `chrome.storage.*`, and `chrome.i18n.*` calls so stale content scripts tear down cleanly after extension reloads instead of throwing uncaught errors.
- Updated `docs/architecture.md` and added regression tests in `tests/dom-extractor.test.ts` and `tests/theme-and-i18n.test.ts`.

Ran `npm run test` (16 files / 81 tests passed), `npm run typecheck`, `npm run build`, `npx --no-install docaxioms check --require-base`, and verified the built `.output/chrome-mv3/extractor.js` live on `http://localhost:27319/document/m4SQPsCESDU9RmN8RLI3f` in ego-browser (extracted 124 live-anchored blocks / 5,881 chars with title `docaxioms：现状与下一步` and zero toolbar/toast leaks). Not run: interactive audio playback and click-to-jump inside Chrome after reloading the unpacked extension.

## 2027-01-02 — Optically simplified unified small extension icons

The owner reported that downscaled 16/32 px toolbar icons lost readability (especially the light variant on a light Chrome toolbar) and that Chrome's native Side Panel title bar stayed dark because it reads static `manifest.icons`, and chose Option A (one high-contrast simplified small icon set shared across light and dark toolbars).

- Replaced `public/icon/{16,32,48}.png` with centered, optically simplified vector-rendered icons matching `public/icon/128.png`'s palette and finish (deep indigo badge with subtle light rim, centered white page with curved orange fold, simplified text lines, and 3 luminous amber waveform bars), and unified the Side Panel header logo onto `public/icon/128.png` across both themes (removing `public/icon/light/`) so the native Side Panel title bar, toolbar, and in-panel brand logo share one consistent style.
- Simplified `src/shared/theme.ts`, `src/shared/types.ts`, `entrypoints/background.ts`, `entrypoints/offscreen/main.ts`, `entrypoints/reader.content/index.tsx`, and `entrypoints/sidepanel/App.tsx`: removed runtime `chrome.action.setIcon` / `SYNC_RESOLVED_THEME` / startup `OFFSCREEN_GET_SYSTEM_THEME` (`MATCH_MEDIA`) plumbing now that small icons are unified.
- Updated `docs/product.md`, `docs/architecture.md`, `tests/theme-and-i18n.test.ts`, and `tests/paused-settings-privacy.test.ts`.

Ran `npm run test`, `npm run typecheck`, `npm run build`, and `npx --no-install docaxioms check --require-base`, and inspected the rendered 16/32/48 px icons against light and dark Chrome toolbar mockups in ego-browser. Not run: live visual check in the real Chrome toolbar after reloading `.output/chrome-mv3/`.

## 2027-01-02 — docaxioms 0.1.0-alpha.9

So that reports to the owner and this log say what work was for, and not only which files changed, updated docaxioms from `0.1.0-alpha.8` to `0.1.0-alpha.9` with `npx --no-install docaxioms update` and added to `AGENTS.md` the line on reporting by intent that `update` prints. `GUIDE.md`, `GARDEN.md`, their digests and the pinned version changed; the axioms and the profile keys did not. Ran `npx --no-install docaxioms check --require-base` against `origin/main`, `npx --no-install docaxioms onboard`, `npm run test` (16 files / 81 tests passed) and `npm run typecheck` (all exited 0). `docaxioms garden` reports 6 of 8 documents as due and names `README.md`, `README.zh.md` and `AGENTS.md` next; that audit was not run. Not run: `npm run build`, since no extension code changed.

## 2027-01-02 — Docaxioms gardening audit #6

So that both READMEs match the software again, another agent (agy) ran a read-only gardening audit (`docaxioms/GARDEN.md` Steps 1–5) of `README.md`, `README.zh.md` and `AGENTS.md`. Each of its 6 findings, 3 in each README and none in `AGENTS.md`, was checked against the code before anything was changed.

- **Installing:** both READMEs said that the repository uses SHA-256 object IDs. It uses SHA-1 now, so the warning is gone.
- **Screenshots:** the Side Panel still showed the light icon that is no longer used. Both were taken again from the existing build in headless Chrome with stand-in extension APIs, so they show the interface and not a live local server.
- **Privacy:** AI Filter also sends the page title and URL, which both READMEs and `docs/product.md` now say.

Reported to the owner and not settled: the Local Acceleration endpoint accepts an address that is not on this computer, and Smart Auto then sends page text there, although both READMEs and `docs/product.md` say that text leaves the computer only for a cloud choice (D-10). No code changed. Ran `npm run test` (16 files / 81 tests passed), `npm run typecheck`, `npx --no-install docaxioms impact` and `npx --no-install docaxioms check --require-base` (all exited 0). Not run: `npm run build` and a live browser with the loaded extension.

Garden: ["README.md","README.zh.md","AGENTS.md"]; 6 findings; by agy, in a read-only session

## 2027-01-02 — Local Acceleration only on this computer

Settles what gardening audit #6 left open, as the owner decided (D-18). Smart Auto uses the Local Acceleration server without asking, and its address could be any server, so page text could leave the device without a cloud choice.

- The check is in `src/tts/openai-sidecar-provider.ts`, which sends every request to that server, so the connection test, Smart Auto and the fixed mode all follow it. It reads the address with `new URL`, as `fetch` does, so an address that only looks local is refused too. With another address, the connection test says what is accepted, and reading goes on with the next local voice.
- Added three tests in `tests/platform-sidecar.test.ts`: nothing is sent to seven addresses that are not accepted, a change of address takes effect at once, and four spellings of this computer still work. The first two failed against the earlier code.

Ran `npm run test` (16 files / 84 tests passed), `npm run typecheck`, `npm run build`, `npx --no-install docaxioms impact` and `npx --no-install docaxioms check --require-base` (all exited 0). Not run: a live browser with the loaded extension.

## 2027-01-02 — Chrome Web Store material, and Offline Bilingual works again

So that the owner can submit version 0.1.0, prepared everything that the dashboard asks for. To take the screenshots, the packaged ZIP ran for the first time in real Chrome (headless, macOS, muted), and that showed two problems in the package.

- **Material:** `store/` holds the listing in English and Chinese, the answers for the privacy tab, the test instructions, ten screenshots, two promo tiles and the store icon. `PRIVACY.md` is the privacy policy that the store requires. The screenshots show the real interface on a made-up site. A stand-in for a local Ollama server gave the AI Filter answers.
- **Offline Bilingual never loaded in the extension:** Transformers.js loads ONNX Runtime from a `blob:` URL, which the extension's script policy blocks. The model showed as ready, and reading fell back to System Voice. `src/tts/kokoro-browser-provider.ts` turns that cache off. With WebGPU, it now reads aloud.
- **Remote code:** Transformers.js named a CDN address for ONNX Runtime. It was never used, but the store rejects packages for it. `wxt.config.ts` points it at the bundled files and fails the build if the CDN is named.

The owner then settled five things that this work had found (D-19 to D-23):

- **Offline Bilingual without WebGPU (D-19):** the `q8` model returned a corrupted waveform (`fp16` too), so both backends now use the one `fp32` file. Without WebGPU it now reads aloud.
- **Agreement before sending (D-20):** nothing in Settings said that page text goes to the cloud service. It now names what is sent and to which host, and `src/shared/endpoint.ts` stops every request with page text until the user agreed to that host.
- **Unencrypted addresses (D-21):** a custom address could be an `http://` address of another computer. The same module now refuses it for Cloud TTS and AI Filter, and Settings explains it with an illustration. DashScope's `http://` audio links are fetched over HTTPS.
- **Name (D-22):** the store name says what the extension does, because another extension there is called WebReader.
- **Licences (D-23):** the build collects the licence of every bundled part, including eSpeak NG under the GPL, and fails when one is missing.

Ran the package in headless Chrome: offline Chinese, Offline Bilingual with and without WebGPU, the Side Panel, AI Filter, both themes, the agreement and the refused address. Ran `npm run test` (17 files / 95 tests passed), `npm run typecheck`, `npm run zip` and `npx --no-install docaxioms check --require-base` (all exited 0). Not run: System Voice, real cloud services, other browsers, Windows and Linux.
