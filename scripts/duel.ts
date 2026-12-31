/**
 * 직접 승부 — 손 × 능력치로 잰다.
 *  1) 손이 좋으면, 능력치가 오르면 더 이겨야 한다. 버튼으로 고르는 승부와 크게 벌어지면 안 된다
 *  2) 결말마다 말·기록이 장면(주자·아웃·승패)과 맞아야 한다
 *  3) 한 해에 한 번만 먹고, 커리어를 뒤집지 않아야 한다
 */
import { advance, canDuel, newGame } from "../src/lib/career";
import { resolveClutch, applyClutchToLine, situationOf, situationText, type Clutch } from "../src/lib/clutch";
import type { Batter } from "../src/lib/derby";
import { countUp, duelPitch, duelSwing, hotSpot, isBall, meet, releaseOf, throwPitch, type Arm, type Count, type DuelEnd, type MyPitch, type Spot, type Thrown } from "../src/lib/duel";
import { migrateSave } from "../src/lib/migrate";
import { rollCandidate } from "../src/lib/player";
import { RNG } from "../src/lib/rng";
import { emptyLine } from "../src/lib/sim";
import type { GameState, HitterLine, PitcherLine } from "../src/lib/types";
import { autoPlay } from "./autoplay";

let bad = 0;
const fail = (m: string) => { bad++; if (bad < 30) console.log("✗", m); };
const HANDS = [["잘함", 32, 18, 0.9], ["보통", 60, 32, 0.7], ["처음", 95, 48, 0.4], ["아무렇게나", 420, 90, 0]] as const;
const N = 4000;
const ENDS: DuelEnd[] = ["homer", "big", "double", "single", "walk", "k", "look", "fly", "ground"];
const HIT_WIN = new Set<DuelEnd>(["homer", "big", "double", "single", "walk"]);
const show = (t: Record<string, number>, n: number) => ENDS.filter((e) => t[e]).map((e) => `${e} ${Math.round((t[e] / n) * 100)}`).join(" ");

/** 손이 좋은 사람은 빠지는 공을 참고, 타자가 노리는 곳을 피하고, 공을 섞는다 (`wit`) */
function bat(b: Batter, sd: number, px: number, wit: number, rng: RNG) {
  let c: Count = { balls: 0, strikes: 0 };
  for (let n = 0; ; n++) {
    const p = duelPitch(rng, n, c);
    const take = isBall(p) ? rng.chance(0.25 + wit * 0.7) : rng.chance(0.08);
    const s = duelSwing(b, take ? null : rng.normal() * 1.414 * sd, [rng.normal() * 1.414 * px, rng.normal() * 1.414 * px], p, rng);
    const r = countUp(c, s.play ?? (s.kind === "look" ? (isBall(p) ? "ball" : "strike") : s.kind === "foul" ? "foul" : "whiff"));
    c = r.count;
    if (r.end) return { end: r.end, n: n + 1 };
    if (n > 60) { fail("타석이 안 끝난다"); return { end: "k" as DuelEnd, n }; }
  }
}
const BAG: MyPitch[] = [{ name: "포심", kind: "fast" }, { name: "슬라이더", kind: "curve" }, { name: "체인지업", kind: "change" }];
function pitch(a: Arm, sd: number, px: number, wit: number, rng: RNG) {
  let c: Count = { balls: 0, strikes: 0 };
  const hot = hotSpot(rng), seen: Thrown[] = [];
  for (let n = 0; ; n++) {
    const last = seen[seen.length - 1], smart = rng.chance(wit);
    const spots: Spot[] = [[-0.75, -0.7], [0.75, -0.7], [-0.75, 0.75], [0.75, 0.75], ...(c.strikes === 2 && c.balls < 3 ? [[0, 1.3], [1.3, 0.4]] as Spot[] : [])];
    const ok = spots.filter((s) => Math.hypot(s[0] - hot[0], s[1] - hot[1]) > 0.6 && (!last || Math.hypot(s[0] - last.at[0], s[1] - last.at[1]) > 0.6));
    const t = smart ? rng.pick(ok.length ? ok : spots) : [rng.float(-0.9, 0.9), rng.float(-0.9, 0.9)] as Spot;
    const k = smart && last ? rng.pick(BAG.filter((x) => (x.kind === "fast") !== (last.kind === "fast"))) : rng.pick(BAG);
    const r = throwPitch(a, k, [t[0] + (rng.normal() * px) / 140, t[1] + (rng.normal() * px) / 180], rng.normal() * 1.414 * sd, hot, seen, c, rng);
    if (![r.at[0], r.at[1]].every(Number.isFinite)) fail("공의 자리");
    seen.push({ kind: k.kind, name: k.name, at: r.at });
    const u = countUp(c, r.call); c = u.count;
    if (u.end) return { end: u.end, n: n + 1 };
    if (n > 60) { fail("승부가 안 끝난다"); return { end: "walk" as DuelEnd, n }; }
  }
}

