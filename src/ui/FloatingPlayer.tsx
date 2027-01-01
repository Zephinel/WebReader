import { createEffect, createSignal, Show } from 'solid-js';
import { getMessages } from '../shared/i18n';
import type { PlaybackSnapshot, ResolvedTheme, UiLocale } from '../shared/types';
import { AgentLoader } from './AgentLoader';
import type { AgentLoaderState } from './agent-loader-engine';
import { AudioWaveform } from './AudioWaveform';
import { NoticeBanner } from './NoticeBanner';

export interface FloatingPlayerProps {
  expanded: boolean;
  snapshot: PlaybackSnapshot;
  rate: number;
  theme: ResolvedTheme;
  locale: UiLocale;
  onExpandAndRead: () => void;
  onFabHover?: () => void;
  onPlayPause: () => void;
  onStop: () => void;
  onStep: (delta: -1 | 1) => void;
  onCycleRate: () => void;
  onOpenSidePanel: () => void;
  onClose: () => void;
}

export function FloatingPlayer(props: FloatingPlayerProps) {
  const [controlsMounted, setControlsMounted] = createSignal(false);
  const [stepElapsedSec, setStepElapsedSec] = createSignal(0);

  createEffect(
    () => props.expanded,
    (isExpanded) => {
      if (isExpanded) {
        setControlsMounted(true);
        return;
      }
      // Unmount expanded controls after the 360ms collapse finishes so idle tabs keep minimal DOM & 0 GPU layers.
      const unmountTimer = setTimeout(() => setControlsMounted(false), 380);
      return () => clearTimeout(unmountTimer);
    },
  );

  const m = () => getMessages(props.locale);
  const isPlaying = () => props.snapshot.status === 'playing' || props.snapshot.status === 'loading';
  const isActivelySpeaking = () => props.snapshot.status === 'playing';
  const isPaused = () => props.snapshot.status === 'paused';
  const isBusy = () =>
    props.snapshot.status === 'extracting' || props.snapshot.status === 'loading';
  const isRefining = () => props.snapshot.refinementStatus === 'refining';
  const isErrored = () =>
    props.snapshot.status === 'error' || props.snapshot.refinementStatus === 'error';
  const canStop = () => isActivelySpeaking() || isPaused() || isBusy() || isRefining();

  // Elapsed timer in tabular figures during Thinking (AI Filter) or Working (extracting/synthesizing).
  const activeStepKey = () => {
    if (isRefining()) return 'refining';
    if (props.snapshot.status === 'extracting') return 'extracting';
    if (props.snapshot.status === 'loading') return `loading:${props.snapshot.currentChunkIndex}`;
    return null;
  };

  createEffect(
    () => activeStepKey(),
    (key) => {
      setStepElapsedSec(0);
      if (!key) return;
      const started = Date.now();
      const timer = setInterval(() => {
        setStepElapsedSec((Date.now() - started) / 1000);
      }, 100);
      return () => clearInterval(timer);
    },
  );

  // Ambient rainbow sweep + ripples start synchronously with expand morph, stay visible
  // throughout playback/loading, and on collapse stay wrapped around the shrinking shell
  // until it settles back into the 48px circular FAB before fading out cleanly.
  const isAmbientSourceActive = () =>
    props.expanded && (isActivelySpeaking() || isBusy() || isRefining());
  const [fxMounted, setFxMounted] = createSignal(false);
  const [fxVisible, setFxVisible] = createSignal(false);

  let fxRafId: number | null = null;
  let fxFadeTimer: ReturnType<typeof setTimeout> | null = null;
  let fxUnmountTimer: ReturnType<typeof setTimeout> | null = null;
  let wasExpanded = false;
  let wasAmbientActive = false;

  const clearFxTimers = () => {
    if (fxRafId !== null) {
      cancelAnimationFrame(fxRafId);
      fxRafId = null;
    }
    if (fxFadeTimer !== null) {
      clearTimeout(fxFadeTimer);
      fxFadeTimer = null;
    }
    if (fxUnmountTimer !== null) {
      clearTimeout(fxUnmountTimer);
      fxUnmountTimer = null;
    }
  };

  createEffect(
    // Encode as a primitive bitmask (0 | 1 | 3) so unrelated snapshot ticks during collapse
    // never re-trigger the effect or cancel the collapse-end fade timer.
    () => (isAmbientSourceActive() ? 2 : 0) | (props.expanded ? 1 : 0),
    (stateBits) => {
      const active = (stateBits & 2) !== 0;
      const isExpanded = (stateBits & 1) !== 0;
      const isCollapsing = wasExpanded && !isExpanded;
      const hadFx = wasAmbientActive;
      wasExpanded = isExpanded;
      wasAmbientActive = active;

      clearFxTimers();

      if (active) {
        const alreadyMounted = fxMounted();
        setFxMounted(true);
        if (alreadyMounted) {
          setFxVisible(true);
        } else if (typeof requestAnimationFrame === 'function') {
          // Mount at opacity-0 first, then transition to visible on the very next frame
          // so the halo & ripples glide in synchronously with the expand morph.
          fxRafId = requestAnimationFrame(() => {
            fxRafId = null;
            setFxVisible(true);
          });
        } else {
          setFxVisible(true);
        }
        return clearFxTimers;
      }

      if (!fxMounted()) {
        setFxVisible(false);
        return clearFxTimers;
      }

      if (isCollapsing && hadFx) {
        // Keep halo & ripples pixel-locked around the shrinking shell for the full morph
        // back into the 48px circular FAB, then linger and dissolve gently around the circle.
        setFxVisible(true);
        fxFadeTimer = setTimeout(() => {
          fxFadeTimer = null;
          setFxVisible(false);
          fxUnmountTimer = setTimeout(() => {
            fxUnmountTimer = null;
            setFxMounted(false);
          }, 920);
        }, 380);
      } else {
        setFxVisible(false);
        fxUnmountTimer = setTimeout(() => {
          fxUnmountTimer = null;
          setFxMounted(false);
        }, 920);
      }

      return clearFxTimers;
    },
  );

  // Play button shows AgentLoader only during active loading/refining/playback-error, then hands
  // straight back to the crisp Pause (playing) or Play (paused/idle) control icon.
  const playLoaderState = (): AgentLoaderState | null => {
    if (isRefining()) return 'thinking';
    if (isBusy()) return 'working';
    if (props.snapshot.status === 'error') return 'error';
    return null;
  };
  const [lastLoaderState, setLastLoaderState] = createSignal<AgentLoaderState>('working');
  createEffect(
    () => playLoaderState(),
    (st) => {
      if (st) setLastLoaderState(st);
    },
  );

  const totalChunks = () => props.snapshot.totalChunks ?? props.snapshot.chunks.length;
  const activeStep = () =>
    totalChunks() > 0 ? `${props.snapshot.currentChunkIndex + 1} / ${totalChunks()}` : '';

  const engineLabel = () => {
    const msg = m();
    if (isRefining()) return msg.reader.aiFiltering;
    const engine = props.snapshot.activeEngine;
    if (!engine) return msg.routingModes[props.snapshot.routingMode] ?? msg.floating.preparing;
    const base = msg.engineShort[engine];
    if (props.snapshot.status === 'loading') return `${base} · ${msg.floating.synthesizingSuffix}`;
    if (props.snapshot.status === 'extracting') return msg.floating.extracting;
    return props.snapshot.activeBackend ? `${base} · ${props.snapshot.activeBackend}` : base;
  };

  return (
    <div
      data-theme={props.theme}
      style={{ 'color-scheme': props.theme }}
      class={[
        'pointer-events-none fixed right-5 bottom-5 z-[2147483647] flex flex-col items-end gap-2 font-sans text-stone-900 select-none dark:text-zinc-100',
        { dark: props.theme === 'dark' },
      ]}
    >
      {/* Notice pill above expanded player with smooth fade/slide (only mounted while active) */}
      <Show when={controlsMounted()}>
        <div
          class={[
            'w-[min(464px,calc(100vw-2.5rem))] transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
            props.expanded
              ? 'pointer-events-auto translate-y-0 opacity-100'
              : 'pointer-events-none translate-y-1 opacity-0',
          ]}
        >
          <NoticeBanner
            notice={props.snapshot.notice}
            errorMessage={props.snapshot.errorMessage}
            variant="pill"
            locale={props.locale}
          />
        </div>
      </Show>

      {/* Single continuous morphing shell: pure px->px width/height/radius + --wr-shell-r so halo & ripples stay 100% locked */}
      <div
        style={{
          width: props.expanded ? '464px' : '48px',
          height: props.expanded ? '58px' : '48px',
          'border-radius': 'var(--wr-shell-r)',
          '--wr-shell-r': props.expanded ? '18px' : '24px',
        }}
        class={[
          'wr-morph-shell pointer-events-auto relative max-w-[calc(100vw-2.5rem)] origin-bottom-right',
          props.expanded
            ? 'shadow-[0_12px_32px_rgba(28,25,23,0.18)] dark:shadow-2xl'
            : 'shadow-[0_8px_24px_rgba(28,25,23,0.16)] dark:shadow-xl',
        ]}
      >
        {/* Outer fade wrapper decoupling visibility transition from continuous ripple & sweep animations */}
        <Show when={fxMounted()}>
          <div
            aria-hidden="true"
            class={[
              'pointer-events-none absolute inset-0 transition-opacity',
              fxVisible()
                ? 'duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] opacity-72 dark:opacity-82'
                : 'duration-[850ms] ease-[cubic-bezier(0.33,0,0.2,1)] opacity-0',
            ]}
          >
            {/* Two staggered pixel-offset ripples expanding concentrically at exact morph speed */}
            <span class="wr-bar-ripple-ring" />
            <span class="wr-bar-ripple-ring wr-bar-ripple-ring-2" />
            {/* Soft understated rainbow comet halo hugging the morphing perimeter */}
            <div class="wr-rainbow-sweep-glow absolute -inset-[3px] blur-[7px] opacity-75 dark:opacity-85" />
          </div>
        </Show>

        {/* Main clipped morphing surface (opaque-feeling high-alpha fill avoids per-scroll backdrop-blur readback) */}
        <div
          class={[
            'relative h-full w-full overflow-hidden rounded-[inherit] border bg-stone-50/98 transition-[border-color,background-color] duration-450 ease-[cubic-bezier(0.22,1,0.36,1)] dark:bg-zinc-950/98',
            fxVisible()
              ? 'border-stone-300/45 dark:border-zinc-700/50'
              : 'border-stone-300/90 dark:border-zinc-700/90',
            !props.expanded && 'hover:border-amber-500 dark:hover:border-amber-400/80',
          ]}
        >
          {/* Collapsed FAB button layer */}
          <button
            type="button"
            title={m().floating.fabTitle}
            aria-label={m().floating.fabAriaLabel}
            tabindex={props.expanded ? -1 : 0}
            onMouseEnter={() => props.onFabHover?.()}
            onFocus={() => props.onFabHover?.()}
            onClick={() => props.onExpandAndRead()}
            class={[
              'absolute inset-0 flex h-full w-full cursor-pointer items-center justify-center text-amber-600 transition-[opacity,transform,color] ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-amber-700 active:scale-95 dark:text-amber-400 dark:hover:text-amber-300',
              props.expanded
                ? 'pointer-events-none scale-75 opacity-0 duration-150 delay-0'
                : 'pointer-events-auto scale-100 opacity-100 duration-220 delay-150',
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

          {/* Expanded controls layer lazily mounted on first expand so idle webpages stay ultra-light */}
          <Show when={controlsMounted()}>
            <div
              class={[
                'absolute inset-y-0 right-0 flex h-full w-[464px] max-w-[calc(100vw-2.5rem)] items-center gap-1.5 px-3 transition-[opacity,transform] ease-[cubic-bezier(0.22,1,0.36,1)]',
                props.expanded
                  ? 'pointer-events-auto translate-x-0 opacity-100 duration-250 delay-100'
                  : 'pointer-events-none translate-x-2 opacity-0 duration-140 delay-0',
              ]}
            >
            <button
              type="button"
              title={m().floating.prevParagraph}
              aria-label={m().floating.prevParagraph}
              tabindex={props.expanded ? 0 : -1}
              onClick={() => props.onStep(-1)}
              class="flex h-8 w-7 shrink-0 items-center justify-center rounded-lg text-stone-600 transition hover:bg-stone-200/80 hover:text-stone-950 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="h-4 w-4" aria-hidden="true">
                <path d="M10.8284 12.0007L15.7782 16.9504L14.364 18.3646L8 12.0007L14.364 5.63672L15.7782 7.05093L10.8284 12.0007Z" />
              </svg>
            </button>

            <button
              type="button"
              title={isPlaying() ? m().floating.pauseReading : m().floating.startOrResumeReading}
              aria-label={
                isPlaying() ? m().floating.pauseReading : m().floating.startOrResumeReading
              }
              tabindex={props.expanded ? 0 : -1}
              onClick={() => props.onPlayPause()}
              class="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-zinc-950 transition hover:bg-amber-400 active:scale-95"
            >
              {/* Morphing closed-curve AgentLoader while Thinking / Working / Error */}
              <span
                aria-hidden="true"
                class={[
                  'absolute inset-0 flex items-center justify-center transition-[opacity,transform] duration-250 ease-out',
                  playLoaderState()
                    ? 'scale-100 opacity-100'
                    : 'pointer-events-none scale-75 opacity-0',
                ]}
              >
                <Show when={props.expanded}>
                  <AgentLoader
                    state={playLoaderState() ?? lastLoaderState()}
                    size={22}
                    surface="amber"
                    theme={props.theme}
                  />
                </Show>
              </span>

              {/* Pause SVG when actively playing */}
              <span
                aria-hidden="true"
                class={[
                  'absolute inset-0 flex items-center justify-center transition-[opacity,transform] duration-250 ease-out',
                  !playLoaderState() && isActivelySpeaking()
                    ? 'scale-100 opacity-100'
                    : 'pointer-events-none scale-75 opacity-0',
                ]}
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="h-[18px] w-[18px]">
                  <path d="M6 5H8V19H6V5ZM16 5H18V19H16V5Z" />
                </svg>
              </span>

              {/* Play SVG when paused or stopped/idle */}
              <span
                aria-hidden="true"
                class={[
                  'absolute inset-0 flex items-center justify-center transition-[opacity,transform] duration-250 ease-out',
                  !playLoaderState() && !isActivelySpeaking()
                    ? 'scale-100 opacity-100'
                    : 'pointer-events-none scale-75 opacity-0',
                ]}
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="h-[18px] w-[18px]">
                  <path d="M19.376 12.4161L8.77735 19.4818C8.54759 19.635 8.23715 19.5729 8.08397 19.3432C8.02922 19.261 8 19.1645 8 19.0658V4.93433C8 4.65818 8.22386 4.43433 8.5 4.43433C8.59871 4.43433 8.69522 4.46355 8.77735 4.5183L19.376 11.584C19.6057 11.7372 19.6678 12.0477 19.5146 12.2774C19.478 12.3323 19.4309 12.3795 19.376 12.4161Z" />
                </svg>
              </span>
            </button>

            <button
              type="button"
              title={m().floating.nextParagraph}
              aria-label={m().floating.nextParagraph}
              tabindex={props.expanded ? 0 : -1}
              onClick={() => props.onStep(1)}
              class="flex h-8 w-7 shrink-0 items-center justify-center rounded-lg text-stone-600 transition hover:bg-stone-200/80 hover:text-stone-950 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="h-4 w-4" aria-hidden="true">
                <path d="M13.1717 12.0007L8.22192 7.05093L9.63614 5.63672L16.0001 12.0007L9.63614 18.3646L8.22192 16.9504L13.1717 12.0007Z" />
              </svg>
            </button>

            {/* Stop button smoothly slides in while reading/paused/loading */}
            <div
              class={[
                'flex shrink-0 items-center overflow-hidden transition-[max-width,opacity,transform] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]',
                canStop() ? 'max-w-8 scale-100 opacity-100' : 'pointer-events-none max-w-0 scale-75 opacity-0',
              ]}
            >
              <button
                type="button"
                title={m().floating.stopReading}
                aria-label={m().floating.stopReading}
                tabindex={props.expanded && canStop() ? 0 : -1}
                onClick={() => props.onStop()}
                class="flex h-8 w-7 shrink-0 items-center justify-center rounded-lg text-stone-500 transition hover:bg-stone-200/80 hover:text-stone-950 active:scale-95 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="h-3.5 w-3.5" aria-hidden="true">
                  <path d="M6 5H18C18.5523 5 19 5.44772 19 6V18C19 18.5523 18.5523 19 18 19H6C5.44772 19 5 18.5523 5 18V6C5 5.44772 5.44772 5 6 5Z" />
                </svg>
              </button>
            </div>

            {/* Live animated audio waveform right beside playback controls */}
            <div
              title={isActivelySpeaking() ? m().statusPhase.playing : undefined}
              class="flex shrink-0 items-center"
            >
              <AudioWaveform
                active={isActivelySpeaking()}
                rate={props.rate}
                size="sm"
                class={isActivelySpeaking() ? 'mr-0.5' : 'mr-0'}
              />
            </div>

            <div class="mx-0.5 flex min-w-0 flex-1 flex-col overflow-hidden">
              <span class="truncate text-[13px] font-medium text-stone-900 dark:text-zinc-100">
                {props.snapshot.document?.title || 'WebReader'}
              </span>
              <div
                role="status"
                aria-live="polite"
                class="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-stone-500 dark:text-zinc-400"
              >
                <span
                  title={`${engineLabel()} · ${m().statusPhase[props.snapshot.status]}`}
                  class={[
                    'inline-flex min-w-0 items-center gap-1.5',
                    isErrored()
                      ? 'text-red-700 dark:text-red-300'
                      : 'text-stone-600 dark:text-zinc-400',
                  ]}
                >
                  <span
                    class={[
                      'h-1.5 w-1.5 shrink-0 rounded-full transition-colors duration-300',
                      {
                        'bg-emerald-500 dark:bg-emerald-400':
                          props.snapshot.status === 'playing' && !isRefining(),
                        'animate-pulse bg-amber-500 dark:bg-amber-400': isBusy() || isRefining(),
                        'bg-red-500 dark:bg-red-400': isErrored(),
                        'bg-stone-400 dark:bg-zinc-500':
                          (props.snapshot.status === 'idle' ||
                            props.snapshot.status === 'paused') &&
                          !isRefining(),
                      },
                    ]}
                  />
                  <span class={['truncate', isBusy() || isRefining() ? 'wr-status-shimmer' : '']}>
                    {engineLabel()}
                  </span>
                  <Show when={(isBusy() || isRefining()) && stepElapsedSec() >= 0.5}>
                    <span class="shrink-0 tabular-nums opacity-75">
                      {stepElapsedSec().toFixed(1)}s
                    </span>
                  </Show>
                </span>
                <Show when={activeStep()}>
                  <span class="shrink-0 whitespace-nowrap tabular-nums">{activeStep()}</span>
                </Show>
              </div>
            </div>

            {/* Aligned h-8 speed and Side Panel article icon buttons */}
            <button
              type="button"
              title={m().floating.cycleRate}
              tabindex={props.expanded ? 0 : -1}
              onClick={() => props.onCycleRate()}
              class="flex h-8 min-w-10 shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-stone-300 bg-white px-2 text-xs font-medium tabular-nums text-stone-700 transition hover:border-stone-400 hover:bg-stone-100 active:scale-95 dark:border-zinc-700 dark:bg-transparent dark:text-zinc-200 dark:hover:border-zinc-500 dark:hover:bg-zinc-800"
            >
              {Number(props.rate.toFixed(2))}×
            </button>

            <button
              type="button"
              title={m().floating.openSidePanelTitle}
              aria-label={m().floating.openSidePanelTitle}
              tabindex={props.expanded ? 0 : -1}
              onClick={() => props.onOpenSidePanel()}
              class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stone-300 bg-white text-stone-700 transition hover:border-stone-400 hover:bg-stone-100 active:scale-95 dark:border-zinc-700 dark:bg-transparent dark:text-zinc-200 dark:hover:border-zinc-500 dark:hover:bg-zinc-800"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="currentColor"
                class="h-4 w-4"
                aria-hidden="true"
              >
                <path d="M20 22H4C3.44772 22 3 21.5523 3 21V3C3 2.44772 3.44772 2 4 2H20C20.5523 2 21 2.44772 21 3V21C21 21.5523 20.5523 22 20 22ZM19 20V4H5V20H19ZM7 6H11V10H7V6ZM7 12H17V14H7V12ZM7 16H17V18H7V16ZM13 7H17V9H13V7Z" />
              </svg>
            </button>

            <button
              type="button"
              title={m().floating.stopAndCollapse}
              aria-label={m().floating.stopAndCollapse}
              tabindex={props.expanded ? 0 : -1}
              onClick={() => props.onClose()}
              class="flex h-8 w-7 shrink-0 items-center justify-center rounded-lg text-stone-500 transition hover:bg-stone-200/80 hover:text-stone-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="h-4 w-4" aria-hidden="true">
                <path d="M11.9997 10.5865L16.9495 5.63672L18.3637 7.05093L13.4139 12.0007L18.3637 16.9504L16.9495 18.3646L11.9997 13.4149L7.04996 18.3646L5.63574 16.9504L10.5855 12.0007L5.63574 7.05093L7.04996 5.63672L11.9997 10.5865Z" />
              </svg>
            </button>
          </div>
          </Show>
        </div>

        {/* Crisp understated dual-comet rainbow sweeping border directly along the shell perimeter */}
        <Show when={fxMounted()}>
          <div
            aria-hidden="true"
            class={[
              'pointer-events-none absolute inset-0 transition-opacity',
              fxVisible()
                ? 'duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] opacity-82 dark:opacity-90'
                : 'duration-[850ms] ease-[cubic-bezier(0.33,0,0.2,1)] opacity-0',
            ]}
          >
            <div class="wr-rainbow-sweep absolute inset-0" />
          </div>
        </Show>
      </div>
    </div>
  );
}
