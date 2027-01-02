import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CLOUD_TTS_PRESETS, LLM_PROVIDER_PRESETS } from '../src/shared/catalog';
import { MESSAGES } from '../src/shared/i18n';
import {
  applyModelStatusToSnapshot,
  createEmptySnapshot,
  createSwitchingNotice,
  ENGINE_FRIENDLY_LABELS,
  ENGINE_SHORT_LABELS,
  formatEngineStatusLine,
  formatErrorReason,
  formatSynthesisFallbackNotice,
  getCloudTtsStatusBadge,
  ROUTING_MODE_LABELS,
  STATUS_PHASE_LABELS,
  trimTrailingPunctuation,
} from '../src/shared/state-transitions';
import { createRecommendedSettings, DEFAULT_CLOUD_TTS_CONFIG } from '../src/shared/storage';
import type { LocalModelStatusMap, PlaybackStatus, TtsProviderId, TtsRoutingMode } from '../src/shared/types';

interface PlainWordingConfig {
  terminology: Array<{
    prefer: string;
    avoid: string[];
    surfaces?: string[];
    caseSensitive?: boolean;
  }>;
  extraRules: Array<{
    id: string;
    name: string;
    pattern: string;
    surfaces?: string[];
  }>;
  excludeBlocks?: Array<{
    file: string;
    start: string;
    end: string | null;
  }>;
}

const config = JSON.parse(
  readFileSync(resolve('plain-wording.json'), 'utf8'),
) as PlainWordingConfig;

const UI_BANNED_RULES = config.terminology
  .filter((entry) => !entry.surfaces || entry.surfaces.includes('ui'))
  .flatMap((entry) =>
    entry.avoid.map((term) => ({
      term,
      caseSensitive: Boolean(entry.caseSensitive),
    })),
  );

function containsBannedTerm(text: string, rule: { term: string; caseSensitive: boolean }): boolean {
  return rule.caseSensitive
    ? text.includes(rule.term)
    : text.toLowerCase().includes(rule.term.toLowerCase());
}

const UI_EXTRA_REGEXES = config.extraRules
  .filter((rule) => !rule.surfaces || rule.surfaces.includes('ui'))
  .map((rule) => ({ id: rule.id, regex: new RegExp(rule.pattern) }));

/**
 * Single-pass lexer that strips `//` and `/* *\/` comments cleanly (without corrupting
 * `/*` inside string literals or template expressions) and extracts user-facing string
 * literals plus JSX inner text while ignoring imports, CSS class attributes, and console logs.
 */
