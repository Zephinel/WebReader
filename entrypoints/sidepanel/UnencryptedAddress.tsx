/** Lines of the article on the left: [y offset, width], title first. */
const PAGE_LINES = [
  [24, 36],
  [36, 56],
  [43, 48],
  [55, 56],
  [62, 56],
  [69, 34],
  [81, 56],
  [88, 42],
] as const;

/** `http://` carries the text in the open and is stopped; `https://` carries it locked and arrives (D-21). */
export function UnencryptedAddress(props: { text: string }) {
  return (
    <div role="status" class="space-y-2.5 rounded-lg bg-stone-100/75 p-3 dark:bg-zinc-950/60">
      <svg viewBox="0 0 288 110" fill="none" class="mx-auto w-full max-w-72" aria-hidden="true">
        {/* The article, with the paragraph that is about to be sent */}
        <rect x="0.5" y="8.5" width="75" height="95" rx="8" class="fill-white stroke-stone-300 dark:fill-zinc-900 dark:stroke-zinc-700" />
        <rect x="5" y="50" width="66" height="28" rx="4" class="fill-amber-500/20" />
        {PAGE_LINES.map(([y, width], i) => (
          <rect
            x="10"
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

        {/* The other computer */}
        <rect x="212.5" y="18.5" width="75" height="60" rx="8" class="fill-white stroke-stone-300 dark:fill-zinc-900 dark:stroke-zinc-700" />
        <path d="M244 79V93M256 79V93M234 93.5H266" stroke-width="1.5" stroke-linecap="round" class="stroke-stone-300 dark:stroke-zinc-700" />
        <path
          d="M236 45V52M243 39V58M250 34V63M257 42V55M264 46V51"
          stroke-width="3"
          stroke-linecap="round"
          class="stroke-stone-300 dark:stroke-zinc-700"
        />

        {/* http: the words can be read on the way, so the path ends */}
        <text x="84" y="19" font-size="9" class="fill-red-600 dark:fill-red-400">http</text>
        <path d="M84 33H98M150 33H164" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="3 4" class="stroke-stone-400 dark:stroke-zinc-500" />
        <g class="fill-stone-700 dark:fill-zinc-200">
          <rect x="104" y="25" width="40" height="3" rx="1.5" />
          <rect x="104" y="32" width="40" height="3" rx="1.5" />
          <rect x="104" y="39" width="24" height="3" rx="1.5" />
        </g>
        <path d="M172 28L182 38M182 28L172 38" stroke-width="2" stroke-linecap="round" class="stroke-red-600 dark:stroke-red-400" />

        {/* https: the same words, locked, reach the computer */}
        <text x="84" y="61" font-size="9" class="fill-emerald-700 dark:fill-emerald-400">https</text>
        <path
          d="M84 76H98M150 76H202M198 72L202.5 76L198 80"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="stroke-emerald-700 dark:stroke-emerald-400"
        />
        <rect x="104" y="65" width="40" height="22" rx="6" class="fill-amber-500 dark:fill-amber-400" />
        <path d="M120.5 75V72.5A3.5 3.5 0 0 1 127.5 72.5V75" stroke-width="1.5" class="stroke-zinc-950" />
        <rect x="118" y="75" width="12" height="8" rx="2" class="fill-zinc-950" />
      </svg>
      <p class="text-xs leading-relaxed text-stone-700 dark:text-zinc-300">{props.text}</p>
    </div>
  );
}