const LV = [["밀림 55", 55], ["호각 70", 70], ["앞섬 85", 85], ["압도 105", 105]] as const;
for (const side of ["타자", "투수"] as const) {
  console.log(`\n■ ${side} — 이긴 비율 (공 개수 · 결말 %)`);
  const t: number[][] = [];
  for (const [name, v] of LV) {
    t.push(HANDS.map(([h, sd, px, wit], hi) => {
      const rng = new RNG(700 + hi), by: Record<string, number> = {};
      let win = 0, balls = 0;
      for (let i = 0; i < N; i++) {
        const r = side === "타자" ? bat({ id: "", name: "", tag: "", power: v, contact: meet(v), eye: v, lefty: false }, sd, px, wit, rng)
          : pitch({ velocity: v, control: v, movement: v, breaking: v }, sd, px, wit, rng);
        by[r.end] = (by[r.end] ?? 0) + 1; balls += r.n;
        if (HIT_WIN.has(r.end) === (side === "타자")) win++;
      }
      console.log(`  ${name.padEnd(7)} ${h.padEnd(6)} ${Math.round((win / N) * 100)}% (${(balls / N).toFixed(1)}개 · ${show(by, N)})`);
      return win / N;
    }));
  }
  t.forEach((row, i) => row.forEach((x, h) => {
    if (h && x >= row[h - 1]) fail(`${side} ${LV[i][0]} — 손이 나쁜데 더 이긴다`);
    if (i && h < 3 && x <= t[i - 1][h]) fail(`${side} ${LV[i][0]} — 키워도 안 는다`);
  }));
  // 버튼으로 고르는 승부가 셋 중 하나에서 셋 중 둘 사이다 — 보통 손이 그 언저리여야 한다
  if (t[1][1] < 0.4 || t[1][1] > 0.68) fail(`${side} — 호각에 보통 손이 ${Math.round(t[1][1] * 100)}%`);
  if (t[0][2] < 0.22) fail(`${side} — 처음 해보는 사람은 거의 못 이긴다`);
  if (t[3][0] > 0.93) fail(`${side} — 압도하면 지는 일이 없다`);
}
if (releaseOf(50) < 50) fail("놓는 때가 너무 빡빡하다");

