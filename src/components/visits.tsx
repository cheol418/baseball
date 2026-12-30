"use client";

import dynamic from "next/dynamic";
import Script from "next/script";
import { BEACON, ON_CLOUDFLARE } from "@/lib/host";

/**
 * 방문 통계 — 몇 명이 와서 어느 화면을 봤는지만 센다. 올린 곳의 것을 쓴다(`lib/host.ts`).
 *
 * Vercel의 통계는 Vercel 밖에서 스크립트가 없어 쉰다. Cloudflare에서는 토큰을 넣었을 때만 센다.
 * 토스 번들에는 넣지 않는다. `SITE`처럼 그 자리에서 직접 읽어야 번들에서 빠진다.
 * 무엇을 모으는지는 `/privacy/`에 적혀 있다. 바꾸면 거기도 고친다.
 */
const Analytics = process.env.NEXT_PUBLIC_TOSS === "1" || process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_HOST === "cloudflare"
  ? null
  : dynamic(() => import("@vercel/analytics/next").then((m) => m.Analytics), { ssr: false });

/** 주소 뒤의 선수 번호(`?id=`)는 보내지 않는다 */
const strip = <T extends { url: string }>(e: T): T => ({ ...e, url: e.url.split(/[?#]/)[0] });

export function Visits() {
  if (process.env.NEXT_PUBLIC_TOSS !== "1" && ON_CLOUDFLARE && BEACON) {
    return <Script src="https://static.cloudflareinsights.com/beacon.min.js" type="module" strategy="afterInteractive" data-cf-beacon={JSON.stringify({ token: BEACON })} />;
  }
  return Analytics ? <Analytics beforeSend={strip} /> : null;
}
