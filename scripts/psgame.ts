/**
 * 가을야구 전광판이 시리즈 기록·승부처와 같은 말을 하는가.
 *
 * 만드는 쪽(`psgame.ts`)의 판정을 다시 부르지 않고 **나온 전광판을 읽어서** 센다.
 * 전부 0종이어야 한다. `npx tsx scripts/psgame.ts [커리어 수] [씨앗]`
 */
import { newGame } from "../src/lib/career";
import { ARM_SLOTS, rollCandidate } from "../src/lib/player";
import { seriesOf, type PsGame } from "../src/lib/psgame";
import { RNG } from "../src/lib/rng";
import type { GameState, HitterLine, PitcherLine, StatLine } from "../src/lib/types";
import { anyDuel, autoPlay } from "./autoplay";

const N = Number(process.argv[2] ?? 180), SEED = Number(process.argv[3] ?? 0);
const WHO = [
  ["PITCHER", "SP", "power_p"], ["HITTER", "CF", "toolsy"], ["PITCHER", "CP", "strikeout_p"],
  ["HITTER", "1B", "slugger"], ["PITCHER", "RP", "ground_p"], ["HITTER", "C", "contact"],
] as const;
const bad = new Map<string, { n: number; ex: string }>();
const fail = (k: string, ex: string) => { const b = bad.get(k); if (b) b.n++; else bad.set(k, { n: 1, ex }); };
const sum = (a: (number | null)[]) => a.reduce<number>((x, v) => x + (v ?? 0), 0);
const tiers = { 보통: [0, 0, 0, 0], 승부처: [0, 0, 0, 0] };
const why = new Map<string, number>();
let series = 0, games = 0, runs = 0, extra = 0, walk = 0, clutches = 0, ms = 0, slow = 0;
const perPs: number[] = [];

function look(q: PsGame, tag: string) {
  const n = q.my.length, t = `${tag} ${q.no}차전 ${q.home ? "홈" : "원정"} ${sum(q.my)}-${sum(q.opp)}`;
  games++; runs += sum(q.my) + sum(q.opp);
  if (n > 9) extra++;
  const host = q.home ? q.my : q.opp, away = q.home ? q.opp : q.my;
  if (n < 9 || q.opp.length !== n) fail("이닝 수", t);
  if ((sum(q.my) > sum(q.opp)) !== q.won || sum(q.my) === sum(q.opp)) fail("점수와 승패", t);
  if (away.includes(null) || host.slice(0, -1).includes(null)) fail("엉뚱한 X", t);
  const before = sum(host.slice(0, -1)), top = sum(away);
  if ((host[n - 1] === null) !== (before > top)) fail("9회말을 치를지", t);
  if (before <= top && sum(host) > top) walk++;
  if (n > 9) for (let i = 9; i < n; i++) if (sum(q.my.slice(0, i)) !== sum(q.opp.slice(0, i))) fail("동점이 아닌데 연장", t);
  if (q.myBox.r !== sum(q.my) || q.oppBox.r !== sum(q.opp)) fail("R과 이닝 합", t);
  for (const b of [q.myBox, q.oppBox]) if (b.r > b.h + b.b + b.e || b.h + b.b + b.e - b.r > n * 3) fail("안타·볼넷과 점수", `${t} ${JSON.stringify(b)}`);
  if (!q.appeared) { if (q.plays.length || q.clutch) fail("안 나간 경기에 장면", t); return; }
  for (const p of q.plays) if (p.inning < 1 || p.inning > n || /undefined|null|NaN/.test(p.text)) fail("장면의 회·글", `${t} ${p.inning}회 ${p.text}`);
  const hit = "pa" in q.line;
  if (hit) {
    const l = q.line as HitterLine;
    if (l.h > q.myBox.h || l.bb + l.hbp > q.myBox.b) fail("내 안타가 팀 안타보다 많다", t);
    for (let i = 1; i <= n; i++) {
      const here = q.plays.filter((p) => p.inning === i);
      if (here.length && q.my[i - 1] === null) fail("없던 9회말에 타석", t);
      const need = here.reduce((a, p) => a + ({ "솔로 홈런": 1, "투런 홈런": 2, "스리런 홈런": 3, 만루홈런: 4 }[p.text] ?? Number(p.text.match(/(\d)타점/)?.[1] ?? 0)), 0);
      if (need > (q.my[i - 1] ?? 0)) fail("타점이 그 회 점수보다 많다", `${t} ${i}회`);
    }
  } else {
    const l = q.line as PitcherLine, [e, x] = q.span!;
    if (l.h > q.oppBox.h || l.bb > q.oppBox.b) fail("내준 안타가 상대 안타보다 많다", t);
    if (q.opp[x - 1] === null) fail("없던 9회말에 등판", t);
    if (l.er > sum(q.opp.slice(e - 1, x))) fail("자책이 던진 회의 점수보다 많다", t);
    if (l.er > l.h + l.bb) fail("자책이 주자보다 많다", `${t} 자책 ${l.er} 피안타 ${l.h} 볼넷 ${l.bb}`);
    if ((q.decision === "승" || q.decision === "세이브") && !q.won || q.decision === "패" && q.won) fail("투수 승패와 경기", t);
    if (q.decision === "세이브" && x !== n) fail("끝내지 않은 세이브", t);
    if (l.gs && e !== 1 || x - e + 1 < l.ip - 0.01) fail("던진 회", `${t} ${e}~${x} ${l.ip}이닝`);
  }
}

