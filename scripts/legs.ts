/**
 * 고른 유형이 숫자로 보이는가 — 대도의 도루, 거포의 타점.
 *
 * 대도를 골랐는데 전성기 도루가 20개를 못 넘고, 그러면서 해마다 100타점을 했다
 * (플레이로 발견). 유형별로 풀시즌의 도루·득점·타점을 나란히 놓는다.
 */
import { newGame } from "../src/lib/career";
import { rollCandidate } from "../src/lib/player";
import { RNG } from "../src/lib/rng";
import { TEAMS } from "../src/lib/teams";
import type { HitterLine, Position } from "../src/lib/types";
import { autoPlay } from "./autoplay";

const N = Number(process.argv[2] ?? 30);
const KINDS: [string, string, Position][] = [
  ["speedster", "대도", "CF"], ["toolsy", "호타준족", "CF"], ["contact", "교타자", "2B"],
  ["slugger", "거포", "1B"], ["defense", "수비형", "SS"],
];
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const top = (a: number[]) => Math.max(0, ...a);

console.log("  유형        풀시즌   도루  최고도루(평균)   득점   타점   홈런   40도루 해본 커리어  100타점 시즌");
for (const [id, name, pos] of KINDS) {
  const rows: HitterLine[] = [], best: number[] = [];
  for (let i = 0; i < N; i++) {
    const p = rollCandidate({ name: "표본", number: 7, kind: "HITTER", position: pos, bats: "R", throws: "R", styleId: id }, new RNG(4100 + i));
    const g = autoPlay(newGame(p, TEAMS[i % 10].id, 9100 + i * 7), { clutchPick: i % 3 });
    const kbo = g.seasons.filter((r) => r.level === "KBO").map((r) => r.line as HitterLine);
    rows.push(...kbo.filter((l) => l.pa >= 480));
    best.push(top(kbo.map((l) => l.sb)));
  }
  const f = (k: keyof HitterLine) => mean(rows.map((l) => l[k] as number)).toFixed(0).padStart(6);
  console.log(`  ${name.padEnd(8)}${String(rows.length).padStart(6)}${f("sb")}${mean(best).toFixed(0).padStart(12)}      ${f("r")}${f("rbi")}${f("hr")}`
    + `${String(Math.round(best.filter((v) => v >= 40).length / N * 100)).padStart(14)}%`
    + `${String(Math.round(rows.filter((l) => l.rbi >= 100).length / Math.max(1, rows.length) * 100)).padStart(14)}%`);
}
