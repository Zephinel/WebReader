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

  it('strips encyclopedia UI labels, video durations, carousel widgets, and duplicate short cards', () => {
    document.title = '机动战士高达';
    document.body.innerHTML = `
      <main>
        <h1>机动战士高达</h1>
        <p>中文</p>
        <p>展开5个同名词条</p>
        <div class="miaodong-video-carousel">
          <p>秒懂TA</p>
          <p>机器人动画的终极祖师爷！47年前的高达凭什么改变世界？</p>
          <p>01:12</p>
        </div>
        <p>07:04</p>
        <p>9038有用+1</p>
        <p>机动战士高达的概述图 (1张)</p>
        <p>分享你的世界查看更多</p>
        <p>百度网友4e9837c3动漫自媒体人</p>
        <p>数遥安03漫评人，专栏作家</p>
        <div class="tashuo-sidebar">
          <p>姜还是老的辣！重温30载的经典，《机动战士高达逆袭的夏亚》有感</p>
        </div>
        <p>衍生与跨媒体内容</p>
        <p>《机动战士高达基连的野望》高达战略游戏天花板!?</p>
        <p>《机动战士高达基连的野望》高达战略游戏天花板!?</p>
        <p>《机动战士高达》（日语：機動戦士ガンダム）是日升工作室制作的原创科幻电视动画系列，原作矢立肇、富野由悠季，首作于1979年4月7日至1980年1月26日在名古屋电视台播出，全43话。</p>
        <p>故事设定于宇宙世纪0079年，吉翁公国向地球联邦发动独立战争，少年阿姆罗·雷在殖民地遇袭时意外驾驶联邦新型机甲RX-78-2高达，与战舰白色基地的同伴一同辗转战场。</p>
      </main>
    `;

    const result = extractReadableDocument(document, 'https://baike.baidu.com/item/gundam');
    const texts = result.blocks.map((b) => b.text);

    expect(texts).not.toContain('中文');
    expect(texts).not.toContain('展开5个同名词条');
    expect(texts).not.toContain('秒懂TA');
    expect(texts).not.toContain('01:12');
    expect(texts).not.toContain('07:04');
    expect(texts).not.toContain('9038有用+1');
    expect(texts).not.toContain('机动战士高达的概述图 (1张)');
    expect(texts).not.toContain('分享你的世界查看更多');
    expect(texts).not.toContain('百度网友4e9837c3动漫自媒体人');
    expect(texts).not.toContain('数遥安03漫评人，专栏作家');
    expect(texts.some((t) => t.includes('姜还是老的辣'))).toBe(false);
    expect(texts).not.toContain('衍生与跨媒体内容');
    expect(
      texts.filter((t) => t.includes('基连的野望')).length,
    ).toBeLessThanOrEqual(1);
    expect(texts.some((t) => t.includes('日升工作室制作'))).toBe(true);
    expect(texts.some((t) => t.includes('宇宙世纪0079年'))).toBe(true);
  });

  it('anchors div[data-tag="paragraph"] blocks with inline links to the live DOM and strips starMap carousels', () => {
    document.title = '机动战士高达';
    document.body.innerHTML = `
      <div class="mainContent_abc">
        <div class="starMapList_xyz">
          <div data-tag="paragraph">阿姆罗·雷是《机动战士高达》中的主角卡片文本</div>
        </div>
        <div class="J-lemma-content">
          <h2>高达之父</h2>
          <div data-tag="paragraph"><a href="/item/tomino">富野由悠季</a>（1941年11月5日—），日本的<a href="/item/dir">动画导演</a>、作词家、小说家。</div>
          <div data-tag="paragraph">从参与日本最早的电视动画《铁臂阿童木》的制作开始至今，是日本动画界资历最长的人物之一。</div>
        </div>
      </div>
    `;

    const result = extractReadableDocument(document, 'https://baike.baidu.com/item/gundam');
    const texts = result.blocks.map((b) => b.text);
    expect(texts.some((t) => t.includes('阿姆罗·雷是《机动战士高达》中的主角卡片文本'))).toBe(false);
    expect(texts).toContain('高达之父');
    const tominoBlock = result.blocks.find((b) => tIncludes(b.text, '富野由悠季'));
    expect(tominoBlock).toBeDefined();
    // Matched back to the live DOM element so highlighting & auto-scroll work.
    expect(document.querySelector(`[${BLOCK_ATTR}="${tominoBlock!.id}"]`)).not.toBeNull();
  });
});

function tIncludes(haystack: string, needle: string): boolean {
  return haystack.includes(needle);
}
