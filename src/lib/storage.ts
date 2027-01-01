"use client";

import { useSyncExternalStore } from "react";
import { type BackupData, buildBackup, mergeCodex, mergeSaves, type MergeMode, type MergePlan } from "./backup";
import { type CareerStamp, type Codex, earnedFrom } from "./codex";
import { careerTotals, seasonsAtLevel } from "./career";
import { mergeDerby, readDerby, writeDerby } from "./derbyscore";
import { nickname } from "./records";
import { migrateSave } from "./migrate";
import type { GameState } from "./types";

const KEY = "slb:games";
/*
 * 도감은 **세이브와 따로 산다.**
 * 저장소 한도가 서른 개쯤이라 지우게 되는데, 지웠다고 모은 것이
 * 사라지면 모을 이유가 없어진다. 채운 칸만 모아두고 되돌리지 않는다.
 */
const CODEX_KEY = "slb:codex";
const EMPTY: GameState[] = [];

const listeners = new Set<() => void>();
let cachedRaw = "";
let cachedStored: GameState[] = EMPTY;
let cachedList: GameState[] = EMPTY;

/**
 * **아직 저장소에 못 쓴 선수들.**
 *
 * 저장소가 가득 차면 `setItem`이 예외를 던진다. 받아주는 곳이 없어서
 * "시즌 진행 중…"에서 영영 멈췄다 (실제로 겪음). 못 쓴 것은 여기 들고 있으면서
 * 게임을 잇고, 자리가 나는 대로 쓴다. 저장소에는 마지막으로 저장된 모습이 남아 있다.
 */
const unsaved = new Map<string, GameState>();
let unsavedRev = 0;
let cachedRev = 0;

function emit() {
  listeners.forEach((l) => l());
}

export function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

const newestFirst = (a: GameState, b: GameState) => b.createdAt - a.createdAt;

/** 저장소에 실제로 들어 있는 것 */
function readStored(): GameState[] {
  let raw = "{}";
  // 저장을 막아 둔 브라우저는 읽기만 해도 던진다. 받아 주지 않아 첫 화면부터 안 열렸다 (실제로 겪음)
  try { raw = localStorage.getItem(KEY) ?? "{}"; } catch { /* 빈손으로 시작하고, 쓸 때 알린다 */ }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    try {
      const all = JSON.parse(raw) as Record<string, unknown>;
      // 예전 버전 세이브도 여기서 현재 구조로 맞춘다
      cachedStored = Object.values(all)
        .map(migrateSave)
        .filter((g): g is GameState => g !== null)
        .sort(newestFirst);
    } catch {
      cachedStored = EMPTY;
    }
    cachedRev = -1;
  }
  return cachedStored;
}

/** 저장된 것에 아직 못 쓴 것을 얹은 목록 (참조 안정성 보장) */
export function getSnapshot(): GameState[] {
  if (typeof window === "undefined") return EMPTY;
  const stored = readStored();
  if (cachedRev !== unsavedRev) {
    cachedRev = unsavedRev;
    cachedList = unsaved.size
      ? [...unsaved.values(), ...stored.filter((g) => !unsaved.has(g.id))].sort(newestFirst)
      : stored;
  }
  return cachedList;
}

const getServerSnapshot = () => EMPTY;

