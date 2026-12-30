import { defineConfig } from 'wxt';
import solidPlugin from '@solidjs/vite-plugin';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  vite: () => ({
    plugins: [solidPlugin(), tailwindcss()],
    build: {
      target: 'esnext',
    },
  }),
  manifest: {
    name: 'WebReader',
    description:
      'Selectively extract meaningful web content and read it aloud with local Sidecar and on-device TTS.',
    permissions: ['activeTab', 'scripting', 'sidePanel', 'offscreen', 'storage'],
    optional_host_permissions: [
      'http://localhost/*',
      'http://127.0.0.1/*',
      'https://*/*',
    ],
    action: {
      default_title: 'Read page with WebReader',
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
