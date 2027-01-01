import Defuddle from 'defuddle';
import { pickLocaleText } from '../shared/i18n';
import type { ReadableBlock, ReadableDocument, UiLocale } from '../shared/types';

export const BLOCK_ATTR = 'data-webreader-block';

const LIVE_BLOCK_SELECTOR =
  'h1, h2, h3, h4, h5, h6, p, li, blockquote, pre, table, div[data-tag="paragraph"], div[role="paragraph"], div[data-testid^="paragraph"]';
const NOISE_TAGS = new Set(['NAV', 'HEADER', 'FOOTER', 'ASIDE', 'SCRIPT', 'STYLE', 'NOSCRIPT']);

// Pure video durations (01:12, 01:07:04), bare numbers/counters, or common page widget labels
const DURATION_ONLY_RE = /^\d{1,2}:\d{2}(?::\d{2})?$/;
const COUNTER_ONLY_RE = /^[\d,.\s+%kKwW万亿条人个次赞]+$/;
const UPVOTE_RE = /^\d+\s*(有用|赞|顶|踩|收藏|评论)(\s*\+\s*\d+)?$/i;
const GALLERY_CAPTION_RE = /(概述图|图册|词条图册)\s*[（(]\s*\d+\s*张\s*[)）]$/;
const AUTHOR_BADGE_RE = /(自媒体人|专栏作家|漫评人|影评人|认证作者|百度网友[a-z0-9]+)/i;
const UI_BOILERPLATE_RE =
  /^(中文|英文|English|简体中文|繁體中文|收起|展开|查看更多|查看全部|展开\d+个.*|订阅更新|播报|编辑|讨论|上传视频|分享|分享你的世界.*|点赞|收藏|转发|评论|登录|注册|关注|举报|返回顶部|秒懂TA|秒懂百科|相关星图|词条统计|作品与内容|创作与版权|衍生与跨媒体内容|角色与机体)$/i;
const WIDGET_CLASS_RE =
  /(carousel|swiper|slider|video-?card|miaodong|second-?know|lemma-?nav|catalog|breadcrumb|toolbar|share-?bar|recommend|related|ad-?banner|promo|side-?content|side-?bar|sidebar|right-?col|tashuo|summary-?pic|album-?wrap|lemma-?summary-?pic|star-?map)/i;

function normalizeText(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    // Collapse spurious spaces inserted around inline links between CJK chars/punctuation.
    .replace(
      /([\u4e00-\u9fff\u3000-\u303f\uff00-\uffef])\s+([\u4e00-\u9fff\u3000-\u303f\uff00-\uffef])/g,
      '$1$2',
    )
    .replace(
      /([\u4e00-\u9fff\u3000-\u303f\uff00-\uffef])\s+([\u4e00-\u9fff\u3000-\u303f\uff00-\uffef])/g,
      '$1$2',
    )
    .trim();
}

function compactMatchKey(text: string): string {
  return text.replace(/\s+/g, '');
}

function extractBlockText(el: Element): string {
  if (el.tagName === 'TABLE') {
    const table = el as HTMLTableElement;
    const trList = table.rows && table.rows.length > 0 ? Array.from(table.rows) : Array.from(el.querySelectorAll('tr'));
    const rows: string[] = [];
    for (const tr of trList) {
      const cellList = tr.cells && tr.cells.length > 0 ? Array.from(tr.cells) : Array.from(tr.querySelectorAll('th, td'));
      const cells: string[] = [];
      for (const cell of cellList) {
        const t = normalizeText(cell.textContent ?? '');
        if (t) cells.push(t);
      }
      if (cells.length > 0) rows.push(cells.join(' | '));
    }
    return rows.join('；');
  }
  return normalizeText(el.textContent ?? '');
}

function isInRightSidebarRail(el: Element, viewportWidth: number): boolean {
  if (viewportWidth < 900) return false;
  if (typeof el.getBoundingClientRect !== 'function') return false;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  // Narrow right-hand rail cards (e.g. Baidu Baike TA说 / 概述图 / 词条统计) even with obfuscated CSS classes.
  return rect.left > viewportWidth * 0.58 && rect.width < viewportWidth * 0.36;
}

