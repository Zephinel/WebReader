# Decisions

What was decided, in the order in which it was decided. First change the passage that the decision changes, then add the row.

By says who decided. An empty cell or `owner`, in any letter case, is the owner. `agent (<id>)` is the agent under the owner's delegation `<id>`. While the mode is balanced or delegated, and in the change that leaves such a mode, a new or changed row must say `owner` or `agent (<id>)`. A row whose status or landing alone changes keeps its By.

| Id | What was asked | What was decided | Status | Landing | By |
|---|---|---|---|---|---|
| D-1 | Which docaxioms autonomy mode should this project use? | Use `balanced` mode: the owner decides architecture; the agent decides conventions and asks before major choices. | active | [Working mode](governance.md#working-mode) | owner |
| D-2 | Which browser platform and languages should WebReader target first? | Target Chromium MV3 (Chrome, Edge, Arc) first with native support for Chinese, English, and mixed Chinese–English web pages (`zh-en-mixed`). | active | [Scope and platform](product.md#scope-and-platform) | owner |
| D-3 | How should WebReader filter ads and extract readable page content? | Use `Defuddle` local heuristic extraction by default, with optional local or remote LLM refinement and speech-friendly rewriting. | active | [Content extraction pipeline](architecture.md#content-extraction-pipeline) | owner |
| D-4 | What TTS engine architecture should WebReader use? | Use a pluggable TTS provider stack: OpenAI-compatible local Sidecar (`/v1/audio/speech`, e.g., `Qwen3-TTS-0.6B` MLX / `OmniVoice` / `VoxCPM2`), plus built-in browser `mili-tts` (Mandarin WASM) and `Kokoro-82M-v1.1-zh` (WebGPU/WASM), with Web Speech API fallback. | active | [TTS provider architecture](architecture.md#tts-provider-architecture) | owner |
| D-5 | What extension UI interaction model should WebReader use? | Combine a default in-page Floating Mini Player (with paragraph highlight and click-to-jump) and an expandable Chrome Side Panel (cleaned text view, active sync, AI filter, and voice/engine controls). | active | [User interface and reading flow](product.md#user-interface-and-reading-flow) | owner |
| D-6 | What build toolchain, UI framework, and default Sidecar preset should WebReader use? | Use WXT + Solid 2.0 + Tailwind CSS (with Vitest for tests), and include an Apple Silicon `mlx-audio` + `Qwen3-TTS-0.6B` Sidecar preset template. | active | [Build toolchain and UI stack](architecture.md#build-toolchain-and-ui-stack) | owner |
