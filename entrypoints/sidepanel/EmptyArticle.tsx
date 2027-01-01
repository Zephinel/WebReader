/** The same article lines are drawn in the web page and in the panel: [y offset, width], title first. */
const PAGE_LINES = [
  [40, 36],
  [54, 48],
  [61, 42],
  [75, 48],
  [82, 48],
  [89, 30],
  [103, 48],
  [110, 38],
] as const;

const PANEL_LINES = [
  [30, 68],
  [48, 92],
  [57, 80],
  [75, 64],
  [84, 64],
  [93, 42],
  [111, 92],
  [120, 72],
] as const;

/** Empty Article tab: a page with menus and ads becomes a clean article with one paragraph being read. */
export function EmptyArticle(props: { text: string }) {
  return (
    <div class="flex min-h-full flex-col items-center justify-center gap-6">
      <svg
        viewBox="0 0 288 144"
        fill="none"
        class="w-full max-w-72"
        aria-hidden="true"
      >
        {/* Web page: menu on the left, ads on the right */}
        <rect x="0.5" y="8.5" width="127" height="127" rx="8" class="fill-white stroke-stone-300 dark:fill-zinc-900 dark:stroke-zinc-700" />
        <path d="M1 26.5H127" class="stroke-stone-200 dark:stroke-zinc-800" />
        <g class="fill-stone-300 dark:fill-zinc-700">
          <circle cx="11" cy="17.5" r="2" />
          <circle cx="18" cy="17.5" r="2" />
          <circle cx="25" cy="17.5" r="2" />
        </g>
        <g class="fill-stone-200 dark:fill-zinc-800">
          <rect x="10" y="40" width="16" height="3" rx="1.5" />
          <rect x="10" y="49" width="12" height="3" rx="1.5" />
          <rect x="10" y="58" width="16" height="3" rx="1.5" />
          <rect x="10" y="67" width="10" height="3" rx="1.5" />
          <rect x="94" y="40" width="24" height="32" rx="3" />
          <rect x="94" y="78" width="24" height="32" rx="3" />
        </g>
        {PAGE_LINES.map(([y, width], i) => (
          <rect
            x="36"
            y={y}
            width={width}
            height={i === 0 ? 5 : 3}
            rx="1.5"
            class={i === 0 ? 'fill-stone-500 dark:fill-zinc-400' : 'fill-stone-400 dark:fill-zinc-500'}
          />
        ))}

        <path
          d="M140 72H149M145.5 68L149.5 72L145.5 76"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="stroke-stone-400 dark:stroke-zinc-500"
        />

        {/* Side Panel: only the article, with the current paragraph highlighted */}
        <rect x="160.5" y="8.5" width="127" height="127" rx="8" class="fill-white stroke-stone-300 dark:fill-zinc-900 dark:stroke-zinc-700" />
        <rect x="168" y="68" width="112" height="35" rx="4" class="fill-amber-500/20" />
        {PANEL_LINES.map(([y, width], i) => (
          <rect
            x="176"
            y={y}
            width={width}
            height={i === 0 ? 5 : 3}
            rx="1.5"
            class={
              i === 0
                ? 'fill-stone-500 dark:fill-zinc-400'
                : i >= 3 && i <= 5
                  ? 'fill-stone-700 dark:fill-zinc-200'
                  : 'fill-stone-400 dark:fill-zinc-500'
            }
          />
        ))}
        <path
          d="M254 83V88M258.5 80V91M263 77.5V93.5M267.5 81V90M272 83.5V87.5"
          stroke-width="2.5"
          stroke-linecap="round"
          class="stroke-amber-500 dark:stroke-amber-400"
        />
      </svg>
      <p class="text-center text-[13px] text-stone-600 dark:text-zinc-400">{props.text}</p>
    </div>
  );
}
