import type {
  ActiveNotice,
  CloudTtsConfig,
  LocalModelStatusMap,
  PlaybackSnapshot,
  PlaybackStatus,
  TtsProviderId,
  TtsRoutingMode,
  WebReaderSettings,
} from './types';

export const ROUTING_MODE_LABELS: Record<TtsRoutingMode, string> = {
  auto: '智能自动',
  'mili-tts': '离线中文',
  kokoro: '离线双语',
  sidecar: '本机加速',
  'cloud-tts': '云端 TTS',
  'web-speech': '系统语音',
};

export const ENGINE_SHORT_LABELS: Record<TtsProviderId, string> = {
  sidecar: '本机加速',
  'cloud-tts': '云端 TTS',
  'mili-tts': 'mili-tts',
  kokoro: 'Kokoro',
  'web-speech': '系统语音',
};

export const ENGINE_FRIENDLY_LABELS: Record<TtsProviderId, string> = {
  sidecar: '本机加速',
  'cloud-tts': '云端 TTS',
  'mili-tts': '离线中文 (mili-tts)',
  kokoro: '离线双语 (Kokoro)',
  'web-speech': '系统语音',
};

/**
 * Removes trailing sentence punctuation and whitespace from a reason fragment
 * so embedding it in another notice never creates doubled punctuation.
 */
export function trimTrailingPunctuation(raw: string): string {
  return raw.trim().replace(/[。.!！?？;；]+$/, '');
}

/**
 * Formats an unknown error into a concise Chinese reason fragment suitable for inline notices.
 * Maps `AbortError` to `timeoutLabel` and strips trailing punctuation.
 */
export function formatErrorReason(err: unknown, timeoutLabel = '连接超时'): string {
  if (err instanceof Error && err.name === 'AbortError') {
    return timeoutLabel;
  }
  const raw = err instanceof Error ? err.message : String(err ?? '');
  return trimTrailingPunctuation(raw) || '网络异常';
}

/**
 * Computes the Side Panel status badge for the Cloud TTS mode card from current config.
 * Matches `CloudTtsProvider.isReady()` so `ready` is true only when URL, model, and required credentials exist.
 */
export function getCloudTtsStatusBadge(config: CloudTtsConfig): {
  ready: boolean;
  label: string;
} {
  if (!config.baseUrl.trim() || !config.model.trim()) {
    return { ready: false, label: '待配置' };
  }
  if (config.apiKey.trim().length > 0) {
    return { ready: true, label: '已填 Key' };
  }
  if (config.presetId === 'custom') {
    return { ready: true, label: '已配置' };
  }
  return { ready: false, label: '待配置' };
}

/**
 * Formats a fallback notice when an audio provider fails during synthesis,
 * keeping the reason separate from the recovery sentence without nested brackets.
 */
export function formatSynthesisFallbackNotice(reason: string): string {
  const cleaned = trimTrailingPunctuation(reason) || '网络异常';
  return `音频合成失败：${cleaned}。已改用系统语音继续朗读`;
}

export const STATUS_PHASE_LABELS: Record<PlaybackStatus, string> = {
  idle: '待机',
  extracting: '提取正文…',
  loading: '合成中…',
  playing: '朗读中',
  paused: '已暂停',
  error: '出错',
};

export function createEmptySnapshot(
  tabId: number | null,
  routingMode: TtsRoutingMode = 'auto',
): PlaybackSnapshot {
  return {
    tabId,
    status: 'idle',
    routingMode,
    document: null,
    chunks: [],
    currentChunkIndex: 0,
    currentBlockId: null,
    activeEngine: null,
    activeBackend: null,
    skippedBlockIds: [],
    refinementStatus: 'idle',
    refinements: {},
    errorMessage: null,
    notice: null,
    noticeMessage: null,
  };
}

export function withNotice(
  snapshot: PlaybackSnapshot,
  notice: ActiveNotice | null,
): PlaybackSnapshot {
  return {
    ...snapshot,
    notice,
    noticeMessage: notice?.text ?? null,
  };
}

