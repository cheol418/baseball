import { RNG, clamp, n50 } from "./rng";
import { armSlotById, batterPlatoonBonus, getAb, platoonEdge } from "./player";
import { isRotationRole, roleTier } from "./roles";
import type { AllStarGame, HitterLine, LevelTag, PitcherLine, Player, Position, StatLine } from "./types";

export const LEVEL_GAMES: Record<LevelTag, number> = {
  HS: 24, COLLEGE: 38, MINOR: 110, KBO: 144, ARMY: 100,
};
/** 레벨별 난이도 보정 (아마추어일수록 성적이 잘 나온다) */
export const LEVEL_ADJ: Record<LevelTag, number> = {
  HS: 25, COLLEGE: 15, MINOR: 8, KBO: 0, ARMY: 8,
};

/** 전반기 / 후반기 경기 배분 — 올스타 브레이크는 144경기 중 약 86경기 시점 */
export const HALF_SHARE = { H1: 0.6, H2: 0.4 } as const;

export const ROLE_PT: Record<string, number> = {
  간판타자: 1.0, 핵심타자: 1.0, 주전: 1.0, 준주전: 0.66, 백업: 0.34, 육성선수: 0.18,
  에이스: 1.0, "1선발": 1.0, 선발: 0.95, "5선발": 0.8,
  마무리: 1.0, 필승조: 1.0, 불펜: 1.0, 추격조: 0.6,
};

/**
 * 수비 가치 중 어깨가 차지하는 비중.
 * 포수는 도루 저지가 곧 수비이고, 1루수는 어깨를 쓸 일이 거의 없다.
 */
const ARM_WEIGHT: Record<string, number> = {
  C: 0.45, RF: 0.35, SS: 0.3, "3B": 0.3, CF: 0.25, LF: 0.2, "2B": 0.2, "1B": 0.08, DH: 0,
};

const POS_ADJ: Record<string, number> = {
  C: 12.5, SS: 7, "2B": 2.5, "3B": 2, CF: 2.5, LF: -7, RF: -7, "1B": -12.5, DH: -17.5,
};

export interface SimInput {
  player: Player;
  /** 홈구장 보정 (홈경기가 절반이므로 효과는 절반만 적용된다) */
  park?: { hr: number; hit: number };
  level: LevelTag;
  role: string;
  teamPower: number;
  availability: number; // 0~1 (부상/컨디션 반영)
  rng: RNG;
  /** 시즌 중 이 구간이 차지하는 비율 (전반기 0.6 / 후반기 0.4 / 전체 1) */
  share?: number;
  /** 난이도 추가 보정 — 포스트시즌·국제대회처럼 상대가 강할 때 음수 */
  extraAdj?: number;
  /** 특수능력이 만든 보정 (`ability.ts`의 mergeEffects) — 작게 건다 */
  perk?: import("./ability").AbilityEffect;
  /** 최소 출장 경기 수 — 단일 경기(올스타전·국제대회)를 돌릴 때 1 */
  minGames?: number;
  /**
   * 시즌 안에서 이 구간이 차지하는 [시작, 끝] 누적 비율.
   * 월별로 따로 반올림하면 합이 144경기와 어긋나므로,
   * 누적값의 차이로 배분해 시즌 총합을 정확히 맞춘다.
   */
  cume?: readonly [number, number];
}

/** 구간 경기 수 — cume가 있으면 누적 차분, 없으면 단순 비율 */
function allocate(inp: SimInput, total: number): number {
  if (inp.cume) {
    const [from, to] = inp.cume;
    return Math.max(0, Math.round(total * to) - Math.round(total * from));
  }
  return Math.max(inp.minGames ?? 0, Math.round(total * (inp.share ?? 1)));
}

/**
 * 한 경기·한 시리즈처럼 표본이 작을 때는 기댓값을 반올림하면
 * 매번 똑같은 결과가 나온다 (4타석이면 언제나 1안타 = .250).
 * 작은 표본에서만 실제로 추첨해 경기마다 다른 기록이 나오게 한다.
 */
function rbinom(rng: RNG, n: number, prob: number): number {
  const k = Math.max(0, Math.round(n));
  if (k === 0) return 0;
  const q = clamp(prob, 0, 1);
  let hit = 0;
  for (let i = 0; i < k; i++) if (rng.next() < q) hit++;
  return hit;
}

