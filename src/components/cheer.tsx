"use client";

import type { CSSProperties } from "react";
import { ShotBanner } from "@/components/art";
import { useBack } from "@/components/toss";
import { useSfxOnce } from "@/lib/sound";
import type { Notice, Player } from "@/lib/types";

/**
 * 종이 꽃가루. 흩어지는 자리는 순번에서 나온다 — 렌더 중에 난수를 쓰면
 * 다시 그릴 때마다 조각이 튀고, 서버가 그린 것과도 달라진다.
 */
const BITS = Array.from({ length: 40 }, (_, i) => {
  const angle = i * 2.39996, far = 90 + ((i * 53) % 120);
  return {
    "--x": `${Math.round(Math.cos(angle) * far)}px`, "--y": `${Math.round(Math.sin(angle) * far * 0.8 - 90)}px`,
    "--r": `${(i * 137) % 720 - 360}deg`, animationDelay: `${(i % 5) * 45}ms`,
    width: i % 3 ? 5 : 8, height: i % 3 ? 11 : 6,
  } as CSSProperties;
});

/** 그해에 이룬 것을 한 장에 — 통산 이정표 · 대기록 · 특수능력 · 새 구종 */
export function CheerOverlay({ notice, p, color, soundKey, onClose }: {
  notice: Notice; p: Player; color: string; soundKey: string; onClose: () => void;
}) {
  useSfxOnce(soundKey, () => [["epic"]]);
  useBack(onClose);
  const list = notice.cheers ?? [];
  const many = list.length > 3;
  const inks = [color, "#e0b64a", "#ffffff", "#7fa8e0"];
  return (
    <div className="fit fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-5 backdrop-blur-[3px]" onClick={onClose}>
      <div className="relative w-full max-w-[420px]" onClick={(e) => e.stopPropagation()}>
        <div role="dialog" aria-label={notice.title}
          className="pop flex max-h-[92dvh] flex-col overflow-hidden rounded-2xl bg-[var(--surface)] shadow-2xl">
          {/* 이룬 것이 많은 해에는 그림을 낮춘다 — 목록이 먼저다 */}
          <div className="shrink-0">
            <ShotBanner shot={{ bg: "bg-night", pose: "joy" }} p={p} color={color} h={many ? 120 : 200} />
          </div>
          <div className="shrink-0 px-6 pt-4 text-center">
            <div className="text-[9.5px] font-black uppercase tracking-[0.2em] text-[var(--ink-3)]">{notice.eyebrow}</div>
            <div className="mt-0.5 text-[20px] font-black text-[var(--gold)]">{notice.icon} {notice.title}</div>
          </div>
          {/* 막대는 숨긴다(올라오는 동안 한 줄짜리에도 떴다). 더 있다는 것은 아래가 흐려지는 것으로 말한다 */}
          <ul className={`no-bar flex min-h-0 flex-col overflow-y-auto px-5 pt-3 ${many ? "gap-1.5 pb-5" : "gap-2 pb-1"}`}
            style={many ? { maskImage: "linear-gradient(#000 calc(100% - 26px), transparent)" } : undefined}>
            {list.map((c, i) => (
              <li key={i} className={`cheer-in flex shrink-0 items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] px-3.5 ${many ? "py-2" : "py-3"}`}
                style={{ animationDelay: `${180 + i * 160}ms` }}>
                <span className="shrink-0 text-[24px] leading-none">{c.icon}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[15.5px] font-black leading-tight text-[var(--brand-2)]">
                    {c.num && <span className="num mr-1 text-[25px] leading-none">{c.num}</span>}{c.title}
                  </div>
                  {c.sub && <div className="mt-1 text-[11.5px] leading-snug text-[var(--ink-2)]">{c.sub}</div>}
                </div>
              </li>
            ))}
          </ul>
          <div className="shrink-0 px-5 pb-4 pt-3">
            <button onClick={onClose} className="btn btn-primary w-full py-2.5 text-[13px]">확인</button>
          </div>
        </div>
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-[110px]">
          {BITS.map((s, i) => <i key={i} className="confetti" style={{ ...s, background: inks[i % inks.length] }} />)}
        </div>
      </div>
    </div>
  );
}
