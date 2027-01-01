import { extractReadableDocumentWithElements } from '../src/extractor/dom-extractor';

declare global {
  var __webreaderExtractWithElements: typeof extractReadableDocumentWithElements | undefined;
}

/**
 * Standalone unlisted script housing `Defuddle` + DOM extraction so the always-injected
 * `reader.js` content script stays ultra-small on every web page and only loads Defuddle
 * on demand (hover or click).
 */
export default defineUnlistedScript(() => {
  globalThis.__webreaderExtractWithElements = extractReadableDocumentWithElements;
});
