import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../src/shared/i18n';
import {
  applyModelStatusToSnapshot,
  applyProgressTransition,
  canResumePausedPlayback,
  createEmptySnapshot,
  didEngineConfigChange,
  formatEngineStatusLine,
} from '../src/shared/state-transitions';
import { DEFAULT_CLOUD_TTS_CONFIG, DEFAULT_SETTINGS } from '../src/shared/storage';
import type { LocalModelStatusMap } from '../src/shared/types';

function makeStatuses(
  kokoroStatus: 'not-downloaded' | 'downloading' | 'ready',
  progress: number,
): LocalModelStatusMap {
  return {
    'mili-tts': {
      id: 'mili-tts',
      label: 'mili-tts',
      status: 'ready',
      progress: 1,
      cachedBytes: 7_000_000,
      estimatedBytes: 7_000_000,
      backend: 'wasm-simd',
    },
    kokoro: {
      id: 'kokoro',
      label: 'Kokoro',
      status: kokoroStatus,
      progress,
      cachedBytes: kokoroStatus === 'ready' ? 339_000_000 : 0,
      estimatedBytes: 339_000_000,
      backend: kokoroStatus === 'ready' ? 'webgpu-fp32' : undefined,
    },
  };
}

describe('state-transitions', () => {
  it('treats the download notice of every engine as progress in both languages, and other fallbacks as warnings', () => {
    const kindOf = (noticeMessage: string) =>
      applyProgressTransition(createEmptySnapshot(1), {
        chunkIndex: 0,
        blockId: 'b-1',
        activeEngine: 'web-speech',
        status: 'playing',
        noticeMessage,
      }).notice?.kind;
    for (const m of Object.values(MESSAGES)) {
      expect(kindOf(m.runtime.routerPreparingBg(m.engineFriendly['mili-tts']))).toBe('progress');
      expect(kindOf(m.runtime.routerPreparingBg(m.engineFriendly.kokoro))).toBe('progress');
      expect(kindOf(m.runtime.routerCloudIncomplete)).toBe('warning');
    }
  });

  it('updates background download progress live and clears stale notice when Kokoro starts playing', () => {
    const t0 = 1_000_000;
    let snap = createEmptySnapshot(1, 'kokoro');

    // Step 1: Fallback to Web Speech while Kokoro prepares in background.
    snap = applyProgressTransition(
      snap,
      {
        chunkIndex: 0,
        blockId: 'b-1',
        activeEngine: 'web-speech',
        activeBackend: null,
        status: 'playing',
        noticeMessage: '正在准备 离线双语 (Kokoro)，暂用系统语音',
      },
      t0,
    );
    expect(snap.notice?.kind).toBe('progress');

    // Step 2: Live download progress arrives (45%).
    const duringDownload = applyModelStatusToSnapshot(snap, makeStatuses('downloading', 0.45), t0 + 500);
    expect(duringDownload?.notice?.kind).toBe('progress');
    expect(duringDownload?.notice?.text).toContain('45%');
    expect(duringDownload?.notice?.progress).toBeCloseTo(0.45);
    snap = duringDownload!;

    // Step 3: Download completes -> transitions to ready confirmation.
    const onReady = applyModelStatusToSnapshot(snap, makeStatuses('ready', 1), t0 + 1000);
    expect(onReady?.notice?.kind).toBe('success');
    expect(onReady?.notice?.text).toContain('已就绪');
    expect(onReady?.notice?.expiresAt).toBeGreaterThan(t0 + 1000);
    snap = onReady!;

    // Step 4: Next chunk starts playing on Kokoro with noticeMessage: null -> replaces old notice with brief handoff pill.
    snap = applyProgressTransition(
      snap,
      {
        chunkIndex: 1,
        blockId: 'b-2',
        activeEngine: 'kokoro',
        activeBackend: 'WebGPU',
        status: 'playing',
        noticeMessage: null,
      },
      t0 + 1500,
    );
    expect(snap.activeEngine).toBe('kokoro');
    expect(snap.notice?.kind).toBe('success');
    expect(snap.notice?.text).toContain('已切换至 离线双语 (Kokoro)');
    expect(snap.notice?.expiresAt).toBeGreaterThan(t0 + 1500);

    // Step 5: After expiry, subsequent chunks have no notice at all (never stuck!).
    snap = applyProgressTransition(
      snap,
      {
        chunkIndex: 2,
        blockId: 'b-3',
        activeEngine: 'kokoro',
        activeBackend: 'WebGPU',
        status: 'playing',
        noticeMessage: null,
      },
      t0 + 10_000,
    );
    expect(snap.notice).toBeNull();
    expect(snap.noticeMessage).toBeNull();
  });

  it('formats clear Mode -> Engine (Backend) · Phase status lines', () => {
    const autoPlaying = applyProgressTransition(createEmptySnapshot(1, 'auto'), {
      chunkIndex: 0,
      blockId: 'b-1',
      activeEngine: 'kokoro',
      activeBackend: 'WebGPU',
      status: 'playing',
      noticeMessage: null,
    });
    expect(formatEngineStatusLine(autoPlaying)).toBe('智能自动 → Kokoro (WebGPU) · 朗读中');

    const fixedLoading = applyProgressTransition(createEmptySnapshot(1, 'mili-tts'), {
      chunkIndex: 0,
      blockId: 'b-1',
      activeEngine: 'mili-tts',
      activeBackend: 'WASM',
      status: 'loading',
      noticeMessage: null,
    });
    expect(formatEngineStatusLine(fixedLoading)).toBe('离线中文 (WASM) · 合成中…');

    const pausedAfterSwitch = {
      ...createEmptySnapshot(1, 'auto'),
      status: 'paused' as const,
      activeEngine: null,
      activeBackend: null,
    };
    expect(formatEngineStatusLine(pausedAfterSwitch)).toBe('智能自动 · 已暂停');
    expect(formatEngineStatusLine(pausedAfterSwitch, 'en')).toBe('Smart Auto · Paused');
  });

  it('requires fresh playback on resume whenever engine config, cloud key, or chunk settings changed while paused', () => {
    const cloudSettings = {
      ...DEFAULT_SETTINGS,
      routingMode: 'cloud-tts' as const,
      cloudTts: { ...DEFAULT_CLOUD_TTS_CONFIG, apiKey: 'sk-live' },
    };
    const pausedCloudSnap = {
      ...createEmptySnapshot(1, 'cloud-tts'),
      status: 'paused' as const,
      activeEngine: 'cloud-tts' as const,
    };

    // Unchanged engine settings (or theme-only change) may resume in place.
    expect(canResumePausedPlayback(pausedCloudSnap, cloudSettings, cloudSettings)).toBe(true);
    expect(
      canResumePausedPlayback(
        pausedCloudSnap,
        { ...cloudSettings, theme: 'dark', playbackRate: 1.5 },
        cloudSettings,
      ),
    ).toBe(true);

    // Switching from Cloud TTS to Smart Auto must never resume the old Cloud TTS queue.
    const autoSettings = { ...cloudSettings, routingMode: 'auto' as const };
    expect(
      canResumePausedPlayback(
        { ...pausedCloudSnap, routingMode: 'auto' },
        autoSettings,
        cloudSettings,
      ),
    ).toBe(false);
    // Even if runSettings somehow said auto, activeEngine === 'cloud-tts' is still rejected.
    expect(
      canResumePausedPlayback(
        { ...pausedCloudSnap, routingMode: 'auto' },
        autoSettings,
        autoSettings,
      ),
    ).toBe(false);

    // Clearing API key while paused must never resume with the old key.
    const clearedKeySettings = {
      ...cloudSettings,
      cloudTts: { ...cloudSettings.cloudTts, apiKey: '' },
    };
    expect(canResumePausedPlayback(pausedCloudSnap, clearedKeySettings, cloudSettings)).toBe(false);

    // Unknown runSettings (e.g. after Service Worker restart or invalidation) must restart fresh.
    expect(canResumePausedPlayback(pausedCloudSnap, cloudSettings, null)).toBe(false);

    // Code block policy or Sidecar API key changes also force a fresh start.
    expect(
      canResumePausedPlayback(
        pausedCloudSnap,
        { ...cloudSettings, codeBlockPolicy: 'skip' },
        cloudSettings,
      ),
    ).toBe(false);
    expect(
      didEngineConfigChange(cloudSettings, {
        ...cloudSettings,
        sidecar: { ...cloudSettings.sidecar, apiKey: 'local-token' },
      }),
    ).toBe(true);
  });
});