export function simHitter(inp: SimInput): HitterLine {
  const { player: p, level, role, teamPower, availability, rng } = inp;
  const share = inp.share ?? 1;
  // 좌타·스위치는 상대 투수 대부분이 우완이라 유리하다
  const adj = LEVEL_ADJ[level] + (inp.extraAdj ?? 0) + batterPlatoonBonus(p);
  const a = (k: string) => clamp(getAb(p.abilities, k as never) + adj, 1, 150);
  const cond = 0.92 + (p.condition / 100) * 0.16;

  // 홈경기가 절반이므로 구장 효과도 절반만 반영한다
  const parkHr = 1 + ((inp.park?.hr ?? 1) - 1) * 0.5;
  const parkHit = 1 + ((inp.park?.hit ?? 1) - 1) * 0.5;

  /**
   * 리그 평균 능력치(70.5)일 때 **실제 KBO 리그 평균**이 나와야 한다.
   * 절편이 낮고 기울기가 가파르면, 평균 선수는 프로 같지 않고
   * 특급만 정상으로 보인다. (실제로 겪음: 평균 타자 OPS .643 — 실제는 .733)
   * 절편 = 실제 리그 평균 · 기울기 = 최고 선수가 실제 1위 기록에 닿는 값.
   */
  const PK = inp.perk ?? {};
  const bbRate = clamp((PK.bbAdd ?? 0) + 0.092 + 0.046 * n50(a("eye")) + 0.008 * n50(a("contact")) + rng.normal() * 0.011, 0.02, 0.23);
  const kRate = clamp((PK.soAdd ?? 0) + 0.185 - 0.08 * n50(a("contact")) + 0.032 * n50(a("power")) - 0.015 * n50(a("eye")) + rng.normal() * 0.018, 0.04, 0.42);
  const babip = clamp(
    (0.318 + (PK.babipAdd ?? 0) + 0.026 * n50(a("contact")) * cond + 0.020 * n50(a("speed")) + rng.normal() * 0.017) * parkHit,
    0.21, 0.42,
  );
  /**
   * 타구당 홈런율.
   *
   * 파워를 끝까지 올린 보람이 있어야 한다 — 실제 KBO 홈런왕은 35~50개다
   * (2024 디아즈 50 · 데이비슨 46). 파워가 주도하되, 맞혀야 넘길 수 있으므로
   * 컨택도 함께 본다.
   */
  const hrPerBall = clamp(
    (0.033 + 0.058 * n50(a("power")) * cond + 0.010 * n50(a("contact")) + rng.normal() * 0.006) * parkHr * (PK.hrMul ?? 1),
    0.001, 0.22,
  );

  // 올스타전·국제대회처럼 한두 경기만 떼어 돌릴 때도 타석은 나와야 한다
  const games = allocate(inp, LEVEL_GAMES[level] * (ROLE_PT[role] ?? 0.6) * availability);
  const pa = Math.max(0, Math.round(games * 4.2));
  if (pa < 1) return emptyHitter(games);

  // 짧은 구간(국제대회·올스타전·단기 시리즈)만 추첨하고, 정규시즌은 기댓값 그대로 둔다
  const cnt = pa < 60
    ? (n: number, prob: number) => rbinom(rng, n, prob)
    : (n: number, prob: number) => Math.round(n * prob);

  const bb = cnt(pa, bbRate);
  const hbp = cnt(pa, 0.0095);
  const sf = cnt(pa, 0.009);
  /**
   * 타수는 0일 수 있다 — 4타석 전부 볼넷인 경기가 그렇다.
   * 최소 1로 눌러두면 타수+볼넷+사구가 타석을 넘어, 한 경기 기록이
   * "4타석인데 5번 나갔다"가 된다. 나누는 자리를 대신 지킨다.
   */
  const ab = Math.max(0, pa - bb - hbp - sf);
  const so = clamp(cnt(pa, kRate), 0, ab);
  const contacted = Math.max(0, ab - so);
  const hr = cnt(contacted, hrPerBall);
  const inPlay = Math.max(0, contacted - hr);
  const hIn = cnt(inPlay, babip);
  const b2 = Math.min(hIn, cnt(hIn, clamp(0.19 + 0.055 * n50(a("power")) + 0.03 * n50(a("speed")), 0.10, 0.34)));
  /**
   * 3루타는 **2루타를 뺀 나머지에서** 뽑는다.
   * 같은 모수(hIn)에서 따로 뽑으면 짧은 구간에서 둘의 합이 안타를 넘어
   * 단타가 음수가 된다 — "2루타 3개, 안타 2개". (실제로 겪음)
   */
  const b3 = cnt(hIn - b2, clamp(0.015 + 0.035 * Math.max(0, n50(a("speed"))), 0, 0.07));
  const h = hIn + hr;

  /**
   * 뛰는 횟수는 발이 빠를수록 **가파르게** 는다 — 웬만한 주력은 안 뛰고, 대도는 나가면 뛴다.
   * 곧은 식으로 두니 대도를 골라도 전성기가 평균 25도루였다 (플레이로 발견, `legs.ts`).
   */
  const fast = Math.max(0, n50(a("speed")));
  const sbAttempt = cnt(games, clamp((0.02 + 0.32 * fast + 1.1 * fast * fast) * (PK.sbMul ?? 1), 0, 0.72));
  const sbSucc = clamp(0.62 + 0.18 * n50(a("speed")), 0.45, 0.92);
  const sb = Math.round(sbAttempt * sbSucc);
  const cs = Math.max(0, sbAttempt - sb);

  const teamF = 0.84 + (teamPower / 100) * 0.32;
  const clutch = p.trait === "clutch" ? 1.1 : 1;
  const r = Math.round(((h + bb + hbp) * (0.30 + 0.10 * n50(a("speed"))) + hr * 0.6) * teamF);
  const rbi = Math.round((h * 0.33 + hr * 1.5 + pa * 0.045) * teamF * clutch);

  const singles = h - b2 - b3 - hr;
  const tb = singles + b2 * 2 + b3 * 3 + hr * 4;
  const avg = ab ? h / ab : 0;
  const obp = (h + bb + hbp) / pa;
  const slg = ab ? tb / ab : 0;

  const woba = (0.69 * bb + 0.72 * hbp + 0.89 * singles + 1.27 * b2 + 1.62 * b3 + 2.1 * hr) / pa;
  /**
   * WAR의 기준점 — **리그 평균 능력치 선수의 실제 wOBA**여야 한다.
   * 타자 공식을 건드리면 여기도 같이 옮긴다. 안 옮기면 리그 전체의 WAR이
   * 통째로 위아래로 밀린다. `scripts/leagueavg.ts`가 이 값을 뽑아준다.
   */
  const lgWoba = 0.331 + LEVEL_ADJ[level] * 0.0018;
  const wraa = ((woba - lgWoba) / 1.25) * pa;
  const defW = p.position === "DH" ? 0 : 1;
  // 수비 가치는 글러브(수비)와 어깨(송구)로 나뉜다.
  // 포수의 도루 저지, 우익수의 보살처럼 자리마다 어깨의 비중이 다르다.
  const armW = ARM_WEIGHT[p.position] ?? 0.15;
  const fieldSkill = n50(getAb(p.abilities, "defense" as never)) * (1 - armW)
    + n50(getAb(p.abilities, "arm" as never)) * armW;
  // 계수 17 — 리그 최고 수비수가 한 시즌 +12런 안팎이 되도록 (FanGraphs 기준 +15~20)
  const defRuns = fieldSkill * 17 * (pa / 600) * defW * (PK.defMul ?? 1);
  const posAdj = (POS_ADJ[p.position] ?? 0) * (pa / 600);
  const repl = pa * 0.0335;
  const levelScale = level === "KBO" ? 1 : level === "MINOR" ? 0.7 : 0.45;
  const war = Math.round(((wraa + defRuns + posAdj + repl) / 10) * levelScale * 10) / 10;

  return {
    g: games, pa, ab, h, b2, b3, hr, rbi, r, bb, so, sb, cs, hbp,
    /**
     * OPS는 **반올림한 출루·장타를 더해서** 낸다.
     * 반올림 전 값으로 더하면 화면의 .341 + .401 이 .743으로 찍혀,
     * 눈으로 더해본 사람에게는 틀린 숫자가 된다. `mergeLines`도 같은 방식이다.
     */
    avg: round3(avg), obp: round3(obp), slg: round3(slg),
    ops: round3(round3(obp) + round3(slg)), war,
  };
}

