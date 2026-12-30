import type { MiliVoiceId } from './types';

export const MILI_VOICES: ReadonlyArray<{ id: MiliVoiceId; label: string }> = [
  { id: 'suqing', label: '苏青（女声·清晰）' },
  { id: 'linxi', label: '林溪（女声·柔和）' },
  { id: 'luchuan', label: '陆川（男声·沉稳）' },
];

export const KOKORO_VOICES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'zf_001', label: 'zf_001（中文女声·标准）' },
  { id: 'zf_002', label: 'zf_002（中文女声·温和）' },
  { id: 'zf_018', label: 'zf_018（中文女声·明快）' },
  { id: 'zm_009', label: 'zm_009（中文男声·稳重）' },
  { id: 'zm_010', label: 'zm_010（中文男声·自然）' },
  { id: 'af_maple', label: 'af_maple（美式女声）' },
];

export const SIDECAR_KOKORO_VOICES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'zf_xiaoxiao', label: '晓晓（中文女声·自然）' },
  { id: 'zf_xiaobei', label: '晓北（中文女声·明快）' },
  { id: 'zf_xiaoni', label: '晓妮（中文女声·温柔）' },
  { id: 'zf_xiaoyi', label: '晓伊（中文女声·清晰）' },
  { id: 'zm_yunjian', label: '云健（中文男声·沉稳）' },
  { id: 'zm_yunxi', label: '云希（中文男声·青年）' },
  { id: 'zm_yunyang', label: '云扬（中文男声·播音）' },
  { id: 'af_heart', label: 'Heart（美式女声）' },
];

export const SIDECAR_QWEN3_VOICES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'Vivian', label: 'Vivian（中文女声·明亮自然）' },
  { id: 'Serena', label: 'Serena（中文女声·温柔知性）' },
  { id: 'Uncle_Fu', label: '福叔（中文男声·醇厚沉稳）' },
  { id: 'Dylan', label: 'Dylan（中文男声·自然随和）' },
  { id: 'Eric', label: 'Eric（中文男声·活泼）' },
  { id: 'Ryan', label: 'Ryan（英文男声·有力）' },
  { id: 'Aiden', label: 'Aiden（英文男声·阳光）' },
];

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}
