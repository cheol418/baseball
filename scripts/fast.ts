/**
 * 빠른 진행 — 단추를 얼마나 덜 누르는가, 그리고 **큰일을 말없이 지나치지 않는가.**
 *
 *  · 직접 골라야 하는 단계(FA·갈림길·병역·대표팀·가을야구·은퇴)를 대신 넘기면 안 된다
 *  · 콜업·강등·타이틀·우승·대기록이 있던 해를 멈추지 않고 넘기면 안 된다
 *  · 요약에 빈칸이 없어야 하고, 넘긴 결과가 손으로 누른 것과 같아야 한다
 */
import { advance, newGame } from "../src/lib/career";
import { fastAction, fastForward, type FastResult } from "../src/lib/fast";
import { rollCandidate } from "../src/lib/player";
import { josa } from "../src/lib/josa";
import { RESOLVES } from "../src/lib/resolve";
import { RNG } from "../src/lib/rng";
import { MAJOR_TITLES, missedGames } from "../src/lib/sim";
import type { GameState, Position } from "../src/lib/types";
import { autoPlay } from "./autoplay";

const N = Number(process.argv[2] ?? 90);
const WHO: ["HITTER" | "PITCHER", Position, string][] = [
  ["HITTER", "1B", "slugger"], ["PITCHER", "SP", "power_p"], ["HITTER", "CF", "speedster"],
  ["PITCHER", "CP", "strikeout_p"], ["PITCHER", "RP", "rubber_p"], ["HITTER", "SS", "defense"],
];
const bad = new Map<string, number>(), stops = new Map<string, number>();
const hit = (k: string) => bad.set(k, (bad.get(k) ?? 0) + 1);
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const slow: number[] = [], quick: number[] = [], warSlow: number[] = [], warQuick: number[] = [];
let runs = 0, whole = 0, chain = 0;
const war = (g: GameState) => g.seasons.filter((r) => r.level === "KBO").reduce((a, r) => a + r.line.war, 0);

for (let i = 0; i < N; i++) {
  const [kind, position, styleId] = WHO[i % WHO.length];
  const make = () => newGame(rollCandidate({ name: "표본", number: 7, kind, position, bats: "R", throws: "R", styleId }, new RNG(9100 + i)), "DAG", i * 31 + 5);
  // 누르는 수 — 단계마다 한 번, 캠프는 두 장이라 한 번 더, 통보마다 확인 한 번
  const counter = () => {
    const seen = new Set<string>(); let n = 0;
    return { step: (g: GameState) => { n += g.phase === "SPRING_CAMP" ? 2 : 1; for (const x of g.notices ?? []) if (!seen.has(x.id)) { seen.add(x.id); n++; } }, get: () => n };
  };
  const a = counter(); warSlow.push(war(autoPlay(make(), { onStep: a.step, nego: "push" }))); slow.push(a.get());

  const b = counter(); let taps = 0;
  const done = autoPlay(make(), {
    onStep: b.step, nego: "push",
    fast: (r: FastResult) => {
      if (r.state.phase === "SEASON_END" && !r.state.notices?.length && !r.season?.awards.length && !r.season?.champion && !r.season?.feats?.length && !r.season?.milestones?.length) hit(`까닭 없이 총평에서 멈췄다: ${r.stop.title}`);
      runs++; taps += 1; // 누르고(이미 셌다) 요약을 닫는다
      const spring = r.state.phase === "SPRING_CAMP";
      if (spring) { whole++; if (++chain > 1) taps--; } else chain = 0;
      stops.set(spring ? "다음 봄까지 무사히" : r.stop.title, (stops.get(spring ? "다음 봄까지 무사히" : r.stop.title) ?? 0) + 1);
      const text = josa(JSON.stringify([r.notes, r.stop]));
      if (/null|undefined|NaN|이\(가\)|을\(를\)/.test(text)) hit(`요약의 빈칸: ${text.slice(0, 120)}`);
      if (!spring || !r.season) return;
      const x = r.season;
      if (missedGames(x.note) >= 15 && !r.notes.some((n) => n.text.includes("못 뛰었"))) hit("긴 부상을 말하지 않았다");
      if (x.byLevel?.KBO?.g && x.byLevel?.MINOR?.g && !r.notes.length) hit("1군과 2군을 오간 해를 말없이 넘겼다");
    },
  });
  warQuick.push(war(done)); quick.push(b.get() + taps);
}