/* ── 결말 ↔ 장면 · 한 해 한 번 · 커리어의 무게 ── */
const good: Record<string, [string, string][]> = { HITTER: [], PITCHER: [] };
let scenes = 0;
const seen = new Set<string>();
function look(s: GameState, c: Clutch) {
  const hitter = s.player.kind === "HITTER", text = `${c.eyebrow} ${c.title} ${c.body}`;
  const key = `${s.player.kind}|${c.title}|${c.eyebrow}|${c.teamWon}`;
  if (seen.has(key)) return; seen.add(key); scenes++;
  const shown = situationText(situationOf(c)), first = /만루| 1/.test(shown), n = situationOf(c).on.filter(Boolean).length;
  for (const e of ENDS) for (const deg of hitter ? [-40, -20, 0, 20, 40] : [0]) {
    const r = resolveClutch(c, "x", s, new RNG(1), e, deg), o = r.outcome, say = `${o.title} ${o.body}`, st = o.stat as Record<string, number>;
    if (r.success !== (HIT_WIN.has(e) === hitter)) fail(`${s.player.kind} ${e} 승패가 뒤집혔다: ${say}`);
    if (/undefined|null|NaN/.test(say)) fail(say);
    if (/만루홈런/.test(say) && !/만루/.test(text)) fail(`만루가 아닌데 ${say} ← ${text}`);
    if (/밀어내기/.test(say) && !/만루/.test(text)) fail(`${say} ← ${text}`);
    if (/병살|유격수, 2루/.test(say) && /2사|주자 없음/.test(text)) fail(`${say} ← ${text}`);
    // 화면에 그린 주자와 다른 말
    if (/병살/.test(say) && (!first || shown.includes("2사"))) fail(`${shown} ${say}`);
    if (!n && /적시타|주자들|주자가 홈|병살/.test(say)) fail(`${shown} ${say}`);
    if (e === "homer" || e === "big") { if (hitter ? st.rbi !== n + 1 : st.er !== n + 1) fail(`${shown} 홈런 하나에 ${st.rbi ?? st.er}점: ${say}`); }
    // 방금 친 쪽과 다른 말
    if (hitter && Math.abs(deg) >= 20 && /가운데|중전/.test(say)) fail(`${deg}도인데 ${say}`);
    if (hitter && (deg < 0 ? /우중간|우전|오른쪽|1루수|2루수/ : deg > 0 ? /좌중간|좌전|왼쪽|3루수|유격수/ : /선상|좌전|우전/).test(say)) fail(`${deg}도인데 ${say}`);
    // 동점 9회말에 점수를 준 마운드는 상대의 끝내기가 맞다
    if (/끝내기/.test(say) && !c.walkoff && !(!hitter && !r.success && /동점 9회말/.test(text))) fail(`${say} ← ${text}`);
    if (hitter && (e === "homer" || e === "big") !== !!st.hr) fail(`${e} 홈런 기록 ${say}`);
    if (hitter && (e === "k" || e === "look") !== !!st.so) fail(`${e} 삼진 기록 ${say}`);
    if (!hitter && (e === "k" || e === "look") !== !!st.so) fail(`${e} 탈삼진 기록 ${say}`);
    if (!hitter && (e === "single" || e === "double" || e === "homer" || e === "big") !== !!st.h) fail(`${e} 피안타 기록 ${say}`);
    if (hitter && e === "walk" && !st.bb) fail("볼넷 기록");
    // 본 것과 다른 말 — 볼넷인데 유인구, 땅볼인데 뜬공
    if (e === "ground" && /뜬공|뜬/.test(say)) fail(`땅볼인데 ${say}`);
    if (e === "fly" && /땅볼|구르/.test(say)) fail(`뜬공인데 ${say}`);
    if (e === "look" && /헛스윙|가른/.test(say)) fail(`루킹인데 ${say}`);
    const line = applyClutchToLine(emptyLine(s.player.kind), r);
    if (hitter) { const l = line as HitterLine; if (l.pa !== 1 || l.h > l.ab || l.b2 + l.hr > l.h) fail(`타석 기록 ${JSON.stringify(l)}`); }
    else { const l = line as PitcherLine; if (l.er > l.h + l.bb) fail(`자책 ${JSON.stringify(l)}`); }
    if (good[s.player.kind].length < 9) good[s.player.kind].push([e, `${o.title} — ${o.body}`]);
  }
}
const CFG = [["HITTER", "1B", "slugger"], ["HITTER", "CF", "contact"], ["PITCHER", "SP", "power_p"], ["PITCHER", "RP", "control_p"]] as const;
const make = (i: number, k: number) => {
  const [kind, pos, style] = CFG[k];
  const p = rollCandidate({ name: "s", number: 1, kind, position: pos as never, bats: "R", throws: "R", styleId: style, armSlot: kind === "PITCHER" ? "OVER" : undefined }, new RNG(31000 + i * 37));
  return newGame(p, "DAG", i * 61 + k);
};
for (let i = 0; i < 14; i++) for (let k = 0; k < 4; k++) autoPlay(make(i, k), { onStep: (s) => {
  for (const m of s.monthLines ?? []) if (m.clutchSituation) look(s, m.clutchSituation);
  for (const c of [s.allStarGame?.clutchSituation, s.postseason?.clutchSituation, ...s.seasons.slice(-1).map((r) => r.clutchSituation), ...s.intlResults.slice(-1).map((r) => r.clutchSituation)]) if (c) look(s, c);
} });
console.log(`\n■ 결말 문구 — 장면 ${scenes}종 × 9결말`);
for (const k of ["HITTER", "PITCHER"]) for (const [e, t] of good[k]) console.log(`  ${k[0]} ${e.padEnd(7)} ${t}`);
if (scenes < 60) fail("장면을 너무 적게 봤다");

