# WebReader

[English](README.md) | 中文

[![docaxioms](https://github.com/Zephinel/WebReader/actions/workflows/docaxioms.yml/badge.svg)](https://github.com/Zephinel/WebReader/actions/workflows/docaxioms.yml)

**找出网页正文并朗读的 Chromium 扩展，支持中文、英文和中英混排。默认在你自己的电脑上合成语音。**

![WebReader 正在朗读文章：当前段落高亮，右下角是播放器](docs/screenshots/player-zh.webp)

> **当前状态**：0.1.0，尚未上架 Chrome 应用商店，需要从源码构建。目前只在 macOS 的 Chrome 上试用过。Edge、Arc、Windows 和 Linux 也在支持目标内，但还没有测试。

## 安装

需要 [Node.js](https://nodejs.org/) 22.12 或更高版本（构建工具的要求）和 Git。

```bash
git clone https://github.com/Zephinel/WebReader.git
cd WebReader
npm ci
npm run build
```

1. 打开 `chrome://extensions`，开启**开发者模式**。
2. 点击**加载已解压的扩展程序**，选择 `.output/chrome-mv3` 文件夹。
3. 刷新想听的网页，点击右下角的圆形按钮。

一开始使用系统语音，不用下载任何东西。想要更自然的声音，点击工具栏图标打开侧边栏，在**设置**里选择。

## 功能

| 功能 | 说明 |
| --- | --- |
| 正文提取 | 在页面内用 [Defuddle](https://github.com/kepano/defuddle) 去掉菜单、广告和评论 |
| 边听边看 | 高亮当前段落并自动滚动。点击任意段落，就从那里继续读 |
| 侧边栏 | 显示整理后的正文，可以跳过段落、调整语速、选择语音 |
| AI 精筛（可选） | 去掉残留的无关内容，把代码和表格改成口语摘要，可用 Chrome 内置 AI、Ollama、LM Studio 或云端 API |
| 外观 | 浅色和深色主题，中文和英文界面 |

## 语音方案

| 语音 | 运行位置 | 准备工作 |
| --- | --- | --- |
| **智能自动**（默认） | 你的电脑 | 无，自动选用已就绪的最佳本地语音 |
| **离线中文** | 浏览器 | 下载约 7 MB |
| **离线双语** | 浏览器 | 下载 324 MB，有 WebGPU 时最快 |
| **本机加速** | 本机服务 | 见下文 |
| **云端 TTS** | 你选的服务商 | 需要 API Key，智能自动不会使用 |
| **系统语音** | 你的电脑 | 需要有本机系统语音 |

智能自动依次尝试：本机加速、已下载的离线语音、系统语音。

<img src="docs/screenshots/panel-zh.webp" alt="侧边栏里的语音方案设置" width="420">

### 本机加速

在电脑上运行一个语音服务，它在线时，智能自动会优先使用。

Apple Silicon Mac：先安装 [mlx-audio](https://github.com/Neywa-Labs/mlx-audio)，再运行：

```bash
python -m mlx_audio.server --host 127.0.0.1 --port 8000
```

有 NVIDIA 显卡的 Windows 或 Linux：用 Docker 运行 [Kokoro-FastAPI](https://github.com/remsky/Kokoro-FastAPI)：

```bash
docker run --gpus all -p 127.0.0.1:8880:8880 ghcr.io/remsky/kokoro-fastapi-gpu:latest
```

没有 NVIDIA 显卡时，去掉 `--gpus all`，并改用 `kokoro-fastapi-cpu`。在 Windows 上，[`scripts/start-sidecar-windows.ps1`](scripts/start-sidecar-windows.ps1) 会自动二选一。

## 隐私

- 你开始朗读之前，扩展不会读取网页内容。
- 只有选择云端 TTS，或在 AI 精筛里选择云端 API 时，网页文字才会离开你的电脑。AI 精筛还会一并发送网页标题和网址。系统语音从不使用联网语音。
- 离线语音从 Hugging Face 下载，可以在**高级设置与缓存**里删除。
- API Key 只保存在浏览器本地，切换服务商时会清空。

发送什么、发给谁，见[隐私政策](PRIVACY.md#webreader-隐私政策)。详见[隐私与数据边界](docs/product.md#privacy-and-data-boundaries)（英文）。

## 开发

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 启动带有本扩展的开发浏览器，改动后自动重新加载 |
| `npm run build` | 构建扩展到 `.output/chrome-mv3` |
| `npm run test` | 运行单元测试 |
| `npm run typecheck` | 检查类型 |
| `npm run check` | 用 [docaxioms](https://github.com/Zephinel/docaxioms) 检查文档 |

| 文档（英文） | 内容 |
| --- | --- |
| [产品](docs/product.md) | 范围、界面和隐私边界 |
| [架构](docs/architecture.md) | 正文提取、语音引擎和扩展运行环境 |
| [决策](docs/decisions.md) | 决定了什么，由谁决定 |
| [全部文档](docs/README.md) | 计划、日志、治理和历史 |

编程代理请从 [`AGENTS.md`](AGENTS.md) 开始。遇到问题请提交 [Issue](https://github.com/Zephinel/WebReader/issues)。

## 许可证

本仓库的代码使用 [MIT 许可证](LICENSE)，其中 `mili_web` 运行时来自 [mili-tts](https://github.com/kevinzhow/mili-tts)，使用 Apache-2.0 许可证（[声明](public/mili/NOTICE.txt)）。

构建出的扩展还包含其他开源软件，其中 [eSpeak NG](https://github.com/espeak-ng/espeak-ng) 使用 GPL-3.0-or-later。扩展里的 `THIRD-PARTY-NOTICES.txt` 列出了各部分及其许可证。
