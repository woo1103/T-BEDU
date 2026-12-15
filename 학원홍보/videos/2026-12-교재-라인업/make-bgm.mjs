// 잔잔한 배경음악(저작권 걱정 없는 직접 합성)을 public/bgm.wav 로 만든다.
// node make-bgm.mjs
import { writeFileSync } from 'node:fs';

const SR = 44100, DUR = 30, N = SR * DUR;
const L = new Float32Array(N), R = new Float32Array(N);
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// 4초마다 바뀌는 화음 (Cmaj9 – Am9 – Fmaj7 – G6, 두 바퀴 조금 안 됨)
const chords = [
  [48, 55, 64, 71, 74], [45, 52, 60, 67, 71], [41, 48, 57, 64, 67], [43, 50, 59, 64, 69],
  [48, 55, 64, 71, 74], [45, 52, 60, 67, 71], [41, 48, 57, 64, 69], [43, 50, 59, 62, 67],
];
const CH = 3.75; // 화음 길이(초)

// 패드: 화음마다 겹쳐 들어오고 빠지는 부드러운 사인파
chords.forEach((c, i) => {
  const t0 = i * CH, t1 = t0 + CH + 1.2;
  c.forEach((m, k) => {
    const f = hz(m), det = 1 + (k % 2 ? 0.0015 : -0.0015);
    const s0 = Math.floor(t0 * SR), s1 = Math.min(N, Math.floor(t1 * SR));
    for (let s = s0; s < s1; s++) {
      const t = (s - s0) / SR, len = t1 - t0;
      const env = Math.min(1, t / 1.0) * Math.min(1, (len - t) / 1.2);
      const ph = 2 * Math.PI * f * t;
      const v = (Math.sin(ph) + 0.18 * Math.sin(2 * ph * det) + 0.06 * Math.sin(3 * ph)) * env * (m < 50 ? 0.16 : 0.09);
      const pan = (k / (c.length - 1)) - 0.5;
      L[s] += v * (1 - pan * 0.5); R[s] += v * (1 + pan * 0.5);
    }
  });
});

// 벨 아르페지오: 8분음표, 작게 + 메아리
const step = 60 / 76 / 2;
for (let i = 0; i * step < DUR - 2.5; i++) {
  const t0 = i * step, c = chords[Math.min(chords.length - 1, Math.floor(t0 / CH))];
  const pattern = [2, 3, 4, 3, 2, 4, 3, 4];
  const m = c[pattern[i % 8]] + 12;
  const f = hz(m);
  for (const [delay, gain, side] of [[0, 1, 0], [step * 3, 0.35, 1], [step * 6, 0.15, -1]]) {
    const s0 = Math.floor((t0 + delay) * SR);
    for (let s = s0; s < Math.min(N, s0 + SR * 1.6); s++) {
      const t = (s - s0) / SR;
      const env = Math.exp(-t * 3.2) * Math.min(1, t / 0.004);
      const v = (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(2 * Math.PI * f * 2.01 * t) * Math.exp(-t * 6)) * env * 0.045 * gain;
      L[s] += v * (1 - side * 0.4); R[s] += v * (1 + side * 0.4);
    }
  }
}

// 페이드 인·아웃 + 정규화
let peak = 0;
for (let s = 0; s < N; s++) {
  const t = s / SR;
  const g = Math.min(1, t / 1.5) * Math.min(1, (DUR - t) / 3);
  L[s] *= g; R[s] *= g;
  peak = Math.max(peak, Math.abs(L[s]), Math.abs(R[s]));
}
const norm = 0.5 / peak;
const buf = Buffer.alloc(44 + N * 4);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVE', 8);
buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
for (let s = 0; s < N; s++) {
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[s] * norm)) * 32767), 44 + s * 4);
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[s] * norm)) * 32767), 46 + s * 4);
}
writeFileSync(new URL('./public/bgm.wav', import.meta.url), buf);
console.log('bgm.wav', (buf.length / 1e6).toFixed(1), 'MB');
