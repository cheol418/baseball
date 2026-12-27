/**
 * 가을야구를 **경기와 이닝으로 펼친다** — 대진 카드와 전광판이 여기서 나온다.
 *
 * 엔진(`postseason.ts`)은 시리즈 승패와 시리즈 기록까지만 정한다. 여기서는 그것을
 * **나누기만** 한다: 새로 뽑는 성적이 없으므로 밸런스가 움직이지 않고, 엔진의 난수도
 * 건드리지 않는다(이름·연도·상대로 만든 제 씨앗을 쓴다). 저장도 하지 않는다 —
 * 같은 세이브는 언제 열어도 같은 경기가 나온다.
 *
 * 지키는 것 — 경기 승패를 세면 시리즈 전적, 경기 기록을 더하면 시리즈 기록,
 * 이닝을 더하면 점수. 내 타점은 그 회의 점수 안에, 내 자책은 내가 던진 회에 있다.
 * 검사는 `scripts/psgame.ts`.
 */
import { ROUND_GAMES, winsNeeded } from "./postseason";
import { RNG } from "./rng";
import { emptyLine, isHitterLine, mergeLines, thirds } from "./sim";
import type { HitterLine, PitcherLine, PostseasonResult, StatLine } from "./types";

/** 전광판 아래에 한 줄씩 붙는 내 장면 */
export interface PsPlay {
  inning: number; text: string; tone: "good" | "bad" | "plain";
  /** 승부처에서 고른 그 장면 */
  clutch?: boolean; homer?: boolean;
}
export interface PsBox { r: number; h: number; e: number; b: number }
export type Decision = "승" | "패" | "세이브" | "홀드";
export interface PsGame {
  no: number; won: boolean;
  /** 우리가 홈인가 — 홈이면 말 공격이다 */
  home: boolean;
  /** 이닝별 점수. `null`은 치르지 않은 말 공격(X) */
  my: (number | null)[]; opp: (number | null)[];
  myBox: PsBox; oppBox: PsBox;
  /** 이 경기까지의 시리즈 전적 */
  w: number; l: number;
  appeared: boolean; line: StatLine; plays: PsPlay[];
  /** 투수 — 던진 회와 그 경기의 승패 */
  span?: [number, number]; decision?: Decision;
  /** 승부처가 걸린 경기인가 */
  clutch: boolean;
  /** 어느 문턱까지 지켰는가 (0 = 전부). 검사용 */
  tier: number;
}
export interface PsSeries {
  name: string; opponent: string; win: boolean;
  /** 내가 · 상대가 이겨야 하는 경기 수. 와일드카드만 서로 다르다 (4위 1승 · 5위 2승) */
  need: number; oppNeed: number; maxGames: number;
  myRank: number; oppRank: number;
  /** 우리 홈에서 여는 경기 번호 */
  homeGames: number[];
  games: PsGame[]; clutchGame: number;
}