export function createSwitchingNotice(
  routingMode: TtsRoutingMode,
  settings: WebReaderSettings,
): ActiveNotice {
  if (routingMode === 'auto') {
    return { kind: 'info', text: '已切回智能自动模式，正在分配最佳语音引擎…' };
  }
  if (routingMode === 'sidecar') {
    const modelTag = settings.sidecar.model.toLowerCase().includes('kokoro')
      ? 'Kokoro-82M'
      : settings.sidecar.model.toLowerCase().includes('qwen3')
        ? 'Qwen3-TTS'
        : null;
    return {
      kind: 'info',
      text: modelTag ? `正在切换至本机加速 (${modelTag})…` : '正在切换至本机加速…',
    };
  }
  if (routingMode === 'cloud-tts') {
    const model = settings.cloudTts.model.trim();
    return {
      kind: 'info',
      text: model ? `正在切换至云端 TTS (${model})…` : '正在切换至云端 TTS…',
    };
  }
  return {
    kind: 'info',
    text: `正在切换至 ${ENGINE_FRIENDLY_LABELS[routingMode]}…`,
  };
}

export interface ProgressTransitionInput {
  chunkIndex: number;
  blockId: string;
  activeEngine: TtsProviderId;
  activeBackend?: string | null;
  status: PlaybackStatus;
  noticeMessage?: string | null;
  errorMessage?: string | null;
}

/**
 * Pure state reducer for Offscreen playback progress updates.
 * Guarantees stale fallback/download notices are cleared as soon as the target engine plays,
 * and emits brief auto-expiring handoff confirmations on engine switches.
 */
export function applyProgressTransition(
  prev: PlaybackSnapshot,
  event: ProgressTransitionInput,
  now = Date.now(),
): PlaybackSnapshot {
  const prevEngine = prev.activeEngine;
  const engineChanged =
    prevEngine !== null &&
    prevEngine !== event.activeEngine &&
    event.status === 'playing';

  let nextNotice: ActiveNotice | null = prev.notice;

  // Drop expired transient notices.
  if (nextNotice?.expiresAt && nextNotice.expiresAt <= now) {
    nextNotice = null;
  }

  if (event.status === 'idle') {
    nextNotice = null;
  } else if (typeof event.noticeMessage === 'string' && event.noticeMessage.length > 0) {
    const isPreparing = event.noticeMessage.includes('正在后台准备');
    if (isPreparing && prev.notice?.kind === 'progress') {
      // Keep live progress percentage if MODEL_STATUS_UPDATED already populated it.
      nextNotice = prev.notice;
    } else {
      nextNotice = {
        kind: isPreparing ? 'progress' : 'warning',
        text: event.noticeMessage,
        progress: isPreparing ? prev.notice?.progress ?? 0.02 : undefined,
      };
    }
  } else if (event.noticeMessage === null) {
    // Explicit null clears any stale warning/progress/info notice.
    if (engineChanged) {
      nextNotice = {
        kind: 'success',
        text: `已切换至 ${ENGINE_FRIENDLY_LABELS[event.activeEngine]}`,
        expiresAt: now + 3200,
      };
    } else if (
      event.status === 'playing' &&
      (prev.notice?.kind === 'progress' ||
        prev.notice?.kind === 'info' ||
        prev.notice?.kind === 'warning')
    ) {
      // If we were showing a preparing/switching notice and playback is now running cleanly,
      // confirm completion briefly for preparing/info or clear warning immediately.
      if (prev.notice.kind === 'progress' || prev.notice.kind === 'info') {
        nextNotice = {
          kind: 'success',
          text: `已就绪 · 当前使用 ${ENGINE_FRIENDLY_LABELS[event.activeEngine]}`,
          expiresAt: now + 2800,
        };
      } else {
        nextNotice = null;
      }
    } else if (nextNotice?.kind !== 'success') {
      nextNotice = null;
    }
  }

  return withNotice(
    {
      ...prev,
      status: event.status,
      currentChunkIndex: event.chunkIndex,
      currentBlockId: event.blockId || prev.currentBlockId,
      activeEngine: event.activeEngine,
      activeBackend:
        event.activeBackend !== undefined ? event.activeBackend : prev.activeBackend,
      errorMessage: event.errorMessage ?? null,
    },
    nextNotice,
  );
}

