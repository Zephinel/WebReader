import { Show } from 'solid-js';
import type { PlaybackSnapshot, TtsProviderId } from '../shared/types';

export interface FloatingPlayerProps {
  snapshot: PlaybackSnapshot;
  rate: number;
  onPlayPause: () => void;
  onStep: (delta: -1 | 1) => void;
  onCycleRate: () => void;
  onOpenSidePanel: () => void;
  onClose: () => void;
}

const ENGINE_LABELS: Record<TtsProviderId, string> = {
  sidecar: 'Sidecar',
  'mili-tts': 'mili-tts',
  kokoro: 'Kokoro',
  'web-speech': 'Web Speech',
};

export function FloatingPlayer(props: FloatingPlayerProps) {
  const isPlaying = () => props.snapshot.status === 'playing' || props.snapshot.status === 'loading';
  const isBusy = () =>
    props.snapshot.status === 'extracting' || props.snapshot.status === 'loading';
  const totalChunks = () => props.snapshot.chunks.length;
  const activeStep = () =>
    totalChunks() > 0 ? `${props.snapshot.currentChunkIndex + 1} / ${totalChunks()}` : '0 / 0';
  const engineLabel = () =>
    props.snapshot.activeEngine ? ENGINE_LABELS[props.snapshot.activeEngine] : 'Ready';

  return (
    <div class="fixed right-5 bottom-5 z-[2147483647] flex max-w-md flex-col gap-1.5 font-sans text-zinc-100 select-none">
      <Show when={props.snapshot.noticeMessage || props.snapshot.errorMessage}>
        <div
          class={[
            'rounded-xl border px-3 py-1.5 text-xs shadow-lg backdrop-blur-md',
            {
              'border-red-500/40 bg-red-950/90 text-red-100': Boolean(props.snapshot.errorMessage),
              'border-amber-400/30 bg-zinc-900/92 text-amber-200': !props.snapshot.errorMessage,
            },
          ]}
        >
          {props.snapshot.errorMessage || props.snapshot.noticeMessage}
        </div>
      </Show>

      <div class="flex items-center gap-2 rounded-2xl border border-zinc-700/80 bg-zinc-950/92 px-3.5 py-2.5 shadow-2xl backdrop-blur-md">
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

        <div class="mx-1 flex min-w-[140px] flex-1 flex-col">
          <span class="truncate text-xs font-medium text-zinc-100">
            {props.snapshot.document?.title || 'WebReader'}
          </span>
          <div class="mt-0.5 flex items-center gap-1.5 text-[11px] text-zinc-400">
            <span class="shrink-0 whitespace-nowrap rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
              {engineLabel()}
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
          class="flex h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-zinc-700 px-2.5 text-xs text-zinc-200 transition hover:border-amber-400/60 hover:bg-zinc-800 hover:text-amber-300"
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
