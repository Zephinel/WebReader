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

/**
 * Tier 3 zero-download fallback using the browser's built-in Web Speech API (D-4).
 */
export class WebSpeechProvider implements TtsProvider {
  readonly id = 'web-speech' as const;
  readonly label = '系统语音';
  readonly mode = 'direct' as const;

  async isReady(): Promise<boolean> {
    return typeof globalThis.speechSynthesis !== 'undefined';
  }

  speakDirect(chunk: SpeechChunk, opts: SynthesizeOptions): Promise<DirectSpeechResult> {
    const locale = opts.locale ?? 'zh';
    return new Promise((resolve, reject) => {
      if (opts.signal.aborted) {
        reject(new DOMException('Aborted', 'AbortError'));
        return;
      }

      const synth = globalThis.speechSynthesis;
      if (!synth) {
        reject(
          new Error(
            pickLocaleText(
              locale,
              '当前浏览器不支持系统语音朗读',
              'This browser does not support System Voice playback',
            ),
          ),
        );
        return;
      }

      const utterance = new SpeechSynthesisUtterance(chunk.text);
      utterance.rate = Math.min(2, Math.max(0.5, opts.rate));
      utterance.lang = chunk.lang === 'en' ? 'en-US' : 'zh-CN';

      const voice = pickVoice(synth.getVoices(), chunk.lang);
      if (voice) utterance.voice = voice;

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
