export type ChunkLang = 'zh' | 'en' | 'mixed';

export type TtsProviderId = 'sidecar' | 'mili-tts' | 'kokoro' | 'web-speech';

export type TtsRoutingMode = 'auto' | TtsProviderId;

export type CodeBlockPolicy = 'skip' | 'placeholder' | 'read';

export type PlaybackStatus = 'idle' | 'extracting' | 'loading' | 'playing' | 'paused' | 'error';

export interface ReadableBlock {
  id: string;
  tag: string;
  text: string;
  isCode: boolean;
}

export interface ReadableDocument {
  title: string;
  url: string;
  byline?: string;
  blocks: ReadableBlock[];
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

export interface SidecarConfig {
  enabled: boolean;
  baseUrl: string;
  model: string;
  voice: string;
  apiKey: string;
}

export interface WebReaderSettings {
  routingMode: TtsRoutingMode;
  playbackRate: number;
  codeBlockPolicy: CodeBlockPolicy;
  autoScroll: boolean;
  sidecar: SidecarConfig;
}

export interface PlaybackSnapshot {
  tabId: number | null;
  status: PlaybackStatus;
  document: ReadableDocument | null;
  chunks: SpeechChunk[];
  currentChunkIndex: number;
  currentBlockId: string | null;
  activeEngine: TtsProviderId | null;
  skippedBlockIds: string[];
  errorMessage: string | null;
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
  | { type: 'TEST_SIDECAR'; config: SidecarConfig }
  | { type: 'STATE_UPDATED'; snapshot: PlaybackSnapshot }
  | { type: 'OFFSCREEN_PLAY'; tabId: number; chunks: SpeechChunk[]; startIndex: number; settings: WebReaderSettings; skippedBlockIds: string[] }
  | { type: 'OFFSCREEN_PAUSE' }
  | { type: 'OFFSCREEN_RESUME' }
  | { type: 'OFFSCREEN_STOP' }
  | { type: 'OFFSCREEN_SET_RATE'; rate: number }
  | { type: 'OFFSCREEN_PROGRESS'; tabId: number; chunkIndex: number; blockId: string; activeEngine: TtsProviderId; status: PlaybackStatus; noticeMessage?: string | null; errorMessage?: string | null };
