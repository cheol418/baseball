/**
 * 치르던 직접 승부 — 공 하나마다 적어 둔다.
 *
 * 승부가 끝나야 세이브에 남으니, 볼 셋까지 몰린 뒤 새로고침하면 처음부터 다시 할 수 있었다 (실제로 겪음).
 * 세이브에 적지 않고 따로 두는 것은 박자 때문이다 — 세이브는 160KB라 공마다 쓰면 화면이 걸린다.
 * 결말은 **방망이를 내거나 공을 놓은 순간** 정해지므로 그때 적는다. 날아가는 공을 보고 물릴 수 없다.
 */
import type { Clutch } from "./clutch";
import type { Count, DuelEnd, Thrown } from "./duel";
import type { GameState } from "./types";

export type ClutchWhere = "AS" | "INTL" | "PS" | "AM";
export interface DuelKeep {
  key: string;
  /** 상대·공이 여기서 나온다 — 다시 열어도 같은 투수가 같은 공을 던진다 */
  seed: number;
  /** 몇 번째 공까지 끝났는가 */
  n: number;
  count: Count;
  seen: Thrown[];
  end?: DuelEnd;
  /** 타구의 방향 */
  deg?: number;
}

const KEY = "slb:duel";
export const duelKey = (g: GameState, where: ClutchWhere | undefined, c: Clutch) =>
  [g.id, g.year, where ?? "M", c.monthIndex, c.eyebrow, c.title].join("|");

export function readDuel(key: string): DuelKeep | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as DuelKeep | null;
    return v?.key === key && v.count && Array.isArray(v.seen) ? v : null;
  } catch { return null; }
}
/** 못 적어도 승부는 그대로 간다 — 새로고침했을 때 이어지지 않을 뿐이다 */
export function keepDuel(d: DuelKeep) {
  try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* 저장소가 가득 찼다 */ }
}

/** 이 선수에게 치르다 만 승부가 있는가 — 있으면 그 무대 */
export function openDuel(g: GameState): { where?: ClutchWhere } | null {
  const spots: [ClutchWhere | undefined, Clutch | null | undefined, unknown][] = [
    ["AS", g.allStarGame?.clutchSituation, g.allStarGame?.clutch],
    ["PS", g.postseason?.clutchSituation, g.postseason?.clutch],
    ...g.intlResults.filter((r) => r.year === g.year).map((r) => ["INTL", r.clutchSituation, r.clutch] as [ClutchWhere, Clutch | undefined, unknown]),
    ["AM", g.seasons[g.lastSeasonIndex ?? -1]?.clutchSituation, g.seasons[g.lastSeasonIndex ?? -1]?.clutch],
    ...(g.monthLines ?? []).map((m) => [undefined, m.clutchSituation, m.clutch] as [undefined, Clutch | undefined, unknown]),
  ];
  const hit = spots.find(([where, c, done]) => c && !done && readDuel(duelKey(g, where, c)));
  return hit ? { where: hit[0] } : null;
}
