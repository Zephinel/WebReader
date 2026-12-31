import { Show } from 'solid-js';
import {
  ENGINE_SHORT_LABELS,
  ROUTING_MODE_LABELS,
  STATUS_PHASE_LABELS,
} from '../shared/state-transitions';
import type { PlaybackSnapshot } from '../shared/types';
import { NoticeBanner } from './NoticeBanner';

export interface FloatingPlayerProps {
  expanded: boolean;
  snapshot: PlaybackSnapshot;
  rate: number;
  onExpandAndRead: () => void;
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
  const totalChunks = () => props.snapshot.totalChunks ?? props.snapshot.chunks.length;
  const activeStep = () =>
    totalChunks() > 0 ? `${props.snapshot.currentChunkIndex + 1} / ${totalChunks()}` : '';

  const engineLabel = () => {
    const engine = props.snapshot.activeEngine;
    if (!engine) return ROUTING_MODE_LABELS[props.snapshot.routingMode] ?? '准备中';
    const base = ENGINE_SHORT_LABELS[engine];
    if (props.snapshot.status === 'loading') return `${base} · 合成中`;
    if (props.snapshot.status === 'extracting') return '提取中…';
    return props.snapshot.activeBackend ? `${base} · ${props.snapshot.activeBackend}` : base;
  };

  return (
    <div class="pointer-events-none fixed right-5 bottom-5 z-[2147483647] flex flex-col items-end gap-1.5 font-sans text-zinc-100 select-none">
      {/* Notice pill above expanded player */}
      <Show when={props.expanded}>
        <div class="pointer-events-auto w-[440px] max-w-[calc(100vw-2.5rem)]">
          <NoticeBanner
            notice={props.snapshot.notice}
            errorMessage={props.snapshot.errorMessage}
            variant="pill"
          />
        </div>
      </Show>

      {/* Pure GPU-composited (transform + opacity only) FAB <-> Player stack for locked 60fps */}
      <div class="relative h-[58px] w-[440px] max-w-[calc(100vw-2.5rem)]">
        {/* Collapsed Floating Entry Button (FAB) */}
        <button
          type="button"
          title="朗读当前网页 (WebReader)"
          aria-label="朗读当前网页"
          onClick={() => props.onExpandAndRead()}
          class={[
            'absolute right-0 bottom-0 flex h-12 w-12 origin-center items-center justify-center rounded-full border border-zinc-700/90 bg-zinc-950/95 text-amber-400 shadow-xl will-change-transform transition-[transform,opacity,border-color,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
            {
              'pointer-events-auto cursor-pointer scale-100 opacity-100 hover:scale-105 hover:border-amber-400/80 hover:text-amber-300 active:scale-95':
                !props.expanded,
              'pointer-events-none scale-75 opacity-0': props.expanded,
            },
          ]}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="h-5 w-5"
          >
            <polygon points="4.8 5 15.1 12 4.8 19 4.8 5" fill="currentColor" stroke="none" />
            <path d="M17.5 8.6a4.8 4.8 0 0 1 0 6.8" />
          </svg>
        </button>

        {/* Expanded Floating Mini Player */}
        <div
          class={[
            'absolute inset-x-0 bottom-0 flex h-[58px] w-full origin-right items-center gap-2 rounded-2xl border border-zinc-700/90 bg-zinc-950/95 px-3.5 shadow-2xl will-change-transform transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]',
            {
              'pointer-events-auto translate-x-0 scale-100 opacity-100': props.expanded,
              'pointer-events-none translate-x-3 scale-90 opacity-0': !props.expanded,
            },
          ]}
        >
          <button
            type="button"
            title="上一段"
            onClick={() => props.onStep(-1)}
            class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
          >
            ‹
          </button>

          <button
            type="button"
            title={isPlaying() ? '暂停朗读' : '开始/继续朗读'}
            onClick={() => props.onPlayPause()}
            class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 font-semibold text-zinc-950 transition hover:bg-amber-400 active:scale-95"
          >
            {isBusy() ? '…' : isPlaying() ? '❚❚' : '▶'}
          </button>

          <button
            type="button"
            title="下一段"
            onClick={() => props.onStep(1)}
            class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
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
              <Show when={activeStep()}>
                <span class="shrink-0 whitespace-nowrap tabular-nums">{activeStep()}</span>
              </Show>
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
            title="停止并收起为悬浮按钮"
            onClick={() => props.onClose()}
            class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
          >
            ×
          </button>
        </div>
      </div>
    </div>
  );
}
