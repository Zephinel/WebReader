import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Software that a bundled package carries inside its own files, where the build cannot see it. */
const CARRIED: Record<string, string[]> = {
  phonemizer: ['espeak-ng'],
  '@huggingface/transformers': ['@huggingface/jinja', '@huggingface/tokenizers'],
};

/** In every package: the runtime in `public/mili/`, and the base styles that Tailwind adds. */
const ALWAYS = ['mili-tts', 'tailwindcss'];

const bundled = new Set<string>();

/** Notes which npm packages end up in the extension. Use it for the pages and for the workers. */
export const recordBundledPackages = () => ({
  name: 'record-bundled-packages',
  generateBundle(_options: unknown, output: Record<string, { modules?: Record<string, unknown> }>) {
    for (const chunk of Object.values(output)) {
      for (const id of Object.keys(chunk.modules ?? {})) {
        const name = /.*node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(id)?.[1];
        if (name) bundled.add(name);
      }
    }
  },
});

/** `licences/` holds the texts that an npm package does not bring along. */
function readLicence(name: string): string {
  const own = resolve('licences', `${name}.txt`);
  if (existsSync(own)) return readFileSync(own, 'utf8');
  const dir = resolve('node_modules', name);
  const file = readdirSync(dir).find((entry) => /^licen[cs]e/i.test(entry));
  if (!file) throw new Error(`${name} is in the extension, but has no licence text. Add licences/${name}.txt`);
  return readFileSync(resolve(dir, file), 'utf8');
}

export function buildThirdPartyNotices(): string {
  const names = new Set(ALWAYS);
  for (const name of bundled) {
    names.add(name);
    for (const carried of CARRIED[name] ?? []) names.add(carried);
  }
  const sections = [...names].sort().map((name) => `${'='.repeat(80)}\n${name}\n${'='.repeat(80)}\n\n${readLicence(name).trim()}\n`);
  return `WebReader contains the software below. Each part keeps its own licence.\n\n${sections.join('\n')}`;
}
