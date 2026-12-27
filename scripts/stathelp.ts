/**
 * 숫자 설명(`src/lib/stathelp.ts`)이 엔진과 맞는지.
 * 같은 선수·같은 주사위에서 **그 숫자만** 바꿔 넣고, 적어둔 방향대로 움직이는지 · "상관없다"던 것이 정말 그대로인지 본다.
 */
import { EVENTS, advance, assignRole, buildNegotiation, computeHof, draftScore, makeTransferTargets, marketValue, newGame } from "../src/lib/career";
import { rollClutch } from "../src/lib/clutch";
import { CHAINS } from "../src/lib/events";
import { legacyContext, secondLifeOptions } from "../src/lib/legacy";
import { isCalledUp, TOURNAMENTS } from "../src/lib/national";
import { rollCandidate, rollTrainGrade } from "../src/lib/player";
import { RNG } from "../src/lib/rng";
import { roleTier } from "../src/lib/roles";
import { judgeAllStar, simHitter, simPitcher } from "../src/lib/sim";
import { STAT_HELP, usesNow, type StatId } from "../src/lib/stathelp";
import { teamById } from "../src/lib/teams";
import type { GameState } from "../src/lib/types";
import { autoPlay } from "./autoplay";

const camps: GameState[] = [], ends: GameState[] = [], amateurs: GameState[] = [];
for (let i = 0; i < 60; i++) {
  const [kind, position, styleId] = ([["HITTER", "1B", "slugger"], ["PITCHER", "SP", "power_p"], ["HITTER", "CF", "contact"], ["PITCHER", "CP", "power_p"]] as const)[i % 4];
  const p = rollCandidate({ name: "검수", number: 1, kind, position, bats: "R", throws: "R", styleId, armSlot: kind === "PITCHER" ? "OVER" : undefined } as never, new RNG(4100 + i * 37));
  autoPlay(newGame(p, "DAG", i * 53 + 7), { onStep: (g) => {
    const kbo = g.seasons.filter((r) => r.level === "KBO").length;
    if (g.phase === "DRAFT") amateurs.push(structuredClone(g));
    if (g.phase === "SPRING_CAMP" && g.contract && kbo >= 3 && g.seasons.at(-1)?.level === "KBO" && g.year % 3 === 0) camps.push(structuredClone(g));
    if (g.phase === "SECOND_LIFE") ends.push(structuredClone(g));
  } });
}

const set = (g: GameState, id: StatId, v: number): GameState => {
  const s = structuredClone(g);
  if (id === "fame") s.player.fame = v; else if (id === "condition") s.player.condition = v; else if (id === "trust") s.trust = v; else s.teammate = v;
  return s;
};
let bad = 0;
const LO = 35, HI = 90;
/** want: 1 오른다 · -1 내린다 · 0 그대로 */
function check(id: StatId, what: string, pool: GameState[], f: (s: GameState, rng: RNG) => number, want: number) {
  let lo = 0, hi = 0, n = 0;
  pool.forEach((g, i) => { for (let k = 0; k < 6; k++) { lo += f(set(g, id, LO), new RNG(i * 91 + k)); hi += f(set(g, id, HI), new RNG(i * 91 + k)); n++; } });
  const d = (hi - lo) / Math.max(1, n);
  const ok = n > 0 && (want === 0 ? Math.abs(d) < 1e-9 : Math.sign(d) === want);
  if (!ok) bad++;
  console.log(`  ${ok ? "○" : "✗"} ${STAT_HELP[id].name.padEnd(6)} ${what.padEnd(16)} ${(lo / n).toFixed(3)} → ${(hi / n).toFixed(3)}`);
}
/** 문턱 — 바로 아래에서는 닫혀 있고 그 값에서 열린다 */
function gate(id: StatId, what: string, pool: GameState[], at: number, open: (s: GameState) => boolean) {
  const under = pool.filter((g) => open(set(g, id, at - 1))).length, on = pool.filter((g) => open(set(g, id, at))).length;
  const text = STAT_HELP[id].uses.some((u) => u.body.includes(String(at)));
  const ok = under === 0 && on > 0 && text;
  if (!ok) bad++;
  console.log(`  ${ok ? "○" : "✗"} ${STAT_HELP[id].name.padEnd(6)} ${what} 문턱 ${at} — ${at - 1}에서 ${under}명 · ${at}에서 ${on}명${text ? "" : " · 설명에 그 숫자가 없다"}`);
}

const lastRec = (s: GameState) => s.seasons.at(-1)!;
const tier = (s: GameState, r: RNG) => { const a = assignRole(s.player, teamById(s.contract!.teamId), s.serviceYears, s.trust, r); return a.level === "KBO" ? roleTier(a.role) : 0; };
const line = (s: GameState, r: RNG) => (s.player.kind === "HITTER" ? simHitter : simPitcher)({
  player: s.player, level: "KBO", role: lastRec(s).role, teamPower: 70, availability: 1, rng: r }).war;