function isInsideNoise(
  el: Element,
  checkGeometry = false,
  viewportWidth = 0,
  ancestorCache?: WeakMap<Element, boolean>,
): boolean {
  let curr: Element | null = el;
  const visited: Element[] = [];
  let structuralNoise = false;

  while (curr) {
    const cached = ancestorCache?.get(curr);
    if (cached !== undefined) {
      structuralNoise = cached;
      break;
    }
    visited.push(curr);
    if (NOISE_TAGS.has(curr.tagName)) {
      structuralNoise = true;
      break;
    }
    const role = curr.getAttribute('role');
    if (
      role === 'navigation' ||
      role === 'banner' ||
      role === 'contentinfo' ||
      role === 'complementary' ||
      role === 'tablist'
    ) {
      structuralNoise = true;
      break;
    }
    const cls = typeof curr.className === 'string' ? curr.className : '';
    if (cls && WIDGET_CLASS_RE.test(cls)) {
      structuralNoise = true;
      break;
    }
    curr = curr.parentElement;
  }

  if (ancestorCache) {
    for (const node of visited) {
      ancestorCache.set(node, structuralNoise);
    }
  }
  if (structuralNoise) return true;

  // Skip expensive getBoundingClientRect() layout reads when the element sits inside
  // an explicit main article container.
  if (checkGeometry && viewportWidth >= 900) {
    if (el.closest('.J-lemma-content, article, main, [role="main"]')) {
      return false;
    }
    if (isInRightSidebarRail(el, viewportWidth)) return true;
  }
  return false;
}

/**
 * Heuristic filter that strips obvious non-article micro-noise (video durations like `07:04`,
 * bare numeric counters, upvote widgets like `9038有用+1`, album captions, author promo badges,
 * encyclopedia/UI buttons, and ultra-short non-heading labels) before TTS or optional Layer 2 LLM (D-3).
 */
export function isNoisyBlockText(text: string, tag: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (DURATION_ONLY_RE.test(trimmed)) return true;
  if (COUNTER_ONLY_RE.test(trimmed)) return true;
  if (UPVOTE_RE.test(trimmed)) return true;
  if (GALLERY_CAPTION_RE.test(trimmed)) return true;
  if (UI_BOILERPLATE_RE.test(trimmed)) return true;
  if (trimmed.length <= 28 && AUTHOR_BADGE_RE.test(trimmed)) return true;

  // Non-heading micro-labels without sentence punctuation (e.g. "中文", "播报", "目录")
  const isHeading = /^h[1-4]$/i.test(tag);
  if (!isHeading && trimmed.length <= 4 && !/[。！？.!?]/.test(trimmed)) {
    return true;
  }
  return false;
}

/**
 * Drops carousel/swiper duplicate clones and repeated short boilerplate labels while
 * preserving genuine article paragraphs.
 */
function deduplicateAndFilterBlocks(blocks: ReadableBlock[]): ReadableBlock[] {
  const seenShort = new Set<string>();
  const result: ReadableBlock[] = [];

  for (const block of blocks) {
    if (!block.isCode && !block.isTable && isNoisyBlockText(block.text, block.tag)) {
      continue;
    }

    const prev = result[result.length - 1];
    if (prev && prev.text === block.text) {
      continue;
    }

    // Deduplicate repeated short card titles / carousel items (<= 45 chars) anywhere in the page.
    if (!block.isCode && !block.isTable && block.text.length <= 45) {
      if (seenShort.has(block.text)) continue;
      seenShort.add(block.text);
    }

    result.push(block);
  }

  return result;
}

/**
 * Computes leaf block flags across a candidate list in O(N × depth) via upward parent walks,
 * eliminating O(N × subtree) `querySelector()` and `closest('table')` scans on large pages.
 */
function findLeafCandidates(candidates: Element[]): Element[] {
  const candidateSet = new Set(candidates);
  const nonLeaf = new Set<Element>();
  const insideTable = new Set<Element>();

  for (const el of candidates) {
    const isChildBlockTag = el.tagName !== 'LI';
    let curr = el.parentElement;
    while (curr) {
      if (curr.tagName === 'TABLE') {
        if (el.tagName !== 'PRE' && el.tagName !== 'TABLE') {
          insideTable.add(el);
        }
      }
      if (isChildBlockTag && candidateSet.has(curr) && curr.tagName !== 'PRE' && curr.tagName !== 'TABLE') {
        nonLeaf.add(curr);
      }
      curr = curr.parentElement;
    }
  }

  const leaves: Element[] = [];
  for (const el of candidates) {
    if (el.tagName === 'PRE' || el.tagName === 'TABLE') {
      leaves.push(el);
    } else if (!nonLeaf.has(el) && !insideTable.has(el)) {
      leaves.push(el);
    }
  }
  return leaves;
}

