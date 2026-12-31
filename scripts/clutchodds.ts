/**
 * 승부처의 확률 — **내 강점이 살아 있는가, 상대의 수준이 들어갔는가.**
 *
 *  · 무대마다 넷의 평균 — 약한 상대 앞이 1군보다 훨씬 어려우면 안 된다 (고교 22% ↔ 1군 38%였다)
 *  · 빠른 진행이 고르는 것(기대값 1위)이 유형의 축인가 — 확률 1위는 거포도 97%가 볼넷이다
 */
import { newGame } from "../src/lib/career";
import { worthOf, type Clutch } from "../src/lib/clutch";
import { rollCandidate } from "../src/lib/player";
import { RNG } from "../src/lib/rng";
import type { GameState, Position } from "../src/lib/types";
import { autoPlay } from "./autoplay";

const WHO: [string, "HITTER" | "PITCHER", Position, string, string[]][] = [
  ["거포", "HITTER", "1B", "slugger", ["swing"]], ["교타자", "HITTER", "CF", "contact", ["contact"]],
  ["출루형", "HITTER", "LF", "onbase", ["patient"]], ["파워투수", "PITCHER", "SP", "power_p", ["power", "tempo"]],
  ["제구투수", "PITCHER", "SP", "control_p", ["corner"]], ["탈삼진", "PITCHER", "CP", "strikeout_p", ["tempo", "power"]],
];
const stage: Record<string, number[]> = {};
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
let bad = 0;
const fail = (m: string) => { bad++; console.log(`  ✗ ${m}`); };
console.log("■ 기대값이 가장 큰 선택 (1군)");
for (const [name, kind, position, styleId, own] of WHO) {
  const top: Record<string, number> = {}; let n = 0;
  for (let i = 0; i < 40; i++) {
    const p = rollCandidate({ name: "표본", number: 1, kind, position, bats: "R", throws: "R", styleId, armSlot: kind === "PITCHER" ? "OVER" : undefined }, new RNG(12000 + i * 37));
    const seen = new Set<string>();
    const look = (g: GameState, where: string, c?: Clutch, year = g.year) => {
      const key = `${year}|${where}|${c?.monthLabel}`;
      if (!c || seen.has(key)) return;
      seen.add(key);
      (stage[where] ??= []).push(avg(c.options.map((o) => o.odds)));
      if (where !== "1군") return;
      const best = c.options.reduce((a, o) => (worthOf(g, o) > worthOf(g, a) ? o : a)).id;
      top[best] = (top[best] ?? 0) + 1; n++;
    };
    autoPlay(newGame(p, "DAG", i * 61), { college: i % 3 === 0, clutchPick: i % 4, onStep: (g) => {
      for (const m of g.monthLines ?? []) look(g, m.level === "MINOR" ? "2군" : "1군", m.clutchSituation);
      const last = g.seasons.at(-1), intl = g.intlResults.at(-1);
      if (last && (last.level === "HS" || last.level === "COLLEGE")) look(g, last.level === "HS" ? "고교" : "대학", last.clutchSituation, last.year);
      look(g, "가을야구", g.postseason?.clutchSituation); look(g, "올스타", g.allStarGame?.clutchSituation);
      if (intl) look(g, "국가대표", intl.clutchSituation, intl.year);
    } });
  }
  console.log(`  ${name.padEnd(6)} ${Object.entries(top).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round(v / n * 100)}%`).join(" · ")}`);
  if (own.reduce((a, k) => a + (top[k] ?? 0), 0) / n < 0.4) fail(`${name}의 강점이 묻힌다`);
}
console.log("■ 무대별 성공 확률 (넷의 평균)");
for (const w of ["고교", "대학", "2군", "1군", "올스타", "가을야구", "국가대표"]) {
  const v = avg(stage[w] ?? []);
  console.log(`  ${w.padEnd(6)} ${(v * 100).toFixed(1)}%  (${stage[w]?.length ?? 0}회)`);
  if (!stage[w]?.length) fail(`${w}의 승부처를 하나도 못 봤다`);
  else if (Math.abs(v - avg(stage["1군"])) > 0.08) fail(`${w}이(가) 1군과 너무 다르다`);
}
console.log(`■ 어긋난 곳 ${bad}건 (0이어야 한다)`);
process.exitCode = bad ? 1 : 0;
