"use client";

/**
 * 홈런 더비 — 직접 치는 화면.
 *
 * 규칙은 `lib/derby.ts`가 정하고 여기는 공을 그린다. 움직이는 것(공·불꽃·스윙)은
 * React를 거치지 않고 한 프레임씩 직접 그린다 — 상태로 돌리면 싼 폰에서 박자가 밀린다.
 *
 * 좌표는 전부 **구장 그림(720×1127)의 눈금**으로 적는다. 화면 크기가 달라도
 * 공이 홈플레이트와 관중석에 떨어진다.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as Press, type RefObject } from "react";
import { Art } from "@/components/art";
import { ART } from "@/lib/artsize";
import { atBat, onMound, type ArtName, type BatPose, type Body, type ThrowPose } from "@/lib/art";
import {
  addSwing, BALLS, comboOf, EMPTY_ROUND, BALL_HALF, fenceAt, judge, LAG, learn, pitchAt, PITCH_NAME, ringFrom, sweetOf, travel, windowOf, ZONE_HALF,
  type Batter, type Pitch, type Round, type Swing,
} from "@/lib/derby";
import { Diamond } from "@/components/bases";
import { useBack } from "@/components/toss";
import { situationText, type Situation } from "@/lib/clutch";
import { countUp, duelPitch, duelSwing, isBall, type Call as Verdict, type Count, type DuelEnd, type Thrown } from "@/lib/duel";
import { RNG } from "@/lib/rng";
import type { ArmSlot } from "@/lib/types";
import { sfx, useBgm } from "@/lib/sound";

export const IMG_W = 720, IMG_H = 1127;
/**
 * 구장 그림의 폭 — 칸을 덮되, 폰보다 더 좁게 잘라 보여주지는 않는다.
 * 키 큰 PC 창에서 높이에만 맞추면 타석의 타자가 옆으로 잘려 나간다. 남는 위쪽은 `Ground`의 하늘이 채운다.
 */
export const FIELD_W = `max(100cqw, min(142cqw, calc(100cqh * ${IMG_W / IMG_H})))`;
/** 스트라이크존 한가운데 */
export const ZONE = [360, 872] as const;
/** 타자 — 포수 뒤에서 보면 우타자는 왼쪽 타석에서 **옆모습**이다. 오른 어깨가 이쪽, 얼굴은 투수를 봐서
 *  안 보이고 두 발은 앞뒤로 겹친다. 가슴이나 등이 다 보이면 다른 자리에서 본 그림이다 (실제로 겪음) */
export const FEET = 1090, BAT_X = 175;
/** 네 동작은 한 장에서 잘랐다 — 같은 배율로 놓고 [허리가 오는 가로 자리, 발을 띄우는 높이]만 맞춘다 */
const BAT_K = 0.7;
const POSES: Record<BatPose, readonly [number, number]> = { ready: [65, 0], load: [68, 0], hit: [122, 0], finish: [178, 0] };
/** 맞는 그림에서 방망이의 굵은 데가 오는 자리와 손의 자리 (우타자) */
const SWEET = [370, 840] as const, GRIP = [258, 814] as const;
/** 이보다 짧게 닿았다 떼면 '톡 치기' — 누른 순간에 휘두른 것으로 친다 */
export const TAP = 180;

/** 상대 투수의 원정 유니폼 */
export const AWAY = "#5b6675";

/** 이 사람이 늘 빠르거나 늦는 만큼 — 판을 새로 시작해도 이어진다 */
let habit = 0;

export interface Hand {
  /** 마우스 — 가리키는 자리가 곧 조준점이다 */
  move(x: number, y: number): void;
  /** 손가락 — 옮긴 만큼 조준점이 따라 움직인다 */
  nudge(dx: number, dy: number): void;
  down(at: number, touch: boolean): void; up(at: number): void;
  /** 전화가 오거나 화면 끝 쓸기로 끊긴 손가락. 뗀 것으로 치지 않는다 */
  drop(): void;
}
export const NOTHING: Hand = { move() {}, nudge() {}, down() {}, up() {}, drop() {} };
/** 손가락을 1만큼 옮기면 조준점이 움직이는 폭. 엄지를 크게 뻗지 않아도 존 끝에 닿는다 */
const DRAG = 1.2;

/**
 * 타석과 마운드가 같이 쓰는 손.
 *
 * 손가락은 **짚은 자리가 아니라 옮긴 만큼** 겨눈다. 짚은 자리에 조준점을 놓으니 손에 가려
 * 공도 조준점도 안 보였다 (실제로 겪음). 화면 아무 데나 대도 되므로 손을 존 밖에 둘 수 있다.
 */
export function useAim(canvas: RefObject<HTMLCanvasElement | null>, hand: RefObject<Hand>) {
  const was = useRef<{ id: number; x: number; y: number } | null>(null);
  const point = (e: Press) => {
    const b = canvas.current?.getBoundingClientRect();
    if (!b) return;
    if (e.pointerType === "mouse") return hand.current.move(((e.clientX - b.left) / b.width) * IMG_W, ((e.clientY - b.top) / b.height) * IMG_H);
    const w = was.current;
    if (!w || w.id !== e.pointerId) return;
    hand.current.nudge(((e.clientX - w.x) / b.width) * IMG_W * DRAG, ((e.clientY - w.y) / b.height) * IMG_H * DRAG);
    was.current = { id: w.id, x: e.clientX, y: e.clientY };
  };
  const off = (e: Press, cut: boolean) => {
    if (!e.isPrimary) return;
    point(e); was.current = null;
    if (cut) hand.current.drop(); else hand.current.up(performance.now());
  };
  return {
    onContextMenu: (e: { preventDefault(): void }) => e.preventDefault(),
    onPointerMove: point,
    onPointerDown: (e: Press) => {
      if (!e.isPrimary || e.button > 0) return;
      e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId);
      was.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      point(e); hand.current.down(performance.now(), e.pointerType !== "mouse");
    },
    onPointerUp: (e: Press) => off(e, false), onPointerCancel: (e: Press) => off(e, true),
  };
}
/** 손가락으로 하는 기기인가 — 안내가 "끌어서"와 "누르세요"로 갈린다 */
export const useFinger = () => useSyncExternalStore(() => () => {}, () => matchMedia("(pointer: coarse)").matches, () => false);
export interface Call { id: number; title: string; sub: string; tone: "epic" | "good" | "bad" | "plain" }
export const TONE = { epic: "#ffd34d", good: "#fff", bad: "#ff9c8a", plain: "#d5deea" };

