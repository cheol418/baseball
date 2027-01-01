import { RNG, clamp } from "./rng";
import { overall } from "./player";
import { fitScore, fitDecisions, emptyLine, fmtIP, isHitterLine, mergeLines, oneGameShare, simHitter, simPitcher } from "./sim";
import type {
  GameState, HitterLine, IntlGame, IntlResult, MilitaryStatus, PitcherLine, Player, StatLine,
  Tournament, TournamentId,
} from "./types";

/* ------------------------------------------------------------------ */
/* 국제대회                                                            */
/* ------------------------------------------------------------------ */

export const TOURNAMENTS: Record<TournamentId, Tournament> = {
  ASIAN_GAMES: {
    id: "ASIAN_GAMES", name: "아시안게임", short: "AG", month: "9월", icon: "🏟️",
    exemption: "금메달 시 병역 면제", bar: 76, slot: "LATE",
  },
  PREMIER12: {
    id: "PREMIER12", name: "프리미어12", short: "P12", month: "11월", icon: "⚾",
    exemption: null, bar: 80, slot: "POST",
  },
  OLYMPIC: {
    id: "OLYMPIC", name: "올림픽", short: "OLY", month: "7월", icon: "🔥",
    exemption: "동메달 이상 시 병역 면제", bar: 81, slot: "MID",
  },
  WBC: {
    id: "WBC", name: "월드베이스볼클래식", short: "WBC", month: "3월", icon: "🌏",
    exemption: null, bar: 84, slot: "PRE",
  },
};

/**
 * 연도별 국제대회 (4년 주기).
 * 2026 아시안게임 · 2027 프리미어12 · 2028 올림픽 · 2029 WBC · 2030 아시안게임 …
 * 병역 혜택이 걸린 대회(아시안게임·올림픽)는 4년에 두 번 돌아온다.
 */
export function tournamentOf(year: number): Tournament | null {
  const m = ((year % 4) + 4) % 4;
  if (m === 2) return TOURNAMENTS.ASIAN_GAMES;
  if (m === 3) return TOURNAMENTS.PREMIER12;
  if (m === 0) return TOURNAMENTS.OLYMPIC;
  return TOURNAMENTS.WBC;
}

/**
 * 포지션별 경쟁률.
 *
 * 대표팀 엔트리는 자리마다 뽑는 인원이 다르다.
 * 투수는 10명 넘게 뽑지만 포수는 두세 명, 지명타자는 한 자리뿐이다.
 * 그래서 같은 기량이라도 포수는 쉽게 뽑히고 지명타자는 훨씬 어렵다.
 *
 * 값이 클수록 뽑히기 쉽다.
 */
const POS_SLOTS: Record<string, number> = {
  /**
   * 투수는 가장 많이 뽑고, 그중 **불펜이 선발보다 많다.**
   * 국제대회는 단기전이라 선발은 네댓, 구원은 예닐곱을 데려간다 —
   * 실제로도 오승환·정우람·고우석 같은 마무리가 대표팀 단골이었다.
   * 마무리를 2로 두면 정규시즌 WAR이 낮은 탓과 겹쳐 구조적으로 밀린다.
   */
  SP: 6, RP: 4, CP: 4,
  // 안방은 자리가 적지만 대체 자원도 적어 한 명은 반드시 들어간다
  C: 5,
  // 중앙 내야·외야는 수비 때문에 여러 명을 데려간다
  SS: 4, "2B": 3, CF: 4,
  // 코너는 타격으로만 경쟁한다
  "3B": 2, LF: 1, RF: 1, "1B": 0, DH: -3,
};

/**
 * 수비 부담이 큰 자리는 방망이 기준이 낮다.
 * 포수를 타율로 뽑지는 않는다 — 안방을 볼 수 있으면 타격이 약해도 데려간다.
 */
const BAR_RELIEF: Record<string, number> = {
  C: 7, SS: 4, CF: 2, "2B": 2, "3B": 1,
};

