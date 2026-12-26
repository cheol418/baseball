/**
 * 훈련한 방향과 반대되는 유형으로 바뀌지 않는가.
 *
 * "구속으로 지옥 훈련을 했더니 기교파가 됐다" — 플레이에서 나온 제보.
 * 매 스프링캠프의 같은 상태에서 모든 방향 × 지옥 여부를 돌려 화면 통보를 읽는다.
 * 엔진의 판정 함수를 다시 부르지 않도록 어긋나는 짝은 여기 손으로 적는다.
 */
import { RNG } from "../src/lib/rng";
import { getAb, rollCandidate, STYLES } from "../src/lib/player";
import { advance, newGame } from "../src/lib/career";
import { autoPlay } from "./autoplay";
import type { AbilityKey, GameState } from "../src/lib/types";

const CLASH: Record<string, string[]> = {
  stuff: ["제구형", "기교파", "땅볼유도형", "이닝이터", "노련형", "고무팔"],
  command: ["파워피처", "탈삼진형"],
  breaking: ["이닝이터", "고무팔"],
  body_p: ["파워피처", "탈삼진형"],
  power: ["교타자", "출루형", "대도", "수비형", "철인형"],
  contact: ["거포", "수비형", "강견형"],
  speed: ["거포", "강견형", "철인형", "해결사"],
  defense: ["거포", "중장거리형"],
  body_h: [],
};
const tally = new Map<string, { n: number; changed: number; clash: number; aged: number }>();
const pairs = new Map<string, number>();
let own = 0, ownBroke = 0;
let camps = 0, real = 0, careers = 0;

for (let i = 0; i < 6; i++) for (const st of STYLES) {
  const rng = new RNG(4100 + i * 37);
  const position = st.kind === "HITTER" ? "CF" : (["SP", "RP", "CP"] as const)[i % 3];
  const p = rollCandidate({ name: "표본", number: 1, kind: st.kind, position, bats: "R", throws: "R", styleId: st.id }, rng);
  careers++;
  const end = autoPlay(newGame(p, "DAG", i * 53 + 7), {
    college: i % 2 === 1,
    onStep: (g: GameState) => {
      if (g.phase !== "SPRING_CAMP") return;
      camps++;
      for (const o of g.pendingTraining ?? []) for (const hell of [false, true]) {
        // 자동 플레이는 통보를 닫지 않는다 — 비우지 않으면 지난 겨울의 변화를 또 센다
        const a = advance({ ...g, notices: [] }, { type: "TRAIN", optionId: o.id, hell, resolveId: "team" });
        const key = `${o.id}${hell ? " 지옥" : ""}`;
        const t = tally.get(key) ?? { n: 0, changed: 0, clash: 0, aged: 0 };
        t.n++;
        const note = (a.notices ?? []).find((x) => x.title === "유형 변화");
        const to = note?.change?.[0]?.to;
        // 카드에 지금 내 유형이 적힌 훈련 — 서른 전에는 이름이 바뀌면 안 된다
        const mine = STYLES.find((x) => x.id === g.player.styleId)!.name;
        if (g.player.age < 30 && o.desc.includes(mine)) { own++; if (to) ownBroke++; }
        if (to) {
          t.changed++;
          if (CLASH[o.id].includes(to)) {
            const k = o.main![0] as AbilityKey;
            // 서른이 넘어 훈련한 능력이 도리어 내려간 겨울은 몸이 먼저 말하는 것이다
            if (g.player.age >= 30 && getAb(a.player.abilities, k) < getAb(g.player.abilities, k)) t.aged++;
            else { t.clash++; pairs.set(`${o.name} → ${to}`, (pairs.get(`${o.name} → ${to}`) ?? 0) + 1); }
          }
        }
        tally.set(key, t);
      }
    },
  });
  real += end.logs.filter((l) => l.title === "유형 변화").length;
}
console.log(`■ 훈련 방향 ↔ 유형 변화 (${careers}커리어 · 캠프 ${camps}회)`);
let bad = 0;
for (const [k, t] of tally) {
  bad += t.clash;
  console.log(`  ${k.padEnd(14)} 변화 ${((t.changed / t.n) * 100).toFixed(1).padStart(5)}%  어긋남 ${String(t.clash).padStart(4)}  노쇠로 허용 ${t.aged}`);
}
for (const [k, n] of [...pairs].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(`    ${k} ${n}`);
console.log(`  커리어당 유형 변화 ${(real / careers).toFixed(2)}회`);
console.log(bad ? `✗ 훈련과 반대로 간 유형 변화 ${bad}건` : "✓ 훈련과 반대로 간 유형 변화 0건");
console.log(`${ownBroke ? "✗" : "✓"} 서른 전 내 유형 훈련 ${own}회 중 유형이 바뀐 것 ${ownBroke}건`);
bad += ownBroke;
if (bad) process.exitCode = 1;
