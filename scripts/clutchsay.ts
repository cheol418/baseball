/**
 * 승부처 선택지 — **고르는 행위가 몇 종류인가.**
 *
 * 장면을 178종 만들어 두고도 선택지가 `label`·`desc` 하드코딩 세 개뿐이면,
 * 고교 지역예선과 프로 7월의 버튼이 **글자까지 같다** (실제로 겪음).
 * 장면 수가 아니라 **플레이어가 실제로 읽는 버튼의 가짓수**를 센다.
 *
 * 보는 것
 *   ① 커리어당 승부처를 몇 번 만나고, 그중 처음 보는 버튼 묶음이 몇 개인가
 *   ② 같은 버튼 묶음을 평균 몇 번 다시 보는가 (`repeat.ts`와 같은 잣대)
 *   ③ 축이 넷 다 쓰이는가 — 한 축이라도 안 뜨면 그 축은 없는 것이다
 *
 * **한 상태를 여러 번 훑는다**(`onStep`) — 그 해·그 달의 승부처를 한 번만
 * 세도록 열쇠를 건다. 안 그러면 마주친 횟수가 통째로 부풀려진다.
 */
import { RNG } from "../src/lib/rng";
import { rollCandidate } from "../src/lib/player";
import { newGame } from "../src/lib/career";
import { autoPlay } from "./autoplay";
import type { GameState } from "../src/lib/types";

const ARCH = [
  ["HITTER", "CF", "toolsy"], ["HITTER", "1B", "slugger"],
  ["HITTER", "C", "contact"], ["HITTER", "SS", "speedster"],
  ["PITCHER", "SP", "power_p"], ["PITCHER", "SP", "control_p"],
  ["PITCHER", "CP", "strikeout_p"], ["PITCHER", "RP", "ground_p"],
] as const;
const N = 120;

/** 한 승부처가 보여준 버튼 묶음 */
const setKey = (labels: string[]) => labels.join(" | ");

let met = 0;
const perCareerUnique: number[] = [];
const allSets = new Map<string, number>();
const allLabels = new Map<string, number>();
const axisSeen: Record<string, number> = {};
let fourOptions = 0;

for (let i = 0; i < N; i++) {
  const rng = new RNG(8800 + i * 19);
  const [kind, pos, style] = ARCH[i % ARCH.length];
  const p = rollCandidate({
    name: "s", number: 1, kind, position: pos as never,
    bats: i % 3 ? "R" : "L", throws: "R", styleId: style,
    armSlot: kind === "PITCHER" ? "OVER" : undefined,
  }, rng);

  const seen = new Set<string>();   // 이 커리어에서 본 버튼 묶음
  const counted = new Set<string>(); // 같은 승부처를 두 번 세지 않기 위한 열쇠

  const look = (key: string, opts: { id: string; label: string }[] | undefined) => {
    if (!opts || !opts.length || counted.has(key)) return;
    counted.add(key);
    met++;
    if (opts.length === 4) fourOptions++;
    for (const o of opts) {
      axisSeen[o.id] = (axisSeen[o.id] ?? 0) + 1;
      allLabels.set(o.label, (allLabels.get(o.label) ?? 0) + 1);
    }
    const k = setKey(opts.map((o) => o.label));
    seen.add(k);
    allSets.set(k, (allSets.get(k) ?? 0) + 1);
  };

  autoPlay(newGame(p, "DAG", i * 29), {
    clutchPick: i % 4, transferChance: 0.25, secondLife: i % 7,
    onStep: (g: GameState) => {
      if (g.pendingClutch) {
        look(`${g.year}:${g.phase}:${g.pendingClutch.title}`, g.pendingClutch.options);
      }
    },
  });
  perCareerUnique.push(seen.size);
}

const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / (a.length || 1);

console.log(`■ 커리어 ${N}개 — 승부처에서 읽는 버튼`);
console.log(`  마주친 승부처        커리어당 ${(met / N).toFixed(1)}회`);
console.log(`  서로 다른 버튼 묶음   커리어당 ${avg(perCareerUnique).toFixed(1)}개`);
console.log(`  같은 묶음을 다시 보는 횟수 ${(met / N / (avg(perCareerUnique) || 1)).toFixed(2)}번`);
console.log(`  전체에서 나온 묶음    ${allSets.size}종 · 버튼 문구 ${allLabels.size}종`);
console.log(`  선택지가 네 개인 승부처 ${met ? Math.round(fourOptions / met * 100) : 0}%  (100%여야 한다)`);

console.log("\n■ 축이 다 쓰이는가 (하나라도 0이면 그 축은 없는 것이다)");
for (const [k, v] of Object.entries(axisSeen).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${k.padEnd(10)} ${String(v).padStart(5)}회`);
}

console.log("\n■ 가장 자주 나오는 버튼 문구 8종");
for (const [k, v] of [...allLabels.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)) {
  console.log(`  ${k.padEnd(14)} ${String(v).padStart(5)}회  ${(v / met * 100).toFixed(1)}%`);
}

/* 한 묶음이 전체의 절반을 넘으면 사실상 선택지가 하나뿐인 것과 같다 */
const top = [...allSets.values()].sort((a, b) => b - a)[0] ?? 0;
const share = met ? top / met : 0;
console.log(`\n■ 가장 흔한 묶음의 비중 ${(share * 100).toFixed(1)}%  (40% 아래여야 한다)`);
if (share > 0.4 || Object.keys(axisSeen).length < 4) process.exitCode = 1;
