"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useBack } from "@/components/toss";
import { setSound, setVolume, sfx, soundNow, startSound, useBgm, useSound } from "@/lib/sound";
import type { BgmName } from "@/lib/soundlist";

/** 앱 뿌리에 한 번 — 첫 터치를 기다린다 */
export function SoundRoot() {
  useEffect(() => {
    (window as unknown as { __sound?: unknown }).__sound = soundNow;
    return startSound();
  }, []);
  return null;
}

/** 그려져 있는 동안 이 곡 — 서버 컴포넌트에서도 쓸 수 있게 따로 둔다 */
export function Bgm({ name, weight }: { name: BgmName; weight?: number }) {
  useBgm(name, weight);
  return null;
}

const ROWS = [
  { key: "bgm" as const, label: "배경음", icon: <path d="M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-2.5-2.5H9M19 16a2.5 2.5 0 1 1-2.5-2.5H19" /> },
  { key: "sfx" as const, label: "효과음", icon: <path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3" /> },
];

/** 배경음과 효과음의 크기를 따로 민다. 앞의 그림을 누르면 그것만 끄고 켠다 */
function Sliders() {
  const pref = useSound();
  return ROWS.map(({ key, label, icon }) => {
    const on = pref[key], v = on ? Math.round(pref[`${key}Vol`] * 100) : 0;
    const hear = () => { if (key === "sfx") sfx("crack"); };
    return (
      <div key={key} className="flex items-center gap-1.5">
        <button type="button" data-sfx="none" aria-pressed={on} aria-label={`${label} ${on ? "끄기" : "켜기"}`}
          onClick={() => { setSound({ ...pref, [key]: !on }); if (!on) hear(); }}
          className="flex h-11 shrink-0 items-center gap-2 pr-1 text-[13px] font-extrabold" style={{ opacity: on ? 1 : 0.5 }}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            {icon}{!on && <path d="M3 3l18 18" />}
          </svg>
          {label}
        </button>
        <input type="range" min={0} max={100} step={5} value={v} aria-label={`${label} 크기`}
          onChange={(e) => setVolume(key, Number(e.target.value) / 100)} onPointerUp={hear} onKeyUp={hear}
          className="vol h-11 min-w-0 flex-1" style={{ "--v": `${v}%` } as CSSProperties} />
        <span className="num w-[42px] shrink-0 text-right text-[13px] font-semibold">{v}%</span>
      </div>
    );
  });
}

/** 어느 화면에서나 스피커를 누르면 막대 둘이 펼쳐진다 */
export function SoundButton({ className = "" }: { className?: string }) {
  const { bgm, sfx } = useSound();
  const on = bgm || sfx;
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useBack(open ? () => setOpen(false) : null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("pointerdown", out); window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("pointerdown", out); window.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div ref={box} className={`relative shrink-0 rounded-full ${className}`}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label="소리 크기"
        className={`flex h-9 w-9 items-center justify-center rounded-full transition ${on ? "opacity-90" : "opacity-55"} hover:opacity-100`}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
          {on ? <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" /> : <path d="m16 9.5 5 5M21 9.5l-5 5" />}
        </svg>
      </button>
      {open && (
        <div role="group" aria-label="소리 크기" className="sound-pop rise absolute right-0 top-[calc(100%+6px)] z-50 w-[272px] rounded-2xl px-3.5 py-1.5 text-white shadow-xl"
          style={{ background: "#10253f", border: "1px solid rgba(255,255,255,.16)" }}>
          <Sliders />
        </div>
      )}
    </div>
  );
}

/** 더보기의 소리 설정 — 스피커 단추와 같은 막대 */
export function SoundPanel() {
  return <div className="card px-4 py-1.5"><Sliders /></div>;
}
