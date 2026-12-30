import {
  ENGINE_SHORT_LABELS,
  ROUTING_MODE_LABELS,
  STATUS_PHASE_LABELS,
} from '../shared/state-transitions';
import type { PlaybackSnapshot } from '../shared/types';
import { NoticeBanner } from './NoticeBanner';

export interface FloatingPlayerProps {
  snapshot: PlaybackSnapshot;
  rate: number;
  onPlayPause: () => void;
  onStep: (delta: -1 | 1) => void;
  onCycleRate: () => void;
  onOpenSidePanel: () => void;
  onClose: () => void;
}

export function FloatingPlayer(props: FloatingPlayerProps) {
  const isPlaying = () => props.snapshot.status === 'playing' || props.snapshot.status === 'loading';
  const isBusy = () =>
    props.snapshot.status === 'extracting' || props.snapshot.status === 'loading';
  const totalChunks = () => props.snapshot.chunks.length;
  const activeStep = () =>
    totalChunks() > 0 ? `${props.snapshot.currentChunkIndex + 1} / ${totalChunks()}` : '0 / 0';

  const engineLabel = () => {
    const engine = props.snapshot.activeEngine;
    if (!engine) return ROUTING_MODE_LABELS[props.snapshot.routingMode] ?? '待机';
    const base = engine === 'sidecar' ? 'Sidecar' : ENGINE_SHORT_LABELS[engine];
    if (props.snapshot.status === 'loading') return `${base} · 合成中`;
    if (props.snapshot.status === 'extracting') return '提取中…';
    return props.snapshot.activeBackend ? `${base} · ${props.snapshot.activeBackend}` : base;
  };

  return (
    <div class="fixed right-5 bottom-5 z-[2147483647] flex w-[440px] max-w-[calc(100vw-2.5rem)] flex-col gap-1.5 font-sans text-zinc-100 select-none">
      <NoticeBanner
        notice={props.snapshot.notice}
        errorMessage={props.snapshot.errorMessage}
        variant="pill"
      />

      <div class="flex w-full items-center gap-2 rounded-2xl border border-zinc-700/80 bg-zinc-950/92 px-3.5 py-2.5 shadow-2xl backdrop-blur-md">
        <button
          type="button"
          title="上一段"
          onClick={() => props.onStep(-1)}
          class="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
        >
          ‹
        </button>

        <button
          type="button"
          title={isPlaying() ? '暂停朗读' : '开始/继续朗读'}
          onClick={() => props.onPlayPause()}
          class="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500 font-semibold text-zinc-950 transition hover:bg-amber-400"
        >
          {isBusy() ? '…' : isPlaying() ? '❚❚' : '▶'}
        </button>

        <button
          type="button"
          title="下一段"
          onClick={() => props.onStep(1)}
          class="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
        >
          ›
        </button>

        <div class="mx-1 flex min-w-0 flex-1 flex-col overflow-hidden">
          <span class="truncate text-xs font-medium text-zinc-100">
            {props.snapshot.document?.title || 'WebReader'}
          </span>
          <div class="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] text-zinc-400">
            <span
              title={`${engineLabel()} · ${STATUS_PHASE_LABELS[props.snapshot.status]}`}
              class="inline-flex min-w-0 items-center gap-1 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-amber-300"
            >
              <span
                class={[
                  'h-1.5 w-1.5 shrink-0 rounded-full',
                  {
                    'bg-emerald-400': props.snapshot.status === 'playing',
                    'animate-pulse bg-amber-400': isBusy(),
                    'bg-red-400': props.snapshot.status === 'error',
                    'bg-zinc-500':
                      props.snapshot.status === 'idle' || props.snapshot.status === 'paused',
                  },
                ]}
              />
              <span class="truncate">{engineLabel()}</span>
            </span>
            <span class="shrink-0 whitespace-nowrap tabular-nums">{activeStep()}</span>
          </div>
        </div>

        <button
          type="button"
          title="切换语速"
          onClick={() => props.onCycleRate()}
          class="shrink-0 whitespace-nowrap rounded-lg border border-zinc-700 px-2 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-800"
        >
          {props.rate.toFixed(2).replace(/\.00$/, '')}×
        </button>

        <button
          type="button"
          title="展开侧边栏（查看正文与设置）"
          onClick={() => props.onOpenSidePanel()}
          class="flex h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-zinc-700 px-2.5 text-xs text-zinc-200 transition active:scale-95 hover:border-amber-400/60 hover:bg-zinc-800 hover:text-amber-300"
        >
          正文
        </button>

        <button
          type="button"
          title="关闭朗读"
          onClick={() => props.onClose()}
          class="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
        >
          ×
        </button>
      </div>
    </div>
  );
}
