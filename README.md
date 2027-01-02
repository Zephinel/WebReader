# WebReader

English | [中文](README.zh.md)

[![docaxioms](https://github.com/Zephinel/WebReader/actions/workflows/docaxioms.yml/badge.svg)](https://github.com/Zephinel/WebReader/actions/workflows/docaxioms.yml)

**A Chromium extension that finds the article on a web page and reads it aloud in Chinese, English or a mix of both. By default, speech is synthesized on your own computer.**

![WebReader reads an article: the current paragraph is highlighted, and the player at the bottom right shows playback controls](docs/screenshots/player-en.webp)

> **Status**: 0.1.0, not in the Chrome Web Store. Build it from source. It is tried out in Chrome on macOS. Edge, Arc, Windows and Linux are targets, but are not tested yet.

## Install

You need [Node.js](https://nodejs.org/) 22.12 or later (the build tools require it) and Git.

```bash
git clone https://github.com/Zephinel/WebReader.git
cd WebReader
npm ci
npm run build
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select the `.output/chrome-mv3` folder.
3. Reload the page that you want to hear, then click the round button at its bottom right.

Reading starts with System Voice, with no download. For a more natural voice, open the Side Panel from the toolbar icon and choose one under **Settings**.

## Features

| Feature | What it does |
| --- | --- |
| Article extraction | Leaves out menus, ads and comments, using [Defuddle](https://github.com/kepano/defuddle) in the page |
| Follow along | Highlights and scrolls to the current paragraph. Click a paragraph to continue from there |
| Side Panel | Shows the cleaned article. You can skip paragraphs, change the speed and choose a voice |
| AI Filter (optional) | Removes leftover noise and turns code and tables into spoken summaries, with Chrome Built-in AI, Ollama, LM Studio or a cloud API |
| Appearance | Light and dark themes, and a Chinese or English interface |

## Voices

| Voice | Runs on | Setup |
| --- | --- | --- |
| **Smart Auto** (default) | Your computer | None. Uses the best local voice that is ready |
| **Offline Chinese** | Browser | ~7 MB download |
| **Offline Bilingual** | Browser | 324 MB download. Fastest with WebGPU |
| **Local Acceleration** | Local server | See below |
| **Cloud TTS** | Your provider | API key. Never used by Smart Auto |
| **System Voice** | Your computer | An on-device system voice |

Smart Auto tries Local Acceleration, then a downloaded offline voice, then System Voice.

<img src="docs/screenshots/panel-en.webp" alt="Voice Engine settings in the Side Panel" width="420">

### Local Acceleration

Run a speech server on your computer, and Smart Auto uses it when it is online.

On a Mac with Apple Silicon, install [mlx-audio](https://github.com/Neywa-Labs/mlx-audio), then run:

```bash
python -m mlx_audio.server --host 127.0.0.1 --port 8000
```

On Windows or Linux with an NVIDIA GPU, run [Kokoro-FastAPI](https://github.com/remsky/Kokoro-FastAPI) in Docker:

```bash
docker run --gpus all -p 127.0.0.1:8880:8880 ghcr.io/remsky/kokoro-fastapi-gpu:latest
```

Without an NVIDIA GPU, remove `--gpus all` and use `kokoro-fastapi-cpu`. On Windows, [`scripts/start-sidecar-windows.ps1`](scripts/start-sidecar-windows.ps1) chooses between the two.

## Privacy

- The extension does not read page content until you start reading.
- Page text leaves your computer only if you choose Cloud TTS or a cloud API for AI Filter. AI Filter sends the page's title and address too. System Voice never uses network voices.
- Offline voices are downloaded from Hugging Face, and you can delete them under **Advanced & Cache**.
- API keys stay in the browser's local storage, and switching the provider clears them.

See the [privacy policy](PRIVACY.md) for what is sent and to whom, and [Privacy and data boundaries](docs/product.md#privacy-and-data-boundaries) for details.

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts a development browser with the extension and live reload |
| `npm run build` | Builds the extension into `.output/chrome-mv3` |
| `npm run test` | Runs the unit tests |
| `npm run typecheck` | Checks the types |
| `npm run check` | Checks the documentation with [docaxioms](https://github.com/Zephinel/docaxioms) |

| Document | What it covers |
| --- | --- |
| [Product](docs/product.md) | Scope, interface and privacy boundaries |
| [Architecture](docs/architecture.md) | Extraction, speech engines and extension contexts |
| [Decisions](docs/decisions.md) | What was decided, and by whom |
| [All documents](docs/README.md) | Plan, log, governance and history |

Coding agents start with [`AGENTS.md`](AGENTS.md). Report a problem in [Issues](https://github.com/Zephinel/WebReader/issues).

## Licence

The code in this repository is under the [MIT licence](LICENSE), except the `mili_web` runtime from [mili-tts](https://github.com/kevinzhow/mili-tts), which is under Apache-2.0 ([notice](public/mili/NOTICE.txt)).

The built extension also contains other open-source software, including [eSpeak NG](https://github.com/espeak-ng/espeak-ng) under GPL-3.0-or-later. Its `THIRD-PARTY-NOTICES.txt` lists each part with its licence.