/**
 * 세대교체 — 서른셋부터 해마다 덜 뽑는다.
 *
 * 나이를 안 보고 쌓인 인지도만 보니, 오래 뛴 선수일수록 은퇴할 때까지 대회마다 불려 나갔다 (실제로 들은 말).
 * 지난 시즌 타이틀을 딴 선수는 나이로 깎지 않는다 — 서른아홉의 세이브왕은 지금도 가장 잘하는 사람이다.
 */
export const VETERAN_AGE = 33;
const veteranCut = (age: number, title: boolean) =>
  title || age < VETERAN_AGE ? 1 : Math.max(0.15, 1 - (age - VETERAN_AGE + 1) * 0.17);

/** 대표팀에서 은퇴할 수 있는가 — 병역을 푼 서른 살부터. 그 전에 그만두면 면제받을 길까지 닫힌다 */
export const canQuitNational = (s: GameState) =>
  s.nationalQuit === null && s.player.age >= 30 && s.military !== "PENDING";

/** 대표팀 발탁 여부 */
export function isCalledUp(s: GameState, t: Tournament, rng: RNG): boolean {
  const p = s.player;
  if (s.nationalQuit !== null) return false;
  if (s.military === "SANGMU" || s.military === "ACTIVE") return false;
  const kbo = s.seasons.filter((x) => x.level === "KBO");
  if (!kbo.length) return false;

  const last = kbo[kbo.length - 1];
  // 직전 시즌을 2군에서 보냈다면 뽑히지 않는다
  if (s.seasons[s.seasons.length - 1]?.level !== "KBO") return false;

  const ovr = overall(p);
  let score = (ovr - t.bar) * 1.1 + last.line.war * 1.5 + p.fame * 0.06;

  /**
   * 대표팀은 WAR로 뽑지 않는다.
   * 홈런왕·타점왕을 수비 가치가 낮다는 이유로 빼지는 않으므로,
   * **눈에 보이는 성적**(타이틀·홈런·타점·승·세이브)을 크게 본다.
   * 이게 없으면 지명타자·1루수가 구조적으로 불리해진다.
   */
  const l = last.line as HitterLine & PitcherLine;
  if (l.pa !== undefined) {
    score += Math.max(0, l.hr - 18) * 0.34 + Math.max(0, l.rbi - 75) * 0.07
      + Math.max(0, (l.ops - 0.82) * 22);
  } else {
    /**
     * 구원의 눈에 보이는 성적은 **세이브와 홀드**다.
     * 홀드를 빼두면 필승조는 이 항목에서 한 점도 못 받아, 서른 홀드를 해도
     * 성적이 없는 것처럼 계산된다. (실제로 겪음)
     */
    score += Math.max(0, l.w - 9) * 0.7 + Math.max(0, l.sv - 15) * 0.35
      + Math.max(0, l.hld - 15) * 0.25
      + Math.max(0, (3.9 - l.era) * 2.4) + Math.max(0, l.so - 120) * 0.02;
  }
  // 타이틀은 대표팀 선발의 가장 확실한 근거다
  const titles = last.awards.filter((a) => a.endsWith("왕") || a.includes("MVP")).length;
  score += titles * 7 + last.awards.length * 2;
  if (last.allStar) score += 3;
  // 자리마다 뽑는 인원이 다르다 — 포수는 한 명은 들어가고 지명타자는 한 자리를 다툰다
  score += POS_SLOTS[p.position] ?? 0;
  score += (BAR_RELIEF[p.position] ?? 0) * 1.1;

  // 아시안게임은 병역 미필 유망주를 대거 뽑는다 (실제 대표팀 구성과 같은 이유)
  if (t.id === "ASIAN_GAMES" && s.military === "PENDING" && p.age <= 27) score += 8;

  /**
   * 아시안게임 연령 제한.
   *
   * 실제 KBO 규정을 그대로 쓴다 — **만 25세 이하 또는 프로 4년차 이하**,
   * 여기에 나이 제한이 없는 **와일드카드 3명**.
   * 24명 중 3명이므로 와일드카드는 확실한 간판급에게만 돌아간다.
   *
   * 올림픽·프리미어12·WBC에는 연령 제한이 없다 — 야구는 축구와 달리
   * 올림픽도 최정예로 나간다. 여기에 제한을 넣으면 실제와 어긋난다.
   * 노장이 덜 뽑히는 것은 제한이 아니라 세대교체다 (`veteranCut`).
   */
  if (t.id === "ASIAN_GAMES" && !isAgeEligible(s)) {
    // 와일드카드 — 세 자리를 놓고 리그 전체와 겨룬다
    if (score < 28) return false;
    return rng.next() < clamp((score - 28) * 0.006, 0.004, 0.08);
  }

  return rng.next() < clamp(0.03 + score * 0.026, 0.01, 0.82) * veteranCut(p.age, titles > 0);
}

