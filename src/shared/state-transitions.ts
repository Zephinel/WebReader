import { hasAgreedToSend, isUnencrypted } from './endpoint';
import { getMessages, MESSAGES } from './i18n';
import type {
  ActiveNotice,
  CloudTtsConfig,
  LocalModelStatusMap,
  PlaybackSnapshot,
  PlaybackStatus,
  TtsProviderId,
  TtsRoutingMode,
  UiLocale,
  WebReaderSettings,
} from './types';

export const ROUTING_MODE_LABELS: Record<TtsRoutingMode, string> = MESSAGES.zh.routingModes;

export const ENGINE_SHORT_LABELS: Record<TtsProviderId, string> = MESSAGES.zh.engineShort;

export const ENGINE_FRIENDLY_LABELS: Record<TtsProviderId, string> = MESSAGES.zh.engineFriendly;

export const STATUS_PHASE_LABELS: Record<PlaybackStatus, string> = MESSAGES.zh.statusPhase;

/**
 * Removes trailing sentence punctuation and whitespace from a reason fragment
 * so embedding it in another notice never creates doubled punctuation.
 */
export function trimTrailingPunctuation(raw: string): string {
  return raw.trim().replace(/[。.!！?？;；]+$/, '');
}

/**
 * Formats an unknown error into a concise localized reason fragment suitable for inline notices.
 * Maps `AbortError` to `timeoutLabel` and strips trailing punctuation.
 */
export function formatErrorReason(
  err: unknown,
  timeoutLabel?: string,
  locale: UiLocale = 'zh',
): string {
  const m = getMessages(locale);
  if (err instanceof Error && err.name === 'AbortError') {
    return timeoutLabel ?? m.common.connectionTimeout;
  }
  const raw = err instanceof Error ? err.message : String(err ?? '');
  return trimTrailingPunctuation(raw) || m.common.networkError;
}

/**
 * Computes the Side Panel status badge for the Cloud TTS mode card from current config.
 * Matches `CloudTtsProvider.isReady()` so `ready` is true only when URL, model, and required credentials exist.
 */
export function getCloudTtsStatusBadge(
  config: CloudTtsConfig,
  locale: UiLocale = 'zh',
): {
  ready: boolean;
  label: string;
} {
  const m = getMessages(locale).settings;
  const hasKey = config.apiKey.trim().length > 0;
  if (
    !config.baseUrl.trim() ||
    isUnencrypted(config.baseUrl) ||
    !config.model.trim() ||
    (!hasKey && config.presetId !== 'custom')
  ) {
    return { ready: false, label: m.cloudBadgePending };
  }
  if (!hasAgreedToSend(config)) return { ready: false, label: m.cloudBadgeAgreement };
  return { ready: true, label: hasKey ? m.cloudBadgeKeySet : m.cloudBadgeConfigured };
}

/**
 * Formats a fallback notice when an audio provider fails during synthesis,
 * keeping the reason separate from the recovery sentence without nested brackets.
 */
export function formatSynthesisFallbackNotice(
  reason: string,
  locale: UiLocale = 'zh',
): string {
  const m = getMessages(locale);
  const cleaned = trimTrailingPunctuation(reason) || m.common.networkError;
  return m.runtime.synthesisFallback(cleaned);
}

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

/**
 * Returns true whenever a settings update changes the active TTS routing, provider,
 * credentials, model, voice, or inference device.
 */
export function didEngineConfigChange(
  prev: WebReaderSettings,
  next: WebReaderSettings,
): boolean {
  return (
    prev.routingMode !== next.routingMode ||
    prev.sidecar.enabled !== next.sidecar.enabled ||
    prev.sidecar.baseUrl !== next.sidecar.baseUrl ||
    prev.sidecar.model !== next.sidecar.model ||
    prev.sidecar.voice !== next.sidecar.voice ||
    prev.sidecar.apiKey !== next.sidecar.apiKey ||
    prev.cloudTts.presetId !== next.cloudTts.presetId ||
    prev.cloudTts.protocol !== next.cloudTts.protocol ||
    prev.cloudTts.baseUrl !== next.cloudTts.baseUrl ||
    prev.cloudTts.model !== next.cloudTts.model ||
    prev.cloudTts.voice !== next.cloudTts.voice ||
    prev.cloudTts.apiKey !== next.cloudTts.apiKey ||
    prev.localModels.miliVoice !== next.localModels.miliVoice ||
    prev.localModels.kokoroVoice !== next.localModels.kokoroVoice ||
    prev.localModels.kokoroDevice !== next.localModels.kokoroDevice
  );
}

/**
 * Determines whether a paused Offscreen playback queue may safely resume in place.
 * Any change to engine routing, credentials, voice, or chunk-building settings—or an
 * unknown `runSettings` after a Service Worker restart—requires starting a fresh run
 * so stale settings (such as Cloud TTS or a cleared API key) can never continue running.
 */
