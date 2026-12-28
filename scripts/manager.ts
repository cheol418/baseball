/** 감독 — 재임이 실제와 맞는가, 교체가 커리어를 흔드는가, 분포를 깨지 않는가 */
import { RNG } from "../src/lib/rng";
import { rollCandidate } from "../src/lib/player";
import { newGame } from "../src/lib/career";
import { autoPlay } from "./autoplay";
import { managerFit, managerStyle, MANAGER_STYLES } from "../src/lib/manager";
import { rowOf } from "../src/lib/standings";
import type { GameState } from "../src/lib/types";

const ARCH = [
  ["HITTER", "CF", "toolsy"], ["HITTER", "1B", "slugger"], ["HITTER", "C", "defense"],
  ["PITCHER", "SP", "power_p"], ["PITCHER", "SP", "control_p"], ["PITCHER", "CP", "power_p"],
] as const;

const tenures: number[] = [];
const changes: number[] = [];
const fits: number[] = [];
const byStyle: Record<string, { fit: number; n: number }> = {};
const trustDrops: number[] = [];
let seasons = 0;
/** 지난해 순위별 — [그해를 넘긴 감독, 물러난 감독]. 순위는 그해 순위표에서 따로 읽는다 */
const byRank: Record<string, [number, number]> = {};
const bandOf = (r?: number) => !r ? "모름(복무)" : r <= 2 ? "1~2위" : r <= 5 ? "3~5위" : r <= 7 ? "6~7위" : "8~10위";
let slump = 0, term = 0, fires = 0;
/** 통보에 적힌 까닭이 사실과 다른 것 */
const wrong: string[] = [];

for (let i = 0; i < 300; i++) {
  const [kind, pos, style] = ARCH[i % ARCH.length];
  const rng = new RNG(4800 + i * 13);
  const p = rollCandidate({ name: "나", number: 1, kind, position: pos as never, bats: "R", throws: "R", styleId: style, armSlot: kind === "PITCHER" ? "OVER" : undefined }, rng);
  const seen = new Set<number>();
  let lastName: string | null = null, lastSeasons = 0, nChange = 0, lastTrust = 55;

  const table = new Map<number, GameState["standings"]>();
  let prev: { name: string; teamId: string; since: number } | null = null, checked = 0;
  const g: GameState = autoPlay(newGame(p, "DAG", i * 19), {
    onStep: (x: GameState) => {
      if (x.standings) table.set(x.standings.year, x.standings);
      const now = x.manager;
      if (now && x.phase !== "SPRING_CAMP" && checked !== x.year) {
        checked = x.year;
        if (prev && prev.teamId === now.teamId && prev.since < x.year) {
          const t = table.get(x.year - 1);
          const rank = t ? rowOf(t, now.teamId)?.rank : undefined;
          const b = (byRank[bandOf(rank)] ??= [0, 0]);
          b[0]++;
          if (now.since === x.year) {
            b[1]++; fires++;
            const n = (x.notices ?? []).find((v) => v.id.startsWith(`${x.year}-`) && v.eyebrow === "New Manager" && v.title === `${now.name} 감독 부임`);
            const body = n?.body ?? x.logs.find((v) => v.title === `${now.name} 감독 부임`)?.body ?? "";
            const said = body.match(/지난해 (\d+)위/)?.[1], years = body.match(/(\d+)년 동안/)?.[1];
            if (said) slump++; else if (years) term++;
            const champ = x.seasons.some((r) => r.year === x.year - 1 && r.champion);
            if (!said && !years) wrong.push(`까닭 없음 — ${body}`);
            if (said && (Number(said) !== rank || Number(said) < 6)) wrong.push(`${rank}위인데 — ${body}`);
            if (years && Number(years) !== x.year - prev.since) wrong.push(`${x.year - prev.since}년인데 — ${body}`);
            if (!body.includes(prev.name)) wrong.push(`전임은 ${prev.name}인데 — ${body}`);
            if (champ) wrong.push(`우승한 이듬해 — ${body}`);
          }
        }
        prev = { name: now.name, teamId: now.teamId, since: now.since };
      }
      if (x.phase !== "SPRING_CAMP" || !x.manager || seen.has(x.year)) return;
      seen.add(x.year); seasons++;
      const m = x.manager;
      if (lastName && lastName !== m.name) {
        tenures.push(lastSeasons);
        nChange++;
        // 교체 직후 신뢰가 얼마나 빠졌나 (팀 이동이 아닌 경질만 대략 잡힌다)
        if (lastTrust > x.trust) trustDrops.push(lastTrust - x.trust);
      }
      lastName = m.name; lastSeasons = m.seasons + 1; lastTrust = x.trust;
      const f = managerFit(m, x);
      fits.push(f);
      const s2 = managerStyle(m.styleId).name;
      (byStyle[s2] ??= { fit: 0, n: 0 });
      byStyle[s2].fit += f; byStyle[s2].n++;
    },
  });
  void g;
  changes.push(nChange);
}
const avg = (a: number[]) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const q = (a: number[], x: number) => [...a].sort((m, n) => m - n)[Math.floor(a.length * x)] ?? 0;
console.log(`■ 감독 (스프링캠프 ${seasons}회)`);
console.log(`  재임 — 평균 ${avg(tenures).toFixed(1)}시즌 · 중앙 ${q(tenures, .5)} · 최대 ${Math.max(...tenures, 0)}   (실제 KBO 3년 안팎)`);
console.log(`  커리어당 감독 교체 ${avg(changes).toFixed(1)}회`);
console.log(`  경질 시 신뢰 낙폭 — 평균 ${avg(trustDrops).toFixed(1)} · 상위10% ${q(trustDrops, .9).toFixed(0)}`);
console.log(`\n■ 성향별 "나를 보는 눈" (인구 평균이 0 근처여야 분포가 안 밀린다)`);
for (const st of MANAGER_STYLES) {
  const v = byStyle[st.name];
  if (!v) continue;
  console.log(`  ${st.name.padEnd(9)} n=${String(v.n).padStart(4)}  평균 ${(v.fit / v.n >= 0 ? "+" : "") + (v.fit / v.n).toFixed(2)}`);
}
console.log(`  ★ 전체 평균 ${(avg(fits) >= 0 ? "+" : "") + avg(fits).toFixed(2)}  (0에서 멀면 입지 분포가 밀린다)`);

console.log(`\n■ 같은 팀에서 물러난 감독 ${fires}명 — 커리어당 ${(fires / changes.length).toFixed(2)}회 · 성적 부진 ${slump} · 계약 만료 ${term}`);
for (const k of ["1~2위", "3~5위", "6~7위", "8~10위", "모름(복무)"]) {
  const v = byRank[k];
  if (v) console.log(`  지난해 ${k.padEnd(7)} ${String(v[1]).padStart(4)} / ${String(v[0]).padStart(4)} = ${Math.round((v[1] / v[0]) * 100)}%`);
}
console.log(`■ 통보의 까닭이 사실과 다른 것 ${wrong.length}건 (0이어야 한다)`);
wrong.slice(0, 5).forEach((w) => console.log(`  ${w}`));
if (wrong.length) process.exitCode = 1;
