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

export function absenceOf(g: GameState, monthLabel: string, games: number): Absence | null {
  const avail = g.monthAvail;
  const i = MONTHS.indexOf(monthLabel);
  if (!avail || i < 0 || (avail[i] ?? 1) >= 0.9) return null;
  const cause = causeOf(g, i);
  // 달력이 거의 0이어도 한 경기 나선 달이 있다 — 뛴 달에 "못 뛰었다"고 하지 않는다
  if (avail[i] > OUT_ALL_MONTH || games > 0) return { full: false, cause, line: `${cause} 때문에 일부 경기만 뛰었습니다.`, back: null };

  let from = i, to = i;
  while (from > 0 && avail[from - 1] <= OUT_ALL_MONTH && causeOf(g, from - 1) === cause) from--;
  while (to < MONTHS.length - 1 && avail[to + 1] <= OUT_ALL_MONTH) to++;
  const nth = i - from + 1;
  return {
    full: true, cause,
    line: nth === 1 ? `${cause} 때문에 한 경기도 나서지 못했습니다.` : `${cause} 재활이 ${nth}개월째 이어집니다.`,
    back: to === MONTHS.length - 1 ? "정규시즌 안에는 복귀가 어렵습니다" : `${MONTHS[to + 1]} 복귀 예정`,
  };
}
