import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildSpeechChunks } from '../src/extractor/speech-preprocessor';
import { CLOUD_TTS_PRESETS } from '../src/shared/catalog';
import { getMessages, MESSAGES, resolveUiLocale } from '../src/shared/i18n';
import {
  getCloudModelInfo,
  getLocalPresetInfo,
  getVoiceModeInfo,
  type LocalPresetInfoKey,
} from '../src/shared/model-info';
import {
  applyModelStatusToSnapshot,
  applyProgressTransition,
  createEmptySnapshot,
  createSwitchingNotice,
  formatEngineStatusLine,
  formatErrorReason,
  formatSynthesisFallbackNotice,
  getCloudTtsStatusBadge,
} from '../src/shared/state-transitions';
import {
  createRecommendedSettings,
  DEFAULT_CLOUD_TTS_CONFIG,
  DEFAULT_SETTINGS,
  loadSettings,
} from '../src/shared/storage';
import {
  applyDocumentTheme,
  getExtensionIconSrc,
  resolveTheme,
} from '../src/shared/theme';
import type { LocalModelStatusMap, ReadableBlock, SpeechChunk, TtsRoutingMode } from '../src/shared/types';
import { TtsRouter, type TtsProvider } from '../src/tts/provider';

function makeStub(id: TtsProvider['id'], ready: boolean): TtsProvider {
  return {
    id,
    label: id,
    mode: id === 'web-speech' ? 'direct' : 'audio',
    isReady: async () => ready,
  };
}

