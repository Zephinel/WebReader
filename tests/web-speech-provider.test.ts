import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChunkLang, SpeechChunk } from '../src/shared/types';
import { WebSpeechProvider } from '../src/tts/web-speech-provider';

type StubVoice = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'localService'>;

const REMOTE_ZH: StubVoice = { name: 'Remote zh', lang: 'zh-CN', localService: false };
const LOCAL_ZH: StubVoice = { name: 'Local zh', lang: 'zh-CN', localService: true };
const LOCAL_EN: StubVoice = { name: 'Local en', lang: 'en-US', localService: true };

class StubUtterance {
  voice: StubVoice | null = null;
  rate = 1;
  lang = '';
  onend: (() => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  constructor(readonly text: string) {}
}

function stubSynth(initial: StubVoice[]) {
  const target = new EventTarget();
  let voices = initial;
  const spoken: StubUtterance[] = [];
  const synth = Object.assign(target, {
    getVoices: () => voices,
    speak: (u: StubUtterance) => {
      spoken.push(u);
      queueMicrotask(() => u.onend?.());
    },
    cancel: vi.fn(),
  });
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', StubUtterance);
  return {
    spoken,
    loadVoices(next: StubVoice[]) {
      voices = next;
      target.dispatchEvent(new Event('voiceschanged'));
    },
  };
}

function chunk(lang: ChunkLang): SpeechChunk {
  return { index: 0, blockId: 'b0', text: 'text', lang } as SpeechChunk;
}

const opts = (locale: 'zh' | 'en' = 'zh', signal = new AbortController().signal) => ({
  rate: 1,
  locale,
  signal,
});

describe('WebSpeechProvider on-device voices (D-15)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('skips network voices that match the language first', async () => {
    const { spoken } = stubSynth([REMOTE_ZH, LOCAL_EN, LOCAL_ZH]);
    await new WebSpeechProvider().speakDirect(chunk('zh'), opts());
    expect(spoken.map((u) => u.voice?.name)).toEqual(['Local zh']);
  });

  it('never speaks when only network voices exist', async () => {
    const { spoken } = stubSynth([REMOTE_ZH]);
    const provider = new WebSpeechProvider();
    await expect(provider.speakDirect(chunk('zh'), opts('zh'))).rejects.toThrow('没有可用的本机系统语音');
    await expect(provider.speakDirect(chunk('zh'), opts('en'))).rejects.toThrow(
      'No on-device System Voice is available',
    );
    expect(spoken).toHaveLength(0);
  });

  it('waits for voices that load asynchronously', async () => {
    const { spoken, loadVoices } = stubSynth([]);
    const done = new WebSpeechProvider().speakDirect(chunk('zh'), opts());
    loadVoices([REMOTE_ZH, LOCAL_ZH]);
    await done;
    expect(spoken.map((u) => u.voice?.name)).toEqual(['Local zh']);
  });

  it('fails instead of using the browser default when no voices ever load', async () => {
    vi.useFakeTimers();
    const { spoken } = stubSynth([]);
    const result = expect(
      new WebSpeechProvider().speakDirect(chunk('zh'), opts()),
    ).rejects.toThrow('没有可用的本机系统语音');
    await vi.runAllTimersAsync();
    await result;
    expect(spoken).toHaveLength(0);
  });

  it('does not speak when stopped while voices load', async () => {
    const { spoken, loadVoices } = stubSynth([]);
    const controller = new AbortController();
    const done = new WebSpeechProvider().speakDirect(chunk('zh'), opts('zh', controller.signal));
    controller.abort();
    loadVoices([LOCAL_ZH]);
    await expect(done).rejects.toMatchObject({ name: 'AbortError' });
    expect(spoken).toHaveLength(0);
  });
});
