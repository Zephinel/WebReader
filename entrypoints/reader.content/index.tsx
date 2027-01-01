import { createMemo, createSignal } from 'solid-js';
import { render } from '@solidjs/web';
import { resolveUiLocale } from '../../src/shared/i18n';
import { createEmptySnapshot } from '../../src/shared/state-transitions';
import { DEFAULT_SETTINGS, loadSettings, STORAGE_KEY } from '../../src/shared/storage';
import {
  detectSystemDark,
  resolveTheme,
  subscribeSystemTheme,
  syncToolbarTheme,
} from '../../src/shared/theme';
import type {
  PlaybackSnapshot,
  RuntimeMessage,
  ThemeMode,
  UiLanguageSetting,
  WebReaderSettings,
} from '../../src/shared/types';
import { FloatingPlayer } from '../../src/ui/FloatingPlayer';
import './style.css';

const BLOCK_ATTR = 'data-webreader-block';
const HOST_STYLE_ID = 'webreader-highlight-styles';
const RATES = [0.85, 1.0, 1.25, 1.5, 1.75];

const EMPTY_SNAPSHOT: PlaybackSnapshot = createEmptySnapshot(null);

function ensureHighlightStyles(): void {
  if (document.getElementById(HOST_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = HOST_STYLE_ID;
  style.textContent = `
    [${BLOCK_ATTR}].webreader-readable {
      cursor: pointer;
    }
    [${BLOCK_ATTR}].webreader-readable:hover {
      background-color: rgba(245, 158, 11, 0.08);
    }
    [${BLOCK_ATTR}].webreader-active {
      background-color: rgba(245, 158, 11, 0.2) !important;
      box-shadow: 0 0 0 6px rgba(245, 158, 11, 0.2) !important;
      border-radius: 2px;
    }
  `;
  document.head.appendChild(style);
}

export default defineContentScript({
  matches: ['https://*/*', 'http://*/*'],
  runAt: 'document_idle',
  cssInjectionMode: 'ui',

  async main(ctx) {
    // Only mount the floating entry button in top-level pages, never inside iframes.
    if (window.self !== window.top) return;

    const [snapshot, setSnapshot] = createSignal<PlaybackSnapshot>(EMPTY_SNAPSHOT);
    const [rate, setRate] = createSignal<number>(DEFAULT_SETTINGS.playbackRate);
    const [themeMode, setThemeMode] = createSignal<ThemeMode>(DEFAULT_SETTINGS.theme);
    const [languageSetting, setLanguageSetting] = createSignal<UiLanguageSetting>(
      DEFAULT_SETTINGS.language,
    );
    const [systemDark, setSystemDark] = createSignal<boolean>(detectSystemDark());
    const [expanded, setExpandedSignal] = createSignal<boolean>(false);
    let pageListenersAttached = false;

    const onUserScroll = () => {
      userScrolledAt = Date.now();
    };

    const onDocumentClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      const blockEl = target?.closest?.(`[${BLOCK_ATTR}].webreader-readable`);
      if (!blockEl) return;
      // Don't hijack link clicks inside paragraphs.
      if (target?.closest?.('a, button, input, textarea, select')) return;

      const blockId = blockEl.getAttribute(BLOCK_ATTR);
      if (blockId) {
        chrome.runtime.sendMessage({ type: 'JUMP_TO_BLOCK', blockId } satisfies RuntimeMessage).catch(() => {});
      }
    };

    const setExpanded = (next: boolean) => {
      setExpandedSignal(next);
      if (next && !pageListenersAttached) {
        pageListenersAttached = true;
        window.addEventListener('wheel', onUserScroll, { passive: true });
        document.addEventListener('click', onDocumentClick);
      } else if (!next && pageListenersAttached) {
        pageListenersAttached = false;
        window.removeEventListener('wheel', onUserScroll);
        document.removeEventListener('click', onDocumentClick);
      }
    };

    const resolvedTheme = createMemo(() => resolveTheme(themeMode(), systemDark()));
    const locale = createMemo(() => resolveUiLocale(languageSetting()));

    void loadSettings().then((s) => {
      setRate(s.playbackRate);
      setThemeMode(s.theme);
      setLanguageSetting(s.language);
    });

    const unsubscribeSystemTheme = subscribeSystemTheme((isDark) => {
      setSystemDark(isDark);
      // Only sync toolbar icon on actual OS theme change so normal page loads send zero IPC.
      syncToolbarTheme(resolveTheme(themeMode(), isDark));
    });

    const onStorageChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'local' || !changes[STORAGE_KEY]?.newValue) return;
      const next = changes[STORAGE_KEY].newValue as Partial<WebReaderSettings>;
      if (typeof next.playbackRate === 'number') setRate(next.playbackRate);
      if (next.theme) setThemeMode(next.theme);
      if (next.language) setLanguageSetting(next.language);
    };
    chrome.storage?.onChanged?.addListener(onStorageChanged);

    let lastHighlightedEl: Element | null = null;
    let lastHighlightedBlockId: string | null = null;
    let markedReadableEls: Element[] = [];
    let blockElMap = new Map<string, Element>();
    let pendingStartTimer: ReturnType<typeof setTimeout> | null = null;
    let pendingClearTimer: ReturnType<typeof setTimeout> | null = null;
    let closedAt = 0;
    let closeSeq = 0;
    let userScrolledAt = 0;
    type ExtractWithElementsFn = typeof import('../../src/extractor/dom-extractor').extractReadableDocumentWithElements;
    let extractorLoadPromise: Promise<ExtractWithElementsFn> | null = null;

    const preloadExtractor = (): Promise<ExtractWithElementsFn> => {
      const existing = (globalThis as { __webreaderExtractWithElements?: ExtractWithElementsFn })
        .__webreaderExtractWithElements;
      if (existing) return Promise.resolve(existing);
      if (!extractorLoadPromise) {
        const url = chrome.runtime.getURL('/extractor.js');
        extractorLoadPromise = import(/* @vite-ignore */ url).then(() => {
          const fn = (globalThis as { __webreaderExtractWithElements?: ExtractWithElementsFn })
            .__webreaderExtractWithElements;
          if (!fn) throw new Error('Extractor module did not initialize');
          return fn;
        });
      }
      return extractorLoadPromise;
    };

    const clearHighlights = () => {
      if (lastHighlightedEl) {
        lastHighlightedEl.classList.remove('webreader-active');
        lastHighlightedEl = null;
      }
      lastHighlightedBlockId = null;
      for (const el of markedReadableEls) {
        el.classList.remove('webreader-readable');
      }
      markedReadableEls = [];
      blockElMap.clear();
    };

    const markExtractedElements = (elements: Map<string, Element>) => {
      ensureHighlightStyles();
      clearHighlights();
      const nextEls: Element[] = [];
      for (const el of elements.values()) {
        el.classList.add('webreader-readable');
        nextEls.push(el);
      }
      blockElMap = elements;
      markedReadableEls = nextEls;
    };

    const highlightBlock = (blockId: string | null) => {
      // Never flash/re-scroll when STATE_UPDATED keeps the same active block.
      if (blockId === lastHighlightedBlockId) return;
      if (lastHighlightedEl) {
        lastHighlightedEl.classList.remove('webreader-active');
        lastHighlightedEl = null;
      }
      lastHighlightedBlockId = blockId;
      if (!blockId) return;
      const target =
        blockElMap.get(blockId) ?? document.querySelector(`[${BLOCK_ATTR}="${CSS.escape(blockId)}"]`);
      if (!target) return;
      target.classList.add('webreader-active');
      lastHighlightedEl = target;

      // Respect recent manual wheel scrolling so we never fight the user's scroll.
      if (Date.now() - userScrolledAt > 4_000) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };

    const ui = await createShadowRootUi(ctx, {
      name: 'webreader-floating-player',
      position: 'overlay',
      anchor: 'body',
      onMount(container) {
        const mountNode = document.createElement('div');
        container.append(mountNode);

        return render(
          () => (
            <FloatingPlayer
              expanded={expanded()}
              snapshot={snapshot()}
              rate={rate()}
              theme={resolvedTheme()}
              locale={locale()}
              onFabHover={() => {
                // Pre-compile Defuddle module on hover (reads zero page DOM) so first click never stutters.
                void preloadExtractor().catch(() => {});
              }}
              onExpandAndRead={() => {
                closedAt = 0;
                if (pendingClearTimer !== null) {
                  clearTimeout(pendingClearTimer);
                  pendingClearTimer = null;
                }
                setExpanded(true);
                setSnapshot((prev) => ({
                  ...prev,
                  status: 'extracting',
                  errorMessage: null,
                }));
                // Start extraction right after the 350ms expand morph completes so Defuddle never drops morph frames.
                if (pendingStartTimer !== null) clearTimeout(pendingStartTimer);
                pendingStartTimer = setTimeout(() => {
                  pendingStartTimer = null;
                  chrome.runtime
                    .sendMessage({ type: 'START_READING' } satisfies RuntimeMessage)
                    .catch(() => {});
                }, 370);
              }}
              onPlayPause={() => {
                const status = snapshot().status;
                if (status === 'playing' || status === 'loading') {
                  chrome.runtime.sendMessage({ type: 'PAUSE_READING' } satisfies RuntimeMessage).catch(() => {});
                } else if (status === 'paused') {
                  chrome.runtime.sendMessage({ type: 'RESUME_READING' } satisfies RuntimeMessage).catch(() => {});
                } else {
                  chrome.runtime.sendMessage({ type: 'START_READING' } satisfies RuntimeMessage).catch(() => {});
                }
              }}
              onStop={() => {
                closeSeq += 1;
                if (pendingStartTimer !== null) {
                  clearTimeout(pendingStartTimer);
                  pendingStartTimer = null;
                }
                setSnapshot((prev) => ({
                  ...prev,
                  status: 'idle',
                  currentBlockId: null,
                  notice: null,
                  noticeMessage: null,
                  errorMessage: null,
                }));
                clearHighlights();
                chrome.runtime.sendMessage({ type: 'STOP_READING' } satisfies RuntimeMessage).catch(() => {});
              }}
              onStep={(delta) => {
                chrome.runtime.sendMessage({ type: 'STEP_PARAGRAPH', delta } satisfies RuntimeMessage).catch(() => {});
              }}
              onCycleRate={() => {
                const idx = RATES.indexOf(rate());
                const nextRate = RATES[(idx + 1) % RATES.length] ?? 1.0;
                setRate(nextRate);
                chrome.runtime
                  .sendMessage({ type: 'SET_PLAYBACK_RATE', rate: nextRate } satisfies RuntimeMessage)
                  .catch(() => {});
              }}
              onOpenSidePanel={() => {
                chrome.runtime
                  .sendMessage({ type: 'OPEN_SIDEPANEL' } satisfies RuntimeMessage)
                  .then((res: { ok?: boolean; error?: string } | undefined) => {
                    if (res && !res.ok && res.error) {
                      setSnapshot((prev) => ({ ...prev, errorMessage: res.error ?? null }));
                    }
                  })
                  .catch((err) => {
                    setSnapshot((prev) => ({
                      ...prev,
                      errorMessage: err instanceof Error ? err.message : String(err),
                    }));
                  });
              }}
              onClose={() => {
                closedAt = Date.now();
                closeSeq += 1;
                if (pendingStartTimer !== null) {
                  clearTimeout(pendingStartTimer);
                  pendingStartTimer = null;
                }
                setExpanded(false);
                setSnapshot((prev) => ({
                  ...prev,
                  status: 'idle',
                  currentBlockId: null,
                  notice: null,
                  noticeMessage: null,
                  errorMessage: null,
                }));
                chrome.runtime.sendMessage({ type: 'STOP_READING' } satisfies RuntimeMessage).catch(() => {});
                // Defer DOM class removal until after the 360ms morph collapse finishes so page style recalc never stutters.
                if (pendingClearTimer !== null) clearTimeout(pendingClearTimer);
                pendingClearTimer = setTimeout(() => {
                  pendingClearTimer = null;
                  clearHighlights();
                }, 380);
              }}
            />
          ),
          mountNode,
        );
      },
      onRemove(dispose) {
        dispose?.();
      },
    });
    ui.mount();

    const onMessage = (
      message: RuntimeMessage | { type: 'PING_READER' },
      _sender: chrome.runtime.MessageSender,
      sendResponse: (response?: unknown) => void,
    ) => {
      if (message.type === 'PING_READER') {
        sendResponse({ ok: true });
        return false;
      }

      if (message.type === 'EXTRACT_PAGE') {
        const seqAtStart = closeSeq;
        // Reuse preloaded standalone extractor bundle when hovered, or load on demand.
        void preloadExtractor()
          .then((extractWithElements) => {
            if (seqAtStart !== closeSeq) {
              sendResponse({ ok: false, aborted: true });
              return;
            }
            const { document: doc, elements } = extractWithElements(
              document,
              window.location.href,
              locale(),
            );
            if (seqAtStart !== closeSeq) {
              sendResponse({ ok: false, aborted: true });
              return;
            }
            markExtractedElements(elements);
            setExpanded(true);
            sendResponse({ ok: true, document: doc });
          })
          .catch((err) => {
            sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
          });
        return true;
      }

      if (message.type === 'STATE_UPDATED') {
        // Ignore non-idle updates arriving immediately after an explicit close click
        // (e.g. an in-flight IPC message already queued before STOP_READING processed).
        if (
          closedAt > 0 &&
          Date.now() - closedAt < 900 &&
          message.snapshot.status !== 'idle' &&
          message.snapshot.status !== 'extracting'
        ) {
          return false;
        }
        setSnapshot(message.snapshot);
        if (message.snapshot.status !== 'idle') {
          closedAt = 0;
          setExpanded(true);
        }
        highlightBlock(message.snapshot.currentBlockId);
        return false;
      }

      return false;
    };

    chrome.runtime.onMessage.addListener(onMessage);

    ctx.onInvalidated(() => {
      if (pendingStartTimer !== null) clearTimeout(pendingStartTimer);
      if (pendingClearTimer !== null) clearTimeout(pendingClearTimer);
      unsubscribeSystemTheme();
      chrome.storage?.onChanged?.removeListener(onStorageChanged);
      chrome.runtime.onMessage.removeListener(onMessage);
      window.removeEventListener('wheel', onUserScroll);
      document.removeEventListener('click', onDocumentClick);
      clearHighlights();
      ui.remove();
    });
  },
});