{ // 한 해에 두 번은 안 된다 · 옛 세이브도 쓸 수 있다
  let used = 0, second = 0;
  autoPlay(make(3, 0), { onStep: (s) => {
    const m = s.monthLines?.find((x) => x.clutchSituation && !x.clutch);
    if (!m || s.phase !== "HALF_REVIEW") return;
    const a = advance(s, { type: "RESOLVE_CLUTCH", choice: m.clutchSituation!.options[0].id, hand: "homer" });
    if (!canDuel(s) || canDuel(a)) fail("쓴 해가 안 남는다");
    if (a.monthLines!.find((x) => x.key === m.key)!.clutch!.optionId !== "duel") fail("직접 친 결과가 안 실렸다");
    used++;
    const b = advance({ ...s, duelYear: s.year }, { type: "RESOLVE_CLUTCH", choice: m.clutchSituation!.options[0].id, hand: "homer" });
    if (b.monthLines!.find((x) => x.key === m.key)!.clutch!.optionId === "duel") second++;
  } });
  if (!used || second) fail(`한 해 한 번 (${used}번 · 겹침 ${second})`);
  const old = JSON.parse(JSON.stringify(make(1, 0))); delete old.duelYear;
  if (!canDuel(migrateSave(old)!)) fail("옛 세이브가 막혔다");
}

/** 해마다 한 번 직접 — 늘 이기는 손과 버튼만 누르는 손을 같은 시드에서 견준다 */
const war = (s: GameState) => s.seasons.filter((r) => r.level === "KBO").reduce((a, r) => a + ((r.line as { war?: number }).war ?? 0), 0);
console.log("\n■ 커리어의 무게 (같은 시드 · 통산 WAR / 인지도)");
for (const [name, hand] of [["버튼만", undefined], ["보통 손", 0.55], ["늘 이김", 1]] as const) {
  let w = 0, f = 0, n = 0;
  for (let i = 0; i < 25; i++) for (let k = 0; k < 4; k++) {
    const rng = new RNG(i * 7 + k), hit = CFG[k][0] === "HITTER";
    const s = autoPlay(make(i, k), { duel: hand === undefined ? undefined : () => (rng.chance(hand) ? (hit ? rng.pick(["homer", "double", "single", "walk"] as const) : rng.pick(["k", "look", "fly", "ground"] as const)) : hit ? "fly" : "single") });
    w += war(s); f += s.player.fame; n++;
  }
  console.log(`  ${name.padEnd(6)} WAR ${(w / n).toFixed(1)} · 인지도 ${(f / n).toFixed(1)}`);
}
console.log(bad ? `\n문제 ${bad}건` : "\n문제 0건");
process.exit(bad ? 1 : 0);
