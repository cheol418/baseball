"use client";

/**
 * 직접 승부의 화면 — 타자는 더비의 타석(`derby.tsx`)을 그대로 쓰고, 투수는 여기서 던진다.
 *
 * 카메라는 둘 다 포수 뒤다. 던질 자리를 겨누려면 존이 커야 하고,
 * 타석과 같은 자리에서 봐야 "저 투수가 이번엔 나"라는 것이 한눈에 읽힌다.
 * 규칙은 `lib/duel.ts`가 정하고 여기는 그리기만 한다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AtBat, AWAY, diceOf, drawBall, drawZone, DuelBoard, FIELD_W, Ground, handOf, IMG_H, IMG_W, NOTHING, TAP, Thrower, THROWS, TONE, useAim, useFinger, ZONE, DerbyPlay, type Call, type DuelBat, type Hand } from "@/components/derby";
import { useBack } from "@/components/toss";
import { atBat, bodyOf, onMound, type ArtName, type BatPose, type ThrowPose } from "@/lib/art";
import { situationOf, type Clutch } from "@/lib/clutch";
import { keepDuel, readDuel, type DuelKeep } from "@/lib/duelkeep";
import { LAG, learn, ZONE_HALF } from "@/lib/derby";
import { countUp, duelArm, duelBatter, hotSpot, myPitches, releaseOf, throwPitch, type Arm, type Count, type DuelEnd, type MyPitch, type PitchResult, type Spot, type Thrown } from "@/lib/duel";
import { sfx } from "@/lib/sound";
import type { Player } from "@/lib/types";

const HOW: Record<DuelEnd, readonly [string, Call["tone"]]> = {
  k: ["헛스윙 삼진!", "epic"], look: ["루킹 삼진!", "epic"], fly: ["뜬공 아웃", "epic"], ground: ["땅볼 아웃", "epic"],
  walk: ["볼넷", "bad"], single: ["안타를 맞았다", "bad"], double: ["장타를 맞았다", "bad"], homer: ["홈런을 맞았다", "bad"], big: ["큰 홈런을 맞았다", "bad"],
};
/** 맞은 공이 떨어지는 자리 [옆으로, 높이, 뜨는 정도] */
const LAND: Partial<Record<PitchResult["call"], readonly [number, number, number]>> = {
  foul: [560, 560, 300], ground: [150, 735, 12], fly: [130, 655, 330], single: [170, 670, 110], double: [270, 640, 150], homer: [200, 430, 300], big: [150, 260, 260],
};
/** 놓을 때를 알려 주는 원의 반지름 */
const RELEASE = 70;
/** 손가락이 이만큼도 안 움직이면 멈춘 것이다 · 이만큼 옮기면 다시 겨누는 것이다 (구장 그림의 눈금) */
const STILL = 10, REAIM = 26;
/** 이 사람이 늘 빠르거나 늦는 만큼 */
let habit = 0;

