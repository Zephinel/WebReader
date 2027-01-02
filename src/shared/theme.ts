import type { ResolvedTheme, ThemeMode } from './types';

/**
 * Returns the extension asset URL for the requested icon size.
 * All surfaces share one unified icon palette (`128` full artwork; `16`/`32`/`48`
 * optically simplified, centered silhouettes) across both light and dark themes.
 */
export function getExtensionIconSrc(
  _resolved: ResolvedTheme = 'dark',
  size: 16 | 32 | 48 | 128 = 128,
): string {
  return `/icon/${size}.png`;
}

/**
 * Detects whether the host OS/browser currently prefers a dark color scheme.
 */
export function detectSystemDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/**
 * Resolves a user `ThemeMode` (`'system' | 'light' | 'dark'`) into a concrete `'light' | 'dark'` theme.
 */
export function resolveTheme(
  mode: ThemeMode | undefined,
  systemDark: boolean = detectSystemDark(),
): ResolvedTheme {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';
  return systemDark ? 'dark' : 'light';
}

/**
 * Subscribes to live OS/browser `prefers-color-scheme` changes and returns an unsubscribe callback.
 */
export function subscribeSystemTheme(onChange: (isDark: boolean) => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const listener = (event: MediaQueryListEvent) => onChange(event.matches);
  mq.addEventListener('change', listener);
  return () => mq.removeEventListener('change', listener);
}

/**
 * Applies the resolved theme to a document's root element so Tailwind `dark:` variants,
 * native scrollbars, and form controls stay in sync.
 */
export function applyDocumentTheme(
  resolved: ResolvedTheme,
  doc: Document | undefined = typeof document !== 'undefined' ? document : undefined,
): void {
  if (!doc?.documentElement) return;
  const root = doc.documentElement;
  root.dataset.theme = resolved;
  root.classList.toggle('dark', resolved === 'dark');
  root.style.colorScheme = resolved;
}
