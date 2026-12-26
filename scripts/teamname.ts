/**
 * 실제 구단을 가리키는 이름이 화면에 남아 있지 않은가.
 *  ① 소스의 문자열 ② 새 커리어의 세이브 전체 ③ 옛 이름이 박힌 세이브를 읽은 뒤
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { newGame } from "../src/lib/career";
import { migrateSave } from "../src/lib/migrate";
import { RNG } from "../src/lib/rng";
import { rollCandidate } from "../src/lib/player";
import { TEAMS, renameTeams } from "../src/lib/teams";
import { autoPlay } from "./autoplay";

const REAL = /트윈스|베어스|히어로즈|랜더스|위즈|이글스|라이온즈|자이언츠|타이거즈|다이노스|드래곤즈|블레이즈|잠실|고척|문학|사직|챔피언스필드|한화|삼성|롯데|두산|기아|키움/;
let bad = 0;
const fail = (m: string) => { bad++; if (bad <= 20) console.log("  ✗ " + m); };

const walk = (d: string): string[] => readdirSync(d).flatMap((f) => {
  const p = `${d}/${f}`; return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : [];
});
for (const f of walk("src")) {
  let src = readFileSync(f, "utf8");
  if (f.endsWith("teams.ts")) src = src.replace(/const RENAMED[\s\S]*?\n\];/, "");
  src = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  src.split("\n").forEach((l) => { if (REAL.test(l)) fail(`${f}: ${l.trim().slice(0, 90)}`); });
}

const OLD: Record<string, [string, string]> = {
  SEO: ["서울 트윈스", "트윈스"], JAM: ["잠실 베어스", "베어스"], KHO: ["고척 히어로즈", "히어로즈"],
  INC: ["인천 랜더스", "랜더스"], SUW: ["수원 위즈", "위즈"], DAJ: ["대전 이글스", "이글스"],
  DAG: ["대구 라이온즈", "라이온즈"], BUS: ["부산 자이언츠", "자이언츠"], GWJ: ["광주 타이거즈", "타이거즈"],
  CHW: ["창원 다이노스", "다이노스"],
};
const N = 60; let hits = 0;
for (let i = 0; i < N; i++) {
  const hit = i % 2 === 0;
  const p = rollCandidate({
    name: "김검수", number: 1, kind: hit ? "HITTER" : "PITCHER", position: hit ? "SS" : "SP",
    bats: "R", throws: "R", styleId: hit ? "power" : "power_p", armSlot: "THREE_QUARTER",
  }, new RNG(i * 31 + 7));
  const g = autoPlay(newGame(p, TEAMS[i % 10].id, i * 91));
  const { player, ...rest } = g; void player;
  const now = JSON.stringify(rest);
  if (REAL.test(now)) fail(`새 커리어 ${i}: ${now.match(REAL)![0]}`);
  // 받침이 있는 이름과 없는 이름이 섞였다 — 붙은 조사가 맞는지 본다
  const josaBad = now.match(/(곰발바닥|영웅담|상륙작전|비행단|거인국|호랑이굴)(가|를|와|는)(?![가-힣])|(쌍둥이자리|마법학교|사자후|공룡시대)(이|을|과|은|으로)(?![가-힣])/);
  if (josaBad) fail(`조사: ${josaBad[0]}`);
  // 이름을 옛것으로 되돌려 저장해 둔 세이브를 흉내 낸다
  let old = JSON.stringify(g);
  for (const t of TEAMS) old = old.replaceAll(t.name, OLD[t.id][0]).replaceAll(t.short, OLD[t.id][1]);
  hits += (old.match(new RegExp(REAL, "g")) ?? []).length;
  const raw = JSON.parse(old);
  raw.player.name = "위즈";   // 플레이어가 직접 지은 이름은 그대로여야 한다
  const back = migrateSave(raw)!;
  const { player: bp, ...br } = back;
  const m = JSON.stringify(br).match(REAL);
  if (m) fail(`옛 세이브 ${i}: ${m[0]} 남음`);
  if (bp.name !== "위즈") fail("직접 지은 선수 이름을 바꿨다");
  back.seasons.forEach((r, k) => { if (r.teamName !== g.seasons[k].teamName) fail(`${r.teamName} ≠ ${g.seasons[k].teamName}`); });
}
for (const [a, b] of [
  ["베어스가 이겼다", "곰발바닥이 이겼다"], ["인천 랜더스와 맞붙어", "인천 상륙작전과 맞붙어"],
  ["타이거즈로 이적", "호랑이굴로 이적"], ["자이언츠로 이적", "거인국으로 이적"],
  ["라이온즈를 떠나", "사자후를 떠나"], ["서울 트윈스의 지명", "서울 쌍둥이자리의 지명"],
]) if (renameTeams(a) !== b) fail(`${a} → ${renameTeams(a)} (기대: ${b})`);
console.log(`■ 커리어 ${N}개 · 옛 이름 ${hits}곳을 바꿔 읽음 — 문제 ${bad}건 (0이어야 한다)`);
process.exitCode = bad ? 1 : 0;
