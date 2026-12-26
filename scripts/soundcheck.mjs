/**
 * 소리가 제대로 구워졌고, 화면이 부르는 소리가 다 있는가 — `node scripts/soundcheck.mjs`
 * 도돌이의 이음매는 귀로는 놓치기 쉬워 숫자로 본다: 돌아가는 자리의 앞뒤 파형이 같은 곡의 다른 자리보다 튀면 "툭" 소리가 난다.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
const list = fs.readFileSync("src/lib/soundlist.ts", "utf8"), SR = 44100;
const pad = +list.match(/LOOP_PAD = ([\d.]+)/)[1];
const bgm = [...list.match(/BGM = \{([\s\S]*?)\}/)[1].matchAll(/(\w+): ([\d.]+)/g)].map((m) => [m[1], +m[2]]);
const sfx = JSON.parse(list.match(/SFX = (\[.*?\])/)[1]);
const pcm = (f) => { const b = execFileSync("ffmpeg", ["-loglevel", "error", "-i", f, "-af", "pan=mono|c0=0.5*c0+0.5*c1", "-ar", `${SR}`, "-f", "f32le", "-"], { maxBuffer: 1 << 28 }); return new Float32Array(b.buffer, b.byteOffset, b.length >> 2); };
let bad = 0; const no = (m) => { bad++; console.log(`✗ ${m}`); };
const rms = (x, a, n) => { let s = 0; for (let i = a; i < a + n; i++) s += x[i] ** 2; return Math.sqrt(s / n); };
for (const [name, len] of bgm) {
  const f = `public/sound/bgm-${name}.mp3`; if (!fs.existsSync(f)) { no(`${f} 없음`); continue; }
  const x = pcm(f), a = Math.round(pad * SR), b = Math.round((pad + len) * SR);
  if (x.length < b) { no(`${name} — 도돌이가 파일보다 길다`); continue; }
  // 돌아가는 자리 앞뒤 20ms가 서로 같은 소리여야 한다
  const n = 882; let d = 0, e = 0; for (let i = -n; i < n; i++) { d += (x[a + i] - x[b + i]) ** 2; e += x[a + i] ** 2; }
  const gap = Math.sqrt(d / e), jump = Math.abs(x[a] - x[b - 1]); let step = 0; for (let i = a + 1; i < b; i++) step = Math.max(step, Math.abs(x[i] - x[i - 1]));
  let peak = 0, quiet = 0; for (const s of x) peak = Math.max(peak, Math.abs(s)); for (let i = a; i + SR / 2 < b; i += SR / 2) if (rms(x, i, SR / 2) < 0.004) quiet++;
  console.log(`♪ ${name.padEnd(9)} ${len.toFixed(1)}초 · 꼭대기 ${peak.toFixed(2)} · 이음매 차이 ${(gap * 100).toFixed(1)}% · 이음매 계단 ${jump.toFixed(3)} (곡 안 최대 ${step.toFixed(3)})`);
  if (gap > 0.35 || jump > step) no(`${name} — 이음매가 튄다`); if (peak > 0.995) no(`${name} — 소리가 찢어진다`); if (quiet) no(`${name} — 0.5초 넘게 끊긴 자리 ${quiet}곳`);
}
for (const n of sfx) { const f = `public/sound/${n}.mp3`; if (!fs.existsSync(f)) { no(`${f} 없음`); continue; } const x = pcm(f); let p = 0; for (const s of x) p = Math.max(p, Math.abs(s)); if (p < 0.3 || p > 1.05) no(`${n} — 꼭대기 ${p.toFixed(2)}`); }
// 화면이 부르는 이름
const src = ["src/app", "src/components"].flatMap(function walk(d) { return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(`${d}/${e.name}`) : /tsx?$/.test(e.name) ? [fs.readFileSync(`${d}/${e.name}`, "utf8")] : []); }).join("\n") + fs.readFileSync("src/lib/sound.ts", "utf8");
for (const n of sfx) if (!src.includes(`"${n}"`)) no(`${n} — 아무 데서도 안 쓴다`);
for (const [n] of bgm) if (!src.includes(`"${n}"`)) no(`${n} — 아무 데서도 안 쓴다`);
for (const [, n] of src.matchAll(/data-sfx="(\w+)"/g)) if (n !== "none" && !sfx.includes(n)) no(`${n} — 없는 소리를 부른다`);
console.log(`■ 곡 ${bgm.length} · 효과음 ${sfx.length} · 문제 ${bad} (0이어야 한다)`);
process.exit(bad ? 1 : 0);
