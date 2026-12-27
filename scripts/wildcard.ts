/**
 * 가을야구 — 순위별 와일드카드 통과율·한국시리즈·우승과, 전적·상대가 규칙에 맞는지.
 *
 * 최대 2경기, 모두 4위 홈. 4위는 한 번만 이기면, 5위는 두 번 다 이겨야 통과한다.
 * 전적은 **실제로 치른 경기만** 센다 (4위가 안고 시작한 1승은 전적이 아니다).
 * 상대는 정규시즌 순위대로다 — 올라갈수록 순위가 높은 팀을 만난다.
 * `npx tsx scripts/wildcard.ts [커리어 수] [시작 번호]` — 크게 잴 때는 번호를 나눠 동시에 돌린다
 */
import { newGame } from "../src/lib/career";
import { powerOf } from "../src/lib/league";
import { rollCandidate } from "../src/lib/player";
import { seriesOf } from "../src/lib/psgame";
import { RNG } from "../src/lib/rng";
import { tableOf } from "../src/lib/standings";
import { TEAMS } from "../src/lib/teams";
import type { GameState, PostseasonResult } from "../src/lib/types";
import { autoPlay } from "./autoplay";

const N = Number(process.argv[2] ?? 400), FROM = Number(process.argv[3] ?? 0);
const WHO = [
  ["HITTER", "CF", "toolsy"], ["PITCHER", "SP", "power_p"], ["HITTER", "1B", "slugger"],
  ["PITCHER", "CP", "strikeout_p"], ["HITTER", "C", "contact"], ["PITCHER", "RP", "ground_p"],
] as const;

const rows = Array.from({ length: 6 }, () => ({ n: 0, wc: 0, ks: 0, champ: 0, games: 0 }));
const scores = new Map<string, number>();
const bad = new Map<string, number>();
const fail = (k: string) => bad.set(k, (bad.get(k) ?? 0) + 1);
let seasons = 0;

function look(ps: PostseasonResult, who: string, year: number) {
  const r = rows[ps.seed], first = ps.rounds[0];
  r.n++;
  if (ps.rounds.some((x) => x.name === "한국시리즈")) r.ks++;
  if (ps.champion) r.champ++;
  for (const x of ps.rounds) { const [w, l] = x.score.match(/\d+/g)!.map(Number); r.games += w + l; }
  if (first.name !== "와일드카드") return;
  if (first.win) r.wc++;
  const k = `${ps.seed}위 ${first.score} ${first.win ? "통과" : "탈락"}`;
  scores.set(k, (scores.get(k) ?? 0) + 1);
  const [w, l] = first.score.match(/\d+/g)!.map(Number);
  // 4위는 1승이면 끝, 2패면 끝. 5위는 1패면 끝, 2승이면 끝
  const ok = ps.seed === 4 ? (first.win ? w === 1 && l <= 1 : w === 0 && l === 2) : (first.win ? w === 2 && l === 0 : l === 1 && w <= 1);
  if (!ok) fail(`규칙에 없는 전적: ${k}`);
  const s = seriesOf(ps, 0, who, year);
  if (s.games.length !== w + l) fail("전광판 경기 수 ↔ 전적");
  if (s.games.some((q) => q.home !== (ps.seed === 4))) fail("4위 홈이 아닌 경기");
}

/** 라운드별 상대 전력 — 그해 전력은 시즌이 닫힐 때까지만 볼 수 있다 */
const rivals = new Map<string, { n: number; power: number; rank: number }>();
function meet(g: GameState) {
  const ps = g.postseason!, table = tableOf(g.standings!);
  let prevRank = 9;
  for (const r of ps.rounds) {
    const id = TEAMS.find((t) => t.name === r.opponent)!.id, pw = powerOf(g, id), rank = r.oppRank!;
    if (rank === ps.seed || rank < 1 || rank > 5) fail("있을 수 없는 상대 순위");
    if (table[rank - 1].id !== id) fail("상대 순위 ↔ 순위표");
    if (rank >= prevRank) fail("올라갔는데 순위가 더 낮은 상대");
    prevRank = rank;
    const k = `${ps.seed}위 ${r.name}`, c = rivals.get(k) ?? { n: 0, power: 0, rank: 0 };
    c.n++; c.power += pw; c.rank += rank; rivals.set(k, c);
  }
}

for (let i = FROM; i < FROM + N; i++) {
  const [kind, position, styleId] = WHO[i % WHO.length];
  const p = rollCandidate({ name: `표본${i}`, number: 1, kind, position, bats: "R", throws: "R", styleId }, new RNG(9100 + i * 13));
  const met = new Set<number>();
  const g = autoPlay(newGame(p, "DAG", 4000 + i * 37), {
    college: i % 3 === 0, clutchPick: i % 3,
    onStep: (s) => { if (s.phase === "SEASON_END" && s.postseason && !met.has(s.year)) { met.add(s.year); meet(s); } },
  });
  for (const rec of g.seasons) {
    if (rec.level === "KBO") seasons++;
    if (rec.ps) look(rec.ps, g.player.name, rec.year);
  }
}

const pc = (a: number, b: number) => `${((a / Math.max(1, b)) * 100).toFixed(1)}%`.padStart(6);
console.log(`■ 커리어 ${N} · 1군 시즌 ${seasons}`);
console.log("  순위   가을  WC통과  한국시리즈    우승  평균 경기");
for (let s = 1; s <= 5; s++) {
  const r = rows[s];
  console.log(`  ${s}위 ${String(r.n).padStart(6)}  ${s > 3 ? pc(r.wc, r.n) : "     -"}     ${pc(r.ks, r.n)}  ${pc(r.champ, r.n)}  ${(r.games / Math.max(1, r.n)).toFixed(1)}`);
}
const champ = rows.reduce((a, r) => a + r.champ, 0);
console.log(`  우승 ${champ}회 · 커리어당 ${(champ / N).toFixed(2)} · 4·5위 우승 ${rows[4].champ + rows[5].champ}회`);
console.log("■ 라운드별 상대 (평균 전력 · 평균 순위)");
for (let k = 1; k <= 5; k++) {
  console.log(`  ${k}위  ${[...rivals].filter(([x]) => x.startsWith(`${k}위`)).sort((a, b) => b[1].n - a[1].n)
    .map(([x, v]) => `${x.slice(3)} ${(v.power / v.n).toFixed(1)}·${(v.rank / v.n).toFixed(1)}위`).join(" → ")}`);
}
console.log("■ 와일드카드 전적");
for (const [k, v] of [...scores].sort()) console.log(`  ${k}  ${v}`);
console.log(`■ 어긋남 ${bad.size}종 (0이어야 한다)`);
for (const [k, v] of bad) console.log(`  ${k} ${v}건`);
if (bad.size) process.exitCode = 1;
