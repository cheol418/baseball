/**
 * 은퇴하고 돌아봤을 때 — 처음 해부터 기록이 남아 있는가, 은퇴 사유가 말이 되는가.
 *
 *   npx tsx scripts/logkeep.ts [커리어 수]
 *
 * 기록을 240줄에서 자르던 때에는 절반이 넘는 커리어에서 고교와 드래프트가 지워졌다.
 */
import { newGame } from "../src/lib/career";
import { rollCandidate } from "../src/lib/player";
import { RNG } from "../src/lib/rng";
import { autoPlay } from "./autoplay";

const N = Number(process.argv[2] ?? 120);
const lines: number[] = [], kb: number[] = [];
const bad: string[] = [];
const reasons: Record<string, number> = {};
for (let i = 0; i < N; i++) {
  const hit = i % 2 === 1;
  const p = rollCandidate({
    name: "나", number: 1, kind: hit ? "HITTER" : "PITCHER", position: hit ? "CF" : "SP",
    bats: "R", throws: "R", styleId: hit ? "gap" : "power_p", armSlot: hit ? undefined : "OVER",
  }, new RNG(5000 + i * 13));
  const start = newGame(p, "DAG", i * 31 + 7);
  const g = autoPlay(start, { college: i % 4 >= 2 });
  lines.push(g.logs.length);
  kb.push(JSON.stringify(g).length / 1024);
  const why = (g.retireReason ?? "없음").replace(/\d+/g, "#");
  reasons[why] = (reasons[why] ?? 0) + 1;

  if (!g.logs.some((l) => l.title === start.logs[0].title)) bad.push(`#${i} 첫 기록이 없다 (${g.logs.length}줄)`);
  for (const r of g.seasons) if (!g.logs.some((l) => l.year === r.year)) bad.push(`#${i} ${r.year} 시즌의 기록이 한 줄도 없다`);
  // 권고문은 구단이 묻는 말이다. 은퇴한 뒤에 남으면 "39세에 은퇴했습니다. 은퇴 시기를 묻습니다"가 된다
  if (/(니까|묻습니다|권합니다|이야기합니다|권유합니다)[.?]$/.test(g.retireReason ?? "니까?")) bad.push(`#${i} 은퇴 사유가 권고문이다 — ${g.retireReason}`);
}
const q = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
console.log(`■ 커리어 ${N}개 · 기록 중앙 ${q(lines, .5)}줄 · 상위10% ${q(lines, .9)} · 최대 ${Math.max(...lines)}`);
console.log(`  세이브 중앙 ${q(kb, .5).toFixed(0)}K자 · 최대 ${Math.max(...kb).toFixed(0)}K자`);
for (const [k, v] of Object.entries(reasons).sort((a, b) => b[1] - a[1])) console.log(`  ${String(v).padStart(4)}  ${k}`);
console.log(`\n■ 어긋남 ${bad.length}건 (0이어야 한다)`);
for (const b of bad.slice(0, 10)) console.log(`  ${b}`);
if (bad.length) process.exitCode = 1;
