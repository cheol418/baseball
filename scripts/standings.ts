/**
 * 순위표 — 열 팀의 승패가 서로 맞는지, 그리고 순위의 모양.
 *
 * 누가 이기면 누가 진다 · 팀마다 144경기 · 같은 두 팀은 16번 · 내 승리와 세이브만큼은
 * 팀도 이겼다 · 가을야구 상대는 순위표의 그 팀이다.
 * `npx tsx scripts/standings.ts [커리어 수] [시작 번호]` — 크게 잴 때는 번호를 나눠 동시에 돌린다
 */
import { newGame } from "../src/lib/career";
import { projectedRanks } from "../src/lib/league";
import { rollCandidate } from "../src/lib/player";
import { PS_CUT } from "../src/lib/postseason";
import { RNG } from "../src/lib/rng";
import { isHitterLine } from "../src/lib/sim";
import { isFinal, recordText, SEASON_GAMES, shownMonths, tableOf } from "../src/lib/standings";
import { TEAMS } from "../src/lib/teams";
import type { GameState } from "../src/lib/types";
import { autoPlay } from "./autoplay";

const N = Number(process.argv[2] ?? 200), FROM = Number(process.argv[3] ?? 0);
const WHO = [
  ["HITTER", "CF", "toolsy"], ["PITCHER", "SP", "power_p"], ["HITTER", "1B", "slugger"],
  ["PITCHER", "CP", "strikeout_p"], ["HITTER", "C", "contact"], ["PITCHER", "RP", "ground_p"],
] as const;
const bad = new Map<string, number>();
const eg = new Map<string, string>();
const fail = (k: string, d = "") => { bad.set(k, (bad.get(k) ?? 0) + 1); if (!eg.has(k)) eg.set(k, d); };
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

const pct = Array(10).fill(0), rank = Array(11).fill(0), byPower = Array.from({ length: 11 }, () => [0, 0, 0]);
let played = 0, over = 0, tables = 0, tie5 = 0, moved = 0, jump = 0;

function half(s: GameState) {
  const st = s.standings!, h2 = s.liveHalf === "H2", from = h2 ? 4 : 0;
  if (st.year !== s.year || st.months.length !== (h2 ? 7 : 4)) return fail("반기가 끝났는데 빈 달", `${s.year}`);
  if (shownMonths(st, s) !== from) fail("중계 전에 순위가 보임");
  const at = TEAMS.findIndex((t) => t.id === s.contract!.teamId);
  s.monthLines!.forEach((m, i) => {
    const now = st.months[from + i], prev = st.months[from + i - 1];
    const g = now.g - (prev?.g ?? 0), w = now.w[at] - (prev?.w[at] ?? 0), l = m.line;
    if (now.key !== m.key) fail("달이 어긋남");
    if (m.level !== "KBO") return;
    // 시즌 초에 다치면 성한 달에 몰아 뛰어 달력보다 많이 나서는 달이 드물게 있다 (엔진의 배분) — 얼마나 되는지만 센다
    played++;
    if (l.g > g) over++;
    if (isHitterLine(l)) return;
    if (l.w + l.sv > w) fail("팀보다 많이 이긴 달", `${s.year} ${m.label}`);
    if (l.l > g - w) fail("팀보다 많이 진 달", `${s.year} ${m.label}`);
  });
}

