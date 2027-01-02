# Chrome Web Store listing

What to enter in the [Developer Dashboard](https://chrome.google.com/webstore/devconsole) for version 0.1.0. The name and the summary come from `public/_locales/`.

## Package

Run `npm ci` and `npm run zip`, then upload `.output/webreader-0.1.0-chrome.zip`. Each later upload needs a higher version in `package.json`.

## Store listing

| Field | Value |
| --- | --- |
| Category | Accessibility |
| Language | English, and Chinese (Simplified) as a second language |
| Store icon | `store-icon-128.png` |
| Screenshots | `screenshots/en/` and `screenshots/zh/`, in number order, each in its own language |
| Small promo tile | `promo-small-440x280.png` |
| Marquee promo tile | `promo-marquee-1400x560.png` |
| Homepage URL | `https://github.com/Zephinel/WebReader` |
| Support URL | `https://github.com/Zephinel/WebReader/issues` |
| Mature content | No |

### Description, English

```text
WebReader finds the article on a web page and reads it aloud in Chinese, English or a mix of both. By default, speech is made on your own computer.

Click the round button at the bottom right of a page to start. The paragraph being read is highlighted, and you can click any other paragraph to continue from there.

• Hear the article. Menus, ads and comments are left out.
• Open the Side Panel to see the cleaned text, skip paragraphs, and change the voice or the speed.
• Start at once with a voice from your system, or download an offline voice once and use it without a network.
• Turn on AI Filter if you like. It removes leftover promotions and describes code and tables in plain words. It works with Chrome Built-in AI, Ollama, LM Studio or your own API key.
• Choose a light or dark theme, and a Chinese or English interface.

Privacy
WebReader has no account, no analytics and no ads. Page text leaves your computer only if you choose Cloud TTS or a cloud API for AI Filter and agree to it. It then goes to the provider you chose, over an encrypted connection. Those providers may charge you.

Good to know
• The offline Chinese voice is a download of about 7 MB. The offline bilingual voice is about 324 MB and is fastest on a computer with WebGPU.
• System voices depend on what is installed on your computer.

WebReader's own code is open source under the MIT licence. The extension also contains other open-source software, including eSpeak NG (GPL-3.0-or-later). The licences are in the package, in THIRD-PARTY-NOTICES.txt.
```

### Description, Chinese (Simplified)

```text
WebReader 找出网页里的正文，用中文、英文或中英混合朗读出来。默认在你自己的电脑上合成语音。

点击网页右下角的圆形按钮就开始朗读。正在读的段落会高亮，点击其他段落可以从那里继续。

• 只听正文，菜单、广告和评论都不读。
• 打开侧边栏查看整理后的正文，跳过不想听的段落，调整音色和语速。
• 用系统语音马上开始，或者下载一次离线语音，断网也能听。
• 可以开启 AI 精筛：去掉残留的推广，把代码和表格讲成容易听懂的话。支持 Chrome 内置 AI、Ollama、LM Studio，也可以用你自己的 API Key。
• 浅色和深色主题，中文和英文界面。

隐私
WebReader 没有账号、统计和广告。只有在你选用云端 TTS，或用云端接口做 AI 精筛，并且同意之后，网页文字才会离开电脑，通过加密连接发给你选择的服务商。这些服务商可能会收费。

使用前了解
• 离线中文语音约 7 MB。离线双语语音约 324 MB，在支持 WebGPU 的电脑上最快。
• 系统语音取决于电脑上已安装的语音。

WebReader 自己的代码以 MIT 许可证开源。扩展还包含其他开源软件，其中 eSpeak NG 使用 GPL-3.0-or-later。各部分的许可证见安装包里的 THIRD-PARTY-NOTICES.txt。
```

## Privacy practices

### Single purpose

```text
WebReader reads the article on the current web page aloud. Extracting the text, highlighting the paragraph being read, and choosing a voice all serve that one purpose.
```

### Permission justifications

`activeTab`

```text
When the user starts reading from the Side Panel, the extension works on the tab the user is looking at. activeTab limits that access to the tab where the user acted.
```

`scripting`

```text
Adds the packaged reader script to a tab that was already open when the extension was installed or updated, after the user asks to read that page. Only files from the package are injected.
```

`sidePanel`

```text
Shows the cleaned article text, the playback controls and the settings in Chrome's side panel.
```

`offscreen`

```text
A Manifest V3 service worker cannot play audio or start workers. The offscreen document plays the speech and runs the packaged speech engines in a worker, so that reading continues while the user scrolls or switches tabs.
```

`storage`

```text
Saves the user's settings (voice, speed, theme, language, and an optional service address and API key), and keeps the article being read for the length of the browser session.
```

Host permissions

```text
Content script on http and https pages: users read articles on any site, so a fixed list of sites is not possible. The script adds one small button. It reads the page text only after the user starts reading, and highlights the paragraph being read.
http://localhost and http://127.0.0.1: connect to an optional speech or AI server that the user runs on the same computer.
huggingface.co and hf.co: download the offline voice files that the user asks for. They are model data, not code.
Optional https://*/*: requested at run time, for one provider only, when the user sets up a cloud speech or AI service of their choice. Nothing is granted at installation.
```

### Remote code

Answer **No, I am not using remote code**.

```text
All JavaScript and WebAssembly is in the package, including ONNX Runtime and the mili-tts engine. Offline voices are model weights (GGUF and ONNX), which the packaged engines read as data.
```

### Data usage

Tick these, and leave the others clear:

| Data type | Why |
| --- | --- |
| Authentication information | The user can enter an API key for a service of their choice. It is stored on the computer and sent only to that service. |
| Web history | The address and title of the page being read are kept for the session, and AI Filter sends them to the service the user chose. |
| Website content | The article text is read, and is sent to a service only if the user chose Cloud TTS or a cloud API for AI Filter, and agreed to it in the extension. |

Tick all three certifications: no sale of data, no use unrelated to the single purpose, no use for credit or lending.

Privacy policy URL: `https://github.com/Zephinel/WebReader/blob/main/PRIVACY.md`

## Test instructions

```text
No account or API key is needed.

1. Open any article, for example https://en.wikipedia.org/wiki/Birdsong. If the page was open before installation, reload it.
2. Click the round button at the bottom right. Reading starts, and the current paragraph is highlighted.
3. If a message says that no on-device System Voice is available, the computer has no installed voice. Click the toolbar icon, open Settings, and download "Offline Chinese" (about 7 MB, for Chinese pages) or "Offline Bilingual" (about 324 MB, for English pages).
4. Click another paragraph to continue from there. Click the toolbar icon to see the cleaned text in the Side Panel.

Cloud TTS, cloud AI Filter and Local Acceleration are optional and off until the user sets them up. Before page text goes to a cloud service, the extension says what is sent and to whom, and sends nothing until the user clicks Agree.
```

## Distribution

Public, all regions, free of charge. The dashboard also asks whether the publisher is a trader in the European Union. Only the owner can answer that.