const MONTHS = ["4월", "5월", "6월", "7월"].map((label, i) => ({ key: `m${i + 4}`, label }));
const odds = (s: GameState, r: RNG) => rollClutch({ ...s, seasonLevel: "KBO" }, r, MONTHS)?.options.reduce((a, o) => a + o.odds, 0) ?? 0;
const nego = (s: GameState) => buildNegotiation(s, lastRec(s));
const push = (s: GameState) => Math.max(...nego(s).options.map((o) => o.odds).filter((x) => x < 1));
const move = (s: GameState, r: RNG) => { const t = makeTransferTargets(s, r); return t.reduce((a, x) => a + x.odds, 0) / Math.max(1, t.length); };
const campCond = (s: GameState) => { const t = { ...structuredClone(s), pendingTraining: s.pendingTraining }; return advance(t, { type: "TRAIN", optionId: t.pendingTraining![0].id }).player.condition; };
const grade = (s: GameState, r: RNG) => (rollTrainGrade(s.player, r) as { mul: number }).mul;
const allstar = (s: GameState, r: RNG) => Number(judgeAllStar(lastRec(s).line, "KBO", s.player.fame, r, lastRec(s).role));

console.log(`■ 설명대로 움직이는가 (캠프 ${camps.length} · 드래프트 ${amateurs.length} · 은퇴 ${ends.length}, ${LO} → ${HI})`);
check("fame", "드래프트", amateurs, draftScore, 1);
check("fame", "FA 몸값", camps, (s) => marketValue(s), 1);
check("fame", "대표팀", camps, (s, r) => Number(isCalledUp(s, TOURNAMENTS.WBC, r)), 1);
check("fame", "연봉 제시액", camps, (s) => nego(s).offer, 1);
check("fame", "올스타", camps, allstar, 1);
check("fame", "이적 관심", camps, move, 1);
check("trust", "1군 입지", camps, tier, 1);
check("trust", "재협상", camps, push, 1);
check("trust", "연봉 제시액", camps, (s) => nego(s).offer, 1);
check("trust", "이적 신청", camps, move, -1);
check("teammate", "캠프 뒤 컨디션", camps, campCond, 1);
check("condition", "경기 성적", camps, line, 1);
check("condition", "승부처", camps, odds, 1);
check("condition", "겨울 훈련", camps, grade, 1);

console.log("■ 상관없다던 것이 그대로인가");
check("fame", "경기 성적", camps, line, 0);
check("fame", "훈련", camps, grade, 0);
check("fame", "1군 보직", camps, tier, 0);
check("fame", "명예의 전당", ends, (s) => computeHof(s).score, 0);
check("trust", "경기 성적", camps, line, 0);
check("trust", "훈련", camps, grade, 0);
check("trust", "FA 몸값", camps, (s) => marketValue(s), 0);
check("teammate", "연봉", camps, (s) => nego(s).offer, 0);
check("teammate", "1군 보직", camps, tier, 0);
check("teammate", "FA 몸값", camps, (s) => marketValue(s), 0);
check("condition", "연봉", camps, (s) => nego(s).offer, 0);
check("condition", "드래프트", amateurs, draftScore, 0);
check("condition", "대표팀", camps, (s, r) => Number(isCalledUp(s, TOURNAMENTS.WBC, r)), 0);

console.log("■ 문턱");
const ev = (id: string) => (s: GameState) => EVENTS.find((e) => e.id === id)!.when(s);
const chain = (k: string) => (s: GameState) => CHAINS.find((c) => c.key === k)!.when(s);
const life = (k: string) => (s: GameState) => secondLifeOptions(legacyContext(s, computeHof(s).score)).some((o) => o.id === k);
gate("fame", "구설수", camps, 30, ev("scandal"));
gate("fame", "광고 촬영", camps, 35, ev("cf"));
gate("fame", "광고 제안", camps, 68, chain(CHAINS.find((c) => /광고/.test(JSON.stringify(c.prompt(camps[0]))))!.key));
gate("fame", "해설위원", ends, 45, life("COMMENTATOR"));
gate("trust", "주장", camps, 55, chain("CAPTAINCY"));
gate("teammate", "감독", ends, 45, life("MANAGER"));
for (const id of Object.keys(STAT_HELP) as StatId[]) if (usesNow(id, "AM").later.some((u) => u.title === "드래프트") || usesNow(id, "PRO").now.some((u) => u.stage === "AM")) { bad++; console.log("  ✗ 때가 안 맞는 설명", id); }
console.log(`■ 설명과 다른 곳 ${bad}건 (0이어야 한다)`);
process.exitCode = bad ? 1 : 0;
