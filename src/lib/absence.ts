import { H1_MONTHS, H2_MONTHS, OUT_ALL_MONTH } from "./career";
import { missedGames } from "./sim";
import type { GameState } from "./types";

/**
 * 그 달에 **왜** 못 뛰었는가.
 *
 * 부상은 달력 위에 놓이는데(`monthAvail`) 중계는 "출장 없음"이라고만 적어,
 * 까닭을 시즌 총평에 가서야 알았다 (실제로 겪음). 새로 정하는 것은 없다 —
 * 엔진이 이미 정해 둔 달력과 부상 이름을 그 달 자리에서 읽어 줄 뿐이다.
 */
export interface Absence {
  /** 한 경기도 못 뛴 달인가 (아니면 일부만 뛴 달) */
  full: boolean;
  /** 무엇 때문에 */
  cause: string;
  /** 그 달을 한 줄로 */
  line: string;
  /** 언제 돌아오는가 — 통째로 빈 달에만 */
  back: string | null;
  /** 어쩌다 — 빠지기 시작한 달에만 적는다. 달마다 되풀이하지 않는다 */
  how: string | null;
}

const MONTHS = [...H1_MONTHS, ...H2_MONTHS].map((m) => m.label as string);

/** 그 달을 비운 까닭. 한 해에 둘이 겹치기도 한다 — 재활로 4월을 쉬고 8월에 또 다친다 */
function causeOf(g: GameState, i: number): string {
  // "햄스트링 부상(중간) — 약 38경기를 …"에서 이름만
  // 참고 뛴 부상은 이유가 못 된다
  const named = missedGames(g.seasonNote) > 0 ? g.seasonNote?.split("(")[0].trim() : null;
  if (named && g.monthWhy?.[i] !== "before") return named;
  if (g.logs.some((l) => l.year === g.year && l.title === "캠프 중 부상")) return "캠프에서 다친 몸";
  if (g.seasons[g.seasons.length - 1]?.level === "ARMY") return "전역 뒤 덜 올라온 몸";
  // 예전 세이브는 까닭을 적어 두지 않았다 — 시즌 중간일 수도 있어 "지난 시즌"이라고 못 박지 않는다
  return g.monthWhy ? "지난 시즌 부상" : "덜 나은 몸";
}

function howOf(g: GameState, i: number): string | null {
  const why = g.monthWhy, j = g.injury;
  if (!why?.[i]) return null;
  if (why[i] === "fresh") return j && (j.when === MONTHS[i] || (j.when === "개막 전" && i === 0)) ? j.how : null;
  if (why.indexOf("before") !== i) return null;
  return j?.before ?? (g.seasons[g.seasons.length - 1]?.level === "ARMY" ? "군 복무를 마치고 실전 감각을 되찾는 중입니다." : null);
}

export function absenceOf(g: GameState, monthLabel: string, games: number): Absence | null {
  const avail = g.monthAvail;
  const i = MONTHS.indexOf(monthLabel);
  if (!avail || i < 0 || (avail[i] ?? 1) >= 0.9) return null;
  const cause = causeOf(g, i), how = howOf(g, i);
  /**
   * 통째로 빈 달인가. 치른 달은 **실제 경기 수**로 본다 — 달력이 0.11이어도 0경기면 못 뛴 달이고,
   * 달력이 거의 0이어도 한 경기 나섰으면 뛴 달이다. 0경기인데 "일부 경기만 뛰었습니다"가 떴다 (실제로 겪음).
   */
  const empty = (k: number): boolean => {
    if (k === i) return games === 0;
    if ((avail[k] ?? 1) >= 0.9) return false;
    const seen = g.monthLines?.find((m) => m.label === MONTHS[k]);
    // 아직 안 온 달은 조금 넉넉히 비워 둔다 — "7월 복귀 예정"인데 7월도 0경기였다
    return seen ? seen.line.g === 0 : avail[k] <= (k > i ? 0.25 : OUT_ALL_MONTH);
  };
  if (!empty(i)) return { full: false, cause, line: `${cause} 때문에 일부 경기만 뛰었습니다.`, back: null, how };

  let from = i, to = i;
  while (from > 0 && empty(from - 1) && causeOf(g, from - 1) === cause) from--;
  while (to < MONTHS.length - 1 && empty(to + 1)) to++;
  const nth = i - from + 1;
  return {
    full: true, cause, how,
    line: nth === 1 ? `${cause} 때문에 한 경기도 나서지 못했습니다.` : `${cause} 재활이 ${nth}개월째 이어집니다.`,
    back: to === MONTHS.length - 1 ? "정규시즌은 이대로 마칩니다" : `${MONTHS[to + 1]} 복귀 예정`,
  };
}