export interface LiveBlockIndex {
  byId: Map<string, { el: Element; text: string; key: string }>;
  byExactKey: Map<string, string[]>;
  byPrefixKey: Map<string, string[]>;
  totalTextLen: number;
}

const MATCH_PREFIX_LEN = 24;

/**
 * Stamps readable block elements on the live DOM with stable `data-webreader-block`
 * IDs and builds O(1) lookup indices so extracted paragraphs can be highlighted,
 * clicked, and auto-scrolled without O(N^2) scanning.
 */
export function tagLiveBlocks(doc: Document): LiveBlockIndex {
  const byId = new Map<string, { el: Element; text: string; key: string }>();
  const byExactKey = new Map<string, string[]>();
  const byPrefixKey = new Map<string, string[]>();
  const leaves = findLeafCandidates(Array.from(doc.querySelectorAll(LIVE_BLOCK_SELECTOR)));
  let counter = 0;
  let totalTextLen = 0;

  for (const el of leaves) {
    const text = extractBlockText(el);
    if (text.length < 2) continue;

    let id = el.getAttribute(BLOCK_ATTR);
    if (!id) {
      counter += 1;
      id = `b-${counter}`;
      el.setAttribute(BLOCK_ATTR, id);
    }
    const key = compactMatchKey(text);
    totalTextLen += key.length;
    byId.set(id, { el, text, key });

    const exactList = byExactKey.get(key);
    if (exactList) exactList.push(id);
    else byExactKey.set(key, [id]);

    if (key.length >= 10) {
      const prefix = key.slice(0, MATCH_PREFIX_LEN);
      const prefixList = byPrefixKey.get(prefix);
      if (prefixList) prefixList.push(id);
      else byPrefixKey.set(prefix, [id]);
    }
  }

  return { byId, byExactKey, byPrefixKey, totalTextLen };
}

function matchBlockIdByText(
  text: string,
  liveIndex: LiveBlockIndex,
  usedIds: Set<string>,
): string | null {
  const key = compactMatchKey(text);
  const exactHits = liveIndex.byExactKey.get(key);
  if (exactHits) {
    for (const id of exactHits) {
      if (!usedIds.has(id)) return id;
    }
  }
  if (key.length >= 10) {
    const prefixHits = liveIndex.byPrefixKey.get(key.slice(0, MATCH_PREFIX_LEN));
    if (prefixHits) {
      for (const id of prefixHits) {
        if (!usedIds.has(id)) return id;
      }
    }
  }
  return null;
}

const LOOSE_TEXT_SELECTOR = 'div, section, address, dd, dt, span';

interface LooseTextIndex {
  byKey: Map<string, Element[]>;
  usedIds: Set<string | null>;
  nextId: number;
}

/**
 * Indexes live containers that hold text without any tagged block (for example a bare byline
 * `<div>`), which Defuddle rewrites to `<p>`. Prefers the innermost container, and a `<span>`
 * only when no container holds the same text.
 */
function indexLooseText(doc: Document, liveIndex: LiveBlockIndex): LooseTextIndex {
  const aroundTagged = new Set<Element>();
  for (const { el } of liveIndex.byId.values()) {
    // Loose containers from an earlier pass stay available to the retry pass.
    if (!el.matches(LIVE_BLOCK_SELECTOR)) continue;
    let curr = el.parentElement;
    while (curr && !aroundTagged.has(curr)) {
      aroundTagged.add(curr);
      curr = curr.parentElement;
    }
  }

  const byKey = new Map<string, Element[]>();
  for (const el of doc.querySelectorAll(LOOSE_TEXT_SELECTOR)) {
    if (aroundTagged.has(el) || el.closest(LIVE_BLOCK_SELECTOR)) continue;
    const key = compactMatchKey(extractBlockText(el));
    if (key.length < 2) continue;
    const hits = byKey.get(key);
    const last = hits?.[hits.length - 1];
    if (!hits || !last) byKey.set(key, [el]);
    else if (!last.contains(el)) hits.push(el);
    else if (el.tagName !== 'SPAN') hits[hits.length - 1] = el;
  }
  const usedIds = new Set(
    Array.from(doc.querySelectorAll(`[${BLOCK_ATTR}^="loose-"]`), (el) => el.getAttribute(BLOCK_ATTR)),
  );
  return { byKey, usedIds, nextId: 1 };
}