function hash(t: string): number {
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** 순위가 높은 쪽이 먼저 연다. 와일드카드는 모두 4위 홈, 5전 2-2-1, 7전 2-3-2 */
function homeOf(name: string, upper: boolean): boolean[] {
  const top = name === "와일드카드" ? [true, true]
    : name === "한국시리즈" ? [true, true, false, false, false, true, true]
      : [true, true, false, false, true];
  return top.map((x) => x === upper);
}
const isUpper = (seed: number, i: number) => i === 0 && seed !== 5;

/** 상대의 정규시즌 순위. 위에서 기다리는 팀은 정해져 있고, 올라온 팀만 고른다 */
function oppRankOf(name: string, seed: number, rng: RNG): number {
  if (name === "와일드카드") return 9 - seed;
  if (name === "준플레이오프") return seed >= 4 ? 3 : rng.weighted([4, 5], [0.75, 0.25]);
  if (name === "플레이오프") return seed >= 3 ? 2 : rng.weighted([3, 4, 5], [0.55, 0.32, 0.13]);
  return seed > 1 ? 1 : rng.weighted([2, 3, 4, 5], [0.5, 0.28, 0.16, 0.06]);
}

/* ------------------------------------------------------------------ */
/* 어느 경기를 이기고, 어느 경기에 나가고, 승부처는 어디인가              */
/* ------------------------------------------------------------------ */

interface Plan { order: boolean[]; mine: number[]; clutch: number }
const outsOf = (l: StatLine) => Math.round((l as PitcherLine).ip * 3);
const wantInning = (scene: string) => Number(scene.match(/(\d+)회/)?.[1] ?? 0);

/** 장면이 말하는 경기인가 (`c`는 0부터) */
function sceneAt(scene: string, order: boolean[], home: boolean[], c: number, hitter: boolean): boolean {
  if (/7차전/.test(scene)) return c === 6;
  if (/2패 뒤 3차전/.test(scene)) return c === 2 && !order[0] && !order[1];
  if (/가을야구 첫/.test(scene)) return c === 0;
  if (/홈경기/.test(scene)) return home[c];
  if (/길어진 시리즈/.test(scene)) return c >= 4;
  // 타자의 "초"는 원정, 투수의 "초"는 홈이다
  if (/\d+회초/.test(scene)) return home[c] !== hitter;
  return true;
}

function combos(n: number, k: number, from = 0): number[][] {
  if (!k) return [[]];
  const out: number[][] = [];
  for (let i = from; i <= n - k; i++) for (const r of combos(n, k - 1, i + 1)) out.push([i, ...r]);
  return out;
}

/** `win`은 따로 받는다 — 와일드카드는 1승 1패로도 4위가 올라간다 */
function plansOf(w: number, l: number, win: boolean, line: StatLine, home: boolean[], scene: string | null): Plan[] {
  const n = w + l, hitter = isHitterLine(line);
  // 마지막 경기는 시리즈를 끝낸 쪽이 이긴다
  const orders = combos(n - 1, win ? w - 1 : w).map((ws) => Array.from({ length: n }, (_, i) => (i === n - 1 ? win : ws.includes(i))));
  let sets = [Array.from({ length: n }, (_, i) => i)];
  let needW = 0, needL = 0;
  if (!hitter) {
    const p = line as PitcherLine, g = Math.min(n, Math.max(1, p.g)), per = outsOf(line) / g;
    needW = p.w + p.sv; needL = p.l;
    sets = combos(n, g);
    // 선발은 되도록 나흘을 쉰다
    if (p.gs) {
      const rest = (m: number[]) => Math.min(4, ...m.slice(1).map((x, i) => x - m[i]));
      const best = Math.max(...sets.map(rest));
      sets = sets.filter((m) => rest(m) === best);
    }
    const k = scene ? wantInning(scene) : 0;
    // 여섯 회를 던지고 내려간 선발이 "8회"나 "연장 10회"에 서 있지 않는다 (실제로 겪음)
    if (p.gs && k && Math.floor(per / 3) + 1 < k) return [];
    // 동점에서 던지는 연장 10회초에 지킬 점수는 없다 — 세이브를 올린 경기가 아니다
    if (k > 9 && p.sv) return [];
  }
  const out: Plan[] = [];
  for (const order of orders) for (const mine of sets) {
    const mw = mine.filter((i) => order[i]).length;
    if (mw < Math.min(needW, mine.length) || mine.length - mw < Math.min(needL, mine.length - Math.min(needW, mine.length))) continue;
    if (scene === null) { out.push({ order, mine, clutch: -1 }); continue; }
    for (const c of mine) if (sceneAt(scene, order, home, c, hitter)) out.push({ order, mine, clutch: c });
  }
  return out;
}

const scoreOf = (score: string) => (score.match(/\d+/g) ?? ["0", "0"]).map(Number) as [number, number];

/** 그 시리즈에서 실제로 벌어질 수 있는 장면인가 — `rollStageClutch`가 장면을 거를 때 쓴다 */
export function canStage(ps: PostseasonResult, i: number, scene: string): boolean {
  const r = ps.rounds[i], [w, l] = scoreOf(r.score);
  return plansOf(w, l, r.win, r.before ?? r.line, homeOf(r.name, isUpper(ps.seed, i)), scene).length > 0;
}

function planOf(ps: PostseasonResult, i: number, key: string): Plan {
  const r = ps.rounds[i], [w, l] = scoreOf(r.score);
  const line = r.before ?? r.line, home = homeOf(r.name, isUpper(ps.seed, i));
  const sit = i === ps.rounds.length - 1 ? ps.clutchSituation : undefined;
  const scene = sit ? `${sit.eyebrow} ${sit.title}` : null;
  let all = plansOf(w, l, r.win, line, home, scene);
  if (!all.length) all = plansOf(w, l, r.win, line, home, sit ? "" : null);
  if (!all.length) all = [{ order: Array.from({ length: w + l }, (_, k) => (r.win ? k >= l : k < w)), mine: [w + l - 1], clutch: sit ? w + l - 1 : -1 }];
  // 자리를 못 박지 않은 장면은 시리즈의 가장 늦은 경기에 건다
  const late = Math.max(...all.map((p) => p.clutch));
  return new RNG(hash(`${key}|plan`)).pick(all.filter((p) => p.clutch === late));
}

/** 승부처가 걸린 경기를 이겼는가 — 결과 문구가 **그 경기**에 맞아야 한다 */
export function clutchGameWon(ps: PostseasonResult, who: string, year: number): boolean | undefined {
  const i = ps.rounds.length - 1;
  if (i < 0 || !ps.clutchSituation) return undefined;
  const p = planOf(ps, i, keyOf(ps, i, who, year));
  return p.order[p.clutch];
}

const keyOf = (ps: PostseasonResult, i: number, who: string, year: number) =>
  `${who}|${year}|${ps.seed}|${i}|${ps.rounds[i].opponent}|${ps.rounds[i].score}`;

/* ------------------------------------------------------------------ */
/* 시리즈 기록을 경기로 나눈다                                          */
/* ------------------------------------------------------------------ */

type PaKind = "hr" | "b3" | "b2" | "b1" | "bb" | "hbp" | "so" | "sac" | "out";
interface Pa { kind: PaKind; rbi: number; run: number; sb: number; cs: number; clutch?: boolean; label?: string }
const CAP: Record<PaKind, number> = { hr: 4, b3: 3, b2: 3, b1: 2, bb: 1, hbp: 1, so: 0, sac: 1, out: 1 };
const PULL: Record<PaKind, number> = { hr: 3, b3: 3, b2: 3, b1: 2, bb: 0.1, hbp: 0.05, so: 0, sac: 4, out: 0.35 };
const onBase = (k: PaKind) => k === "b3" || k === "b2" || k === "b1" || k === "bb" || k === "hbp";

/** 타석 하나하나로 푼다 */
function plateOf(l: HitterLine, rng: RNG): Pa[] {
  const out: Pa[] = [];
  const add = (kind: PaKind, n: number) => { for (let i = 0; i < n; i++) out.push({ kind, rbi: kind === "hr" ? 1 : 0, run: kind === "hr" ? 1 : 0, sb: 0, cs: 0 }); };
  add("hr", l.hr); add("b3", l.b3); add("b2", l.b2); add("b1", l.h - l.hr - l.b3 - l.b2);
  add("bb", l.bb); add("hbp", l.hbp); add("so", l.so);
  add("sac", Math.max(0, l.pa - l.ab - l.bb - l.hbp)); add("out", Math.max(0, l.ab - l.h - l.so));
  for (let k = l.rbi - l.hr; k > 0; k--) {
    const able = out.filter((e) => e.rbi < CAP[e.kind]);
    if (!able.length) break;
    rng.weighted(able, able.map((e) => PULL[e.kind])).rbi++;
  }
  const bases = rng.shuffle(out.filter((e) => onBase(e.kind)));
  for (let k = 0; k < l.r - l.hr && k < bases.length; k++) bases[k].run = 1;
  const spots = bases.length ? bases : out;
  for (let k = 0; k < l.sb && spots.length; k++) spots[k % spots.length].sb++;
  for (let k = 0; k < l.cs && spots.length; k++) spots[(k + l.sb) % spots.length].cs++;
  return rng.shuffle(out);
}

function hitterLineOf(pas: Pa[]): StatLine {
  const n = (f: (e: Pa) => boolean) => pas.filter(f).length;
  const sum = (f: (e: Pa) => number) => pas.reduce((a, e) => a + f(e), 0);
  const bb = n((e) => e.kind === "bb"), hbp = n((e) => e.kind === "hbp"), sac = n((e) => e.kind === "sac");
  const hr = n((e) => e.kind === "hr"), b3 = n((e) => e.kind === "b3"), b2 = n((e) => e.kind === "b2");
  return mergeLines([{
    ...(emptyLine("HITTER") as HitterLine), g: 1, pa: pas.length, ab: pas.length - bb - hbp - sac,
    h: hr + b3 + b2 + n((e) => e.kind === "b1"), hr, b3, b2, bb, hbp, so: n((e) => e.kind === "so"),
    rbi: sum((e) => e.rbi), r: sum((e) => e.run), sb: sum((e) => e.sb), cs: sum((e) => e.cs),
  }]);
}

interface Outing { outs: number; h: number; bb: number; so: number; er: number; hr: number; dec?: Decision; starter: boolean }

/** 투수의 시리즈 기록을 등판마다 나눈다 */
function outingsOf(l: PitcherLine, plan: Plan, rng: RNG): Map<number, Outing> {
  const mine = plan.mine, n = mine.length, total = outsOf(l);
  const at = new Map<number, Outing>();
  mine.forEach((g, i) => at.set(g, {
    outs: Math.floor(total / n) + (i < total % n ? 1 : 0), h: 0, bb: 0, so: 0, er: 0, hr: 0, starter: i < l.gs,
  }));
  const free = (won?: boolean) => rng.shuffle(mine.filter((g) => !at.get(g)!.dec && (won === undefined || plan.order[g] === won)));
  const give = (dec: Decision, k: number, won?: boolean) => free(won).slice(0, k).forEach((g) => { at.get(g)!.dec = dec; });
  give("세이브", l.sv, true); give("승", l.w, true); give("패", l.l, false); give("홀드", l.hld);

  // 패전에 실점이 몰리고, 지킨 경기에는 적다
  const heavy = (g: number) => { const o = at.get(g)!; return o.dec === "패" ? 5 : o.dec === "세이브" || o.dec === "홀드" ? 0.35 : plan.order[g] ? 0.8 : 1.4; };
  const put = (ok: (o: Outing) => boolean, w: (g: number) => number, f: (o: Outing) => void) => {
    const able = mine.filter((g) => ok(at.get(g)!));
    const pool = able.length ? able : mine;
    f(at.get(rng.weighted(pool, pool.map(w)))!);
  };
  for (let k = 0; k < l.hrAllowed; k++) put(() => true, heavy, (o) => { o.hr++; o.h++; if (k < l.er) o.er++; });
  for (let k = l.hrAllowed; k < l.er; k++) put(() => true, heavy, (o) => { o.er++; });
  // 자책은 내보낸 주자를 넘지 못한다. 승부처 경기에는 더 내줄 자리를 남겨 둔다 (역전 석 점 홈런)
  let h = l.h - l.hrAllowed, bb = l.bb;
  const runner = (o: Outing) => { if (bb <= 0 || (h > 0 && rng.next() < h / (h + bb))) { o.h++; h--; } else { o.bb++; bb--; } };
  for (const o of at.values()) while (o.h + o.bb < o.er && h + bb > 0) runner(o);
  const c = at.get(plan.clutch);
  if (c) while (c.h + c.bb < c.er + 2 && h + bb > 0) runner(c);
  while (h + bb > 0) put(() => true, (g) => at.get(g)!.outs, runner);
  for (let k = 0; k < l.so; k++) put((o) => o.so < o.outs, (g) => at.get(g)!.outs, (o) => { o.so++; });
  return at;
}

function pitcherLineOf(o: Outing): StatLine {
  return mergeLines([{
    ...(emptyLine("PITCHER") as PitcherLine), g: 1, gs: o.starter ? 1 : 0, ip: thirds(o.outs / 3),
    h: o.h, bb: o.bb, so: o.so, er: o.er, hrAllowed: o.hr,
    w: o.dec === "승" ? 1 : 0, l: o.dec === "패" ? 1 : 0, sv: o.dec === "세이브" ? 1 : 0, hld: o.dec === "홀드" ? 1 : 0,
  }]);
}

/* ------------------------------------------------------------------ */
/* 한 경기의 전광판                                                     */
/* ------------------------------------------------------------------ */

interface Ask {
  won: boolean; home: boolean; rng: RNG;
  pas?: Pa[]; outing?: Outing;
  /** 승부처 — 원하는 회, 그 자리에서 내준 점수, 결과 문구 */
  k: number; clutch: boolean; first: boolean; clutchEr: number; say: string;
}
interface Board {
  my: (number | null)[]; opp: (number | null)[];
  paInnings: number[]; span?: [number, number]; erAt: number[]; k: number; unearned: boolean;
}

const LOSER = [0.12, 0.17, 0.2, 0.19, 0.14, 0.09, 0.05, 0.04];
const MARGIN = [0.3, 0.2, 0.15, 0.12, 0.09, 0.06, 0.05, 0.03];
const upTo = (n: number, from = 0) => Array.from({ length: n }, (_, i) => i + from);
const total = (a: (number | null)[]) => a.reduce<number>((x, v) => x + (v ?? 0), 0);

/**
 * 조건에 맞는 경기가 나올 때까지 뽑는다.
 *
 * `tier` 0은 문구("역전 홈런")와 투수 승패의 이치까지, 1은 투수 승패까지,
 * 2는 점수판의 규칙만 본다.
 */
function tryBoard(a: Ask, tier: number): Board | null {
  const { rng, home, won } = a;
  const N = a.k > 9 ? rng.pick([a.k, a.k, a.k + 1]) : a.k ? 9 : rng.weighted([9, 10, 11, 12], [0.92, 0.05, 0.02, 0.01]);
  const needMy = Array<number>(N + 1).fill(0), needOpp = Array<number>(N + 1).fill(0);
  let k = a.k;

  /* 내 타석이 도는 회 */
  let paInnings: number[] = [];
  if (a.pas) {
    const n = a.pas.length;
    let at = rng.weighted([1, 2, 3], [0.62, 0.3, 0.08]);
    const gaps = n >= 5 ? [1, 2, 2, 2, 3] : [2, 2, 2, 3];
    for (let i = 0; i < n; i++) { paInnings.push(at); at += rng.pick(gaps); }
    if (paInnings.some((x) => x > N)) return null;
    if (a.clutch) {
      if (!k) k = a.first ? paInnings[0] : paInnings[n - 1];
      const j = paInnings.indexOf(k);
      if (j < 0) return null;
      const from = a.pas.findIndex((e) => e.clutch);
      // 다른 타석의 순서는 그대로 두고 승부처만 그 회로 옮긴다
      const rest = paInnings.filter((_, i) => i !== j);
      const moved: number[] = [];
      a.pas.forEach((_, i) => { moved.push(i === from ? k : rest.shift()!); });
      paInnings = moved;
    }
    a.pas.forEach((e, i) => { needMy[paInnings[i]] += e.kind === "hr" ? e.rbi : e.rbi + e.run; });
  }

  /* 내가 던지는 회 */
  let span: [number, number] | undefined;
  const erAt = Array<number>(N + 1).fill(0);
  const sole = new Set<number>();
  let unearned = false, before = 0;
  if (a.outing) {
    const o = a.outing;
    let e = 1, gone = 0;
    if (!o.starter) {
      if (o.dec === "세이브") { const s = N * 3 - o.outs; e = Math.floor(s / 3) + 1; gone = s % 3; }
      else {
        e = rng.weighted(upTo(N - 4, 5), upTo(N - 4, 5).map((x) => (x < 7 ? 0.4 : x < 9 ? 1.2 : 1)));
        gone = rng.chance(0.3) ? (3 - (o.outs % 3)) % 3 : 0;
      }
    }
    const x = Math.ceil((gone + o.outs) / 3) + e - 1;
    if (x > N || e < 1) return null;
    span = [e, x];
    if (a.clutch) { if (!k) k = x; if (k < e || k > x) return null; }
    const own = o.er - (a.clutch ? a.clutchEr : 0);
    for (let i = 0; i < own; i++) erAt[rng.int(e, x)]++;
    if (a.clutch) erAt[k] += a.clutchEr;
    for (let i = e; i <= x; i++) needOpp[i] = erAt[i];
    // 자책 없는 패전은 실책이 낸 점수다
    if (o.dec === "패" && !o.er) { needOpp[rng.int(e, x)]++; unearned = true; }
    for (let i = e; i <= x; i++) if (i > e || !gone) sole.add(i);
    before = gone;
  }

  /* 점수 */
  const my = [...needMy], opp = [...needOpp];
  const W = won ? my : opp, L = won ? opp : my;
  const locked = (side: number[], i: number) => side === opp && sole.has(i);
  const spread = (side: number[], extra: number, last: number) => {
    const able = upTo(last, 1).filter((i) => !locked(side, i));
    while (extra > 0) {
      if (!able.length) return false;
      const n = Math.min(extra, rng.weighted([1, 2, 3, 4], [0.58, 0.26, 0.11, 0.05]));
      side[rng.pick(able)] += n; extra -= n;
    }
    return true;
  };
  const sum = (s: number[], to: number) => { let t = 0; for (let i = 1; i <= to; i++) t += s[i]; return t; };
  const homeWins = won === home;
  if (N > 9) {
    const T = Math.max(sum(W, 9), sum(L, 9), rng.weighted(upTo(8), LOSER));
    for (let i = 10; i < N; i++) if (my[i] || opp[i]) return null;
    if (!spread(W, T - sum(W, 9), 9) || !spread(L, T - sum(L, 9), 9)) return null;
    if (W[N] <= L[N]) {
      if (locked(W, N)) return null;
      W[N] = L[N] + 1 + (homeWins ? 0 : rng.weighted([0, 1, 2], [0.7, 0.22, 0.08]));
    }
  } else {
    const lt = Math.max(sum(L, 9), rng.weighted(upTo(8), LOSER));
    const wt = Math.max(sum(W, 9), lt + 1 + rng.weighted(upTo(8), MARGIN));
    if (!spread(L, lt - sum(L, 9), 9) || !spread(W, wt - sum(W, 9), homeWins && rng.chance(0.88) ? 8 : 9)) return null;
  }

  /* 야구의 규칙 */
  const away = home ? opp : my, host = home ? my : opp;
  let skip = false, walkoff = false;
  if (homeWins) {
    const lead = sum(host, N - 1) - sum(away, N);
    if (lead > 0) { if (host[N]) return null; skip = true; }
    else {
      walkoff = true;
      // 끝내기는 한 점이면 끝난다 — 홈런만 더 낸다
      const margin = lead + host[N];
      const homer = home && !!a.pas?.some((e, i) => e.kind === "hr" && paInnings[i] === N)
        || !home && !!a.outing?.hr && !!span && span[1] === N && !!erAt[N];
      if (margin !== 1 && !(homer && margin >= 1 && margin <= 4)) return null;
    }
  }
  // 하지 않은 9회말에는 칠 수도 던질 수도 없다
  if (skip && home && paInnings.some((x) => x >= N)) return null;
  if (skip && !home && span && span[1] >= N) return null;
  if (walkoff && !home && a.outing && span?.[1] === N && (before + a.outing.outs) % 3 === 0) return null;

  /* 앞서고 뒤진 흐름 */
  const diff: number[] = [0];   // 반 이닝이 끝날 때마다 (우리 − 상대)
  for (let i = 1; i <= N; i++) {
    const mine = home ? 1 : 0;
    for (const half of [0, 1]) diff.push(diff[diff.length - 1] + (half === mine ? my[i] : -opp[i]));
  }
  const myHalf = (i: number) => (i - 1) * 2 + (home ? 1 : 0), opHalf = (i: number) => (i - 1) * 2 + (home ? 0 : 1);
  const sign = won ? 1 : -1;
  // 이긴 쪽이 마지막으로 앞서 나간 반 이닝
  let turn = 0;
  for (let h = 0; h < N * 2; h++) if (diff[h + 1] * sign > 0 && diff[h] * sign <= 0) turn = h;

  if (tier < 2 && a.outing && span) {
    const o = a.outing, [e, x] = span, hE = opHalf(e), hX = opHalf(x);
    const enter = diff[hE] - (opp[e] - erAt[e] - (unearned ? needOpp[e] - erAt[e] : 0)) * (before ? 1 : 0), leave = diff[hX + 1];
    const ends = x === N, blame = !won && turn >= hE && turn <= hX;
    if (blame !== (o.dec === "패")) return null;
    const winner = won && (o.starter ? o.outs >= 15 && turn <= hX + 1 : turn > hE && turn <= hX + 1);
    if (winner !== (o.dec === "승")) return null;
    if (!o.starter) {
      const close = enter >= 1 && enter <= 3;
      if (o.dec === "세이브" && !(close && ends && turn < hE)) return null;
      if (o.dec === "홀드" && !(close && leave >= 1 && !ends)) return null;
      if (!o.dec && close && leave >= 1) return null;
    }
  }

  if (tier < 1 && a.clutch && a.say) {
    if (a.pas) {
      const c = a.pas.find((e) => e.clutch)!;
      const pre = diff[myHalf(k)], post = pre + c.rbi;
      if (/역전|뒤집/.test(a.say) && !(pre < 0 && post > 0)) return null;
      if (/동점|균형/.test(a.say) && !(pre < 0 && post === 0)) return null;
      if (/결승|승부를 가른/.test(a.say) && !(pre <= 0 && turn === myHalf(k))) return null;
      if (/추격|따라붙/.test(a.say) && !(pre < 0 && post <= 0)) return null;
    } else if (/역전/.test(a.say)) {
      const pre = diff[opHalf(k)];
      if (!(pre >= 0 && diff[opHalf(k) + 1] < 0)) return null;
    }
  }
  const row = (s: number[], isHost: boolean) => s.slice(1).map((v, i) => (skip && isHost && i === N - 1 ? null : v));
  return { my: row(my, home), opp: row(opp, !home), paInnings, span, erAt, k, unearned };
}

/** 어떤 기록이 와도 비지 않게 하는 마지막 길 — 앞 회에 점수를 몰아 승패만 맞춘다 */
function plainBoard(a: Ask): Board {
  const my = Array<number>(9).fill(0), opp = Array<number>(9).fill(0);
  const n = a.pas?.length ?? 0;
  const paInnings = upTo(n).map((i) => 1 + Math.floor((i * 7) / Math.max(1, n - 1 || 1)));
  a.pas?.forEach((e, i) => { my[paInnings[i] - 1] += e.kind === "hr" ? e.rbi : e.rbi + e.run; });
  const erAt = Array<number>(10).fill(0);
  let span: [number, number] | undefined;
  if (a.outing) {
    const len = Math.max(1, Math.ceil(a.outing.outs / 3));
    span = a.outing.starter ? [1, Math.min(8, len)] : [Math.max(1, 9 - len), 8];
    erAt[span[1]] = a.outing.er; opp[span[1] - 1] = a.outing.er;
  }
  const [W, L] = a.won ? [my, opp] : [opp, my];
  const gap = total(L) + 1 - total(W);
  if (gap > 0) W[a.outing?.starter && !a.won ? 7 : 0] += gap;
  const skip = a.won === a.home;
  const row = (s: number[], host: boolean) => s.map((v, i) => (skip && host && i === 8 ? null : v));
  return { my: row(my, a.home), opp: row(opp, !a.home), paInnings, span, erAt, k: a.k || 8, unearned: false };
}

const HOMER = ["", "솔로 홈런", "투런 홈런", "스리런 홈런", "만루홈런"];
function paText(e: Pa, rng: RNG): string {
  const tail = `${e.rbi && e.kind !== "hr" ? ` · ${e.rbi}타점` : ""}${e.run && e.kind !== "hr" ? " · 득점" : ""}${e.sb ? " · 도루" : ""}`;
  if (e.label) return `${e.label}${tail}`;
  const base = {
    hr: () => HOMER[e.rbi] ?? "홈런",
    b3: () => rng.pick(["우중간 3루타", "3루타"]),
    b2: () => rng.pick(["좌중간 2루타", "우중간 2루타", "선상 2루타"]),
    b1: () => rng.pick(["중전 안타", "우전 안타", "좌전 안타", "내야 안타"]),
    bb: () => (e.rbi ? "밀어내기 볼넷" : "볼넷"),
    hbp: () => "몸에 맞는 공",
    so: () => "삼진",
    sac: () => (e.rbi ? "희생플라이" : "희생번트"),
    out: () => (e.rbi ? "땅볼" : rng.pick(["뜬공", "땅볼", "직선타"])),
  }[e.kind]();
  // 내야 안타에 2타점은 붙지 않는다
  return `${base === "내야 안타" && e.rbi ? "중전 안타" : base}${tail}`;
}

/* ------------------------------------------------------------------ */

/** 시리즈 하나를 펼친다 */
export function seriesOf(ps: PostseasonResult, i: number, who: string, year: number): PsSeries {
  const r = ps.rounds[i], key = keyOf(ps, i, who, year), [w, l] = scoreOf(r.score);
  const base = r.before ?? r.line, hitter = isHitterLine(base);
  const upper = isUpper(ps.seed, i), home = homeOf(r.name, upper);
  const plan = planOf(ps, i, key);
  const cut = new RNG(hash(`${key}|cut`));
  const sit = i === ps.rounds.length - 1 ? ps.clutchSituation : undefined;
  const res = sit && r.before ? ps.clutch : undefined;

  const plate = hitter ? plateOf(base as HitterLine, cut) : [];
  const each = Math.floor(plate.length / plan.mine.length), over = plate.length % plan.mine.length;
  const outings = hitter ? null : outingsOf(base as PitcherLine, plan, cut);

  let mw = 0, ml = 0, dealt = 0;
  const games = plan.order.map((won, gi): PsGame => {
    if (won) mw++; else ml++;
    const rng = new RNG(hash(`${key}|game${gi}`));
    const slot = plan.mine.indexOf(gi), appeared = slot >= 0;
    const isClutch = gi === plan.clutch && !!res;
    let pas: Pa[] | undefined, outing: Outing | undefined, clutchEr = 0;
    if (hitter && appeared) {
      const n = each + (slot < over ? 1 : 0);
      pas = plate.slice(dealt, dealt + n).map((e) => ({ ...e }));
      dealt += n;
      if (isClutch && res) {
        const st = res.outcome.stat as Partial<HitterLine>;
        const kind: PaKind = st.hr ? "hr" : st.b3 ? "b3" : st.b2 ? "b2" : st.h ? "b1" : st.bb ? "bb" : st.so ? "so" : "out";
        const e: Pa = { kind, rbi: st.rbi ?? 0, run: st.r ?? 0, sb: 0, cs: 0, clutch: true, label: res.outcome.title };
        if (/첫/.test(sit!.eyebrow)) pas.unshift(e); else pas.push(e);
      }
    } else if (outings && appeared) {
      outing = { ...outings.get(gi)! };
      if (isClutch) {
        const now = r.line as PitcherLine, was = base as PitcherLine;
        clutchEr = now.er - was.er;
        outing.outs += 1; outing.er += clutchEr;
        outing.h += now.h - was.h; outing.bb += now.bb - was.bb; outing.so += now.so - was.so; outing.hr += now.hrAllowed - was.hrAllowed;
      }
    }
    const ask: Ask = {
      won, home: home[gi] ?? upper, rng, pas, outing, clutch: isClutch, clutchEr,
      k: isClutch ? wantInning(sit!.eyebrow) : 0, first: isClutch && /첫/.test(sit!.eyebrow),
      say: isClutch ? `${res!.outcome.title} ${res!.outcome.body}` : "",
    };
    let board: Board | null = null, tier = 0;
    for (; tier < 3 && !board; tier++) for (let t = 0; t < 1500 && !board; t++) board = tryBoard(ask, tier);
    if (board) tier--; else board = plainBoard(ask);

    /* 내 장면 */
    const plays: PsPlay[] = [];
    if (pas) {
      pas.forEach((e, j) => plays.push({
        inning: board.paInnings[j], text: paText(e, rng), clutch: e.clutch, homer: e.kind === "hr",
        tone: e.rbi || e.run || e.kind === "hr" ? "good" : e.kind === "so" ? "bad" : "plain",
      }));
      plays.sort((x, y) => x.inning - y.inning);
    } else if (outing && board.span) {
      const [e, x] = board.span;
      plays.push({ inning: e, text: outing.starter ? "선발 등판" : "구원 등판", tone: "plain" });
      for (let n = e; n <= x; n++) {
        const hit = isClutch && n === board.k, er = board.erAt[n];
        if (hit) plays.push({ inning: n, text: `${res!.outcome.title}${er ? ` · ${er}실점` : ""}`, tone: res!.success ? "good" : "bad", clutch: true });
        else if (er) plays.push({ inning: n, text: `${er}실점`, tone: "bad" });
      }
      // 숫자는 경기가 끝난 뒤의 요약이 말한다 — 같은 줄을 두 번 적지 않는다
      plays.push({ inning: x, text: x === board.my.length ? "경기를 끝까지 책임졌다" : "마운드를 넘겼다", tone: "plain" });
    }

    const line = pas ? hitterLineOf(pas) : outing ? pitcherLineOf(outing) : emptyLine(hitter ? "HITTER" : "PITCHER");
    const myR = total(board.my), oppR = total(board.opp);
    const errs = () => rng.weighted([0, 1, 2], [0.62, 0.3, 0.08]);
    const mh = pas ? (line as HitterLine) : null, op = outing ?? null;
    const box = (runs: number, h: number, b: number, e: number): PsBox => ({
      r: runs, e, h: Math.max(runs ? runs + rng.int(0, 5) : rng.int(2, 7), h + rng.int(h ? 1 : 0, 4)), b: b + rng.int(1, 5),
    });
    return {
      no: gi + 1, won, home: ask.home, my: board.my, opp: board.opp, w: mw, l: ml,
      myBox: box(myR, mh?.h ?? 0, mh ? mh.bb + mh.hbp : 0, Math.max(board.unearned ? 1 : 0, errs())),
      oppBox: box(oppR, op?.h ?? 0, op?.bb ?? 0, errs()),
      appeared, line, plays, span: board.span, decision: tier < 2 ? outing?.dec : undefined, clutch: gi === plan.clutch, tier,
    };
  });

  // 예전 세이브의 5위는 1승만으로 올라갔다 — 그 시리즈는 한 경기짜리로 그린다
  const old = r.name === "와일드카드" && ps.seed === 5 && r.win && w === 1;
  const max = old ? 1 : ROUND_GAMES[r.name] ?? w + l;
  const [need, oppNeed] = old ? [1, 1] : winsNeeded(r.name, ps.seed);
  return {
    name: r.name, opponent: r.opponent, win: r.win, need, oppNeed, maxGames: max,
    myRank: ps.seed, oppRank: r.oppRank ?? oppRankOf(r.name, ps.seed, new RNG(hash(`${key}|rank`))),
    homeGames: home.slice(0, max).flatMap((h, k) => (h ? [k + 1] : [])),
    games, clutchGame: plan.clutch,
  };
}
