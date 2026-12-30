import Defuddle from 'defuddle';
import type { ReadableBlock, ReadableDocument } from '../shared/types';

export const BLOCK_ATTR = 'data-webreader-block';

const BLOCK_SELECTOR = 'h1, h2, h3, h4, h5, h6, p, li, blockquote, pre, table';
const NOISE_TAGS = new Set(['NAV', 'HEADER', 'FOOTER', 'ASIDE', 'SCRIPT', 'STYLE', 'NOSCRIPT']);

function normalizeText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function extractBlockText(el: Element): string {
  if (el.tagName === 'TABLE') {
    const rows = Array.from(el.querySelectorAll('tr'))
      .map((tr) =>
        Array.from(tr.querySelectorAll('th, td'))
          .map((cell) => normalizeText(cell.textContent ?? ''))
          .filter(Boolean)
          .join(' | '),
      )
      .filter(Boolean);
    return rows.join('；');
  }
  return normalizeText(el.textContent ?? '');
}

function isInsideNoise(el: Element): boolean {
  let curr: Element | null = el.parentElement;
  while (curr) {
    if (NOISE_TAGS.has(curr.tagName)) return true;
    const role = curr.getAttribute('role');
    if (role === 'navigation' || role === 'banner' || role === 'contentinfo' || role === 'complementary') {
      return true;
    }
    curr = curr.parentElement;
  }
  return false;
}

function isLeafBlock(el: Element): boolean {
  if (el.tagName === 'PRE' || el.tagName === 'TABLE') return true;
  if (el.closest('table')) return false;
  return !el.querySelector('p, blockquote, pre, table, h1, h2, h3, h4, h5, h6');
}

/**
 * Stamps readable block elements on the live DOM with stable `data-webreader-block`
 * IDs so extracted paragraphs can be highlighted and clicked in-page.
 */
export function tagLiveBlocks(doc: Document): Map<string, { el: Element; text: string }> {
  const index = new Map<string, { el: Element; text: string }>();
  const candidates = Array.from(doc.querySelectorAll(BLOCK_SELECTOR));
  let counter = 0;

  for (const el of candidates) {
    if (!isLeafBlock(el)) continue;
    const text = extractBlockText(el);
    if (text.length < 2) continue;

    let id = el.getAttribute(BLOCK_ATTR);
    if (!id) {
      counter += 1;
      id = `b-${counter}`;
      el.setAttribute(BLOCK_ATTR, id);
    }
    index.set(id, { el, text });
  }

  return index;
}

function matchBlockIdByText(
  text: string,
  liveIndex: Map<string, { el: Element; text: string }>,
  usedIds: Set<string>,
): string | null {
  const needle = text.slice(0, 60);
  for (const [id, entry] of liveIndex.entries()) {
    if (usedIds.has(id)) continue;
    if (entry.text === text || (needle.length >= 12 && entry.text.includes(needle))) {
      return id;
    }
  }
  return null;
}

function parseCleanedHtml(
  html: string,
  doc: Document,
  liveIndex: Map<string, { el: Element; text: string }>,
): ReadableBlock[] {
  const template = doc.createElement('template');
  template.innerHTML = html;
  const root = template.content;
  const nodes = Array.from(root.querySelectorAll(BLOCK_SELECTOR));

  const blocks: ReadableBlock[] = [];
  const usedIds = new Set<string>();
  let fallbackCounter = 0;

  for (const node of nodes) {
    if (!isLeafBlock(node)) continue;
    const text = extractBlockText(node);
    if (text.length < 2) continue;

    let id = node.getAttribute(BLOCK_ATTR);
    if (!id || !liveIndex.has(id) || usedIds.has(id)) {
      id = matchBlockIdByText(text, liveIndex, usedIds);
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

  return blocks;
}

function fallbackExtractFromLiveDom(
  liveIndex: Map<string, { el: Element; text: string }>,
): ReadableBlock[] {
  const blocks: ReadableBlock[] = [];
  for (const [id, { el, text }] of liveIndex.entries()) {
    if (isInsideNoise(el)) continue;
    if (text.length < 8 && !/^H[1-6]$/.test(el.tagName)) continue;
    blocks.push({
      id,
      tag: el.tagName.toLowerCase(),
      text,
      isCode: el.tagName === 'PRE',
      isTable: el.tagName === 'TABLE' ? true : undefined,
    });
  }
  return blocks;
}

/**
 * Layer 1 local heuristic extraction using Defuddle (D-3).
 * Preserves live DOM block anchors for paragraph highlighting and click-to-jump.
 */
export function extractReadableDocument(
  doc: Document,
  url: string = doc.location?.href ?? '',
): ReadableDocument {
  const liveIndex = tagLiveBlocks(doc);
  let title = normalizeText(doc.title || '');
  let byline: string | undefined;
  let blocks: ReadableBlock[] = [];

  try {
    const cloned = doc.cloneNode(true) as Document;
    const defuddle = new Defuddle(cloned, { url });
    const parsed = defuddle.parse();
    if (parsed.title) title = normalizeText(parsed.title);
    if (parsed.author) byline = normalizeText(parsed.author);
    if (parsed.content) {
      blocks = parseCleanedHtml(parsed.content, doc, liveIndex);
    }
  } catch {
    // Fall back to semantic live-DOM extraction if Defuddle fails on a non-standard DOM.
  }

  if (blocks.length === 0) {
    blocks = fallbackExtractFromLiveDom(liveIndex);
  }

  return {
    title: title || 'Untitled page',
    url,
    byline,
    blocks,
  };
}
