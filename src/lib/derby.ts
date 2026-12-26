/**
 * 홈런 더비 — 직접 치는 자리의 규칙.
 *
 * 화면(`components/derby.tsx`)은 공을 그리고 누른 시각만 넘긴다. 맞았는지,
 * 얼마나 갔는지는 전부 여기서 정한다 — 그래야 손 빠르기를 흉내 내어 잴 수 있다(`scripts/derby.ts`).
 *
 * 두 가지를 맞춘다 — **어디로**(조준점)와 **언제**(타이밍 고리).
 *
 * **키운 능력치가 손맛이 된다.** 컨택은 조준점 크기와 맞는 폭, 파워는 비거리, 선구는
 * 공이 올 자리를 언제부터 알아보는가를 정한다. 커리어 기록은 건드리지 않는다.
 */
import { styleOf } from "./player";
import { RNG } from "./rng";
import type { Player } from "./types";

export const BALLS = 10;

export interface Batter {
  /** 세이브 id. 연습생은 `guest-`로 시작한다 */
  id: string;
  name: string;
  /** 유형 이름 */
  tag: string;
  power: number; contact: number; eye: number;
  lefty: boolean;
}

/** 키우는 선수가 없어도 칠 수 있다 */
export const GUESTS: Batter[] = [
  { id: "guest-power", name: "거포 연습생", tag: "맞으면 넘어간다", power: 92, contact: 56, eye: 58, lefty: false },
  { id: "guest-contact", name: "교타자 연습생", tag: "잘 맞힌다", power: 66, contact: 92, eye: 78, lefty: true },
];

const abil = (p: Player, k: string) => (p.abilities as unknown as Record<string, number>)[k] ?? 50;
export const batterOf = (id: string, p: Player): Batter => ({
  id, name: p.name, tag: styleOf(p).name,
  power: abil(p, "power"), contact: abil(p, "contact"), eye: abil(p, "eye"),
  // 오른손 투수가 던지므로 양손 타자는 왼쪽에 선다
  lefty: p.bats !== "R",
});

/* ── 던지는 공 ── */
export type PitchKind = "fast" | "change" | "curve";
export const PITCH_NAME: Record<PitchKind, string> = { fast: "직구", change: "체인지업", curve: "커브" };
export interface Pitch {
  kind: PitchKind;
  /** 손을 떠나 방망이 앞까지 (ms) */
  flight: number;
  /** 와인드업 (ms) — 늘 같으면 박자로 외운다 */
  windup: number;
  /** 좌우 −1 ~ 1, 높낮이 −1 ~ 1 */
  x: number; y: number;
  /** 마지막 공 — 점수 두 배 */
  gold: boolean;
}

/** 뒤로 갈수록 빨라지고 섞인다. 첫 두 개는 눈을 맞추는 직구다 */
export function pitchAt(rng: RNG, i: number): Pitch {
  const kind: PitchKind = i < 2 ? "fast" : rng.weighted(["fast", "change", "curve"] as const, [5, 2 + i * 0.25, 1.5 + i * 0.25]);
  const base = 1260 - i * 34 + rng.float(-45, 45);
  return {
    kind,
    flight: Math.round(base * (kind === "fast" ? 0.9 : kind === "change" ? 1.12 : 1.18)),
    windup: Math.round(rng.float(650, 1050)),
    x: rng.float(-1, 1), y: rng.float(-1, 1),
    gold: i === BALLS - 1,
  };
}

/** 공이 온 거리 0~1. 체인지업은 직구처럼 나오다 앞에서 죽는다 */
export const travel = (kind: PitchKind, t: number) => (kind === "change" && t < 1 ? 1 - Math.pow(1 - t, 1.28) : t);
/** 공이 올 자리와 타이밍 고리가 보이기 시작하는 때 — 선구가 좋으면 일찍 보인다 */
export const ringFrom = (eye: number) => Math.max(0.05, Math.min(0.62, 0.8 - eye * 0.0068));

/* ── 판정 ── */
/** 스트라이크존의 반폭·반높이와 공이 들어오는 범위 (구장 그림의 눈금) */
export const ZONE_HALF = [70, 90] as const, BALL_HALF = [56, 74] as const;
/** 조준점의 반폭·반높이 — **보이는 크기가 맞는 크기다** */
export const sweetOf = (contact: number) => [48 + contact * 0.3, 44 + contact * 0.28] as const;
/** 딱 맞는 폭과 빗맞아도 닿는 폭 (±ms) */
export const windowOf = (contact: number) => ({ perfect: 40 + contact * 0.25, touch: 190 + contact * 0.5 });
/**
 * 화면에 그려지고 손가락이 전해지기까지 늦는 만큼 — 눈으로 딱 맞춰 눌러도
 * 기계는 늦었다고 센다. 빼 주지 않으면 "정확히 눌렀는데 헛스윙"이 된다. (실제로 겪음)
 */