/** 아시안게임 연령 제한(만 25세 이하 또는 프로 4년차 이하)을 통과하는가 */
export function isAgeEligible(s: GameState): boolean {
  if (s.player.age <= 25) return true;
  // 프로 연차 — 1군·2군을 가리지 않고 입단 이후의 시즌을 센다
  const proSeasons = s.seasons.filter((x) => x.level === "KBO" || x.level === "MINOR").length;
  return proSeasons + (s.seasonLevel ? 1 : 0) <= 4;
}

/** 대회별 일정 — 라운드 이름과 상대 후보 */
/**
 * 대회 방식.
 *
 * 실제 대회를 따라간다 — 조별리그를 몇 경기 치르는지, 슈퍼라운드가 있는지,
 * 3·4위전이 있는지가 대회마다 다르다.
 *
 *  · WBC        5팀 조별리그 4경기 → 8강 → 준결승 → 결승. **3·4위전이 없다**
 *  · 프리미어12   조별리그 → 슈퍼라운드 → 결승 (3위결정전 있음)
 *  · 올림픽      조별리그 → 녹아웃 → 준결승 → 결승 (동메달 결정전 있음)
 *  · 아시안게임   조별예선 → 슈퍼라운드 → 결승 (3·4위전 있음)
 */
export type StageKind = "GROUP" | "SUPER" | "KNOCKOUT" | "FINAL";

export interface Stage {
  name: string;
  kind: StageKind;
}

const SCHEDULE: Record<TournamentId, Stage[]> = {
  ASIAN_GAMES: [
    { name: "조별예선 1차전", kind: "GROUP" }, { name: "조별예선 2차전", kind: "GROUP" },
    { name: "슈퍼라운드 1차전", kind: "SUPER" }, { name: "슈퍼라운드 2차전", kind: "SUPER" },
    { name: "결승", kind: "FINAL" },
  ],
  PREMIER12: [
    { name: "조별리그 1차전", kind: "GROUP" }, { name: "조별리그 2차전", kind: "GROUP" },
    { name: "조별리그 3차전", kind: "GROUP" }, { name: "조별리그 4차전", kind: "GROUP" },
    { name: "조별리그 5차전", kind: "GROUP" },
    { name: "슈퍼라운드 1차전", kind: "SUPER" }, { name: "슈퍼라운드 2차전", kind: "SUPER" },
    { name: "결승", kind: "FINAL" },
  ],
  OLYMPIC: [
    { name: "조별리그 1차전", kind: "GROUP" }, { name: "조별리그 2차전", kind: "GROUP" },
    { name: "녹아웃 스테이지", kind: "KNOCKOUT" }, { name: "패자부활전", kind: "KNOCKOUT" },
    { name: "준결승", kind: "KNOCKOUT" }, { name: "결승", kind: "FINAL" },
  ],
  WBC: [
    { name: "1라운드 1차전", kind: "GROUP" }, { name: "1라운드 2차전", kind: "GROUP" },
    { name: "1라운드 3차전", kind: "GROUP" }, { name: "1라운드 4차전", kind: "GROUP" },
    { name: "8강", kind: "KNOCKOUT" }, { name: "준결승", kind: "KNOCKOUT" },
    { name: "결승", kind: "FINAL" },
  ],
};

