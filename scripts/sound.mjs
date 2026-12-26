/**
 * 배경음악과 효과음을 굽는다 — `node scripts/sound.mjs [이름]`
 *
 * 남의 음원을 하나도 쓰지 않는다. 가락도 악기도 여기 적힌 대로 계산해서 만든다 —
 * 그래서 출시할 때 저작권을 따질 것이 없다. `public/sound`와 `src/lib/soundlist.ts`를 새로 쓴다.
 *
 * 되풀이되는 곡은 **앞뒤로 0.1초를 더 붙여** 굽는다. mp3는 앞에 빈 칸이 끼는데,
 * 곡이 원래 도돌이라 어디서 잘라도 길이만 맞으면 이음매가 없다.
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
const run = promisify(execFile);

const SR = 44100, PAD = 0.1, TAU = Math.PI * 2;
const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "public/sound");
const only = process.argv[2];

/* ── 주사위 (구울 때마다 같은 소리가 나와야 한다) ── */
let seed = 7;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const noise = () => rnd() * 2 - 1;

/* ── 음 이름 ── */
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = (s) => { const [, n, a, o] = s.match(/^([A-G])([#b]?)(-?\d)$/); return 12 * (+o + 1) + STEP[n] + (a === "#" ? 1 : a === "b" ? -1 : 0); };
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const QUAL = { "": [0, 4, 7], m: [0, 3, 7], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], 7: [0, 4, 7, 10], 9: [0, 4, 10, 14], sus: [0, 5, 7] };
const chord = (s) => {
  const [body, bass] = s.split("/"); const [, r, q] = body.match(/^([A-G][#b]?)(.*)$/);
  const root = midi(`${r}4`) % 12;
  return { root, tones: QUAL[q].map((x) => (root + x) % 12), bass: bass ? midi(`${bass}4`) % 12 : root, minor: q.startsWith("m") && q !== "maj7" };
};
/** 화음을 `lo` 위로 촘촘히 쌓는다 — 마디가 바뀌어도 손이 멀리 뛰지 않는다 */
const voicing = (c, lo) => c.tones.map((t) => lo + ((t - lo) % 12 + 12) % 12).sort((a, b) => a - b);
const low = (pc, lo) => lo + ((pc - lo) % 12 + 12) % 12;

/* ── 거르개 ── */
function biquad(x, type, f, q = 0.707, g = 0) {
  const w = TAU * Math.min(f, SR * 0.45) / SR, c = Math.cos(w), a = Math.sin(w) / (2 * q), A = 10 ** (g / 40);
  let b0, b1, b2, a0, a1, a2;
  if (type === "lp") { b1 = 1 - c; b0 = b2 = b1 / 2; a0 = 1 + a; a1 = -2 * c; a2 = 1 - a; }
  else if (type === "hp") { b1 = -(1 + c); b0 = b2 = -b1 / 2; a0 = 1 + a; a1 = -2 * c; a2 = 1 - a; }
  else if (type === "bp") { b0 = a; b1 = 0; b2 = -a; a0 = 1 + a; a1 = -2 * c; a2 = 1 - a; }
  else { b0 = 1 + a * A; b1 = -2 * c; b2 = 1 - a * A; a0 = 1 + a / A; a1 = -2 * c; a2 = 1 - a / A; }
  const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}

/* ── 악기 ── 한 주기를 표로 만들어 두고 읽는다 */
const table = (h) => { const N = 2048, t = new Float32Array(N + 1); for (let i = 0; i <= N; i++) for (let k = 0; k < h.length; k++) t[i] += h[k] * Math.sin(TAU * (k + 1) * i / N); return t; };
const read = (t, ph) => { const p = (ph - Math.floor(ph)) * 2048, i = p | 0; return t[i] + (t[i + 1] - t[i]) * (p - i); };
const saw = (n, tilt) => table(Array.from({ length: n }, (_, k) => (k + 1) ** -tilt));
const T = {
  pad: saw(10, 1.9), str: saw(16, 1.35), dull: saw(5, 1.7), bright: saw(16, 0.95),
  bass: table([1, 0.42, 0.16, 0.06]), organ: table([0.8, 1, 0.55, 0.5, 0, 0.28, 0, 0.24]), sine: table([1]),
};
const buf = (sec, fn) => { const a = new Float32Array(Math.ceil(sec * SR)); for (let i = 0; i < a.length; i++) a[i] = fn(i / SR, i); return a; };
const adsr = (t, d, a, r) => (t < a ? t / a : 1) * (t < d ? 1 : Math.max(0, 1 - (t - d) / r) ** 2);

const I = {
  piano(f, d, v) {
    const n = Math.min(12, Math.floor(9000 / f)), ph = Array.from({ length: n }, rnd);
    const dec = 2.6 * (220 / f) ** 0.45;
    return buf(Math.min(d + 0.5, 6), (t) => {
      let s = 0;
      for (let k = 1; k <= n; k++) {
        const e = 0.75 * Math.exp(-t * (1 + k * 0.55) / dec * 1.7) + 0.25 * Math.exp(-t * (0.5 + k * 0.2) / dec);
        s += k ** -(1.75 - v * 0.45) * e * Math.sin(TAU * (f * k * Math.sqrt(1 + 0.00035 * k * k) * t + ph[k - 1]));
      }
      return (s * Math.min(1, t / 0.004) + noise() * 0.05 * Math.exp(-t * 130)) * (t < d ? 1 : Math.exp(-(t - d) * 9)) * v * 0.6;
    });
  },
  /** 통기타 — 튕긴 줄이 저 혼자 울리다 잦아든다 */
  guitar(f, d, v) {
    const N = SR / f - 0.5, n = Math.ceil(N) + 2, line = new Float32Array(n); let lp = 0;
    for (let i = 0; i < n; i++) { lp += (noise() - lp) * (0.25 + v * 0.35); line[i] = lp; }
    let w = 0, prev = 0; const damp = 0.9965 - 0.0000025 * f;
    const y = buf(Math.min(d + 0.4, 3.2), (t) => {
      const p = w - N, q = Math.floor(p), fr = p - q, a = line[((q % n) + n) % n], b = line[(((q + 1) % n) + n) % n];
      const s = a + (b - a) * fr, o = damp * (0.5 * s + 0.5 * prev); prev = s; line[w % n] = w < n ? line[w % n] : o; w++;
      return (w <= n ? line[(w - 1) % n] : o) * (t < d ? 1 : Math.exp(-(t - d) * 12)) * v * 1.5;
    });
    return biquad(biquad(y, "pk", 210, 1.1, 4), "hp", 85);
  },
  ep: (f, d, v) => buf(d + 0.5, (t) => {
    const m = Math.sin(TAU * f * t) * 1.5 * v * Math.exp(-t * 3.2) + Math.sin(TAU * f * 14 * t) * 0.12 * v * Math.exp(-t * 28);
    return Math.sin(TAU * f * t + m) * Math.exp(-t * 0.95) * Math.min(1, t / 0.003) * (1 + 0.16 * Math.sin(TAU * 4.6 * t)) * (t < d ? 1 : Math.exp(-(t - d) * 10)) * v * 0.55;
  }),
  vibes: (f, d, v) => buf(d + 1.4, (t) => (Math.sin(TAU * f * t) * Math.exp(-t * 1.5) + 0.22 * Math.sin(TAU * f * 4 * t) * Math.exp(-t * 5) + 0.05 * Math.sin(TAU * f * 9.8 * t) * Math.exp(-t * 20))
    * (1 + 0.22 * Math.sin(TAU * 5.1 * t)) * Math.min(1, t / 0.002) * (t < d ? 1 : Math.exp(-(t - d) * 2.4)) * v * 0.5),
  pad(f, d, v) { return ens(T.pad, f, d, v * 0.24, 0.45, 0.8, 0.004); },
  strings(f, d, v) { return ens(T.str, f, d, v * 0.2, 0.09, 0.35, 0.0045); },
  /** 떨리는 활 — 숨을 참게 하는 소리 */
  tremolo(f, d, v) { const y = ens(T.str, f, d, v * 0.2, 0.7, 0.8, 0.005); return y.map((s, i) => s * (0.55 + 0.45 * Math.sin(TAU * 12.5 * i / SR))); },
  spicc(f, d, v) { const y = ens(T.str, f, 0.09, v * 0.34, 0.008, 0.13, 0.003); return y; },
  bass: (f, d, v) => buf(d + 0.08, (t) => Math.tanh(read(T.bass, f * t) * 1.5 * (0.45 + 0.55 * Math.exp(-t * 5))) * Math.min(1, t / 0.005) * (t < d ? 1 : Math.exp(-(t - d) * 60)) * v * 0.6),
  organ: (f, d, v) => buf(d + 0.05, (t) => read(T.organ, f * t + 0.0016 * f / 200 * Math.sin(TAU * 6.4 * t)) * (1 + 0.13 * Math.sin(TAU * 6.4 * t + 1)) * Math.min(1, t / 0.006) * (t < d ? 1 : Math.exp(-(t - d) * 90)) * v * 0.22),
  brass(f, d, v) {
    let ph = rnd(), p2 = rnd();
    return buf(d + 0.12, (t) => {
      const vib = 1 + 0.005 * Math.sin(TAU * 5.4 * t) * Math.min(1, Math.max(0, t - 0.2) * 4) - 0.02 * Math.exp(-t * 45);
      ph += f * vib / SR; p2 += f * 1.0035 * vib / SR;
      const e = adsr(t, d, 0.035, 0.12), b = Math.min(1, (0.35 + 0.65 * Math.exp(-t * 4)) * v * 1.15);
      return (read(T.dull, ph) * (1 - b) + read(T.bright, ph) * b * 0.8 + read(T.dull, p2) * 0.5) * e * v * 0.24;
    });
  },
  horn(f, d, v) { const y = I.brass(f, d, v * 0.75); return biquad(y, "lp", 1500, 0.6).map((s) => s * 1.5); },
};
/** 여럿이 같이 켜는 소리 — 조금씩 어긋난 다섯 줄 */
function ens(t, f, d, v, a, r, spread) {
  const vs = [-1, -0.45, 0, 0.5, 1].map((k) => ({ p: rnd(), f: f * (1 + k * spread), w: 4.6 + rnd(), o: rnd() * TAU }));
  return buf(d + r, (s) => { let y = 0; for (const x of vs) { x.p += x.f * (1 + 0.0028 * Math.sin(TAU * x.w * s + x.o)) / SR; y += read(t, x.p); } return y * v * 0.42 * adsr(s, d, a, r); });
}

/* ── 북 ── */
const D = {
  kick: (v) => buf(0.32, (t) => Math.sin(TAU * (48 * t + 5.2 * (1 - Math.exp(-t * 32)))) * Math.exp(-t * 11) * v + noise() * Math.exp(-t * 400) * 0.18 * v),
  snare: (v) => mixed(biquad(buf(0.24, (t) => noise() * Math.exp(-t * 19)), "bp", 2300, 0.5), buf(0.24, (t) => Math.sin(TAU * 188 * t) * Math.exp(-t * 26) * 0.55), v * 0.85),
  brush: (v) => biquad(buf(0.2, (t) => noise() * Math.exp(-t * 20) * Math.min(1, t / 0.006) * v * 0.55), "bp", 3000, 0.45),
  hat: (v) => biquad(buf(0.07, (t) => noise() * Math.exp(-t * 75) * v * 0.32), "hp", 7200),
  open: (v) => biquad(buf(0.3, (t) => noise() * Math.exp(-t * 13) * v * 0.24), "hp", 6500),
  shaker: (v) => biquad(buf(0.09, (t) => noise() * Math.sin(Math.min(1, t / 0.06) * Math.PI) * v * 0.22), "hp", 5500),
  clap: (v) => biquad(buf(0.22, (t) => { let e = 0; for (const o of [0, 0.011, 0.023]) if (t >= o) e = Math.max(e, Math.exp(-(t - o) * (o === 0.023 ? 24 : 140))); return noise() * e * v; }), "bp", 1500, 0.8),
  taiko: (v) => mixed(buf(0.9, (t) => Math.sin(TAU * (62 * t + 2.6 * (1 - Math.exp(-t * 20)))) * Math.exp(-t * 5)), biquad(buf(0.9, (t) => noise() * Math.exp(-t * 42)), "lp", 1100), v),
  heart: (v) => biquad(buf(0.3, (t) => Math.sin(TAU * (43 * t + 1.5 * (1 - Math.exp(-t * 30)))) * Math.exp(-t * 14) * Math.min(1, t / 0.006) * v), "lp", 240),
  tick: (v) => biquad(buf(0.05, (t) => (Math.sin(TAU * 2350 * t) + noise() * 0.4) * Math.exp(-t * 130) * v * 0.3), "bp", 2400, 1.2),
  crash: (v) => biquad(buf(1.9, (t) => noise() * Math.exp(-t * 2.6) * Math.min(1, t / 0.003) * v * 0.32), "hp", 4300),
};
function mixed(a, b, v) { return a.map((s, i) => (s + (b[i] ?? 0)) * v); }

/* ── 악보 ── */
class Song {
  constructor(bpm, bars) {
    this.spb = 60 / bpm; this.bars = bars; this.n = Math.round(bars * 4 * this.spb * SR);
    this.d = [new Float32Array(this.n), new Float32Array(this.n)]; this.w = [new Float32Array(this.n), new Float32Array(this.n)];
    this.memo = new Map();
  }
  /** 꼬리가 끝을 넘으면 앞에 얹는다 — 그래야 도돌이가 이어진다 */
  put(y, beat, pan = 0, send = 0.2, gain = 1) {
    const at = Math.round(beat * this.spb * SR), l = Math.cos((pan + 1) * Math.PI / 4) * gain, r = Math.sin((pan + 1) * Math.PI / 4) * gain;
    for (let i = 0; i < y.length; i++) {
      const k = (((at + i) % this.n) + this.n) % this.n;
      this.d[0][k] += y[i] * l; this.d[1][k] += y[i] * r; this.w[0][k] += y[i] * l * send; this.w[1][k] += y[i] * r * send;
    }
  }
  play(ins, m, beat, dur, v, o = {}) {
    const key = `${ins}|${m}|${dur}|${v}`; if (!this.memo.has(key)) this.memo.set(key, I[ins](hz(m), dur * this.spb, v));
    // 사람이 치면 박자가 조금씩 흔들린다
    this.put(this.memo.get(key), beat + (o.tight ? 0 : (rnd() - 0.5) * 0.018), o.pan, o.send, o.gain);
  }
  drum(d, beat, v, pan = 0, send = 0.08) { this.put(D[d](v * (0.92 + rnd() * 0.16)), beat, pan, send); }
  /** 가락 한 줄. 마디마다 네 박이 맞는지, 센박이 화음에 어울리는지 그 자리에서 본다 */
  tune(ins, bars, chords, v, o = {}) {
    bars.forEach((bar, b) => {
      let t = 0; const c = chords[b];
      for (const tok of bar.split(" ")) {
        const [n, len] = tok.split(":"); const l = +len;
        if (n !== "-") {
          const m = midi(n) + (o.up ?? 0), pc = m % 12, ten = [(c.root + 2) % 12, ...(c.minor ? [(c.root + 10) % 12] : [(c.root + 11) % 12])];
          if (t % 2 === 0 && ![...c.tones, ...ten].includes(pc)) throw new Error(`${b + 1}마디 ${t + 1}박 ${n}이 화음에 안 맞는다`);
          this.play(ins, m, b * 4 + (o.from ?? 0) + swing(t, o.swing), l * (o.legato ?? 0.96), v * (t % 2 ? 0.88 : 1), o);
        }
        t += l;
      }
      if (Math.abs(t - 4) > 1e-6) throw new Error(`${b + 1}마디가 ${t}박이다`);
    });
  }
  /** 울림을 얹고 도돌이로 마무리 */
  done(wet = 1, decay = 0.8) {
    const w = reverb(this.w, decay, true);
    return [0, 1].map((c) => { const y = new Float32Array(this.n); for (let i = 0; i < this.n; i++) y[i] = this.d[c][i] + w[c][i] * wet; return y; });
  }
}
const swing = (t, s = 0) => { const f = t % 1; return Math.abs(f - 0.5) < 1e-6 ? t + s : t; };

function reverb([l, r], decay, loop) {
  const len = [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116].map((x) => Math.round(x * 1.9)), n = l.length;
  const ln = len.map((k) => new Float32Array(k)), lp = new Float32Array(8), o = [new Float32Array(n), new Float32Array(n)], x = new Float32Array(8);
  for (let pass = loop ? 0 : 1; pass < 2; pass++) for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = 0; k < 8; k++) { const v = ln[k][(i + pass * n) % len[k]]; lp[k] += (v - lp[k]) * 0.42; x[k] = lp[k]; sum += lp[k]; }
    for (let k = 0; k < 8; k++) ln[k][(i + pass * n) % len[k]] = (k % 2 ? r[i] : l[i]) + (x[k] - sum / 4) * decay;
    if (pass) { o[0][i] = (x[0] - x[2] + x[4] - x[6]) * 0.5; o[1][i] = (x[1] - x[3] + x[5] - x[7]) * 0.5; }
  }
  return o;
}

/* ── 배경음악 ── */
const each = (n, f) => { for (let i = 0; i < n; i++) f(i); };
const SONGS = {
  /** 첫 화면 — 봄날 저녁, 다시 시작하는 마음. 라장조 */
  title() {
    const s = new Song(92, 16), C = "D A/C# Bm G D/F# G Em7 A Bm F#m G D Em7 D/F# G A".split(" ").map(chord);
    C.forEach((c, b) => {
      const v = voicing(c, 57), arp = [low(c.bass, 45), v[0], v[1], v[2], v[1] + 12, v[2], v[1], v[0]];
      arp.forEach((m, k) => s.play("guitar", m, b * 4 + k / 2, 1.5, k ? 0.5 : 0.7, { pan: -0.35, send: 0.18 }));
      if (b % 2) arp.slice(1, 5).forEach((m, k) => s.play("guitar", m + 12, b * 4 + 2 + k / 2, 1, 0.26, { pan: 0.5, send: 0.3 }));
      voicing(c, 62).forEach((m) => s.play("pad", m, b * 4, 3.8, b < 8 ? 0.42 : 0.6, { pan: 0.15, send: 0.5 }));
      s.play("bass", low(c.bass, 33), b * 4, 2.4, 0.62, { send: 0 }); s.play("bass", low(c.bass, 33), b * 4 + 2.5, 1.3, 0.5, { send: 0 });
      s.drum("kick", b * 4, 0.5); if (b >= 4) s.drum("kick", b * 4 + 2.5, 0.38);
      each(8, (k) => s.drum("shaker", b * 4 + k / 2, k % 2 ? 0.5 : 0.8, 0.4));
      if (b >= 4) { s.drum("brush", b * 4 + 1, 0.55, 0.1, 0.2); s.drum("brush", b * 4 + 3, 0.65, 0.1, 0.2); }
    });
    s.tune("piano", ["A4:1 D5:1 F#5:1.5 E5:.5", "E5:2 C#5:1 A4:1", "B4:1 D5:1 F#5:1.5 A5:.5", "G5:2 F#5:1 D5:1", "F#5:1 E5:.5 D5:.5 A4:2", "B4:1 D5:1 G5:1.5 F#5:.5", "E5:1.5 D5:.5 B4:1 G4:1", "A4:3 -:1",
      "D5:.5 D5:.5 F#5:1 B5:1.5 A5:.5", "A5:1.5 F#5:.5 C#5:2", "B4:1 D5:.5 G5:.5 F#5:1 E5:1", "F#5:1.5 D5:.5 A4:2", "G4:.5 B4:.5 E5:1 G5:1.5 F#5:.5", "F#5:1 A5:1 D5:2", "B5:1 A5:1 G5:1 D5:1", "E5:3 -:1"], C, 0.72, { pan: 0.08, send: 0.42, legato: 1.25 });
    return s.done(0.9);
  },
  /** 시즌 밖의 하루 — 라커룸에서 흘러나오는 느긋한 곡. 바장조 */
  lounge() {
    const s = new Song(82, 16), C = "Fmaj7 Am7 Gm7 C9 Fmaj7 Dm7 Bbmaj7 C7 Bbmaj7 Am7 Gm7 Fmaj7 Bbmaj7 Am7 Gm7 C7".split(" ").map(chord), sw = 0.1;
    C.forEach((c, b) => {
      const v = voicing(c, 53);
      [[0, 1.4], [2.5 + sw, 1.2]].forEach(([t, d], k) => v.forEach((m, j) => s.play("ep", m, b * 4 + t + j * 0.012, d, k ? 0.4 : 0.52, { pan: -0.2 + j * 0.12, send: 0.28 })));
      const r = low(c.root, 34), nx = low(C[(b + 1) % 16].root, 34);
      s.play("bass", r, b * 4, 1.3, 0.62, { send: 0 }); s.play("bass", r + 7 > 48 ? r - 5 : r + 7, b * 4 + 2, 0.9, 0.5, { send: 0 }); s.play("bass", nx + (nx > r ? -1 : 1), b * 4 + 3.5 + sw, 0.4, 0.4, { send: 0 });
      s.drum("kick", b * 4, 0.6); s.drum("kick", b * 4 + 2.5 + sw, 0.45); s.drum("brush", b * 4 + 1, 0.8, 0.05, 0.16); s.drum("brush", b * 4 + 3, 0.85, 0.05, 0.16);
      each(8, (k) => s.drum("hat", b * 4 + swing(k / 2, sw), k % 2 ? 0.34 : 0.55, 0.3));
    });
    s.tune("vibes", ["-:1 C5:1 A4:.5 C5:.5 E5:1", "E5:1.5 D5:.5 C5:2", "-:1 D5:1 Bb4:.5 D5:.5 F5:1", "E5:2 D5:1 Bb4:1", "-:1 A4:1 C5:.5 D5:.5 F5:1", "F5:1.5 E5:.5 D5:2", "D5:1 F5:1 A5:1.5 G5:.5", "G5:3 -:1",
      "F5:1 D5:1 Bb4:2", "E5:1 C5:1 A4:2", "Bb4:.5 D5:.5 G5:1 F5:1 D5:1", "C5:3 -:1", "D5:1 F5:1 A5:2", "G5:1 E5:1 C5:2", "Bb4:1 D5:1 F5:1 G5:1", "E5:3 -:1"], C, 0.6, { pan: 0.25, send: 0.45, swing: sw });
    return s.done(0.8);
  },
  /** 중계 — 오르간이 울리는 야구장. 사장조 */
  game() {
    const s = new Song(118, 16), C = "G G C D G Em C D Em C G D Em C Am7 D".split(" ").map(chord);
    murmur(s, 0.05);
    C.forEach((c, b) => {
      const v = voicing(c, 59);
      [0.5, 1.5, 2.5, 3, 3.5].forEach((t, k) => v.forEach((m) => s.play("organ", m, b * 4 + t, k === 3 ? 0.4 : 0.26, 0.62, { pan: -0.3, send: 0.22 })));
      const r = low(c.root, 35); [0, 0.75, 1.5, 2, 2.75, 3.5].forEach((t, k) => s.play("bass", k === 5 ? r + 7 : r, b * 4 + t, 0.42, k ? 0.52 : 0.66, { send: 0 }));
      [0, 1.5, 2].forEach((t) => s.drum("kick", b * 4 + t, t ? 0.6 : 0.78)); [1, 3].forEach((t) => { s.drum("snare", b * 4 + t, 0.44, 0, 0.16); s.drum("clap", b * 4 + t, 0.5, 0.15, 0.4); });
      each(8, (k) => s.drum(k === 7 && b % 4 === 3 ? "open" : "hat", b * 4 + k / 2, k % 2 ? 0.45 : 0.7, 0.35));
      if (b % 8 === 7) [2, 2.5, 3, 3.25, 3.5, 3.75].forEach((t, k) => s.drum("snare", b * 4 + t, 0.22 + k * 0.05, 0, 0.16));
      if (b % 8 === 0) s.drum("crash", b * 4, 0.5, -0.3, 0.3);
    });
    const M = ["D5:.5 D5:.5 G5:1 B5:.5 A5:.5 G5:1", "D5:1.5 B4:.5 D5:2", "E5:.5 E5:.5 G5:1 C6:.5 B5:.5 G5:1", "A5:1.5 F#5:.5 D5:2", "G5:.5 A5:.5 B5:1 D6:1 B5:1", "G5:1.5 E5:.5 B4:2", "C5:.5 E5:.5 G5:1 E5:.5 G5:.5 C6:1", "A5:3 -:1",
      "B5:1 G5:.5 E5:.5 G5:2", "C6:1 G5:.5 E5:.5 G5:2", "B5:.5 A5:.5 G5:1 D5:1 G5:1", "F#5:1 A5:1 D5:2", "E5:.5 G5:.5 B5:1 E6:1 B5:1", "C6:1.5 B5:.5 G5:2", "A5:.5 B5:.5 C6:1 E6:1 C6:1", "D6:2 A5:1 F#5:1"];
    s.tune("brass", M, C, 0.62, { pan: 0.2, send: 0.34, legato: 0.86, up: -12 }); s.tune("organ", M, C, 0.55, { pan: 0.3, send: 0.3, legato: 0.8 });
    return s.done(0.75, 0.78);
  },
  /** 가을야구와 국가대표 — 물러설 데가 없는 밤. 마단조 */
  stage() {
    const s = new Song(132, 16), C = "Em Em C D Em G C B Am Em C D Am C D B".split(" ").map(chord);
    murmur(s, 0.045);
    C.forEach((c, b) => {
      const r = low(c.root, 47), v = voicing(c, 59);
      [0, 7, 12, 7, 0, 7, 12, 7].forEach((x, k) => { s.play("spicc", r + (x === 7 ? (c.tones[2] - c.root + 12) % 12 : x), b * 4 + k / 2, 0.3, k % 4 ? 0.62 : 0.85, { pan: -0.35, send: 0.26 }); s.play("spicc", r + 12 + (x === 7 ? (c.tones[1] - c.root + 12) % 12 : 0), b * 4 + k / 2 + 0.25, 0.3, 0.42, { pan: 0.4, send: 0.3 }); });
      v.forEach((m) => s.play("strings", m, b * 4, 3.9, b < 8 ? 0.4 : 0.58, { pan: 0.1, send: 0.4 }));
      s.play("bass", low(c.root, 28), b * 4, 1.8, 0.7, { send: 0 }); s.play("bass", low(c.root, 28), b * 4 + 2, 1.8, 0.62, { send: 0 });
      [[0, 0.75], [1.5, 0.45], [2, 0.6], [3, 0.4], [3.5, 0.5]].forEach(([t, x]) => s.drum("taiko", b * 4 + t, x, 0, 0.22));
      if (b >= 4) [1, 3].forEach((t) => s.drum("snare", b * 4 + t, 0.36, 0, 0.25)); each(8, (k) => s.drum("hat", b * 4 + k / 2, k % 2 ? 0.3 : 0.5, 0.3));
      if (b % 8 === 0) s.drum("crash", b * 4, 0.6, 0.2, 0.35);
    });
    s.tune("horn", ["E4:3 B4:1", "G4:2 F#4:1 E4:1", "G4:3 C5:1", "A4:2 F#4:2", "B4:3 E5:1", "D5:2 B4:1 G4:1", "C5:2 E5:2", "D#5:4", "C5:2 E5:1 C5:1", "B4:2 G4:2", "E4:1 G4:1 C5:2", "D5:3 A4:1", "C5:1 E5:1 A5:2", "G5:2 E5:2", "F#5:2 A5:2", "F#5:2 D#5:2"], C, 0.9, { pan: 0.05, send: 0.45 });
    return s.done(0.9, 0.82);
  },
  /** 승부처 — 관중 소리가 멀어지고 심장 소리만 남는다 */
  clutch() {
    const s = new Song(76, 8), C = "Em Em C C Am Am B B".split(" ").map(chord);
    murmur(s, 0.018);
    C.forEach((c, b) => {
      [0, 2].forEach((t) => { s.drum("heart", b * 4 + t, 1.15); s.drum("heart", b * 4 + t + 0.42, 0.75); });
      each(8, (k) => s.drum("tick", b * 4 + k / 2, k % 2 ? 0.3 : 0.5, k % 2 ? 0.45 : -0.45, 0.4));
      if (b % 2 === 0) { s.play("pad", low(c.root, 40), b * 4, 7.6, 1, { send: 0.3 }); s.play("pad", low(c.root, 40) + 7, b * 4, 7.6, 0.5, { send: 0.3 }); voicing(c, 71).slice(0, 2).forEach((m, k) => s.play("tremolo", m, b * 4, 7.4, 0.42 + b * 0.03, { pan: k ? 0.5 : -0.5, send: 0.5 })); }
    });
    s.tune("piano", ["B4:2 -:2", "-:2 G4:1 F#4:1", "E4:2 -:2", "-:2 G4:1 B4:1", "C5:2 -:2", "-:2 A4:1 G4:1", "F#4:2 -:2", "-:2 D#5:2"], C, 0.55, { pan: 0.1, send: 0.7, legato: 1.8 });
    return s.done(1, 0.86);
  },
  /** 은퇴 — 불 꺼진 구장을 한 번 돌아본다. 사장조 */
  farewell() {
    const s = new Song(70, 12), C = "G D/F# Em C G/B Am7 C D Em Bm C D".split(" ").map(chord);
    C.forEach((c, b) => {
      const v = voicing(c, 55), bs = low(c.bass, 40);
      [bs, v[1], v[2], v[0] + 12, v[2], v[1], v[2], v[0] + 12].forEach((m, k) => s.play("piano", m, b * 4 + k / 2, 1.3, k ? 0.3 : 0.46, { pan: -0.22, send: 0.4 }));
      if (b >= 4) voicing(c, 60).forEach((m, k) => s.play("strings", m, b * 4, 3.9, b < 8 ? 0.4 : 0.56, { pan: -0.4 + k * 0.4, send: 0.55 }));
      if (b >= 4) s.play("strings", low(c.bass, 40), b * 4, 3.9, 0.45, { send: 0.4 });
    });
    s.tune("piano", ["B4:1.5 D5:.5 G5:2", "F#5:1 E5:.5 D5:.5 A4:2", "G4:1 B4:1 E5:2", "D5:1 C5:1 G4:2", "B4:1 D5:1 B5:1.5 A5:.5", "G5:1 E5:1 C5:2", "E5:1 G5:1 E5:1 C5:1", "D5:3 -:1", "G5:1.5 F#5:.5 E5:2", "F#5:1.5 D5:.5 B4:2", "C5:1 E5:1 G5:1 E5:1", "A4:2 D5:2"], C, 0.68, { pan: 0.12, send: 0.5, legato: 1.4 });
    return s.done(1, 0.86);
  },
};
/** 관중석의 웅성거림 — 도돌이가 티 나지 않게 앞뒤를 겹친다 */
function murmur(s, v) {
  const n = s.n, x = SR, make = () => {
    const y = biquad(biquad(biquad(buf((n + x) / SR, noise), "bp", 520, 0.6), "lp", 1500), "hp", 180);
    const o = new Float32Array(n), a = rnd() * 9; for (let i = 0; i < n + x; i++) { const w = i < x ? Math.sqrt(i / x) : i >= n ? Math.sqrt(1 - (i - n) / x) : 1; o[i % n] += y[i] * w * (1 + 0.35 * Math.sin(TAU * 3 * i / n + a) + 0.2 * Math.sin(TAU * 7 * i / n)); } return o;
  };
  [make(), make()].forEach((y, c) => { for (let i = 0; i < n; i++) s.d[c][i] += y[i] * v * 6; });
}

/* ── 효과음 ── */
/** 사람들의 목소리 — 저마다 높이와 시작이 다른 수십 명이 같은 모음을 낸다 */
function crowd(sec, n, vowel, bend, env, claps = 0) {
  const o = [0, 1].map(() => new Float32Array(Math.ceil(sec * SR)));
  for (let k = 0; k < n; k++) {
    const f = (rnd() < 0.7 ? 135 + rnd() * 130 : 260 + rnd() * 190), on = rnd() * 0.28, pan = rnd(), w = 4 + rnd() * 3, dep = 0.01 + rnd() * 0.02, amp = 0.4 + rnd() * 0.6; let p = rnd();
    for (let i = Math.floor(on * SR); i < o[0].length; i++) {
      const t = i / SR; p += f * bend(t / sec) * (1 + dep * Math.sin(TAU * w * t)) / SR;
      const s = read(T.bright, p) * amp * env(Math.max(0, t - on), sec); o[0][i] += s * (1 - pan); o[1][i] += s * pan;
    }
  }
  return o.map((x) => {
    const air = biquad(buf(sec, (t) => noise() * env(t, sec)), "bp", vowel[1], 0.5), sum = new Float32Array(x.length);
    vowel.forEach((f, k) => { const y = biquad(x, "bp", f, 3.2 - k * 0.5); for (let i = 0; i < sum.length; i++) sum[i] += y[i] * [1, 0.7, 0.32][k]; });
    for (let i = 0; i < sum.length; i++) sum[i] = sum[i] / Math.sqrt(n) + (air[i] ?? 0) * 0.55;
    for (let k = 0; k < claps * sec; k++) { const at = Math.floor((0.25 + rnd() * (sec - 0.6)) * SR), g = (0.15 + rnd() * 0.25) * env(at / SR, sec); const c = D.clap(1); for (let i = 0; i < c.length / 3 && at + i < sum.length; i++) sum[at + i] += c[i] * g; }
    return sum;
  });
}
const A = [780, 1250, 2700], O = [470, 820, 2400];
const swell = (a, hold) => (t, s) => Math.min(1, t / a) * (t < hold ? 1 : Math.max(0, 1 - (t - hold) / (s - hold)) ** 1.7);
const bell = (notes, ins, gap, d, v) => { const len = notes.length * gap + d + 1.2, y = buf(len, () => 0); notes.forEach((n, k) => { const x = I[ins](hz(midi(n)), d, v), at = Math.floor(k * gap * SR); for (let i = 0; i < x.length && at + i < len * SR; i++) y[at + i] += x[i]; }); return y; };
/** 구장에서 울리는 소리 — 한 박자 늦게 관중석에서 돌아온다 */
const park = (y, wet = 0.5, tail = 0.9) => { const n = y.length + Math.floor(tail * SR), a = new Float32Array(n); a.set(y); const w = reverb([a, a], 0.62, false), e = Math.floor(0.13 * SR); return [0, 1].map((c) => a.map((s, i) => s + (w[c][i] + (a[i - e - c * 400] ?? 0) * 0.16) * wet)); };
const both = (y) => [y, y];
const plus = (a, b, at = 0, g = 1) => { const k = Math.floor(at * SR); return a.map((x, c) => { const y = new Float32Array(Math.max(x.length, b[c].length + k)); y.set(x); for (let i = 0; i < b[c].length; i++) y[i + k] += b[c][i] * g; return y; }); };
const wood = (v, dull = 1) => { const n = buf(0.16, (t) => noise() * Math.exp(-t * 260)); const y = new Float32Array(n.length); [[1050, 9, 1], [1780, 12, 0.8], [2900, 9, 0.55 / dull], [4300, 5, 0.3 / dull]].forEach(([f, q, g]) => biquad(n, "bp", f / dull, q).forEach((s, i) => { y[i] += s * g * 5; })); return y.map((s, i) => (s + n[i] * 0.7 / dull + Math.sin(TAU * 170 / dull * i / SR) * Math.exp(-i / SR * 45) * 0.6) * v); };
const SFX = {
  tap: () => both(buf(0.07, (t) => (Math.sin(TAU * (760 * t + 2.4 * (1 - Math.exp(-t * 90)))) * 0.8 + noise() * 0.12 * Math.exp(-t * 300)) * Math.exp(-t * 75) * Math.min(1, t / 0.001))),
  ok: () => both(bell(["E5", "B5"], "vibes", 0.075, 0.08, 0.9).slice(0, SR * 0.7)),
  page: () => both(biquad(buf(0.26, (t) => noise() * Math.sin(Math.min(1, t / 0.26) * Math.PI) ** 2), "bp", 1700, 0.7)),
  crack: () => park(wood(1), 0.6),
  homer: () => park(mixed(wood(1.2), buf(0.16, (t) => Math.sin(TAU * 92 * t) * Math.exp(-t * 22)), 1), 0.95, 1.5),
  dull: () => park(wood(0.8, 1.9), 0.4, 0.6),
  mitt: () => park(mixed(biquad(buf(0.2, (t) => noise() * Math.exp(-t * 62)), "lp", 1300, 1.2), buf(0.2, (t) => Math.sin(TAU * (128 * t + 1.1 * (1 - Math.exp(-t * 60)))) * Math.exp(-t * 30) * 0.7), 1.1), 0.5, 0.8),
  cheer: () => crowd(2.5, 46, A, (x) => 0.94 + 0.12 * Math.sin(Math.min(1, x * 2.2) * Math.PI / 2) - 0.06 * x, swell(0.16, 0.8), 34),
  roar: () => { const c = crowd(4.2, 80, A, (x) => 0.92 + 0.2 * Math.min(1, x * 3) - 0.1 * x, swell(0.2, 1.9), 60); return plus(c, both(buf(0.8, (t) => Math.sin(TAU * (2150 * t + 90 * Math.sin(t * 5))) * Math.sin(t / 0.8 * Math.PI) * 0.05)), 1.1); },
  groan: () => crowd(1.9, 40, O, (x) => 1 - 0.24 * x, swell(0.22, 0.45)),
  good: () => park(bell(["D5", "F#5", "A5", "D6"], "vibes", 0.085, 0.3, 0.8), 0.35, 0.6),
  bad: () => park(bell(["A4", "F4", "D4"], "ep", 0.19, 0.42, 0.75), 0.4, 0.6),
  epic: () => { const y = buf(2.3, () => 0), put = (ns, at, d, v) => ns.forEach((n) => I.brass(hz(midi(n)), d, v).forEach((s, i) => { const k = Math.floor(at * SR) + i; if (k < y.length) y[k] += s; })); put(["D4", "A4"], 0, 0.12, 0.8); put(["D4", "A4"], 0.16, 0.12, 0.8); put(["F#4", "B4", "D5"], 0.32, 0.26, 0.9); put(["G4", "B4", "E5"], 0.62, 0.26, 0.9); put(["D4", "A4", "D5", "F#5"], 0.92, 1.1, 1); D.crash(0.9).forEach((s, i) => { const k = Math.floor(0.92 * SR) + i; if (k < y.length) y[k] += s; }); D.taiko(0.7).forEach((s, i) => { y[Math.floor(0.92 * SR) + i] += s * 0.6; }); return park(y, 0.5, 0.9); },
  sign: () => both(biquad(buf(0.62, (t) => { const k = t * 7.5, f = k % 1; return noise() * Math.sin(f * Math.PI) ** 0.6 * (Math.floor(k) % 2 ? 0.55 : 1) * Math.min(1, (0.62 - t) * 12); }), "bp", 3600, 1.1)),
  stamp: () => both(mixed(buf(0.3, (t) => Math.sin(TAU * (74 * t + 1.6 * (1 - Math.exp(-t * 50)))) * Math.exp(-t * 17)), biquad(buf(0.3, (t) => noise() * Math.exp(-t * 90)), "lp", 2200), 1)),
  shutter: () => { let y = both(buf(1.5, () => 0)); [0, 0.13, 0.31, 0.52, 0.6, 0.86, 1.14].forEach((at, k) => { const c = biquad(buf(0.09, (t) => noise() * (Math.exp(-t * 210) + (t > 0.045 ? Math.exp(-(t - 0.045) * 170) * 0.7 : 0))), "bp", 2600 + k * 190, 0.8), p = rnd(); y = plus(y, [c.map((s) => s * (1 - p)), c.map((s) => s * p)], at, 0.6 + rnd() * 0.4); }); return y; },
};

/* ── 굽기 ── */
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "sound-"));
function wav([l, r], file, gain) {
  const b = Buffer.alloc(44 + l.length * 4); b.write("RIFF", 0); b.writeUInt32LE(36 + l.length * 4, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(l.length * 4, 40);
  const sq = (x) => { const v = x * gain; return Math.abs(v) < 0.7 ? v : Math.sign(v) * (0.7 + 0.28 * Math.tanh((Math.abs(v) - 0.7) / 0.28)); };
  for (let i = 0; i < l.length; i++) { b.writeInt16LE(Math.round(sq(l[i]) * 32767), 44 + i * 4); b.writeInt16LE(Math.round(sq(r[i]) * 32767), 46 + i * 4); }
  fs.writeFileSync(file, b);
}
const peak = (y) => { let m = 0; for (const c of y) for (const s of c) m = Math.max(m, Math.abs(s)); return m; };
const lufs = async (f) => +(await run("ffmpeg", ["-hide_banner", "-i", f, "-af", "ebur128", "-f", "null", "-"])).stderr.match(/I:\s+(-?[\d.]+) LUFS\s+Threshold/g).at(-1).match(/-?[\d.]+/)[0];
/** 배경음악은 다 같은 크기로 들려야 한다 — 곡이 바뀔 때 볼륨이 튀지 않게 */
const LOUD = -19;

if (!only) { fs.rmSync(OUT, { recursive: true, force: true }); }
fs.mkdirSync(OUT, { recursive: true });
const loops = {}, jobs = [];
for (const [name, make] of Object.entries(SONGS)) {
  if (only && only !== name) continue;
  seed = 11; const y = make().map((c) => biquad(c, "hp", 32)), n = y[0].length, p = Math.round(PAD * SR); loops[name] = +(n / SR).toFixed(5);
  const z = y.map((c) => { const o = new Float32Array(n + 2 * p); for (let i = 0; i < o.length; i++) o[i] = c[(i - p + n) % n]; return o; });
  jobs.push(async () => {
    const f = path.join(TMP, `${name}.wav`), g = 0.5 / peak(z); wav(z, f, g); const fix = g * 10 ** ((LOUD - await lufs(f)) / 20); wav(z, f, fix);
    await run("ffmpeg", ["-y", "-loglevel", "error", "-i", f, "-c:a", "libmp3lame", "-b:a", "96k", "-map_metadata", "-1", path.join(OUT, `bgm-${name}.mp3`)]);
    console.log(`♪ ${name.padEnd(9)} ${(n / SR).toFixed(1)}초 · 꼭대기 ${(peak(z) * fix).toFixed(2)} · ${await lufs(path.join(OUT, `bgm-${name}.mp3`))} LUFS`);
  });
}
for (const [name, make] of Object.entries(SFX)) {
  if (only && only !== name) continue;
  seed = 23; const y = make(), n = y[0].length;
  for (const c of y) for (let i = 0; i < 400 && i < n; i++) c[n - 1 - i] *= i / 400;
  // 0.1초도 안 되는 소리는 mp3로 구우면 못 여는 기계가 있다 — 뒤에 빈 자리를 붙인다
  const long = y.map((c) => { const o = new Float32Array(Math.max(c.length, Math.round(SR * 0.35))); o.set(c); return o; });
  jobs.push(async () => { const f = path.join(TMP, `${name}.wav`); wav(long, f, 0.8 / peak(y)); await run("ffmpeg", ["-y", "-loglevel", "error", "-i", f, "-c:a", "libmp3lame", "-b:a", "64k", "-map_metadata", "-1", path.join(OUT, `${name}.mp3`)]); });
}
await Promise.all(jobs.map((j) => j()));
fs.rmSync(TMP, { recursive: true });
if (!only) fs.writeFileSync(path.join(ROOT, "src/lib/soundlist.ts"), `/** \`scripts/sound.mjs\`가 만든다 — 손대지 않는다 */
export const LOOP_PAD = ${PAD};
/** 도돌이 한 바퀴의 길이(초) */
export const BGM = ${JSON.stringify(loops, null, 2).replace(/"(\w+)":/g, "$1:")} as const;
export const SFX = ${JSON.stringify(Object.keys(SFX))} as const;
export type BgmName = keyof typeof BGM;
export type SfxName = (typeof SFX)[number];
`);
const files = fs.readdirSync(OUT); console.log(`${files.length}개 · ${(files.reduce((a, f) => a + fs.statSync(path.join(OUT, f)).size, 0) / 1e6).toFixed(1)}MB`);