export const LAG = 45;
/**
 * 그래도 남는 차이는 **그 사람의 버릇**(과 그 기기)이다 — 늘 조금 늦는 손은 다음 공부터 그만큼 봐준다.
 * 한 번 크게 놓친 것에 끌려가지 않도록 조금씩, 정해진 폭 안에서만 옮긴다.
 */
export const learn = (habit: number, off: number) =>
  Math.abs(off) > 220 ? habit : Math.max(-60, Math.min(90, habit + (off - habit) * 0.35));
/** 담장까지 — 가운데가 멀고 양 끝이 가깝다 */
export const fenceAt = (deg: number) => 100 + 18 * Math.cos((2 * deg * Math.PI) / 180);

export type HitKind = "homer" | "fly" | "foul" | "whiff" | "look";
export interface Swing {
  kind: HitKind;
  perfect: boolean;
  /** 미터. 안 맞았으면 0 */
  dist: number;
  /** 왼쪽이 −, 오른쪽이 + (도) */
  deg: number;
  /** 누른 때 − 맞는 때 (ms) */
  off: number;
  /** 무엇이 어긋났는가 — 다음 공에서 고칠 수 있게 말해 준다 */
  why: string;
}

/**
 * `off`가 null이면 방망이를 안 냈다. `aim`은 조준점 − 공 (구장 그림의 눈금).
 * 조준이 벗어나면 헛치고, 걸치면 약하게 맞는다.
 */
export function judge(b: Batter, off: number | null, aim: readonly [number, number], rng: RNG): Swing {
  const none = { perfect: false, dist: 0, deg: 0 };
  if (off === null) return { kind: "look", ...none, off: 0, why: "" };
  const w = windowOf(b.contact), miss = Math.abs(off), [rx, ry] = sweetOf(b.contact);
  const when = off < 0 ? "빨랐다" : "늦었다";
  const e = Math.hypot(aim[0] / rx, aim[1] / ry);
  const where = Math.abs(aim[1] / ry) >= Math.abs(aim[0] / rx) ? aim[1] > 0 ? "공 밑을 쳤다" : "공 위를 쳤다" : "옆으로 빗나갔다";
  if (miss > w.touch) return { kind: "whiff", ...none, off, why: when };
  // 공의 반지름만큼은 걸친다
  if (e > 1.3) return { kind: "whiff", ...none, off, why: where };
  const late = miss <= w.perfect ? 0 : (miss - w.perfect) / (w.touch - w.perfect);
  const wide = Math.max(0, (e - 0.45) / 0.85);
  const perfect = late === 0 && wide === 0;
  // 빠르면 당기고 늦으면 민다
  const pull = (off / w.touch) * 54 + rng.float(-7, 7);
  const deg = Math.round(b.lefty ? -pull : pull);
  const dist = Math.round((106 + b.power * 0.27 + (perfect ? 5 : 0)) * (1 - 0.34 * late) * (1 - 0.3 * wide) + rng.float(-7, 7));
  const why = late * 0.34 >= wide * 0.3 ? when : where;
  if (Math.abs(deg) > 45) return { kind: "foul", perfect: false, dist, deg, off, why: when };
  return { kind: dist >= fenceAt(deg) ? "homer" : "fly", perfect, dist, deg, off, why };
}

/* ── 점수 ── */
export const comboOf = (streak: number) => (streak >= 4 ? 2 : streak === 3 ? 1.5 : streak === 2 ? 1.2 : 1);
export interface Round { score: number; homers: number; longest: number; streak: number; bestStreak: number; balls: HitKind[] }
export const EMPTY_ROUND: Round = { score: 0, homers: 0, longest: 0, streak: 0, bestStreak: 0, balls: [] };

export function addSwing(r: Round, s: Swing, gold: boolean): Round & { gained: number } {
  const hr = s.kind === "homer", streak = hr ? r.streak + 1 : 0;
  const gained = hr ? Math.round(s.dist * comboOf(streak) * (gold ? 2 : 1)) : 0;
  return {
    score: r.score + gained, homers: r.homers + (hr ? 1 : 0), longest: hr ? Math.max(r.longest, s.dist) : r.longest,
    streak, bestStreak: Math.max(r.bestStreak, streak), balls: [...r.balls, s.kind], gained,
  };
}