describe('theme and i18n', () => {
  it('resolves theme modes cleanly and applies document root attributes', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');

    applyDocumentTheme('light', document);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe('light');

    applyDocumentTheme('dark', document);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('resolves browser and explicit UI locales deterministically', () => {
    expect(resolveUiLocale('auto', 'en-US')).toBe('en');
    expect(resolveUiLocale('auto', 'en')).toBe('en');
    expect(resolveUiLocale('auto', 'ja')).toBe('en');
    expect(resolveUiLocale('auto', 'zh-CN')).toBe('zh');
    expect(resolveUiLocale('auto', 'zh-TW')).toBe('zh');
    expect(resolveUiLocale('en', 'zh-CN')).toBe('en');
    expect(resolveUiLocale('zh', 'en-US')).toBe('zh');
  });

  it('formats English status lines, badges, notices, and transitions accurately', () => {
    const settings = createRecommendedSettings('macos');

    expect(formatEngineStatusLine(createEmptySnapshot(1, 'auto'), 'en')).toBe(
      'Smart Auto · Idle',
    );

    const playing = applyProgressTransition(
      createEmptySnapshot(1, 'auto'),
      {
        chunkIndex: 0,
        blockId: 'b-1',
        activeEngine: 'kokoro',
        activeBackend: 'WebGPU',
        status: 'playing',
        noticeMessage: null,
      },
      1000,
      'en',
    );
    expect(formatEngineStatusLine(playing, 'en')).toBe('Smart Auto → Kokoro (WebGPU) · Reading');

    const switched = applyProgressTransition(
      playing,
      {
        chunkIndex: 1,
        blockId: 'b-2',
        activeEngine: 'sidecar',
        activeBackend: 'Kokoro-82M',
        status: 'playing',
        noticeMessage: null,
      },
      2000,
      'en',
    );
    expect(switched.notice?.text).toBe('Switched to Local Acceleration');

    expect(createSwitchingNotice('sidecar', settings, 'en').text).toBe(
      'Switching to Local Acceleration (Kokoro-82M)…',
    );
    expect(
      getCloudTtsStatusBadge({ ...DEFAULT_CLOUD_TTS_CONFIG, apiKey: '' }, 'en'),
    ).toEqual({ ready: false, label: 'Not set' });
    expect(
      getCloudTtsStatusBadge(
        { ...DEFAULT_CLOUD_TTS_CONFIG, agreedHost: 'dashscope.aliyuncs.com', apiKey: 'sk-123' },
        'en',
      ),
    ).toEqual({ ready: true, label: 'Key set' });

    expect(formatErrorReason(new DOMException('aborted', 'AbortError'), undefined, 'en')).toBe(
      'Connection timed out',
    );
    expect(formatSynthesisFallbackNotice('HTTP 502.', 'en')).toBe(
      'Synthesis failed: HTTP 502. Using System Voice',
    );

    const downloadingSnap = {
      ...createEmptySnapshot(1, 'kokoro'),
      status: 'playing' as const,
      activeEngine: 'web-speech' as const,
    };
    const statuses: LocalModelStatusMap = {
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
        status: 'downloading',
        progress: 0.6,
        cachedBytes: 0,
        estimatedBytes: 339_000_000,
      },
    };
    const progressSnap = applyModelStatusToSnapshot(downloadingSnap, statuses, 3000, 'en');
    expect(progressSnap?.notice?.text).toBe(
      'Preparing Offline Bilingual (Kokoro) (60%) · Using System Voice meanwhile',
    );
  });

  it('localizes code block placeholder speech and router fallback notices in English', async () => {
    const blocks: ReadableBlock[] = [
      { id: 'b-1', tag: 'pre', text: 'const x = 1;', isCode: true },
    ];
    const enChunks = buildSpeechChunks(blocks, 'placeholder', undefined, 'en');
    expect(enChunks[0]).toMatchObject({
      text: getMessages('en').runtime.codePlaceholderSpeech,
      lang: 'en',
    });

    const router = new TtsRouter([makeStub('sidecar', false), makeStub('web-speech', true)]);
    const sampleChunk: SpeechChunk = {
      index: 0,
      blockId: 'b-1',
      sentenceIndex: 0,
      text: 'Hello world.',
      lang: 'en',
    };
    const decision = await router.resolve(sampleChunk, {
      ...DEFAULT_SETTINGS,
      language: 'en',
      routingMode: 'sidecar',
    });
    expect(decision.noticeMessage).toBe('Local Acceleration is offline. Using System Voice');
  });

  it('keeps Chrome _locales message files in sync with wxt.config.ts and bilingual dictionaries', () => {
    const enLocale = JSON.parse(
      readFileSync(resolve('public/_locales/en/messages.json'), 'utf8'),
    ) as Record<string, { message: string }>;
    const zhLocale = JSON.parse(
      readFileSync(resolve('public/_locales/zh_CN/messages.json'), 'utf8'),
    ) as Record<string, { message: string }>;

    expect(Object.keys(enLocale).sort()).toEqual(Object.keys(zhLocale).sort());
    for (const [key, entry] of Object.entries(enLocale)) {
      expect(entry.message.trim().length, `en _locales.${key}`).toBeGreaterThan(0);
    }
    for (const [key, entry] of Object.entries(zhLocale)) {
      expect(entry.message.trim().length, `zh_CN _locales.${key}`).toBeGreaterThan(0);
    }

    const wxtConfig = readFileSync(resolve('wxt.config.ts'), 'utf8');
    for (const match of wxtConfig.matchAll(/__MSG_([A-Za-z0-9_]+)__/g)) {
      const msgKey = match[1]!;
      expect(enLocale[msgKey]?.message, `en missing __MSG_${msgKey}__`).toBeTruthy();
      expect(zhLocale[msgKey]?.message, `zh_CN missing __MSG_${msgKey}__`).toBeTruthy();
    }

    // Verify top-level i18n dictionary key parity.
    expect(Object.keys(MESSAGES.en).sort()).toEqual(Object.keys(MESSAGES.zh).sort());
  });

  it('ships complete icon assets and provides bilingual info tooltips for all TTS models', () => {
    for (const path of [
      'icon/16.png',
      'icon/32.png',
      'icon/48.png',
      'icon/128.png',
    ]) {
      expect(existsSync(resolve('public', path)), `missing public/${path}`).toBe(true);
    }
    for (const size of [16, 32, 48, 128] as const) {
      expect(getExtensionIconSrc('light', size)).toBe(`/icon/${size}.png`);
      expect(getExtensionIconSrc('dark', size)).toBe(`/icon/${size}.png`);
    }

    const modes: TtsRoutingMode[] = ['auto', 'mili-tts', 'kokoro', 'sidecar', 'cloud-tts', 'web-speech'];
    const localPresets: LocalPresetInfoKey[] = ['mac-kokoro', 'mac-qwen3', 'win-kokoro', 'win-qwen3'];
    for (const loc of ['zh', 'en'] as const) {
      for (const mode of modes) {
        const info = getVoiceModeInfo(mode, loc);
        expect(info.title.length).toBeGreaterThan(0);
        expect(info.summary.length).toBeGreaterThan(0);
        expect(info.highlights.length).toBeGreaterThan(0);
      }
      for (const preset of localPresets) {
        const info = getLocalPresetInfo(preset, loc);
        expect(info.title.length).toBeGreaterThan(0);
        expect(info.highlights.length).toBeGreaterThan(0);
      }
      for (const cloudPreset of CLOUD_TTS_PRESETS) {
        for (const model of cloudPreset.models) {
          const info = getCloudModelInfo(cloudPreset.id, model.id, loc);
          expect(info.title.length).toBeGreaterThan(0);
          expect(info.summary.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('handles invalidated extension contexts safely in i18n and settings load', async () => {
    const prevChrome = (globalThis as { chrome?: unknown }).chrome;
    const throwInvalidated = () => {
      throw new Error('Extension context invalidated.');
    };
    (globalThis as { chrome?: unknown }).chrome = {
      i18n: { getUILanguage: throwInvalidated },
      storage: {
        local: { get: throwInvalidated },
        onChanged: { addListener: throwInvalidated },
      },
    };
    try {
      expect(() => resolveUiLocale('auto')).not.toThrow();
      const settings = await loadSettings();
      expect(settings.routingMode).toBe(DEFAULT_SETTINGS.routingMode);
    } finally {
      (globalThis as { chrome?: unknown }).chrome = prevChrome;
    }
  });
});