function MoundPlay({ p, arm, color, scene, onQuit }: { p: Player; arm: Arm; color: string; scene: DuelBat; onQuit: () => void }) {
  const world = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), hand = useRef<Hand>(NOTHING);
  const aiming = useAim(canvas, hand), finger = useFinger();
  const pitches = useMemo(() => myPitches(p), [p]);
  const [pick, setPick] = useState(0);
  const ball = useRef<MyPitch>(pitches[0]);
  const [count, setCount] = useState<Count>(scene.from.count);
  const [call, setCall] = useState<Call | null>(null);
  const [act, setAct] = useState<"ready" | "wind" | "throw">("ready");
  const [pose, setPose] = useState<BatPose>("ready");
  const slot = p.armSlot ?? "THREE_QUARTER", lefty = p.throws === "L";
  const [body, setBody] = useState<ThrowPose>("set");
  const [thrown, setThrown] = useState(scene.from.n);
  const { onEnd, onPitch, from } = scene;
  const [foe] = useState(() => { const d = diceOf(from.seed, -2); return { lefty: d.next() < 0.4, heavy: d.next() < 0.35 }; });

  useEffect(() => {
    const HAND = handOf(slot, lefty);
    const cv = canvas.current!, g = cv.getContext("2d")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let rng = diceOf(from.seed, from.n);
    const hot = hotSpot(diceOf(from.seed, -1)), win = releaseOf(arm.control), seen: Thrown[] = [...from.seen];
    const goal: [number, number] = [ZONE[0], ZONE[1]], aim: [number, number] = [ZONE[0], ZONE[1]];
    /** 손가락이 멈춘 자리 */
    const rested: [number, number] = [ZONE[0], ZONE[1]];
    let raf = 0, over = false, byHand = false, cnt: Count = from.count, end: DuelEnd | null = null;
    /** ready 겨눈다 · wind 누르고 있다 · fly 날아간다 · hit 맞았다 · rest 결과를 읽는다 */
    let mode: "ready" | "wind" | "fly" | "hit" | "rest" = "ready";
    let at = 0, held = -1, due = 950, flight = 640, restFor = 900, side = 1, swung = false;
    let res: PitchResult | null = null, sent: MyPitch = ball.current, mark: Spot | null = null;
    const trail: [number, number, number][] = [];
    let callId = 0;
    const say = (title: string, sub: string, tone: Call["tone"]) => setCall({ id: ++callId, title, sub, tone });
    const xy = ([x, y]: Spot): [number, number] => [ZONE[0] + x * ZONE_HALF[0], ZONE[1] + y * ZONE_HALF[1]];

    const ballAt = (t: number, spot: Spot): [number, number, number] => {
      const u = sent.kind === "change" && t < 1 ? 1 - Math.pow(1 - t, 1.28) : t;
      const s = 1 / (1 + 3.4 * Math.max(-0.12, 1 - u)), s0 = 1 / 4.4, f = (s - s0) / (1 - s0), [tx, ty] = xy(spot);
      const bend = sent.kind === "curve" ? Math.sin(Math.min(1, t) * Math.PI) : 0;
      return [HAND[0] + (tx - HAND[0]) * f + bend * 26, HAND[1] + (ty - HAND[1]) * f - bend * 62, 4 + 17 * f];
    };

    const release = (when: number) => {
      const raw = when - held - TAP - due - LAG, off = raw - habit;
      habit = learn(habit, raw);
      held = -1; sent = ball.current;
      const target: Spot = [(aim[0] - ZONE[0]) / ZONE_HALF[0], (aim[1] - ZONE[1]) / ZONE_HALF[1]];
      res = throwPitch(arm, sent, target, off, hot, seen, cnt, rng);
      seen.push({ kind: sent.kind, name: sent.name, at: res.at });
      const u = countUp(cnt, res.call);
      onPitch({ n: seen.length, count: u.count, seen: [...seen], end: u.end ?? undefined });
      flight = sent.kind === "fast" ? 640 - (arm.velocity - 70) * 2.2 : 850;
      mode = "fly"; at = performance.now(); swung = false; side = rng.chance(0.5) ? 1 : -1; trail.length = 0; mark = null;
      setAct("throw"); setPose("load"); setThrown((n) => n + 1);
      if (Math.abs(off) <= win) say("제대로 긁혔다", "", "good"); else setCall(null);
    };

    const m = (v: number, mid: number, d: number) => Math.min(mid + d, Math.max(mid - d, v));
    hand.current = {
      move(x, y) { byHand = false; goal[0] = m(x, ZONE[0], ZONE_HALF[0] + 44); goal[1] = m(y, ZONE[1], ZONE_HALF[1] + 44); },
      /*
       * 끄는 동안에는 던지지 않는다. **손이 멈춘 때부터** 고리가 좁혀 든다 — 한가운데에서 끌고 가야 하므로
       * 대자마자 고리가 돌면 겨누다가 끝난다. 막 돌기 시작했을 때 크게 옮기면 다시 겨누는 것으로 본다.
       */
      nudge(dx, dy) {
        goal[0] = m(goal[0] + dx, ZONE[0], ZONE_HALF[0] + 44); goal[1] = m(goal[1] + dy, ZONE[1], ZONE_HALF[1] + 44);
        if (held < 0) return;
        const now = performance.now(), far = Math.hypot(goal[0] - rested[0], goal[1] - rested[1]);
        if (mode === "wind" && far > REAIM && now - held - TAP < due * 0.5) { mode = "ready"; setAct("ready"); }
        if (mode === "ready" && far > STILL) { held = now; rested[0] = goal[0]; rested[1] = goal[1]; }
      },
      down(when, touch) { byHand = touch; if (mode === "ready") { held = when; rested[0] = goal[0]; rested[1] = goal[1]; } },
      up(when) {
        if (held < 0) return;
        // 고리가 돌기 전에 떼면 겨누기만 한 것이다. 조준점은 그 자리에 남는다
        if (mode === "wind") release(when); else held = -1;
      },
      drop() { if (mode === "wind") { mode = "ready"; setAct("ready"); } held = -1; },
    };

    const finish = (now: number) => {
      const r = res!;
      ({ count: cnt, end } = countUp(cnt, r.call)); setCount(cnt); mark = r.at;
      if (end) {
        const [title, tone] = HOW[end];
        say(title, r.why && end !== "walk" ? r.why : "", tone);
        sfx(tone === "epic" ? (end === "k" || end === "look" ? "roar" : "cheer") : "groan");
      } else if (r.call === "ball") say("볼", r.why, "bad");
      else if (r.call === "foul") say("파울", "", "plain");
      else say(r.call === "whiff" ? "헛스윙!" : "스트라이크!", r.why, "good");
      mode = "rest"; at = now; restFor = end ? 1400 : 900;
    };

    let last = performance.now();
    const frame = (now: number) => {
      if (over) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      g.setTransform(w / IMG_W, 0, 0, h / IMG_H, 0, 0); g.clearRect(0, 0, IMG_W, IMG_H);

      if (mode === "ready" && held >= 0 && now - held >= TAP) { mode = "wind"; due = rng.float(820, 1080); setAct("wind"); setCall(null); }
      // 고리가 좁혀 드는 동안 다리를 들었다가 팔을 젖힌다 — 몸의 박자가 곧 놓을 박자다
      if (mode === "ready") setBody("set");
      else if (mode === "wind") setBody(now - held - TAP > due * 0.62 ? "cock" : "kick");
      else setBody(mode === "fly" && now - at < 80 ? "release" : "follow");
      if (mode === "ready" || mode === "wind") {
        const k = 1 - Math.exp(-dt * 34);
        aim[0] += (goal[0] - aim[0]) * k; aim[1] += (goal[1] - aim[1]) * k;
      }
      if (mode !== "hit") {
        drawZone(g);
        // 타자가 노리는 자리와 방금 던진 자리 — 무엇을 피해야 하는지가 보여야 머리를 쓴다
        const [hx, hy] = xy(hot), cw = (ZONE_HALF[0] * 2) / 3, ch = (ZONE_HALF[1] * 2) / 3;
        g.fillStyle = "rgba(226,68,48,.42)"; g.fillRect(hx - cw / 2, hy - ch / 2, cw, ch);
        const before = mode === "rest" ? null : seen[seen.length - (mode === "fly" ? 2 : 1)];
        if (before) { const [x, y] = xy(before.at); g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 3; g.setLineDash([6, 6]); g.beginPath(); g.arc(x, y, 19, 0, 7); g.stroke(); g.setLineDash([]); }
      }
      if (mode === "ready" || mode === "wind") {
        g.strokeStyle = "#ffd34d"; g.fillStyle = "rgba(255,211,77,.2)"; g.lineWidth = 4;
        g.beginPath(); g.arc(aim[0], aim[1], 25, 0, 7); g.fill(); g.stroke();
        g.lineWidth = 3; g.beginPath(); g.moveTo(aim[0] - 9, aim[1]); g.lineTo(aim[0] + 9, aim[1]); g.moveTo(aim[0], aim[1] - 9); g.lineTo(aim[0], aim[1] + 9); g.stroke();
      }
      if (mode === "wind") {
        const t = (now - held - TAP) / due, close = Math.abs(now - held - TAP - due) <= win;
        g.strokeStyle = "#ffd34d"; g.lineWidth = close ? 9 : 5; g.beginPath(); g.arc(aim[0], aim[1], RELEASE, 0, 7); g.stroke();
        g.strokeStyle = close ? "#ff5a3c" : "#fff"; g.lineWidth = close ? 9 : 6;
        g.beginPath(); g.arc(aim[0], aim[1], Math.max(20, RELEASE + (1 - t) * 130), 0, 7); g.stroke();
        // 마냥 쥐고 있을 수는 없다
        if (now - held - TAP > due + 330) release(now);
      }
      if (mode === "fly" && res) {
        const t = (now - at) / flight, hits = res.call !== "ball" && res.call !== "strike";
        const [x, y, rad] = ballAt(t, res.at);
        trail.push([x, y, rad]); if (trail.length > 7) trail.shift();
        streaks(); drawBall(g, x, y, rad);
        if (hits && !swung && t >= 0.9) { swung = true; setPose("hit"); }
        if (t >= 1) {
          if (LAND[res.call]) {
            mode = "hit"; at = now; trail.length = 0; sfx(res.call === "homer" || res.call === "big" ? "homer" : res.call === "single" || res.call === "double" ? "crack" : "dull"); setCall(null);
            if (!still) world.current?.animate([{ transform: "translate(0,0)" }, { transform: "translate(-4px,3px)" }, { transform: "translate(0,0)" }], { duration: 150 });
          } else { sfx("mitt"); finish(now); }
        }
      }
      if (mode === "hit" && res) {
        const [dx, ly, arc] = LAND[res.call]!, u = Math.min(1, (now - at) / (res.call === "foul" ? 700 : 1150)), f = 1 - Math.pow(1 - u, 1.9), [x0, y0] = xy(res.at);
        const x = x0 + (IMG_W / 2 + dx * side - x0) * f, y = y0 + (ly - y0) * f - Math.sin(Math.PI * Math.pow(u, 0.8)) * arc;
        trail.push([x, y, 20 - 14.5 * f]); if (trail.length > 14) trail.shift();
        streaks(); drawBall(g, x, y, 20 - 14.5 * f);
        if (u > 0.12) setPose("finish");
        if (u >= 1) finish(now);
      }
      if (mode === "rest") {
        if (mark && !LAND[res!.call]) { const [x, y] = xy(mark); drawBall(g, x, y, 21); }
        if (swung && now > at + 60) setPose("finish");
        if (now >= at + restFor) {
          if (end) { over = true; onEnd(end); return; }
          mode = "ready"; held = -1; mark = null; if (byHand) { goal[0] = ZONE[0]; goal[1] = ZONE[1]; } rng = diceOf(from.seed, seen.length); setAct("ready"); setPose("ready"); setCall(null);
        }
      }
    };
    function streaks() {
      trail.forEach(([x, y, rad], k) => { g.fillStyle = `rgba(255,255,255,${(k / trail.length) * 0.32})`; g.beginPath(); g.arc(x, y, rad * (0.45 + (0.5 * k) / trail.length), 0, 7); g.fill(); });
    }
    // 다른 앱에 다녀오면 던지려던 공은 없던 일로 한다
    const back = () => { last = performance.now(); hand.current.drop(); };
    const space = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      e.preventDefault();
      if (e.type === "keydown") hand.current.down(performance.now(), false); else hand.current.up(performance.now());
    };
    document.addEventListener("visibilitychange", back); window.addEventListener("keydown", space); window.addEventListener("keyup", space);
    /** 검사용 — 배포판에는 싣지 않는다 */
    if (process.env.NODE_ENV !== "production") (window as unknown as { __mound?: unknown }).__mound = () => ({ mode, due: held + TAP + due, count: cnt, end, hot, res, aim: [...aim] });
    raf = requestAnimationFrame(frame);
    return () => {
      over = true; cancelAnimationFrame(raf); hand.current = NOTHING;
      document.removeEventListener("visibilitychange", back); window.removeEventListener("keydown", space); window.removeEventListener("keyup", space);
    };
  }, [arm, onEnd, onPitch, from, slot, lefty]);

  const quit = thrown || act !== "ready" ? undefined : onQuit;
  useBack(quit);
  return (
    <main className="screen screen-fixed overflow-hidden text-white" style={{ background: "#071528" }}>
      <div role="button" tabIndex={-1} aria-label="길게 눌러 던지기" data-sfx="none" {...aiming}
        className="absolute inset-0 select-none overflow-hidden" style={{ touchAction: "none", containerType: "size" }}>
        <div className="absolute bottom-0 left-1/2" style={{ width: FIELD_W, aspectRatio: `${IMG_W} / ${IMG_H}`, transform: "translateX(-50%)" }}>
          <div ref={world} className="absolute inset-0">
            <Ground name={scene.bg} />
            <Thrower slot={slot} pose={body} color={color} lefty={lefty} />
            <AtBat body={foe.heavy ? "heavy" : "mid"} pose={pose} color={AWAY} lefty={foe.lefty} />
            <canvas ref={canvas} className="absolute inset-0 h-full w-full" style={{ zIndex: 3 }} />
          </div>
        </div>
      </div>

      <DuelBoard head={scene.head} title={scene.title} count={count} at={scene.at} name={p.name} onQuit={quit} />
      <div className="pointer-events-none absolute inset-x-0 z-10 px-4 text-center" style={{ top: "27%" }} aria-live="polite">
        {call ? (
          <div key={call.id} className="pop" style={{ textShadow: "0 3px 0 rgba(0,0,0,.65), 0 0 18px rgba(0,0,0,.55)" }}>
            <div className="menu-title leading-tight" style={{ color: TONE[call.tone], fontSize: call.tone === "epic" ? 44 : 32 }}>{call.title}</div>
            {call.sub && <div className="mt-1.5"><span className="inline-block rounded-full bg-black/65 px-3.5 py-1 text-[14px] font-extrabold" style={{ textShadow: "none" }}>{call.sub}</span></div>}
          </div>
        ) : thrown < 2 && act !== "throw" && (
          <span className="inline-block rounded-2xl bg-black/65 px-3.5 py-2 text-[12.5px] font-extrabold leading-relaxed">
            {act === "wind" ? "흰 고리가 노란 원에 닿을 때 떼세요" : <>{finger ? "아무 데나 대고 끌어 던질 곳에서 멈추세요" : "던질 곳을 꾹 누르세요"}<br /><span className="font-bold opacity-80">빨간 칸은 타자가 잘 치는 자리입니다</span></>}
          </span>
        )}
      </div>
      <div className="flex-1" />
      <div className="relative z-10 flex gap-1.5 px-3 pb-[max(12px,var(--sab,env(safe-area-inset-bottom)))]" role="group" aria-label="던질 공">
        {pitches.map((x, k) => (
          <button key={x.name} type="button" aria-pressed={pick === k} disabled={act !== "ready"} onClick={() => { setPick(k); ball.current = x; }}
            className="min-w-0 flex-1 rounded-xl border-2 px-1 py-2.5 text-[12.5px] font-extrabold"
            style={pick === k ? { background: "#ffd34d", borderColor: "#ffd34d", color: "#0b1a2d" } : { background: "rgba(4,12,24,.78)", borderColor: "rgba(255,255,255,.45)" }}>
            {x.name}
          </button>
        ))}
      </div>
    </main>
  );
}

