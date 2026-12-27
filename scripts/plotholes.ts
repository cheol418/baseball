/**
 * 줄거리의 구멍 — 한 화면만 보면 멀쩡한데 **앞뒤로 놓으면** 말이 안 되는 것.
 *
 * 플레이 검수 에이전트가 은퇴까지 읽으며 찾아낸 것들이다. 숫자 검사(`integrity`)도
 * 문구 검사(`textcheck`)도 통과한 채로 화면에 나가고 있었다. 전부 0이어야 한다.
 */
import { newGame } from "../src/lib/career";
import { rollCandidate } from "../src/lib/player";
import { RNG } from "../src/lib/rng";
import { isRotationRole } from "../src/lib/roles";
import { isHitterLine, LEVEL_GAMES, missedGames } from "../src/lib/sim";
import { TEAMS } from "../src/lib/teams";
import type { GameState, PitcherLine, Position } from "../src/lib/types";
import { autoPlay } from "./autoplay";

const N = Number(process.argv[2] ?? 150);
const WHO: ["HITTER" | "PITCHER", Position, string][] = [
  ["HITTER", "1B", "slugger"], ["PITCHER", "SP", "power_p"], ["HITTER", "CF", "speedster"],
  ["PITCHER", "CP", "strikeout_p"], ["PITCHER", "RP", "rubber_p"], ["HITTER", "SS", "defense"],
];
const bad = new Map<string, { n: number; ex: string }>();
const hit = (k: string, ex: string) => {
  const b = bad.get(k); if (b) b.n++; else bad.set(k, { n: 1, ex });
};
let seasons = 0, offers = 0, intl = 0, rehab = 0, back = 0;

for (let i = 0; i < N; i++) {
  const [kind, position, styleId] = WHO[i % WHO.length];
  const p = rollCandidate({ name: "표본", number: 7, kind, position, bats: "R", throws: "R", styleId }, new RNG(7700 + i));
  const seen = new Set<string>();
  const onStep = (g: GameState) => {
    // 1. 개막 전에 다쳐 말소됐는데 4월을 뛴다
    if (g.phase === "FIRST_HALF" && g.rehab) seen.add(`r${g.year}`);
    const open = g.monthLines?.[0];
    if (g.phase === "HALF_REVIEW" && open?.key === "4" && seen.has(`r${g.year}`) && !seen.has(`o${g.year}`)) {
      seen.add(`o${g.year}`); rehab++;
      if (open.line.g > 0) hit("재활로 말소된 해의 4월에 출장", `${g.year} ${open.line.g}경기`);
      if (!g.rehab) back++;
    }
    // 불펜으로 시즌을 마쳤는데 가을에만 선발로 나선다
    const fall = g.postseason?.line;
    if (g.phase === "SEASON_END" && fall && !isHitterLine(fall) && g.seasonRole && !isRotationRole(g.seasonRole) && fall.gs > 0)
      hit("불펜 시즌의 가을 선발", `${g.year} ${g.seasonRole} 선발 ${fall.gs}`);
    // 2. 보직이 채울 수 없는 FA 옵션
    for (const o of g.pendingOffers ?? []) {
      const k = `${g.year}${o.teamId}`;
      if (seen.has(k)) continue;
      seen.add(k); offers++;
      if (o.styleNote.startsWith("전액 보장") && o.incentive > 0) hit("전액 보장인데 옵션이 붙음", `${o.guaranteed} / ${o.total}`);
      if (g.player.position === "SP" ? /세이브|홀드/.test(o.incentiveNote) : kind === "PITCHER" && /이닝|승 달성/.test(o.incentiveNote))
        hit("보직이 채울 수 없는 FA 옵션", `${g.player.position}: ${o.incentiveNote}`);
    }
  };
  const g = autoPlay(newGame(p, TEAMS[i % 10].id, 31000 + i * 11), { onStep, clutchPick: i % 3, college: i % 4 === 0, resolve: ["team", "title", "body", "break"][i % 4] });

  // 3. 같은 이정표를 두 번 달성한다
  const marks = g.seasons.flatMap((r) => r.milestones ?? []);
  for (const m of new Set(marks)) if (marks.filter((x) => x === m).length > 1) hit("같은 통산 이정표를 두 번 달성", m);

  for (const r of g.seasons) {
    seasons++;
    const miss = missedGames(r.note);
    const cap = LEVEL_GAMES[r.level === "HS" || r.level === "COLLEGE" ? r.level : "KBO"];
    // 4. 빠졌다는 경기와 뛴 경기를 더하면 시즌을 넘는다
    if (miss > 0 && isHitterLine(r.line) && r.line.g + miss > cap + 4) hit("결장 + 출장이 시즌 경기 수를 넘음", `${r.level} ${r.line.g} + ${miss} > ${cap}`);
    // 5. 학교 투수가 학교 경기 수보다 많이 던진다
    if (!isHitterLine(r.line) && (r.level === "HS" || r.level === "COLLEGE") && r.line.g > cap) hit("학교 경기 수를 넘는 등판", `${r.level} ${r.line.g}경기`);
    // 6. 평균자책이 화면의 이닝·자책과 다르다
    if (!isHitterLine(r.line)) {
      const l = r.line as PitcherLine, ip = Math.round(l.ip * 3) / 3;
      if (ip > 0 && Math.abs((l.er * 9) / ip - l.era) > 0.011) hit("이닝·자책과 평균자책이 어긋남", `${l.ip} ${l.er} ${l.era}`);
    }
  }
  // 7. 국제대회 한 줄이 기록과 다르다
  for (const t of g.intlResults) {
    intl++;
    const l = t.line;
    if (isHitterLine(l) ? !t.note.includes(`${l.hr}홈런`) || !t.note.includes(l.avg.toFixed(3).replace(/^0/, "")) : !t.note.includes(l.era.toFixed(2)))
      hit("국제대회 요약이 기록과 다름", t.note);
  }
}
console.log(`■ 커리어 ${N}개 · 시즌 ${seasons} · FA 제안 ${offers} · 국제대회 ${intl} · 재활 개막 ${rehab}(전반기 안에 복귀 ${back})`);
console.log(`■ 줄거리의 구멍 ${bad.size}종 (0이어야 한다)`);
for (const [k, v] of bad) console.log(`  ${k}  ${v.n}건 — 예: ${v.ex}`);
process.exitCode = bad.size ? 1 : 0;
