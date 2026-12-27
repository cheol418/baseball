/**
 * 직접 승부 — 한 해에 한 번, 승부처를 내 손으로 치른다.
 *
 * 승부처마다 직접 치르면 한 시즌이 늘어진다. 올해 한 번뿐이라 **어디에 쓸지**가 선택이 된다.
 * 타자는 한 타석을 치고(더비와 같은 손맛), 투수는 한 타자를 상대한다.
 *
 * 화면은 공을 그리고 누른 때와 자리만 넘긴다. 무엇이 됐는지는 전부 여기서 정한다 —
 * 그래야 손 빠르기를 흉내 내어 잴 수 있다(`scripts/duel.ts`). 여기서 나온 결말은
 * `clutch.ts`의 `resolveClutch`가 받아 다른 승부처와 **같은 길로** 기록에 얹는다.
 */
import type { Clutch } from "./clutch";
import { judge, type Batter, type Pitch, type PitchKind, type Swing } from "./derby";
import { startPitches } from "./pitches";
import { clamp, LEAGUE_AVG_ABILITY, type RNG } from "./rng";
import type { LevelTag, Player } from "./types";

/** 승부의 결말. 타자와 투수가 같은 말을 쓰고, 좋고 나쁨만 뒤집힌다 */
export type DuelEnd = "homer" | "big" | "double" | "single" | "walk" | "k" | "look" | "fly" | "ground";

export interface Count { balls: number; strikes: number }

/** 상대의 수준 — 고교 투수의 공과 1군 투수의 공이 같으면 안 된다 */
export function foeOf(where: "AS" | "INTL" | "PS" | "AM" | undefined, level?: LevelTag | null): number {
  if (where && where !== "AM") return 76;
  return level === "HS" ? 47 : level === "COLLEGE" ? 60 : level === "MINOR" ? 62 : LEAGUE_AVG_ABILITY;
}

const abil = (p: Player, k: string) => (p.abilities as unknown as Record<string, number>)[k] ?? 50;
/** 상대와 견준 내 능력(70 = 호각). 특수능력·컨디션·멘탈도 손맛에 실린다 */
function feel(p: Player, c: Clutch, foe: number) {
  const perk = Math.max(0, ...c.options.map((o) => o.perks?.[0]?.delta ?? 0));
  const add = 70 - foe + perk * 60 + (p.condition - 70) * 0.1 + (abil(p, "mental") - foe) * 0.08;
  return (k: string) => clamp(abil(p, k) + add, 25, 122);
}

/* ── 타석 ── */

/** 실전의 공은 더비의 공보다 맞히기 어렵다 — 조준점과 맞는 폭이 함께 준다 (보이는 크기가 맞는 크기다) */
export const meet = (contact: number) => contact * 0.78;

export function duelBatter(p: Player, c: Clutch, foe: number): Batter {
  const f = feel(p, c, foe);
  return { id: "duel", name: p.name, tag: "", power: f("power"), contact: meet(f("contact")), eye: f("eye"), lefty: p.bats !== "R" };
}

/** 존 밖으로 빠지는 공인가 (`Pitch`의 자리는 공이 들어오는 범위 기준이라 1.25쯤이 존의 끝이다) */
export const isBall = (p: Pick<Pitch, "x" | "y">) => Math.abs(p.x) > 1.3 || Math.abs(p.y) > 1.3;

/** 더비와 달리 투수도 이기려고 던진다 — 빠르고, 섞고, 존 밖으로도 뺀다 */
export function duelPitch(rng: RNG, n: number, { balls, strikes }: Count): Pitch {
  const kind = rng.weighted(["fast", "change", "curve"] as const, [n ? 5 : 8, 2.4, 2.4]);
  const out = rng.chance(balls === 3 ? 0.24 : strikes === 2 ? 0.46 : 0.34);
  let x = rng.float(-1, 1), y = rng.float(-1, 1);
  if (out) {
    const far = rng.float(1.65, 1.95) * (rng.chance(0.5) ? 1 : -1);
    if (rng.chance(0.5)) x = far; else y = Math.abs(far) * (rng.chance(0.7) ? 1 : -1);
  }
  const base = 1050 + rng.float(-50, 50);
  return { kind, flight: Math.round(base * (kind === "fast" ? 0.9 : kind === "change" ? 1.12 : 1.18)), windup: Math.round(rng.float(650, 1050)), x, y, gold: false };
}

