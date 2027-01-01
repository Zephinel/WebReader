import { createSignal, For, onCleanup, Show } from 'solid-js';

export interface ModelInfoContent {
  title: string;
  tag?: string;
  summary: string;
  highlights: ReadonlyArray<string>;
}

export interface InfoTooltipProps {
  info: ModelInfoContent;
  ariaLabel?: string;
}

const TOOLTIP_WIDTH = 248;
const VIEWPORT_PADDING = 10;

/**
 * Custom-styled hover/focus info popover with viewport clamping so tooltips
 * never clip inside narrow Chrome Side Panels or scrollable containers.
 */
export function InfoTooltip(props: InfoTooltipProps) {
  const [open, setOpen] = createSignal(false);
  const [coords, setCoords] = createSignal<{ left: number; top: number; placeAbove: boolean }>({
    left: VIEWPORT_PADDING,
    top: 0,
    placeAbove: false,
  });

  let triggerRef: HTMLButtonElement | undefined;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;

  const cancelClose = () => {
    if (closeTimer !== null) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
  };

  const updatePosition = () => {
    if (!triggerRef || typeof window === 'undefined') return;
    const rect = triggerRef.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(TOOLTIP_WIDTH, vw - VIEWPORT_PADDING * 2);

    const idealLeft = rect.left + rect.width / 2 - width / 2;
    const left = Math.max(VIEWPORT_PADDING, Math.min(idealLeft, vw - width - VIEWPORT_PADDING));
    const spaceBelow = vh - rect.bottom;
    const placeAbove = spaceBelow < 165 && rect.top > 155;
    const top = placeAbove ? rect.top - 8 : rect.bottom + 8;

    setCoords({ left, top, placeAbove });
  };

  const show = () => {
    cancelClose();
    updatePosition();
    setOpen(true);
  };

  const scheduleHide = () => {
    cancelClose();
    closeTimer = setTimeout(() => {
      closeTimer = null;
      setOpen(false);
    }, 90);
  };

  onCleanup(() => cancelClose());

  return (
    <span class="relative inline-flex items-center">
      <button
        ref={triggerRef}
        type="button"
        aria-label={props.ariaLabel ?? props.info.title}
        aria-expanded={open() ? 'true' : 'false'}
        onMouseEnter={show}
        onMouseLeave={scheduleHide}
        onFocus={show}
        onBlur={scheduleHide}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            setOpen(false);
          }
        }}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          if (open()) {
            setOpen(false);
          } else {
            show();
          }
        }}
        class="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-stone-400 transition hover:bg-stone-200/80 hover:text-stone-700 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-500 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="currentColor"
          class="h-3.5 w-3.5"
          aria-hidden="true"
        >
          <path d="M12 22C6.47715 22 2 17.5228 2 12C2 6.47715 6.47715 2 12 2C17.5228 2 22 6.47715 22 12C22 17.5228 17.5228 22 12 22ZM12 20C16.4183 20 20 16.4183 20 12C20 7.58172 16.4183 4 12 4C7.58172 4 4 7.58172 4 12C4 16.4183 7.58172 20 12 20ZM11 7H13V9H11V7ZM11 11H13V17H11V11Z" />
        </svg>
      </button>

      <Show when={open()}>
        <div
          role="tooltip"
          onMouseEnter={cancelClose}
          onMouseLeave={scheduleHide}
          onClick={(e) => e.stopPropagation()}
          style={{
            left: `${coords().left}px`,
            top: `${coords().top}px`,
            width: `min(${TOOLTIP_WIDTH}px, calc(100vw - ${VIEWPORT_PADDING * 2}px))`,
            transform: coords().placeAbove ? 'translateY(-100%)' : undefined,
          }}
          class="wr-tooltip-enter fixed z-[90] rounded-xl border border-stone-200/95 bg-white/98 p-3 text-left shadow-[0_12px_32px_rgba(28,25,23,0.16)] backdrop-blur-md dark:border-zinc-700/90 dark:bg-zinc-900/98 dark:shadow-[0_14px_36px_rgba(0,0,0,0.55)]"
        >
          <div class="flex items-start justify-between gap-2">
            <span class="text-[11px] font-semibold leading-snug text-stone-900 dark:text-zinc-100">
              {props.info.title}
            </span>
            <Show when={props.info.tag}>
              <span class="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-medium text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                {props.info.tag}
              </span>
            </Show>
          </div>
          <p class="mt-1 text-[11px] leading-relaxed text-stone-600 dark:text-zinc-300">
            {props.info.summary}
          </p>
          <Show when={props.info.highlights.length > 0}>
            <ul class="mt-2 space-y-1 border-t border-stone-100 pt-2 text-[10px] leading-snug text-stone-600 dark:border-zinc-800 dark:text-zinc-400">
              <For each={props.info.highlights}>
                {(item) => (
                  <li class="flex items-start gap-1.5">
                    <span class="mt-1 h-1 w-1 shrink-0 rounded-full bg-amber-500 dark:bg-amber-400" />
                    <span>{item}</span>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </div>
      </Show>
    </span>
  );
}
