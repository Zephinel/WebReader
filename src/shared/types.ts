export type ChunkLang = 'zh' | 'en' | 'mixed';

export type ThemeMode = 'system' | 'light' | 'dark';

export type ResolvedTheme = 'light' | 'dark';

export type UiLanguageSetting = 'auto' | 'zh' | 'en';

export type UiLocale = 'zh' | 'en';

export type TtsProviderId = 'sidecar' | 'cloud-tts' | 'mili-tts' | 'kokoro' | 'web-speech';

export type LocalModelId = 'mili-tts' | 'kokoro';

export type TtsRoutingMode = 'auto' | TtsProviderId;

export type CodeBlockPolicy = 'skip' | 'placeholder' | 'read';

export type PlaybackStatus = 'idle' | 'extracting' | 'loading' | 'playing' | 'paused' | 'error';

export type ModelCacheStatus = 'not-downloaded' | 'downloading' | 'ready' | 'error';

export type MiliVoiceId = 'suqing' | 'luchuan' | 'linxi';

export type KokoroDevicePreference = 'auto' | 'webgpu' | 'wasm';

export type NoticeKind = 'info' | 'progress' | 'success' | 'warning';

export type LlmProviderId = 'chrome-ai' | 'ollama' | 'openai-compatible';

export type LlmPresetId =
  | 'chrome-ai'
  | 'ollama'
  | 'lm-studio'
  | 'opencode-go'
  | 'opencode-zen'
  | 'deepseek'
  | 'openai'
  | 'gemini'
  | 'qwen'
  | 'zhipu'
  | 'kimi'
  | 'openrouter'
  | 'siliconflow'
  | 'custom';

export type RefinementStatus = 'idle' | 'refining' | 'done' | 'error';

export interface ActiveNotice {
  kind: NoticeKind;
  text: string;
  /** Optional `[0, 1]` progress bar for background downloads or AI refinement. */
  progress?: number;
  /** Epoch ms when transient notice should auto-dismiss in UI */
  expiresAt?: number;
}

export interface ReadableBlock {
  id: string;
  tag: string;
  text: string;
  isCode: boolean;
  isTable?: boolean;
}

export interface ReadableDocument {
  title: string;
  url: string;
  byline?: string;
  blocks: ReadableBlock[];
}

export interface BlockRefinement {
  blockId: string;
  action: 'keep' | 'skip' | 'rewrite';
  /** Short human-readable tag, e.g. '推广导流' / '导航噪音' / '代码摘要' */
  reason?: string;
  /** Spoken-friendly text when action === 'rewrite' */
  spokenText?: string;
}

export interface SpeechChunk {
  index: number;
  blockId: string;
  sentenceIndex: number;
  text: string;
  lang: ChunkLang;
}

export interface VoiceOption {
  id: string;
  name: string;
  lang: ChunkLang;
  provider: TtsProviderId;
}

export type CloudTtsPresetId =
  | 'dashscope-cn'
  | 'dashscope-intl'
  | 'siliconflow'
  | 'deepinfra'
  | 'fish-audio'
  | 'stepfun'
  | 'custom';

export type CloudTtsProtocol = 'openai-speech' | 'dashscope-multimodal' | 'fish-tts';

export interface CloudTtsConfig {
  presetId: CloudTtsPresetId;
  protocol: CloudTtsProtocol;
  baseUrl: string;
  /** See `TextDestination` in `endpoint.ts` */
  agreedHost: string;
  model: string;
  voice: string;
  apiKey: string;
}

export interface SidecarConfig {
  enabled: boolean;
  baseUrl: string;
  model: string;
  voice: string;
  apiKey: string;
}

export interface LocalModelsConfig {
  miliVoice: MiliVoiceId;
  kokoroVoice: string;
  kokoroDevice: KokoroDevicePreference;
}

export interface LlmConfig {
  autoRefine: boolean;
  rewriteComplexBlocks: boolean;
  provider: LlmProviderId;
  presetId?: LlmPresetId;
  baseUrl: string;
  /** See `TextDestination` in `endpoint.ts` */
  agreedHost: string;
  model: string;
  apiKey: string;
}

export interface LocalModelStatus {
  id: LocalModelId;
  label: string;
  status: ModelCacheStatus;
  /** Download or load progress in `[0, 1]`. */
  progress: number;
  /** Bytes currently cached in OPFS / Cache API */
  cachedBytes: number;
  /** Estimated total bytes to download */
  estimatedBytes: number;
  /** Active runtime backend once initialized (e.g. 'wasm-simd', 'webgpu-fp32', 'wasm-fp32') */
  backend?: string;
  errorMessage?: string | null;
}

export type LocalModelStatusMap = Record<LocalModelId, LocalModelStatus>;

export interface WebReaderSettings {
  theme: ThemeMode;
  language: UiLanguageSetting;
  routingMode: TtsRoutingMode;
  playbackRate: number;
  codeBlockPolicy: CodeBlockPolicy;
  autoScroll: boolean;
  sidecar: SidecarConfig;
  cloudTts: CloudTtsConfig;
  localModels: LocalModelsConfig;
  llm: LlmConfig;
}