function extractUiCheckableSource(relPath: string): string {
  const raw = readFileSync(resolve(relPath), 'utf8');
  const lines = raw.split('\n');
  const blockRules = (config.excludeBlocks ?? []).filter((b) => b.file === relPath);

  let excluding = false;
  let activeEnd: string | null = null;
  const kept: string[] = [];

  for (const line of lines) {
    if (!excluding) {
      const hit = blockRules.find((b) => line.includes(b.start));
      if (hit) {
        excluding = true;
        activeEnd = hit.end;
        continue;
      }
      if (/^\s*(import\b|export\s+.*\bfrom\b|console\.(warn|error|log|info|debug)\()/.test(line)) {
        continue;
      }
      kept.push(line);
    } else if (activeEnd && line.includes(activeEnd)) {
      excluding = false;
      activeEnd = null;
      kept.push(line);
    }
  }

  const src = kept.join('\n');
  const fragments: string[] = [];
  let stripped = '';

  let i = 0;
  const scanRange = (endOnBrace: boolean): void => {
    let braceDepth = endOnBrace ? 1 : 0;
    while (i < src.length) {
      const ch = src[i];
      const next = src[i + 1];

      // Line comment
      if (ch === '/' && next === '/') {
        while (i < src.length && src[i] !== '\n') i += 1;
        continue;
      }
      // Block comment
      if (ch === '/' && next === '*') {
        i += 2;
        while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i += 1;
        i += 2;
        continue;
      }
      // Single or double quoted string literal
      if (ch === "'" || ch === '"') {
        const quote = ch;
        const before = src.slice(Math.max(0, i - 24), i);
        const isNonUiAttr = /\b(class|className|style|d|viewBox|points|from)\s*=\s*$/.test(before);
        i += 1;
        let buf = '';
        while (i < src.length && src[i] !== quote) {
          if (src[i] === '\\' && i + 1 < src.length) {
            buf += src[i + 1];
            i += 2;
          } else {
            buf += src[i];
            i += 1;
          }
        }
        i += 1; // closing quote
        if (!endOnBrace) stripped += `${quote}${quote}`;
        const trimmed = buf.trim();
        if (!isNonUiAttr && trimmed && !/^(https?:|chrome:|\/|\.\.?\/)/.test(trimmed)) {
          fragments.push(trimmed);
        }
        continue;
      }
      // Template literal (recursively scans nested strings inside `${...}` expressions)
      if (ch === '`') {
        i += 1;
        let buf = '';
        while (i < src.length && src[i] !== '`') {
          if (src[i] === '\\' && i + 1 < src.length) {
            buf += src[i + 1];
            i += 2;
          } else if (src[i] === '$' && src[i + 1] === '{') {
            if (buf.trim()) fragments.push(buf.trim());
            buf = '';
            i += 2;
            scanRange(true);
          } else {
            buf += src[i];
            i += 1;
          }
        }
        i += 1;
        if (buf.trim()) fragments.push(buf.trim());
        if (!endOnBrace) stripped += '``';
        continue;
      }

      if (endOnBrace) {
        if (ch === '{') braceDepth += 1;
        else if (ch === '}') {
          braceDepth -= 1;
          i += 1;
          if (braceDepth === 0) return;
          continue;
        }
      } else {
        stripped += ch;
      }
      i += 1;
    }
  };

  scanRange(false);

  if (relPath.endsWith('.tsx')) {
    const jsxStart = stripped.search(/return\s*\(\s*\n\s*</);
    const jsxSlice = jsxStart >= 0 ? stripped.slice(jsxStart) : stripped;
    for (const m of jsxSlice.matchAll(/(?<!=)>([^<>{}]+)</g)) {
      const text = (m[1] ?? '').trim();
      if (!text || /^(return\b|const\b|let\b|if\b|\?\s*``|\)\s*:)/.test(text)) continue;
      fragments.push(text);
    }
  }

  return fragments.join('\n');
}

describe('plain-wording UI vocabulary and edge-rendering guardrails', () => {
  it('maintains 1:1 key parity across exported engine/routing label maps and bans developer jargon', () => {
    const shortKeys = Object.keys(ENGINE_SHORT_LABELS).sort() as TtsProviderId[];
    const friendlyKeys = Object.keys(ENGINE_FRIENDLY_LABELS).sort() as TtsProviderId[];
    const routingKeys = Object.keys(ROUTING_MODE_LABELS).sort() as TtsRoutingMode[];

    expect(shortKeys).toEqual(friendlyKeys);
    expect(routingKeys).toEqual(['auto', ...shortKeys].sort());

    const allLabels = [
      ...Object.values(ROUTING_MODE_LABELS),
      ...Object.values(ENGINE_SHORT_LABELS),
      ...Object.values(ENGINE_FRIENDLY_LABELS),
      ...Object.values(STATUS_PHASE_LABELS),
      ...Object.values(MESSAGES.en.routingModes),
      ...Object.values(MESSAGES.en.engineShort),
      ...Object.values(MESSAGES.en.engineFriendly),
      ...Object.values(MESSAGES.en.statusPhase),
    ];

    for (const label of allLabels) {
      expect(label.trim().length).toBeGreaterThan(0);
      for (const rule of UI_BANNED_RULES) {
        expect(containsBannedTerm(label, rule), `label "${label}" hit "${rule.term}"`).toBe(false);
      }
    }
  });

  it('keeps Cloud TTS and LLM preset copy free of banned terms and broken punctuation', () => {
    for (const preset of CLOUD_TTS_PRESETS) {
      const texts = [
        preset.label,
        preset.labelEn,
        preset.shortLabel,
        preset.shortLabelEn,
        preset.costHint,
        preset.costHintEn,
        preset.voicePlaceholder ?? '',
        preset.voicePlaceholderEn ?? '',
        ...preset.models.flatMap((m) => [m.label, m.labelEn ?? '']),
        ...preset.voices.flatMap((v) => [v.label, v.labelEn ?? '']),
      ];
      for (const text of texts) {
        for (const rule of UI_BANNED_RULES) {
          expect(containsBannedTerm(text, rule), `Cloud TTS preset ${preset.id} hit "${rule.term}"`).toBe(false);
        }
        for (const rule of UI_EXTRA_REGEXES) {
          expect(rule.regex.test(text), `${rule.id} in ${text}`).toBe(false);
        }
        expect(text).not.toContain('..');
      }
    }

    for (const preset of LLM_PROVIDER_PRESETS) {
      const texts = [
        preset.label,
        preset.labelEn,
        ...preset.models.flatMap((m) => [m.label, m.labelEn ?? '']),
      ];
      for (const text of texts) {
        for (const rule of UI_BANNED_RULES) {
          expect(containsBannedTerm(text, rule), `LLM preset ${preset.id} hit "${rule.term}"`).toBe(false);
        }
        for (const rule of UI_EXTRA_REGEXES) {
          expect(rule.regex.test(text), `${rule.id} in ${text}`).toBe(false);
        }
      }
    }
  });

  it('computes accurate Cloud TTS card badges for empty, custom, and keyed states', () => {
    expect(getCloudTtsStatusBadge({ ...DEFAULT_CLOUD_TTS_CONFIG, apiKey: '' })).toEqual({
      ready: false,
      label: '待配置',
    });
    expect(
      getCloudTtsStatusBadge({
        ...DEFAULT_CLOUD_TTS_CONFIG,
        agreedHost: 'dashscope.aliyuncs.com',
        apiKey: 'sk-test',
      }),
    ).toEqual({
      ready: true,
      label: '已填 Key',
    });
    // Key present but model or baseUrl missing must NOT falsely show ready.
    expect(
      getCloudTtsStatusBadge({ ...DEFAULT_CLOUD_TTS_CONFIG, apiKey: 'sk-test', model: '' }),
    ).toEqual({ ready: false, label: '待配置' });
    expect(
      getCloudTtsStatusBadge({ ...DEFAULT_CLOUD_TTS_CONFIG, apiKey: 'sk-test', baseUrl: '' }),
    ).toEqual({ ready: false, label: '待配置' });
    // Custom preset with empty URL/model must NOT falsely show ready.
    expect(
      getCloudTtsStatusBadge({
        ...DEFAULT_CLOUD_TTS_CONFIG,
        presetId: 'custom',
        baseUrl: '',
        model: '',
        apiKey: '',
      }),
    ).toEqual({ ready: false, label: '待配置' });
    // Custom preset with URL + model (e.g. keyless gateway) shows 已配置.
    expect(
      getCloudTtsStatusBadge({
        ...DEFAULT_CLOUD_TTS_CONFIG,
        presetId: 'custom',
        baseUrl: 'https://tts.example.com/v1/audio/speech',
        agreedHost: 'tts.example.com',
        model: 'my-tts',
        apiKey: '',
      }),
    ).toEqual({ ready: true, label: '已配置' });
  });

  it('normalizes AbortError and period-terminated errors without nested parentheses or doubled punctuation', () => {
    expect(trimTrailingPunctuation('mili-tts 引擎未初始化。')).toBe('mili-tts 引擎未初始化');
    expect(trimTrailingPunctuation('Network failed...')).toBe('Network failed');
    expect(trimTrailingPunctuation('   ')).toBe('');

    const abortErr = new DOMException('The user aborted a request.', 'AbortError');
    expect(formatErrorReason(abortErr)).toBe('连接超时');
    expect(formatErrorReason(new Error('Failed to fetch.'))).toBe('Failed to fetch');
    expect(formatErrorReason('')).toBe('网络异常');

    const cases = [
      '',
      '   ',
      'mili-tts 引擎未初始化。',
      'Network failed.',
      '阿里云百炼请求失败，HTTP 401（北京区与新加坡区 API Key 不通用）',
    ];

    for (const input of cases) {
      const notice = formatSynthesisFallbackNotice(input);
      expect(notice).toContain('合成失败：');
      expect(notice).toContain('已改用系统语音');
      expect(notice).not.toContain('。）');
      expect(notice).not.toContain('.）');
      expect(notice).not.toContain('。。');
      expect(notice).not.toContain('..');
      expect(notice).not.toContain('Web Speech');
    }

    // applyModelStatusToSnapshot strips trailing punctuation on error messages.
    const activeSnap = {
      ...createEmptySnapshot(1, 'kokoro'),
      status: 'playing' as const,
      activeEngine: 'web-speech' as const,
      notice: { kind: 'progress' as const, text: '正在准备…', progress: 0.5 },
    };
    const errStatuses: LocalModelStatusMap = {
      'mili-tts': {
        id: 'mili-tts',
        label: 'mili-tts',
        status: 'not-downloaded',
        progress: 0,
        cachedBytes: 0,
        estimatedBytes: 7_000_000,
      },
      kokoro: {
        id: 'kokoro',
        label: 'Kokoro',
        status: 'error',
        progress: 0,
        cachedBytes: 0,
        estimatedBytes: 339_000_000,
        errorMessage: '模型下载失败。',
      },
    };
    const updated = applyModelStatusToSnapshot(activeSnap, errStatuses);
    expect(updated?.notice?.text).toBe('离线双语 (Kokoro) 准备失败：模型下载失败');
  });

  it('renders clean switching notices and status lines across all routing modes, statuses, and empty-model edge cases', () => {
    const settings = createRecommendedSettings('macos');
    const customEmpty = {
      ...settings,
      sidecar: { ...settings.sidecar, model: 'custom-local-model' },
      cloudTts: { ...settings.cloudTts, model: '' },
    };

    const routingModes = Object.keys(ROUTING_MODE_LABELS) as TtsRoutingMode[];
    const statuses = Object.keys(STATUS_PHASE_LABELS) as PlaybackStatus[];

    for (const mode of routingModes) {
      const notice = createSwitchingNotice(mode, customEmpty);
      expect(notice.text.length).toBeGreaterThan(0);
      expect(notice.text).not.toContain('(云端 TTS)');
      for (const rule of UI_BANNED_RULES) {
        expect(containsBannedTerm(notice.text, rule)).toBe(false);
      }

      for (const status of statuses) {
        const line = formatEngineStatusLine({
          ...createEmptySnapshot(1, mode),
          status,
          activeEngine: status === 'idle' ? null : 'sidecar',
          activeBackend: null,
        });
        expect(line).not.toContain('undefined');
        expect(line).not.toContain('null');
      }
    }

    expect(createSwitchingNotice('cloud-tts', customEmpty).text).toBe('正在切换至云端 TTS…');
    expect(
      createSwitchingNotice('cloud-tts', {
        ...customEmpty,
        cloudTts: { ...customEmpty.cloudTts, model: 'qwen3-tts-flash' },
      }).text,
    ).toBe('正在切换至云端 TTS (qwen3-tts-flash)…');
  });

  it('verifies quoted UI button/section references match rendered controls verbatim in Side Panel', () => {
    const appSource =
      readFileSync(resolve('entrypoints/sidepanel/App.tsx'), 'utf8') +
      '\n' +
      readFileSync(resolve('entrypoints/sidepanel/SettingsTab.tsx'), 'utf8');
    const i18nSource = readFileSync(resolve('src/shared/i18n.ts'), 'utf8');
    const referencedZhLabels = [
      '正文',
      '设置',
      '开始朗读',
      'AI 精筛',
      'AI 正文精筛（可选）',
      '测试可用性',
      '下载 Gemini Nano',
    ];
    for (const label of referencedZhLabels) {
      expect(i18nSource, `i18n zh catalog must contain "${label}"`).toContain(label);
    }

    const referencedEnLabels = [
      'Article',
      'Settings',
      'Start Reading',
      'AI Filter',
      'AI Content Filter (Optional)',
      'Test Availability',
      'Download Gemini Nano',
    ];
    for (const label of referencedEnLabels) {
      expect(i18nSource, `i18n en catalog must contain "${label}"`).toContain(label);
    }

    for (const keyRef of [
      'm().header.tabReader',
      'm().header.tabSettings',
      'm().reader.startReading',
      'm().reader.aiFilter',
      'm().settings.aiDrawerTitle',
      'm().settings.testAvailability',
      'm().settings.downloadGeminiNano',
    ]) {
      expect(appSource, `Rendered Side Panel must bind ${keyRef}`).toContain(keyRef);
    }

    // Ensure no raw Markdown backticks appear inside JSX visible text in UI components.
    for (const tsxFile of [
      'entrypoints/sidepanel/App.tsx',
      'entrypoints/sidepanel/SettingsTab.tsx',
      'src/ui/FloatingPlayer.tsx',
      'src/ui/NoticeBanner.tsx',
    ]) {
      const src = readFileSync(resolve(tsxFile), 'utf8');
      for (const m of src.matchAll(/>([^<>{}]+)</g)) {
        const text = (m[1] ?? '').trim();
        expect(text, `${tsxFile} JSX text should not render raw backticks: ${text}`).not.toContain('`');
      }
    }
  });

  it('prevents banned UI terms and broken punctuation from regressing across all user-facing files', () => {
    const uiFiles = [
      'entrypoints/sidepanel/App.tsx',
      'entrypoints/sidepanel/SettingsTab.tsx',
      'entrypoints/background.ts',
      'entrypoints/offscreen/main.ts',
      'entrypoints/reader.content/index.tsx',
      'entrypoints/extractor.ts',
      'src/ui/FloatingPlayer.tsx',
      'src/ui/NoticeBanner.tsx',
      'src/ui/InfoTooltip.tsx',
      'src/ui/AudioWaveform.tsx',
      'src/ui/AgentLoader.tsx',
      'src/ui/agent-loader-engine.ts',
      'src/shared/i18n.ts',
      'src/shared/theme.ts',
      'src/shared/model-info.ts',
      'src/shared/state-transitions.ts',
      'src/shared/catalog.ts',
      'src/tts/provider.ts',
      'src/tts/audio-queue.ts',
      'src/tts/openai-sidecar-provider.ts',
      'src/tts/cloud-tts-provider.ts',
      'src/tts/mili-tts-provider.ts',
      'src/tts/kokoro-browser-provider.ts',
      'src/tts/model-cache.ts',
      'src/tts/web-speech-provider.ts',
      'src/tts/worker-local-provider.ts',
      'src/tts/local-tts.worker.ts',
      'src/extractor/llm-refiner.ts',
      'src/extractor/dom-extractor.ts',
      'src/extractor/speech-preprocessor.ts',
      'wxt.config.ts',
      'public/_locales/en/messages.json',
      'public/_locales/zh_CN/messages.json',
    ];

    for (const relPath of uiFiles) {
      const uiText = extractUiCheckableSource(relPath);
      for (const rule of UI_BANNED_RULES) {
        expect(
          containsBannedTerm(uiText, rule),
          `${relPath} UI strings should not contain "${rule.term}"`,
        ).toBe(false);
      }
      for (const rule of UI_EXTRA_REGEXES) {
        expect(rule.regex.test(uiText), `${relPath} violated ${rule.id}`).toBe(false);
      }
    }
  });
});
