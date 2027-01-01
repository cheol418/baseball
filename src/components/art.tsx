"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import {
  FACE, figureOf, portraitOf, faceOf, stageOf, sceneOf, type ArtName, type Pose, type Shot, sceneFit,
} from "@/lib/art";
import { ART } from "@/lib/artsize";
import type { Player } from "@/lib/types";

const url = (n: string) => `/art/${n}.webp`;

/**
 * 그림 한 장 + 구단색.
 *
 * 유니폼 자리는 회색으로 구워져 있다(`scripts/art.mjs`). 같은 모양의 마스크로
 * 구단색을 곱하면 주름과 음영이 그대로 살아난다 — 그림 한 장으로 열 구단을 입힌다.
 * `isolation`이 없으면 곱하기가 뒤 배경까지 물들인다.
 */
export function Art({ name, color, y = 0.5, className = "", style, eager, children }: {
  name: ArtName; color?: string;
  /** 넘치는 그림의 어느 높이를 보여줄지 (0 위 ~ 1 아래) */
  y?: number; className?: string; style?: CSSProperties; eager?: boolean;
  /** 그림과 함께 켜질 것 */
  children?: ReactNode;
}) {
  const pos = `50% ${y * 100}%`;
  /*
   * 마스크는 가벼워서 그림보다 먼저 도착한다. 그대로 두면 느린 망에서
   * 얼굴 없는 구단색 실루엣이 먼저 뜬다 — 그림과 색을 한 겹에 담아 함께 켠다. (실제로 겪음)
   * "받았다"로도 모자란다. 풀어서 그릴 수 있을 때(`decode`)까지 기다린다.
   */
  const [ready, setReady] = useState<string | null>(null);
  const on = ready === name;
  const show = (el: HTMLImageElement) => {
    const done = () => setReady(name);
    el.decode().then(done, done);
  };
  return (
    <span aria-hidden className={`block overflow-hidden ${className}`}
      style={{ position: "relative", isolation: "isolate", ...style }}>
      <span className="block" style={{ position: "absolute", inset: 0, opacity: on ? 1 : 0, transition: "opacity .18s" }}>
      {/* 정적 번들이라 next/image의 최적화가 없다 — 크기는 미리 구워 두었다 */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url(name)} alt="" draggable={false} loading={eager ? "eager" : "lazy"} decoding="async"
        onLoad={(e) => show(e.currentTarget)}
        // 이미 받아 둔 그림은 onLoad가 붙기 전에 끝나 있을 수 있다
        ref={(el) => { if (el?.complete && el.naturalWidth && !on) show(el); }}
        style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: pos, display: "block" }} />
      {color && ART[name][2] === 1 && (
        <span style={{
          position: "absolute", inset: 0, background: color, mixBlendMode: "multiply",
          maskImage: `url(${url(`${name}.m`)})`, WebkitMaskImage: `url(${url(`${name}.m`)})`,
          maskSize: "cover", WebkitMaskSize: "cover", maskPosition: pos, WebkitMaskPosition: pos,
          maskRepeat: "no-repeat", WebkitMaskRepeat: "no-repeat",
        }} />
      )}
      {children}
      </span>
    </span>
  );
}

/** 배경을 뺀 사람. 높이만 주면 비율은 알아서 맞는다 */
export function Figure({ name, color, h, className = "", style }: {
  name: ArtName; color?: string; h: number; className?: string; style?: CSSProperties;
}) {
  const [w0, h0] = ART[name];
  return (
    <Art name={name} color={color} className={className} eager
      style={{ height: h, width: Math.round((h * w0) / h0), aspectRatio: `${w0} / ${h0}`, flexShrink: 0, ...style }} />
  );
}