/** 3·4위전이 있는 대회 — WBC는 없다(2023년부터 폐지) */
export const HAS_BRONZE_GAME: Record<TournamentId, boolean> = {
  ASIAN_GAMES: true, PREMIER12: true, OLYMPIC: true, WBC: false,
};

const RIVALS: Record<TournamentId, string[]> = {
  ASIAN_GAMES: ["대만", "일본", "중국", "홍콩", "태국", "필리핀"],
  PREMIER12: ["일본", "대만", "베네수엘라", "멕시코", "네덜란드", "미국", "도미니카"],
  OLYMPIC: ["일본", "미국", "도미니카", "이스라엘", "멕시코", "네덜란드"],
  WBC: ["일본", "미국", "도미니카", "쿠바", "베네수엘라", "푸에르토리코", "호주", "체코"],
};

/** 대회 진행 — 경기를 하나씩 치른다 */
export function simTournament(
  s: GameState, t: Tournament, rng: RNG,
): IntlResult {
  const p = s.player;
  // 대표팀 전력 = 선수 기량 + 난수. 아시안게임은 상대가 약하다
  const fieldStrength = t.id === "ASIAN_GAMES" ? 0.72 : t.id === "PREMIER12" ? 0.5 : 0.38;
  const roll = rng.next() * 0.75 + fieldStrength * 0.25 + (overall(p) - 78) * 0.004;

  let rank: number;
  if (roll >= 0.78) rank = 1;
  else if (roll >= 0.64) rank = 2;
  else if (roll >= 0.52) rank = 3;
  else if (roll >= 0.36) rank = 4;
  else rank = rng.int(5, 8);

  // WBC는 3·4위전이 없어 동메달 자체가 없다
  const medal = rank === 1 ? "금" : rank === 2 ? "은"
    : rank === 3 && HAS_BRONZE_GAME[t.id] ? "동" : null;

  // 순위에 맞춰 대진을 구성한다
  const full = SCHEDULE[t.id];
  const groupish = full.filter((x) => x.kind === "GROUP" || x.kind === "SUPER");
  const knockout = full.filter((x) => x.kind === "KNOCKOUT");
  const finalStage = full[full.length - 1];

  /**
   * 대회를 어디까지 갔는가에 맞춰 실제 치른 경기를 만든다.
   * 조별리그는 이기고 지고를 섞고, 녹아웃부터는 순위가 곧 결과다.
   */
  const bracket: { stage: Stage; won: boolean }[] = [];
  const pushGroup = (winRate: number) => {
    for (const st of groupish) bracket.push({ stage: st, won: rng.chance(winRate) });
  };
  /**
   * 조별 성적과 진출 여부를 맞춘다 — 전승인데 떨어지고 전패인데 결승에 갔다 (실제로 겪음).
   * 마지막 경기부터 뒤집는다. 난수는 더 쓰지 않는다.
   */
  const fitGroup = (kind: StageKind, min: number, max: number) => {
    const list = bracket.filter((x) => x.stage.kind === kind);
    let w = list.filter((x) => x.won).length;
    for (const x of [...list].reverse()) {
      if (w < min && !x.won) { x.won = true; w++; }
      else if (w > max && x.won) { x.won = false; w--; }
    }
  };
  const groups = full.filter((x) => x.kind === "GROUP").length, supers = groupish.length - groups;
  /** 올림픽 — 녹아웃을 이기면 바로 준결승이고, 졌을 때만 패자부활전을 치른다 */
  const pushKnockout = (final: boolean) => {
    const second = !bracket.every((x) => x.won);
    for (const st of knockout) {
      if (st.name === "패자부활전" && !second) continue;
      const lose = st === knockout[knockout.length - 1] ? !final : second && st.name === "녹아웃 스테이지";
      bracket.push({ stage: st, won: !lose });
    }
  };

  if (rank <= 2) {
    pushGroup(0.72);
    fitGroup("GROUP", Math.ceil(groups / 2), groups);
    fitGroup("SUPER", Math.ceil(supers / 2), supers);
    pushKnockout(true);
    bracket.push({ stage: finalStage, won: rank === 1 });
  } else if (rank <= 4) {
    pushGroup(0.66);
    fitGroup("GROUP", Math.ceil(groups / 2), groups);
    fitGroup("SUPER", 0, supers - 1);
    // 준결승(마지막 녹아웃)에서 진다
    pushKnockout(false);
    if (HAS_BRONZE_GAME[t.id]) {
      bracket.push({ stage: { name: "3·4위전", kind: "FINAL" }, won: rank === 3 });
    }
  } else {
    // 조별리그에서 떨어진다 — 녹아웃 무대를 밟지 못한다
    for (const st of full.filter((x) => x.kind === "GROUP")) {
      bracket.push({ stage: st, won: rng.chance(0.38) });
    }
    fitGroup("GROUP", 0, Math.floor(groups / 2));
  }

  const pool = rng.shuffle(RIVALS[t.id]);
  const extraAdj = t.id === "ASIAN_GAMES" ? 2 : -8;
  const games: IntlGame[] = [];
  const lines: StatLine[] = [];

  // 투수는 모든 경기에 나가지 않는다 — 선발은 2~3경기 중 한 번, 불펜은 대부분 등판
  const isSP = p.kind === "PITCHER" && p.position === "SP";
  const appearEvery = p.kind === "HITTER" ? 1 : isSP ? 3 : 1;
  const reliefSkip = p.kind === "PITCHER" && !isSP ? 0.25 : 0;

  for (let i = 0; i < bracket.length; i++) {
    const { stage, won } = bracket[i];
    const appeared = p.kind === "HITTER"
      ? true
      : (i % appearEvery === 0) && !rng.chance(reliefSkip);

    const base = {
      player: p, level: "KBO" as const, teamPower: 80,
      availability: 1, rng, share: oneGameShare(p), extraAdj, minGames: 1,
    };
    const line: StatLine = !appeared
      ? emptyLine(p.kind)
      : p.kind === "HITTER"
        ? simHitter({ ...base, role: "주전" })
        : fitDecisions(simPitcher({ ...base, role: p.position === "SP" ? "선발" : p.position === "CP" ? "마무리" : "불펜" }), won ? 1 : 0, won ? 0 : 1);

    if (appeared) lines.push(line);

    // 내가 내준 점수보다 상대 득점이 적을 수는 없다
    const myEr = appeared && !isHitterLine(line) ? (line as PitcherLine).er : 0;
    const lo = rng.int(myEr, myEr + 4);
    const hi = lo + rng.int(1, 5);

    games.push({
      round: stage.name, stage: stage.kind, opponent: pool[i % pool.length], won,
      score: fitScore(won ? `${hi}-${lo}` : `${lo}-${hi}`, won, line),
      line, appeared,
    });
  }

  const total = lines.length ? mergeLines(lines) : emptyLine(p.kind);
  const exempted =
    (t.id === "ASIAN_GAMES" && medal === "금") ||
    (t.id === "OLYMPIC" && medal !== null);

  return {
    year: s.year,
    tournamentId: t.id,
    tournamentName: t.name,
    rank, medal, line: total, games, exempted,
    note: intlNote(medal, rank, total),
  };
}

