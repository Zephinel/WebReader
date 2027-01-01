import { For } from 'solid-js';

export interface AudioWaveformProps {
  active: boolean;
  rate?: number;
  size?: 'sm' | 'md';
  class?: string;
}

const BAR_HEIGHTS_SM = ['9px', '14px', '16px', '12px', '8px'] as const;
const BAR_HEIGHTS_MD = ['11px', '16px', '18px', '14px', '9px'] as const;

/**
 * Lightweight 5-bar animated equalizer waveform indicating active speech playback.
 * Stays mounted inside a smoothly animated wrapper so appearance and dismissal glide
 * cleanly without popping; animation speed scales smoothly with playback rate.
 */
export function AudioWaveform(props: AudioWaveformProps) {
  const heights = () => (props.size === 'md' ? BAR_HEIGHTS_MD : BAR_HEIGHTS_SM);
  const durationSec = () => {
    const clampedRate = Math.max(0.75, Math.min(2.0, props.rate ?? 1.0));
    return `${(0.95 / clampedRate).toFixed(2)}s`;
  };

  return (
    <span
      aria-hidden="true"
      style={{ '--wr-wave-dur': durationSec() }}
      class={[
        'inline-flex shrink-0 items-center overflow-hidden transition-[max-width,opacity,transform,margin] duration-350 ease-[cubic-bezier(0.22,1,0.36,1)]',
        props.active
          ? 'max-w-7 scale-100 opacity-100'
          : 'pointer-events-none max-w-0 scale-75 opacity-0',
        props.class ?? '',
      ]}
    >
      <span
        class={[
          'inline-flex items-end gap-[2px] px-0.5',
          props.size === 'md' ? 'h-[18px]' : 'h-[16px]',
        ]}
      >
        <For each={heights()}>
          {(h, idx) => (
            <span
              style={{
                height: h,
                transform: props.active ? undefined : 'scaleY(0.22)',
              }}
              class={[
                'wr-wave-bar w-[2.5px] rounded-full transition-[transform,background-color] duration-300',
                props.active
                  ? `wr-wave-bar-${idx()} bg-amber-500 dark:bg-amber-400`
                  : 'bg-stone-300 dark:bg-zinc-600',
              ]}
            />
          )}
        </For>
      </span>
    </span>
  );
}
