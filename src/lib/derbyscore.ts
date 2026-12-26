"use client";

/** 홈런 더비 순위 — 이 기기의 상위 다섯. 커리어 세이브와 따로 산다 */
import { useSyncExternalStore } from "react";
import type { Batter, Round } from "./derby";

const KEY = "slb:derby";
const KEEP = 5;
export interface DerbyRecord { name: string; batter: string; score: number; homers: number; longest: number; at: number }
const NONE: DerbyRecord[] = [];
const listeners = new Set<() => void>();
let raw: string | null = null, list: DerbyRecord[] = NONE;

export function readDerby(): DerbyRecord[] {
  let now: string | null;
  try { now = localStorage.getItem(KEY); } catch { return list; }
  if (now !== raw) {
    raw = now;
    try {
      const v = JSON.parse(now ?? "[]");
      list = Array.isArray(v) ? v.filter((x) => x && typeof x.name === "string" && Number.isFinite(x.score) && Number.isFinite(x.homers) && Number.isFinite(x.longest)) : NONE;
    } catch { list = NONE; }
  }
  return list;
}

/** 몇 위인지 돌려준다. 순위 밖이면 0 */
export function recordDerby(b: Batter, r: Round): number {
  if (r.score <= 0) return 0;
  const mine: DerbyRecord = { name: b.name, batter: b.id, score: r.score, homers: r.homers, longest: r.longest, at: Date.now() };
  const next = [...readDerby(), mine].sort((a, z) => z.score - a.score).slice(0, KEEP);
  list = next;
  try { raw = JSON.stringify(next); localStorage.setItem(KEY, raw); } catch { /* 이번 판에만 남는다 */ }
  listeners.forEach((l) => l());
  return next.indexOf(mine) + 1;
}

const subscribe = (cb: () => void) => {
  listeners.add(cb); window.addEventListener("storage", cb);
  return () => { listeners.delete(cb); window.removeEventListener("storage", cb); };
};
export const useDerby = () => useSyncExternalStore(subscribe, readDerby, () => NONE);