export function simPitcher(inp: SimInput): PitcherLine {
  const { player: p, level, role, teamPower, availability, rng } = inp;
  const share = inp.share ?? 1;
  // 좌완은 수가 적어 타자들이 자주 보지 못한다 — 희소성 프리미엄
  const handBonus = p.throws === "L" ? 1.8 : 0;
  const adj = LEVEL_ADJ[level] + (inp.extraAdj ?? 0) + handBonus;
  const a = (k: string) => clamp(getAb(p.abilities, k as never) + adj, 1, 150);
  const cond = 0.92 + (p.condition / 100) * 0.16;

  // 투구폼은 공의 성질을, 플래툰은 실제로 상대하는 타석 구성을 반영한다
  const slot = armSlotById(p.armSlot);
  const edge = platoonEdge(p, role);

  const PKP = inp.perk ?? {};
  const stuff = a("velocity") * 0.55 + a("breaking") * 0.45;
  const k9 = clamp((PKP.k9Add ?? 0) + 
    (7.1 + 3.5 * n50(stuff) * cond + rng.normal() * 0.38) * slot.k9 * (1 + edge * 0.35),
    2.0, 14.5,
  );
  const bb9 = clamp(
    (3.7 - 2.2 * n50(a("control")) + rng.normal() * 0.3) * slot.bb9,
    0.6, 8.5,
  );
  const parkHr = 1 + ((inp.park?.hr ?? 1) - 1) * 0.5;
  const hr9 = clamp(
    (1.02 - 0.45 * n50(a("movement")) - 0.28 * n50(a("velocity")) + rng.normal() * 0.11)
      * slot.hr9 * (1 - edge * 0.8) * parkHr * (PKP.hr9Mul ?? 1),
    0.08, 2.8,
  );
  const babip = clamp(
    0.298 - 0.012 * n50(a("movement")) - edge * 0.06 + rng.normal() * 0.012,
    0.24, 0.36,
  );

  const isSP = isRotationRole(role);
  const isCP = role === "마무리";

  /**
   * 학교는 한 해 스물네 경기·서른여덟 경기를 한다.
   * 프로 등판 수를 그대로 쓰면 고교생이 30선발 162이닝, 55등판 18세이브를 한다 (실제로 겪음).
   */
  const sched = schoolLoad(level);
  let g: number, gs: number, ip: number;
  if (isSP) {
    gs = allocate(inp, 30 * sched * availability);
    g = gs;
    const ipPerStart = clamp(5.75 + 1.95 * n50(a("stamina")) + (PKP.ipPerStartAdd ?? 0), 3.6, 7.6);
    ip = thirds(gs * ipPerStart);
  } else if (isCP) {
    g = allocate(inp, 58 * sched * availability);
    gs = 0;
    ip = thirds(g * 0.98);
  } else {
    g = allocate(inp, 64 * sched * availability * (ROLE_PT[role] ?? 1));
    gs = 0;
    ip = thirds(g * 1.08);
  }
  if (ip < 1) return emptyPitcher();

  // 타자와 같은 이유 — 한두 경기 등판은 추첨한다
  const bf = Math.max(1, Math.round(ip * 4.3));
  const pcnt = ip < 25
    ? (n: number, prob: number) => rbinom(rng, n, prob)
    : (n: number, prob: number) => Math.round(n * prob);

  const so = Math.min(Math.round(ip * 3), pcnt(bf, clamp((ip / 9) * k9 / bf, 0, 1)));
  const bb = pcnt(bf, clamp((ip / 9) * bb9 / bf, 0, 1));
  const hrA = pcnt(bf, clamp((ip / 9) * hr9 / bf, 0, 1));
  const outs = ip * 3;
  const bipOuts = Math.max(0, outs - so);
  const hIn = Math.round((bipOuts * babip) / (1 - babip));
  const h = hIn + hrA;

  const fip = (13 * hrA + 3 * bb - 2 * so) / ip + 3.1 - LEVEL_ADJ[level] * 0.055;
  const mentalNoise = p.trait === "coldblood" ? 0.25 : 0.42;
  const rate = clamp(fip + rng.normal() * mentalNoise - (p.trait === "clutch" ? 0.2 : 0), 0.6, 13);
  // 자책점은 정수다. 1이닝에 기대 자책 0.4면 반올림으로 항상 0이 되어
  // 표시된 평균자책과 기록이 어긋난다(합산하면 0.00이 된다) — 짧은 구간은 추첨한다.
  const erRaw = (rate * ip) / 9;
  const erDrawn = ip < 25
    ? Math.floor(erRaw) + (rng.next() < erRaw - Math.floor(erRaw) ? 1 : 0)
    : Math.round(erRaw);
  /**
   * 자책점은 **내가 내보낸 주자 수**를 넘을 수 없다.
   *
   * 자책은 비율(FIP 기반)로 뽑고 피안타·볼넷은 따로 세므로, 한 경기짜리
   * 짧은 등판에서 "2명 내보내고 3자책" 같은 줄이 나온다 — 야구에 없는 기록이다.
   * (승계 주자의 실점은 앞 투수에게 붙으므로 내 줄에는 들어오지 않는다)
   * 긴 구간에서는 이 선에 닿는 일이 없어 시즌 기록은 그대로다.
   */
  const er = Math.min(erDrawn, h + bb);
  // 평균자책은 항상 실제 자책점에서 되계산한다 — 합산해도 맞아떨어지게
  const era = ip ? Math.round(((er * 9) / ip) * 100) / 100 : 0;
  const whip = Math.round(((h + bb) / ip) * 100) / 100;

  const teamF = (teamPower - 65) * 0.004;
  /**
   * 승·패·세이브·홀드는 **언제나 추첨한다**.
   *
   * 시즌을 월 단위로 쪼개 부르므로 한 구간의 경기 수가 10 안팎이다.
   * 불펜의 승률은 경기당 0.05 남짓이라 기댓값이 0.5 근처에서 맴돌고,
   * 반올림하면 9경기 달에는 0, 10경기 달에는 1로 **계단처럼 갈린다**.
   * 실제로 40경기 이상 던진 마무리 시즌의 절반이 0승으로 나왔다.
   * (CLAUDE.md 규칙 7 — 작은 구간은 반올림하지 말고 추첨한다)
   */
  const draw = (n: number, prob: number) => rbinom(rng, Math.max(0, Math.round(n)), clamp(prob, 0, 1));
  /**
   * 승·패는 **따로 뽑지 않는다.**
   *
   * 한 경기는 승이거나 패이거나 승패 없음이다. 둘을 독립으로 추첨하면
   * 같은 경기가 승이면서 패가 될 수 있어, 드물게 승+패가 등판 수를 넘는다.
   * (실제로 겪음 — 288커리어 감사에서 "승패>경기"로 잡혔다)
   * 먼저 **승패가 갈린 경기 수**를 뽑고, 그 안에서 승을 가른다.
   */
  const decide = (games: number, winRate: number, loseRate: number) => {
    const total = winRate + loseRate;
    if (total <= 0) return { w: 0, l: 0 };
    const dec = draw(games, Math.min(total, 1));
    const won = draw(dec, winRate / total);
    return { w: won, l: dec - won };
  };

  let w = 0, l = 0, sv = 0, hld = 0;
  if (isSP) {
    const wr = clamp(0.36 + (4.3 - era) * 0.055 + teamF, 0.08, 0.78);
    ({ w, l } = decide(gs, wr, clamp(0.62 - wr, 0.06, 0.6)));
  } else if (isCP) {
    sv = draw(g, clamp(0.52 + teamF * 2 - (era - 3.2) * 0.05, 0.12, 0.78));
    // 마무리는 이기는 경기에 나가 지키는 자리다 — 승리보다 블론 뒤의 패가 많다
    ({ w, l } = decide(g, 0.035, 0.062));
  } else {
    hld = draw(g, clamp(0.34 + teamF * 2 - (era - 4) * 0.04, 0.05, 0.62));
    ({ w, l } = decide(g, 0.060, 0.058));
  }

  const ra9 = era * 1.07;
  const replRa = isSP ? 5.7 : 5.9;
  /**
   * 구원 투수는 **승부처에서 던진다** — WAR는 그 상황의 무게를 셈에 넣는다.
   * FanGraphs는 `(1 + gmLI) / 2`를 곱한다: 마무리 gmLI 1.8 → 1.4,
   * 필승조 1.3 → 1.15, 추격조 0.7 → 0.85.
   * 마무리를 1.0으로 두면 같은 기량의 선발보다 통산 WAR가 2.6배 벌어져
   * (42.2 ↔ 16.5) 명예의 전당이 사실상 막힌다. (실제로 겪음)
   */
  const lev = isSP ? 1 : isCP ? 1.4 : roleTier(role) >= 4 ? 1.15 : 0.85;
  const levelScale = level === "KBO" ? 1 : level === "MINOR" ? 0.7 : 0.45;
  const war = Math.round(((replRa - ra9) / 10) * (ip / 9) * lev * levelScale * 10) / 10;

  return {
    g, gs, ip, w, l, sv, hld, h, hrAllowed: hrA, bb, so, er,
    era: Math.round(era * 100) / 100, whip, k9: Math.round(((so / ip) * 9) * 100) / 100, war,
  };
}

