# WebReader privacy policy

English | [中文](#webreader-隐私政策)

Updated January 2, 2027

WebReader finds the article on a web page and reads it aloud. The developer runs no server, and receives no data from the extension. There are no accounts, analytics or ads.

## What the extension reads

- **The page you are reading.** WebReader adds a small button to web pages. It reads the text, title and address of a page only after you start reading, or after you ask for it in the Side Panel.
- **What you enter in Settings.** This is your choice of voice, speed, theme and language, and the address and API key of a service, if you add one.

## What stays on your computer

- The article you are listening to is kept in the browser's session storage. It is deleted when you close the tab or the browser.
- Settings and API keys are kept in the extension's local storage. They are not encrypted there. When you switch to another provider, the API key is deleted.
- Downloaded voices are kept in browser storage. You can delete them under **Advanced & Cache**.
- Removing the extension deletes all of this.

By default, speech is made on your computer, and page text does not leave it. Before page text goes to a cloud service for the first time, WebReader shows what is sent and to whom, and waits until you agree. It asks again for each other service.

## What is sent, and to whom

Data is sent only for the features below. Each service handles it under its own privacy policy, and sees your IP address.

| When you | What is sent | To |
| --- | --- | --- |
| Download an offline voice | A request for the files, without page text | Hugging Face |
| Select **Cloud TTS** and read a page, or test it | The text to be spoken (a sample sentence in a test) and your API key | The provider you choose: Alibaba Cloud Model Studio (DashScope), SiliconFlow, DeepInfra, Fish Audio, StepFun, or the address you enter |
| Use **AI Filter** with a cloud API | The title and address of the page, the text of its paragraphs (shortened when long) and your API key | The provider you choose: OpenCode, DeepSeek, OpenAI, Google Gemini, Alibaba Cloud Model Studio, Zhipu, Kimi, OpenRouter, SiliconFlow, or the address you enter |
| Use **Local Acceleration**, or AI Filter with Ollama or LM Studio | The same text | A program on your own computer |

AI Filter with Chrome Built-in AI runs on your computer. Chrome downloads and manages that model.

Data goes to another computer only over an encrypted connection (HTTPS). WebReader sends nothing to an `http://` address, except on your own computer.

## What WebReader does not do

WebReader does not sell data. It does not use or transfer data for advertising, for credit decisions, or for anything other than reading pages aloud. No person working on WebReader can read your data, because none of it reaches the developer.

The use of information received from Google APIs will adhere to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including the Limited Use requirements.

## Changes and contact

Changes to this policy are published on this page, with a new date. For questions, [open an issue on GitHub](https://github.com/Zephinel/WebReader/issues).

---

# WebReader 隐私政策

[English](#webreader-privacy-policy) | 中文

更新日期：2027 年 1 月 2 日

WebReader 找出网页里的正文并朗读出来。开发者没有架设服务器，也收不到扩展的任何数据。扩展没有账号、统计和广告。

## 扩展会读取什么

- **你正在听的网页。** WebReader 会在网页上放一个小按钮。只有在你开始朗读，或者在侧边栏里操作之后，它才读取网页的文字、标题和网址。
- **你在设置里填写的内容。** 包括音色、语速、主题和语言，以及你自己添加的服务的接口地址和 API Key。

## 哪些内容留在你的电脑上

- 正在听的文章保存在浏览器的会话存储里，关闭标签页或浏览器后删除。
- 设置和 API Key 保存在扩展的本地存储里，没有加密。切换服务商时，API Key 会被删除。
- 下载的语音保存在浏览器存储里，可以在**高级设置与缓存**中删除。
- 卸载扩展会删除以上全部内容。

默认情况下，语音在你的电脑上合成，网页文字不会离开电脑。第一次把网页文字发给某个云端服务之前，WebReader 会说明发送什么、发给谁，等你同意后才发送。换成别的服务时会再次询问。

## 会发送什么，发给谁

只有下面这些功能会发送数据。各服务按自己的隐私政策处理数据，并且能看到你的 IP 地址。

| 你的操作 | 发送的内容 | 接收方 |
| --- | --- | --- |
| 下载离线语音 | 下载文件的请求，不含网页文字 | Hugging Face |
| 选用**云端 TTS** 朗读或测试 | 要朗读的文字（测试时是一句示例）和你的 API Key | 你选择的服务商：阿里云百炼、硅基流动、DeepInfra、Fish Audio、阶跃星辰，或你填写的地址 |
| 用云端接口做 **AI 精筛** | 网页的标题和网址、各段文字（较长的会截短）和你的 API Key | 你选择的服务商：OpenCode、DeepSeek、OpenAI、Google Gemini、阿里云百炼、智谱、Kimi、OpenRouter、硅基流动，或你填写的地址 |
| 使用**本机加速**，或用 Ollama、LM Studio 做 AI 精筛 | 同样的文字 | 你自己电脑上的程序 |

用 Chrome 内置 AI 做精筛时，处理在你的电脑上完成，模型由 Chrome 下载和管理。

数据只通过加密连接（HTTPS）发往别的电脑。除了你自己的电脑，WebReader 不会向 `http://` 地址发送任何内容。

## WebReader 不做什么

WebReader 不出售数据，不把数据用于或转交给广告、信用评估，以及朗读网页以外的任何用途。数据不会到达开发者，所以开发者无法查看。

从 Google API 获得的信息，其使用遵守 [Chrome 应用商店用户数据政策](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)，包括其中的“有限使用”要求。

## 变更与联系方式

政策有变更时，会在本页发布并更新日期。有问题请[在 GitHub 提交 issue](https://github.com/Zephinel/WebReader/issues)。
