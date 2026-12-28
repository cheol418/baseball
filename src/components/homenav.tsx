"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Bgm } from "@/components/sound";

/**
 * 바깥 화면(홈·선수단·전당·도감·더보기)의 아래 메뉴.
 *
 * 예전 홈은 이 다섯을 한 화면에 세로로 쌓아, 켤 때마다 게임이 아니라
 * 문서를 훑는 느낌이었다. 홈은 "시작"만 하고 나머지는 자리를 나눈다.
 */
export type HomeTab = "home" | "players" | "hall" | "codex" | "more";

export function NavIcon({ d, children }: { d?: string; children?: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.9"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden>{d && <path d={d} />}{children}</svg>
  );
}

const TABS: { id: HomeTab; href: string; label: string; icon: ReactNode }[] = [
  // 홈 플레이트
  { id: "home", href: "/", label: "홈", icon: <NavIcon d="M5 4h14v8l-7 8-7-8z" /> },
  // 유니폼
  { id: "players", href: "/players", label: "선수단", icon: <NavIcon d="M8 4 3 7l2 5 2-1v9h10v-9l2 1 2-5-5-3-4 4zM12 8v12" /> },
  // 트로피
  { id: "hall", href: "/hall", label: "명예의 전당", icon: <NavIcon d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 4 3.3 4.4M17 6h3c0 3-1 4-3.3 4.4M12 14v4M8 20h8" /> },
  // 카드 묶음
  { id: "codex", href: "/codex", label: "도감", icon: <NavIcon><rect x="4" y="6" width="11" height="14" rx="1.5" /><path d="M8 3h10a2 2 0 0 1 2 2v12" /></NavIcon> },
  { id: "more", href: "/more", label: "더보기", icon: <NavIcon d="M5 7h14M5 12h14M5 17h14" /> },
];

/** 아래 메뉴 막대 — 바깥 화면은 주소로, 경기 안에서는 단추로 움직인다 */
export function BottomBar({ items }: {
  items: { id: string; label: string; icon: ReactNode; on: boolean; href?: string; onClick?: () => void }[];
}) {
  return (
    <nav className="sticky bottom-0 z-30 grid border-t border-white/12 bg-[#071528]/95 backdrop-blur"
      style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)`, paddingBottom: "var(--sab, env(safe-area-inset-bottom))" }}>
      {items.map((t) => {
        const cls = `flex flex-col items-center gap-1 border-t-[3px] pb-2.5 pt-2 text-[10.5px] font-extrabold transition ${
          t.on ? "border-[var(--danger)] bg-white/8 text-white" : "border-transparent text-white/50 hover:text-white/80"}`;
        const current = t.on ? "page" as const : undefined;
        return t.href
          ? <Link key={t.id} href={t.href} aria-current={current} className={cls}>{t.icon}{t.label}</Link>
          : <button key={t.id} type="button" onClick={t.onClick} aria-current={current} className={cls}>{t.icon}{t.label}</button>;
      })}
    </nav>
  );
}

export function HomeNav({ current }: { current: HomeTab }) {
  return <><Bgm name="title" /><BottomBar items={TABS.map((t) => ({ ...t, on: t.id === current }))} /></>;
}
