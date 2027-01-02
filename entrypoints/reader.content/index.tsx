import { createMemo, createSignal } from 'solid-js';
import { render } from '@solidjs/web';
import { resolveUiLocale } from '../../src/shared/i18n';
import { createEmptySnapshot } from '../../src/shared/state-transitions';
import { DEFAULT_SETTINGS, loadSettings, STORAGE_KEY } from '../../src/shared/storage';
import {
  detectSystemDark,
  resolveTheme,
  subscribeSystemTheme,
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

function ensureHighlightStyles(targetDoc: Document = document): void {
  if (targetDoc.getElementById(HOST_STYLE_ID)) return;
  const style = targetDoc.createElement('style');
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
  (targetDoc.head ?? targetDoc.documentElement)?.appendChild(style);
}

function isExtensionContextValid(): boolean {
  try {
    return typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id);
  } catch {
    return false;
  }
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
    let contentDocs = new Set<Document>([document]);
    const attachedDocs = new Set<Document>();
    let tornDown = false;
    let uiHandle: { remove: () => void } | null = null;
    let messageListener:
      | ((
          message: RuntimeMessage | { type: 'PING_READER' },
          sender: chrome.runtime.MessageSender,
          sendResponse: (response?: unknown) => void,
        ) => boolean)
      | null = null;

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
        void sendRuntimeMessage({ type: 'JUMP_TO_BLOCK', blockId });
      }
    };

    const detachPageListeners = (targetDoc: Document) => {
      try {
        targetDoc.defaultView?.removeEventListener('wheel', onUserScroll);
        targetDoc.removeEventListener('click', onDocumentClick);
      } catch {
        // Ignore errors from detached or navigated same-origin iframes.
      }
      attachedDocs.delete(targetDoc);
    };

    const syncPageListeners = (isExpanded: boolean) => {
      if (!isExpanded) {
        for (const targetDoc of Array.from(attachedDocs)) {
          detachPageListeners(targetDoc);
        }
        return;
      }
      for (const targetDoc of Array.from(attachedDocs)) {
        if (!contentDocs.has(targetDoc)) {
          detachPageListeners(targetDoc);
        }
      }
      for (const targetDoc of contentDocs) {
        if (attachedDocs.has(targetDoc)) continue;
        try {
          targetDoc.defaultView?.addEventListener('wheel', onUserScroll, { passive: true });
          targetDoc.addEventListener('click', onDocumentClick);
          attachedDocs.add(targetDoc);
        } catch {
          // Ignore errors from detached or cross-origin iframes.
        }
      }
    };

    const setExpanded = (next: boolean) => {
      setExpandedSignal(next);
      syncPageListeners(next);
    };

    const resolvedTheme = createMemo(() => resolveTheme(themeMode(), systemDark()));
    const locale = createMemo(() => resolveUiLocale(languageSetting()));

    void loadSettings()
      .then((s) => {
        if (tornDown) return;
        setRate(s.playbackRate);
        setThemeMode(s.theme);
        setLanguageSetting(s.language);
      })
      .catch(() => {});

    const unsubscribeSystemTheme = subscribeSystemTheme((isDark) => {
      if (!isExtensionContextValid()) {
        teardown();
        return;
      }
      setSystemDark(isDark);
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
    if (isExtensionContextValid()) {
      try {
        chrome.storage?.onChanged?.addListener(onStorageChanged);
      } catch {
        // Ignore if extension context invalidated during startup.
      }
    }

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
    let extractorLoadPromise: Promise<ExtractWithElementsFn | null> | null = null;

    const sendRuntimeMessage = <T = unknown>(message: RuntimeMessage): Promise<T | undefined> => {
      if (!isExtensionContextValid()) {
        teardown();
        return Promise.resolve(undefined);
      }
      try {
        return Promise.resolve(chrome.runtime.sendMessage(message) as Promise<T>).catch((err) => {
          if (!isExtensionContextValid()) {
            teardown();
            return undefined;
          }
          if (err instanceof Error && /context invalidated/i.test(err.message)) {
            teardown();
          }
          return undefined;
        });
      } catch {
        teardown();
        return Promise.resolve(undefined);
      }
    };

    const preloadExtractor = async (): Promise<ExtractWithElementsFn | null> => {
      const existing = (globalThis as { __webreaderExtractWithElements?: ExtractWithElementsFn })
        .__webreaderExtractWithElements;
      if (existing) return existing;
      if (!isExtensionContextValid()) {
        teardown();
        return null;
      }
      if (!extractorLoadPromise) {
        let url: string;
        try {
          url = chrome.runtime.getURL('/extractor.js');
        } catch {
          teardown();
          return null;
        }
        extractorLoadPromise = import(/* @vite-ignore */ url)
          .then(() => {
            const fn = (globalThis as { __webreaderExtractWithElements?: ExtractWithElementsFn })
              .__webreaderExtractWithElements;
            if (!fn) throw new Error('Extractor module did not initialize');
            return fn;
          })
          .catch((err) => {
            extractorLoadPromise = null;
            if (!isExtensionContextValid()) {
              teardown();
              return null;
            }
            throw err;
          });
      }
      return extractorLoadPromise;
    };

    const clearHighlights = () => {
      if (lastHighlightedEl) {
        try {
          lastHighlightedEl.classList.remove('webreader-active');
        } catch {
          // Ignore detached iframe elements.
        }
        lastHighlightedEl = null;
      }
      lastHighlightedBlockId = null;
      for (const el of markedReadableEls) {
        try {
          el.classList.remove('webreader-readable');
        } catch {
          // Ignore detached iframe elements.
        }
      }
      markedReadableEls = [];
      blockElMap.clear();
      contentDocs = new Set<Document>([document]);
      syncPageListeners(expanded());
    };

    const markExtractedElements = (elements: Map<string, Element>) => {
      clearHighlights();
      const nextEls: Element[] = [];
      const nextDocs = new Set<Document>([document]);
      for (const el of elements.values()) {
        try {
          const ownerDoc = el.ownerDocument ?? document;
          nextDocs.add(ownerDoc);
          ensureHighlightStyles(ownerDoc);
          el.classList.add('webreader-readable');
          nextEls.push(el);
        } catch {
          // Ignore detached elements.
        }
      }
      blockElMap = elements;
      markedReadableEls = nextEls;
      contentDocs = nextDocs;
      syncPageListeners(expanded());
    };

    const highlightBlock = (blockId: string | null) => {
      // Never flash/re-scroll when STATE_UPDATED keeps the same active block.
      if (blockId === lastHighlightedBlockId) return;
      if (lastHighlightedEl) {
        try {
          lastHighlightedEl.classList.remove('webreader-active');
        } catch {
          // Ignore detached elements.
        }
        lastHighlightedEl = null;
      }
      lastHighlightedBlockId = blockId;
      if (!blockId) return;
      let target: Element | null = blockElMap.get(blockId) ?? null;
      if (!target) {
        const selector = `[${BLOCK_ATTR}="${CSS.escape(blockId)}"]`;
        for (const targetDoc of contentDocs) {
          try {
            target = targetDoc.querySelector(selector);
            if (target) break;
          } catch {
            // Ignore detached or navigated iframe documents.
          }
        }
      }
      if (!target) return;
      target.classList.add('webreader-active');
      lastHighlightedEl = target;

      // Respect recent manual wheel scrolling so we never fight the user's scroll.
      if (Date.now() - userScrolledAt > 4_000) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };

    const teardown = () => {
      if (tornDown) return;
      tornDown = true;
      if (pendingStartTimer !== null) {
        clearTimeout(pendingStartTimer);
        pendingStartTimer = null;
      }
      if (pendingClearTimer !== null) {
        clearTimeout(pendingClearTimer);
        pendingClearTimer = null;
      }
      unsubscribeSystemTheme();
      try {
        chrome.storage?.onChanged?.removeListener(onStorageChanged);
      } catch {
        // Ignore invalidated extension context.
      }
      try {
        if (messageListener) {
          chrome.runtime?.onMessage?.removeListener(messageListener);
        }
      } catch {
        // Ignore invalidated extension context.
      }
      syncPageListeners(false);
      clearHighlights();
      uiHandle?.remove();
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
                if (!isExtensionContextValid()) {
                  teardown();
                  return;
                }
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
                  void sendRuntimeMessage({ type: 'START_READING' });
                }, 370);
              }}
              onPlayPause={() => {
                const status = snapshot().status;
                if (status === 'playing' || status === 'loading') {
                  void sendRuntimeMessage({ type: 'PAUSE_READING' });
                } else if (status === 'paused') {
                  void sendRuntimeMessage({ type: 'RESUME_READING' });
                } else {
                  void sendRuntimeMessage({ type: 'START_READING' });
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
                void sendRuntimeMessage({ type: 'STOP_READING' });
              }}
              onStep={(delta) => {
                void sendRuntimeMessage({ type: 'STEP_PARAGRAPH', delta });
              }}
              onCycleRate={() => {
                const idx = RATES.indexOf(rate());
                const nextRate = RATES[(idx + 1) % RATES.length] ?? 1.0;
                setRate(nextRate);
                void sendRuntimeMessage({ type: 'SET_PLAYBACK_RATE', rate: nextRate });
              }}
              onOpenSidePanel={() => {
                void sendRuntimeMessage<{ ok?: boolean; error?: string }>({
                  type: 'OPEN_SIDEPANEL',
                }).then((res) => {
                  if (res && !res.ok && res.error) {
                    setSnapshot((prev) => ({ ...prev, errorMessage: res.error ?? null }));
                  }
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
                void sendRuntimeMessage({ type: 'STOP_READING' });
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
    uiHandle = ui;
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
            if (!extractWithElements || seqAtStart !== closeSeq) {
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

    messageListener = onMessage;
    if (isExtensionContextValid()) {
      try {
        chrome.runtime.onMessage.addListener(onMessage);
      } catch {
        teardown();
        return;
      }
    } else {
      teardown();
      return;
    }

    ctx.onInvalidated(teardown);
  },
});
