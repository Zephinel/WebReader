import { createSignal } from 'solid-js';
import { render } from '@solidjs/web';
import { createEmptySnapshot } from '../../src/shared/state-transitions';
import { DEFAULT_SETTINGS } from '../../src/shared/storage';
import type { PlaybackSnapshot, RuntimeMessage } from '../../src/shared/types';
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
      background-color: rgba(245, 158, 11, 0.16) !important;
      box-shadow: -3px 0 0 0 #f59e0b;
      border-radius: 4px;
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
    const [expanded, setExpanded] = createSignal<boolean>(false);

    let lastHighlightedEl: Element | null = null;
    let lastHighlightedBlockId: string | null = null;
    let markedReadableEls: Element[] = [];
    let blockElMap = new Map<string, Element>();
    let pendingStartTimer: ReturnType<typeof setTimeout> | null = null;
    let pendingClearTimer: ReturnType<typeof setTimeout> | null = null;
    let closedAt = 0;
    let userScrolledAt = 0;

    const onUserScroll = () => {
      userScrolledAt = Date.now();
    };
    window.addEventListener('wheel', onUserScroll, { passive: true });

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

    const markExtractedBlocks = (blockIds: string[]) => {
      ensureHighlightStyles();
      clearHighlights();
      // Single DOM pass instead of N separate querySelector() scans across large pages.
      const idSet = new Set(blockIds);
      const nextMap = new Map<string, Element>();
      const nextEls: Element[] = [];
      const tagged = document.querySelectorAll(`[${BLOCK_ATTR}]`);
      for (const el of tagged) {
        const id = el.getAttribute(BLOCK_ATTR);
        if (id && idSet.has(id)) {
          nextMap.set(id, el);
          nextEls.push(el);
        }
      }
      for (const el of nextEls) {
        el.classList.add('webreader-readable');
      }
      blockElMap = nextMap;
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

    const onDocumentClick = (event: MouseEvent) => {
      if (!expanded()) return;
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
    document.addEventListener('click', onDocumentClick);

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
                // Let the 220ms GPU expand animation finish before running Defuddle DOM cloning on the page thread.
                if (pendingStartTimer !== null) clearTimeout(pendingStartTimer);
                pendingStartTimer = setTimeout(() => {
                  pendingStartTimer = null;
                  chrome.runtime
                    .sendMessage({ type: 'START_READING' } satisfies RuntimeMessage)
                    .catch(() => {});
                }, 220);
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
                if (pendingStartTimer !== null) {
                  clearTimeout(pendingStartTimer);
                  pendingStartTimer = null;
                }
                setExpanded(false);
                chrome.runtime.sendMessage({ type: 'STOP_READING' } satisfies RuntimeMessage).catch(() => {});
                // Defer DOM class removal until after the 250ms GPU collapse animation finishes so page style recalc never stutters the animation.
                if (pendingClearTimer !== null) clearTimeout(pendingClearTimer);
                pendingClearTimer = setTimeout(() => {
                  pendingClearTimer = null;
                  clearHighlights();
                }, 260);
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
        // Lazy-load Defuddle extractor only when the user actually triggers reading.
        void import('../../src/extractor/dom-extractor')
          .then(({ extractReadableDocument }) => {
            const doc = extractReadableDocument(document, window.location.href);
            markExtractedBlocks(doc.blocks.map((b) => b.id));
            setExpanded(true);
            sendResponse({ ok: true, document: doc });
          })
          .catch((err) => {
            sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
          });
        return true;
      }

      if (message.type === 'STATE_UPDATED') {
        setSnapshot(message.snapshot);
        if (message.snapshot.status !== 'idle' && Date.now() - closedAt > 600) {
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
      chrome.runtime.onMessage.removeListener(onMessage);
      window.removeEventListener('wheel', onUserScroll);
      document.removeEventListener('click', onDocumentClick);
      clearHighlights();
      ui.remove();
    });
  },
});
