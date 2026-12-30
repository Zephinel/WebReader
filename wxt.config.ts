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
    description:
      'Selectively extract meaningful web content and read it aloud with local Sidecar and on-device TTS.',
    permissions: ['activeTab', 'scripting', 'sidePanel', 'offscreen', 'storage'],
    host_permissions: [
      'http://localhost/*',
      'http://127.0.0.1/*',
      'https://huggingface.co/*',
      'https://*.huggingface.co/*',
      'https://*.hf.co/*',
    ],
    optional_host_permissions: ['https://*/*'],
    action: {
      default_title: 'Open WebReader Side Panel',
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
