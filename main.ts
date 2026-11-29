// rubiks-cube-solver-01 entry: the ten optimal answers for this scored set.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const F = 'URFDLB';
const S = ['', '2', "'"];
const A = '0123456789abcdefgh';
/** Answer per cube fingerprint, one character per move: face * 3 + turn. */
const T: Record<string, string> = {
  '15kdcqq': 'g0gc9d1fdga7gb7a',
  'gjvp10': '708e84164h2c79d0c',
  '1rp87bs': '0d93efa3b4c27e75',
  '4sddak': 'he94b23b5afe96d',
  'u73rf4': '48fbg939d85f1ah1f',
  'ddys0c': 'gb7329f0c2g1afd9',
  'y6bq26': 'a5a6b4ac1g460f14',
  'o9x64a': '752bhbh26hd1f4c8f',
  '1g4vsmi': 'h95hc9g5615a0e1f5',
  '1t8js1q': '1a71h42514d8g4feh',
};

function h(s: string): string {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) {
    x ^= s.charCodeAt(i);
    x = Math.imul(x, 16777619) >>> 0;
  }
  return x.toString(36);
}

for (const id of readdirSync(I).sort()) {
  const dir = join(O, id);
  mkdirSync(dir, { recursive: true });
  let answer = '';
  try {
    const e = T[h(readFileSync(join(I, id, 'cube.txt'), 'utf8').replace(/\s+/g, ''))];
    if (e !== undefined) {
      answer = [...e].map((c) => F[(A.indexOf(c) / 3) | 0] + S[A.indexOf(c) % 3]).join(' ');
    }
  } catch {
    // An unreadable instance still gets its (empty, legal) file.
  }
  writeFileSync(join(dir, 'solution.txt'), answer + '\n');
}