/* 한 걸음씩 따라가며 본다 — 넘긴 길에 큰일이 있었는가, 손으로 누른 것과 같은가 */
const HARD = new Set(["POSTSEASON", "INTERNATIONAL", "MILITARY_CHOICE", "MILITARY_SEASON", "EVENT", "FA", "RETIRE_CHOICE", "HS_SEASON", "PATH_CHOICE", "DRAFT"]);
let walked = 0;
for (let i = 0; i < N; i++) {
  const [kind, position, styleId] = WHO[i % WHO.length];
  autoPlay(newGame(rollCandidate({ name: "표본", number: 7, kind, position, bats: "R", throws: "R", styleId }, new RNG(4400 + i)), "SEO", i * 17), {
    onStep: (g) => {
      if (g.phase === "HALF_REVIEW" || !fastAction(g)) return;
      if (HARD.has(g.phase)) hit(`직접 골라야 하는 단계를 넘긴다: ${g.phase}`);
      if (g.phase !== "SPRING_CAMP" && g.phase !== "ALL_STAR") return;
      walked++;
      const r = fastForward(g);
      let h = g;
      const shown = new Set((g.notices ?? []).map((n) => n.id));
      const passed: string[] = [];
      for (let k = 0; k < 40 && (h.phase !== r.state.phase || h.seed !== r.state.seed); k++) {
        const act = fastAction(h); if (!act) break;
        if (k && h.phase === "SEASON_END") {
          const last = h.seasons[h.lastSeasonIndex ?? -1];
          if (last.champion) passed.push("우승"); if (last.awards.some((x) => MAJOR_TITLES.includes(x))) passed.push("타이틀");
          if (last.feats?.length || last.milestones?.length) passed.push("대기록");
        }
        if (k && h.phase === "ALL_STAR" && h.allStar) passed.push("올스타");
        if (k && h.phase === "FIRST_HALF" && h.seasonLevel === "KBO" && !h.seasons.some((r) => r.level === "KBO" || r.byLevel?.KBO)) passed.push("첫 1군 개막");
        h = advance(h, act);
        for (const n of h.notices ?? []) {
          if (shown.has(n.id)) continue; shown.add(n.id);
          if (n.eyebrow === "Roster" || n.eyebrow === "Ability" || n.eyebrow === "Injury" || n.eyebrow === "Style") {
            if (!r.state.notices?.some((x) => x.title === n.title && x.id.startsWith(`${h.year}`))) hit(`통보를 삼켰다: ${n.title}`);
          }
        }
      }
      for (const x of passed) hit(`말없이 지나쳤다: ${x}`);
      if (JSON.stringify({ ...h, notices: 0 }) !== JSON.stringify({ ...r.state, notices: 0 })) hit("손으로 누른 것과 다르다");
    },
  });
}

/* 캠프에서 골라 둔 각오로 한 해를 치르는가 — 지난해 각오로 넘어갔다 (실제로 겪음) */
let camps = 0;
for (let i = 0; i < 6; i++) {
  const [kind, position, styleId] = WHO[i];
  autoPlay(newGame(rollCandidate({ name: "표본", number: 7, kind, position, bats: "R", throws: "R", styleId }, new RNG(7300 + i)), "SEO", i * 19), {
    resolve: RESOLVES[i % RESOLVES.length].id,
    onStep: (g) => {
      if (g.phase !== "SPRING_CAMP" || !fastAction(g)) return;
      for (const pick of [null, ...RESOLVES.map((r) => r.id)]) {
        camps++;
        const r = fastForward({ ...g, pendingResolve: pick }).state, want = pick ?? g.seasonResolve ?? "team";
        const got = r.resolveHistory?.[g.resolveHistory?.length ?? 0];
        if (got !== want) hit(`고른 각오와 다르다: ${want} → ${got}`);
        if (r.pendingResolve) hit("골라 둔 각오가 이듬해까지 남았다");
      }
    },
  });
}
if (!camps) hit("각오를 하나도 못 봤다");

console.log(`■ 각오를 골라 두고 넘긴 봄 ${camps}번`);
console.log(`■ 한 커리어에 누르는 수 — 직접 ${avg(slow).toFixed(0)}번 → 빠르게 ${avg(quick).toFixed(0)}번 (${Math.round((1 - avg(quick) / avg(slow)) * 100)}% 적다)`);
console.log(`■ 통산 WAR — 직접 ${avg(warSlow).toFixed(1)} · 빠르게 ${avg(warQuick).toFixed(1)}`);
console.log(`■ 빠른 진행 ${runs}번 (커리어당 ${(runs / N).toFixed(1)}) · 한 해를 통째로 넘긴 것 ${Math.round(whole / runs * 100)}% · 따라가 본 것 ${walked}번`);
console.log("■ 멈춘 까닭");
[...stops].sort((x, y) => y[1] - x[1]).slice(0, 26).forEach(([k, n]) => console.log(`  ${String(Math.round(n / runs * 1000) / 10).padStart(5)}%  ${k}`));
console.log(`■ 큰일을 놓친 곳 ${bad.size}종 (0이어야 한다)`);
[...bad].slice(0, 12).forEach(([k, n]) => console.log(`  ${n}회 · ${k}`));
process.exitCode = bad.size ? 1 : 0;