/** Tags the live container that holds exactly `text`, and returns its block ID. */
function tagLooseTextBlock(
  text: string,
  liveIndex: LiveBlockIndex,
  looseIndex: LooseTextIndex,
): string | null {
  const key = compactMatchKey(text);
  const el = looseIndex.byKey.get(key)?.shift();
  if (!el) return null;
  let id = el.getAttribute(BLOCK_ATTR);
  // A page script can clone a tagged element together with its ID.
  if (id && (liveIndex.byId.get(id)?.el ?? el) !== el) id = null;
  while (!id) {
    const candidate = `loose-${looseIndex.nextId}`;
    looseIndex.nextId += 1;
    if (!looseIndex.usedIds.has(candidate)) id = candidate;
  }
  el.setAttribute(BLOCK_ATTR, id);
  liveIndex.byId.set(id, { el, text, key });
  return id;
}

function parseCleanedHtml(
  html: string,
  doc: Document,
  liveIndex: LiveBlockIndex,
): ReadableBlock[] {
  const template = doc.createElement('template');
  template.innerHTML = html;
  const root = template.content;
  const nodes = findLeafCandidates(Array.from(root.querySelectorAll(LIVE_BLOCK_SELECTOR)));

  const blocks: ReadableBlock[] = [];
  const usedIds = new Set<string>();
  const templateNoiseCache = new WeakMap<Element, boolean>();
  const liveNoiseCache = new WeakMap<Element, boolean>();
  let fallbackCounter = 0;
  let looseIndex: LooseTextIndex | undefined;

  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 0;
  for (const node of nodes) {
    if (isInsideNoise(node, false, 0, templateNoiseCache)) continue;
    const text = extractBlockText(node);
    if (text.length < 2) continue;

    let id = node.getAttribute(BLOCK_ATTR);
    if (!id || !liveIndex.byId.has(id) || usedIds.has(id)) {
      id = matchBlockIdByText(text, liveIndex, usedIds);
    }

    // If matched to a live DOM element that sits inside a noise/widget container or narrow right rail, drop it.
    const liveEntry = id ? liveIndex.byId.get(id) : undefined;
    if (liveEntry && isInsideNoise(liveEntry.el, true, viewportWidth, liveNoiseCache)) {
      continue;
    }

    if (!id) {
      looseIndex ??= indexLooseText(doc, liveIndex);
      id = tagLooseTextBlock(text, liveIndex, looseIndex);
    }
    if (!id) {
      fallbackCounter += 1;
      id = `clean-${fallbackCounter}`;
    }
    usedIds.add(id);

    blocks.push({
      id,
      tag: node.tagName.toLowerCase(),
      text,
      isCode: node.tagName === 'PRE',
      isTable: node.tagName === 'TABLE' ? true : undefined,
    });
  }

  return deduplicateAndFilterBlocks(blocks);
}

function fallbackExtractFromLiveDom(liveIndex: LiveBlockIndex): ReadableBlock[] {
  const blocks: ReadableBlock[] = [];
  const liveNoiseCache = new WeakMap<Element, boolean>();
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 0;
  for (const [id, { el, text }] of liveIndex.byId.entries()) {
    if (isInsideNoise(el, true, viewportWidth, liveNoiseCache)) continue;
    if (text.length < 8 && !/^H[1-6]$/.test(el.tagName)) continue;
    blocks.push({
      id,
      tag: el.tagName.toLowerCase(),
      text,
      isCode: el.tagName === 'PRE',
      isTable: el.tagName === 'TABLE' ? true : undefined,
    });
  }
  return deduplicateAndFilterBlocks(blocks);
}

function sumBlocksTextLength(blocks: ReadableBlock[]): number {
  let total = 0;
  for (const b of blocks) total += b.text.length;
  return total;
}

