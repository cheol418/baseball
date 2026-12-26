/**
 * 투수의 지명 순위 — 타자와 같은 폭으로 갈리는가.
 *
 * `draft.ts`는 중견수 하나만 굴려서, 선발투수의 85%가 1라운드에 뽑히는 것을
 * 오래 몰랐다. 등판 수가 많아 쌓이는 탈삼진·WAR가 그대로 점수가 됐기 때문이다.
 */
import { advance, newGame } from "../src/lib/career";
import { rollCandidate } from "../src/lib/player";
import { RNG } from "../src/lib/rng";
import type { GameState, PitcherLine, Position } from "../src/lib/types";

const N = 250;
const q = (a: number[], p: number) => a[Math.floor(a.length * p)];
for (const [kind, pos, style] of [["HITTER", "CF", "toolsy"], ["PITCHER", "SP", "power_p"], ["PITCHER", "SP", "control_p"], ["PITCHER", "RP", "rubber_p"], ["PITCHER", "CP", "strikeout_p"]] as ["HITTER" | "PITCHER", Position, string][]) {
  for (const path of ["DRAFT", "COLLEGE"] as const) {
    const pick: number[] = [], era: number[] = [], k9: number[] = [];
    for (let i = 0; i < N; i++) {
      const p = rollCandidate({ name: "샘플", number: 1, kind, position: pos, bats: "R", throws: "R", styleId: style }, new RNG(300 + i));
      let g: GameState = newGame(p, "DAG", i * 13 + 5), n = 0;
      while (!g.contract && n++ < 30) {
        if (g.phase === "HS_SEASON" || g.phase === "COLLEGE_SEASON") g = advance(g, { type: "SIM_AMATEUR" });
        else if (g.phase === "PATH_CHOICE") g = advance(g, { type: "CHOOSE_PATH", path: g.draftMissed ? "COLLEGE" : path });
        else if (g.phase === "DRAFT") g = advance(g, { type: "DO_DRAFT" });
        else if (g.phase === "SPRING_CAMP") g = advance(g, { type: "TRAIN", optionId: g.pendingTraining![0].id });
        else break;
      }
      pick.push(g.draftPick?.overall || 111);
      const am = g.seasons.filter((r) => r.level === "HS" || r.level === "COLLEGE").pop()!.line as PitcherLine;
      era.push(am.era ?? 0); k9.push(am.k9 ?? 0);
    }
    for (const a of [pick, era, k9]) a.sort((x, y) => x - y);
    console.log(`  ${pos} ${style.padEnd(12)}${path === "DRAFT" ? "고졸" : "대졸"}  지명 ${q(pick, .25)} / ${q(pick, .5)} / ${q(pick, .75)}순위 · 1라운드 ${Math.round(pick.filter((x) => x <= 10).length / N * 100)}%`
      + ` · 미지명 ${pick.filter((x) => x > 110).length}` + (kind === "PITCHER" ? ` · 마지막 학교 성적 ERA ${q(era, .5).toFixed(2)} K/9 ${q(k9, .5).toFixed(1)}` : ""));
  }
}
