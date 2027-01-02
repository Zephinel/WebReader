/** Says what is sent and to whom, and waits for the user to agree before anything is sent (D-20). */
export function SendAgreement(props: { text: string; action: string; onAgree: () => void }) {
  return (
    <div class="flex items-center gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 py-2 pr-2 pl-3">
      <p class="min-w-0 flex-1 text-xs leading-relaxed text-stone-800 dark:text-zinc-200">
        {props.text}
      </p>
      <button
        type="button"
        onClick={props.onAgree}
        class="h-8 shrink-0 rounded-lg bg-amber-500 px-3 text-xs font-medium text-zinc-950 hover:bg-amber-400"
      >
        {props.action}
      </button>
    </div>
  );
}
