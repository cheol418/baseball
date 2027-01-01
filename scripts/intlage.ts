/**
 * 나이가 들면 대표팀에 덜 뽑히는가 · 대표팀에서 은퇴한 뒤에는 묻지 않는가.
 *
 * 발탁이 나이를 안 보고 인지도만 쌓여, 오래 뛴 선수일수록 은퇴할 때까지 대회마다 불려 나갔다 (실제로 들은 말).
 * 자동 플레이는 늘 수락하므로 뛴 횟수가 곧 뽑힌 횟수다.
 */
import { RNG } from "../src/lib/rng";
import { rollCandidate } from "../src/lib/player";
import { newGame } from "../src/lib/career";
import { tournamentOf, VETERAN_AGE } from "../src/lib/national";
import { autoPlay } from "./autoplay";
import type { Position, SeasonRecord } from "../src/lib/types";

const SET: [Position, "HITTER" | "PITCHER", string][] = [
  ["SP", "PITCHER", "control_p"], ["CP", "PITCHER", "power_p"], ["C", "HITTER", "gap"],
  ["CF", "HITTER", "gap"], ["1B", "HITTER", "slugger"], ["SS", "HITTER", "toolsy"],
];
const BANDS: [string, number, number][] = [["~26", 0, 26], ["27~29", 27, 29], ["30~32", 30, 32], ["33~34", 33, 34], ["35~36", 35, 36], ["37~", 37, 99]];
const PER = Number(process.argv[2] ?? 60);
const rate = new Map<string, [number, number]>();
const add = (k: string, hit: boolean) => { const r = rate.get(k) ?? [0, 0]; r[0]++; if (hit) r[1]++; rate.set(k, r); };
let n = 0, picks = 0, war = 0, fame = 0, exempt = 0, late = 0;

for (const [position, kind, styleId] of SET) for (let i = 0; i < PER; i++) {
  const p = rollCandidate({ name: "표본", number: 1, kind, position, bats: "R", throws: "R", styleId, armSlot: kind === "PITCHER" ? "OVER" : undefined }, new RNG(5100 + i * 19));
  const g = autoPlay(newGame(p, "DAG", i * 73 + 7));
  n++; picks += g.intlResults.length; fame += g.player.fame; if (g.military === "EXEMPT") exempt++;
  let old = 0;
  let prev: SeasonRecord | null = null;
  for (const s of g.seasons) {
    if (s.level !== "KBO") continue;
    const won = !!prev?.awards.some((a) => a.endsWith("왕") || a.includes("MVP"));
    prev = s;
    war += s.line.war;
    const t = tournamentOf(s.year)!, hit = g.intlResults.some((r) => r.year === s.year);
    const b = BANDS.find(([, a, z]) => s.age >= a && s.age <= z)![0];
    add(`${t.id === "ASIAN_GAMES" ? "AG" : "그 밖"}|${b}`, hit);
    if (t.id !== "ASIAN_GAMES" && s.age >= VETERAN_AGE) { add(won ? "노장|타이틀" : "노장|무관", hit); if (hit) old++; }
  }
  late += old;
}
const pct = (k: string) => { const r = rate.get(k); return r ? `${Math.round(r[1] / r[0] * 100)}% (${r[0]})` : "-"; };
console.log(`■ 1군에서 뛴 해에 대표팀에 나간 비율 (커리어 ${n}개)`);
for (const t of ["그 밖", "AG"]) console.log(`  ${t === "AG" ? "아시안게임     " : "올림픽·P12·WBC"}  ${BANDS.map(([b]) => `${b} ${pct(`${t}|${b}`)}`).join("  ")}`);
console.log(`  커리어당 ${(picks / n).toFixed(2)}회 · 33세부터 ${(late / n).toFixed(2)}회 · 병역 면제 ${(exempt / n * 100).toFixed(0)}% · 통산 WAR ${(war / n).toFixed(1)} · 은퇴 인지도 ${(fame / n).toFixed(1)}`);
console.log(`  ${VETERAN_AGE}세 이상 · 지난 시즌 타이틀 ${pct("노장|타이틀")} · 없음 ${pct("노장|무관")}`);

// 대표팀에서 은퇴했으면 다시 부르지 않는다
let quit = 0, bad = 0;
for (let i = 0; i < 60; i++) {
  const p = rollCandidate({ name: "표본", number: 1, kind: "HITTER", position: "C", bats: "R", throws: "R", styleId: "gap" }, new RNG(5100 + i * 19));
  let asked = 0;
  const g = autoPlay(newGame(p, "DAG", i * 73 + 7), { quitNational: 30, onStep: (x) => { if (x.nationalQuit !== null && (x.pendingTournament || x.intlJoined || x.phase === "INTERNATIONAL")) asked++; } });
  if (g.nationalQuit === null) continue;
  quit++;
  if (asked || g.intlResults.some((r) => r.year >= g.nationalQuit!) || !g.logs.some((l) => l.title === "대표팀 은퇴")) bad++;
}
console.log(`■ 대표팀 은퇴 ${quit}명 · 은퇴한 뒤에 부르거나 뛴 커리어 ${bad}건 (0이어야 한다)`);
process.exit(bad || !quit ? 1 : 0);
