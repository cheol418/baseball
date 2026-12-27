import { RNG, clamp } from "./rng";
import { TEAMS } from "./teams";

/* ------------------------------------------------------------------ */
/* 순위표 — 열 팀이 144경기를 실제로 치른다                               */
/* ------------------------------------------------------------------ */

/**
 * 왜 필요한가.
 *
 * 순위는 우리 팀 것 하나뿐이었다. 시즌이 끝날 때 전력에 운을 얹어 숫자 하나를
 * 뽑았고, 나머지 아홉 팀은 순위도 승패도 없었다. 그래서 가을야구 상대를 전력으로
 * 짐작해야 했고, 시즌 내내 몇 위인지 알 길이 없었다.
 *
 * 저장하는 것은 **맞대결 승수**와 **달마다의 누적 승수**뿐이다.
 * 승·패·승률·게임차·순위는 전부 여기서 뽑는다 — 따로 적으면 어긋난다.
 * 두 배열 모두 `TEAMS` 순서다. 무승부는 없다 (엔진의 다른 경기와 같다).
 */
export interface Standings {
  year: number;
  /** `won[i][j]` — i팀이 j팀을 이긴 수 */
  won: number[][];
  /** 달이 끝날 때마다의 누적 — 경기 수는 열 팀이 늘 같다 */
  months: { key: string; g: number; w: number[] }[];
}

export interface StandingRow {
  id: string; w: number; l: number;
  /** 시즌 중에는 공동 순위가 있고, 144경기가 끝나면 없다 */
  rank: number;
  /** 1위와의 게임차 */
  gb: number;
}

export const SEASON_GAMES = 144;
const N = TEAMS.length;

/** 전력 1 차이가 한 경기 승률을 얼마나 움직이나 — 1위가 6할 2푼, 꼴찌가 3할 9푼쯤이다 */
const EDGE = 0.0052;
/** 내 WAR 1이 전력 몇인가 — 한 시즌이면 거의 1승이다 (WAR의 뜻 그대로) */
const WAR_POWER = 0.8;
/**
 * 리그 주전의 평균 WAR. 이만큼은 **팀 전력에 이미 들어 있다** — 통째로 더하면
 * 우리 팀만 해마다 유리해져 평균 순위가 5.2위에서 4.5위로 밀려 올라간다.
 */
const WAR_USUAL = 3.2;

export const newStandings = (year: number): Standings => ({
  year, won: TEAMS.map(() => TEAMS.map(() => 0)), months: [],
});

/** k번째 날의 다섯 경기 — 아홉 날이면 모두가 한 번씩 만난다 (원형 대진) */
function dayOf(k: number): [number, number][] {
  const at = (i: number) => (i === 0 ? 0 : 1 + ((i - 1 + k) % (N - 1)));
  return Array.from({ length: N / 2 }, (_, i) => [at(i), at(N - 1 - i)]);
}

/** 그 달 우리 팀에 내가 보탠 것 */
export interface MyMonth {
  teamId: string; war: number;
  /** 이 달에 나선 경기 */
  games: number;
  /** 내가 승리·세이브를 올린 경기와 패전한 경기 — 팀이 그만큼은 이기고 져야 한다 */
  wins: number; losses: number;
}

/**
 * 한 달을 치른다. `share`는 시즌에서 그 달이 차지하는 몫이다.
 *
 * 경기 수는 달마다 반올림하지 않고 **누적의 차이**로 나눈다 — 합이 정확히 144다.
 * 내 출장도 따로 반올림되므로, 팀이 21경기를 한 달에 내가 22경기를 뛰지 않게 맞춘다.
 * `later`는 앞으로 남겨 둘 경기 — 뒷달에 내가 뛸 만큼은 남아 있어야 한다.
 */
