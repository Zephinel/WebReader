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
  readonly label = 'System Web Speech';
  readonly mode = 'direct' as const;

  async isReady(): Promise<boolean> {
    return typeof globalThis.speechSynthesis !== 'undefined';
  }

  speakDirect(chunk: SpeechChunk, opts: SynthesizeOptions): Promise<DirectSpeechResult> {
    return new Promise((resolve, reject) => {
      if (opts.signal.aborted) {
        reject(new DOMException('Aborted', 'AbortError'));
        return;
      }

      const synth = globalThis.speechSynthesis;
      if (!synth) {
        reject(new Error('Web Speech API is unavailable in this environment.'));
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
        reject(new Error(`Web Speech synthesis error: ${event.error}`));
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