/** 방망이를 냈다. 파울·헛스윙이 아니면 `play`에 결말이 실린다 */
export function duelSwing(b: Batter, off: number | null, aim: readonly [number, number], p: Pitch, rng: RNG): Swing & { play?: DuelEnd } {
  // 실전의 공은 더비의 공처럼 뻗지 않는다. 빠지는 공은 건드려도 힘이 안 실린다
  const reach = isBall(p) ? 26 : 0;
  const s = judge({ ...b, power: b.power * 0.75 - 28 }, off, [aim[0] + Math.sign(aim[0] || 1) * reach, aim[1]], rng);
  if (s.kind === "homer") return { ...s, play: s.perfect ? "big" : "homer" };
  if (s.kind !== "fly") return s;
  const roll = rng.next();
  const play: DuelEnd = s.perfect ? (roll < 0.62 ? "double" : "single")
    : s.dist >= 96 ? (roll < 0.22 ? "double" : roll < 0.52 ? "single" : "fly")
      : s.dist >= 78 ? (roll < 0.42 ? "single" : roll < 0.7 ? "fly" : "ground")
        : roll < 0.16 ? "single" : roll < 0.4 ? "fly" : "ground";
  return { ...s, play };
}

/* ── 마운드 ── */

export interface Arm { velocity: number; control: number; movement: number; breaking: number }
export function duelArm(p: Player, c: Clutch, foe: number): Arm {
  const f = feel(p, c, foe);
  return { velocity: f("velocity"), control: f("control"), movement: f("movement"), breaking: f("breaking") };
}

const SLOW = /체인지업|스플리터|포크/, BEND = /커브|슬라이더|스위퍼/;
export interface MyPitch { name: string; kind: PitchKind }
/** 내가 가진 공 — 이름은 선수의 것, 움직임은 셋 가운데 하나다 */
export const myPitches = (p: Player): MyPitch[] =>
  (p.pitches?.length ? p.pitches : startPitches(p)).map((name) => ({ name, kind: SLOW.test(name) ? "change" : BEND.test(name) ? "curve" : "fast" }));

/** 존의 끝이 ±1인 자리 */
export type Spot = readonly [number, number];
export interface Thrown { kind: PitchKind; name: string; at: Spot }
export type Call = "ball" | "strike" | "whiff" | "foul" | DuelEnd;
export interface PitchResult { at: Spot; call: Call; why: string }

/** 타자가 잘 치는 자리 — 존을 아홉으로 나눈 한 칸의 한가운데 */
export const hotSpot = (rng: RNG): Spot => [rng.pick([-0.67, 0, 0.67]), rng.pick([-0.67, 0, 0.67])];
/** 손에서 놓는 때가 딱 맞는 폭 (±ms) */
export const releaseOf = (control: number) => 45 + control * 0.35;
/** 공이 존을 스쳤는가 */
export const inZone = ([x, y]: Spot) => Math.max(Math.abs(x), Math.abs(y)) <= 1.1;

/**
 * 던진다. `off`는 놓은 때 − 맞는 때 — 빠르면 공이 뜨고 늦으면 처박힌다.
 * 타자는 **방금 본 공**을 기다린다. 같은 공을 같은 자리에 또 던지면 맞는다.
 */