/** 쓰기에 성공했는지 돌려준다 — 실패해도 저장소의 예전 내용은 그대로다 */
function tryWrite(list: GameState[]): boolean {
  const all: Record<string, GameState> = {};
  for (const g of list) all[g.id] = g;
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

/** 못 쓴 것을 다시 써 본다. 다 같이 안 들어가면 들어가는 것부터 하나씩 */
function flush() {
  const put = (games: GameState[]) => {
    const ids = new Set(games.map((g) => g.id));
    if (!tryWrite([...games, ...readStored().filter((g) => !ids.has(g.id))])) return false;
    for (const id of ids) unsaved.delete(id);
    return true;
  };
  const waiting = [...unsaved.values()];
  if (waiting.length && !put(waiting) && waiting.length > 1) for (const g of waiting) put([g]);
  unsavedRev++;
  // 처음 막혔을 때 한 번만 안내를 연다 — 누를 때마다 다시 열면 게임을 할 수가 없다
  const stuck = unsaved.size > 0;
  if (stuck !== trouble.stuck) trouble = { stuck, ask: stuck, blocked: stuck && isBlocked() };
}

export function saveGame(s: GameState) {
  // 저장할 때마다 시각을 찍는다 — 기기 간 최신 판정의 기준
  // 저장소를 거친 것과 같은 모양으로 들고 있는다 (참조를 나누지 않는다)
  unsaved.set(s.id, JSON.parse(JSON.stringify({ ...s, savedAt: Date.now() })));
  flush();
  emit();
  recordCodex(s);
}

/** 가득 찬 것이 아니라 브라우저가 아예 못 쓰게 하는가 — 비어 있는데도 한 글자를 못 쓴다 */
function isBlocked(): boolean {
  if (readStored().length) return false;
  try { localStorage.setItem("slb:probe", "1"); localStorage.removeItem("slb:probe"); return false; } catch { return true; }
}

/** 저장이 막혔는가 · 안내를 띄울 차례인가 · 자리를 비워도 소용없는가 */
export interface SaveTrouble { stuck: boolean; ask: boolean; blocked: boolean }
const NO_TROUBLE: SaveTrouble = { stuck: false, ask: false, blocked: false };
let trouble: SaveTrouble = NO_TROUBLE;

export const getTrouble = (): SaveTrouble => trouble;
export function useSaveTrouble(): SaveTrouble {
  return useSyncExternalStore(subscribe, () => trouble, () => NO_TROUBLE);
}

/** 안내를 열고 닫는다 — 닫아도 막힌 상태는 그대로다 */
export function askCleanup(ask: boolean) {
  if (trouble.ask === ask || (ask && !trouble.stuck)) return;
  trouble = { ...trouble, ask };
  emit();
}

/** 아직 저장소에 못 쓴 선수인가 */
export const isUnsaved = (id: string) => unsaved.has(id);
export const hasUnsaved = () => unsaved.size > 0;

/* ------------------------------------------------------------------ */
/* 도감 — 세이브를 지워도 남는다                                         */
/* ------------------------------------------------------------------ */

const EMPTY_CODEX: Codex = { ids: [], careers: [] };
let codexRaw = "";
let codexCache: Codex = EMPTY_CODEX;
/** 저장소가 가득 차 도감에 못 올린 선수 — 자리가 나면 다시 올린다 */
const codexMissed = new Map<string, GameState>();

export function readCodex(): Codex {
  if (typeof window === "undefined") return EMPTY_CODEX;
  try {
    const raw = localStorage.getItem(CODEX_KEY) ?? "";
    if (raw === codexRaw) return codexCache;
    codexRaw = raw;
    const v = raw ? JSON.parse(raw) : null;
    codexCache = {
      ids: Array.isArray(v?.ids) ? v.ids : [],
      careers: Array.isArray(v?.careers) ? v.careers : [],
    };
  } catch {
    codexCache = EMPTY_CODEX;
  }
  return codexCache;
}

const stampOf = (s: GameState): CareerStamp => {
  const kbo = seasonsAtLevel(s.seasons, "KBO");
  const t = careerTotals(s.seasons, s.player.kind, "KBO") as unknown as Record<string, number>;
  return {
    id: s.id, name: s.player.name, position: s.player.position, kind: s.player.kind,
    from: kbo[0]?.year ?? s.year, to: kbo[kbo.length - 1]?.year ?? s.year,
    seasons: kbo.length, war: Math.round((t.war ?? 0) * 10) / 10,
    teamId: s.contract?.teamId ?? kbo[kbo.length - 1]?.teamId ?? "",
    nickname: nickname(s), hof: !!s.hofVote?.inducted,
  };
};

/** 채운 칸을 보탠다 — **빼지 않는다** */
function recordCodex(s: GameState) {
  if (typeof window === "undefined") return;
  const cur = readCodex();
  const ids = new Set(cur.ids);
  const before = ids.size;
  for (const id of earnedFrom(s)) ids.add(id);

  // 은퇴한 선수만 명부에 올린다 — 뛰는 중에는 성적이 계속 바뀐다
  const careers = cur.careers.filter((c) => c.id !== s.id);
  const retired = s.phase === "RETIRED";
  if (retired) careers.unshift(stampOf(s));
  const changed = ids.size !== before || careers.length !== cur.careers.length
    || (retired && JSON.stringify(careers[0]) !== JSON.stringify(cur.careers.find((c) => c.id === s.id)));
  if (!changed) return;
  try {
    localStorage.setItem(CODEX_KEY, JSON.stringify({ ids: [...ids], careers }));
    codexMissed.delete(s.id);
  } catch { codexMissed.set(s.id, s); /* 저장소가 가득 차도 게임은 계속된다 */ }
  emit();
}

export function useCodex(): Codex {
  return useSyncExternalStore(subscribe, readCodex, () => EMPTY_CODEX);
}

export function deleteGame(id: string) {
  deleteGames([id]);
}

/**
 * 여럿을 한 번에 지우고, 비운 자리에 못 쓴 것을 쓴다. 다 저장됐으면 true.
 *
 * 순서가 중요하다 — **지운 목록부터** 써야 자리가 나고, 도감이 그다음이다.
 * 못 쓴 세이브를 먼저 밀어 넣으면 도감에 못 올린 것이 영영 사라질 수 있다.
 */
export function deleteGames(ids: string[]): boolean {
  const gone = new Set(ids);
  for (const id of ids) unsaved.delete(id);
  tryWrite(readStored().filter((g) => !gone.has(g.id)));
  for (const g of [...codexMissed.values()]) recordCodex(g);
  flush();
  for (const f of onDrop) f(ids);
  emit();
  return unsaved.size === 0;
}

/** 지운 선수를 듣는다 — 로그인했으면 보관함에서도 지워야 다시 내려오지 않는다 (`cloud.ts`) */
const onDrop = new Set<(ids: string[]) => void>();
export const onDelete = (f: (ids: string[]) => void) => { onDrop.add(f); return () => { onDrop.delete(f); }; };

/** 지금 가진 것 전부를 백업 파일 모양으로 — 선수 · 도감 · 홈런 더비 */
export function exportAll() {
  return buildBackup(getSnapshot(), { codex: readCodex(), derby: readDerby() });
}

/**
 * 들여온 기록을 합쳐 저장한다. `mode`는 선수에만 걸리고, 도감과 더비는 늘 보탠다.
 * 합치는 규칙 자체는 `backup.ts`에 있다 — 클라우드도 같은 규칙을 쓴다.
 * 자리가 모자라면 **아무것도 바꾸지 않고** null을 준다.
 */
export function importAll(data: BackupData, mode: MergeMode = "newer"): MergePlan | null {
  const plan = mergeSaves(getSnapshot(), data.games, mode);
  const codex = readCodex(), derby = readDerby();
  const writeCodex = (c: Codex) => {
    try { localStorage.setItem(CODEX_KEY, JSON.stringify(c)); return true; } catch { return false; }
  };
  // 작은 것부터 쓰고, 하나라도 막히면 되돌린다 — 되돌리는 쪽은 늘 더 작아 들어간다
  if (!writeDerby(mergeDerby(derby, data.derby)) || !writeCodex(mergeCodex(codex, data.codex)) || !tryWrite(plan.result)) {
    writeDerby(derby); writeCodex(codex); emit();
    return null;
  }
  unsaved.clear();
  flush();
  // 도감이 없던 예전 파일도 선수가 채운 칸은 살린다. 복사본은 같은 선수라 역대 명단에 또 올리지 않는다
  const own = new Set(data.games.map((g) => g.id));
  for (const g of [...plan.added, ...plan.updated]) if (own.has(g.id)) recordCodex(g);
  emit();
  return plan;
}

/** 저장된 모든 선수. 첫 렌더(서버/하이드레이션)에는 빈 배열. */
export function useGames(): { games: GameState[]; hydrated: boolean } {
  const games = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  return { games, hydrated };
}

export function useGame(id: string): { game: GameState | null; hydrated: boolean } {
  const { games, hydrated } = useGames();
  return { game: games.find((g) => g.id === id) ?? null, hydrated };
}