/** 얼굴을 가운데 둔 조각 — `zoom`은 그림 폭이 칸 폭의 몇 배인가 */
export function Crop({ name, color, w, h, zoom, cy = 0.5, className = "", style }: {
  name: ArtName; color?: string; w: number; h: number; zoom: number;
  /** 얼굴이 놓일 높이 (0~1) */
  cy?: number; className?: string; style?: CSSProperties;
}) {
  const [w0, h0] = ART[name];
  const [fx, fy] = FACE[name] ?? [0.5, 0.3];
  const W = w * zoom, H = (W * h0) / w0;
  const clampTo = (v: number, min: number) => Math.min(0, Math.max(min, v));
  return (
    <span aria-hidden className={`block overflow-hidden ${className}`} style={{ position: "relative", width: w, height: h, ...style }}>
      <Art name={name} color={color} eager style={{
        position: "absolute", width: W, height: H,
        left: clampTo(w / 2 - fx * W, w - W), top: clampTo(h * cy - fy * H, h - H),
      }} />
    </span>
  );
}

/** 목록에 쓰는 동그란 얼굴 */
export function Avatar({ name, color, size = 44, className = "" }: {
  name: ArtName; color?: string; size?: number; className?: string;
}) {
  const zoom = name.startsWith("face-slim") || name.endsWith("-stance") ? 3.6 : name.startsWith("face-") || name.startsWith("bye-") ? 2.9 : 1.7;
  return (
    <span className={`block shrink-0 overflow-hidden rounded-xl ${className}`}
      style={{ width: size, height: size, background: color ?? "var(--surface-2)" }}>
      <Crop name={name} color={color} w={size} h={size} zoom={zoom} />
    </span>
  );
}
export { faceOf };

/** 배경 위에 세울 사람 하나 */
export interface Actor { name: ArtName; color?: string; h: number; x?: number; bottom?: number; flip?: boolean }

/**
 * 장면이 다 보이는 칸 — 무슨 일이 벌어지는지가 들어오는 크기로 건다(`FRAME`).
 * 남는 양옆은 같은 그림을 흐리게 깔아 메운다.
 */
export function SceneArt({ name, color, h }: { name: ArtName; color?: string; /** 칸 높이 (CSS 길이) */ h: string }) {
  const fit = sceneFit(name, 0);
  const edge = "linear-gradient(90deg, transparent, #000 16px, #000 calc(100% - 16px), transparent)";
  return (
    <span aria-hidden className="absolute inset-0 block overflow-hidden">
      <Art name={name} color={color} eager y={0.45}
        style={{ position: "absolute", inset: -24, filter: "blur(16px) brightness(.72)" }} />
      <Art name={name} color={color} eager style={{
        position: "absolute", left: "50%", top: 0, width: `min(100%, calc(${h} / ${fit.most.toFixed(4)}))`,
        aspectRatio: `${ART[name][0]} / ${ART[name][1]}`, transform: `translate(-50%, ${(-fit.top * 100).toFixed(2)}%)`,
        maskImage: edge, WebkitMaskImage: edge,
      }} />
    </span>
  );
}

/**
 * 가로로 긴 그림 띠 — 장면 한 장이거나, 배경 위에 사람을 세운 것.
 * 글(`children`)은 아래쪽 어두운 띠 위에 얹는다.
 */
