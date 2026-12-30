import { HAS_BREAK, loadBreak, showBreak } from "./ads";
import type { GameState } from "./types";

/* ------------------------------------------------------------------ */
/* 시즌 사이의 전면 광고 — 언제 띄우는가                                    */
/* ------------------------------------------------------------------ */

/**
 * 해가 바뀌는 순간에만 띄운다. 중계 · 승부처 · 결과를 보는 도중에는 부르지 않는다.
 *
 * 셋 다 넘어야 한다 — 하나만 걸면 빠른 진행으로 한 해를 몇 초에 넘기는 사람은 광고만 보고,
 * 천천히 하는 사람은 시즌마다 본다.
 */
/** 프로에서 이만큼 보내기 전에는 없다 — 처음 온 사람이 재미를 보기 전에 나간다 */
export const FREE_SEASONS = 3;
/** 광고와 광고 사이의 해 */
export const GAP_SEASONS = 2;
/** 광고와 광고 사이의 시간. 앱을 켠 때부터도 잰다 — 켜자마자 띄우는 것은 토스와 구글 모두 금지다 */
export const GAP_MS = 3 * 60_000;

export interface BreakClock { at: number; seasons: number }

/** 지금 띄워도 되는가. `pro`는 프로에서 보낸 시즌 수 */
export const breakDue = (c: BreakClock, now: number, pro: number) =>
  pro >= FREE_SEASONS && c.seasons >= GAP_SEASONS && now - c.at >= GAP_MS;

const proOf = (g: GameState) => g.seasons.filter((r) => r.level !== "HS" && r.level !== "COLLEGE").length;

/** 세션에 적는다 — 메모리에만 두면 새로고침할 때마다 처음부터 센다 */
const KEY = "slb:adbreak";
let clock: BreakClock | null = null;
function read(): BreakClock {
  if (clock) return clock;
  try {
    const c = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as BreakClock | null;
    if (c && Number.isFinite(c.at) && Number.isFinite(c.seasons)) return clock = c;
  } catch { /* 못 읽어도 진행 */ }
  return keep({ at: Date.now(), seasons: 0 });
}
function keep(c: BreakClock): BreakClock {
  clock = c;
  try { sessionStorage.setItem(KEY, JSON.stringify(c)); } catch { /* 저장 못 해도 진행 */ }
  return c;
}

/** 경기 화면에 들어올 때 한 번 — 시계를 켜고 첫 광고를 받아 둔다 */
export function startBreaks() {
  if (!HAS_BREAK) return;
  read();
  loadBreak();
}

/** 보상형을 끝까지 본 사람에게 곧바로 또 띄우지 않는다 */
export function restBreaks() {
  if (HAS_BREAK) keep({ at: Date.now(), seasons: 0 });
}

const tryShow = (name: string, pro: number) => {
  if (breakDue(read(), Date.now(), pro)) showBreak(name, restBreaks);
  else loadBreak();
};

/** 한 해가 넘어갔으면 센다. **저장한 뒤에** 부른다 — 광고 때문에 진행을 잃지 않게 */
export function seasonBreak(before: GameState, after: GameState) {
  if (!HAS_BREAK || after.year <= before.year) return;
  const c = read();
  keep({ ...c, seasons: c.seasons + after.year - before.year });
  tryShow("season", proOf(after));
}

/** 은퇴한 선수를 두고 새 인생으로 넘어갈 때 */
export function lifeBreak(g: GameState) {
  if (HAS_BREAK) tryShow("new-life", proOf(g));
}