export const isHitterLine = (l: HitterLine | PitcherLine): l is HitterLine =>
  (l as HitterLine).pa !== undefined;

const round3 = (v: number) => Math.round(v * 1000) / 1000;

function emptyHitter(g = 0): HitterLine {
  return { g, pa: 0, ab: 0, h: 0, b2: 0, b3: 0, hr: 0, rbi: 0, r: 0, bb: 0, so: 0, sb: 0, cs: 0, hbp: 0, avg: 0, obp: 0, slg: 0, ops: 0, war: 0 };
}
function emptyPitcher(): PitcherLine {
  return { g: 0, gs: 0, ip: 0, w: 0, l: 0, sv: 0, hld: 0, h: 0, hrAllowed: 0, bb: 0, so: 0, er: 0, era: 0, whip: 0, k9: 0, war: 0 };
}

/**
 * 그 해 리그 1위 기록. 매 시즌 새로 뽑아 "경쟁자를 이겼는가"로 타이틀을 준다.
 * 확률로 대충 주던 방식보다, 기록을 보고 납득할 수 있다.
 */
/**
 * 그 해 부문 1위 기록 — 이 선을 넘으면 타이틀을 가져간다.
 *
 * 기준선은 눈대중이 아니라 **우리 리그의 실제 분포**에서 뽑는다.
 * 규정타석(혹은 규정이닝) 시즌의 상위 10% 지점을 중심에 두고,
 * 상위 1% 근처까지를 폭으로 잡는다. 그래야 부문마다 난이도가 비슷해진다.
 * 리그 분포를 바꾸면 `scripts/titlebar.ts`를 돌려 여기도 같이 옮긴다.
 * (실제로 겪음: 타율 기준선만 실제 KBO 값으로 둬서 타격왕이 0.1%,
 *  탈삼진은 기준선이 낮아 9.6% — 같은 리그에서 난이도가 100배 벌어졌다)
 */