/** 구장 그림 눈금으로 놓는 사람 */
export function Man({ name, color, x, feet, h, flip, wide = 1, hide }: {
  name: ArtName; color?: string; x: number; feet: number; h: number; flip?: boolean; wide?: number; hide?: boolean;
}) {
  const [w0, h0] = ART[name], w = (h * w0) / h0;
  return (
    <Art name={name} color={color} eager className="art-shadow" style={{
      position: "absolute", left: `${((x - w / 2) / IMG_W) * 100}%`, top: `${((feet - h) / IMG_H) * 100}%`,
      width: `${(w / IMG_W) * 100}%`, height: `${(h / IMG_H) * 100}%`,
      transform: `scaleX(${(flip ? -1 : 1) * wide})`, opacity: hide ? 0 : 1,
    }} />
  );
}

/**
 * 구장. 그림마다 홈플레이트와 마운드의 자리가 달라, 밤 구장에 맞춰 키우고 옮긴다 —
 * 안 그러면 투수가 잔디 위에 서고 존이 배터박스를 벗어난다. [배율, 위아래로 옮기는 폭]
 */
const FIELD: Partial<Record<ArtName, readonly [number, number]>> = { "bg-day": [1.36, -327], "bg-minor": [1.26, -188], "bg-school": [1.08, -5] };
export function Ground({ name }: { name: ArtName }) {
  const [k, dy] = FIELD[name] ?? [1, 0];
  return (
    <Art name={name} eager style={{ position: "absolute", inset: 0, overflow: "visible", transformOrigin: "50% 0", transform: `translateY(${(dy / IMG_H) * 100}%) scale(${k})` }}>
      {/* 그림 위로 이어지는 하늘 — 맨 위 한 뼘을 뒤집어 길게 늘인다. 더 쓰면 조명탑과 그물 기둥이 거꾸로 비친다 */}
      <span className="absolute inset-x-0" style={{ bottom: "99.9%", height: "50%", transform: "scaleY(-1)", background: `url(/art/${name}.webp) top / 100% 2800% no-repeat` }} />
    </Art>
  );
}

/** 타석에 선 네 동작 — 그림을 갈아 끼우면 디코딩하는 사이 사람이 사라지므로 다 깔아 두고 하나만 켠다 */
export function AtBat({ body, pose, color, lefty, wide = 1 }: { body: Body; pose: BatPose; color: string; lefty: boolean; wide?: number }) {
  return (Object.keys(POSES) as BatPose[]).map((k) => {
    const name = atBat(body, k), [w0, h0] = ART[name], [waist, up] = POSES[k];
    return <Man key={k} name={name} color={color} x={(lefty ? IMG_W - BAT_X : BAT_X) + (lefty ? -1 : 1) * (w0 / 2 - waist) * BAT_K} feet={FEET - up} h={h0 * BAT_K} flip={lefty} wide={wide} hide={pose !== k} />;
  });
}

/**
 * 마운드의 투수. 다섯 동작을 다 깔아 두고 하나만 켠다. 우투수로 그렸으니 좌투수는 뒤집는다.
 *
 * 예전에는 옆으로 선 그림과 다리를 든 그림 둘을 번갈아 켜기만 해서 **팔을 휘두르지 않고 공이 나왔다** (실제로 겪음).
 * 팔 각도마다 그림이 다르므로 공도 그 그림의 손에서 나와야 한다 — `handOf`가 놓는 그림에서 잰 자리를 준다.
 */
const THROW_K = 0.43, RUBBER = [360, 792] as const;
/** [축이 되는 가로 자리, 발이 판보다 내려오는 폭] — 자른 그림 안에서 잰 값 */
const MOUND: Partial<Record<ArtName, readonly [number, number]>> = {
  "throw-set": [86, 0], "throw-kick": [92, 0],
  "throw-over-cock": [116, 12], "throw-over-release": [92, 16], "throw-over-follow": [146, 16],
  "throw-tq-cock": [156, 12], "throw-tq-release": [140, 16], "throw-tq-follow": [146, 16],
  "throw-side-cock": [188, 12], "throw-side-release": [222, 16], "throw-side-follow": [144, 16],
  "throw-under-cock": [182, 12], "throw-under-release": [210, 16], "throw-under-follow": [147, 16],
};
/** 놓는 그림에서 공이 있는 자리 */
const GRIP_AT: Record<ArmSlot, readonly [number, number]> = { OVER: [60, 17], THREE_QUARTER: [15, 15], SIDE: [17, 112], UNDER: [23, 222] };
export const THROWS: readonly ThrowPose[] = ["set", "kick", "cock", "release", "follow"];
const thrower = (name: ArtName) => {
  const [w, h] = ART[name], [axis, drop] = MOUND[name] ?? [w / 2, 0];
  return { left: -axis * THROW_K, w: w * THROW_K, h: h * THROW_K, feet: RUBBER[1] + drop };
};
export function handOf(slot: ArmSlot, lefty: boolean): readonly [number, number] {
  const m = thrower(onMound(slot, "release")), [x, y] = GRIP_AT[slot], dx = m.left + x * THROW_K;
  return [RUBBER[0] + (lefty ? -dx : dx), m.feet - m.h + y * THROW_K];
}
export function Thrower({ slot, pose, color, lefty }: { slot: ArmSlot; pose: ThrowPose; color: string; lefty: boolean }) {
  return THROWS.map((k) => {
    const name = onMound(slot, k), m = thrower(name), dx = m.left + m.w / 2;
    return <Man key={k} name={name} color={color} x={RUBBER[0] + (lefty ? -dx : dx)} feet={m.feet} h={m.h} flip={lefty} hide={pose !== k} />;
  });
}
const SLOTS: readonly ArmSlot[] = ["OVER", "OVER", "THREE_QUARTER", "THREE_QUARTER", "THREE_QUARTER", "SIDE", "UNDER"];

