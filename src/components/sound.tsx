"use client";

import { useEffect } from "react";
import { setSound, sfx, soundNow, startSound, toggleSound, useBgm, useSound } from "@/lib/sound";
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

/** 어느 화면에서나 한 번에 끄고 켜는 스피커 */
export function SoundButton({ className = "" }: { className?: string }) {
  const { bgm, sfx } = useSound();
  const on = bgm || sfx;
  return (
    <button type="button" onClick={toggleSound} data-sfx="none" aria-pressed={on} aria-label={on ? "소리 끄기" : "소리 켜기"}
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition ${on ? "opacity-90" : "opacity-55"} hover:opacity-100 ${className}`}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
        {on ? <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" /> : <path d="m16 9.5 5 5M21 9.5l-5 5" />}
      </svg>
    </button>
  );
}

/** 더보기의 소리 설정 — 음악과 효과음을 따로 끈다 */
export function SoundPanel() {
  const pref = useSound();
  const rows = [
    { key: "bgm" as const, label: "배경음악", desc: "화면마다 다른 여섯 곡이 흐릅니다." },
    { key: "sfx" as const, label: "효과음", desc: "타구음, 미트 소리, 관중의 함성." },
  ];
  return (
    <div className="card divide-y divide-[var(--line)] px-4">
      {rows.map(({ key, label, desc }) => {
        const on = pref[key];
        return (
          <button key={key} type="button" role="switch" aria-checked={on} data-sfx="none"
            onClick={() => { setSound({ bgm: pref.bgm, sfx: pref.sfx, [key]: !on }); if (key === "sfx" && !on) sfx("crack"); }}
            className="flex w-full items-center gap-3 py-3 text-left">
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-extrabold">{label}</span>
              <span className="mt-0.5 block text-[11px] text-[var(--ink-3)]">{desc}</span>
            </span>
            <span aria-hidden className="relative h-[26px] w-[46px] shrink-0 rounded-full transition" style={{ background: on ? "var(--brand)" : "var(--line)" }}>
              <span className="absolute top-[3px] h-5 w-5 rounded-full bg-white shadow transition-all" style={{ left: on ? 23 : 3 }} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
