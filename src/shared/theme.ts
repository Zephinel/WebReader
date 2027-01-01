import type { ResolvedTheme, RuntimeMessage, ThemeMode } from './types';

export const ICON_PATHS_BY_THEME: Record<ResolvedTheme, Record<number, string>> = {
  dark: {
    16: 'icon/16.png',
    32: 'icon/32.png',
    48: 'icon/48.png',
    128: 'icon/128.png',
  },
  light: {
    16: 'icon/light/16.png',
    32: 'icon/light/32.png',
    48: 'icon/light/48.png',
    128: 'icon/light/128.png',
  },
};

/**
 * Returns the extension asset URL for the icon variant matching `resolved` theme.
 */
export function getExtensionIconSrc(
  resolved: ResolvedTheme,
  size: 16 | 32 | 48 | 128 = 128,
): string {
  return resolved === 'light' ? `/icon/light/${size}.png` : `/icon/${size}.png`;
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
 * Applies the resolved theme to a document's root element and favicon so Tailwind `dark:` variants,
 * native scrollbars, form controls, and tab icons stay in sync.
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

  const favicon = doc.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (favicon) {
    favicon.href = getExtensionIconSrc(resolved, 32);
  }
}

let lastSyncedToolbarTheme: ResolvedTheme | null = null;

/**
 * Reports the resolved theme from a Window context (Side Panel or Content Script) to the
 * Background Service Worker so the Chrome toolbar extension icon updates dynamically.
 * Deduplicates consecutive calls with the same resolved theme to avoid redundant IPC.
 */
export function syncToolbarTheme(resolved: ResolvedTheme): void {
  if (lastSyncedToolbarTheme === resolved) return;
  lastSyncedToolbarTheme = resolved;
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
  chrome.runtime
    .sendMessage({ type: 'SYNC_RESOLVED_THEME', theme: resolved } satisfies RuntimeMessage)
    .catch(() => {});
}