export function drawZone(g: CanvasRenderingContext2D) {
  const [zx, zy] = [ZONE[0] - ZONE_HALF[0], ZONE[1] - ZONE_HALF[1]], zw = ZONE_HALF[0] * 2, zh = ZONE_HALF[1] * 2;
  g.fillStyle = "rgba(8,20,38,.2)"; g.fillRect(zx, zy, zw, zh);
  g.strokeStyle = "rgba(255,255,255,.28)"; g.lineWidth = 1.5; g.beginPath();
  for (let k = 1; k < 3; k++) { g.moveTo(zx + (zw * k) / 3, zy); g.lineTo(zx + (zw * k) / 3, zy + zh); g.moveTo(zx, zy + (zh * k) / 3); g.lineTo(zx + zw, zy + (zh * k) / 3); }
  g.stroke();
  g.strokeStyle = "rgba(255,255,255,.88)"; g.lineWidth = 3.5; g.strokeRect(zx, zy, zw, zh);
}

export function drawBall(g: CanvasRenderingContext2D, x: number, y: number, rad: number, gold = false) {
  g.fillStyle = gold ? "#ffd34d" : "#fff"; g.strokeStyle = "#17233a"; g.lineWidth = Math.max(1.5, rad * 0.13);
  g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); g.stroke();
  if (rad > 7) {
    g.strokeStyle = gold ? "#a4590c" : "#c8372d"; g.lineWidth = rad * 0.12;
    g.beginPath(); g.arc(x - rad * 1.05, y, rad * 0.75, -0.75, 0.75); g.stroke();
    g.beginPath(); g.arc(x + rad * 1.05, y, rad * 0.75, Math.PI - 0.75, Math.PI + 0.75); g.stroke();
  }
}

/** 승부처의 전광판 — 더비의 점수 대신 볼카운트를 건다 */
export function DuelBoard({ head, title, count, at, name, onQuit }: { head: string; title: string; count: Count; at: Situation; name: string; onQuit?: () => void }) {
  const dots = (label: string, n: number, of: number, c: string) => (
    <span className="flex items-center gap-1.5" aria-label={`${label} ${n}`}>
      <span className="num text-[15px] font-bold">{label}</span>
      {Array.from({ length: of }, (_, k) => <span key={k} className="h-[15px] w-[15px] rounded-full border-[1.5px] border-white/60" style={{ background: k < n ? c : "transparent" }} />)}
    </span>
  );
  return (
    <div className="top-board pointer-events-none relative z-10 px-3 pb-9 pt-2.5" style={{ background: "linear-gradient(rgba(4,12,24,.88) 55%, transparent)" }}>
      <div className="flex min-h-[34px] items-center gap-2">
        {/* 첫 공을 보고 나면 물릴 수 없다 — 불리해지면 나가 버리는 승부는 승부가 아니다 */}
        {onQuit ? <button type="button" onClick={onQuit} className="pointer-events-auto -ml-1 rounded-lg px-2.5 py-2 text-[12px] font-extrabold opacity-80">돌아가기</button> : <span className="w-[54px]" />}
        <span className="min-w-0 flex-1 truncate text-center text-[12px] font-bold opacity-80">{head}</span>
        <span className="w-[54px] truncate text-right text-[11.5px] font-bold opacity-80">{name}</span>
      </div>
      <div className="menu-title mt-0.5 text-center text-[20px] leading-tight">{title}</div>
      <div className="mt-2 flex items-center justify-center gap-[clamp(9px,3.4vw,18px)]">
        <span role="img" aria-label={situationText(at)}><Diamond on={at.on} size={40} /></span>
        {dots("B", count.balls, 3, "#6fd08c")}{dots("S", count.strikes, 2, "#ffd34d")}{dots("O", at.outs, 2, "#ff7a63")}
      </div>
    </div>
  );
}

/** 더비가 아니라 승부처의 한 타석일 때 */
export interface DuelBat {
  head: string; title: string; at: Situation; bg: ArtName;
  /** 여기서부터 잇는다. `n`이 0이고 `fresh`면 아직 첫 공 전이다 */
  from: { seed: number; n: number; count: Count; seen: Thrown[]; fresh: boolean };
  /** 공 하나가 정해졌다 */
  onPitch: (at: { n: number; count: Count; seen?: Thrown[]; end?: DuelEnd; deg?: number }) => void;
  onEnd: (e: DuelEnd, deg?: number) => void;
}
/** 공마다 제 주사위를 쓴다 — 다시 열어도 같은 공이 온다 */
export const diceOf = (seed: number, n: number) => new RNG((seed + n * 7919) >>> 0);
const HOW: Record<DuelEnd, readonly [string, Call["tone"]]> = {
  big: ["초대형 홈런!", "epic"], homer: ["홈런!", "epic"], double: ["2루타!", "epic"], single: ["안타!", "epic"], walk: ["볼넷", "good"],
  k: ["헛스윙 삼진", "bad"], look: ["루킹 삼진", "bad"], fly: ["뜬공 아웃", "bad"], ground: ["땅볼 아웃", "bad"],
};

