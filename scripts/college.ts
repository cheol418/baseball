/**
 * 대학 셋이 서로 다른 값을 하는가 — 같은 선수로 학교만 바꿔 짝지어 잰다.
 * 어느 하나가 전부 앞서면 고를 이유가 없다. `career`를 붙이면 은퇴까지 돌린다.
 */
import { advance, collegeKey, draftForecast, draftScore, newGame } from "../src/lib/career";
import { overall, rollCandidate } from "../src/lib/player";
import { RNG } from "../src/lib/rng";
import { collegeOffers, type CollegeTier } from "../src/lib/school";
import { isHitterLine } from "../src/lib/sim";
import type { GameState } from "../src/lib/types";
import { placementScore } from "../src/lib/amateur";
import { autoPlay } from "./autoplay";

const CAREER = process.argv.includes("career");
const N = CAREER ? 180 : 500;
const ALL: CollegeTier[] = ["STRONG", "MID", "WEAK"];
/** 이름을 붙이면 그 학교만 — 셋을 나눠 동시에 돌릴 때 */
const TIERS = ALL.some((t) => process.argv.includes(t)) ? ALL.filter((t) => process.argv.includes(t)) : ALL;
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const make = (i: number) => {
  const hit = i % 2 === 0;
  const p = rollCandidate({
    name: "표본", number: i % 100, kind: hit ? "HITTER" : "PITCHER", position: hit ? "CF" : "SP",
    bats: "R", throws: "R", styleId: hit ? "toolsy" : "power_p", armSlot: hit ? undefined : "OVER",
  }, new RNG(900 + i * 7));
  return newGame(p, ["SEO", "DAG", "BUS"][i % 3], i * 31 + 5);
};

for (const years of CAREER ? [4] : [2, 4]) {
  console.log(`■ 대학 ${years}년 (각 n=${N})`);
  for (const tier of TIERS) {
    const r = { score: [] as number[], ovr: [] as number[], pa: [] as number[], tour: [] as number[], fame: [] as number[], first: 0, war: [] as number[], undrafted: 0 };
    for (let i = 0; i < N; i++) {
      if (CAREER) {
        const g = autoPlay(make(i), { college: true, collegeTier: tier });
        r.war.push(g.seasons.filter((x) => x.level === "KBO").reduce((a, x) => a + x.line.war, 0));
        continue;
      }
      let g: GameState = make(i), guard = 0;
      while (g.phase !== "DRAFT" && guard++ < 30) {
        const done = g.seasons.filter((x) => x.level === "COLLEGE").length;
        if (g.phase === "HS_SEASON" || g.phase === "COLLEGE_SEASON") g = advance(g, { type: "SIM_AMATEUR" });
        else if (g.phase === "SPRING_CAMP") g = advance(g, { type: "TRAIN", optionId: g.pendingTraining![i % g.pendingTraining!.length].id });
        else if (g.phase === "PATH_CHOICE") {
          const rec = g.seasons[g.lastSeasonIndex ?? -1];
          if (rec?.clutchSituation && !rec.clutch) g = advance(g, { type: "RESOLVE_CLUTCH", choice: rec.clutchSituation.options[0].id, where: "AM" });
          else g = advance(g, { type: "CHOOSE_PATH", path: done * 2 < years ? "COLLEGE" : "DRAFT", college: collegeOffers(collegeKey(g)).find((c) => c.tier === tier)!.name });
        } else break;
      }
      const rec = g.seasons[g.seasons.length - 1];
      r.score.push(draftScore(g)); r.ovr.push(overall(g.player)); r.fame.push(g.player.fame);
      if (isHitterLine(rec.line)) r.pa.push(rec.line.pa);
      r.tour.push((rec.tournaments ?? []).reduce((a, t) => a + placementScore(t.placement), 0));
      const f = draftForecast(g).round;
      if (f.startsWith("1라운드")) r.first++;
      if (f === "미지명 유력") r.undrafted++;
    }
    const sd = Math.sqrt(avg(r.war.map((x) => (x - avg(r.war)) ** 2)) / N);
    console.log(CAREER ? `  ${tier.padEnd(7)} 통산 WAR ${avg(r.war).toFixed(1)} ± ${sd.toFixed(1)}`
      : `  ${tier.padEnd(7)} 대회 ${avg(r.tour).toFixed(1).padStart(4)} · 타석 ${avg(r.pa).toFixed(0).padStart(3)} · OVR ${avg(r.ovr).toFixed(1)} · 인지도 ${avg(r.fame).toFixed(0)} · 지명 점수 ${avg(r.score).toFixed(1)} · 1라운드 예상 ${(r.first / N * 100).toFixed(0)}% · 미지명 ${(r.undrafted / N * 100).toFixed(0)}%`);
  }
}