const KEYS = ["g", "pa", "ab", "h", "b2", "b3", "hr", "rbi", "r", "bb", "so", "sb", "cs", "hbp", "gs", "er", "hrAllowed", "w", "l", "sv", "hld"];
const strip = (g: PsGame) => JSON.stringify({ ...g, tier: 0 });

for (let i = 0; i < N; i++) {
  const [kind, position, styleId] = WHO[i % WHO.length], pit = kind === "PITCHER";
  const p = rollCandidate({ name: `표본${i}`, number: 1, kind, position, bats: "R", throws: "R", styleId, armSlot: pit ? ARM_SLOTS[(i >> 1) % 4].id : undefined }, new RNG(5200 + SEED * 100003 + i * 7));
  const first = new Map<number, PsGame[]>(), done = new Set<number>();
  const seen = (g: GameState) => {
    const ps = g.postseason;
    if (!ps?.clutchSituation || done.has(g.year)) return;
    const last = ps.rounds.length - 1;
    if (!ps.clutch) { if (!first.has(g.year)) first.set(g.year, seriesOf(ps, last, g.player.name, g.year).games); return; }
    done.add(g.year);
    let n = 0;
    ps.rounds.forEach((r, k) => {
      const t0 = performance.now();
      const s = seriesOf(ps, k, g.player.name, g.year);
      const took = performance.now() - t0; ms += took; slow = Math.max(slow, took);
      const tag = `${g.player.position} ${ps.seed}위 ${r.name} ${r.score}`;
      series++; n += s.games.length;
      const [w, l] = r.score.match(/\d+/g)!.map(Number);
      const z = s.games[s.games.length - 1];
      if (s.games.filter((x) => x.won).length !== w || s.games.length !== w + l || z.won !== r.win) fail("경기 승패와 시리즈 전적", tag);
      if (s.games.length > s.maxGames) fail("시리즈보다 긴 경기 수", tag);
      if (s.myRank === s.oppRank) fail("같은 순위", tag);
      for (const x of s.games) {
        look(x, tag);
        const bin = x.clutch && k === last ? tiers.승부처 : tiers.보통;
        bin[x.tier]++;
        if (x.tier) { const y = `${x.tier}단계 ${pit ? `${x.decision ?? "무"} 자책${(x.line as PitcherLine).er}` : "타자"}${x.clutch && k === last ? ` [${ps.clutch!.outcome.title}]` : ""}`; why.set(y, (why.get(y) ?? 0) + 1); }
      }
      const add = (f: (q: StatLine) => number) => s.games.reduce((a, x) => a + (x.appeared ? f(x.line) : 0), 0);
      for (const key of KEYS) {
        const want = (r.line as unknown as Record<string, number>)[key];
        if (want === undefined) continue;
        const q = r.line as PitcherLine;
        // 한 등판에 승패가 둘 붙은 시리즈는 경기 카드에 하나만 적는다
        if (["w", "l", "sv", "hld"].includes(key) && q.w + q.l + q.sv + q.hld > q.g) continue;
        const got = add((x) => (x as unknown as Record<string, number>)[key]);
        if (got !== want) fail(`경기 합과 시리즈 기록 (${key})`, `${tag} ${got} ↔ ${want}`);
      }
      if (pit && Math.abs(add((x) => (x as PitcherLine).ip) - (r.line as PitcherLine).ip) > 0.02) fail("이닝 합", tag);
      if (k !== last) return;

      /* 승부처 — 장면의 글자를 읽는다 */
      clutches++;
      const c = ps.clutchSituation!, x = s.games[s.clutchGame], e = `${tag} / ${c.eyebrow} → ${x.no}차전`;
      const play = x.plays.find((q) => q.clutch);
      if (!play) { fail("승부처 장면이 전광판에 없다", e); return; }
      if (c.teamWon !== x.won) fail("승부처가 아는 승패", e);
      const inn = Number(c.eyebrow.match(/(\d+)회/)?.[1] ?? 0);
      if (inn && play.inning !== inn) fail("장면의 회", `${e} ${play.inning}회`);
      if (/회초/.test(c.eyebrow) && x.home === !pit) fail("초·말", e);
      if (/홈경기/.test(c.eyebrow) && !x.home) fail("홈경기", e);
      if (/7차전/.test(c.eyebrow) && x.no !== 7) fail("7차전", e);
      if (/2패 뒤/.test(c.eyebrow) && (x.no !== 3 || s.games[0].won || s.games[1].won)) fail("2패 뒤 3차전", e);
      if (/가을야구 첫/.test(c.eyebrow) && (k !== 0 || x.no !== 1 || play !== x.plays.find((q) => pit ? q.clutch : true))) fail("첫 타석·등판", e);
      if (/길어진/.test(c.eyebrow) && x.no < 5) fail("길어진 시리즈", e);
      if (/이겼습니다|결승점/.test(ps.clutch!.outcome.body) && !x.won) fail("진 경기에 이긴 말", e);
      const was = first.get(g.year);
      if (was) s.games.forEach((q, j) => { if (j !== s.clutchGame && strip(q) !== strip(was[j])) fail("승부처 뒤에 지난 경기가 바뀌었다", `${e} ${j + 1}차전`); });
    });
    perPs.push(n);
  };
  autoPlay(newGame(p, "DAG", 700 + SEED * 7 + i * 31), { duel: i % 2 ? anyDuel(i) : undefined, clutchPick: (i >> 1) % 4, college: i % 4 === 0, onStep: seen });
}