export type LeagueLeaders = ReturnType<typeof leagueLeaders>;

export function leagueLeaders(rng: RNG) {
  return {
    // 타자
    avg: rng.float(0.312, 0.338),
    h: rng.int(163, 178),
    hr: rng.int(32, 41),
    rbi: rng.int(139, 160),
    r: rng.int(95, 110),
    sb: rng.int(28, 46),
    obp: rng.float(0.394, 0.418),
    slg: rng.float(0.546, 0.612),
    // 투수
    w: rng.int(16, 20),
    era: rng.float(2.85, 3.38),
    so: rng.int(185, 218),
    sv: rng.int(33, 42),
    hld: rng.int(26, 36),
    ip: rng.int(183, 201),
    pct: rng.float(0.810, 0.925),
  };
}

/** 부문 타이틀 — 연봉 협상에서 크게 쳐준다 */
export const MAJOR_TITLES = [
  "정규시즌 MVP",
  // 타자 8부문 — 실제 KBO 타이틀홀더 시상 부문 그대로
  "타격왕", "최다안타", "홈런왕", "타점왕", "득점왕", "도루왕", "출루율 1위", "장타율 1위",
  // 투수 7부문
  "다승왕", "평균자책점 1위", "탈삼진왕", "세이브왕", "홀드왕", "승률왕", "최다이닝",
];

/**
 * 부문 타이틀이 어느 기록에서 나왔는가.
 *
 * 화면에서 "39홈런"과 "홈런왕"이 따로 떨어져 있으면 어느 숫자로 받은 상인지
 * 눈으로 이어 붙여야 한다. 숫자 옆에 바로 표시하려고 대응표를 여기 둔다.
 * 화면 여러 곳이 참조하므로 **판정과 같은 파일에 두어 어긋나지 않게** 한다.
 */
export const TITLE_STAT: Record<string, string> = {
  타격왕: "avg", 최다안타: "h", 홈런왕: "hr", 타점왕: "rbi",
  득점왕: "r", 도루왕: "sb", "출루율 1위": "obp", "장타율 1위": "slg",
  다승왕: "w", "평균자책점 1위": "era", 탈삼진왕: "so",
  세이브왕: "sv", 홀드왕: "hld", 최다이닝: "ip",
};

/** 그 기록으로 받은 타이틀 이름 (없으면 null) */
export function titleOfStat(awards: string[] | undefined, stat: string): string | null {
  if (!awards) return null;
  return awards.find((a) => TITLE_STAT[a] === stat) ?? null;
}

