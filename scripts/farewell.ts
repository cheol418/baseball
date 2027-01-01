/**
 * 은퇴의 까닭과 마지막 모습이 그 선수의 기록과 맞는가, 그리고 정말 여러 갈래인가.
 *
 *   npx tsx scripts/farewell.ts [커리어 수]
 *
 * 마흔셋이면 누구에게나 "몸이 더 이상 버텨주지 않았습니다"가 떴다.
 * 판정은 `farewell.ts`를 다시 부르지 않고 **적힌 글자**를 기록과 견준다.
 */
import { newGame, retirementHonors } from "../src/lib/career";
import { exitReason, farewellScene, honorLine } from "../src/lib/farewell";
import { rollCandidate } from "../src/lib/player";
import { seasonsAtLevel } from "../src/lib/records";
import { RNG } from "../src/lib/rng";
import { teamById } from "../src/lib/teams";
import type { GameState } from "../src/lib/types";
import { autoPlay } from "./autoplay";

const N = Number(process.argv[2] ?? 240);
const bad: Record<string, string[]> = {}, scenes: Record<string, number> = {}, reasons: Record<string, number> = {};
const hit = (k: string, v: string) => (bad[k] ??= []).push(v);

function check(g: GameState, tag: string) {
  const f = farewellScene(g), why = g.retireReason ?? "";
  const honor = retirementHonors(g), all = `${why} ${f.title} ${f.body} ${honor ? honorLine(g, honor) : ""}`;
  const pro = g.seasons.filter((r) => r.level === "KBO" || r.level === "MINOR"), last = pro[pro.length - 1];
  const kbo = seasonsAtLevel(g.seasons, "KBO").filter((r) => r.line.g > 0);
  const t = `${tag} ${g.player.age}세 ${last?.level} ${last?.role} — ${all}`;
  if (JSON.stringify(farewellScene(g)) !== JSON.stringify(f)) hit("다시 열면 달라진다", t);
  if (/undefined|null|NaN|\((가|는|를|과|으)\)/.test(all)) hit("빈칸이나 조사", t);
  if (/달성을/.test(all)) hit("달성을 채웠다", t);
  if (/버텨주지/.test(all)) hit("까닭 없는 몸 탓", t);
  if (/부상|다친|재활/.test(all) && !last?.hurt) hit("안 다친 해의 부상 이야기", t);
  if (/우승/.test(all) && !last?.champion) hit("우승하지 않은 해의 우승", t);
  if (/상을 안고/.test(all) && !(last.level === "KBO" && last.awards.some((a) => a !== "올스타"))) hit("상 없는 해의 상", t);
  if (/채웠습니다/.test(all) && !last.milestones?.length) hit("없는 기록", t);
  if (/2군 구장|2군에서 보냈/.test(all) && last.level !== "MINOR") hit("1군에서 끝났는데 2군 이야기", t);
  if (/젊은 선수를 택했/.test(all) && (last.byLevel?.KBO ?? last.line).war < 2) hit("부진한 해에 성적이 남았다", t);
  if (/하나뿐이었/.test(all) && pro.some((r) => r.teamId !== last.teamId)) hit("여러 팀에서 뛴 원클럽", t);
  if (/닿지 못한|밟지 못했/.test(all) !== !kbo.length) hit("1군 출장과 어긋난다", t);
  if (g.player.kind === "PITCHER" ? /방망이|타석|안타|홈런/.test(all) : /마지막 등판|세이브|홀드|타자들/.test(all)) hit("투수와 타자의 말이 섞였다", t);
  if (honor && /마지막 유니폼은 달랐|가장 오래 뛴/.test(honorLine(g, honor)) !== (last.teamId !== honor.teamId)) hit("식을 연 팀", `${t} ${teamById(honor.teamId).name}`);
}

for (let i = 0; i < N; i++) {
  const h = i % 2 === 1, pos = h ? (["CF", "1B", "SS"] as const)[i % 3] : (["SP", "RP", "CP"] as const)[i % 3];
  const p = rollCandidate({
    name: `선수${i}`, number: 1 + (i % 90), kind: h ? "HITTER" : "PITCHER", position: pos,
    bats: "R", throws: "R", styleId: h ? "gap" : "power_p", armSlot: h ? undefined : "OVER",
  }, new RNG(9000 + i * 17));
  const g = autoPlay(newGame(p, "DAG", i * 41 + 3), { college: i % 4 >= 2 });
  const k = farewellScene(g).kind;
  scenes[k] = (scenes[k] ?? 0) + 1;
  const r = (g.retireReason ?? "없음").replace(/\d+/g, "#");
  reasons[r] = (reasons[r] ?? 0) + 1;
  check(g, `#${i}`);
  // 드물게만 닿는 끝도 같은 기록으로 세워 본다 — 스스로 그만둔 해와 마흔셋, 그리고 커리어 중간의 어느 해
  for (const cut of [g.seasons.length, Math.ceil(g.seasons.length * 0.6)]) {
    const s = { ...g, seasons: g.seasons.slice(0, cut) } as GameState;
    if (!s.seasons.some((x) => x.level === "KBO" || x.level === "MINOR")) continue;
    check({ ...s, retireWhy: "SELF", retireForced: undefined, retireReason: "스스로 유니폼을 벗기로 결정했습니다." }, `#${i}/${cut} 스스로`);
    const old = { ...s, retireWhy: "AGE" as const, player: { ...s.player, age: 43 } };
    check({ ...old, retireReason: exitReason(old, "AGE") }, `#${i}/${cut} 마흔셋`);
  }
}
const show = (o: Record<string, number>) => { for (const [k, v] of Object.entries(o).sort((a, b) => b[1] - a[1])) console.log(`  ${(v / N * 100).toFixed(1).padStart(5)}%  ${k}`); };
console.log(`■ 커리어 ${N}개 · 은퇴 사유 ${Object.keys(reasons).length}종`); show(reasons);
console.log(`\n■ 마지막 모습 ${Object.keys(scenes).length}종`); show(scenes);
console.log(`\n■ 기록과 어긋난 말 ${Object.keys(bad).length}종 (0이어야 한다)`);
for (const [k, v] of Object.entries(bad)) console.log(`  ${k} ${v.length}건\n    ${v[0]}`);
if (Object.keys(bad).length) process.exitCode = 1;