export function canResumePausedPlayback(
  snapshot: PlaybackSnapshot,
  currentSettings: WebReaderSettings,
  runSettings: WebReaderSettings | null,
): boolean {
  if (snapshot.status !== 'paused' || !runSettings) return false;
  if (didEngineConfigChange(runSettings, currentSettings)) return false;
  if (
    runSettings.codeBlockPolicy !== currentSettings.codeBlockPolicy ||
    runSettings.language !== currentSettings.language
  ) {
    return false;
  }
  if (snapshot.routingMode !== currentSettings.routingMode) return false;
  if (currentSettings.routingMode === 'auto') {
    return snapshot.activeEngine !== 'cloud-tts';
  }
  return snapshot.activeEngine !== null && snapshot.activeEngine === currentSettings.routingMode;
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
  locale: UiLocale = 'zh',
): ActiveNotice {
  const m = getMessages(locale);
  if (routingMode === 'auto') {
    return { kind: 'info', text: m.runtime.switchingAuto };
  }
  if (routingMode === 'sidecar') {
    const modelTag = settings.sidecar.model.toLowerCase().includes('kokoro')
      ? 'Kokoro-82M'
      : settings.sidecar.model.toLowerCase().includes('qwen3')
        ? 'Qwen3-TTS'
        : null;
    return {
      kind: 'info',
      text: m.runtime.switchingLocal(modelTag),
    };
  }
  if (routingMode === 'cloud-tts') {
    const model = settings.cloudTts.model.trim();
    return {
      kind: 'info',
      text: m.runtime.switchingCloud(model || undefined),
    };
  }
  return {
    kind: 'info',
    text: m.runtime.switchingEngine(m.engineFriendly[routingMode]),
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

/** URL hash by which an open Side Panel says which window it belongs to. */
export function sidePanelWindowHash(windowId: number): string {
  return `#window=${windowId}`;
}

/** True for the router's notice that a model is downloading, in either UI language. */
function isPreparingNotice(text: string): boolean {
  return Object.values(MESSAGES).some((m) =>
    Object.values(m.engineFriendly).some((label) => text === m.runtime.routerPreparingBg(label)),
  );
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
  locale: UiLocale = 'zh',
): PlaybackSnapshot {
  const m = getMessages(locale);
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
    const isPreparing = isPreparingNotice(event.noticeMessage);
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
        text: m.runtime.switchedToEngine(m.engineFriendly[event.activeEngine]),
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
          text: m.runtime.readyUsingEngine(m.engineFriendly[event.activeEngine]),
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
  locale: UiLocale = 'zh',
): PlaybackSnapshot | null {
  const isActive = prev.status === 'playing' || prev.status === 'loading' || prev.status === 'paused';
  if (!isActive) return null;

  const m = getMessages(locale);

  const downloading = [statuses['mili-tts'], statuses.kokoro].find(
    (item) => item.status === 'downloading',
  );

  if (downloading) {
    // Only show fallback-download progress when we're not already speaking with that model.
    if (prev.activeEngine === downloading.id) return null;
    const pct = Math.max(1, Math.round(downloading.progress * 100));
    return withNotice(prev, {
      kind: 'progress',
      text: m.runtime.preparingProgress(
        m.engineFriendly[downloading.id],
        pct,
        prev.activeEngine === 'web-speech',
      ),
      progress: downloading.progress,
    });
  }

  // If a download was previously shown in the notice and now finished, announce ready!
  if (prev.notice?.kind === 'progress') {
    const readyTarget =
      prev.routingMode === 'mili-tts' || prev.routingMode === 'kokoro'
        ? statuses[prev.routingMode]
        : [statuses['mili-tts'], statuses.kokoro].find((item) => item.status === 'ready');

    if (readyTarget?.status === 'ready') {
      if (prev.activeEngine === readyTarget.id) {
        return withNotice(prev, {
          kind: 'success',
          text: m.runtime.switchedToEngine(m.engineFriendly[readyTarget.id]),
          expiresAt: now + 3200,
        });
      }
      return withNotice(prev, {
        kind: 'success',
        text: m.runtime.readyNextSentence(m.engineFriendly[readyTarget.id]),
        expiresAt: now + 3500,
      });
    }

    const errored = [statuses['mili-tts'], statuses.kokoro].find(
      (item) => item.status === 'error' && item.errorMessage,
    );
    if (errored) {
      const reason = trimTrailingPunctuation(errored.errorMessage ?? '') || m.common.unknownError;
      return withNotice(prev, {
        kind: 'warning',
        text: m.runtime.prepareFailed(m.engineFriendly[errored.id], reason),
      });
    }

    return withNotice(prev, null);
  }

  return null;
}

export function formatEngineStatusLine(
  snapshot: PlaybackSnapshot,
  locale: UiLocale = 'zh',
): string {
  const m = getMessages(locale);
  const modeLabel = m.routingModes[snapshot.routingMode] ?? m.routingModes.auto;
  const phase = m.statusPhase[snapshot.status];

  if (snapshot.status === 'idle') {
    return m.runtime.idleStatusHint(modeLabel);
  }
  if (!snapshot.activeEngine) {
    return m.runtime.fixedStatusLine(modeLabel, '', phase);
  }

  const engineLabel = m.engineShort[snapshot.activeEngine];
  const backendSuffix = snapshot.activeBackend ? ` (${snapshot.activeBackend})` : '';

  if (snapshot.routingMode === 'auto') {
    return m.runtime.autoStatusLine(engineLabel, backendSuffix, phase);
  }
  return m.runtime.fixedStatusLine(modeLabel, backendSuffix, phase);
}