/** 시즌 수상 판정 (KBO 레벨만) */
export function judgeAwards(
  p: Player, line: HitterLine | PitcherLine, level: LevelTag, isRookie: boolean, rng: RNG,
  /**
   * 그 해의 리그 1위 기준선.
   *
   * 넘겨주지 않으면 새로 뽑는다. **동기와 함께 판정할 때는 반드시 같은 선을
   * 넘겨야 한다** — 각자 다른 선을 뽑으면 둘 다 "넘은" 경우가 거의 없어져
   * 타이틀 경쟁이 일어나지 않는다. (실제로 겪음: 430번 중 1번만 뺏겼다)
   */
  lead: LeagueLeaders = leagueLeaders(rng),
): string[] {
  if (level !== "KBO") return [];
  const out: string[] = [];

  if (isHitterLine(line)) {
    if (line.pa < 300) return out;
    const qualified = line.pa >= 440;          // 규정타석 — 비율 부문은 여기부터
    if (line.avg >= lead.avg && qualified) out.push("타격왕");
    if (line.h >= lead.h) out.push("최다안타");
    if (line.hr >= lead.hr) out.push("홈런왕");
    if (line.rbi >= lead.rbi) out.push("타점왕");
    if (line.r >= lead.r) out.push("득점왕");
    if (line.sb >= lead.sb) out.push("도루왕");
    if (line.obp >= lead.obp && qualified) out.push("출루율 1위");
    if (line.slg >= lead.slg && qualified) out.push("장타율 1위");
    if (line.war >= 4.5 && rng.chance(0.6)) out.push("골든글러브");
    if (line.war >= 5.9 && rng.chance(0.65)) out.push("정규시즌 MVP");
    if (isRookie && line.war >= 1.8 && rng.chance(0.75)) out.push("신인왕");
  } else {
    if (line.ip < 60 && line.sv + line.hld < 20) return out;
    if (line.w >= lead.w) out.push("다승왕");
    if (line.era <= lead.era && line.ip >= 130) out.push("평균자책점 1위");
    if (line.so >= lead.so) out.push("탈삼진왕");
    if (line.sv >= lead.sv) out.push("세이브왕");
    if (line.hld >= lead.hld) out.push("홀드왕");
    if (line.ip >= lead.ip) out.push("최다이닝");
    // 승률왕은 실제 KBO도 최소 승수를 둔다 — 3승 1패가 1위가 되면 안 된다
    const dec = line.w + line.l;
    if (line.w >= 12 && dec >= 12 && line.w / dec >= lead.pct) out.push("승률왕");
    /**
     * 투수 WAR는 구조적으로 타자보다 천장이 낮다(상위3% 4.7 vs 5.9).
     * 같은 문턱을 쓰면 투수가 MVP를 거의 못 받는다 — 자리마다 문턱을 따로 둔다.
     * 골든글러브는 투수 1자리뿐이다(타자는 포지션별 9자리) — 더 희소하게.
     *
     * 불펜은 WAR 천장이 더 낮다(마무리 최대 2.7). 순수 WAR로 재면
     * **마무리는 골든글러브도 MVP도 영영 못 받는다**(실측 0.00회).
     * 실제로는 세이브 자체가 표를 부르므로, 상 판정에서만 구원 기록을
     * 값으로 쳐준다. 기록(WAR)은 건드리지 않는다.
     */
    const awardWar = line.war + line.sv * 0.045 + line.hld * 0.03;
    if (awardWar >= 4.3 && rng.chance(0.42)) out.push("골든글러브");
    if (awardWar >= 5.2 && rng.chance(0.65)) out.push("정규시즌 MVP");
    if (isRookie && line.war >= 1.8 && rng.chance(0.75)) out.push("신인왕");
  }
  // 중요한 상이 앞에 오도록 정렬
  const order = (a: string) =>
    a.includes("MVP") ? 0 : MAJOR_TITLES.includes(a) ? 1 : a === "신인왕" ? 2 : a === "골든글러브" ? 3 : 4;
  return out.sort((a, b) => order(a) - order(b));
}

export const POSITION_GROUP = (pos: Position) =>
  pos === "SP" || pos === "RP" || pos === "CP" ? "PITCHER" : "HITTER";


/* ------------------------------------------------------------------ */
/* 성적 합산                                                            */
/* ------------------------------------------------------------------ */

/**
 * 이닝 표기 — 야구는 이닝을 **3분의 1 단위**로 쓴다.
 *
 * 161과 3분의 2이닝은 `161.2`라고 적지 `161.7`이라고 적지 않는다.
 * 계산은 실수로 하되(ERA·WHIP), 화면·문구에 낼 때만 .0 / .1 / .2로 바꾼다.
 */
/** 시즌 안내에서 빠진 경기 수 — "약 38경기를 결장"의 38 */
export const missedGames = (note?: string | null) => Number(note?.match(/약 (\d+)경기를 결장/)?.[1] ?? 0);

/** 학교 투수가 프로 등판의 얼마만큼 던지는가 — 경기는 적지만 몇 안 되는 투수가 나눠 맡는다 */
export const schoolLoad = (level: LevelTag) =>
  level === "HS" || level === "COLLEGE" ? (LEVEL_GAMES[level] / LEVEL_GAMES.KBO) * 1.6 : 1;

/** 이닝은 아웃 수로 센다 — 0.1로 반올림해 두면 2⅓이닝 1자책이 4.09로 찍힌다 (실제로 겪음) */
export const thirds = (v: number) => Math.round((Math.round(v * 3) / 3) * 1000) / 1000;

export const fmtIP = (v: number) => {
  const whole = Math.floor(v + 1e-9);
  const third = Math.round((v - whole) * 3);
  return third >= 3 ? `${whole + 1}.0` : `${whole}.${third}`;
};

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r2 = (v: number) => Math.round(v * 100) / 100;

/** 전반기 + 후반기(+ 포스트시즌) 합산. 비율 스탯은 누적값으로 다시 계산한다. */
/**
 * 경기 점수를 **내 기록보다 작지 않게** 맞춘다 (`내 팀-상대`).
 * 0-2로 진 경기에 내 타점이 1이면 둘 중 하나는 거짓말이다. (실제로 겪음)
 */
export function fitScore(score: string, won: boolean, line: StatLine): string {
  let [my, opp] = score.split("-").map(Number);
  if (isHitterLine(line)) my = Math.max(my, line.rbi, line.r);
  else opp = Math.max(opp, line.er);
  if (won) my = Math.max(my, opp + 1);
  else opp = Math.max(opp, my + 1);
  return `${my}-${opp}`;
}

