import { describe, expect, it } from 'vitest';
import {
  BLOCK_ATTR,
  extractReadableDocument,
  extractReadableDocumentWithElements,
} from '../src/extractor/dom-extractor';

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

  it('anchors text in bare containers so that it can be highlighted and clicked', () => {
    document.title = 'Bare containers';
    document.body.innerHTML = `
      <main><article>
        <h1>浏览器怎样把网页读出来</h1>
        <div class="outer"><div class="by"><span>作者：示例编辑部</span></div></div>
        <p>网页很少只有正文。菜单、侧边栏、相关链接和评论围在文章四周，如果全部念出来，听的人很快就会累。</p>
        <section><span>这一句放在 section 里面的 span 中。</span></section>
        <p>第一步是找到正文。阅读器保留标题、段落、列表和引用，页面上的其他内容原样不动，不会被改写。</p>
        <div class="br">换行之前的一句话。<br><br>换行之后的一句话。</div>
        <p>接着把文字切成句子。第一句单独合成，这样很快就能出声，后面的句子在播放时提前准备好。</p>
      </article></main>`;

    const first = extractReadableDocumentWithElements(document);
    const anchorOf = (text: string) =>
      first.elements.get(first.document.blocks.find((b) => b.text.startsWith(text))?.id ?? '');

    expect(anchorOf('作者')).toBe(document.querySelector('.by'));
    expect(anchorOf('这一句')).toBe(document.querySelector('section'));
    expect(anchorOf('换行之前')).toBe(document.querySelector('.br'));
    for (const block of first.document.blocks) {
      expect(first.elements.get(block.id)?.getAttribute(BLOCK_ATTR), block.text).toBe(block.id);
    }
    expect(new Set(first.elements.values()).size).toBe(first.document.blocks.length);

    // Extracting again keeps the same IDs.
    const second = extractReadableDocumentWithElements(document);
    expect(second.document.blocks.map((b) => b.id)).toEqual(first.document.blocks.map((b) => b.id));
  });

  it('reads text that sits beside blocks without a tag of its own', () => {
    const long = [
      '网页很少只有正文。菜单、侧边栏、相关链接和评论围在文章四周，如果全部念出来，听的人很快就会累。',
      '第一步是找到正文。阅读器保留标题、段落、列表和引用，页面上的其他内容原样不动，不会被改写。',
    ];
    document.title = 'Loose text';
    document.body.innerHTML = `
      <main><article>
        <h1>浏览器怎样把网页读出来</h1>
        <p>${long[0]}</p>
        直接写在文章里的<b>一句话</b>。
        <div>段落前面的引导语。<p>同一个容器里的段落。</p>段落后面的补充说明。</div>
        <blockquote>引用开头的文字。<p>引用里面的段落。</p></blockquote>
        <ul><li>列表项开头的文字。<p>列表项里面的段落。</p></li><li>普通的列表项文字。</li></ul>
        <div>| <p>分隔符旁边的段落。</p> ·</div>
        <table><tr><td>第一格文字</td><td>第二格文字</td></tr><tr><td>第三格</td><td>第四格</td></tr></table>
        <p>${long[1]}</p>
      </article></main>`;
    const before = document.body.innerHTML.replace(/ data-webreader-block="[^"]*"/g, '');

    const result = extractReadableDocument(document);
    expect(result.blocks.filter((b) => !/^h\d$/.test(b.tag)).map((b) => b.text)).toEqual([
      long[0],
      // Defuddle unwraps the `div` first, so two neighbouring loose texts arrive as one.
      '直接写在文章里的一句话。段落前面的引导语。',
      '同一个容器里的段落。',
      '段落后面的补充说明。',
      '引用开头的文字。',
      '引用里面的段落。',
      '列表项开头的文字。',
      '列表项里面的段落。',
      '普通的列表项文字。',
      '分隔符旁边的段落。',
      '第一格文字 | 第二格文字；第三格 | 第四格',
      long[1],
    ]);
    // The page itself only gains block IDs.
    expect(document.body.innerHTML.replace(/ data-webreader-block="[^"]*"/g, '')).toBe(before);
  });

  it('reads pages that separate paragraphs with double line breaks', () => {
    const lines = [1, 2, 3, 4].map(
      (n) => `老式网页的第 ${n} 段文字，只用换行标签分段，没有任何段落标签，所以以前整篇都会被漏掉。`,
    );
    document.title = 'Line breaks';
    document.body.innerHTML = `<main><article><h1>用换行分段的网页</h1>${lines.join('<br><br>')}</article></main>`;
    const texts = extractReadableDocument(document).blocks.map((b) => b.text);
    expect(texts.filter((text) => text.startsWith('老式网页'))).toEqual(lines);

    // The same text in a layout table, inside one `<font>`, with a quote in the middle.
    const quote = '<blockquote>夹在中间的一段引用文字。</blockquote>';
    document.body.innerHTML = `<table><tr><td><font>${lines.slice(0, 2).join('<br><br>')}${quote}${lines.slice(2).join('<br><br>')}</font></td></tr></table>`;
    const inFont = extractReadableDocument(document).blocks.map((b) => b.text);
    expect(inFont.slice(-5)).toEqual([...lines.slice(0, 2), '夹在中间的一段引用文字。', ...lines.slice(2)]);
  });

  it('keeps a heading whose text also appears in a skipped widget', () => {
    document.title = 'Same text';
    document.body.innerHTML = `
      <main><article>
        <h1>雨伞的种类和历史</h1>
        <dl class="basicInfo_x"><dt>概念雨伞</dt><dd>一种还在设计阶段的雨伞，没有批量生产。</dd></dl>
        <p>网页很少只有正文。菜单、侧边栏、相关链接和评论围在文章四周，如果全部念出来，听的人很快就会累。</p>
        <h3>概念雨伞</h3>
        <p>第一步是找到正文。阅读器保留标题、段落、列表和引用，页面上的其他内容原样不动，不会被改写。</p>
      </article></main>`;
    const { document: result, elements } = extractReadableDocumentWithElements(document);
    const same = result.blocks.filter((b) => b.text === '概念雨伞');
    expect(same.map((b) => elements.get(b.id)?.tagName)).toEqual(['H3']);
    expect(result.blocks.some((b) => b.text.startsWith('一种还在设计阶段'))).toBe(false);
  });

  it('reads short lists with an introduction, definition lists and captions', () => {
    const long = [
      '网页很少只有正文。菜单、侧边栏、相关链接和评论围在文章四周，如果全部念出来，听的人很快就会累。',
      '第一步是找到正文。阅读器保留标题、段落、列表和引用，页面上的其他内容原样不动，不会被改写。',
    ];
    document.title = 'Lists';
    document.body.innerHTML = `
      <main><article>
        <h1>出门之前要准备什么</h1>
        <div><dl><dt>作者</dt><dd>示例编辑部</dd></dl></div>
        <p>${long[0]}</p>
        <div>需要准备：<ul><li>雨伞</li><li>纸质地图</li></ul></div>
        <p>You also need:</p><div><ol><li>Warm coat</li><li>Water</li></ol></div>
        <dl><dt>雨伞</dt><dd>挡雨用的工具。</dd><dt>防水</dt><dd>是</dd><dt>可折叠</dt><dd>是</dd></dl>
        <dl><dt>重量</dt><dd>三百克</dd></dl>
        <figure><img src="/a.png" width="800" height="600"><figcaption>山路上的休息点。</figcaption></figure>
        <figure><img src="/b.png" width="800" height="600"><figcaption>傍晚的山路，当时刚下过一场大雨。</figcaption></figure>
        <p>${long[1]}</p>
        <div>分享到：<ul><li>微信</li><li>微博</li></ul></div>
      </article></main>`;

    const { document: result, elements } = extractReadableDocumentWithElements(document);
    const read = result.blocks.filter((b) => !/^h\d$/.test(b.tag));
    expect(read.map((b) => b.text)).toEqual([
      long[0],
      '需要准备：',
      '雨伞',
      '纸质地图',
      'You also need:',
      'Warm coat',
      'Water',
      '雨伞',
      '挡雨用的工具。',
      '防水',
      '是',
      '可折叠',
      '是',
      '重量',
      '三百克',
      '山路上的休息点。',
      '傍晚的山路，当时刚下过一场大雨。',
      long[1],
    ]);
    // Everything except the untagged introduction can be highlighted, each on its own element.
    const anchored = read.filter((b) => b.text !== '需要准备：').map((b) => elements.get(b.id));
    expect(anchored).not.toContain(undefined);
    expect(new Set(anchored).size).toBe(anchored.length);
    expect(elements.get(read.find((b) => b.text === '山路上的休息点。')!.id)?.tagName).toBe('FIGCAPTION');
  });

  it('reads an article whose page wrapper has a sidebar class, but not the sidebars in it', () => {
    const text = '网页很少只有正文。菜单、侧边栏、相关链接和评论围在文章四周，如果全部念出来，听的人很快就会累。';
    const card = '这是侧边栏里的推荐内容，它也是完整的一句话，但是不应该被朗读出来。';
    document.title = 'Wrapper';
    const pages = [
      `<div class="layout__2-sidebars-inline"><aside><ul><li>第一节标题</li></ul></aside><div class="left-sidebar"><p>${card}</p></div><main><h1>页面标题文字</h1><h2>第一节标题</h2><p>${text}</p><div class="related"><article><p>${card}</p></article></div></main></div>`,
      `<div class="page has-sidebar"><article><h1>页面标题文字</h1><p>${text}</p></article><div class="sidebar"><p>${card}</p></div></div>`,
    ];
    for (const page of pages) {
      document.body.className = 'right-sidebar';
      document.body.innerHTML = page;
      const texts = extractReadableDocument(document).blocks.map((b) => b.text);
      document.body.className = '';
      expect(texts).toContain(text);
      expect(texts).not.toContain(card);
      // The contents list in the sidebar has the same text as the heading.
      expect(texts.includes('第一节标题')).toBe(page.includes('第一节标题'));
    }
  });

  it('extracts from a same-origin iframe when the top-level shell holds no or sparse text, and strips role="toolbar" UI', () => {
    document.title = 'docaxioms：现状与下一步';
    document.body.innerHTML = `
      <div class="top-bar">
        <div>Get a notification when an agent needs your approval</div>
      </div>
      <iframe id="doc-frame"></iframe>
      <iframe id="cross-origin-frame"></iframe>
      <aside><iframe id="sidebar-frame"></iframe></aside>
      <iframe id="hidden-frame" hidden></iframe>
    `;

    const buildDoc = (html: string, title: string): Document => {
      const d = document.implementation.createHTMLDocument(title);
      d.body.innerHTML = html;
      return d;
    };

    const mainIframeDoc = buildDoc(
      `
        <main>
          <article>
            <div role="toolbar"><span>2 rows · 3 columns</span></div>
            <h1>docaxioms：现状与下一步</h1>
            <p>你批准的三步都做完了，改动已推送到开发分支，还没发布新版本。按需提醒的钩子建议不做。</p>
            <h2>三步的结果</h2>
            <p>代码看不出是特意的，就补测试；暂时不补的记进计划；不好测的写一句。没做完的进计划，验收进日志。</p>
            <p>在实际的网页朗读扩展中，即使文档正文放在同源嵌入式框架里，也应该能够正确提取并高亮当前朗读段落。</p>
          </article>
        </main>
      `,
      'docaxioms-next-steps',
    );
    const hiddenIframeDoc = buildDoc(
      '<main><article><p>这段隐藏框架里的长文本不应该被提取出来，因为它设置了 hidden 属性，用来测试可见性过滤。</p></article></main>',
      'hidden',
    );
    const asideIframeDoc = buildDoc(
      '<main><article><p>侧边栏框架里的推荐文本也不应该被当成正文提取出来，因为它位于 aside 容器内。</p></article></main>',
      'aside',
    );

    const docFrame = document.getElementById('doc-frame') as HTMLIFrameElement;
    const crossOriginFrame = document.getElementById('cross-origin-frame') as HTMLIFrameElement;
    const hiddenFrame = document.getElementById('hidden-frame') as HTMLIFrameElement;
    const asideFrame = document.getElementById('sidebar-frame') as HTMLIFrameElement;
    Object.defineProperty(docFrame, 'contentDocument', { value: mainIframeDoc, configurable: true });
    Object.defineProperty(crossOriginFrame, 'contentDocument', {
      get() {
        throw new DOMException('Blocked cross-origin frame', 'SecurityError');
      },
      configurable: true,
    });
    Object.defineProperty(hiddenFrame, 'contentDocument', { value: hiddenIframeDoc, configurable: true });
    Object.defineProperty(asideFrame, 'contentDocument', { value: asideIframeDoc, configurable: true });

    const { document: extracted, elements } = extractReadableDocumentWithElements(
      document,
      'http://localhost:27319/document/demo',
      'zh',
    );

    expect(extracted.title).toBe('docaxioms：现状与下一步');
    expect(extracted.url).toBe('http://localhost:27319/document/demo');
    const texts = extracted.blocks.map((b) => b.text);
    expect(texts.some((t) => t.includes('你批准的三步都做完了'))).toBe(true);
    expect(texts.some((t) => t.includes('代码看不出是特意的'))).toBe(true);
    expect(texts.some((t) => t.includes('2 rows · 3 columns'))).toBe(false);
    expect(texts.some((t) => t.includes('Get a notification'))).toBe(false);
    expect(texts.some((t) => t.includes('隐藏框架'))).toBe(false);
    expect(texts.some((t) => t.includes('侧边栏框架'))).toBe(false);

    // Live elements belong to the iframe document and carry the block attribute.
    const bodyBlock = extracted.blocks.find((b) => b.text.includes('你批准的三步都做完了'));
    expect(bodyBlock).toBeDefined();
    const el = elements.get(bodyBlock!.id);
    expect(el?.ownerDocument).toBe(mainIframeDoc);
    expect(el?.getAttribute(BLOCK_ATTR)).toBe(bodyBlock!.id);
  });

  it('keeps top-level article content instead of switching to a same-origin iframe when top-level has full text', () => {
    document.title = 'Main Page';
    document.body.innerHTML = `
      <main>
        <article>
          <h1>主页面文章标题</h1>
          <p>这是主页面里的第一段完整正文内容，长度足够长，用来验证当主页面本身已经包含完整文章时不会误切到页面内嵌的同源框架里。网页朗读器会先评估顶层文档的正文长度，只有在顶层壳页几乎没有正文时才会检查同源框架。</p>
          <p>这是主页面里的第二段完整正文内容，继续补充说明双阶段提取流水线会优先保留顶层文档的正文段落，同时保持段落高亮锚点、自动滚动和点击跳读行为完全不变，避免嵌入式小部件反客为主。</p>
          <p>这是主页面里的第三段完整正文内容，用于确保总字数超过稀疏壳页阈值，测试顶层文档与内嵌框架同时存在时的优先级判断。</p>
        </article>
      </main>
      <iframe id="embed"></iframe>
    `;
    const embedDoc = document.implementation.createHTMLDocument('Embed');
    embedDoc.body.innerHTML = `<main><article><p>${'内嵌框架正文内容。'.repeat(60)}</p></article></main>`;
    Object.defineProperty(document.getElementById('embed')!, 'contentDocument', {
      value: embedDoc,
      configurable: true,
    });

    const extracted = extractReadableDocument(document, 'https://example.com/main', 'zh');
    const texts = extracted.blocks.map((b) => b.text);
    expect(texts.some((t) => t.includes('主页面里的第一段完整正文内容'))).toBe(true);
    expect(texts.some((t) => t.includes('内嵌框架正文内容'))).toBe(false);
  });
});

function tIncludes(haystack: string, needle: string): boolean {
  return haystack.includes(needle);
}
