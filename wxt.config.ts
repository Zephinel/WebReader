import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'wxt';
import solidPlugin from '@solidjs/vite-plugin';
import tailwindcss from '@tailwindcss/vite';

const ORT_DIST_DIR = resolve('node_modules/onnxruntime-web/dist');
const ORT_ASSETS = [
  'ort-wasm-simd-threaded.asyncify.mjs',
  'ort-wasm-simd-threaded.asyncify.wasm',
];

export default defineConfig({
  hooks: {
    'build:done': (wxt) => {
      const targetDir = resolve(wxt.config.outDir, 'ort');
      mkdirSync(targetDir, { recursive: true });
      for (const file of ORT_ASSETS) {
        const src = resolve(ORT_DIST_DIR, file);
        if (existsSync(src)) {
          copyFileSync(src, resolve(targetDir, file));
        }
      }
    },
  },
  vite: () => ({
    plugins: [solidPlugin(), tailwindcss()],
    resolve: {
      alias: {
        path: resolve('src/shims/empty.ts'),
        'fs/promises': resolve('src/shims/empty.ts'),
      },
    },
    build: {
      target: 'esnext',
    },
  }),
  manifest: {
    name: 'WebReader',
    description: '提取网页正文并朗读，支持离线语音、本机加速与可选云端 TTS。',
    permissions: ['activeTab', 'scripting', 'sidePanel', 'offscreen', 'storage'],
    host_permissions: [
      'http://localhost/*',
      'http://127.0.0.1/*',
      'https://huggingface.co/*',
      'https://*.huggingface.co/*',
      'https://*.hf.co/*',
    ],
    optional_host_permissions: ['https://*/*'],
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      128: 'icon/128.png',
    },
    action: {
      default_title: '打开 WebReader 侧边栏',
      default_icon: {
        16: 'icon/16.png',
        32: 'icon/32.png',
        48: 'icon/48.png',
        128: 'icon/128.png',
      },
    },
    web_accessible_resources: [
      {
        resources: ['content-scripts/reader.css'],
        matches: ['https://*/*', 'http://*/*'],
      },
    ],
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'",
    },
  },
});
