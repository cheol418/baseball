/** 다쳐서 비운 달의 안내(`absence.ts`)가 그 달 기록과 맞는가 — 뛴 달에 "못 뛰었다"고 하지 않는다 */
import { absenceOf } from "../src/lib/absence";
import { newGame } from "../src/lib/career";
import { rollCandidate } from "../src/lib/player";
import { RNG } from "../src/lib/rng";
import type { GameState } from "../src/lib/types";
import { autoPlay } from "./autoplay";

const bad = new Map<string, number>(), causes = new Map<string, number>();
const hit = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
let months = 0, full = 0, part = 0, empty = 0;
for (let i = 0; i < 160; i++) {
  const pit = i % 2 === 1;
  const p = rollCandidate({
    name: "김시험", number: 1, kind: pit ? "PITCHER" : "HITTER", position: pit ? (["SP", "RP", "CP"] as const)[i % 3] : "CF",
    bats: "R", throws: "R", styleId: pit ? "power_p" : "gap", armSlot: pit ? "OVER" : undefined,
  }, new RNG(900 + i));
  const seen = new Set<string>();
  autoPlay(newGame(p, "DAG", i * 17), {
    military: i % 3 ? "ACTIVE" : "SANGMU", onStep: (g: GameState) => {
      const key = `${g.year}${g.liveHalf}`;
      if (g.phase !== "HALF_REVIEW" || !g.monthLines || seen.has(key)) return;
      seen.add(key);
      for (const m of g.monthLines) {
        months++;
        const a = absenceOf(g, m.label, m.line.g);
        if (m.line.g === 0) empty++;
        if (!a) continue;
        if (a.full) full++; else part++;
        hit(causes, a.cause);
        if (a.full && m.line.g > 0) hit(bad, "뛴 달에 못 뛰었다고 함");
        if (a.full && !a.back) hit(bad, "언제 돌아오는지 없음");
        if (/null|undefined|NaN/.test(a.line + (a.back ?? "") + a.cause)) hit(bad, "빈칸");
        if (a.back?.startsWith(m.label)) hit(bad, "빈 달이 곧 복귀 달");
      }
    },
  });
}
console.log(`■ 월 카드 ${months} · 통째로 빈 달 ${full} · 일부만 뛴 달 ${part} · 0경기인 달 ${empty}`);
console.log(`■ 까닭 ${[...causes].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(" · ")}`);
console.log(`■ 기록과 어긋난 안내 ${bad.size}종 (0이어야 한다)`);
for (const [k, n] of bad) console.log(`  ✗ ${k} ${n}건`);
process.exit(bad.size ? 1 : 0);