function season(s: GameState) {
  const st = s.standings!, rows = tableOf(st), id = s.contract!.teamId;
  if (st.year !== s.year || !isFinal(st)) return fail("시즌이 끝났는데 덜 찬 순위표", `${s.year}`);
  tables++;
  if (sum(rows.map((r) => r.w)) !== sum(rows.map((r) => r.l))) fail("승 합 ≠ 패 합");
  if (rows.some((r) => r.w + r.l !== SEASON_GAMES)) fail("144경기가 아닌 팀");
  st.won.forEach((r, i) => {
    if (sum(r) !== st.months[6].w[i]) fail("맞대결 합 ≠ 승수");
    r.forEach((w, j) => { if (i !== j && w + st.won[j][i] !== 16) fail("16번이 아닌 맞대결"); });
  });
  rows.forEach((r, i) => {
    if (r.rank !== i + 1) fail("끝났는데 공동 순위");
    if (i && r.w > rows[i - 1].w) fail("순위 ↔ 승수");
    pct[i] += r.w / SEASON_GAMES;
  });
  if (rows[4].w === rows[5].w) tie5++;
  const pr = projectedRanks(s).map((x) => x.id);
  if (rows.slice(0, PS_CUT).some((r) => pr.indexOf(r.id) >= 6)) jump++;
  const half = tableOf(st, 4);
  if (Math.abs(half.find((r) => r.id === id)!.rank - rows.find((r) => r.id === id)!.rank) >= 2) moved++;
  if (!s.teamRank) return;
  if (rows[s.teamRank - 1].id !== id) fail("내 순위 ↔ 순위표");
  rank[s.teamRank]++;
  const b = byPower[pr.indexOf(id) + 1];
  b[0]++; b[1] += s.teamRank; if (s.teamRank <= PS_CUT) b[2]++;
  const rec = s.seasons[s.seasons.length - 1];
  if (rec.year === s.year && rec.teamWL !== recordText(rows[s.teamRank - 1])) fail("시즌 기록의 승패 ↔ 순위표", `${rec.teamWL}`);
  if (!!s.postseason !== s.teamRank <= PS_CUT) fail("5위 안 ↔ 가을야구");
  for (const r of s.postseason?.rounds ?? []) {
    if (TEAMS.find((t) => t.id === rows[r.oppRank! - 1].id)!.name !== r.opponent) fail("가을야구 상대 ↔ 순위표", r.name);
  }
}

for (let i = FROM; i < FROM + N; i++) {
  const [kind, position, styleId] = WHO[i % WHO.length];
  const p = rollCandidate({ name: `표본${i}`, number: 1, kind, position, bats: "R", throws: "R", styleId }, new RNG(9100 + i * 13));
  const seen = new Set<string>();
  autoPlay(newGame(p, "DAG", 4000 + i * 37), {
    college: i % 3 === 0, clutchPick: i % 3, military: i % 2 ? "SANGMU" : "ACTIVE",
    onStep: (s) => {
      const k = `${s.year}${s.phase}${s.liveHalf ?? ""}`;
      if (seen.has(k)) return;
      seen.add(k);
      if (s.phase === "HALF_REVIEW") half(s);
      if (s.phase === "ALL_STAR" && (s.standings?.year !== s.year || s.standings.months.length !== 4)) fail("올스타 때 전반기 순위표가 아님", `${s.year}`);
      if (s.phase === "SEASON_END" && (s.seasonLevel === "KBO" || s.seasonLevel === "MINOR")) season(s);
    },
  });
}

console.log(`■ 커리어 ${N} · 순위표 ${tables}장`);
console.log(`  순위별 평균 승률  ${pct.map((x, i) => `${i + 1}위 ${(x / tables).toFixed(3)}`).join(" · ")}`);
console.log(`  5·6위 동률 ${(tie5 / tables * 100).toFixed(0)}% · 전력 7위 아래가 가을야구 ${(jump / tables * 100).toFixed(0)}% · 전반기와 두 계단 이상 달라진 해 ${(moved / tables * 100).toFixed(0)}%`);
console.log(`  내가 팀보다 많이 뛴 달 ${(over / played * 100).toFixed(2)}% (0.1% 안쪽이어야 한다)`);
if (over / played > 0.001) fail("팀보다 많이 뛴 달이 흔하다");
const n = sum(rank);
console.log(`■ 내 팀 순위 (평균 ${(rank.reduce((a, x, i) => a + x * i, 0) / n).toFixed(2)}위)  ${rank.slice(1).map((x, i) => `${i + 1}위 ${(x / n * 100).toFixed(0)}%`).join(" · ")}`);
console.log(`■ 전력 순위 → 실제 순위(가을야구)  ${byPower.slice(1).map((b, i) => `${i + 1}→${(b[1] / b[0]).toFixed(1)}(${(b[2] / b[0] * 100).toFixed(0)}%)`).join(" ")}`);
console.log(`■ 어긋남 ${bad.size}종 (0이어야 한다)`);
for (const [k, v] of bad) console.log(`  ✗ ${k} ${v}건 — ${eg.get(k)}`);
process.exit(bad.size ? 1 : 0);
