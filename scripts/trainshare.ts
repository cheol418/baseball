/**
 * 훈련이 제 값을 하는가 — 실제 커리어의 캠프마다 같은 주사위로 견준다.
 *
 *  · 적힌 몫 — 통보에 "훈련 효과"와 "자연 성장"으로 뜨는 값
 *  · 진짜 몫 — 훈련을 아예 안 한 겨울과 견준 능력치 합의 차이
 */
import { RNG } from "../src/lib/rng";
import { rollCandidate, grow, overall } from "../src/lib/player";
import { newGame, campRate } from "../src/lib/career";
import { resolveEffect } from "../src/lib/resolve";
import { autoPlay } from "./autoplay";
import type { GameState, Player } from "../src/lib/types";

const MODES = [["무난", 1], ["대성공", 1.7], ["헛돈", 0.4], ["지옥성공", 2.3], ["지옥실패", 0.42]] as const;
const BANDS = ["19~21", "22~24", "25~27", "28~30", "31~33", "34+"];
const bandOf = (a: number) => BANDS[a <= 21 ? 0 : a <= 24 ? 1 : a <= 27 ? 2 : a <= 30 ? 3 : a <= 33 ? 4 : 5];
const clone = (p: Player) => structuredClone(p);
const total = (p: Player) => Object.values(p.abilities as unknown as Record<string, number>).reduce((a, b) => a + b, 0);
const plus = (o: Partial<Record<string, number>>) => Object.values(o).reduce<number>((a, b) => a + Math.max(0, b ?? 0), 0);

type Acc = { n: number; said: number; nat: number; real: number; ovr: number; small: number; none: number };
const acc: Record<string, Acc> = {};

const N = Number(process.argv[2] ?? 80);
for (let i = 0; i < N; i++) {
  const hit = i % 2 === 0;
  const p = rollCandidate({
    name: "표본", number: 1, kind: hit ? "HITTER" : "PITCHER", position: hit ? "CF" : "SP", bats: "R", throws: "R",
    styleId: hit ? "gap" : "power_p", armSlot: hit ? undefined : "OVER",
  }, new RNG(8100 + i * 17));
  const seen = new Set<number>();
  autoPlay(newGame(p, "DAG", i * 41), {
    resolve: ["title", "build", "team", "manage"][(i >> 1) % 4],
    onStep: (g: GameState) => {
      if (g.phase !== "SPRING_CAMP" || !g.pendingTraining?.length || seen.has(g.year)) return;
      seen.add(g.year);
      const fx = resolveEffect(g);
      const run = (opt: Parameters<typeof grow>[2], mul: number) => {
        const q = clone(g.player);
        const r = grow(q, new RNG(g.year * 7 + i), opt, campRate(g) * fx.growth, mul, { breakMul: fx.breakMul, declineGuard: fx.declineGuard, hellWon: mul > 2 });
        return { q, r };
      };
      const idle = run(null, 1).q;
      const opt = g.pendingTraining[(g.year + i) % g.pendingTraining.length];
      for (const [name, mul] of MODES) {
        const { q, r } = run(opt, mul);
        const a = (acc[`${name}|${bandOf(g.player.age)}`] ??= { n: 0, said: 0, nat: 0, real: 0, ovr: 0, small: 0, none: 0 });
        const said = plus(r.gains), nat = plus(r.aging);
        a.n++; a.said += said; a.nat += nat;
        a.real += total(q) - total(idle); a.ovr += overall(q) - overall(idle);
        if (said < nat / 2) a.small++;
        if (said === 0) a.none++;
      }
    },
  });
}
for (const [name] of MODES) {
  console.log(`■ ${name}`);
  for (const b of BANDS) {
    const a = acc[`${name}|${b}`]; if (!a) continue;
    const f = (v: number) => (v / a.n).toFixed(1).padStart(5);
    console.log(`  ${b.padEnd(6)} 적힌 훈련 ${f(a.said)} · 적힌 자연 ${f(a.nat)} | 진짜 훈련 ${f(a.real)} · OVR ${f(a.ovr)}`
      + ` | 훈련이 자연의 절반 미만 ${(a.small / a.n * 100).toFixed(0).padStart(3)}% · 소득 없음 ${(a.none / a.n * 100).toFixed(0).padStart(3)}%  (n=${a.n})`);
  }
}