export function Banner({ scene: shot, p, bg, actors = [], color, h = 190, y, children, className = "", rounded = true }: {
  scene?: ArtName;
  /** 장면 속에 설 선수 — 체형에 맞는 그림을 고른다 */
  p?: Player;
  bg?: ArtName; actors?: Actor[]; color?: string; h?: number; y?: number;
  children?: ReactNode; className?: string; rounded?: boolean;
}) {
  const scene = shot && sceneOf(shot, p);
  // 키 작은 폰에서는 그림도 같이 줄어야 선택지가 밀려나지 않는다
  const tall = `min(${h}px, 36vh)`;
  return (
    <div className={`relative overflow-hidden text-white ${rounded ? "rounded-xl" : ""} ${className}`} style={{ background: "#0b1a2d", ...(scene ? { containerType: "inline-size" } : { height: h }) }}>
      {scene && <div className="frame-box" style={{ "--h": tall, "--most": sceneFit(scene, h).most.toFixed(4) } as CSSProperties} />}
      {scene ? <SceneArt name={scene} color={color} h={tall} /> : (
        <Art name={bg ?? "bg-day"} color={color} y={y ?? 0.5} eager style={{ position: "absolute", inset: 0 }} />
      )}
      {actors.map((a, i) => (
        <Figure key={i} name={a.name} color={a.color} h={a.h} className="art-shadow" style={{
          position: "absolute", bottom: a.bottom ?? -6, left: `${(a.x ?? 0.5) * 100}%`,
          transform: `translateX(-50%)${a.flip ? " scaleX(-1)" : ""}`,
        }} />
      ))}
      {children && (
        <div className="absolute inset-x-0 bottom-0 px-3.5 pb-3 pt-12"
          style={{ background: "linear-gradient(transparent, rgba(4,12,24,.86) 62%)" }}>
          {children}
        </div>
      )}
    </div>
  );
}

/** 통보에 맞는 그림 */
export function ShotBanner({ shot, p, color, h = 170, rounded = false, className, children }: {
  shot: Shot; p: Player; color?: string; h?: number; rounded?: boolean; className?: string; children?: ReactNode;
}) {
  if ("scene" in shot) return <Banner scene={shot.scene} p={p} color={color} h={h} rounded={rounded} className={className}>{children}</Banner>;
  return (
    <Banner bg={shot.bg} h={h} rounded={rounded} y={0.45} className={className}
      actors={[{ name: shot.who ?? figureOf(p, shot.pose ?? "ready"), color, h: shot.who ? h * 0.95 : h * 1.3, bottom: shot.who ? 0 : -h * 0.42 }]}>
      {children}
    </Banner>
  );
}

/** 무대 하나에 선 선수 — 시즌 화면의 띠로 쓴다 */
export function PlayerBanner({ p, bg, pose, color, h = 170, y = 0.5, children }: {
  p: Player; bg: ArtName; pose: Pose; color?: string; h?: number; y?: number; children?: ReactNode;
}) {
  return (
    <Banner bg={bg} h={h} y={y} className="mb-3" actors={[{ name: figureOf(p, pose), color, h: h * 1.25, x: 0.72, bottom: -h * 0.34 }]}>
      {children}
    </Banner>
  );
}

/**
 * 시즌 화면 머리의 선수.
 * 초상이 있으면 초상을, 없으면 구장에 전신을 세운다.
 */
export function HeroArt({ p, color }: { p: Player; color: string }) {
  const face = portraitOf(p);
  const fade = "linear-gradient(90deg, transparent, #000 38%)";
  return (
    <>
    <span aria-hidden className="pointer-events-none absolute inset-y-0 block w-[250px] overflow-hidden"
      // 좁은 폰에서는 오른쪽으로 비켜선다 — 이름이 얼굴을 덮는다
      style={{ right: "min(0px, calc((100vw - 410px) * .6))", maskImage: fade, WebkitMaskImage: fade }}>
      {face ? (
        <Crop name={face} color={color} w={250} h={260} zoom={face.includes("slim") ? 1.65 : 1.35} cy={0.3} />
      ) : (
        <>
          <Art name={stageOf(p.age) === "rookie" ? "bg-day" : "bg-night"} y={0.35} eager style={{ position: "absolute", inset: 0 }} />
          <Figure name={figureOf(p, "ready")} color={color} h={390} className="art-shadow"
            style={{ position: "absolute", top: 6, left: 62 }} />
        </>
      )}
    </span>
    {/* 이름과 기록이 유니폼 위에 얹히므로 아래쪽을 눌러 준다 */}
    <span aria-hidden className="pointer-events-none absolute inset-0"
      style={{ background: "linear-gradient(180deg, transparent 34%, rgba(4,12,24,.62) 66%, rgba(4,12,24,.78))" }} />
    </>
  );
}