/**
 * 승·패·세이브를 **팀이 실제로 이기고 진 경기 수** 안에 맞춘다.
 *
 * 기록은 비율로 뽑고 승패는 따로 정하므로, 3-7로 진 경기에 세이브가 붙고
 * 두 경기 치른 대회에 세이브가 셋이 됐다. (실제로 겪음)
 */
export function fitDecisions(line: StatLine, wins: number, losses: number): StatLine {
  if (isHitterLine(line)) return line;
  const w = Math.min(line.w, wins);
  return { ...line, w, l: Math.min(line.l, losses), sv: Math.min(line.sv, wins - w) };
}

export function mergeLines(lines: (StatLine | null | undefined)[]): StatLine {
  const rows = lines.filter(Boolean) as StatLine[];
  if (!rows.length) return emptyHitter();
  if (isHitterLine(rows[0])) {
    const t = (rows as HitterLine[]).reduce((a, l) => ({
      g: a.g + l.g, pa: a.pa + l.pa, ab: a.ab + l.ab, h: a.h + l.h,
      b2: a.b2 + l.b2, b3: a.b3 + l.b3, hr: a.hr + l.hr, rbi: a.rbi + l.rbi,
      r: a.r + l.r, bb: a.bb + l.bb, so: a.so + l.so, sb: a.sb + l.sb,
      cs: a.cs + l.cs, hbp: a.hbp + l.hbp, war: a.war + l.war,
      avg: 0, obp: 0, slg: 0, ops: 0,
    }), emptyHitter());
    const singles = t.h - t.b2 - t.b3 - t.hr;
    const tb = singles + t.b2 * 2 + t.b3 * 3 + t.hr * 4;
    t.avg = t.ab ? r3(t.h / t.ab) : 0;
    t.obp = t.pa ? r3((t.h + t.bb + t.hbp) / t.pa) : 0;
    t.slg = t.ab ? r3(tb / t.ab) : 0;
    t.ops = r3(t.obp + t.slg);
    t.war = Math.round(t.war * 10) / 10;
    return t;
  }
  const t = (rows as PitcherLine[]).reduce((a, l) => ({
    g: a.g + l.g, gs: a.gs + l.gs, ip: a.ip + l.ip, w: a.w + l.w, l: a.l + l.l,
    sv: a.sv + l.sv, hld: a.hld + l.hld, h: a.h + l.h,
    hrAllowed: a.hrAllowed + l.hrAllowed, bb: a.bb + l.bb, so: a.so + l.so,
    er: a.er + l.er, war: a.war + l.war, era: 0, whip: 0, k9: 0,
  }), emptyPitcher());
  t.ip = thirds(t.ip);
  t.era = t.ip ? r2((t.er * 9) / t.ip) : 0;
  t.whip = t.ip ? r2((t.h + t.bb) / t.ip) : 0;
  t.k9 = t.ip ? r2((t.so / t.ip) * 9) : 0;
  t.war = Math.round(t.war * 10) / 10;
  return t;
}

/**
 * 전체 − 부분 = 나머지 구간 성적.
 * 누적 스탯은 그대로 빼고 비율 스탯은 다시 계산하므로 정확하다.
 */
export function subtractLine(full: StatLine, part: StatLine): StatLine {
  if (isHitterLine(full) && isHitterLine(part)) {
    const t: HitterLine = {
      g: full.g - part.g, pa: full.pa - part.pa, ab: full.ab - part.ab, h: full.h - part.h,
      b2: full.b2 - part.b2, b3: full.b3 - part.b3, hr: full.hr - part.hr,
      rbi: full.rbi - part.rbi, r: full.r - part.r, bb: full.bb - part.bb,
      so: full.so - part.so, sb: full.sb - part.sb, cs: full.cs - part.cs,
      hbp: full.hbp - part.hbp, war: Math.round((full.war - part.war) * 10) / 10,
      avg: 0, obp: 0, slg: 0, ops: 0,
    };
    const singles = t.h - t.b2 - t.b3 - t.hr;
    const tb = singles + t.b2 * 2 + t.b3 * 3 + t.hr * 4;
    t.avg = t.ab > 0 ? r3(t.h / t.ab) : 0;
    t.obp = t.pa > 0 ? r3((t.h + t.bb + t.hbp) / t.pa) : 0;
    t.slg = t.ab > 0 ? r3(tb / t.ab) : 0;
    t.ops = r3(t.obp + t.slg);
    return t;
  }
  const f = full as PitcherLine, p = part as PitcherLine;
  const t: PitcherLine = {
    g: f.g - p.g, gs: f.gs - p.gs, ip: thirds(f.ip - p.ip),
    w: f.w - p.w, l: f.l - p.l, sv: f.sv - p.sv, hld: f.hld - p.hld,
    h: f.h - p.h, hrAllowed: f.hrAllowed - p.hrAllowed, bb: f.bb - p.bb,
    so: f.so - p.so, er: f.er - p.er,
    war: Math.round((f.war - p.war) * 10) / 10,
    era: 0, whip: 0, k9: 0,
  };
  t.era = t.ip > 0 ? r2((t.er * 9) / t.ip) : 0;
  t.whip = t.ip > 0 ? r2((t.h + t.bb) / t.ip) : 0;
  t.k9 = t.ip > 0 ? r2((t.so / t.ip) * 9) : 0;
  return t;
}

export const emptyLine = (kind: "HITTER" | "PITCHER"): StatLine =>
  kind === "HITTER" ? emptyHitter() : emptyPitcher();