/** 대회를 한 줄로 — 승부처를 얹은 뒤에도 다시 부른다. 문구만 옛 기록에 남았다 (실제로 겪음) */
export function intlNote(medal: string | null, rank: number, l: StatLine): string {
  const perf = isHitterLine(l)
    ? `${l.g}경기 타율 ${l.avg.toFixed(3).replace(/^0/, "")} ${l.hr}홈런`
    : `${l.g}경기 ${fmtIP(l.ip)}이닝 평균자책 ${l.era.toFixed(2)}`;
  return `${medal ? `${medal}메달` : `${rank}위`} · ${perf}`;
}

/* ------------------------------------------------------------------ */
/* 병역                                                                */
/* ------------------------------------------------------------------ */

/** 병역을 해결해야 하는 마지노선 나이 */
export const MILITARY_DEADLINE = 28;

export interface MilitaryOption {
  id: "SANGMU" | "ACTIVE";
  name: string;
  desc: string;
  seasons: number;
  effect: string;
}

export const MILITARY_OPTIONS: MilitaryOption[] = [
  {
    id: "SANGMU",
    name: "상무 야구단 입대",
    desc: "국군체육부대에서 퓨처스리그 경기를 계속 뛴다. 실전 감각을 유지할 수 있다.",
    seasons: 1.5,
    effect: "18개월(1.5시즌) 퓨처스 · 능력치 소폭 성장",
  },
  {
    id: "ACTIVE",
    name: "현역 입대",
    desc: "야구를 완전히 떠나 1년 6개월을 복무한다. 돌아왔을 때 몸이 예전 같지 않다.",
    seasons: 1.5,
    effect: "18개월(1.5시즌) 결장 · 능력치 하락 · 이듬해 후반기 복귀",
  },
];