export function throwPitch(arm: Arm, pick: MyPitch, target: Spot, off: number, hot: Spot, seen: readonly Thrown[], { strikes }: Count, rng: RNG): PitchResult {
  const slip = clamp((Math.abs(off) - releaseOf(arm.control)) / 240, 0, 1);
  const sd = clamp(0.3 - arm.control * 0.0019, 0.06, 0.3) * (1 + slip);
  const at: Spot = [target[0] + rng.normal() * sd, target[1] + rng.normal() * sd + Math.sign(off) * slip * 0.75];
  const e = Math.max(Math.abs(at[0]), Math.abs(at[1])), inside = inZone(at), edge = inside && e > 0.68, deep = Math.max(0, e - 1.1);
  const last = seen[seen.length - 1];
  const near = (s: Spot, r: number) => Math.hypot(at[0] - s[0], at[1] - s[1]) < r;
  const same = last ? (last.name === pick.name ? 0.5 : 0) + (near(last.at, 0.55) ? 0.5 : 0) : 0;
  const mix = last && (last.kind === "fast") !== (pick.kind === "fast") ? 1 : 0;
  const onHot = near(hot, 0.5) ? 1 : 0;
  const stuff = pick.kind === "fast" ? arm.velocity * 0.7 + arm.movement * 0.3
    : pick.kind === "curve" ? arm.breaking * 0.75 + arm.movement * 0.25 : arm.breaking * 0.6 + arm.movement * 0.4;
  const st = (stuff - 70) / 50, late = strikes === 2 ? 1 : 0;

  const swings = rng.chance(inside ? clamp(0.64 + late * 0.22 + onHot * 0.14 - (edge ? 0.08 : 0), 0, 0.96)
    : clamp(0.3 + late * 0.2 + (pick.kind === "fast" ? 0 : 0.1) + mix * 0.08 + st * 0.14 - deep * 0.95, 0.02, 0.75));
  if (!swings) return { at, call: inside ? "strike" : "ball", why: inside ? (edge ? "구석에 꽂혔다" : "지켜봤다") : slip > 0.25 ? (off < 0 ? "일찍 놓아 떴다" : "늦게 놓아 처박혔다") : "존을 벗어났다" };

  const touch = clamp(0.86 - st * 0.22 - mix * 0.1 + same * 0.12 + onHot * 0.08 - (edge ? 0.08 : 0) - (inside ? 0 : 0.26 + deep * 0.5) + slip * 0.12, 0.14, 0.97);
  if (!rng.chance(touch)) return { at, call: "whiff", why: mix ? "타이밍을 뺏었다" : inside ? "힘으로 눌렀다" : "유인구에 속았다" };
  if (rng.chance(0.42 + (edge ? 0.08 : 0))) return { at, call: "foul", why: "" };

  const mid = e < 0.36 ? 1 : 0;
  const hard = 0.53 + onHot * 0.17 + same * 0.14 + mid * 0.1 + slip * 0.2 - st * 0.17 - mix * 0.07 - (edge ? 0.08 : 0) - (inside ? 0 : 0.2) + rng.float(-0.28, 0.28);
  const why = onHot ? "노리던 자리로 갔다" : same >= 0.5 ? "같은 공을 기다렸다" : mid ? "한가운데로 몰렸다" : slip > 0.25 ? "손에서 빠졌다" : "잘 던졌지만 맞았다";
  if (hard > 0.8) return { at, call: hard > 0.95 ? "big" : "homer", why };
  if (hard > 0.68) return { at, call: "double", why };
  if (hard > 0.5) return { at, call: "single", why };
  return { at, call: rng.chance(at[1] > 0.15 ? 0.75 : 0.3) ? "ground" : "fly", why: "빗맞혔다" };
}

/** 볼카운트를 옮긴다. 승부가 끝났으면 결말을 함께 돌려준다 */
export function countUp(c: Count, call: Call): { count: Count; end: DuelEnd | null } {
  switch (call) {
    case "ball": return { count: { ...c, balls: c.balls + 1 }, end: c.balls === 3 ? "walk" : null };
    case "strike": return { count: { ...c, strikes: c.strikes + 1 }, end: c.strikes === 2 ? "look" : null };
    case "whiff": return { count: { ...c, strikes: c.strikes + 1 }, end: c.strikes === 2 ? "k" : null };
    case "foul": return { count: { ...c, strikes: Math.min(2, c.strikes + 1) }, end: null };
    default: return { count: c, end: call };
  }
}