export function playMonth(
  st: Standings, month: { key: string; share: number }, cume: number, later: number,
  power: (id: string) => number, me: MyMonth | null, rng: RNG,
): Standings {
  const from = st.months[st.months.length - 1]?.g ?? 0;
  const to = Math.min(SEASON_GAMES - later, Math.max(Math.round(SEASON_GAMES * cume), from + (me?.games ?? 0)));
  const mine = me ? TEAMS.findIndex((t) => t.id === me.teamId) : -1;
  const str = TEAMS.map((t, i) => power(t.id) + (i === mine ? (me!.war / month.share - WAR_USUAL) * WAR_POWER : 0));
  const won = st.won.map((r) => [...r]);

  const games: [number, number][] = [];
  for (let k = from; k < to; k++) {
    for (const [a, b] of dayOf(k)) {
      games.push(rng.chance(clamp(0.5 + (str[a] - str[b]) * EDGE, 0.2, 0.8)) ? [a, b] : [b, a]);
    }
  }
  if (me && mine >= 0) {
    // 내가 5승을 올린 달에 팀이 4승일 수는 없다 — 모자란 만큼 결과를 뒤집는다
    const ours = games.filter((x) => x.includes(mine));
    const flip = (side: 0 | 1, need: number) => {
      let short = need - ours.filter((x) => x[side] === mine).length;
      for (const x of ours) if (short > 0 && x[side] !== mine) { x.reverse(); short--; }
    };
    flip(0, me.wins);
    flip(1, me.losses);
  }
  for (const [w, l] of games) won[w][l]++;
  return { ...st, won, months: [...st.months, { key: month.key, g: to, w: won.map(sum) }] };
}

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

/**
 * 순위표. `upto`를 주면 그 달까지만 본다 (중계가 아직 안 보여준 달을 가린다).
 *
 * 시즌이 끝나면 동률을 가른다 — 같은 승수끼리의 **맞대결**, 그래도 같으면 그해의 추첨.
 * 시즌 중에는 가르지 않고 공동 순위로 둔다.
 */
export function tableOf(st: Standings, upto = st.months.length): StandingRow[] {
  const m = st.months[upto - 1];
  if (!m) return [];
  const best = Math.max(...m.w);
  const done = m.g === SEASON_GAMES;
  const h2h = (i: number) => sum(st.won[i].filter((_, j) => m.w[j] === m.w[i]));
  const lot = new RNG(st.year * 31), lots = TEAMS.map(() => lot.next());
  return TEAMS
    .map((t, i) => ({ i, id: t.id, w: m.w[i], l: m.g - m.w[i], gb: best - m.w[i], rank: 1 + m.w.filter((x) => x > m.w[i]).length }))
    .sort((a, b) => b.w - a.w || (done ? h2h(b.i) - h2h(a.i) || lots[b.i] - lots[a.i] : a.i - b.i))
    .map(({ id, w, l, gb, rank }, k) => ({ id, w, l, gb, rank: done ? k + 1 : rank }));
}

export const rowOf = (st: Standings, teamId: string, upto?: number) =>
  tableOf(st, upto).find((r) => r.id === teamId) ?? null;

export const isFinal = (st: Standings) => st.months[st.months.length - 1]?.g === SEASON_GAMES;

/** "84승 60패" */
export const recordText = (r: { w: number; l: number }) => `${r.w}승 ${r.l}패`;
/** "1위와 3경기 차" — 1위면 2위와의 차이를 말한다 */
export function gapText(rows: StandingRow[], teamId: string): string {
  const me = rows.find((r) => r.id === teamId);
  if (!me) return "";
  const next = rows.find((r) => r.id !== teamId)!;
  const gap = me.rank > 1 ? me.gb : next.gb;
  // 시즌이 끝나 동률을 가른 뒤에는 "공동"이 아니다
  if (!gap) return me.w + me.l === SEASON_GAMES ? `${me.rank > 1 ? 1 : 2}위와 승차 없음` : "공동 선두";
  return `${me.rank > 1 ? 1 : 2}위와 ${gap}경기 차`;
}

/**
 * 화면에 보여도 되는 달 수. 반기는 계산이 먼저 끝나고 중계가 뒤따르므로,
 * 중계 중에 다른 탭을 열면 순위표가 결과를 앞질러 말한다.
 */
export const shownMonths = (st: Standings, g: { phase: string; liveHalf?: string | null }) =>
  g.phase !== "HALF_REVIEW" ? st.months.length : g.liveHalf === "H2" ? 4 : 0;