export const isServing = (m: MilitaryStatus) => m === "SANGMU" || m === "ACTIVE";

/** 상무 지원 가능 여부 (마지노선 전 자발적 입대) */
/** 상무 지원은 커리어에서 두 번까지 — 모집 시기가 정해져 있어 무한정 두드릴 수 없다 */
export const SANGMU_MAX_TRIES = 2;

export function canVolunteer(s: GameState): boolean {
  return s.military === "PENDING"
    && s.player.age >= 22 && s.player.age < MILITARY_DEADLINE
    && (s.sangmuTries ?? 0) < SANGMU_MAX_TRIES;
}

/** 올해 떨어져도 내년에 또 지원할 수 있는가 — 스물일곱이면 내년은 입영 통지다 */
export function canRetrySangmu(s: GameState): boolean {
  return s.military === "PENDING" && s.player.age + 1 < MILITARY_DEADLINE && (s.sangmuTries ?? 0) < SANGMU_MAX_TRIES;
}

/**
 * 상무 야구단 선발 확률.
 *
 * 상무는 지원한다고 다 가는 곳이 아니다 — 해마다 정원이 있고 경쟁이 붙는다.
 * 1군에서 검증된 선수가 유리하고, 나이가 많으면 뽑을 이유가 줄어든다.
 */
export function sangmuOdds(s: GameState, ovr: number): number {
  const kbo = s.seasons.filter((r) => r.level === "KBO");
  const last = kbo[kbo.length - 1];
  const war = last?.line.war ?? 0;
  // 1군 경력이 없으면 서류에서 밀린다
  const proven = kbo.length >= 2 ? 0.12 : kbo.length === 1 ? 0.05 : 0;
  const age = s.player.age <= 24 ? 0.07 : s.player.age <= 26 ? 0.03 : -0.06;
  return clamp(0.06 + (ovr - 72) * 0.013 + war * 0.03 + proven + age, 0.04, 0.48);
}

/** 현역 복무로 인한 능력치 손실 */
export function applyActiveServiceDecay(p: Player, rng: RNG, keys: string[], set: (k: string, v: number) => void, get: (k: string) => number) {
  for (const k of keys) {
    const loss = k === "durability" || k === "mental" ? rng.float(0, 1.5) : rng.float(1.5, 4.5);
    set(k, clamp(Math.round(get(k) - loss), 15, 120));
  }
}

/**
 * 승부처가 걸리는 경기.
 *
 * 대회의 **마지막 경기**가 아니라 **마지막으로 나간 경기**다 —
 * 투수는 등판하지 않는 경기가 있어서, 그냥 마지막 경기에 걸면
 * 나가지도 않은 결승전에서 "9회 2사 만루"를 맞는다. (실제로 겪음)
 * 한 경기도 못 나갔으면 -1 — 그 대회엔 승부처가 없다.
 *
 * 중계의 끼워 넣는 자리(`broadcast.tsx`)와 기록을 얹는 자리(`career.ts`)가
 * 같은 경기를 가리켜야 하므로 여기 한 곳에서만 고른다.
 */
export function clutchGameIndex(games: readonly IntlGame[]): number {
  for (let i = games.length - 1; i >= 0; i--) if (games[i].appeared) return i;
  return -1;
}
