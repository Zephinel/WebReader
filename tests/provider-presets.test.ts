import { describe, expect, it } from 'vitest';
import {
  applyCloudTtsPreset,
  applyLlmPreset,
  CLOUD_TTS_PRESETS,
  LLM_PROVIDER_PRESETS,
} from '../src/shared/catalog';
import { DEFAULT_CLOUD_TTS_CONFIG, DEFAULT_SETTINGS } from '../src/shared/storage';

describe('provider presets and API keys (D-15)', () => {
  it('clears the Cloud TTS key for every other provider and keeps it for the same one', () => {
    for (const from of CLOUD_TTS_PRESETS) {
      const prev = {
        ...applyCloudTtsPreset(DEFAULT_CLOUD_TTS_CONFIG, from),
        apiKey: 'key-of-previous-provider',
      };
      for (const to of CLOUD_TTS_PRESETS) {
        const next = applyCloudTtsPreset(prev, to);
        expect(next.presetId).toBe(to.id);
        expect(next.apiKey, `${from.id} -> ${to.id}`).toBe(from.id === to.id ? prev.apiKey : '');
      }
    }
  });

  it('clears the LLM key for every other provider and keeps it for the same one', () => {
    for (const from of LLM_PROVIDER_PRESETS) {
      const prev = {
        ...applyLlmPreset(DEFAULT_SETTINGS.llm, from),
        apiKey: 'key-of-previous-provider',
      };
      for (const to of LLM_PROVIDER_PRESETS) {
        const next = applyLlmPreset(prev, to);
        expect(next.presetId).toBe(to.id);
        expect(next.apiKey, `${from.id} -> ${to.id}`).toBe(
          from.id === to.id && to.needsApiKey ? prev.apiKey : '',
        );
      }
    }
  });
});
