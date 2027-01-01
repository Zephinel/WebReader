import { pickLocaleText } from '../shared/i18n';
import type { ChunkLang, SpeechChunk } from '../shared/types';
import type { DirectSpeechResult, SynthesizeOptions, TtsProvider } from './provider';

function pickVoice(voices: SpeechSynthesisVoice[], lang: ChunkLang): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;
  if (lang === 'en') {
    return (
      voices.find((v) => v.lang.toLowerCase().startsWith('en-us')) ??
      voices.find((v) => v.lang.toLowerCase().startsWith('en')) ??
      voices[0] ??
      null
    );
  }
  return (
    voices.find((v) => v.lang.toLowerCase().startsWith('zh-cn')) ??
    voices.find((v) => v.lang.toLowerCase().startsWith('zh')) ??
    voices[0] ??
    null
  );
}

const VOICES_LOAD_TIMEOUT_MS = 1_000;

/** Chrome fills `getVoices()` asynchronously, so wait briefly for `voiceschanged` when it is empty. */
function loadVoices(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
  const voices = synth.getVoices();
  if (voices.length > 0) return Promise.resolve(voices);
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      synth.removeEventListener('voiceschanged', finish);
      resolve(synth.getVoices());
    };
    const timer = setTimeout(finish, VOICES_LOAD_TIMEOUT_MS);
    synth.addEventListener('voiceschanged', finish);
  });
}

/**
 * Tier 3 zero-download fallback using the browser's built-in Web Speech API (D-4).
 * Speaks only with on-device voices (`localService`), because network voices send the text to a
 * remote service (D-15).
 */
export class WebSpeechProvider implements TtsProvider {
  readonly id = 'web-speech' as const;
  readonly label = '系统语音';
  readonly mode = 'direct' as const;

  async isReady(): Promise<boolean> {
    return typeof globalThis.speechSynthesis !== 'undefined';
  }

  async speakDirect(chunk: SpeechChunk, opts: SynthesizeOptions): Promise<DirectSpeechResult> {
    const locale = opts.locale ?? 'zh';
    if (opts.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const synth = globalThis.speechSynthesis;
    if (!synth) {
      throw new Error(
        pickLocaleText(
          locale,
          '当前浏览器不支持系统语音朗读',
          'This browser does not support System Voice playback',
        ),
      );
    }

    const voices = await loadVoices(synth);
    if (opts.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const voice = pickVoice(
      voices.filter((v) => v.localService),
      chunk.lang,
    );
    // Never speak without an explicit voice: the browser default can be a network voice.
    if (!voice) {
      throw new Error(
        pickLocaleText(
          locale,
          '没有可用的本机系统语音，请安装系统语音包或改用其他语音',
          'No on-device System Voice is available. Install a system voice pack or choose another voice',
        ),
      );
    }

    return new Promise((resolve, reject) => {
      const utterance = new SpeechSynthesisUtterance(chunk.text);
      utterance.rate = Math.min(2, Math.max(0.5, opts.rate));
      utterance.lang = chunk.lang === 'en' ? 'en-US' : 'zh-CN';

      utterance.voice = voice;

      const onAbort = () => {
        synth.cancel();
        reject(new DOMException('Aborted', 'AbortError'));
      };
      opts.signal.addEventListener('abort', onAbort, { once: true });

      utterance.onend = () => {
        opts.signal.removeEventListener('abort', onAbort);
        resolve({ kind: 'direct' });
      };
      utterance.onerror = (event) => {
        opts.signal.removeEventListener('abort', onAbort);
        if (event.error === 'canceled' || event.error === 'interrupted') {
          reject(new DOMException('Aborted', 'AbortError'));
          return;
        }
        const errorMapZh: Record<string, string> = {
          'not-allowed': '浏览器阻止了语音播放',
          'audio-busy': '音频设备正忙',
          'audio-hardware': '音频设备不可用',
          network: '网络异常',
          'synthesis-unavailable': '语音服务不可用',
          'synthesis-failed': '语音合成失败',
          'language-unavailable': '当前语言缺少系统语音包',
          'voice-unavailable': '当前音色不可用',
          'text-too-long': '当前段落过长',
          'invalid-argument': '朗读参数无效',
        };
        const errorMapEn: Record<string, string> = {
          'not-allowed': 'browser blocked audio playback',
          'audio-busy': 'audio device is busy',
          'audio-hardware': 'audio hardware unavailable',
          network: 'network error',
          'synthesis-unavailable': 'speech service unavailable',
          'synthesis-failed': 'speech synthesis failed',
          'language-unavailable': 'no system voice installed for this language',
          'voice-unavailable': 'selected voice is unavailable',
          'text-too-long': 'paragraph is too long',
          'invalid-argument': 'invalid playback parameters',
        };
        const reason =
          locale === 'en'
            ? (errorMapEn[event.error] ?? 'playback failed')
            : (errorMapZh[event.error] ?? '播放失败');
        reject(
          new Error(
            pickLocaleText(
              locale,
              `系统语音朗读出错（${reason}）`,
              `System Voice playback error (${reason})`,
            ),
          ),
        );
      };

      synth.speak(utterance);
    });
  }

  pause(): void {
    globalThis.speechSynthesis?.pause();
  }

  resume(): void {
    globalThis.speechSynthesis?.resume();
  }

  stop(): void {
    globalThis.speechSynthesis?.cancel();
  }
}
