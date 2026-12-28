"use client";

import dynamic from "next/dynamic";

/**
 * 방문 통계 (Vercel Web Analytics) — 몇 명이 와서 어느 화면을 봤는지만 센다.
 *
 * Vercel 밖에서는 스크립트가 없어 조용히 쉰다 — **호스팅을 옮기면 통계도 갈아 끼운다.**
 * 토스 번들에는 넣지 않는다. `SITE`처럼 그 자리에서 직접 읽어야 번들에서 빠진다.
 * 무엇을 모으는지는 `/privacy/`에 적혀 있다. 바꾸면 거기도 고친다.
 */
const Analytics = process.env.NEXT_PUBLIC_TOSS === "1" || process.env.NODE_ENV !== "production"
  ? null
  : dynamic(() => import("@vercel/analytics/next").then((m) => m.Analytics), { ssr: false });

/** 주소 뒤의 선수 번호(`?id=`)는 보내지 않는다 */
const strip = <T extends { url: string }>(e: T): T => ({ ...e, url: e.url.split(/[?#]/)[0] });

export const Visits = () => (Analytics ? <Analytics beforeSend={strip} /> : null);
