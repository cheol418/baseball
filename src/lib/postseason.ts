import { RNG, clamp } from "./rng";
import { fitDecisions, emptyLine, mergeLines, simHitter, simPitcher } from "./sim";
import { defaultRoleOf, isRotationRole } from "./roles";
import { TEAMS, teamById } from "./teams";
import type { Player, PostseasonResult, PostseasonRound, StatLine } from "./types";

/** 시드별로 치러야 하는 라운드 (KBO 방식) */
export const LADDER: Record<number, string[]> = {
  1: ["한국시리즈"],
  2: ["플레이오프", "한국시리즈"],
  3: ["준플레이오프", "플레이오프", "한국시리즈"],
  4: ["와일드카드", "준플레이오프", "플레이오프", "한국시리즈"],
  5: ["와일드카드", "준플레이오프", "플레이오프", "한국시리즈"],
};

/** 라운드별 최대 경기 수 */
export const ROUND_GAMES: Record<string, number> = {
  와일드카드: 2, 준플레이오프: 5, 플레이오프: 5, 한국시리즈: 7,
};

/**
 * 통과하려면 **실제로** 몇 번 이겨야 하는가 — `[나, 상대]`.
 *
 * 와일드카드는 4위가 1승을 안고 시작한다: 4위는 한 번, 5위는 두 번 다 이겨야 한다.
 * 안고 시작한 1승을 전적에 더하면 안 한 경기가 기록에 남으므로, 전적이 아니라
 * 이쪽에서 덜어낸다. (예전엔 4위가 한 경기도 안 하고 "1승 0패"로 올라갔다)
 */
export function winsNeeded(name: string, seed: number): [number, number] {
  if (name === "와일드카드") return seed === 4 ? [1, 2] : [2, 1];
  const n = Math.ceil(ROUND_GAMES[name] / 2);
  return [n, n];
}

/** 1승 1패로 끝나는 시리즈는 와일드카드뿐이다 — 왜 갈렸는지 덧붙인다 */
export const evenNote = (score: string) => (score === "1승 1패" ? " · 4위가 1승을 안고 시작" : "");

/** 한 경기를 이길 확률 — 전력 차이로만 본다 */
const edgeOf = (mine: number, theirs: number) => clamp(0.5 + (mine - theirs) * 0.011, 0.22, 0.78);

/** 시리즈 하나의 전적 `[이긴 수, 진 수]` */
function playSeries(edge: number, [need, oppNeed]: [number, number], rng: RNG): [number, number] {
  let w = 0, l = 0;
  while (w < need && l < oppNeed) {
    if (rng.chance(edge)) w++;
    else l++;
  }
  return [w, l];
}

/**
 * 이번 시리즈 상대의 정규시즌 순위.
 *
 * 올라가는 길에서는 **기다리고 있는 팀**을 만난다 — 3위, 2위, 1위 순으로 세진다.
 * 내가 기다리는 쪽(1~3위의 첫 시리즈)이면 아래 대진을 실제로 치러 올라온 팀이다.
 * 예전엔 전력이 센 팀부터 꺼내 써서, 와일드카드 상대가 리그 최강이고
 * 한국시리즈로 갈수록 약해졌다.
 */
function rivalRank(name: string, seed: number, power: (rank: number) => number, rng: RNG): number {
  if (name === "와일드카드") return 9 - seed;
  const host = { 준플레이오프: 3, 플레이오프: 2, 한국시리즈: 1 }[name]!;
  if (seed !== host) return host;
  let up = 5;
  for (const [round, upper] of [["와일드카드", 4], ["준플레이오프", 3], ["플레이오프", 2]] as const) {
    if (upper <= seed) break;
    const need = winsNeeded(round, upper);
    if (playSeries(edgeOf(power(upper), power(up)), need, rng)[0] === need[0]) up = upper;
  }
  return up;
}

/** 가을야구 진출 커트라인 */
export const PS_CUT = 5;

export function simPostseason(
  p: Player, teamId: string, seed: number, availability: number, rng: RNG,
  /**
   * 올해 팀별 전력 (`league.ts`의 `powerOf`).
   * **상수를 읽으면 안 된다** — 리그 판도가 해마다 바뀌므로, 올가을 상대가
   * 누구인지도 올해 전력으로 정해져야 한다.
   */
  power: (id: string) => number = (id) => teamById(id).power,
  /** 정규시즌 순위대로의 팀 id. 순위표가 없던 세이브면 비어 있다 */
  order?: string[],
  /** 올 시즌을 마친 보직 — 불펜으로 뛴 해에 가을에만 선발로 나서지 않게 (실제로 겪음) */
  role = defaultRoleOf(p),
): PostseasonResult {
  const myTeam = teamById(teamId);
  const myPower = power(teamId);
  const rounds: PostseasonRound[] = [];
  const lines: StatLine[] = [];
  let alive = true;
  let champion = false;

  const mySeed = clamp(seed, 1, 5);
  // 내 순위를 뺀 자리를 나머지 팀이 순위표 순으로 채운다 (순위표가 없으면 올해 전력 순)
  const others = TEAMS.filter((t) => t.id !== teamId)
    .sort((a, b) => (order ? order.indexOf(a.id) - order.indexOf(b.id) : power(b.id) - power(a.id)));
  const teamAt = (rank: number) => others[rank < mySeed ? rank - 1 : rank - 2];

  for (const name of LADDER[mySeed]) {
    if (!alive) break;
    const oppRank = rivalRank(name, mySeed, (r) => power(teamAt(r).id), rng);
    const opp = teamAt(oppRank);
    const [need, oppNeed] = winsNeeded(name, mySeed);
    const [myWins, oppWins] = playSeries(edgeOf(myPower, power(opp.id)), [need, oppNeed], rng);
    const win = myWins >= need;
    // 선수 성적 — 시리즈 경기 수만큼만
    const games = myWins + oppWins;
    const share = games / 144;
    const inp = {
      player: p, level: "KBO" as const, role: "", teamPower: myPower,
      park: myTeam.park,
      availability, rng, share, extraAdj: -5, // 가을에는 상대가 더 강하다
    };
    // 야수는 시리즈 전 경기에 나서고, 투수는 보직에 맞는 만큼만 등판한다
    const line = p.kind === "HITTER"
      ? simHitter({ ...inp, role: "주전", minGames: games })
      : fitDecisions(simPitcher({ ...inp, role: isRotationRole(role) ? "선발" : role === "마무리" ? "마무리" : "불펜", minGames: 1 }), myWins, oppWins);
    lines.push(line);

    rounds.push({ name, opponent: opp.name, oppRank, win, score: `${myWins}승 ${oppWins}패`, line });

    if (!win) alive = false;
    else if (name === "한국시리즈") champion = true;
  }

  return {
    seed, rounds, champion,
    line: lines.length ? mergeLines(lines) : emptyLine(p.kind),
  };
}
