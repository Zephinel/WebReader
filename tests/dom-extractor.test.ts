import { describe, expect, it } from 'vitest';
import { BLOCK_ATTR, extractReadableDocument } from '../src/extractor/dom-extractor';

describe('dom-extractor', () => {
  it('extracts article body while filtering nav/footer clutter and preserving live DOM block anchors', () => {
    document.title = 'WebReader Demo Article';
    document.body.innerHTML = `
      <header>
        <nav>
          <a href="/">Home</a>
          <p>Subscribe now for 50% off!</p>
        </nav>
      </header>
      <main>
        <article>
          <h1>端侧语音合成的架构演进</h1>
          <p>随着 WebGPU 与 WebAssembly SIMD 的普及，越来越多高质量开源语音模型可以直接在浏览器本地运行，无需将网页正文上传到云端服务器。</p>
          <p>在实际的网页朗读扩展中，先通过本地结构化提取剥离广告和导航栏，再将正文按句切分送入双缓冲播放队列，可以把首字延迟压缩到两秒以内。</p>
          <pre><code>export const rate = 1.25;</code></pre>
        </article>
      </main>
      <aside role="complementary">
        <p>Sponsored ad banner buy widgets today.</p>
      </aside>
      <footer>
        <p>Copyright 2026 Example Corp. All rights reserved.</p>
      </footer>
    `;

    const result = extractReadableDocument(document, 'https://example.com/post');
    expect(result.title).toContain('WebReader Demo Article');
    expect(result.blocks.length).toBeGreaterThanOrEqual(2);

    const joined = result.blocks.map((b) => b.text).join('\n');
    expect(joined).toContain('WebGPU');
    expect(joined).toContain('双缓冲播放队列');
    expect(joined).not.toContain('Subscribe now');
    expect(joined).not.toContain('Sponsored ad banner');

    // Every extracted paragraph block should map back to a tagged live DOM element.
    const anchored = result.blocks.filter((b) =>
      Boolean(document.querySelector(`[${BLOCK_ATTR}="${b.id}"]`)),
    );
    expect(anchored.length).toBeGreaterThanOrEqual(2);
  });
});