/**
 * Projects live background model download progress into the active playback snapshot
 * so both Floating Player and Side Panel show real-time download percentages and clear on completion.
 * Returns `null` when playback is inactive or no download-related notice change is needed.
 */
export function applyModelStatusToSnapshot(
  prev: PlaybackSnapshot,
  statuses: LocalModelStatusMap,
  now = Date.now(),
): PlaybackSnapshot | null {
  const isActive = prev.status === 'playing' || prev.status === 'loading' || prev.status === 'paused';
  if (!isActive) return null;

  const downloading = [statuses['mili-tts'], statuses.kokoro].find(
    (m) => m.status === 'downloading',
  );

  if (downloading) {
    // Only show fallback-download progress when we're not already speaking with that model.
    if (prev.activeEngine === downloading.id) return null;
    const pct = Math.max(1, Math.round(downloading.progress * 100));
    const fallbackHint =
      prev.activeEngine === 'web-speech' ? ' · 暂用系统语音朗读' : '';
    return withNotice(prev, {
      kind: 'progress',
      text: `正在准备 ${ENGINE_FRIENDLY_LABELS[downloading.id]} (${pct}%)${fallbackHint}`,
      progress: downloading.progress,
    });
  }

  // If a download was previously shown in the notice and now finished, announce ready!
  if (prev.notice?.kind === 'progress') {
    const readyTarget =
      prev.routingMode === 'mili-tts' || prev.routingMode === 'kokoro'
        ? statuses[prev.routingMode]
        : [statuses['mili-tts'], statuses.kokoro].find((m) => m.status === 'ready');

    if (readyTarget?.status === 'ready') {
      if (prev.activeEngine === readyTarget.id) {
        return withNotice(prev, {
          kind: 'success',
          text: `已切换至 ${ENGINE_FRIENDLY_LABELS[readyTarget.id]}`,
          expiresAt: now + 3200,
        });
      }
      return withNotice(prev, {
        kind: 'success',
        text: `${ENGINE_FRIENDLY_LABELS[readyTarget.id]} 已就绪，下一句自动切换`,
        expiresAt: now + 3500,
      });
    }

    const errored = [statuses['mili-tts'], statuses.kokoro].find(
      (m) => m.status === 'error' && m.errorMessage,
    );
    if (errored) {
      const reason = trimTrailingPunctuation(errored.errorMessage ?? '') || '未知错误';
      return withNotice(prev, {
        kind: 'warning',
        text: `${ENGINE_FRIENDLY_LABELS[errored.id]} 准备失败：${reason}`,
      });
    }

    return withNotice(prev, null);
  }

  return null;
}

export function formatEngineStatusLine(snapshot: PlaybackSnapshot): string {
  const modeLabel = ROUTING_MODE_LABELS[snapshot.routingMode] ?? '智能自动';
  const phase = STATUS_PHASE_LABELS[snapshot.status];

  if (!snapshot.activeEngine || snapshot.status === 'idle') {
    return `${modeLabel} · 点击页面悬浮按钮或「开始朗读」`;
  }

  const engineLabel = ENGINE_SHORT_LABELS[snapshot.activeEngine];
  const backendSuffix = snapshot.activeBackend ? ` (${snapshot.activeBackend})` : '';

  if (snapshot.routingMode === 'auto') {
    return `智能自动 → ${engineLabel}${backendSuffix} · ${phase}`;
  }
  return `${modeLabel}${backendSuffix} · ${phase}`;
}