/** 승부처 카드에서 연다. 카드는 뒤에 그대로 살아 있다 — 중계가 처음부터 다시 돌지 않게 */
export function DuelOverlay({ clutch, keep, foe, p, color, bg, onEnd, onQuit }: {
  clutch: Clutch; /** 진행을 적어 둘 이름 (`duelKey`) */ keep: string; foe: number; p: Player; color: string; bg: ArtName; onEnd: (e: DuelEnd, deg?: number) => void; onQuit: () => void;
}) {
  // 화면이 다시 그려져도 승부는 처음 조건 그대로 간다
  const [bat] = useState(() => (p.kind === "HITTER" ? duelBatter(p, clutch, foe) : null));
  const [arm] = useState(() => duelArm(p, clutch, foe));
  const done = useRef(onEnd);
  useEffect(() => { done.current = onEnd; });
  const finish = useCallback((e: DuelEnd, deg?: number) => done.current(e, deg), []);
  const [was] = useState(() => readDuel(keep));
  const [from] = useState(() => ({ seed: was?.seed ?? Math.floor(Math.random() * 2 ** 31), n: was?.n ?? 0, count: was?.count ?? { balls: 0, strikes: 0 }, seen: was?.seen ?? [], fresh: !was }));
  const [at] = useState(() => situationOf(clutch));
  const onPitch = useCallback((x: Omit<DuelKeep, "key" | "seed" | "seen"> & { seen?: Thrown[] }) => keepDuel({ seen: [], ...x, key: keep, seed: from.seed }), [keep, from]);
  const scene = useMemo<DuelBat>(() => ({ head: clutch.eyebrow, title: clutch.title, at, bg, from, onPitch, onEnd: finish }), [clutch.eyebrow, clutch.title, at, bg, from, onPitch, finish]);
  // 마지막 공이 정해진 뒤에 화면을 닫았다 — 결말은 이미 났다
  const over = was?.end, deg = was?.deg;
  useEffect(() => { if (over) finish(over, deg); }, [over, deg, finish]);
  useEffect(() => {
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = was; };
  }, []);
  const body = bodyOf(p);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="직접 승부" className="fixed inset-0 z-[65] flex items-center justify-center" style={{ background: "#040b16" }}>
      <div className="relative w-full max-w-[460px] overflow-clip min-[520px]:rounded-[22px]">
        {over ? null : bat ? <DerbyPlay batter={bat} body={body} wide={body === "slim" ? 0.93 : 1} color={color} onQuit={onQuit} duel={scene} />
          : <MoundPlay p={p} arm={arm} color={color} scene={scene} onQuit={onQuit} />}
      </div>
    </div>, document.body);
}

/** 첫 공이 날아오는데 사람이 아직 안 서 있으면 안 된다 — 카드가 뜰 때 미리 받는다 */
export function useDuelArt(p: Player, on: boolean) {
  useEffect(() => {
    if (!on) return;
    const poses: BatPose[] = ["ready", "load", "hit", "finish"], pit = p.kind === "PITCHER";
    const names = [...poses.map((k) => atBat(pit ? "mid" : bodyOf(p), k)), ...(pit ? [...poses.map((k) => atBat("heavy", k)), ...THROWS.map((k) => onMound(p.armSlot ?? "THREE_QUARTER", k))] : ["throw-set", "throw-kick"])];
    for (const n of names) for (const x of [n, `${n}.m`]) new Image().src = `/art/${x}.webp`;
  }, [p, on]);
}
