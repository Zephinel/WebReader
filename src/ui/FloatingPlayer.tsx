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
  const totalChunks = () => props.snapshot.chunks.length;
  const activeStep = () =>
    totalChunks() > 0 ? `${props.snapshot.currentChunkIndex + 1} / ${totalChunks()}` : '0 / 0';

  const engineLabel = () => {
    const engine = props.snapshot.activeEngine;
    if (!engine) return ROUTING_MODE_LABELS[props.snapshot.routingMode] ?? '准备中';
    const base = engine === 'sidecar' ? 'Sidecar' : ENGINE_SHORT_LABELS[engine];
    if (props.snapshot.status === 'loading') return `${base} · 合成中`;
    if (props.snapshot.status === 'extracting') return '提取中…';
    return props.snapshot.activeBackend ? `${base} · ${props.snapshot.activeBackend}` : base;
  };

  return (
    <div class="fixed right-5 bottom-5 z-[2147483647] flex flex-col items-end gap-1.5 font-sans text-zinc-100 select-none">
      <Show when={props.expanded}>
        <div class="w-[440px] max-w-[calc(100vw-2.5rem)]">
          <NoticeBanner
            notice={props.snapshot.notice}
            errorMessage={props.snapshot.errorMessage}
            variant="pill"
          />
        </div>
      </Show>

      <div
        class={[
          'relative flex items-center overflow-hidden border border-zinc-700/80 bg-zinc-950/92 backdrop-blur-md transition-[width,height,border-radius,padding,box-shadow,transform,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
          {
            'h-[58px] w-[440px] max-w-[calc(100vw-2.5rem)] rounded-2xl px-3.5 shadow-2xl':
              props.expanded,
            'h-12 w-12 rounded-full p-0 shadow-xl hover:scale-105 hover:border-amber-400/70':
              !props.expanded,
          },
        ]}
      >
        <Show
          when={props.expanded}
          fallback={
            <button
              type="button"
              title="朗读当前网页 (WebReader)"
              aria-label="朗读当前网页"
              onClick={() => props.onExpandAndRead()}
              class="flex h-full w-full cursor-pointer items-center justify-center text-amber-400 transition hover:text-amber-300 active:scale-95"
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
                <polygon points="6 4 17 12 6 20 6 4" fill="currentColor" stroke="none" />
                <path d="M19.5 8.5a5 5 0 0 1 0 7" />
              </svg>
            </button>
          }
        >
          <div class="flex w-full items-center gap-2">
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
              title="停止并收起为悬浮按钮"
              onClick={() => props.onClose()}
              class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
            >
              ×
            </button>
          </div>
        </Show>
      </div>
    </div>
  );
}