function isMultiSectionWikiLayout(doc: Document): boolean {
  return Boolean(
    doc.querySelector('.J-lemma-content, #mw-content-text, .wiki-content') ||
      doc.querySelectorAll('div[data-tag="paragraph"]').length >= 15,
  );
}

function cloneSanitizedForDefuddle(doc: Document): Document {
  const cloned = doc.cloneNode(true) as Document;
  // Strip non-content heavy nodes (scripts, stylesheets, inline SVGs, WebReader's own shadow host)
  // before Defuddle traverses the tree.
  const junk = cloned.querySelectorAll(
    'script, style, noscript, template, webreader-floating-player',
  );
  for (let i = 0; i < junk.length; i += 1) {
    junk[i]!.remove();
  }
  return cloned;
}

/**
 * Layer 1 extraction returning both the cleaned `ReadableDocument` and a direct `blockId -> Element`
 * map for live highlighting/click-to-jump without a second full-page DOM query.
 */
export function extractReadableDocumentWithElements(
  doc: Document,
  url: string = doc.location?.href ?? '',
  locale: UiLocale = 'zh',
): { document: ReadableDocument; elements: Map<string, Element> } {
  const liveIndex = tagLiveBlocks(doc);
  let title = normalizeText(doc.title || '');
  let byline: string | undefined;
  let blocks: ReadableBlock[] = [];

  try {
    // Multi-section wikis/encyclopedias (e.g. Baidu Baike) trigger Defuddle's trailing-non-content
    // cutoff on mid-page TOC/stat widgets; skip the doomed first pass so we only clone & parse ONCE.
    const skipContentPatterns = isMultiSectionWikiLayout(doc);
    const cloned = cloneSanitizedForDefuddle(doc);
    const defuddle = new Defuddle(cloned, {
      url,
      ...(skipContentPatterns ? { removeContentPatterns: false } : {}),
    });
    const parsed = defuddle.parse();
    if (parsed.title) title = normalizeText(parsed.title);
    if (parsed.author) byline = normalizeText(parsed.author);
    if (parsed.content) {
      blocks = parseCleanedHtml(parsed.content, doc, liveIndex);
    }

    // Safety retry for unknown multi-section sites where default content patterns still truncated >55% of body.
    if (!skipContentPatterns) {
      const defaultTextLen = sumBlocksTextLength(blocks);
      const liveBodyTextLen = liveIndex.totalTextLen;
      if (liveBodyTextLen > 3_000 && defaultTextLen < liveBodyTextLen * 0.45) {
        const retryCloned = cloneSanitizedForDefuddle(doc);
        const retryParsed = new Defuddle(retryCloned, {
          url,
          removeContentPatterns: false,
        }).parse();
        if (retryParsed.content) {
          const retryBlocks = parseCleanedHtml(retryParsed.content, doc, liveIndex);
          if (
            sumBlocksTextLength(retryBlocks) > defaultTextLen * 1.5 &&
            retryBlocks.length > blocks.length
          ) {
            blocks = retryBlocks;
          }
        }
      }
    }
  } catch {
    // Fall back to semantic live-DOM extraction if Defuddle fails on a non-standard DOM.
  }

  if (blocks.length === 0) {
    blocks = fallbackExtractFromLiveDom(liveIndex);
  }

  const elements = new Map<string, Element>();
  for (const block of blocks) {
    const entry = liveIndex.byId.get(block.id);
    if (entry) {
      elements.set(block.id, entry.el);
    }
  }

  return {
    document: {
      title: title || pickLocaleText(locale, '未命名网页', 'Untitled page'),
      url,
      byline,
      blocks,
    },
    elements,
  };
}

/**
 * Layer 1 local heuristic extraction using Defuddle (D-3).
 * Preserves live DOM block anchors for paragraph highlighting, click-to-jump, and auto-scroll.
 * Recovers full body content when Defuddle's trailing-non-content pattern falsely truncates
 * multi-section encyclopedias or long pages with mid-page widgets.
 */
export function extractReadableDocument(
  doc: Document,
  url: string = doc.location?.href ?? '',
  locale: UiLocale = 'zh',
): ReadableDocument {
  return extractReadableDocumentWithElements(doc, url, locale).document;
}