export function DerbyPlay({ batter, body, wide, color, onDone, onQuit, duel }: {
  batter: Batter; body: Body; wide: number; color: string; onDone?: (r: Round) => void; onQuit: () => void; duel?: DuelBat;
}) {
  useBgm(duel ? null : "stage", 1);
  const world = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), meter = useRef<HTMLSpanElement>(null);
  const man = useRef<HTMLDivElement>(null);
  const hand = useRef<Hand>(NOTHING);
  const aiming = useAim(canvas, hand), finger = useFinger();
  const [round, setRound] = useState<Round>(EMPTY_ROUND);
  const [call, setCall] = useState<Call | null>(null);
  const [pitch, setPitch] = useState<Pitch | null>(null);
  /** 투수가 다리를 들었는가 · 공이 떠났는가 */
  const [pose, setPose] = useState<BatPose>("ready");
  const [count, setCount] = useState<Count>(duel?.from.count ?? { balls: 0, strikes: 0 });
  /** 첫 공이 손을 떠나기 전 */
  const [fresh, setFresh] = useState(duel?.from.fresh ?? true);
  const [act, setAct] = useState<"wait" | "wind" | "pitch" | "swing" | "fly">("wait");

  /** 상대 투수 — 만날 때마다 팔 각도가 다르다 */
  const [foe] = useState(() => {
    const d = duel ? diceOf(duel.from.seed, -1) : { next: Math.random };
    return { slot: SLOTS[Math.floor(d.next() * SLOTS.length)], lefty: d.next() < 0.3 };
  });
  const [arm, setArm] = useState<ThrowPose>("set");

  useEffect(() => {
    const HAND = handOf(foe.slot, foe.lefty);
    const cv = canvas.current!, g = cv.getContext("2d")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let rng = new RNG((Date.now() ^ (Math.random() * 1e9)) >>> 0);
    const ring = ringFrom(batter.eye), win = windowOf(batter.contact), [rx, ry] = sweetOf(batter.contact);
    const side = batter.lefty ? -1 : 1;
    /** 조준점 — `goal`은 손이 가리키는 곳, `aim`은 거기로 따라가는 점 */
    const goal: [number, number] = [ZONE[0], ZONE[1]], aim: [number, number] = [ZONE[0], ZONE[1]];
    let touchAt = -1, byHand = false, followed = false;
    let raf = 0, over = false, r: Round = EMPTY_ROUND, i = duel?.from.n ?? 0;
    let cnt: Count = duel?.from.count ?? { balls: 0, strikes: 0 }, end: DuelEnd | null = null;
    const deal = () => { if (!duel) return pitchAt(rng, i); rng = diceOf(duel.from.seed, i); return duelPitch(rng, i, cnt); };
    let p = deal();
    /** 지금 무엇을 하는 중인가 — `at`은 그 일이 시작된 시각 */
    let mode: "wait" | "wind" | "pitch" | "after" | "fly" | "rest" = "wait";
    let at = performance.now() + 1100, swungAt = -1, hit: (Swing & { play?: DuelEnd }) | null = null, missed: Swing | null = null, from: readonly [number, number] = ZONE, froze = 0, restFor = 900;
    const trail: [number, number, number][] = [];
    let sparks: { x: number; y: number; vx: number; vy: number; t: number; c: string }[] = [];
    let callId = 0;
    const say = (title: string, sub: string, tone: Call["tone"]) => setCall({ id: ++callId, title, sub, tone });

    /** 공이 지금 어디 있나. 멀리서는 천천히, 앞에서는 확 커진다 */
    const ballAt = (t: number): [number, number, number] => {
      const u = travel(p.kind, t), s = 1 / (1 + 3.4 * Math.max(-0.12, 1 - u)), s0 = 1 / 4.4;
      const f = (s - s0) / (1 - s0);
      const tx = ZONE[0] + p.x * BALL_HALF[0], ty = ZONE[1] + p.y * BALL_HALF[1];
      const bend = p.kind === "curve" ? Math.sin(Math.min(1, t) * Math.PI) : 0;
      return [HAND[0] + (tx - HAND[0]) * f + bend * 26, HAND[1] + (ty - HAND[1]) * f - bend * 62, 4 + 17 * f];
    };

    /** 승부처의 한 타석 — 점수 대신 볼카운트가 움직인다 */
    const verdict = (s: Swing & { play?: DuelEnd }): Verdict => s.play ?? (s.kind === "look" ? (isBall(p) ? "ball" : "strike") : s.kind === "foul" ? "foul" : "whiff");
    /** 이 공은 이제 물릴 수 없다 */
    const keep = (s: Swing & { play?: DuelEnd }) => {
      const u = countUp(cnt, verdict(s));
      duel?.onPitch({ n: i + 1, count: u.count, end: u.end ?? undefined, deg: s.play ? s.deg : undefined });
    };
    const settle = (s: Swing & { play?: DuelEnd }, now: number) => {
      const call = verdict(s);
      if (s.kind === "look") keep(s);
      ({ count: cnt, end } = countUp(cnt, call)); setCount(cnt);
      if (end) {
        const [title, tone] = HOW[end];
        say(title, s.play && end !== "ground" ? `${s.dist}m${tone === "bad" && s.why ? ` · ${s.why}` : ""}` : end === "k" || end === "ground" ? s.why : "", tone);
        sfx(end === "homer" || end === "big" ? "roar" : tone === "bad" ? "groan" : "cheer");
      } else if (call === "ball") say("볼", "잘 골랐다", "good");
      else if (call === "strike") say("스트라이크", "존에 들어온 공", "bad");
      else if (call === "foul") say("파울", s.why, "plain");
      else say("헛스윙", isBall(p) ? "빠지는 공이었다" : s.why, "bad");
      mode = "rest"; at = now; restFor = end ? 1400 : 850;
    };

    const finish = (s: Swing, now: number) => {
      if (duel) return settle(s, now);
      const next = addSwing(r, s, p.gold);
      r = next;
      setRound(next);
      if (s.kind === "homer") {
        const mult = comboOf(next.streak);
        say(p.gold ? "황금 홈런!" : s.dist >= 135 ? "초대형 홈런!" : "홈런!",
          `${s.dist}m · +${next.gained.toLocaleString()}점${mult > 1 ? ` · ${next.streak}연속 ×${mult}` : ""}`, "epic");
        sfx(s.dist >= 130 || p.gold || next.streak >= 3 ? "roar" : "cheer");
      } else if (s.kind === "fly") { say(s.dist > fenceAt(s.deg) - 8 ? "담장 앞에서 잡혔다" : "뜬공", `${s.dist}m · ${s.why}`, "plain"); sfx("groan"); }
      else if (s.kind === "foul") { say("파울", s.why, "plain"); }
      else if (s.kind === "whiff") { say("헛스윙", s.why, "bad"); sfx("groan", 0.12); }
      else say("지켜봤다", touchAt >= 0 ? "손을 떼면 휘두릅니다" : "더비에서는 휘둘러야 합니다", "bad");
      mode = "rest"; at = now; restFor = s.kind === "homer" ? 1250 : 850;
    };

    const swing = (when: number) => {
      if (mode !== "pitch" || swungAt >= 0) return;
      const raw = when - (at + p.flight) - LAG, off = raw - habit;
      // 공이 막 떠난 순간의 헛손질은 봐준다 — 화면을 넘기던 손가락이다
      if (when - at < 160) return;
      habit = learn(habit, raw);
      swungAt = when;
      const [bx, by] = ballAt(1);
      const s: Swing & { play?: DuelEnd } = (duel ? duelSwing(batter, off, [aim[0] - bx, aim[1] - by], p, rng) : judge(batter, off, [aim[0] - bx, aim[1] - by], rng));
      if (duel) keep(s);
      setAct("swing"); setPose("hit"); followed = false;
      if (s.kind === "whiff") { missed = s; return; }
      hit = s;
      from = [aim[0] + (bx - aim[0]) * 0.6, aim[1] + (by - aim[1]) * 0.6];
      mode = "fly"; froze = still ? 0 : s.perfect ? 130 : s.kind === "homer" ? 80 : 30; at = performance.now() + froze;
      sfx(s.kind === "homer" ? (s.perfect ? "homer" : "crack") : "dull");
      if (s.kind === "homer" || s.perfect) for (let k = 0; k < (s.perfect ? 26 : 14); k++) {
        const a = Math.random() * Math.PI * 2, v = 120 + Math.random() * 420;
        sparks.push({ x: from[0], y: from[1], vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, c: s.perfect ? "#ffd34d" : "#fff" });
      }
      if (s.perfect) say("정타!", "", "good"); else setCall(null);
      if (!still && world.current && s.kind !== "foul") {
        world.current.animate(s.perfect
          ? [{ transform: "translate(0,0)" }, { transform: "translate(-7px,5px)" }, { transform: "translate(6px,-5px)" }, { transform: "translate(-3px,2px)" }, { transform: "translate(0,0)" }]
          : [{ transform: "translate(0,0)" }, { transform: "translate(-3px,2px)" }, { transform: "translate(0,0)" }], { duration: s.perfect ? 260 : 140 });
      }
    };

    const clamp = (v: number, m: number, d: number) => Math.min(m + d, Math.max(m - d, v));
    hand.current = {
      move(x, y) { byHand = false; goal[0] = clamp(x, ZONE[0], ZONE_HALF[0] + 26); goal[1] = clamp(y, ZONE[1], ZONE_HALF[1] + 26); },
      // 존 끝에 닿은 뒤에 더 끌었어도, 되돌리면 그 자리에서 바로 따라온다
      nudge(dx, dy) { goal[0] = clamp(goal[0] + dx, ZONE[0], ZONE_HALF[0] + 26); goal[1] = clamp(goal[1] + dy, ZONE[1], ZONE_HALF[1] + 26); },
      down(when, touch) {
        // 손가락은 대고 있는 동안 겨누고 **떼는 순간** 휘두른다. 마우스는 이미 겨누고 있으니 누르면 휘두른다
        if (touch) { byHand = true; touchAt = when; return; }
        aim[0] = goal[0]; aim[1] = goal[1]; swing(when);
      },
      up(when) {
        if (touchAt < 0) return;
        const tap = when - touchAt < TAP;
        aim[0] = goal[0]; aim[1] = goal[1];
        swing(tap ? touchAt : when); touchAt = -1;
      },
      drop() { touchAt = -1; },
    };

    const nextBall = (now: number) => {
      i++;
      if (duel ? end : i >= BALLS) { over = true; if (duel) duel.onEnd(end!, hit?.play ? hit.deg : undefined); else onDone?.(r); return; }
      p = deal(); hit = null; missed = null; swungAt = -1; trail.length = 0; setPose("ready");
      // 손가락은 공마다 한가운데에서 시작한다. 마우스는 놓인 자리가 곧 조준점이라 그대로 둔다
      if (byHand) { goal[0] = ZONE[0]; goal[1] = ZONE[1]; }
      mode = "wait"; at = now + 380; setPitch(null); setAct("wait"); setCall(null);
    };

    let last = performance.now();
    const frame = (now: number) => {
      if (over) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      g.setTransform(cv.width / IMG_W, 0, 0, cv.height / IMG_H, 0, 0);
      g.clearRect(0, 0, IMG_W, IMG_H);

      if (swungAt < 0) {
        const k = 1 - Math.exp(-dt * 34);
        aim[0] += (goal[0] - aim[0]) * k; aim[1] += (goal[1] - aim[1]) * k;
      }
      // 타자도 노리는 쪽으로 몸을 기울인다
      if (man.current) {
        const dx = (aim[0] - ZONE[0]) / ZONE_HALF[0], dy = (aim[1] - ZONE[1]) / ZONE_HALF[1], load = mode === "pitch" && swungAt < 0 ? 1 : 0;
        // 맞는 순간에는 방망이가 조준점에 닿도록 몸째 따라간다
        const reach = swungAt >= 0 && !followed ? 1 : 0, sx = side > 0 ? SWEET[0] : IMG_W - SWEET[0];
        const mx = reach * (aim[0] - sx) * 0.6 / IMG_W * 100, my = reach * (aim[1] - SWEET[1]) * 0.62 / IMG_H * 100;
        man.current.style.transform = `translate(${dx * 1.3 - side * load * 0.6 + mx}%, ${dy * 0.7 + my}%) rotate(${dx * 2.2 - side * load}deg) scaleY(${1 - Math.max(0, dy) * 0.03})`;
      }
      // 스트라이크존과 조준점
      if (mode !== "fly" && mode !== "rest") {
        drawZone(g);
        if (swungAt < 0) {
          g.fillStyle = "rgba(255,211,77,.17)"; g.strokeStyle = "#ffd34d"; g.lineWidth = 4;
          g.beginPath(); g.ellipse(aim[0], aim[1], rx, ry, 0, 0, 7); g.fill(); g.stroke();
          g.lineWidth = 3; g.beginPath();
          g.moveTo(aim[0] - 9, aim[1]); g.lineTo(aim[0] + 9, aim[1]); g.moveTo(aim[0], aim[1] - 9); g.lineTo(aim[0], aim[1] + 9); g.stroke();
        }
      }
      // 다리를 들고, 놓기 직전에 팔을 젖히고, 놓은 뒤에는 숙인다
      if (mode === "wind") setArm(at + p.windup + (p.gold ? 500 : 0) - now < 230 ? (at + p.windup + (p.gold ? 500 : 0) - now < 60 ? "release" : "cock") : "kick");
      else if (mode === "wait") setArm("set");
      else setArm(mode === "pitch" && now - at < 60 ? "release" : "follow");
      if (mode === "wait" && now >= at) { mode = "wind"; at = now; setAct("wind"); setPitch(p); if (p.gold) { say("마지막 황금공", "넘기면 점수 두 배", "epic"); sfx("good"); } }
      if (mode === "wind" && now >= at + p.windup + (p.gold ? 500 : 0)) { mode = "pitch"; at = now; setFresh(false); if (duel && !i) duel.onPitch({ n: 0, count: cnt }); setAct("pitch"); setPose("load"); setCall(null); }
      if (mode === "pitch") {
        const t = (now - at) / p.flight, [x, y, rad] = ballAt(t);
        // 타이밍 고리 — 공에 딱 닿을 때가 맞는 때다
        if (t > ring && swungAt < 0 && t < 1.06) {
          const [zx, zy, zr] = ballAt(1), k = Math.max(0, 1 - t) / (1 - ring);
          const close = Math.abs(now - at - p.flight) <= win.touch * 0.6;
          g.globalAlpha = Math.min(1, (t - ring) * 6) * 0.95;
          g.lineWidth = close ? 7 : 4; g.strokeStyle = close ? "#ff5a3c" : "#fff";
          g.beginPath(); g.arc(zx, zy, zr + 4 + k * 96, 0, 7); g.stroke();
          g.globalAlpha *= 0.55; g.fillStyle = "#ff5a3c"; g.beginPath(); g.arc(zx, zy, zr, 0, 7); g.fill(); g.globalAlpha = 1;
        }
        trail.push([x, y, rad]); if (trail.length > 7) trail.shift();
        streaks(p.gold ? "255,211,77" : "255,255,255", 0.3);
        if (t < 1.16) ball(x, y, rad, p.gold);
        const held = touchAt >= 0 && now - touchAt < TAP;
        if (missed ? now >= Math.max(swungAt + 200, at + p.flight + 90) : !held && now >= at + p.flight + win.touch + LAG + 20) {
          sfx("mitt");
          finish(missed ?? judge(batter, null, [0, 0], rng), now);
        }
      }
      // 방망이가 지나간 자국 — 맞는 순간 멈췄다가 끝까지 돈다
      if (swungAt >= 0 && !followed) {
        const t = Math.max(0, now - swungAt - froze) / 110;
        if (t >= 1) { followed = true; setPose("finish"); }
        else {
          const X = (x: number) => (side > 0 ? x : IMG_W - x), ax = X(aim[0]);
          const hx = GRIP[0] + (ax - SWEET[0]) * 0.6, hy = GRIP[1] + (aim[1] - SWEET[1]) * 0.62;
          const base = Math.atan2(aim[1] - hy, ax - hx), len = Math.max(96, Math.hypot(aim[1] - hy, ax - hx) + 38);
          for (let k = 11; k > 0; k--) {
            const a0 = base + k * 0.15;
            g.fillStyle = `rgba(255,255,255,${0.34 * (1 - k / 12) * (1 - t)})`; g.beginPath();
            for (const [a, m] of [[a0, 1], [a0 + 0.16, 1], [a0 + 0.16, 0.45], [a0, 0.45]] as const) g.lineTo(X(hx + Math.cos(a) * len * m), hy + Math.sin(a) * len * m * 0.8);
            g.fill();
          }
        }
      }
      if (mode === "fly" && hit) {
        const T = hit.kind === "homer" ? 1650 : hit.kind === "foul" ? 700 : 1200;
        const u = Math.min(1, Math.max(0, now - at) / T);
        const over_ = hit.dist - fenceAt(hit.deg), foul = hit.kind === "foul", low = hit.play === "ground" || hit.play === "single";
        const lx = IMG_W / 2 + Math.sin((hit.deg * Math.PI) / 180) * (foul ? 560 : 430);
        // 넘어가면 관중석, 크게 넘어가면 조명탑 위, 못 넘으면 담장 앞 잔디
        const ly = hit.kind === "homer" ? Math.max(210, 590 - over_ * 10) : foul ? 560 : hit.play === "ground" ? 735 : 655 + Math.min(80, -over_ * 2.2);
        const f = 1 - Math.pow(1 - u, 1.9), arc = foul ? 300 : low ? (hit.play === "ground" ? 12 : 120) : hit.kind === "homer" ? 190 + hit.dist * 1.1 : 330;
        const x = from[0] + (lx - from[0]) * f, y = from[1] + (ly - from[1]) * f - Math.sin(Math.PI * Math.pow(u, 0.8)) * arc * (hit.kind === "homer" ? 1 - Math.max(0, over_ - 12) / 60 : 1);
        const rad = 20 - 14.5 * f;
        trail.push([x, y, rad]); if (trail.length > 16) trail.shift();
        streaks(p.gold || hit.perfect ? "255,211,77" : "255,255,255", 0.5);
        ball(x, y, rad, p.gold);
        if (u > 0.02 && mode === "fly") setActFly();
        if (meter.current) meter.current.textContent = foul || low ? "" : `${Math.round(hit.dist * f)}m`;
        if (u >= 1) {
          if (hit.kind === "homer") for (let k = 0; k < 46; k++) {
            const a = Math.random() * Math.PI * 2, v = 60 + Math.random() * 300;
            sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 90, t: 0, c: ["#ffd34d", "#ff8c5a", "#fff", "#7fd0ff"][k % 4] });
          }
          trail.length = 0;
          finish(hit, now);
        }
      }
      sparks = sparks.filter((s) => s.t < 0.95);
      for (const s of sparks) {
        s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 320 * dt; s.vx *= 0.985;
        g.globalAlpha = 1 - s.t / 0.95; g.fillStyle = s.c; g.beginPath(); g.arc(s.x, s.y, 5 * (1 - s.t * 0.6), 0, 7); g.fill();
      }
      g.globalAlpha = 1;
      if (mode === "rest" && now >= at + restFor) nextBall(now);
    };
    let flying = false;
    function setActFly() { if (!flying) { flying = true; setAct("fly"); setTimeout(() => { flying = false; }, 1700); } }
    function streaks(rgb: string, max: number) {
      trail.forEach(([x, y, rad], k) => { g.fillStyle = `rgba(${rgb},${(k / trail.length) * max})`; g.beginPath(); g.arc(x, y, rad * (0.45 + (0.5 * k) / trail.length), 0, 7); g.fill(); });
    }
    function ball(x: number, y: number, rad: number, gold: boolean) { drawBall(g, x, y, rad, gold); }
    // 다른 앱에 다녀온 사이 지나간 공은 다시 던진다
    const back = () => {
      last = performance.now();
      if (document.hidden) return;
      if (mode === "wait" || mode === "wind" || mode === "pitch") { swungAt = -1; trail.length = 0; missed = null; touchAt = -1; mode = "wait"; at = last + 700; setAct("wait"); setPose("ready"); setPitch(null); setCall(null); }
    };
    const key = (e: KeyboardEvent) => { if ((e.code === "Space" || e.code === "Enter") && !e.repeat) { e.preventDefault(); aim[0] = goal[0]; aim[1] = goal[1]; swing(performance.now()); } };
    document.addEventListener("visibilitychange", back); window.addEventListener("keydown", key);
    /** 검사용 — 공이 언제 맞는 자리에 오는가. 배포판에는 싣지 않는다 */
    if (process.env.NODE_ENV !== "production") (window as unknown as { __derby?: unknown }).__derby = () => ({ mode, due: at + p.flight, ball: i, kind: p.kind, round: r, out: isBall(p), count: cnt, end, spot: ballAt(1).slice(0, 2), aim: [...aim] });
    raf = requestAnimationFrame(frame);
    return () => { over = true; cancelAnimationFrame(raf); hand.current = NOTHING; document.removeEventListener("visibilitychange", back); window.removeEventListener("keydown", key); };
  }, [batter, color, onDone, duel, foe]);
  // 치르던 승부는 물릴 수 없다 — 그때 뒤로가기는 홈으로 간다 (다시 열면 잇는다)
  useBack(!duel || fresh ? onQuit : null);

  const n = round.balls.length;
  const swung = act === "swing" || act === "fly";
  const batX = batter.lefty ? IMG_W - BAT_X : BAT_X;
  return (
    <main className="screen screen-fixed overflow-hidden text-white" style={{ background: "#071528" }}>
      <div {...aiming} role="button" tabIndex={-1} aria-label="스윙" data-sfx="none"
        className="absolute inset-0 cursor-none select-none overflow-hidden" style={{ touchAction: "none", containerType: "size" }}>
        {/* 그림의 비율 그대로, 칸을 덮는 크기로 — 바닥(홈플레이트)을 기준으로 맞춘다 */}
        <div className="absolute bottom-0 left-1/2" style={{ width: FIELD_W, aspectRatio: `${IMG_W} / ${IMG_H}`, transform: "translateX(-50%)" }}>
          <div className="absolute inset-0 transition-transform duration-700 ease-out"
            style={{ transform: act === "fly" ? "scale(1.12)" : "none", transformOrigin: "50% 45%" }}>
            <div ref={world} className="absolute inset-0">
              <Ground name={duel?.bg ?? "bg-night"} />
              <Thrower slot={foe.slot} pose={arm} color={AWAY} lefty={foe.lefty} />
              <div ref={man} className="absolute inset-0" style={{ transformOrigin: `${(batX / IMG_W) * 100}% ${(FEET / IMG_H) * 100}%` }}>
                <AtBat body={body} pose={pose} color={color} lefty={batter.lefty} wide={wide} />
              </div>
              <canvas ref={canvas} className="absolute inset-0 h-full w-full" style={{ zIndex: 3 }} />
            </div>
          </div>
        </div>
      </div>

      {/* 전광판 */}
      {duel ? <DuelBoard head={duel.head} title={duel.title} count={count} at={duel.at} name={batter.name} onQuit={fresh ? onQuit : undefined} /> :
      <div className="top-board pointer-events-none relative z-10 px-3 pb-8 pt-2.5" style={{ background: "linear-gradient(rgba(4,12,24,.86) 45%, transparent)" }}>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onQuit} className="pointer-events-auto -ml-1 rounded-lg px-2.5 py-2 text-[12px] font-extrabold opacity-75">그만하기</button>
          <div className="flex flex-1 justify-center gap-[5px]" aria-label={`${BALLS}개 중 ${n}개`}>
            {Array.from({ length: BALLS }, (_, k) => {
              const b = round.balls[k], gold = k === BALLS - 1;
              return <span key={k} className="h-[13px] w-[13px] rounded-full border-[1.5px]" style={{
                borderColor: gold ? "#ffd34d" : "rgba(255,255,255,.7)", background: b === "homer" ? "#ffd34d" : b ? "rgba(255,255,255,.28)" : "transparent",
                boxShadow: k === n ? "0 0 0 3px rgba(255,255,255,.22)" : undefined }} />;
            })}
          </div>
          <span className="w-[58px] truncate text-right text-[11.5px] font-bold opacity-80">{batter.name}</span>
        </div>
        <div className="mt-1.5 grid grid-cols-3 items-end text-center">
          <div><div className="text-[10px] font-bold opacity-65">홈런</div><div className="num text-[24px] font-bold leading-none">{round.homers}</div></div>
          <div><div className="text-[10px] font-bold opacity-65">점수</div><div className="num text-[34px] font-bold leading-none" style={{ color: "#ffd34d" }}>{round.score.toLocaleString()}</div></div>
          <div><div className="text-[10px] font-bold opacity-65">최장</div><div className="num text-[24px] font-bold leading-none">{round.longest || "-"}<span className="text-[12px]">{round.longest ? "m" : ""}</span></div></div>
        </div>
        {round.streak >= 2 && (
          <div key={round.streak} className="pop mt-2 text-center"><span className="rounded-full px-3 py-1 text-[12px] font-black" style={{ background: "#c8372d" }}>{round.streak}연속 · 다음 홈런 ×{comboOf(round.streak + 1)}</span></div>
        )}
      </div>}

      {/* 판정 */}
      <div className="pointer-events-none absolute inset-x-0 z-10 text-center" style={{ top: "27%" }} aria-live="polite">
        {act === "fly" && !(call && call.sub) && <span ref={meter} className="num block text-[58px] font-bold leading-none" style={{ textShadow: "0 3px 0 rgba(0,0,0,.6), 0 0 18px rgba(0,0,0,.5)" }} />}
        {call && (
          <div key={call.id} className="pop" style={{ textShadow: "0 3px 0 rgba(0,0,0,.65), 0 0 18px rgba(0,0,0,.55)" }}>
            <div className="menu-title leading-tight" style={{ color: TONE[call.tone], fontSize: call.tone === "epic" ? 44 : 32 }}>{call.title}</div>
            {call.sub && <div className="mt-1.5"><span className="inline-block rounded-full bg-black/65 px-3.5 py-1 text-[14px] font-extrabold" style={{ textShadow: "none" }}>{call.sub}</span></div>}
          </div>
        )}
      </div>

      <div className="flex-1" />
      <div className="pointer-events-none relative z-10 px-4 pb-[max(14px,var(--sab,env(safe-area-inset-bottom)))] text-center">
        {pitch && batter.eye >= 70 && (act === "pitch" || act === "wind")
          ? <span className="rounded-full bg-black/60 px-3.5 py-1.5 text-[12.5px] font-extrabold">구종이 보인다 · {PITCH_NAME[pitch.kind]}</span>
          : !swung && (duel ? count.balls + count.strikes < 2 : n < 2) && (
            <span className="inline-block rounded-2xl bg-black/65 px-3.5 py-1.5 text-[12.5px] font-extrabold leading-relaxed">
              {finger ? <>아무 데나 대고 끌어 조준점을 빨간 점에 맞추세요<br />{duel ? "고리가 닿을 때 떼면 칩니다. 빠지는 공은 떼지 마세요" : "고리가 닿을 때 손을 떼면 칩니다"}</>
                : duel ? "고리가 닿을 때 치고, 존 밖으로 빠지면 참으세요" : "노란 조준점을 빨간 점에 맞추고, 고리가 닿을 때 치세요"}
            </span>
          )}
      </div>
    </main>
  );
}