const pc = (a: number[]) => { const t = a.reduce((x, y) => x + y, 0); return a.map((v) => `${((v / t) * 100).toFixed(1)}%`).join(" · "); };
console.log(`■ 시리즈 ${series} · 경기 ${games} · 승부처 ${clutches}`);
console.log(`  경기당 득점 합 ${(runs / games).toFixed(1)} · 연장 ${((extra / games) * 100).toFixed(1)}% · 끝내기 ${((walk / games) * 100).toFixed(1)}%`);
console.log(`  한 가을의 경기 수 평균 ${(perPs.reduce((a, b) => a + b, 0) / perPs.length).toFixed(1)} · 최대 ${Math.max(...perPs)}`);
console.log(`  시리즈 하나를 펼치는 시간 평균 ${(ms / series).toFixed(2)}ms · 최대 ${slow.toFixed(0)}ms`);
console.log(`■ 지킨 문턱 (전부 · 투수 승패까지 · 점수판만 · 마지막 길)`);
for (const [k, v] of Object.entries(tiers)) console.log(`  ${k.padEnd(4)} ${pc(v)}`);
[...why].sort((a, b) => b[1] - a[1]).slice(0, 12).forEach(([k, v]) => console.log(`    ${v} ${k}`));
console.log(`■ 어긋남 ${bad.size}종 (0이어야 한다)`);
for (const [k, v] of bad) console.log(`  ${k} ${v.n}건 — ${v.ex}`);
if (bad.size) process.exitCode = 1;
