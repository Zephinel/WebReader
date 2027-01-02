import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'wxt';
import solidPlugin from '@solidjs/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import { buildThirdPartyNotices, recordBundledPackages } from './scripts/third-party-notices';

const ORT_DIST_DIR = resolve('node_modules/onnxruntime-web/dist');
const ORT_ASSETS = [
  'ort-wasm-simd-threaded.asyncify.mjs',
  'ort-wasm-simd-threaded.asyncify.wasm',
];

/**
 * Transformers.js falls back to ONNX Runtime code on a CDN. The Chrome Web Store rejects a package that
 * names remote code, even when it never loads it, so the fallback points at the bundled files instead.
 */
const ORT_CDN = /https:\/\/cdn\.jsdelivr\.net\/npm\/onnxruntime-web@\$\{[^}]+\}\/dist\//g;

const bundledOrtFallback = () => ({
  name: 'bundled-ort-fallback',
  transform(code: string) {
    return code.includes('cdn.jsdelivr.net') ? { code: code.replace(ORT_CDN, '/ort/'), map: null } : null;
  },
});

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
      writeFileSync(resolve(wxt.config.outDir, 'THIRD-PARTY-NOTICES.txt'), buildThirdPartyNotices());
      for (const file of readdirSync(wxt.config.outDir, { recursive: true, encoding: 'utf8' })) {
        if (/\.m?js$/.test(file) && readFileSync(resolve(wxt.config.outDir, file), 'utf8').includes('cdn.jsdelivr.net')) {
          throw new Error(`${file} names remote code on cdn.jsdelivr.net, which the Chrome Web Store rejects`);
        }
      }
    },
  },
  vite: () => ({
    plugins: [solidPlugin(), tailwindcss(), bundledOrtFallback(), recordBundledPackages()],
    worker: { plugins: () => [bundledOrtFallback(), recordBundledPackages()] },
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
    default_locale: 'en',
    name: '__MSG_extName__',
    short_name: 'WebReader',
    description: '__MSG_extDescription__',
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
      default_title: '__MSG_actionTitle__',
      default_icon: {
        16: 'icon/16.png',
        32: 'icon/32.png',
        48: 'icon/48.png',
        128: 'icon/128.png',
      },
    },
    web_accessible_resources: [
      {
        resources: ['content-scripts/reader.css', 'extractor.js'],
        matches: ['https://*/*', 'http://*/*'],
      },
    ],
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'",
    },
  },
});
