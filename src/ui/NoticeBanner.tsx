import { createEffect, createSignal, Show } from 'solid-js';
import { getMessages } from '../shared/i18n';
import type { ActiveNotice, UiLocale } from '../shared/types';

export interface NoticeBannerProps {
  notice: ActiveNotice | null;
  errorMessage: string | null;
  variant?: 'bar' | 'pill';
  locale?: UiLocale;
}

/**
 * Unified transient/progress status banner shared by Side Panel and Floating Mini Player.
 * Automatically dismisses notices when `expiresAt` elapses and renders a live progress bar
 * during background model downloads.
 */
export function NoticeBanner(props: NoticeBannerProps) {
  const [expired, setExpired] = createSignal(false);
  const [dismissedKey, setDismissedKey] = createSignal<string | null>(null);

  const m = () => getMessages(props.locale ?? 'zh');

  const noticeKey = () => {
    if (props.errorMessage) return `err:${props.errorMessage}`;
    if (!props.notice) return null;
    return `${props.notice.kind}:${props.notice.text}:${props.notice.expiresAt ?? ''}`;
  };

  createEffect(
    () => [props.notice?.expiresAt, props.notice?.text, props.errorMessage] as const,
    ([expiresAt]) => {
      setExpired(false);
      if (!expiresAt) return;
      const remaining = expiresAt - Date.now();
      if (remaining <= 0) {
        setExpired(true);
        return;
      }
      const timer = setTimeout(() => setExpired(true), remaining);
      return () => clearTimeout(timer);
    },
  );

  const visible = () => {
    const key = noticeKey();
    if (!key) return false;
    if (dismissedKey() === key) return false;
    if (!props.errorMessage && expired()) return false;
    return true;
  };

  const kind = () => (props.errorMessage ? 'error' : (props.notice?.kind ?? 'info'));
  const text = () => props.errorMessage || props.notice?.text || '';
  const progressPct = () => {
    const p = props.notice?.progress;
    return typeof p === 'number' ? Math.max(3, Math.min(100, Math.round(p * 100))) : null;
  };

  const isPill = () => props.variant === 'pill';

  return (
    <Show when={visible()}>
      <div
        class={[
          'text-xs transition-all',
          {
            'rounded-xl border px-3 py-2 shadow-lg backdrop-blur-md': isPill(),
            'border-b px-4 py-2': !isPill(),
            'border-red-300 bg-red-50/95 text-red-900 dark:border-red-500/45 dark:bg-red-950/90 dark:text-red-100':
              kind() === 'error',
            'border-emerald-300 bg-emerald-50/95 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/85 dark:text-emerald-100':
              kind() === 'success',
            'border-sky-300 bg-sky-50/95 text-sky-900 dark:border-sky-500/40 dark:bg-sky-950/85 dark:text-sky-100':
              kind() === 'info',
            'border-amber-300 bg-amber-50/96 text-amber-950 dark:border-amber-500/40 dark:bg-zinc-900/95 dark:text-amber-200':
              kind() === 'progress' || kind() === 'warning',
          },
        ]}
      >
        <div class="flex items-start justify-between gap-2">
          <div class="flex items-center gap-1.5 leading-snug">
            <span
              class={[
                'h-1.5 w-1.5 shrink-0 rounded-full',
                {
                  'bg-red-500 dark:bg-red-400': kind() === 'error',
                  'bg-emerald-500 dark:bg-emerald-400': kind() === 'success',
                  'animate-pulse bg-sky-500 dark:bg-sky-400': kind() === 'info',
                  'animate-pulse bg-amber-500 dark:bg-amber-400': kind() === 'progress',
                  'bg-amber-500 dark:bg-amber-400': kind() === 'warning',
                },
              ]}
            />
            <span>{text()}</span>
          </div>
          <Show when={kind() === 'warning' || kind() === 'error'}>
            <button
              type="button"
              title={m().common.closeNotice}
              onClick={() => setDismissedKey(noticeKey())}
              class="shrink-0 rounded px-1 text-[11px] opacity-70 hover:opacity-100"
            >
              ×
            </button>
          </Show>
        </div>

        <Show when={kind() === 'progress' && progressPct() !== null}>
          <div class="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-amber-200/80 dark:bg-zinc-800">
            <div
              class="h-full bg-amber-500 transition-all duration-150 dark:bg-amber-400"
              style={{ width: `${progressPct()}%` }}
            />
          </div>
        </Show>
      </div>
    </Show>
  );
}
