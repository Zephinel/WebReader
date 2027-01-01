import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../src/shared/i18n';
import {
  applyModelStatusToSnapshot,
  applyProgressTransition,
  createEmptySnapshot,
  formatEngineStatusLine,
} from '../src/shared/state-transitions';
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
  });
});
