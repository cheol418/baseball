/**
 * 에이스가 선발로 계산되는가.
 *
 * `platoonEdge`가 보직을 글자로 비교해(`includes("선발")`) '에이스'만 불펜처럼
 * 유리한 타자를 골라 상대했다. 같은 선수·같은 주사위면 에이스와 1선발의
 * 한 시즌은 **글자 하나까지 같아야 한다.** 커리어 숫자는 전후 비교용이다.
 */
import { RNG } from "../src/lib/rng";
import { ARM_SLOTS, rollCandidate } from "../src/lib/player";
import { newGame } from "../src/lib/career";
import { simPitcher } from "../src/lib/sim";
import { autoPlay } from "./autoplay";
import type { PitcherLine } from "../src/lib/types";

const make = (i: number) => rollCandidate({
  name: "검수", number: 1, kind: "PITCHER", position: "SP", bats: "R", throws: i % 4 ? "R" : "L",
  styleId: ["power_p", "control_p", "horse_p", "finesse_p"][i % 4 ^ (i >> 2) % 4],
  armSlot: ARM_SLOTS[(i >> 1) % ARM_SLOTS.length].id,
}, new RNG(300 + i * 13));

let differ = 0; const d = { era: 0, war: 0, k9: 0 }; const N = 4000;
for (let i = 0; i < N; i++) {
  const p = make(i);
  for (const k of ["velocity", "control", "movement", "breaking", "stamina"] as const) {
    (p.abilities as unknown as Record<string, number>)[k] += 32;   // 에이스 자리에 설 기량
  }
  const run = (role: string) => simPitcher({ player: p, level: "KBO", role, teamPower: 70, availability: 1, rng: new RNG(i) });
  const a = run("에이스"), b = run("1선발");
  if (JSON.stringify(a) !== JSON.stringify(b)) differ++;
  d.era += a.era - b.era; d.war += a.war - b.war; d.k9 += a.k9 - b.k9;
}
console.log(`■ 같은 선수·같은 주사위에서 에이스 ≠ 1선발 ${differ}/${N}건 (0이어야 한다)`);
console.log(`  에이스 − 1선발: ERA ${(d.era / N).toFixed(2)} · K/9 ${(d.k9 / N).toFixed(2)} · WAR ${(d.war / N).toFixed(2)}`);

const C = 240, wars: number[] = []; let titles = 0, mvp = 0, hof = 0;
const ace: PitcherLine[] = []; let sp = 0;
for (let i = 0; i < C; i++) {
  const g = autoPlay(newGame(make(i), ["DAG", "SEO", "BUS", "INC"][i % 4], i * 57));
  const kbo = g.seasons.filter((r) => r.level === "KBO");
  wars.push(kbo.reduce((x, r) => x + r.line.war, 0));
  titles += kbo.reduce((x, r) => x + r.awards.length, 0);
  mvp += kbo.filter((r) => r.awards.includes("정규시즌 MVP")).length;
  if (g.hofVote?.inducted) hof++;
  for (const r of kbo) { if (r.role === "에이스") ace.push(r.line as PitcherLine); else if (/선발/.test(r.role)) sp++; }
}
const avg = (f: (l: PitcherLine) => number) => ace.reduce((x, l) => x + f(l), 0) / Math.max(1, ace.length);
wars.sort((a, b) => a - b);
console.log(`■ 선발 커리어 ${C}개 — 통산 WAR 평균 ${(wars.reduce((a, b) => a + b, 0) / C).toFixed(1)} · 중앙 ${wars[C / 2].toFixed(1)}`);
console.log(`  에이스 시즌 ${ace.length} (${((ace.length / (ace.length + sp)) * 100).toFixed(1)}%) · ERA ${avg((l) => l.era).toFixed(2)} · K/9 ${avg((l) => l.k9).toFixed(2)} · ${avg((l) => l.w).toFixed(1)}승 · WAR ${avg((l) => l.war).toFixed(2)}`);
console.log(`  커리어당 수상 ${(titles / C).toFixed(2)} · MVP ${(mvp / C).toFixed(2)} · 헌액 ${((hof / C) * 100).toFixed(1)}%`);
process.exitCode = differ ? 1 : 0;
