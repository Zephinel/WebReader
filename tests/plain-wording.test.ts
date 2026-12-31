import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CLOUD_TTS_PRESETS, LLM_PROVIDER_PRESETS } from '../src/shared/catalog';
import {
  createEmptySnapshot,
  createSwitchingNotice,
  ENGINE_FRIENDLY_LABELS,
  ENGINE_SHORT_LABELS,
  formatEngineStatusLine,
  formatSynthesisFallbackNotice,
  ROUTING_MODE_LABELS,
  STATUS_PHASE_LABELS,
  trimTrailingPunctuation,
} from '../src/shared/state-transitions';
import { createRecommendedSettings } from '../src/shared/storage';
import type { TtsProviderId, TtsRoutingMode } from '../src/shared/types';

const BANNED_UI_TERMS = [
  '系统 Web Speech',
  '端侧中文',
  '端侧双语',
  '端侧离线',
  'LLM Base URL',
  'LLM Model',
  'API Key 或端点',
  '接口 URL',
];

const ALL_PROVIDER_IDS: TtsProviderId[] = [
  'sidecar',
  'cloud-tts',
  'mili-tts',
  'kokoro',
  'web-speech',
];

const ALL_ROUTING_MODES: TtsRoutingMode[] = ['auto', ...ALL_PROVIDER_IDS];

describe('plain-wording UI vocabulary and edge-rendering guardrails', () => {
  it('maintains 1:1 key parity across engine label maps and bans developer jargon', () => {
    expect(Object.keys(ENGINE_SHORT_LABELS).sort()).toEqual([...ALL_PROVIDER_IDS].sort());
    expect(Object.keys(ENGINE_FRIENDLY_LABELS).sort()).toEqual([...ALL_PROVIDER_IDS].sort());
    expect(Object.keys(ROUTING_MODE_LABELS).sort()).toEqual([...ALL_ROUTING_MODES].sort());

    const allLabels = [
      ...Object.values(ROUTING_MODE_LABELS),
      ...Object.values(ENGINE_SHORT_LABELS),
      ...Object.values(ENGINE_FRIENDLY_LABELS),
      ...Object.values(STATUS_PHASE_LABELS),
    ];

    for (const label of allLabels) {
      expect(label.trim().length).toBeGreaterThan(0);
      expect(label).not.toContain('Sidecar');
      expect(label).not.toContain('Web Speech');
      expect(label).not.toContain('端侧');
    }
  });

  it('keeps Cloud TTS and LLM preset copy free of banned terms and broken punctuation', () => {
    for (const preset of CLOUD_TTS_PRESETS) {
      const texts = [
        preset.label,
        preset.shortLabel,
        preset.costHint,
        preset.voicePlaceholder ?? '',
        ...preset.models.map((m) => m.label),
        ...preset.voices.map((v) => v.label),
      ];
      for (const text of texts) {
        for (const banned of BANNED_UI_TERMS) {
          expect(text).not.toContain(banned);
        }
        expect(text).not.toContain('。）');
        expect(text).not.toContain('..');
      }
    }

    for (const preset of LLM_PROVIDER_PRESETS) {
      const texts = [preset.label, ...preset.models.map((m) => m.label)];
      for (const text of texts) {
        for (const banned of BANNED_UI_TERMS) {
          expect(text).not.toContain(banned);
        }
        expect(text).not.toContain('。）');
      }
    }
  });

  it('normalizes embedded error reasons without nested parentheses or doubled punctuation', () => {
    expect(trimTrailingPunctuation('mili-tts 引擎未初始化。')).toBe('mili-tts 引擎未初始化');
    expect(trimTrailingPunctuation('Network failed...')).toBe('Network failed');
    expect(trimTrailingPunctuation('   ')).toBe('');

    const cases = [
      '',
      '   ',
      'mili-tts 引擎未初始化。',
      'Network failed.',
      '阿里云百炼请求失败，HTTP 401（北京区与新加坡区 API Key 不通用）',
    ];

    for (const input of cases) {
      const notice = formatSynthesisFallbackNotice(input);
      expect(notice).toContain('音频合成失败：');
      expect(notice).toContain('已改用系统语音继续朗读');
      expect(notice).not.toContain('。）');
      expect(notice).not.toContain('。。');
      expect(notice).not.toContain('..');
      expect(notice).not.toContain('Web Speech');
    }
  });

  it('renders clean switching notices and status lines across all routing modes and edge states', () => {
    const settings = createRecommendedSettings('macos');
    const customSidecar = {
      ...settings,
      sidecar: { ...settings.sidecar, model: 'custom-local-model' },
    };

    for (const mode of ALL_ROUTING_MODES) {
      const notice = createSwitchingNotice(mode, customSidecar);
      expect(notice.text.length).toBeGreaterThan(0);
      expect(notice.text).not.toContain('Sidecar');
      expect(notice.text).not.toContain('Web Speech');
      expect(notice.text).not.toContain('端侧');

      const idleLine = formatEngineStatusLine(createEmptySnapshot(1, mode));
      expect(idleLine).toContain(ROUTING_MODE_LABELS[mode]);
      expect(idleLine).not.toContain('undefined');
      expect(idleLine).not.toContain('null');
    }

    const noBackend = {
      ...createEmptySnapshot(1, 'sidecar'),
      status: 'playing' as const,
      activeEngine: 'sidecar' as const,
      activeBackend: null,
    };
    expect(formatEngineStatusLine(noBackend)).toBe('本机加速 · 朗读中');
  });

  it('prevents banned UI terms from regressing in user-facing UI source files', () => {
    const uiFiles = [
      'entrypoints/sidepanel/App.tsx',
      'src/ui/FloatingPlayer.tsx',
      'src/ui/NoticeBanner.tsx',
      'src/shared/state-transitions.ts',
      'src/tts/provider.ts',
      'src/tts/audio-queue.ts',
      'src/tts/openai-sidecar-provider.ts',
      'src/tts/cloud-tts-provider.ts',
      'src/tts/mili-tts-provider.ts',
      'src/tts/kokoro-browser-provider.ts',
    ];

    for (const relPath of uiFiles) {
      const content = readFileSync(resolve(relPath), 'utf8');
      for (const banned of BANNED_UI_TERMS) {
        expect(content, `${relPath} should not contain "${banned}"`).not.toContain(banned);
      }
      expect(content, `${relPath} should not contain "。）"`).not.toContain('。）');
    }
  });
});