export interface PlaybackSnapshot {
  tabId: number | null;
  /** Monotonic version incremented whenever `document`, `skippedBlockIds`, or `refinements` change. */
  docVersion?: number;
  status: PlaybackStatus;
  routingMode: TtsRoutingMode;
  document: ReadableDocument | null;
  chunks: SpeechChunk[];
  /** Lightweight chunk count used in snapshots where `chunks` array is omitted */
  totalChunks?: number;
  currentChunkIndex: number;
  currentBlockId: string | null;
  activeEngine: TtsProviderId | null;
  activeBackend: string | null;
  skippedBlockIds: string[];
  refinementStatus: RefinementStatus;
  refinements: Record<string, BlockRefinement>;
  errorMessage: string | null;
  notice: ActiveNotice | null;
  noticeMessage: string | null;
}

/**
 * Lightweight playback progress delta broadcast on every sentence/status tick
 * (~250 bytes instead of re-cloning full `document.blocks` and `chunks`).
 */
export interface PlaybackTick {
  tabId: number | null;
  docVersion: number;
  status: PlaybackStatus;
  routingMode: TtsRoutingMode;
  totalChunks: number;
  currentChunkIndex: number;
  currentBlockId: string | null;
  activeEngine: TtsProviderId | null;
  activeBackend: string | null;
  refinementStatus: RefinementStatus;
  errorMessage: string | null;
  notice: ActiveNotice | null;
  noticeMessage: string | null;
}

export type RuntimeMessage =
  | { type: 'EXTRACT_PAGE' }
  | { type: 'START_READING'; startBlockId?: string }
  | { type: 'PAUSE_READING' }
  | { type: 'RESUME_READING' }
  | { type: 'STOP_READING' }
  | { type: 'JUMP_TO_BLOCK'; blockId: string }
  | { type: 'JUMP_TO_CHUNK'; chunkIndex: number }
  | { type: 'STEP_PARAGRAPH'; delta: -1 | 1 }
  | { type: 'TOGGLE_SKIP_BLOCK'; blockId: string }
  | { type: 'SET_PLAYBACK_RATE'; rate: number }
  | { type: 'UPDATE_SETTINGS'; patch: Partial<WebReaderSettings> }
  | { type: 'GET_STATE'; tabId?: number }
  | { type: 'OPEN_SIDEPANEL' }
  | { type: 'SIDE_PANEL_OPENED' }
  | { type: 'TEST_SIDECAR'; config: SidecarConfig }
  | { type: 'TEST_CLOUD_TTS'; config: CloudTtsConfig }
  | { type: 'REFINE_CONTENT' }
  | { type: 'APPLY_REFINEMENT'; refinements: Record<string, BlockRefinement>; skippedCount: number; rewrittenCount: number }
  | { type: 'CLEAR_REFINEMENT' }
  | { type: 'TEST_LLM'; config: LlmConfig }
  | { type: 'GET_MODEL_STATUSES' }
  | { type: 'DOWNLOAD_MODEL'; modelId: LocalModelId }
  | { type: 'CLEAR_MODEL_CACHE'; modelId: LocalModelId | 'all' }
  | { type: 'MODEL_STATUS_UPDATED'; statuses: LocalModelStatusMap }
  | { type: 'STATE_UPDATED'; snapshot: PlaybackSnapshot }
  | { type: 'STATE_TICK'; tick: PlaybackTick }
  | { type: 'OFFSCREEN_PLAY'; tabId: number; runId?: number; chunks: SpeechChunk[]; startIndex: number; settings: WebReaderSettings; skippedBlockIds: string[] }
  | { type: 'OFFSCREEN_PAUSE' }
  | { type: 'OFFSCREEN_RESUME'; tabId?: number; runId?: number }
  | { type: 'OFFSCREEN_STOP'; settings?: WebReaderSettings }
  | { type: 'OFFSCREEN_SET_RATE'; rate: number }
  | { type: 'OFFSCREEN_GET_MODEL_STATUSES'; settings: WebReaderSettings }
  | { type: 'OFFSCREEN_DOWNLOAD_MODEL'; modelId: LocalModelId; settings: WebReaderSettings }
  | { type: 'OFFSCREEN_CLEAR_MODEL_CACHE'; modelId: LocalModelId | 'all'; settings: WebReaderSettings }
  | { type: 'OFFSCREEN_REFINE_CONTENT'; document: ReadableDocument; config: LlmConfig; locale?: UiLocale }
  | { type: 'OFFSCREEN_TEST_LLM'; config: LlmConfig; locale?: UiLocale }
  | {
      type: 'OFFSCREEN_PROGRESS';
      tabId: number;
      runId?: number;
      chunkIndex: number;
      blockId: string;
      activeEngine: TtsProviderId;
      activeBackend?: string | null;
      status: PlaybackStatus;
      noticeMessage?: string | null;
      errorMessage?: string | null;
    };