/* ------------------------------------------------------------------ */
/* 올스타                                                               */
/* ------------------------------------------------------------------ */

/** 전반기 성적으로 올스타 선정 판정 */
/**
 * 올스타 선정 — 실제 올스타는 **보직별로** 뽑는다.
 * 하나의 식으로 판정하면 이닝이 적은 마무리가 구조적으로 불리해진다.
 * (마무리 ERA 2.89 · 34이닝인데 이닝 기준 −0.6점을 먹던 버그)
 */
export function judgeAllStar(
  line: StatLine, level: LevelTag, fame: number, rng: RNG, role?: string | null,
): boolean {
  // 실제 KBO도 퓨처스 올스타전을 따로 연다 — 2군에서 잘하면 그쪽에 뽑힌다
  if (level !== "KBO" && level !== "MINOR") return false;
  let score: number;

  if (isHitterLine(line)) {
    // 전반기 내내 주전으로 뛰어야 후보가 된다
    if (line.pa < 200) return false;
    // 기준점은 **그 시절 주전의 평균**이다. 리그 공격력을 올리면 여기도 옮긴다 —
    // 안 옮기면 평범한 주전이 전부 올스타가 된다 (실제로 겪음: 17% → 36%)
    score = (line.ops - 0.915) * 10 + line.hr * 0.055 + line.sb * 0.015 + line.war * 0.52;
  } else {
    const p = line as PitcherLine;
    if (role === "마무리") {
      // 마무리는 세이브로 평가받는다. 전반기 15세이브면 30세이브 페이스
      if (p.g < 18) return false;
      score = (3.25 - p.era) * 1.5 + p.sv * 0.105 + p.war * 0.6;
    } else if (isRotationRole(role)) {
      // 선발은 이닝과 평균자책
      if (p.ip < 55) return false;
      score = (3.72 - p.era) * 1.5 + (p.ip - 92) * 0.016 + p.w * 0.10 + p.war * 0.55;
    } else {
      // 불펜은 홀드
      if (p.g < 20) return false;
      score = (3.70 - p.era) * 1.2 + (p.hld + p.sv) * 0.07 + p.war * 0.55;
    }
  }
  score += fame * 0.006;
  // 2군 기록은 부풀려 나오므로 기준을 높게 잡는다
  if (level === "MINOR") score -= 1.6;
  // 압도적인 전반기를 보내고도 떨어지는 일은 드물어야 한다
  return rng.next() < clamp(score * 0.19, 0, 0.92);
}



/* ------------------------------------------------------------------ */
/* 올스타전                                                             */
/* ------------------------------------------------------------------ */

/**
 * 단일 경기 한 판에 해당하는 share.
 * 타자는 한 시즌 144경기 중 1경기, 투수는 등판 기준(선발 29·불펜 60)으로 환산한다.
 */
export function oneGameShare(p: Player): number {
  if (p.kind === "HITTER") return 1 / 144;
  return p.position === "SP" ? 1 / 29 : 1 / 60;
}

/** KBO 올스타는 나눔·드림 두 팀으로 나뉜다 */
const ALLSTAR_SIDES = ["나눔 올스타", "드림 올스타"] as const;
/** 퓨처스는 북부·남부 리그로 나뉜다 */
const FUTURES_SIDES = ["북부 올스타", "남부 올스타"] as const;

export function simAllStarGame(
  p: Player, teamId: string, rng: RNG, level: LevelTag = "KBO",
): AllStarGame {
  // 구단을 반으로 갈라 소속을 정한다 (실제 KBO와 같은 방식)
  const sideIdx = ["SEO", "INC", "SUW", "DAJ", "DAG"].includes(teamId) ? 0 : 1;
  const sides = level === "MINOR" ? FUTURES_SIDES : ALLSTAR_SIDES;
  const side = sides[sideIdx];
  const opponent = sides[1 - sideIdx];

  // 한 경기 — 타자는 3~4타석, 투수는 1~2이닝
  const share = p.kind === "HITTER" ? 1 / 144 : 1 / 60;
  const base = {
    player: p, level, teamPower: 80, availability: 1, rng, share, minGames: 1,
    // 올스타전은 잔치다 — 타자에게 유리하게 흘러간다
    extraAdj: p.kind === "HITTER" ? 6 : -4,
  };
  const line: StatLine = p.kind === "HITTER"
    ? simHitter({ ...base, role: "주전" })
    : simPitcher({ ...base, role: "불펜" });

  let my = rng.int(2, 11);
  const theirs = rng.int(2, 11);
  // 동점이면 승패를 동전으로 가르되 **점수도 같이 갈라야 한다**.
  // 플래그만 뒤집으면 "9-9 패배"처럼 읽히는 화면이 나온다. (실제로 겪음)
  // 올스타전은 연장에서 끝장을 본다 — 이긴 쪽이 한 점을 더 낸다.
  if (my === theirs) my += rng.chance(0.5) ? 1 : -1;
  const won = my > theirs;

  // MVP — 잘한 데다 팀이 이겨야 한다
  const great = isHitterLine(line)
    ? line.h >= 2 || line.hr >= 1
    : (line as PitcherLine).ip >= 0.9 && (line as PitcherLine).er === 0;
  const mvp = won && great && rng.chance(0.42);

  return {
    side, opponent, won,
    score: fitScore(won ? `${Math.max(my, theirs)}-${Math.min(my, theirs)}` : `${Math.min(my, theirs)}-${Math.max(my, theirs)}`, won, line),
    line: fitDecisions(line, won ? 1 : 0, won ? 0 : 1), mvp,
  };
}
