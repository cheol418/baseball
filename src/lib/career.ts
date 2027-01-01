import { RNG, clamp, n50 } from "./rng";
import { TEAMS, teamById } from "./teams";
import {
  ABILITY_LABEL, ABILITY_MAX, abilityKeys, restyle, styleBasis, styleOf, TRAINING_PATHS, developmentRate, getAb,
  grow, HELL_LIMIT, hellOdds, injuryRiskMultiplier, makeTrainingOptions, overall, reviseUpside, rollTrainGrade,
  potentialOverall, POSITION_LABEL, setAb,
} from "./player";
import { fitScore, thirds,
  emptyLine, HALF_SHARE, isHitterLine, judgeAllStar, judgeAwards, LEVEL_GAMES, leagueLeaders, MAJOR_TITLES, mergeLines, TITLE_STAT,
  simAllStarGame, simHitter, simPitcher,
} from "./sim";
import { exitReason, farewellScene, honorLine } from "./farewell";
import {
  ADVICE_TAKEN, HOF_CUT, advanceHofVote, legacyContext, newHofVote, resolveSecondLife,
} from "./legacy";
import type { Clutch, ClutchResult } from "./clutch";
import type { DuelEnd } from "./duel";
import { applyClutchToLine, fitClutchScene, resolveClutch, rollClutch, rollStageClutch } from "./clutch";
import { judgeMonthForm, potmOdds } from "./form";
import { RESOLVES, resolveEffect } from "./resolve";
import { rollBarracks, serviceOptionById } from "./military";
import { ABILITIES, abilityById, mergeEffects, type AbilityContext } from "./ability";
import { advanceSquad, blockerOf, competeAdjust, makeSquad, type Mate } from "./squad";
import { makeManager, managerFit, managerStyle, managerView, leaveReason, noteRank, trustOnChange } from "./manager";
import { isFinal, newStandings, playMonth, recordText, rowOf, tableOf } from "./standings";
import { advanceLeague, newLeague, powerOf, projectedRanks, teamPhase } from "./league";
import { howHurt, INJURY_NAMES, injuryRisk, type InjuryRisk, type InjuryStory } from "./injury";
import { josa } from "./josa";
import { applyInterview, INTERVIEWS, mediaContext, pickInterview } from "./media";
import { advanceRivals, makeRivals, settleTitles } from "./rivals";
import { PS_CUT, evenNote, simPostseason } from "./postseason";
import { canStage, clutchGameWon } from "./psgame";
import {
  defaultRoleOf, isEverydayRole, isFranchiseRole, isRotationRole, minorRoleOf, roleShift, roleTier,
} from "./roles";
import { placementScore, simAmateurSeason } from "./amateur";
import { collegeByName, collegeOffers, schoolOf } from "./school";
import { chainByKey, pickChain } from "./events";
import { startPitches } from "./pitches";
import { judgeSeasonGoal, makeSeasonGoal, milestoneCheer, newMilestones, rollFeats, seasonsAtLevel } from "./records";
import {
  MILITARY_DEADLINE, MILITARY_OPTIONS, TOURNAMENTS, canRetrySangmu, canVolunteer, clutchGameIndex,
  canQuitNational, intlNote, isCalledUp, isServing, sangmuOdds, SANGMU_MAX_TRIES, simTournament, tournamentOf,
} from "./national";
import type {
  AmateurTournament, Cheer, GameState, HitterLine, LevelTag, LogEntry, AbsenceWhy, MonthLine, Negotiation,
  NegotiationOption, Offer, PitcherLine, Player, SeasonRecord, StatLine, Team,
  Notice, SecondLifeId, TournamentSlot, TransferTarget, TrainingOption,
} from "./types";

export const START_YEAR = 2026;
export const MIN_SALARY = 3000; // 만원
export const MAX_SALARY = 300000; // 30억 (리그 상한)
/**
 * 리그 연봉 상한. FA 이전에 따로 걸던 상한(10억)은 없앴다 —
 * 벽에 부딪혀 "협상해도 안 오른다"가 되는 대신, 인상 폭 자체를 눌러 억제한다.
 */
export const FA_SERVICE = 8;

export const formatMoney = (man: number) => {
  if (man >= 10000) {
    const eok = man / 10000;
    return `${eok % 1 === 0 ? eok : eok.toFixed(1)}억원`;
  }
  return `${Math.round(man).toLocaleString()}만원`;
};

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** 유저가 반드시 확인하고 넘어가야 하는 통보를 큐에 쌓는다 */
function notify(s: GameState, n: Omit<Notice, "id">) {
  // 신뢰·동료는 소수로 쌓인다 — "30.9800000"이 그대로 떴다 (실제로 겪음)
  const tidy = (v: string) => (/^-?\d+\.\d{2,}$/.test(v) ? `${Math.round(Number(v))}` : v);
  s.notices = [...(s.notices ?? []), {
    id: `${s.year}-${(s.notices?.length ?? 0)}-${n.title}`, ...n,
    title: josa(n.title), body: josa(n.body),
    change: n.change?.map((c) => ({ ...c, from: tidy(c.from), to: tidy(c.to) })),
  }];
}

/**
 * 그해에 이룬 것을 **한 장에 모아** 축하한다.
 *
 * 이정표와 대기록은 총평 안의 작은 상자와 로그로만 지나가, 통산 500탈삼진을
 * 넘은 해에도 아무 일이 없는 것 같았다. 그렇다고 하나마다 세우면 좋은 해일수록
 * 확인을 여러 번 누르게 된다 — 특수능력까지 묶어 한 번만 멈춘다.
 */
function celebrate(s: GameState, cheers: Cheer[]) {
  if (!cheers.length) return;
  notify(s, {
    icon: "🎉", eyebrow: "Milestone", title: cheers.length > 1 ? `${cheers.length}가지를 이뤘습니다` : "해냈습니다",
    body: "", tone: "epic",
    cheers: cheers.map((c) => ({ ...c, title: josa(c.title), sub: c.sub && josa(c.sub) })),
  });
}

/**
 * 기록의 안전망 — 정상 커리어가 닿으면 안 되는 수다.
 *
 * 240으로 두었더니 절반이 넘는 커리어가 여기 걸려, 은퇴하고 돌아보면
 * **고교 우승과 드래프트와 첫 1군이 지워져 있었다** (실제로 겪음).
 * 다 남겨도 커리어당 중앙 245줄 · 최대 380줄 안쪽이다 (`scripts/logkeep.ts`).
 */
const LOG_MAX = 600;

function log(s: GameState, e: Omit<LogEntry, "year">) {
  s.logs.unshift({ year: s.year, ...e, title: josa(e.title), body: josa(e.body) });
  if (s.logs.length > LOG_MAX) s.logs.pop();
}

/**
 * 올스타전 결과를 소식에 적는다.
 *
 * 승부처가 걸린 경기는 **선택이 끝난 뒤에** 부른다 — 9회 2사를 고르기도 전에
 * 소식란에 최종 스코어가 떠 있으면 고를 이유가 없어진다.
 */
function logAllStarGame(s: GameState, ag: NonNullable<GameState["allStarGame"]>) {
  if (ag.mvp) {
    log(s, { icon: "🌟", title: "올스타전 MVP", tone: "epic", body: `${ag.side}의 ${ag.score} 승리를 이끌며 올스타전 MVP에 선정되었습니다.` });
  } else {
    log(s, {
      icon: "🎪", title: `올스타전 ${ag.won ? "승리" : "패배"}`, tone: "neutral",
      body: `${ag.side} 소속으로 ${ag.opponent}와(과) 맞붙어 ${ag.score}로 ${ag.won ? "이겼습니다" : "졌습니다"}.`,
    });
  }
}

/* ------------------------------------------------------------------ */
/* 새 게임                                                              */
/* ------------------------------------------------------------------ */

export function newGame(player: Player, wishTeamId: string, seed: number, schoolName = ""): GameState {
  if (player.kind === "PITCHER") player = { ...player, pitches: player.pitches ?? startPitches(player) };
  return {
    id: `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    seed,
    createdAt: Date.now(),
    year: START_YEAR,
    phase: "HS_SEASON",
    player,
    contract: null,
    seasons: [],
    logs: [{
      year: START_YEAR, icon: "🌱", title: "고교 3학년, 마지막 시즌", tone: "neutral",
      body: `${player.name} 선수의 야구 인생이 시작됩니다. 이번 시즌 활약이 드래프트 순위를 좌우합니다.`,
    }],
    serviceYears: 0,
    faUsed: 0,
    draftPick: null,
    draftMissed: false,
    wishTeamId,
    schoolName,
    college: "",
    pendingTraining: null,
    pendingOffers: null,
    lastSeasonIndex: null,

    monthLines: null,
    pendingClutch: null,
    clutchResult: null,
    liveHalf: null,
    retireRefusedYear: null,
    rookieDeal: null,
    halfLine: null,
    seasonLine: null,
    seasonLevel: null,
    seasonRole: null,
    seasonAvailability: 1,
    allStar: false,
    allStarGame: null,
    potmMonths: null,
    seasonNote: null,
    ovrAtSeasonStart: overall(player),
    teamRank: null,
    postseason: null,

    trust: 55,
    teammate: 55,

    military: "PENDING",
    militaryLeft: 0,
    intlResults: [],
    nationalQuit: null,

    pendingNegotiation: null,
    pendingTransfers: null,
    pendingTournament: null,
    intlJoined: false,
    pendingEvent: null,
    chains: [],
    seenEvents: [],
    nextSeasonAvailability: 1,
    seasonGoal: null,
    pendingTrade: null,
    kboShare: 0,
    calledUpThisSeason: false,
    transferRequested: false,
  };
}

/* ------------------------------------------------------------------ */
/* 부상 / 보직                                                          */
/* ------------------------------------------------------------------ */

/**
 * 부상.
 *
 * 결장을 "시즌의 30%"처럼 비율로 쓰면, 옆에 붙는 "1군에서 85%를 보냈다"와
 * 분모가 달라 모순처럼 읽힌다. 둘 다 **경기 수**로 말한다.
 * 시즌 경기 수는 레벨마다 다르다(고교 24 · 대학 38 · 2군 110 · 1군 144).
 */
function rollInjury(
  p: Player, rng: RNG,
  /** 한 시즌에 다칠 확률 — 화면에 적는 값과 같은 식이다 (`injury.ts`의 `injuryRisk`) */
  chance: number,
  /** 결장 기간 배수 — "회복력"이 짧게 만든다 */
  missMul = 1,
): { availability: number; name: string | null } {
  if (!rng.chance(chance)) return { availability: 1, name: null };

  const severity = rng.weighted(["경미", "중간", "심각"], [55, 32, 13]);
  const miss = clamp((severity === "경미" ? rng.float(0.05, 0.18)
    : severity === "중간" ? rng.float(0.2, 0.45) : rng.float(0.5, 0.85)) * missMul, 0.03, 0.9);
  const inj = rng.pick(INJURY_NAMES);
  if (severity === "심각") {
    setAb(p.abilities, "durability" as never, clamp(getAb(p.abilities, "durability" as never) - rng.int(2, 6), 10, ABILITY_MAX));
  }
  return { availability: 1 - miss, name: `${inj}(${severity})` };
}

/**
 * 부상 한 줄. 경기 수는 **실제로 빠지는 만큼** 적는다.
 *
 * 부상 하나의 결장만 적었더니, 캠프 부상·지난해 재활과 겹쳐 예순 경기를 빠진 해에도
 * "약 19경기"라 했고, 참고 뛰는 각오가 덮은 해에는 144경기를 다 뛰고도
 * "11경기를 결장"이라 했다. (둘 다 실제로 겪음)
 */
/** 부상 이름과 위험에서 이야기를 짓는다. 학생도 프로도 여기를 지난다 */
function injuryStory(p: Player, year: number, named: string | null, risk: InjuryRisk): InjuryStory {
  const name = named?.split("(")[0] ?? null;
  return {
    name, grade: named?.match(/\((.+)\)/)?.[1] ?? null,
    how: name ? howHurt(name, p, year) : null, when: null,
    risks: name ? risk.factors.filter((f) => f.pts > 0).slice(0, 3).map((f) => f.label) : [],
    chance: Math.round(risk.chance * 100), before: null, beforeGames: 0,
  };
}

/** 개막부터 비운 몸이 언제 돌아오는가 — "5월" */
function backMonth(avail: number[]): string {
  const i = avail.findIndex((v) => v > OUT_ALL_MONTH);
  return i < 0 ? "시즌 안에는 어렵습니다" : i === 0 ? `${SEASON_MONTHS[0].label} 중` : SEASON_MONTHS[i].label;
}

function injuryNote(name: string, avail: number, level: LevelTag, stacked: boolean): string {
  const missed = Math.round(LEVEL_GAMES[level] * (1 - avail));
  if (missed < 1) return `${name} — 참고 뛰어 한 경기도 거르지 않았습니다.`;
  return `${name}${stacked ? "에 덜 나은 몸까지 겹쳐" : " —"} 약 ${missed}경기를 결장했습니다 (${LEVEL_GAMES[level]}경기 기준).`;
}

export function assignRole(
  p: Player, team: Team, serviceYears: number, trust: number, rng: RNG, proYears = 99,
  /**
   * 자리 경쟁 보정 (`squad.ts`의 `competeAdjust`).
   * 내 경쟁자가 이 팀의 보통 경쟁자보다 센가 약한가 — **절대 기량 차이가 아니다.**
   * `bar`가 이미 평균적인 경쟁을 품고 있어서, 절대 차이를 얹으면 두 번 센다.
   */
  compete = 0,
  /** 올해 그 팀의 전력 (`powerOf`) — 안 주면 상수를 쓴다 */
  livePower?: number,
): { level: LevelTag; role: string } {
  const ovr = overall(p);
  // 전력은 상수가 아니다 — 올해 값을 받아 쓴다 (`league.ts`)
  const power = livePower ?? team.power;
  const bar = 73 + (power - 65) * 0.2 - (team.youth - 55) * 0.06;
  const bonus = (serviceYears >= 3 ? 2.5 : 0) + (trust - 55) * 0.075;

  // 구단은 검증되지 않은 신인을 바로 1군에 올리지 않는다.
  // 프로에서 한 해씩 보낼수록 이 할인이 줄어든다 — 고졸이 2군을 거치는 이유.
  const unproven = proYears <= 0 ? 8.5 : proYears === 1 ? 4.6 : proYears === 2 ? 2 : 0;
  // 나이가 어릴수록 천천히 키운다 (대졸은 이 감점이 없다)
  const youth = p.age <= 19 ? 4.4 : p.age <= 21 ? 2.5 : 0;

  const v = ovr + bonus - unproven - youth + compete + rng.float(-2, 2);

  if (p.kind === "PITCHER") {
    if (p.position === "CP") {
      if (v >= bar + 2.5) return { level: "KBO", role: "마무리" };
      if (v >= bar - 3) return { level: "KBO", role: "필승조" };
      if (v >= bar - 8) return { level: "KBO", role: "불펜" };
      if (v >= bar - 12.5) return { level: "KBO", role: "추격조" };
      return { level: "MINOR", role: "불펜" };
    }
    if (p.position === "SP") {
      if (v >= bar + 16) return { level: "KBO", role: "에이스" };
      if (v >= bar + 9) return { level: "KBO", role: "1선발" };
      if (v >= bar) return { level: "KBO", role: "선발" };
      if (v >= bar - 6) return { level: "KBO", role: "5선발" };
      if (v >= bar - 14) return { level: "KBO", role: "불펜" };
      return { level: "MINOR", role: "선발" };
    }
    if (v >= bar + 8) return { level: "KBO", role: "필승조" };
    if (v >= bar + 2.5) return { level: "KBO", role: "불펜" };
    if (v >= bar - 10) return { level: "KBO", role: "추격조" };
    return { level: "MINOR", role: "불펜" };
  }
  if (v >= bar + 17) return { level: "KBO", role: "간판타자" };
  if (v >= bar + 11) return { level: "KBO", role: "핵심타자" };
  if (v >= bar + 5) return { level: "KBO", role: "주전" };
  if (v >= bar - 2.5) return { level: "KBO", role: "준주전" };
  if (v >= bar - 11) return { level: "KBO", role: "백업" };
  return { level: "MINOR", role: "주전" };
}

/**
 * 월별 경기 배분 (정규시즌 전체를 1로 봤을 때).
 * KBO는 3월 말 개막 ~ 10월 초 종료, 7월 중순 올스타 브레이크.
 */
export const H1_MONTHS = [
  { key: "4", label: "4월", share: 0.15 },
  { key: "5", label: "5월", share: 0.16 },
  { key: "6", label: "6월", share: 0.15 },
  { key: "7", label: "7월", share: 0.14 },
] as const;

export const H2_MONTHS = [
  { key: "8", label: "8월", share: 0.16 },
  { key: "9", label: "9월", share: 0.15 },
  { key: "10", label: "10월", share: 0.09 },
] as const;

/** 세 대학을 정하는 열쇠 — 화면을 다시 그려도 같은 셋이 나온다 */
export const collegeKey = (s: GameState) => `${s.player.name}${s.player.number}${s.wishTeamId}`;

/** 직전 아마추어 시즌의 전국대회 성적에 따른 성장 배수 */
function amateurDevBonus(s: GameState): number {
  const rec = [...s.seasons].reverse().find((r) => r.tournaments?.length);
  if (!rec?.tournaments) return 1;
  const total = rec.tournaments.reduce((a, t) => a + placementScore(t.placement), 0);
  // 대학은 실전을 얼마나 맡기는가가 성장을 가른다 — 강호는 대회로, 약체는 출전으로 큰다
  return clamp(1 + (total - 6) * 0.045, 0.76, 1.32) * (rec.level === "COLLEGE" ? collegeDev(s) : 1);
}

const collegeDev = (s: GameState) => collegeByName(s.college)?.dev ?? 1;

/** 스프링캠프의 성장 배수 — 화면과 엔진이 같은 값을 본다 */
export function campRate(s: GameState): number {
  const prev = s.seasons[s.seasons.length - 1];
  return developmentRate(prev?.level ?? null, prev?.role ?? null, prev?.age ?? s.player.age)
    * (prev?.level === "COLLEGE" ? collegeDev(s) : 1);
}

const defaultRole = (p: Player) =>
  defaultRoleOf(p);

/* ------------------------------------------------------------------ */
/* 커리어 이벤트 (자동 트레이드 제거 — 이적은 유저가 신청한다)            */
/* ------------------------------------------------------------------ */

export interface EventDef {
  id: string; title: string; icon: string; tone: LogEntry["tone"]; weight: number;
  when: (s: GameState) => boolean;
  body: (s: GameState) => string;
  apply: (s: GameState, rng: RNG) => void;
}

/** 가장 센 능력과 가장 약한 능력 — 글과 계산이 같은 것을 가리켜야 한다 */
const edgeAb = (s: GameState, top: boolean) => abilityKeys(s.player.kind)
  .reduce((a, b) => ((top ? getAb(s.player.abilities, a) > getAb(s.player.abilities, b) : getAb(s.player.abilities, a) < getAb(s.player.abilities, b)) ? a : b));

export const EVENTS: EventDef[] = [
  {
    id: "mentor", icon: "🧑‍🏫", title: "베테랑의 조언", tone: "good", weight: 14,
    when: (s) => s.player.age <= 27,
    body: (s) => `팀 베테랑에게 기술을 전수받았습니다. 약점이던 ${ABILITY_LABEL[edgeAb(s, false)]}이(가) 조금 나아졌습니다.`,
    apply: (s, rng) => {
      const weakest = edgeAb(s, false);
      setAb(s.player.abilities, weakest, clamp(getAb(s.player.abilities, weakest) + rng.int(2, 5), 0, ABILITY_MAX));
      s.teammate = clamp(s.teammate + rng.int(2, 5), 0, 100);
    },
  },
  {
    id: "slump", icon: "🌧️", title: "컨디션 난조", tone: "bad", weight: 13,
    // 잘한 해에는 부진이 아니라 지친 몸 이야기다 — MVP를 받은 해에 "부진이 이어졌습니다"가 떴다 (실제로 겪음)
    when: () => true,
    body: (s) => (s.seasons[s.seasons.length - 1]?.line.war ?? 0) >= 2
      ? "긴 시즌을 치르며 몸이 무거워졌습니다. 컨디션이 크게 떨어졌습니다."
      : "원인을 알 수 없는 부진이 이어졌습니다. 컨디션이 크게 떨어졌습니다.",
    apply: (s, rng) => { s.player.condition = clamp(s.player.condition - rng.int(12, 25), 20, 100); },
  },
  {
    id: "breakout", icon: "⚡", title: "각성", tone: "epic", weight: 8,
    when: (s) => s.player.age <= 29,
    body: (s) => `무언가를 깨달았습니다. 주무기인 ${ABILITY_LABEL[edgeAb(s, true)]}이(가) 한 단계 올라섰습니다.`,
    apply: (s, rng) => {
      const best = edgeAb(s, true);
      setAb(s.player.abilities, best, clamp(getAb(s.player.abilities, best) + rng.int(4, 8), 0, ABILITY_MAX));
      setAb(s.player.potential, best, clamp(getAb(s.player.potential, best) + rng.int(2, 6), 0, ABILITY_MAX));
    },
  },
  {
    id: "cf", icon: "📺", title: "광고 촬영", tone: "good", weight: 10,
    when: (s) => s.player.fame >= 35,
    body: () => "대형 광고 모델로 발탁되었습니다. 인지도가 상승했습니다.",
    apply: (s, rng) => { s.player.fame = clamp(s.player.fame + rng.int(5, 12), 0, 100); },
  },
  {
    id: "scandal", icon: "🚨", title: "구설수", tone: "bad", weight: 7,
    when: (s) => s.player.fame >= 30,
    body: () => "사생활 논란으로 여론이 나빠졌습니다. 구단 신뢰가 흔들립니다.",
    apply: (s, rng) => {
      s.player.fame = clamp(s.player.fame - rng.int(8, 18), 0, 100);
      s.trust = clamp(s.trust - rng.int(6, 14), 0, 100);
    },
  },
  {
    id: "coach", icon: "🧪", title: "새 코치 부임", tone: "good", weight: 10,
    when: () => true,
    body: () => "새로 부임한 코치와 궁합이 좋습니다. 몸 상태가 올라왔습니다.",
    apply: (s, rng) => { s.player.condition = clamp(s.player.condition + rng.int(8, 16), 0, 100); },
  },
  {
    id: "clubhouse", icon: "🤝", title: "클럽하우스 리더", tone: "good", weight: 9,
    when: (s) => s.player.age >= 28 && s.serviceYears >= 4,
    body: () => "라커룸에서 후배들을 이끄는 역할을 맡았습니다.",
    apply: (s, rng) => {
      s.teammate = clamp(s.teammate + rng.int(5, 10), 0, 100);
      s.trust = clamp(s.trust + rng.int(3, 7), 0, 100);
    },
  },
];

function rollEvent(s: GameState, rng: RNG) {
  if (!rng.chance(0.45)) return;
  const pool = EVENTS.filter((e) => e.when(s));
  if (!pool.length) return;
  const ev = rng.weighted(pool, pool.map((e) => e.weight));
  const body = ev.body(s);
  ev.apply(s, rng);
  log(s, { icon: ev.icon, title: ev.title, body, tone: ev.tone });
}

/* ------------------------------------------------------------------ */
/* 드래프트                                                             */
/* ------------------------------------------------------------------ */

/** 지명 가능성 점수 */
export function draftScore(s: GameState): number {
  const ovr = overall(s.player);
  const pot = potentialOverall(s.player);
  const amateur = s.seasons.filter((x) => x.level === "HS" || x.level === "COLLEGE");
  const last = amateur[amateur.length - 1];
  // 성적. 이 항이 작으면 "타율 .261에 WAR −0.2인데 상위 지명"이 나온다 —
  // 아마추어 리그 평균(타자 OPS .70 / 투수 ERA 4.2) 대비로 폭을 넓게 잡는다.
  let perf = 0;
  if (last) {
    if (isHitterLine(last.line)) {
      perf = (last.line.ops - 0.70) * 42 + last.line.hr * 0.9 + last.line.war * 2.4;
    } else {
      const q = last.line as PitcherLine;
      /**
       * 투수는 **또래 투수와 견준 비율**로 본다.
       * 탈삼진 개수와 WAR를 그대로 더하니 누가 던져도 점수가 쌓여, 선발의 85%가
       * 1라운드에 뽑혔다 (실제로 겪음 — `scripts/draftpit.ts`).
       */
      perf = (last.level === "HS" ? 6 : 9) + ((last.level === "HS" ? 2.5 : 3.0) - q.era) * 4 + (q.k9 - 7.4) * 2;
    }
  }
  // 전국대회에서 큰 무대를 밟은 경험은 스카우트 평가에 직접 반영된다.
  // 가장 최근 아마추어 시즌을 본다 (대학에 갔다면 대학 성적)
  const lastTourney = [...amateur].reverse().find((x) => x.tournaments?.length);
  const tourneyBonus = lastTourney?.tournaments
    ? lastTourney.tournaments.reduce((a, t) => a + placementScore(t.placement), 0) * 0.9
      + lastTourney.awards.length * 3
    : 0;
  // 스카우트는 지금의 기량만이 아니라 나이 대비 성장 여지를 본다.
  // 같은 능력치라면 고졸이 대졸보다 훨씬 높게 평가받는다 — 실제 드래프트와 같은 이유.
  const upside = s.player.age <= 18 ? 5.5 : s.player.age <= 19 ? 4.5 : s.player.age <= 20 ? 2.5 : s.player.age <= 21 ? 1 : 0;
  // 어릴수록 잠재력의 비중이 커진다
  const potWeight = s.player.age <= 19 ? 0.28 : s.player.age <= 21 ? 0.24 : 0.2;

  return ovr * 0.55 + pot * potWeight + perf + s.player.fame * 0.12 + tourneyBonus + upside;
}

/** UI에 보여줄 지명 확률과 예상 라운드 */
export function draftForecast(s: GameState) {
  const score = draftScore(s);
  const odds = clamp((score - 54) / 34, 0.02, 0.96);
  const round =
    score >= 91 ? "1라운드 상위" : score >= 84 ? "1라운드" : score >= 78 ? "2~3라운드"
    : score >= 72 ? "4~6라운드" : score >= 66 ? "7~9라운드" : score >= 59 ? "10라운드" : "미지명 유력";
  /**
   * 희망 구단에 갈 확률도 같이 내준다.
   * 예상 지명 순위를 밴드 가운데 값으로 바꿔 넣는다 — 잘할수록 원하는 곳에
   * 갈 여지가 커진다는 걸 화면에서 보여주려면 숫자가 있어야 한다.
   */
  const expectedPick =
    score >= 91 ? 2 : score >= 84 ? 6 : score >= 78 ? 20
    : score >= 72 ? 45 : score >= 66 ? 75 : score >= 59 ? 95 : 100;
  const wish = teamById(s.wishTeamId);
  return { odds, round, wishOdds: wishOdds(expectedPick, wish.youth), wishName: wish.short };
}

function runDraft(s: GameState, rng: RNG) {
  // 어린 선수일수록 스카우트 평가가 크게 갈린다 — 대박도 쪽박도 고졸에서 나온다
  const spread = s.player.age <= 19 ? 5.5 : s.player.age <= 21 ? 4 : 3;
  const score = draftScore(s) + rng.normal() * spread;
  let overallPick: number;
  if (score >= 91) overallPick = rng.int(1, 3);
  else if (score >= 84) overallPick = rng.int(1, 10);
  else if (score >= 78) overallPick = rng.int(5, 20);
  else if (score >= 72) overallPick = rng.int(15, 40);
  else if (score >= 66) overallPick = rng.int(30, 70);
  else if (score >= 59) overallPick = rng.int(60, 100);
  else overallPick = 0;

  const collegeSeasons = s.seasons.filter((x) => x.level === "COLLEGE").length;

  if (overallPick === 0) {
    // 고교 졸업 직후 미지명이면 대학 진학으로 재도전할 수 있다.
    // 같은 해에 드래프트를 다시 신청할 수는 없다 (무한 재도전 방지).
    if (collegeSeasons === 0 && !s.draftMissed) {
      s.draftMissed = true;
      log(s, {
        icon: "💔", title: "미지명", tone: "bad",
        body: "지명을 받지 못했습니다. 대학에 진학해 다시 도전하거나, 육성선수로 입단할 수 있습니다.",
      });
      s.phase = "PATH_CHOICE";
      return;
    }
    log(s, {
      icon: "💔", title: "미지명", tone: "bad",
      body: "끝내 지명을 받지 못했습니다. 육성선수(신고선수)로 입단해 바닥부터 시작합니다.",
    });
    const team = rng.pick(TEAMS.filter((t) => t.youth >= 55));
    s.draftPick = { round: 0, overall: 0, teamId: team.id };
    s.contract = { teamId: team.id, salary: MIN_SALARY, years: 1, remaining: 1, role: "육성선수" };
    s.rookieDeal = {
      teamId: team.id, round: 0, overall: 0,
      bonus: 0, salary: MIN_SALARY, role: "육성선수", wish: false,
    };
    return;
  }

  const round = Math.ceil(overallPick / 10);
  const wish = teamById(s.wishTeamId);
  /**
   * 희망 구단에 갈 확률.
   *
   * 잘할수록(= 지명 순위가 높을수록) 원하는 곳에 갈 여지가 커진다.
   * 실패했을 때 **희망 구단을 후보에서 뺀다** — 넣어두면 모든 순위에
   * 1/10이 덤으로 붙어 차이가 뭉개진다. 실제로 1~10순위 35.5% vs
   * 31순위~ 39.8%로 순위와 무관하게 나왔다. (실제로 겪음)
   */
  const wishChance = wishOdds(overallPick, wish.youth);
  const others = TEAMS.filter((t) => t.id !== wish.id);
  const team = rng.chance(wishChance) ? wish : rng.pick(others);
  const bonus = Math.round(clamp(45000 - overallPick * 430, 3000, 50000) / 500) * 500;

  s.draftPick = { round, overall: overallPick, teamId: team.id };
  s.contract = { teamId: team.id, salary: MIN_SALARY, years: 1, remaining: 1, role: "신인" };
  // 계약 조건은 문장으로만 흘려보내지 않고 그대로 보관한다 — 서명 화면에 띄운다
  s.rookieDeal = {
    teamId: team.id, round, overall: overallPick,
    bonus, salary: MIN_SALARY, role: "신인", wish: team.id === wish.id,
  };
  s.player.fame = clamp(s.player.fame + Math.max(0, 30 - overallPick), 0, 100);
  s.trust = clamp(s.trust + Math.max(0, 18 - overallPick * 0.4), 0, 100);

  log(s, {
    icon: overallPick <= 3 ? "🌟" : "🎉",
    title: `${round}라운드 전체 ${overallPick}순위 지명`,
    tone: overallPick <= 10 ? "epic" : "good",
    body: `${team.name}의 지명을 받았습니다. 계약금 ${formatMoney(bonus)}, 첫해 연봉 ${formatMoney(MIN_SALARY)}${team.id === wish.id ? " — 희망 구단 입단에 성공했습니다!" : ""}`,
  });
}

/* ------------------------------------------------------------------ */
/* 연봉 협상                                                            */
/* ------------------------------------------------------------------ */

export function buildNegotiation(s: GameState, rec: SeasonRecord): Negotiation {
  const prev = s.contract?.salary ?? MIN_SALARY;
  const war = rec.line.war;
  const star = s.player.trait === "star" ? 1.1 : 1;

  // 타이틀은 크게, 올스타는 가볍게 쳐준다
  const awardWeight = rec.awards.reduce((a, x) =>
    a + (x.includes("MVP") ? 0.26 : MAJOR_TITLES.includes(x) ? 0.14
      : x === "신인왕" || x === "골든글러브" ? 0.10 : 0.035), 0);

  // 태극마크와 올스타전 활약도 몸값이다
  const intlWeight = s.intlResults
    .filter((r) => r.year === rec.year)
    .reduce((a, r) => a + (r.medal === "금" ? 0.14 : r.medal ? 0.09 : 0.035), 0);
  const asWeight = rec.allStarGame?.mvp ? 0.08 : 0;
  // 병역을 해결한 선수는 공백 위험이 없어 그만큼 값이 붙는다
  const milWeight = s.military === "EXEMPT" ? 0.07 : s.military === "DONE" ? 0.04 : 0;
  // 팀 내 입지 — 간판으로 대우받는 선수는 성적이 같아도 대접이 다르다
  const roleWeight = isFranchiseRole(rec.role) ? 0.16
    : roleTier(rec.role) >= 5 ? 0.09
      : roleTier(rec.role) >= 4 ? 0.04 : 0;

  /**
   * 눈에 보이는 성적. WAR만 보면 지명타자·1루수가 같은 활약을 하고도
   * 구조적으로 헐값이 된다 — 구단은 홈런과 타점으로도 지갑을 연다.
   */
  const l = rec.line as HitterLine & PitcherLine;
  const statWeight = l.pa !== undefined
    ? Math.max(0, l.hr - 22) * 0.007 + Math.max(0, l.rbi - 85) * 0.0016
      + Math.max(0, (l.avg - 0.305) * 1.1) + Math.max(0, (l.ops - 0.870) * 0.8)
    : Math.max(0, l.w - 11) * 0.015 + Math.max(0, l.sv - 22) * 0.008
      + Math.max(0, l.hld - 20) * 0.006 + Math.max(0, (3.70 - l.era) * 0.07)
      + Math.max(0, l.ip - 155) * 0.0008;

  // 젊을수록 앞으로가 길어 값을 더 쳐준다
  const ageWeight = s.player.age <= 25 ? 0.08 : s.player.age <= 28 ? 0.04
    : s.player.age <= 31 ? 0 : s.player.age <= 34 ? -0.05 : -0.10;

  // 가을야구에서의 활약과 우승 반지
  const ps = rec.ps;
  const psWeight = (rec.champion ? 0.06 : 0)
    + (ps ? clamp(ps.line.war * 0.05, 0, 0.08) : 0);

  // 한 시즌을 온전히 뛰었는가 — 자주 빠지면 구단이 값을 낮춘다
  const healthWeight = clamp((s.seasonAvailability - 0.82) * 0.35, -0.12, 0.04);

  // 인지도는 티켓·굿즈로 이어진다
  const fameWeight = clamp((s.player.fame - 55) * 0.0016, -0.05, 0.08);

  /**
   * 은퇴를 권했는데 선수가 더 뛰겠다고 한 해.
   * 구단은 잡을 생각이 없다 — 깎아서 내밀고, 버텨봐야 잘 안 먹힌다.
   */
  const refused = s.retireRefusedYear === s.year;

  let mult = 0.95 + clamp(war * 0.055, -0.3, 0.45)
    + awardWeight + intlWeight + asWeight + milWeight + roleWeight
    + statWeight + ageWeight + psWeight + healthWeight + fameWeight;
  if (rec.level !== "KBO") mult = Math.min(mult, 1.05);
  if (s.serviceYears <= 2) mult = Math.min(mult, 2.4);
  // 실제 KBO 연봉 구조 — 최저연봉 근처는 조금만 잘해도 크게 오르고,
  // 고액이 될수록 같은 성적으로 올릴 수 있는 폭이 급격히 줄어든다
  if (prev < 10000) mult = 1 + (mult - 1) * 2.2;
  else if (prev < 20000) mult = 1 + (mult - 1) * 1.5;
  else if (prev < 50000) mult = 1 + (mult - 1) * 0.85;
  else if (prev < 100000) mult = 1 + (mult - 1) * 0.5;
  else if (prev < 200000) mult = 1 + (mult - 1) * 0.28;
  else mult = 1 + (mult - 1) * 0.15;
  if (s.player.age >= 34) mult = Math.min(mult, 1.15);
  mult *= 0.94 + (s.trust / 100) * 0.12;
  if (refused) mult = Math.min(mult * 0.62, 0.85);
  // 이미 고액이면 한 해 인상 폭에 제동이 걸린다
  if (prev >= 100000) mult = Math.min(mult, 1.55);
  else if (prev >= 50000) mult = Math.min(mult, 1.9);

  // FA 이전에는 구단이 값을 크게 부르지 않는다
  const cap = MAX_SALARY;

  // 인상률만으로는 연봉이 복리로 불어나 결국 상한에 붙는다.
  // 실제 구단은 "지금 이 선수의 값어치"를 기준으로 다시 계산하므로,
  // 직전 연봉에서 출발한 금액을 적정 몸값 쪽으로 끌어당긴다.
  /**
   * 적정 몸값 앵커.
   *
   * `marketValue()`는 리그 연봉 상한(30억)으로 잘려 나오므로, 여기에 0.30을
   * 곱하면 **앵커의 천장이 9억으로 고정된다.** 11억을 받는 선수는 MVP를 받아도
   * 앵커가 자기 연봉보다 낮아 끌려 내려갔다(대박 시즌의 89%가 삭감 제안).
   * 몸값 계산에는 연봉 상한을 씌우지 않는다 — 상한은 지급액의 한계이지
   * 값어치의 한계가 아니다. 최종 제시액에만 상한을 건다.
   */
  const fair = clamp(marketValue(s, MAX_SALARY * 3) * 0.30, MIN_SALARY, cap);
  const raised = prev * mult * star;
  // 연차가 쌓일수록 시장가에 가깝게 평가받는다
  const pull = clamp(0.22 + s.serviceYears * 0.035, 0.22, 0.55);
  let offer = clamp(
    Math.round((raised * (1 - pull) + fair * pull) / 100) * 100,
    MIN_SALARY, cap,
  );

  /**
   * 구단은 잘한 선수의 연봉을 깎지 않는다.
   * 실제 KBO에서 삭감은 성적이 나빴거나 거의 못 뛴 선수에게만 일어난다.
   * 계산이 어떻게 나오든 이 선은 지킨다.
   */
  const earnedRaise = !refused && rec.level === "KBO"
    && (war >= 2.5 || awardWeight >= 0.10 || rec.awards.some((x) => x.includes("MVP")));
  // 전역하고 반 시즌만 뛴 해는 총량으로 깎지 않는다
  const backFromArmy = !refused && rec.level === "KBO" && s.seasons[s.seasons.length - 2]?.level === "ARMY" && war >= 0.5;
  if (earnedRaise || backFromArmy) offer = Math.max(offer, Math.min(prev, cap));

  // 성적이 좋을수록 재협상 성공 확률이 높다
  const leverage = clamp(
    (0.32 + war * 0.07 + (awardWeight + intlWeight + asWeight) * 0.5 + (s.trust - 55) * 0.004)
      * (refused ? 0.35 : 1),
    0.05, 0.85,
  );

  /** 만원 단위로 다듬고 상·하한을 지킨다 */
  const money = (v: number) => clamp(Math.round(v / 100) * 100, MIN_SALARY, cap);

  /**
   * 결렬 시 내려갈 수 있는 바닥.
   *
   * **구단이 인상을 제시한 해에는 작년 금액 아래로 내려가지 않는다.**
   * 성적이 좋아 2.9억 → 5.5억을 불러 놓고, 요구가 거절됐다고 2.9억으로
   * 물리는 구단은 없다. 손해는 "작년보다 적어지는 것"이 아니라
   * **"받을 수 있었던 제시액을 놓치는 것"**이다.
   * 구단이 삭감을 제시한 해에는 바닥이 없다 — 그해엔 더 깎일 수 있다.
   */
  const failFloor = offer > prev ? prev : 0;

  const options: NegotiationOption[] = [
    {
      id: "accept", label: "구단 제시액 수용",
      desc: "군말 없이 사인한다. 구단과의 관계가 좋아진다.",
      odds: 1, onSuccess: offer, onFail: offer, trustOnSuccess: 3, trustOnFail: 0,
    },
    {
      id: "push", label: "재협상 요구",
      desc: "성적을 근거로 인상을 요구한다. 무리하면 관계가 나빠진다.",
      odds: leverage,
      onSuccess: money(offer * 1.14),
      /**
       * 결렬의 대가는 **구단 제시액 대비**로 잰다. 직전 연봉 대비가 아니다.
       *
       * 잘한 시즌에는 구단이 이미 큰 인상을 제시한다(2.9억 → 5.5억).
       * 여기서 요구가 거절됐다고 작년 금액으로 되돌아가면, 성적이 좋을수록
       * 도박의 손해가 커지는 거꾸로 된 구조가 된다. 실제 구단도 한 번
       * 부른 값을 그렇게 물리지는 않는다 — 다만 괘씸죄로 조금 깎는다.
       * 깎는 폭은 근거의 세기(성공률)를 따라간다.
       *
       * 그리고 **구단이 인상을 제시한 해에는 작년 아래로 내려가지 않는다.**
       * (사용자 지적: "성적이 좋아서 금액이 오를 텐데 작년보다 적어지는 건 이상하다")
       */
      onFail: money(Math.max(offer * (0.88 + leverage * 0.08), failFloor)),
      trustOnSuccess: -2, trustOnFail: -8,
    },
    {
      id: "arbitration", label: "연봉조정 신청",
      desc: "구단과 끝까지 맞선다. 이기면 크게 오르지만 지면 타격이 크다.",
      odds: clamp(leverage * 0.55, 0.05, 0.55),
      onSuccess: money(offer * 1.40),
      // 조정은 판을 키운 만큼 지면 더 깎인다 — 바닥은 같다(작년 아래로는 안 간다)
      onFail: money(Math.max(offer * (0.74 + leverage * 0.08), failFloor)),
      trustOnSuccess: -8, trustOnFail: -20,
    },
  ];
  return { offer, previous: prev, options };
}

/* ------------------------------------------------------------------ */
/* FA / 이적 신청                                                       */
/* ------------------------------------------------------------------ */

export function marketValue(s: GameState, ceiling = MAX_SALARY): number {
  const recent = s.seasons.filter((x) => x.level === "KBO").slice(-3);
  const recentWar = recent.reduce((a, b) => a + b.line.war, 0) / Math.max(1, recent.length);
  const ovr = overall(s.player);
  const ageP = clamp(1.25 - (s.player.age - 28) * 0.075, 0.35, 1.3);
  // 미필은 군 공백 위험이 있어 구단이 값을 낮게 부른다
  const milFactor = s.military === "PENDING" ? 0.82 : 1;
  // 태극마크 경력은 시장에서 프리미엄이 붙는다
  const medals = s.intlResults.filter((r) => r.medal).length;
  const intlFactor = 1 + Math.min(0.15, medals * 0.04);

  /**
   * 구단은 WAR로만 지갑을 열지 않는다.
   * 홈런왕·타점왕을 수비 가치가 낮다는 이유로 싸게 사지는 못하므로
   * **눈에 보이는 성적**을 따로 친다. 이게 없으면 지명타자·1루수가
   * 같은 활약을 하고도 구조적으로 헐값이 된다.
   */
  let counting = 0;
  for (const r of recent) {
    const l = r.line as HitterLine & PitcherLine;
    if (l.pa !== undefined) {
      counting += Math.max(0, l.hr - 20) * 210 + Math.max(0, l.rbi - 80) * 42
        + Math.max(0, (l.ops - 0.83) * 14000);
    } else {
      counting += Math.max(0, l.w - 10) * 480 + Math.max(0, l.sv - 20) * 260
        + Math.max(0, (3.9 - l.era) * 1600);
    }
  }
  counting /= Math.max(1, recent.length);
  // 타이틀은 몸값의 가장 확실한 근거다
  const titles = recent.reduce((a, r) =>
    a + r.awards.filter((x) => x.endsWith("왕") || x.includes("MVP")).length, 0);

  return clamp(
    (recentWar * 9000 + (ovr - 72) * 1200 + s.player.fame * 250 + counting + titles * 4200)
      * ageP * milFactor * intlFactor,
    4000, ceiling,
  );
}

/**
 * 구단마다 계약을 짜는 방식이 다르다.
 *
 * 전에는 총액이 한 상한(180억)에 다 같이 붙어 다섯 구단이 똑같은 제안을 냈다.
 * 금액만 바꿔서는 고를 이유가 안 생긴다 — **모양**이 달라야 한다.
 *  · 전액 보장   총액은 덜 주지만 옵션이 거의 없다
 *  · 옵션 승부   총액은 가장 크지만 상당액이 조건부다
 *  · 장기 안정   길게 묶는 대신 연봉이 낮다
 *  · 단기 고액   짧게 끊는 대신 연봉이 세다
 */
type DealStyle = "GUARANTEED" | "INCENTIVE" | "LONG" | "SHORT";

const STYLE_NOTE: Record<DealStyle, string> = {
  GUARANTEED: "전액 보장 — 옵션 없이 안겨준다",
  INCENTIVE: "옵션 승부 — 총액은 크지만 조건부가 많다",
  LONG: "장기 안정 — 길게 묶는 대신 연봉이 낮다",
  SHORT: "단기 고액 — 짧게 끊고 연봉을 높인다",
};

/**
 * 옵션 조건 — 계약서에 적는 글과 시즌 뒤의 판정이 **같은 줄에서** 나온다.
 * 글은 열다섯 가지인데 판정은 늘 "400타석 + WAR 2.0"이라, 26세이브를 하고도 미달이 됐다 (실제로 겪음).
 */
const isTitle = (a: string) => a !== "골든글러브" && MAJOR_TITLES.includes(a);
const HIT_TERMS: [string, (l: HitterLine, awards: string[]) => boolean][] = [
  ["시즌 400타석 + WAR 2.0 달성 시 연 지급", (l) => l.pa >= 400 && l.war >= 2],
  ["시즌 120경기 출장 시 연 지급", (l) => l.g >= 120],
  ["OPS .820 이상 달성 시 연 지급", (l) => l.pa >= 200 && l.ops >= 0.82],
  ["400타석 + 골든글러브 수상 시 지급", (l, a) => l.pa >= 400 && a.includes("골든글러브")],
  ["시즌 20홈런 달성 시 연 지급", (l) => l.hr >= 20],
  ["시즌 130안타 달성 시 연 지급", (l) => l.h >= 130],
];
const PIT_TERMS: [string, (l: PitcherLine, awards: string[]) => boolean][] = [
  ["시즌 120이닝 + WAR 1.5 달성 시 연 지급", (l) => l.ip >= 120 && l.war >= 1.5],
  ["시즌 150이닝 달성 시 연 지급", (l) => l.ip >= 150],
  ["평균자책점 3.50 이하 달성 시 연 지급", (l) => l.ip >= 30 && l.era <= 3.5],
  ["시즌 10승 달성 시 연 지급", (l) => l.w >= 10],
  ["규정이닝 + 타이틀 수상 시 지급", (l, a) => l.ip >= 144 && a.some(isTitle)],
  ["시즌 50경기 등판 시 연 지급", (l) => l.g >= 50],
  ["시즌 40경기 + WAR 1.0 달성 시 연 지급", (l) => l.g >= 40 && l.war >= 1],
  ["시즌 25세이브(또는 20홀드) 달성 시 연 지급", (l) => l.sv >= 25 || l.hld >= 20],
  ["시즌 20홀드 달성 시 연 지급", (l) => l.hld >= 20],
  ["50경기 + 세이브·홀드 타이틀 수상 시 지급", (l, a) => l.g >= 50 && a.some((x) => x === "세이브왕" || x === "홀드왕")],
];

/** 계약서에 적힌 조건을 채웠는가. 조건을 적어 두지 않은 예전 계약은 첫 줄로 본다 */
export function incentiveMet(term: string | undefined, line: StatLine, awards: string[]): boolean {
  if (isHitterLine(line)) return (HIT_TERMS.find(([t]) => t === term) ?? HIT_TERMS[0])[1](line, awards);
  const known = PIT_TERMS.find(([t]) => t === term);
  return known ? known[1](line, awards) : (line.ip >= 120 || line.g >= 40) && line.war >= 1.5;
}

/** 옵션 조건도 구단마다 다르게 건다 */
function incentiveTerms(p: Player, rng: RNG): string {
  // 보직이 채울 수 있는 조건만 건다 — 마무리에게 "150이닝"이 붙었다 (실제로 겪음)
  if (p.kind === "HITTER") {
    const slugger = getAb(p.abilities, "power" as never) >= 84;
    return rng.pick([...HIT_TERMS.slice(0, 4), HIT_TERMS[slugger ? 4 : 5]])[0];
  }
  if (p.position === "SP") return rng.pick(PIT_TERMS.slice(0, 5))[0];
  return rng.pick([PIT_TERMS[5], PIT_TERMS[6], PIT_TERMS[2], PIT_TERMS[p.position === "CP" ? 7 : 8], PIT_TERMS[9]])[0];
}

function buildOffer(s: GameState, t: Team, base: number, ageP: number, rng: RNG, homeTeam: boolean): Offer {
  const durability = getAb(s.player.abilities, "durability" as never);

  /**
   * 성향은 구단 성격에서 나온다 — 돈 많은 팀은 짧고 굵게,
   * 쪼들리는 팀은 옵션으로 미루고, 육성팀은 길게 묶는다.
   * 원소속팀은 그 선수를 겪어봤으니 보장으로 안긴다.
   */
  const style: DealStyle = homeTeam
    ? (rng.chance(0.75) ? "GUARANTEED" : "LONG")
    : rng.weighted(
      ["GUARANTEED", "INCENTIVE", "LONG", "SHORT"] as DealStyle[],
      [
        t.money >= 78 ? 28 : 10,
        t.money <= 62 ? 34 : 18,
        t.youth >= 68 ? 30 : 16,
        t.money >= 82 ? 28 : 14,
      ],
    );

  const fit = (homeTeam ? 1.02 : 0.78 + (t.money / 100) * 0.55 + rng.float(-0.14, 0.22))
    * (style === "INCENTIVE" ? 1.16 : style === "GUARANTEED" ? 0.9 : style === "SHORT" ? 0.88 : 1.04);

  const baseYears = homeTeam
    ? clamp(Math.round(ageP * 4), 1, 5)
    : clamp(Math.round(ageP * 4 + rng.float(-1, 1.4)), 1, 6);
  const years = clamp(
    style === "LONG" ? baseYears + rng.int(1, 2)
      : style === "SHORT" ? baseYears - rng.int(1, 2)
        : baseYears,
    1, 7,
  );

  // 상한은 연수에 따라 늘어난다 — 한 숫자로 묶어두면 모두 거기 붙는다
  const total = clamp(
    Math.round((base * years * fit) / 500) * 500,
    MIN_SALARY, MAX_SALARY * years * 1.5,
  );

  const optionRate = homeTeam
    ? clamp(0.015 + (s.player.age - 34) * 0.01 + (50 - durability) * 0.0018, 0, 0.10)
    : clamp(
      (style === "GUARANTEED" ? 0.03 : style === "INCENTIVE" ? 0.34 : 0.16)
      + (s.player.age - 30) * 0.018 + (55 - durability) * 0.0028
      + (70 - t.money) * 0.003 + rng.float(-0.03, 0.06),
      0.01, 0.52,
    );
  const incentive = Math.round((total * optionRate) / 500) * 500;
  // 계약금 비중도 성향을 탄다 — 단기 고액은 앞에서 크게 준다
  const bonusRate = style === "SHORT" ? 0.45 : style === "LONG" ? 0.24 : 0.35;
  const signingBonus = Math.round(((total - incentive) * bonusRate) / 500) * 500;
  const salary = clamp(
    Math.round((total - incentive - signingBonus) / years / 100) * 100,
    MIN_SALARY, MAX_SALARY,
  );
  const guaranteed = signingBonus + salary * years;

  return {
    teamId: t.id,
    salary, years, signingBonus, incentive,
    guaranteed, total: guaranteed + incentive,
    role: homeTeam ? (s.contract?.role ?? defaultRole(s.player)) : defaultRole(s.player),
    note: homeTeam ? "원소속팀 잔류"
      : powerOf(s, t.id) >= 72 ? "우승 도전권" : t.youth >= 70 ? "팀의 중심으로 기용"
        : s.player.kind === "HITTER" ? "주전 보장" : "1군 자리 보장",
    // 옵션이 조금이라도 붙었으면 "전액 보장"이 아니다 — 보장 98%와 나란히 떴다 (실제로 겪음)
    styleNote: style === "GUARANTEED" && incentive > 0 ? "보장 위주 — 옵션은 조금만 붙인다" : STYLE_NOTE[style],
    incentiveNote: incentive > 0
      ? incentiveTerms(s.player, rng)
      : "옵션 없음 — 전액 보장",
  };
}

/**
 * FA 등급.
 *
 * 실제 KBO는 **직전 연봉 순위**로 A·B·C를 나누고, 등급마다 영입 구단이
 * 원소속팀에 줘야 할 보상이 다르다. 보상이 무거울수록 붙는 구단이 줄어든다 —
 * 최고 대우를 받던 선수가 오히려 시장이 좁아지는 역설이 실제로 일어난다.
 *
 * 우리는 다른 선수들의 연봉을 시뮬레이션하지 않으므로 실제 KBO의
 * 순위 커트라인에 해당하는 금액대로 가른다(전체 30위 ≈ 5억 / 60위 ≈ 2.5억).
 */
export type FaGrade = "A" | "B" | "C";

export interface FaGradeInfo {
  grade: FaGrade;
  /** 영입 구단이 원소속팀에 줘야 하는 것 */
  compensation: string;
  /** 시장에 붙는 구단 수 */
  suitors: number;
  /** 보상 부담이 값을 깎는 정도 */
  discount: number;
}

export function faGradeOf(salary: number): FaGradeInfo {
  if (salary >= 50000) {
    return {
      grade: "A",
      compensation: "보호선수 20명 외 1명 + 직전 연봉 200% (또는 연봉 300%)",
      suitors: 2,
      discount: 0.88,
    };
  }
  if (salary >= 25000) {
    return {
      grade: "B",
      compensation: "보호선수 25명 외 1명 + 직전 연봉 100% (또는 연봉 200%)",
      suitors: 3,
      discount: 0.95,
    };
  }
  return {
    grade: "C",
    compensation: "직전 연봉 150% (선수 보상 없음)",
    suitors: 5,
    discount: 0.97,
  };
}

function makeFaOffers(s: GameState, rng: RNG): Offer[] {
  /**
   * FA 시장은 평시 몸값보다 훨씬 높게 형성된다 — 여러 구단이 동시에 붙기 때문이다.
   * 실제 2026 KBO FA의 **연평균 ÷ 직전 연봉** 배수:
   *   강백호 3.6 · 박찬호 4.4 · 이영하 7.2 · 박해민 2.7 · 김현수 3.3
   *   반면 30대 후반은 최형우 1.3 · 김재환 1.1 · 손아섭 0.2
   * 그래서 프리미엄을 얹되 나이가 많을수록 깎는다.
   */
  const age = s.player.age;
  /*
   * 전에는 총액에 180억 상한이 걸려 있어 프리미엄이 과해도 티가 나지 않았다.
   * 상한을 연수에 따라 풀면서 과대평가가 그대로 드러나 배수를 낮춘다.
   */
  const faPremium = age <= 29 ? 1.75 : age <= 32 ? 1.45 : age <= 34 ? 1.15 : age <= 36 ? 0.85 : 0.6;
  const prevSalary = s.contract?.salary ?? MIN_SALARY;
  // FA를 얻고도 작년보다 못 받는 제안은 (노장이 아닌 한) 현실적이지 않다
  const floor = age >= 35 ? prevSalary * 0.85 : prevSalary * 1.15;
  const base = Math.max(marketValue(s) * faPremium, floor);
  const ageP = clamp(1.25 - (s.player.age - 28) * 0.075, 0.35, 1.3);
  /*
   * 등급이 높을수록 보상이 무거워 붙는 구단이 줄고, 값도 그만큼 눌린다.
   * 원소속팀은 보상을 낼 일이 없으니 영향받지 않는다.
   */
  const fa = faGradeOf(prevSalary);
  /**
   * FA 시장에서도 희망 구단은 빠지지 않는다.
   *
   * 드래프트에서 못 갔다면, 이 자리가 그 팀에서 뛸 마지막 기회다.
   * 붙는 구단 수는 등급이 정하므로 늘리지 않고, **자리 하나를 먼저 준다.**
   */
  const pool = TEAMS.filter((t) => t.id !== s.contract?.teamId);
  const wishTeam = pool.find((t) => t.id === s.wishTeamId);
  const rest = rng.shuffle(pool.filter((t) => t.id !== wishTeam?.id));
  const candidates = (wishTeam ? [wishTeam, ...rest] : rest).slice(0, fa.suitors);
  const offers = candidates.map((t) => buildOffer(s, t, base * fa.discount, ageP, rng, false));
  // "팀의 얼굴"은 원소속팀이 더 크게 부른다
  if (s.contract) offers.unshift(buildOffer(s, teamById(s.contract.teamId), base * (mergeEffects(s.perks).faHome ?? 1), ageP, rng, true));
  return offers;
}

/** 이적 신청 대상 구단 목록 — 유저가 직접 골라 신청한다 */
/**
 * 국제대회 진행 — 대회마다 실제 개최 월이 다르다.
 * WBC 3월(PRE) · 올림픽 7월(MID) · 아시안게임 9월(LATE) · 프리미어12 11월(POST).
 * 지정한 시점에 열리는 대회가 아니면 아무 일도 하지 않는다.
 */
function runTournament(s: GameState, rng: RNG, slot: TournamentSlot) {
  if (!s.intlJoined || !s.pendingTournament) return;
  const t = TOURNAMENTS[s.pendingTournament];
  if (t.slot !== slot) return;

  const res = simTournament(s, t, rng);
  // 이미 병역을 마쳤거나 면제받았으면 또 면제되지 않는다
  if (s.military !== "PENDING") res.exempted = false;
  /**
   * 승부처는 **실제로 나간 마지막 경기**에 건다 — 나가지도 않은 경기의 9회는 없다.
   * 중계는 그 경기 카드 직전에 끼워 넣으므로, 같은 경기의 승패를 같이 넘겨
   * "역전 투런" 밑에 "패" 카드가 붙지 않게 한다.
   */
  const clutchGame = res.games[clutchGameIndex(res.games)];
  if (clutchGame) res.clutchSituation = rollStageClutch("INTL", s, rng, t.name, clutchGame.won, clutchGame.opponent, [], {
    round: clutchGame.round,
    lastGroup: clutchGame.stage === "GROUP" && !res.games.slice(res.games.indexOf(clutchGame) + 1).some((x) => x.stage === "GROUP"),
  });
  s.intlResults.push(res);
  s.player.fame = clamp(s.player.fame + (res.medal ? 9 : 4), 0, 100);
  if (res.exempted && s.military === "PENDING") {
    s.military = "EXEMPT";
    log(s, {
      icon: "🎖️", title: "병역 면제", tone: "epic",
      body: `${t.name} ${res.medal}메달로 병역 특례 대상이 되었습니다. 야구에만 집중할 수 있습니다.`,
    });
  }
  log(s, {
    icon: t.icon, title: `${t.name} ${res.medal ? `${res.medal}메달` : `${res.rank}위`}`,
    tone: res.medal ? "epic" : "neutral", body: `${t.month} 개최 · ${res.note}`,
  });
  s.intlJoined = false;
  s.pendingTournament = null;
}

/**
 * 포지션별 시장 가치 — 같은 성적이라도 수비 부담이 큰 자리일수록 대체가 어렵다.
 * 지명타자·1루수는 방망이만 보고 데려오므로 기준이 훨씬 높다.
 */
const POS_MARKET: Record<string, number> = {
  C: 8, SS: 6, "2B": 3, CF: 3, "3B": 2, LF: -3, RF: -3, "1B": -6, DH: -9,
  SP: 4, CP: 1, RP: -2,
};

/**
 * 시즌 개막 준비 — 보직 확정 · 부상 판정 · 구단 목표.
 * 스프링캠프를 마쳤을 때와, 전역해 후반기에 합류할 때 모두 이 경로를 탄다.
 *
 * `availCap`을 주면 그 비율만큼만 뛸 수 있다 (전역해 합류하는 후반기는 0.8).
 */
/** 이만큼도 못 뛰는 달은 통째로 빈 달이다 */
export const OUT_ALL_MONTH = 0.02;
/** 한 시즌의 달 순서 (전반기 4 + 후반기 3) */
const SEASON_MONTHS = [...H1_MONTHS, ...H2_MONTHS];

/**
 * 부상을 **달력 위에 놓는다.**
 *
 * 가동률(0~1)을 모든 달에 똑같이 곱하면, 113경기를 결장한 선수가
 * 일곱 달 내내 조금씩 뛴 것으로 찍힌다 — 월별 기록이 6.2이닝씩 고르게
 * 나오는 게 그 증거다. 실제 부상은 **연속된 몇 달을 통째로 지운다.**
 * 다친 달은 0에 가깝고, 성한 달은 제 몫을 다 뛴다.
 *
 * **까닭이 자리를 정한다.** 개막 전에 안고 온 것(지난해 재활 · 캠프 부상 · 전역)은
 * 시즌 앞에, 올해 새로 다친 것은 그 뒤에 놓는다. 하나로 뭉쳐 아무 달에나 놓았더니
 * 7월까지 다 뛴 선수에게 8월에 "지난 시즌 부상 때문에 나서지 못했습니다"가 떴다 (실제로 겪음).
 *
 * 반환값은 달마다의 가동률과 까닭이며, 달 비중으로 가중한 평균이
 * `seasonAvailability`와 같아지도록 맞춘다 — 시즌 총량은 그대로다.
 */
function injuryCalendar(
  /** 뛸 수 있는 달 가운데 잃는 몫 — 개막 전에 안고 온 것과 올해 새로 다친 것 */
  before: number, fresh: number, rng: RNG,
  opt: {
    /** 새로 다친 것도 개막부터 이어진다 — 말소하고도 4·5월을 던졌다 (실제로 겪음) */
    fromOpening?: boolean;
    /** 뛰기 시작하는 달. 전역하는 해는 8월이다 */
    first?: number;
    /** 비우지 않을 달 — 9월을 통째로 쉰다면서 9월 아시안게임을 뛰었다 (실제로 겪음) */
    keep?: number;
  } = {},
): { avail: number[]; why: AbsenceWhy[] } {
  const n = SEASON_MONTHS.length, first = opt.first ?? 0;
  const avail: number[] = Array(n).fill(1), why: AbsenceWhy[] = Array(n).fill(null);
  if (before + fresh <= 0.015) return { avail, why };

  const w = SEASON_MONTHS.map((m) => m.share as number);
  const scope = w.slice(first).reduce((a, b) => a + b, 0);
  /** 그 달에서 가져갈 수 있는 만큼 비우고, 모자란 몫을 돌려준다 */
  const empty = (i: number, need: number, tag: "before" | "fresh") => {
    const take = Math.min(need, avail[i] * w[i]);
    if (take <= 1e-9) return need;
    const left = clamp(avail[i] - take / w[i], 0, 1);
    // 두 까닭이 한 달에 겹치면 더 많이 비운 쪽을 적는다. 새로 다쳐 남은 경기까지 다 날아갔으면 그쪽이다
    if (!why[i] || take > (1 - avail[i]) * w[i] || left <= OUT_ALL_MONTH) why[i] = tag;
    avail[i] = left;
    return need - take;
  };

  // 안고 온 것은 **시즌 앞에서부터** 비운다
  let rest = before * scope;
  for (let i = first; i < n && rest > 1e-9; i++) rest = empty(i, rest, "before");

  if (fresh > 1e-9) {
    // 결장이 길수록 여러 달에 걸친다. 한 달치는 대략 1/7.
    const open = Math.max(first, avail.findIndex((v, i) => i >= first && v >= 1));
    const span = clamp(Math.round(fresh * (n - first) + rng.float(0, 0.9)), 1, n - open);
    const drawn = rng.int(open, n - span);
    let start = opt.fromOpening ? first : drawn;
    const k = opt.keep ?? -1;
    if (!opt.fromOpening && k >= start && k < start + span) {
      // 대회가 있는 달을 비켜 앞이나 뒤로 옮긴다. 자리가 없으면 그대로 둔다
      if (k + span < n) start = k + 1;
      else if (k - span >= open) start = k - span;
    }
    rest = fresh * scope;
    for (let i = start; i < start + span; i++) rest = empty(i, rest, "fresh");
    // 덜 비웠으면 구간 바로 앞뒤 달에서 마저 가져간다
    for (let d = 0; d < n && rest > 1e-9; d++) {
      for (const i of [start + span + d, start - 1 - d]) if (i >= first && i < n) rest = empty(i, rest, "fresh");
    }
  }
  // 없던 달도 셈에는 들어간다 — 가중 평균이 한 해의 가동률과 같아야 총량이 맞는다
  for (let i = 0; i < first; i++) avail[i] = clamp(1 - before - fresh, 0, 1);
  return { avail, why };
}

/**
 * 리그 판도를 그해로 넘긴다.
 *
 * 전력은 팀끼리 주고받는다 — **평균은 고정**이라 성적·입지·순위 기준선이
 * 밀리지 않는다. 내 팀이 크게 움직인 해는 알려준다.
 */
function refreshLeague(s: GameState, rng: RNG): number {
  if (!s.league) { s.league = newLeague(s.year); return 0; }
  /**
   * **밀린 해를 전부 따라잡는다.**
   * `openSeason`은 복무 중에는 불리지 않는다 — 한 해만 넘기면 열여덟 달을
   * 다녀온 뒤에도 리그가 한 살만 먹은 게 된다. (전역 화면에서 겪음)
   */
  const gap = Math.max(0, Math.min(s.year - s.league.year, 4));
  if (gap === 0) return 0;

  const myId = s.contract?.teamId;
  const was = myId ? powerOf(s, myId) : 0;
  for (let y = 1; y <= gap; y++) s.league = advanceLeague(s.league, rng, s.league.year + 1);
  if (!myId) return gap;

  const now = powerOf(s, myId);
  const moved = now - was;
  const rank = projectedRanks(s).find((x) => x.id === myId)?.rank ?? 5;
  if (Math.abs(moved) < 3.5) return gap;
  log(s, {
    icon: moved > 0 ? "📈" : "📉",
    title: moved > 0 ? "팀이 전력을 보강했다" : "팀이 약해졌다",
    tone: moved > 0 ? "good" : "bad",
    body: `${teamById(myId).short} 전력 ${was.toFixed(0)} → ${now.toFixed(0)}`
      + ` (리그 ${rank}위권 · ${teamPhase(s, myId)}).`,
  });
  return gap;
}

/**
 * 감독을 그해 상태로 맞춘다.
 *
 * 팀이 바뀌면 새 감독이고, 같은 팀이어도 성적이 나쁘면 갈린다.
 * **바뀌면 쌓아 둔 신뢰가 흔들린다** — 그게 이 시스템이 만드는 사건이다.
 */
/**
 * 팀이 바뀌면 감독과 동료를 **그 자리에서 비운다.**
 *
 * 둘 다 스프링캠프(`openSeason`)에서만 정리되는데, 이적은 스토브리그에
 * 일어난다 — 그 사이 몇 화면 동안 **새 팀인데 옛 팀 감독과 동료가 떠 있었다**
 * (실제로 겪음: 감독 소속 불일치 1016건). 비워 두면 화면도 안 그리고,
 * 다음 캠프에서 새 팀 것으로 만들어진다.
 */
function leaveTeam(s: GameState) {
  s.manager = null;
  s.squad = [];
  s.squadTeamId = null;
}

function refreshManager(s: GameState, rng: RNG, teamId: string, years = 1) {
  const cur = s.manager;
  const moved = !cur || cur.teamId !== teamId;
  // 지난해 순위표는 새 시즌이 열리기 전까지 남아 있다
  const table = s.standings;
  if (cur && !moved && table?.year === s.year - 1 && isFinal(table)) noteRank(cur, table.year, rowOf(table, teamId)?.rank);
  const why = cur && !moved ? leaveReason(cur, s, rng, years) : null;
  const fired = !!why;
  if (!moved && !fired) { if (cur) cur.seasons += years; return; }

  const next = makeManager(rng, teamId, s.year);
  const before = s.trust;
  s.manager = next;
  // 이적으로 팀이 바뀐 해는 이미 모든 게 리셋이라 따로 흔들지 않는다
  if (fired) s.trust = trustOnChange(s.trust, s);

  const st = managerStyle(next.styleId);
  log(s, {
    icon: "🧢", title: `${next.name} 감독 부임`, tone: "neutral",
    body: (fired ? `${cur!.name} 감독이 ${why}. ` : "") + `${st.name} — ${st.desc}. ${managerView(next, s)}.`
      + (fired ? ` 구단 신뢰 ${Math.round(before)} → ${Math.round(s.trust)}.` : ""),
  });
  if (fired) {
    notify(s, {
      icon: "🧢", eyebrow: "New Manager", title: `${next.name} 감독 부임`,
      tone: s.trust >= before ? "neutral" : "bad",
      body: `${cur!.name} 감독이 ${why}. 새 감독은 ${st.name} — ${st.desc}.`,
      change: [
        ...(cur!.styleId === next.styleId ? [] : [{ label: "감독 성향", from: managerStyle(cur!.styleId).name, to: st.name }]),
        { label: "구단 신뢰", from: `${before}`, to: `${s.trust}` },
        { label: "나를 보는 눈", from: "—", to: managerView(next, s) },
      ],
    });
  }
}

/**
 * 스쿼드를 그해 상태로 맞춘다.
 *
 * **팀이 바뀌면 통째로 새로 만든다** — 이적하면 아는 얼굴이 없는 게 맞다.
 * 같은 팀이면 한 해를 먹인다(성장·노쇠·은퇴·FA 이탈, 빈자리는 채운다).
 */
function refreshSquad(s: GameState, rng: RNG, teamId: string, years = 1) {
  const me = { kind: s.player.kind, position: s.player.position };
  if (!s.squad?.length || s.squadTeamId !== teamId) {
    s.squad = makeSquad(rng, me, s.year);
    s.squadTeamId = teamId;
    return;
  }
  const before = blockerOf(s.squad, me);
  const known = new Set(s.squad.map((m) => m.id));
  // 복무로 비운 해만큼 동료도 같이 늙는다
  const left: Mate[] = [];
  for (let y = 0; y < years; y++) {
    const step = advanceSquad(s.squad, rng, s.year, me);
    s.squad = step.squad;
    left.push(...step.left);
  }
  for (const m of left) {
    log(s, {
      icon: m.gone?.why === "은퇴" ? "🎽" : "✈️",
      title: `${m.name} ${m.gone?.why ?? "이탈"}`,
      tone: "neutral",
      body: `${m.player.age}세 ${POSITION_LABEL[m.position] ?? m.position}. ${
        m.gone?.why === "은퇴" ? "한 시대가 끝났습니다." : "팀을 떠납니다."
      } 그 자리를 누군가 채웁니다.`,
    });
  }

  /**
   * 내 자리를 막고 있던 사람이 바뀌었는가.
   *
   * 동료가 들고 나는 건 로그로 흘려보내지만, **내 자리가 걸린 변화**는
   * 멈춰서 알린다 — 이게 이 시스템이 만드는 이야기의 전부다.
   */
  const after = blockerOf(s.squad, me);
  if (before?.id !== after?.id) {
    const myOvr = overall(s.player);
    if (!after) {
      notify(s, {
        icon: "🚪", eyebrow: "Clubhouse", title: "자리가 비었다", tone: "epic",
        body: `${before?.name ?? "경쟁자"}이(가) 떠나며 ${POSITION_LABEL[s.player.position] ?? s.player.position} 자리를 다투는 사람이 없어졌습니다.`,
        change: [{ label: "경쟁자", from: before?.name ?? "—", to: "없음" }],
      });
    } else if (before && overall(after.player) < overall(before.player)) {
      notify(s, {
        icon: "🚪", eyebrow: "Clubhouse", title: "앞사람이 비켰다", tone: "good",
        body: `${before.name}이(가) 빠지고 ${after.name}(${overall(after.player)})이(가) 그 자리에 섰습니다. 전보다 넘기 쉬운 상대입니다.`,
        change: [{ label: "경쟁자", from: `${before.name} ${overall(before.player)}`, to: `${after.name} ${overall(after.player)}` }],
      });
    } else if (overall(after.player) > myOvr) {
      notify(s, {
        icon: "🧱", eyebrow: "Clubhouse", title: known.has(after.id) ? "동료가 치고 올라왔다" : "새 경쟁자", tone: "bad",
        body: `${after.name}(${after.player.age}세 · OVR ${overall(after.player)})이(가) ${POSITION_LABEL[s.player.position] ?? s.player.position} 자리를 보고 있습니다. 지금 나보다 앞섭니다.`,
        change: [{ label: "경쟁자", from: before?.name ?? "없음", to: after.name }, { label: "기량 차", from: `내 ${myOvr}`, to: `상대 ${overall(after.player)}` }],
      });
    }
  }
}

/**
 * 지금 내 자리를 막고 있는 사람에서 나온 보정.
 *
 * **신뢰를 여기서 또 더하지 않는다** — `assignRole`의 `bonus`가 이미
 * `(trust − 55) × 0.075`로 세고 있다. 모르고 ±2를 얹었더니 신뢰가 높은
 * 선수에게 늘 +1.7이 붙어 간판타자가 9% → 14%로 부풀었다 (실제로 겪음).
 *
 * 완장은 아직 어디에도 안 세므로 여기서 본다 — 구단이 주장에게 맡긴
 * 자리를 쉽게 빼지는 않는다.
 */
function competeOf(s: GameState, teamPower: number): number {
  const me = { kind: s.player.kind, position: s.player.position };
  const b = blockerOf(s.squad, me);
  const base = b ? competeAdjust(overall(b.player), teamPower) : 0;
  const captain = s.perks?.includes("leader") ? 1.5 : 0;
  // 감독이 나를 어떻게 보는가 — 성향은 반대되는 짝으로 둬 인구 평균이 0이다
  return base + captain + managerFit(s.manager, s);
}

function openSeason(s: GameState, rng: RNG, campInjury = 0, availCap = 1, campName = "") {
  const team = s.contract ? teamById(s.contract.teamId) : null;
  // 리그 → 감독 → 스쿼드 순으로 정리한다 — 뒤의 둘이 전력을 보기 때문
  const years = Math.max(1, refreshLeague(s, rng));
  if (team) { refreshManager(s, rng, team.id, years); refreshSquad(s, rng, team.id, years); }
  if (s.contract?.role === "육성선수") {
    s.seasonLevel = "MINOR";
    s.seasonRole = defaultRole(s.player);
  } else if (team) {
    // 프로에서 보낸 해 (1군·2군 모두 포함)
    const proYears = s.seasons.filter((r) => r.level === "KBO" || r.level === "MINOR").length;
    const { level, role } = assignRole(s.player, team, s.serviceYears, s.trust, rng, proYears, competeOf(s, powerOf(s, team.id)), powerOf(s, team.id));
    s.seasonLevel = level;
    s.seasonRole = role;
    s.contract!.role = role;
  }
  /**
   * 꿈꾸던 유니폼을 입고 있는가.
   *
   * 희망 구단에서 뛰는 해에는 마음가짐이 다르다 — 구단도 "우리 팀에 오고
   * 싶어 했던 선수"로 대한다. 크지 않지만 매 시즌 쌓여, 생성 화면의
   * 선택이 커리어 내내 살아 있게 한다.
   */
  if (s.contract?.teamId === s.wishTeamId) {
    s.trust = clamp(s.trust + 2, 0, 100);
    s.teammate = clamp(s.teammate + 2, 0, 100);
  }
  const PK = mergeEffects(s.perks);
  const risk = injuryRisk(s.player, s.seasonResolve, s.perks);
  const inj = rollInjury(s.player, rng, risk.chance, PK.missMul ?? 1);
  const carried = s.nextSeasonAvailability;
  s.seasonAvailability = clamp(
    inj.availability * (1 - campInjury) * carried * availCap, 0.05, 1,
  );
  s.nextSeasonAvailability = 1;
  s.seasonUsage = rng.next();
  s.rehab = false;
  // 출장을 늘리는 각오가 결장을 덮는다 — 달력도 안내도 덮고 남은 만큼만 비운다
  const real = clamp(s.seasonAvailability * Math.max(1, resolveEffect(s).playing), 0.05, 1);
  // 크게 다친 채 개막을 맞으면 1군 자리를 비운다. 그 결장은 개막부터 이어진다
  const sidelined = s.seasonLevel === "KBO" && s.seasonAvailability < 0.6 * availCap;
  const late = availCap < 1;
  const stacked = campInjury > 0 || carried < 1;
  // 말소될 만큼이면 둘을 가르지 않는다 — 한 덩어리로 개막부터 쉰다
  const old = sidelined && inj.name ? 0 : Math.min(1 - real, 1 - (1 - campInjury) * carried * availCap);
  const tourney = tournamentOf(s.year)?.slot;
  const fresh = Math.max(0, 1 - real - old);
  const cal = injuryCalendar(old, fresh, rng, {
    fromOpening: sidelined, first: late ? H1_MONTHS.length : 0,
    keep: tourney === "MID" ? H1_MONTHS.length - 1 : tourney === "LATE" ? H1_MONTHS.length + 1 : undefined,
  });
  s.monthAvail = cal.avail;
  s.monthWhy = cal.why;
  // 전역하는 해에는 뛸 수 있던 후반기에서 빠진 만큼만 센다
  const played = late ? 1 - fresh * H2_MONTHS.reduce((a, m) => a + m.share, 0) : real;
  s.seasonNote = inj.name ? injuryNote(inj.name, played, s.seasonLevel ?? "MINOR", stacked) : null;
  const G = LEVEL_GAMES[s.seasonLevel ?? "MINOR"];
  const hit = cal.why.findIndex((w, i) => w === "fresh" && cal.avail[i] < 0.9);
  // 새 부상과 한 덩어리가 됐으면 몫을 가를 수 없다 — 전부 캠프 탓이라고 하지 않는다
  const beforeGames = late || (inj.name && !old) ? 0 : Math.round(G * old);
  s.injury = !inj.name && !(campInjury > 0) && carried >= 1 ? null : {
    ...injuryStory(s.player, s.year, inj.name, risk),
    when: !inj.name ? null : sidelined && !late ? "개막 전" : hit >= 0 ? SEASON_MONTHS[hit].label : null,
    before: campInjury > 0 ? `스프링캠프에서 «${campName}» 훈련을 하다 다쳤습니다.`
      : carried < 1 ? "지난해 다친 몸을 완전히 회복하려고 개막을 늦췄습니다." : null,
    beforeGames,
  };

  // 크게 다치면 1군 엔트리를 비워야 한다 — 실제로도 재활은 2군에서 한다
  if (sidelined) {
    s.rehab = true;
    s.seasonLevel = "MINOR";
    s.seasonRole = minorRoleOf(s.player);
    if (s.contract) s.contract.role = s.seasonRole;
    // 가동률이 떨어지는 원인은 셋이다 — 시즌 부상뿐 아니라
    // 스프링캠프에서 다쳤거나, 지난 시즌 부상의 재활이 넘어왔을 수도 있다.
    // 시즌 부상만 전제하면 문구에 빈칸(null)이 박힌다. (실제로 겪음)
    const reason = s.seasonNote
      ?? (campInjury > 0 ? "스프링캠프에서 다친 몸이 아직 올라오지 않았습니다."
        : carried < 1 ? "지난 시즌 부상의 재활이 해를 넘겼습니다."
          : "몸 상태가 1군에서 뛸 수준에 미치지 못합니다.");
    notify(s, {
      icon: "🏥", eyebrow: "Injury", title: "부상자 명단 등재", tone: "bad",
      // 아직 개막 전이다 — 지나간 일처럼 적으면 뒤에 나오는 출장 기록과 부딪힌다
      body: `${s.injury?.how ? `${s.injury.how} ` : ""}${reason.replace("결장했습니다", "결장할 전망입니다")} 1군 엔트리에서 말소되고 2군에서 재활에 들어갑니다.`
        + " 몸이 올라오면 다시 콜업될 수 있습니다.",
      change: [
        { label: "소속", from: "1군", to: "2군 재활" },
        { label: "복귀", from: "—", to: backMonth(cal.avail) },
        ...(s.injury?.risks.length ? [{ label: "위험 요인", from: "—", to: s.injury.risks.join(" · ") }] : []),
      ],
    });
  } else if (campInjury > 0 && beforeGames >= 1) {
    // 기록 탭에만 적으니 4월에 왜 못 나오는지 몰랐다 — 다친 자리에서 말한다
    notify(s, {
      icon: "🏥", eyebrow: "Injury", title: "스프링캠프 부상", tone: "bad",
      body: `«${campName}» 훈련을 하다 다쳤습니다. 개막은 재활로 맞습니다.`,
      change: [
        { label: "결장", from: "—", to: `약 ${beforeGames}경기` },
        { label: "복귀", from: "—", to: backMonth(cal.avail) },
      ],
    });
  }
  s.kboShare = 0;
  s.seasonByLevel = undefined;
  // 1군에서 시즌을 시작하면 콜업 인상 대상이 아니다 (강등 후 복귀는 인상 없음)
  s.calledUpThisSeason = s.seasonLevel === "KBO";
  s.seasonGoal = makeSeasonGoal(s, rng);
  if (s.seasonGoal) {
    log(s, {
      icon: "🎯", title: "구단이 제시한 목표", tone: "neutral",
      body: `${s.seasonGoal.label} — ${s.seasonGoal.desc}`,
    });
  }
}

/** 희망 구단 입단 확률 — 드래프트 예측 화면에도 그대로 보여준다 */
export function wishOdds(overallPick: number, youth: number): number {
  return clamp(0.10 + (100 - overallPick) * 0.0032 + (youth - 55) * 0.005, 0.06, 0.48);
}

export function makeTransferTargets(s: GameState, rng: RNG): TransferTarget[] {
  if (!s.contract) return [];
  const value = marketValue(s);
  const ovr = overall(s.player);
  const age = s.player.age;
  // 전력 순으로 매긴 예상 순위 — 어느 팀에 가야 가을야구를 하는지 보여준다
  const ranked = [...TEAMS].sort((a, b) => powerOf(s, b.id) - powerOf(s, a.id));
  const rankOf = (id: string) => ranked.findIndex((t) => t.id === id) + 1;
  const recent = s.seasons.filter((x) => x.level === "KBO").slice(-2);
  const recentWar = recent.reduce((a, b) => a + b.line.war, 0) / Math.max(1, recent.length);

  return TEAMS.filter((t) => t.id !== s.contract!.teamId).map((t) => {
    // 기준선은 1군 주전(OVR 76) — 그 아래로는 시장이 빠르게 식는다
    const merit = (ovr - 76) * 3.4 + recentWar * 7.5;
    // 팀 성향: 육성 지향 구단은 기회를 주고, 자금력 있는 구단은 지갑을 연다
    const need = (t.youth - 55) * 0.28 + (t.money - 65) * 0.18;
    // 강팀은 확실한 전력감만 원한다 — 기량이 낮으면 오히려 관심이 식는다
    const contendFit = (ovr - 78) * (powerOf(s, t.id) - 68) * 0.045;
    // 서른을 넘기면 남은 전성기가 짧다 — 시장은 그 값을 깎는다
    const ageAdj = age <= 25 ? 5 : age <= 28 ? 1 : age === 29 ? -3 : -(age - 28) * 6;
    // 수비 가치가 없는 자리일수록 방망이 하나로만 평가받는다
    const posAdj = POS_MARKET[s.player.position] ?? 0;
    // 지금 연봉이 그 구단 지갑에 얼마나 부담인가
    const payload = -clamp((s.contract!.salary / 10000 - t.money * 0.12) * 1.6, 0, 30);
    /**
     * 희망 구단은 끝까지 따라다닌다.
     *
     * 드래프트에서 못 갔다고 그걸로 끝이면, 생성 화면의 희망 구단 선택은
     * "35% 확률로 거기 간다" 하나로 끝나는 장식이 된다.
     * 그 팀은 한 번 마음에 뒀던 선수를 계속 지켜본다 — 이적·FA 시장에서
     * 관심이 더 높다. 못 이룬 선택이 커리어 내내 살아 있게 한다.
     */
    const wishPull = t.id === s.wishTeamId && s.contract!.teamId !== s.wishTeamId ? 11 : 0;
    const interest = clamp(
      Math.round(
        38 + merit + need + contendFit + ageAdj + posAdj + payload + wishPull
        + s.player.fame * 0.08 + rng.float(-6, 6),
      ),
      3, 99,
    );
    // 원소속팀이 놓아주는가 — 신뢰가 낮을수록, 대체 가능한 선수일수록 쉽게 보낸다
    // 선수가 직접 이적을 요구한 상황이라 구단도 마냥 붙잡지는 못한다.
    // 다만 신뢰가 두텁고 간판으로 대우받는 선수일수록 놓아주기 싫어한다.
    const release = clamp(
      0.62 + (55 - s.trust) * 0.005 - Math.max(0, ovr - 80) * 0.013
      - (isFranchiseRole(s.contract!.role) ? 0.12 : roleTier(s.contract!.role) >= 5 ? 0.06 : 0),
      0.22, 0.9,
    );
    // 몸값을 감당할 수 있는 구단인가
    const afford = value > t.money * 2200 ? 0.68 : value > t.money * 1400 ? 0.86 : 1;
    // 관심이 확실할 때만 실제로 성사된다
    const odds = clamp(Math.pow(interest / 100, 2.1) * 1.35 * release * afford, 0.01, 0.85);
    const proYears = s.seasons.filter((r) => r.level === "KBO" || r.level === "MINOR").length;
    const { role, level } = assignRole(s.player, t, s.serviceYears, 55, new RNG(s.seed + t.id.charCodeAt(0)), proYears, 0, powerOf(s, t.id));

    const projRank = rankOf(t.id);
    return {
      teamId: t.id, interest, odds, role, level,
      power: Math.round(powerOf(s, t.id)), projRank,
      outlook: projRank <= 3 ? "우승 도전권"
        : projRank <= 6 ? "가을야구 경쟁"
          : t.youth >= 70 ? "리빌딩 — 기회는 많다" : "중하위권",
      note: interest >= 85 ? "최우선 영입 대상으로 꼽고 있다"
        : interest >= 68 ? "적극적으로 관심을 보인다"
        : interest >= 48 ? "영입을 검토할 만하다"
        : interest >= 30 ? "지켜보는 정도다"
        : "영입에 소극적이다",
    };
  }).sort((a, b) => b.interest - a.interest);
}

/* ------------------------------------------------------------------ */
/* 은퇴                                                                 */
/* ------------------------------------------------------------------ */

function shouldForceRetire(s: GameState): "AGE" | "MINOR" | "BUYOUT" | "CUT" | "BENCH" | null {
  const p = s.player;
  const ovr = overall(p);
  if (p.age >= 43) return "AGE";

  /**
   * 보장 계약이 남아 있는가.
   *
   * 3년 FA 계약을 맺은 이듬해에 "재계약 대상에서 제외되었습니다"가 떴다 —
   * **재계약할 것이 없는데 제외될 수가 없다.** (실제로 겪음)
   *
   * 두 가지를 나눠서 다룬다.
   *  · 2군에서 두 시즌을 보냈다고 잘라내는 것은 **계약 중엔 하지 않는다** —
   *    남은 연봉을 다 줘야 하므로 구단은 그냥 2군에 두고 계약을 채우게 한다.
   *  · 기량이 바닥나면 **돈을 떠안고 방출**하는 일은 실제로도 있다.
   *    문턱은 그대로 두되, 그때는 문구가 그렇게 말해야 한다.
   *
   * 계약을 아예 방패로 쓰면 은퇴가 한 살 늦어지고 서른아홉 주전이 흔해진다 —
   * 막는 것은 "말이 안 되는 사유"뿐이다.
   */
  const underContract = (s.contract?.remaining ?? 0) > 0;

  const recent = s.seasons.slice(-2);
  const minorOnly = recent.length === 2 && recent.every((r) => r.level === "MINOR");
  if (p.age >= 29 && minorOnly && !underContract) return "MINOR";

  /**
   * 방출 문턱.
   *
   * 낮게 잡았더니 35세까지 99%가 살아남아, 38세 이상 선수가 흔해졌다.
   * 그 나이대 평균이 전성기보다 좋아 보이던 것은 하락이 약해서가 아니라
   * **떨어질 선수가 안 떨어져서** 생긴 생존 편향이었다.
   * 실제 KBO에서 서른아홉까지 주전으로 뛰는 선수는 리그에 한둘이다.
   */
  const releaseBar = p.age >= 40 ? 82 : p.age >= 38 ? 79 : p.age >= 36 ? 75
    : p.age >= 34 ? 71 : p.age >= 32 ? 66 : 0;
  // 홈런왕을 내보내는 구단은 없다 — 타이틀을 딴 이듬해 겨울에는 기량으로 자르지 않는다 (실제로 겪음)
  const last = s.seasons[s.seasons.length - 1];
  const crowned = p.age < 40 && last?.level === "KBO" && last.awards.some((a) => a !== "올스타");
  // 계약이 남았는데 내보낸다면, 구단이 남은 돈을 떠안았다는 뜻이다
  if (releaseBar && ovr < releaseBar && !crowned) return underContract ? "BUYOUT" : "CUT";

  const lastTwo = s.seasons.slice(-2).filter((r) => r.level === "KBO");
  const benched = lastTwo.length === 2 && lastTwo.every((r) => roleTier(r.role) <= 2);
  if (p.age >= 35 && benched) return "BENCH";
  return null;
}

/**
 * 은퇴 권고 — 방출까지는 아니지만 구단이 물러날 때를 권한다.
 * 거부하고 더 뛸 수 있지만, 자리는 이미 좁아져 있다.
 */
function retirementAdvice(s: GameState): string | null {
  const p = s.player;
  if (p.age < 34) return null;
  const ovr = overall(p);
  const kbo = s.seasons.filter((r) => r.level === "KBO");
  const last = kbo[kbo.length - 1];
  if (!last) return null;

  // 전성기 대비 얼마나 내려왔는가
  const peak = Math.max(...kbo.map((r) => r.line.war), 1);
  const fallen = last.line.war < peak * 0.4;
  const bench = roleTier(last.role) <= 3;

  if (p.age >= 39) return `${p.age}세. 구단이 조심스럽게 은퇴 시기를 묻습니다.`;
  if (p.age >= 37 && (bench || fallen)) return last.line.g < (kbo[kbo.length - 2]?.line.g ?? 0) * 0.8
    ? "출장 기회가 눈에 띄게 줄었습니다. 구단이 은퇴를 권합니다."
    : "예전 같은 성적이 나오지 않습니다. 구단이 은퇴를 권합니다.";
  if (p.age >= 35 && bench && fallen) return "성적과 입지가 함께 내려앉았습니다. 구단이 물러날 때를 이야기합니다.";
  if (p.age >= 36 && ovr < 72) return "기량 저하가 뚜렷합니다. 구단이 은퇴를 권유합니다.";
  return null;
}

/** 은퇴 시 영구결번·프랜차이즈 예우 판정 */
export function retirementHonors(s: GameState) {
  const kbo = s.seasons.filter((x) => x.level === "KBO");
  if (!kbo.length) return null;
  // 가장 오래 몸담은 팀
  const byTeam = new Map<string, number>();
  for (const r of kbo) byTeam.set(r.teamId, (byTeam.get(r.teamId) ?? 0) + 1);
  const [teamId, years] = [...byTeam.entries()].sort((a, b) => b[1] - a[1])[0];
  const hof = computeHof(s);
  const share = years / kbo.length;

  // 영구결번은 한 팀의 상징이 된 선수에게만
  if (hof.score >= 380 && years >= 10 && share >= 0.62) {
    return { teamId, years, kind: "영구결번" as const };
  }
  if (hof.score >= 260 && years >= 7 && share >= 0.45) {
    return { teamId, years, kind: "은퇴식" as const };
  }
  return null;
}

export function computeHof(s: GameState) {
  const kbo = s.seasons.filter((x) => x.level === "KBO");
  const war = kbo.reduce((a, b) => a + b.line.war, 0);
  const awards = kbo.reduce((a, b) => a + b.awards.length, 0);
  const mvp = kbo.reduce((a, b) => a + b.awards.filter((x) => x.includes("MVP")).length, 0);
  const rings = kbo.filter((x) => x.champion).length;
  let counting = 0;
  for (const r of kbo) {
    const l = r.line as PitcherLine & HitterLine;
    if (l.pa !== undefined) counting += l.hr * 0.13 + l.h * 0.015 + l.rbi * 0.012 + l.sb * 0.03;
    else counting += l.sv * 0.28 + l.hld * 0.18 + l.w * 0.12;
  }
  const medals = (s.intlResults ?? []).filter((r) => r.medal).length;
  const feats = kbo.reduce((a, r) => a + (r.feats?.length ?? 0) + (r.milestones?.length ?? 0), 0);
  const score = Math.round(
    war * 6 + awards * 8 + mvp * 25 + rings * 12 + kbo.length * 2 + counting
      + medals * 6 + feats * 5,
  );
  const tier =
    score >= 420 ? "레전드 (전설)" : score >= 300 ? "명예의 전당" : score >= 200 ? "프랜차이즈 스타"
    : score >= 120 ? "리그 주전급" : score >= 55 ? "1군 백업" : "짧은 도전";
  /**
   * 통산 연봉 — **프로에서 번 돈 전부**다.
   * 2군에서 보낸 해도, 복무한 해도 연봉은 나왔으므로 1군 시즌만 세지 않는다.
   */
  const earned = s.seasons
    .filter((x) => x.level === "KBO" || x.level === "MINOR" || x.level === "ARMY")
    .reduce((a, r) => a + (r.salary ?? 0), 0);
  return {
    score, tier,
    // 화면에 적는 값은 1군 기록만 센다 — 2군을 오간 해를 통째로 더하면 성적표(40.4)와 어긋난다(43.6)
    war: Math.round(seasonsAtLevel(s.seasons, "KBO").reduce((a, b) => a + b.line.war, 0) * 10) / 10,
    awards, mvp, rings,
    seasons: seasonsAtLevel(s.seasons, "KBO").length, medals, feats, earned,
  };
}

/* ------------------------------------------------------------------ */
/* 시즌 진행 보조                                                       */
/* ------------------------------------------------------------------ */

/** 시즌의 [from, to] 구간을 치른다 — 누적 비율로 넘겨 총 경기 수가 정확히 맞는다 */
/**
 * 건강한 해에도 출장 수는 조금씩 다르다.
 * 상수로 두니 열 시즌 내내 144경기 607타석, 64경기 69⅔이닝이 찍혔다 (실제로 겪음).
 * 주전·선발은 셋 중 하나가 전 경기, 나머지는 며칠 쉰다. 그 밖은 위아래로 출렁인다.
 */
function usageOf(role: string, u: number): number {
  return isEverydayRole(role) || isRotationRole(role) ? 1 - 0.09 * Math.max(0, u - 0.3) : 0.9 + 0.2 * u;
}

function simPart(s: GameState, rng: RNG, from: number, to: number): StatLine {
  const p = s.player;
  const team = s.contract ? teamById(s.contract.teamId) : null;
  const level = s.seasonLevel ?? "MINOR";
  const role = s.seasonRole ?? defaultRole(p);
  // 올해의 각오는 한 해 내내 걸린다 — 성적과 출장 기회 양쪽에
  const R = resolveEffect(s);
  const inp = {
    player: p, level, role,
    teamPower: team ? powerOf(s, team.id) : 62,
    park: team?.park,
    // 출장 배수는 **1을 넘지 않는다** — 한 시즌은 144경기가 전부다.
    // 1.05까지 허용했더니 선발이 232이닝을 던졌다. (실제로 겪음)
    availability: clamp(s.seasonAvailability * R.playing, 0, 1) * usageOf(role, s.seasonUsage ?? 0), rng,
    share: to - from,
    cume: [from, to] as const,
    extraAdj: R.adj,
    perk: mergeEffects(s.perks),
  };
  return p.kind === "HITTER" ? simHitter(inp) : simPitcher(inp);
}

/** 그 달의 활약도 (-1.2 부진 ~ +1.2 맹활약) */
function monthlyForm(line: StatLine, level: LevelTag): number {
  if (isHitterLine(line)) {
    if (line.pa < 25) return 0;
    // 2군 기록은 부풀려 나오므로 기준을 높게 잡는다
    const base = level === "KBO" ? 0.78 : 0.88;
    return clamp((line.ops - base) * 3.0, -1.2, 1.2);
  }
  const p = line as PitcherLine;
  if (p.ip < 6) return 0;
  const base = level === "KBO" ? 4.3 : 3.6;
  return clamp((base - p.era) * 0.5, -1.2, 1.2);
}

/**
 * 월말 엔트리 조정 — 2군에서 잘하면 콜업, 1군에서 부진하면 말소.
 * 기량(제자리 판정)과 그 달 성적을 함께 본다.
 */
/**
 * 월말 엔트리 점검.
 *
 * 1군↔2군만이 아니라 **1군 안에서 주전↔준주전↔백업**도 움직인다.
 * 잘하면 자리가 올라가고 못하면 밀린다 — 시즌 내내 보직이 고정이면
 * 한 달 한 달 잘하는 의미가 없다.
 */
function reviewRoster(
  s: GameState, rng: RNG, form: number,
  /** 상승세였던 달 — 이달의 선수를 "부진으로 말소"하지 않는다 */
  hot = false,
): { type: "UP" | "DOWN" | "ROLE"; role: string } | null {
  if (!s.contract || s.seasonLevel === "ARMY") return null;
  const team = teamById(s.contract.teamId);
  const proYears = s.seasons.filter((r) => r.level === "KBO" || r.level === "MINOR").length;
  const proper = assignRole(s.player, team, s.serviceYears, s.trust, rng, proYears, competeOf(s, powerOf(s, team.id)), powerOf(s, team.id));

  if (s.seasonLevel === "MINOR") {
    // 다쳐서 내려온 1군 선수는 몸이 돌아오면 올라간다 — 3할 타자가 한 해를 2군에서 보냈다 (실제로 겪음)
    if (s.rehab && proper.level === "KBO") { s.rehab = false; return { type: "UP", role: proper.role }; }
    const chance = clamp(0.06 + form * 0.42 + (proper.level === "KBO" ? 0.34 : 0), 0, 0.85);
    if (!rng.chance(chance)) return null;
    return {
      type: "UP",
      role: proper.level === "KBO" ? proper.role : s.player.kind === "HITTER" ? "백업" : "추격조",
    };
  }

  /**
   * 2군 강등.
   *
   * 기량이 1군 수준이면 한 달 부진으로 내려가지 않는다 —
   * 에이스가 6월에 얻어맞았다고 2군에 보내지는 않는다. 자리를 옮길 뿐이다.
   * 강등은 **기량 자체가 1군 기준에 못 미칠 때** 일어나고, 부진은 그걸 앞당긴다.
   */
  const tier = roleTier(s.seasonRole ?? defaultRole(s.player));
  const belowBar = proper.level === "MINOR";
  const demote = belowBar
    ? clamp(0.20 - form * 0.26, 0.04, 0.6)
    // 주전·선발급은 자리 조정으로 끝난다 (아래 ROLE 분기가 받는다)
    : tier >= 4 ? 0
      : clamp(0.03 - form * 0.06, 0, 0.08);
  if (rng.chance(hot ? 0 : demote)) return { type: "DOWN", role: minorRoleOf(s.player) };

  // 1군에 남는다면 자리는 그 달 활약에 따라 오르내린다
  const now = s.seasonRole ?? defaultRole(s.player);
  if (proper.level !== "KBO" || proper.role === now) return null;
  const up = roleTier(proper.role) > roleTier(now);
  // 올라갈 땐 잘해야 하고, 밀릴 땐 못해야 한다
  const chance = clamp((up ? 0.10 + form * 0.30 : 0.08 - form * 0.26), 0, 0.5);
  return rng.chance(chance) ? { type: "ROLE", role: proper.role } : null;
}



/**
 * 반기를 시작하기 전에 승부처를 하나 걸어둔다.
 * 고르는 것은 지금, 결과가 드러나는 것은 중계가 그 달에 닿았을 때다.
 */
function armClutch(s: GameState, rng: RNG, months: readonly { key: string; label: string }[]) {
  // monthAvail은 12개월을 한 줄로 담는다 — 후반기는 전반기 길이만큼 뒤에서 읽는다
  const availOffset = months === H2_MONTHS ? H1_MONTHS.length : 0;
  s.pendingClutch = rollClutch(s, rng, months, availOffset);
  s.clutchResult = null;
}

/** 바로 앞 달과 견줘 막 내려왔는가, 다쳐서 비웠다가 막 돌아왔는가 */
const turnOf = (prev: MonthLine | undefined, level: LevelTag, prevAvail: number) => ({
  justDown: prev?.level === "KBO" && level === "MINOR",
  justBack: !!prev && prev.line.g === 0 && prevAvail <= OUT_ALL_MONTH,
});

/** 한 반기를 월 단위로 치른다 — 매달 끝에 엔트리가 바뀔 수 있다 */
/**
 * 순위표를 그달까지 채운다. 이미 치른 달은 다시 치르지 않는다.
 *
 * 전역하는 해는 올스타부터 합류하므로 비어 있는 전반기도 여기서 메운다.
 * 엔진 주사위와 섞지 않는다 — 씨앗만 빌려 따로 굴린다.
 */
function playStandings(s: GameState, through: number, lines: MonthLine[]) {
  const cal = [...H1_MONTHS, ...H2_MONTHS];
  let st = s.standings?.year === s.year ? s.standings : newStandings(s.year);
  const rng = new RNG(s.seed ^ 0x5bd1e995);
  for (let i = st.months.length; i < through; i++) {
    const at = lines.findIndex((x) => x.key === cal[i].key);
    const mine = at >= 0 && lines[at].level === "KBO" ? lines[at].line : null;
    const later = at >= 0 ? lines.slice(at + 1).reduce((a, x) => a + (x.level === "KBO" ? x.line.g : 0), 0) : 0;
    const p = mine && !isHitterLine(mine) ? mine : null;
    /**
     * 전반기는 두세 경기 덜 잡는다. 전반기에 다친 선수는 성한 후반기에 제 몫을 몰아
     * 뛰는데, 남은 경기가 빠듯하면 내가 팀보다 많이 뛴 달이 생긴다.
     * 전반기를 다 뛴 해에는 `playMonth`가 내 출장만큼 도로 늘린다.
     */
    const cume = cal.slice(0, i + 1).reduce((a, m) => a + m.share, 0) * (i < H1_MONTHS.length ? 0.97 : 1);
    st = playMonth(
      st, cal[i], i === cal.length - 1 ? 1 : cume, later,
      (id) => powerOf(s, id),
      mine && s.contract ? { teamId: s.contract.teamId, games: mine.g, war: mine.war, wins: p ? p.w + p.sv : 0, losses: p?.l ?? 0 } : null,
      rng,
    );
  }
  s.standings = st;
}

function playHalf(
  s: GameState, rng: RNG,
  months: readonly { key: string; label: string; share: number }[],
  /** 시즌 마지막 반기인가 — 마지막 달에는 엔트리를 건드리지 않는다 */
  isFinalHalf = false,
): MonthLine[] {
  const out: MonthLine[] = [];
  /**
   * 누적 비율은 **달력이 아니라 건강 상태로** 센다.
   *
   * `allocate()`가 [from, to]의 차이로 배분하므로, 다친 달을 from==to로
   * 만들면 그 달은 0경기가 되고 성한 달이 제 몫을 다 뛴다.
   * 가동률을 모든 달에 똑같이 곱하던 때는 113경기를 결장한 선수가
   * 일곱 달 내내 6이닝씩 던진 것으로 찍혔다. (실제로 겪음)
   * 가중 합은 그대로라 시즌 총량은 달라지지 않는다.
   */
  const avail = s.monthAvail ?? null;
  const all = [...H1_MONTHS, ...H2_MONTHS];
  const eff = all.map((m, i) => m.share * (avail?.[i] ?? 1));
  const effTotal = eff.reduce((a, b) => a + b, 0) || 1;
  const offset = isFinalHalf ? H1_MONTHS.length : 0;
  const cumeAt = (k: number) => eff.slice(0, k).reduce((a, b) => a + b, 0) / effTotal;

  let cume = cumeAt(offset);
  for (let mi = 0; mi < months.length; mi++) {
    const m = months[mi];
    const lastMonth = isFinalHalf && mi === months.length - 1;
    const level = s.seasonLevel ?? "MINOR";
    const role = s.seasonRole ?? defaultRole(s.player);
    const from = cume;
    // 마지막 달은 반올림 오차 없이 정확히 1.0으로 닫는다
    cume = lastMonth ? 1 : cumeAt(offset + mi + 1);
    const line = simPart(s, rng, from, cume);
    if (level === "KBO") s.kboShare += m.share;

    /**
     * 이달의 선수(월간 MVP).
     * 실제 KBO는 한 달에 리그 전체에서 한 명이라, 압도적인 달이어도 늘 받지는 않는다.
     */
    const form = judgeMonthForm(line, level);
    const potm = rng.chance(potmOdds(line, form, level, s.potmMonths?.length ?? 0));
    if (potm) s.potmMonths = [...(s.potmMonths ?? []), m.label];

    const entry: MonthLine = { key: m.key, label: m.label, line, level, role, potm };
    /**
     * 걸어둔 승부처를 그 달에 심는다.
     *
     * **출장이 없는 달에는 심지 않는다** — 없던 경기의 9회말을 말하게 된다.
     * 달은 `monthAvail`을 보고 골랐지만(rollClutch), 가동률이 낮은 달은
     * 배분 뒤에도 0경기로 떨어질 수 있다. 그럴 땐 뛰는 다음 달로 미룬다.
     * 끝까지 뛰는 달이 없으면 이번 반기엔 승부처가 없던 일이 된다.
     */
    const due = s.pendingClutch && s.pendingClutch.monthIndex <= mi;
    const played = (line as { g: number }).g > 0;
    if (due && played && (level === "KBO" || level === "MINOR")) {
      // 장면은 그 달의 자리(1군/2군 · 선발/불펜)로 다시 맞춘다 —
      // 걸어둔 뒤에 콜업·말소가 일어나면 장면만 옛 자리에 남는다
      // 4월은 개막, 10월은 최종전 — 개막전·시즌 최종전 장면은 그 달에만 쓴다
      const when = m.key === H1_MONTHS[0].key ? "OPENER"
        : m.key === H2_MONTHS[H2_MONTHS.length - 1].key ? "FINALE"
          : m.key === "7" || m.key === "8" ? "SUMMER"
            : null;
      entry.clutchSituation = fitClutchScene(
        { ...s.pendingClutch!, monthIndex: mi, monthLabel: m.label }, s, rng, level, role, when,
        mergeLines([isFinalHalf ? s.halfLine : null, ...out.map((x) => x.line), line]),
        turnOf(out[mi - 1] ?? (isFinalHalf ? s.monthLines?.[s.monthLines.length - 1] : undefined), level, avail?.[offset + mi - 1] ?? 1),
        line,
      );
      s.pendingClutch = null;
    }
    // 그해 어느 보직으로 몇 경기를 뛰었는지 쌓아둔다 — 시즌 기록의 보직을 여기서 뽑는다
    const gamesHere = (line as { g: number }).g ?? 0;
    if (gamesHere > 0) {
      const tally = { ...(s.seasonRoleGames ?? {}) };
      tally[`${level}|${role}`] = (tally[`${level}|${role}`] ?? 0) + gamesHere;
      s.seasonRoleGames = tally;
    }
    // 1군·2군을 오간 시즌은 나중에 따로 보여줘야 하므로 그때그때 갈라 담는다
    if (level === "KBO" || level === "MINOR") {
      const bucket = s.seasonByLevel ?? { KBO: null, MINOR: null };
      bucket[level] = bucket[level] ? mergeLines([bucket[level], line]) : line;
      s.seasonByLevel = bucket;
    }
    // 한 경기도 못 뛴 달에는 올리지도 내리지도 않는다 — 재활 중에 "콜업"이 떴다
    const move = lastMonth || !played ? null : reviewRoster(s, rng, monthlyForm(line, level), form === "peak" || form === "hot");
    if (move) {
      const fromLabel = `${level === "KBO" ? "1군" : "2군"} ${role}`;
      if (move.type !== "ROLE") s.seasonLevel = move.type === "UP" ? "KBO" : "MINOR";
      s.seasonRole = move.role;
      if (s.contract) s.contract.role = move.role;
      const toLabel = `${s.seasonLevel === "KBO" ? "1군" : "2군"} ${move.role}`;

      /**
       * **연봉은 시즌 중에 바뀌지 않는다.**
       *
       * 실제 KBO는 시즌 전에 연봉을 확정하고 한 해 동안 그대로 간다 —
       * 1군에 올라가든 2군에 내려가든 통장에 찍히는 액수는 같다.
       * (일당이 달라지는 건 메이저리그의 마이너 계약 이야기다)
       * 콜업의 값은 그해 연봉이 아니라 **이듬해 협상**에서 돌아온다 —
       * 1군에서 쌓은 기록이 제시액을 끌어올린다.
       */
      if (move.type === "UP") s.calledUpThisSeason = true;
      entry.move = { type: move.type, role: move.role };

      // 보직이 어느 쪽으로 갔는지는 `roles.ts`가 혼자 말한다 — 같은 티어는 "옆으로"다
      const shift = roleShift(role, move.role);
      // 승부처가 걸린 달은 결과에 따라 카드의 평가가 바뀐다 — "부진으로"라고 못 박지 않는다
      const downWhy = (form === "cold" || form === "slump") && !entry.clutchSituation
        ? `${m.label} 부진으로` : `${m.label}을 마치고 엔트리가 조정되면서`;
      const promoted = move.type === "UP" || (move.type === "ROLE" && shift === "UP");
      /**
       * 1군↔2군은 **중계를 건너뛰면 놓친다.**
       * 중계 안에도 카드가 서지만 건너뛰기를 누르면 그대로 지나가므로,
       * 커리어가 꺾이는 이 순간만은 오버레이로 한 번 더 확인을 받는다.
       * (중계 쪽 카드는 확인을 요구하지 않고 흐르게 두어 두 번 멈추지 않는다)
       */
      if (move.type !== "ROLE") {
        notify(s, {
          icon: move.type === "UP" ? "⬆️" : "⬇️",
          eyebrow: "Roster", title: move.type === "UP" ? "1군 엔트리 등록" : "2군 이동 통보",
          tone: move.type === "UP" ? "epic" : "bad",
          body: move.type === "UP"
            ? `${m.label}을 마치고 1군에 올라왔습니다. ${move.role}(으)로 출발했습니다.`
            : `${downWhy} 1군 엔트리에서 말소되었습니다.`,
          change: [{
            label: "소속",
            from: `${level === "KBO" ? "1군" : "2군"} ${role}`,
            to: `${move.type === "UP" ? "1군" : "2군"} ${move.role}`,
          }],
        });
      }
      const title = move.type === "UP" ? "1군 콜업"
        : move.type === "DOWN" ? "2군 이동 통보"
          : shift === "UP" ? "보직 상승" : shift === "SIDE" ? "보직 변경" : "보직 하락";
      const body = move.type === "UP"
        ? `${m.label}을 마치고 1군 엔트리에 등록되었습니다. ${move.role}(으)로 출발합니다.`
        : move.type === "DOWN"
          ? `${downWhy} 1군 엔트리에서 말소되었습니다.`
          : shift === "UP"
            ? `${form === "peak" || form === "hot" ? `${m.label} 활약을 인정받아` : `${m.label}을 마치고`} ${move.role}(으)로 올라섰습니다.`
            : shift === "SIDE"
              ? `${m.label}을 마치고 ${move.role}(으)로 자리를 옮겼습니다.`
              : `${downWhy} ${move.role}(으)로 밀렸습니다.`;

      log(s, {
        icon: move.type === "UP" ? "⬆️" : move.type === "DOWN" ? "⬇️"
          : shift === "UP" ? "📈" : shift === "SIDE" ? "🔁" : "📉",
        title,
        tone: move.type === "DOWN" ? "bad"
          : shift === "SIDE" ? "neutral" : promoted ? "good" : "bad",
        body,
      });
      // 엔트리 이동은 중계 안에서 그 달 자리에 멈춰 확인을 받는다 (통보 큐에 또 넣지 않는다)
    }
    out.push(entry);
  }
  return out;
}

/** 아마추어 시즌은 한 번에 치른다 */
function runAmateurSeason(s: GameState, rng: RNG, level: LevelTag) {
  const p = s.player;
  const risk = injuryRisk(p);
  const inj = rollInjury(p, rng, risk.chance);
  const role = defaultRole(p);

  // 아마추어 야구는 전국대회가 전부다
  const am = simAmateurSeason(p, rng, inj.availability, level, schoolOf((level === "COLLEGE" && s.college) || (s.schoolName ?? ""), level));
  // 고교·대학에도 승부처를 하나 — 여기서의 한 타석이 드래프트를 바꾼다
  const amClutch = rollStageClutch(level === "COLLEGE" ? "COLLEGE" : "HS", s, rng,
    level === "COLLEGE" ? "대학 전국대회" : "고교 전국대회", undefined, "", am.tournaments);
  const line: StatLine = am.line;
  const awards = am.awards;
  const tournaments: AmateurTournament[] = am.tournaments;
  p.fame = clamp(p.fame + am.fameGain, 0, 100);
  const best = am.tournaments.reduce((a, b) =>
    placementScore(b.placement) > placementScore(a.placement) ? b : a);
  log(s, {
    icon: am.totalScore >= 9 ? "🏆" : am.totalScore >= 5 ? "⚾" : "🌧️",
    title: `${level === "COLLEGE" ? "대학" : "고교"} 전국대회 결과`,
    tone: am.totalScore >= 9 ? "epic" : am.totalScore >= 5 ? "good" : "neutral",
    body: am.tournaments.map((t) => `${t.name} ${t.placement}`).join(" · ")
      + (am.awards.length ? ` — ${am.awards.join(", ")}` : "")
      + (best.placement === "우승" ? " 전국 제패!" : ""),
  });

  // 전국대회는 참고 나간다 — 거르는 것은 나머지 리그전이다
  const big = am.tournaments.reduce((a, t) => a + (t.rounds?.length ?? 0), 0);
  const league = 1 - Math.min(1, big / LEVEL_GAMES[level]);
  const injNote = inj.name ? injuryNote(inj.name, 1 - (1 - inj.availability) * league, level, false) : undefined;
  s.seasons.push({
    year: s.year, age: p.age, level, teamId: "-",
    teamName: level === "HS" ? "고교 야구부" : `${s.college || "대학"} 야구부`,
    position: p.position, role, salary: 0, line, awards,
    note: injNote,
    hurt: inj.name ? injuryStory(p, s.year, inj.name, risk) : undefined,
    tournaments,
    clutchSituation: amClutch,
  });
  s.lastSeasonIndex = s.seasons.length - 1;
  if (injNote) log(s, { icon: "🏥", title: "부상", tone: "bad", body: injNote });
  p.condition = clamp(p.condition + rng.int(-8, 14), 25, 100);
}

/** 시즌 종료 — 기록 확정, 수상, 이벤트 */
/**
 * 그 선수가 지금 "받아 마땅한" 인지도.
 *
 * 인지도를 순수 누적으로 두면 눈금이 포화된다 — 은퇴 시 중앙값이 98이었다.
 * 0~100 눈금인데 전원이 꼭대기에 몰리면 정보량이 0이다.
 * 실제 인기는 **최근에 무엇을 했는가**로 오르내린다. 다만 한번 쌓은 업적은
 * 바닥을 만든다 — 전성기가 지난 레전드도 잊히지는 않는다.
 */
function deservedFame(s: GameState): { target: number; floor: number } {
  const kbo = s.seasons.filter((r) => r.level === "KBO");
  const recent = kbo.slice(-3);
  const recentWar = recent.length ? recent.reduce((a, r) => a + r.line.war, 0) / recent.length : 0;
  const tier = roleTier(s.seasonRole ?? "");
  const titles = kbo.reduce((a, r) => a + r.awards.filter((w) => MAJOR_TITLES.includes(w) && w !== "정규시즌 MVP").length, 0);
  const mvp = kbo.reduce((a, r) => a + r.awards.filter((w) => w === "정규시즌 MVP").length, 0);
  const allStars = kbo.filter((r) => r.allStar).length;
  const careerWar = kbo.reduce((a, r) => a + r.line.war, 0);

  // 지금의 인기 — 최근 성적과 자리가 거의 전부다
  const target = clamp(
    14 + recentWar * 7.0 + tier * 2.8 + titles * 1.2 + mvp * 3.2 + allStars * 0.6
    + (s.seasonLevel === "MINOR" ? -14 : 0),
    4, 97,
  );
  // 쌓아 올린 업적이 만드는 바닥 — 여기 아래로는 잊히지 않는다
  const floor = clamp(careerWar * 0.52 + titles * 1.8 + mvp * 5 + allStars * 0.6, 0, 88);
  return { target, floor };
}

/**
 * 그 시즌을 **가장 오래 맡은 보직**.
 *
 * 시즌이 끝난 시점의 보직을 적으면, 8월에 마무리로 올라간 선수의 한 해가
 * 통째로 "마무리"로 기록된다 — 정작 숫자는 홀드 19에 세이브 0이다.
 * 반대도 마찬가지다("필승조인데 세이브 35"). (실제로 겪음)
 * 경기 수로 저울질해 가장 오래 있었던 자리를 적는다.
 */
function seasonRoleOf(s: GameState, level: LevelTag): string | null {
  const all = Object.entries(s.seasonRoleGames ?? {});
  // 그해 소속으로 적는 쪽에서만 고른다 — 1군에선 추격조, 2군에선 선발이던 해가 "1군 선발"이 됐다 (실제로 겪음)
  const here = all.filter(([k]) => k.startsWith(`${level}|`));
  const tally = here.length ? here : all;
  if (!tally.length) return null;
  return tally.sort((a, b) => b[1] - a[1])[0][0].replace(/^.*\|/, "");
}

/** 추정을 바꿀 만큼 뛰었는가 — 20타석 반짝 활약으로 천장이 열리면 안 된다 */
function enoughToJudge(line: StatLine): boolean {
  const h = line as HitterLine;
  const p = line as PitcherLine;
  return h.pa !== undefined ? h.pa >= 300 : p.ip >= 70;
}


/** 올해 직접 승부를 아직 안 썼는가 */
export const canDuel = (s: GameState) => s.duelYear !== s.year;

/** 승부처 결과를 태그·선택지별로 쌓는다 — 특수능력 획득 조건의 유일한 새 통계 */
function tallyClutch(s: GameState, c: Clutch, r: ClutchResult) {
  const t = (s.clutchTally ??= {});
  const put = (k: string) => {
    const e = (t[k] ??= { win: 0, lose: 0 });
    if (r.outcome.good) e.win++; else e.lose++;
  };
  for (const tag of c.tags ?? []) put(`tag:${tag}`);
  put(`opt:${r.optionId}`);
}

/**
 * 특수능력을 다시 판정한다 — 시즌이 닫힐 때 한 번.
 *
 * 얻는 것과 잃는 것을 같은 자리에서 본다. 조건은 전부 이미 세고 있는 것에서
 * 뽑으므로(기록·상·로그·승부처 누적) 여기서 상태를 더 만들 일이 없다.
 */
/** 얻고 잃은 능력을 판정한다. 축하할 것(금 능력)은 돌려주고, 나머지는 여기서 알린다 */
function judgeAbilities(s: GameState): Cheer[] {
  const cheers: Cheer[] = [];
  const kbo = s.seasons.filter((r) => r.level === "KBO");
  const stay: Record<string, number> = {};
  for (const r of kbo) stay[r.teamId] = (stay[r.teamId] ?? 0) + 1;
  const tally = (k: string) => s.clutchTally?.[k] ?? { win: 0, lose: 0 };
  const ctx: AbilityContext = {
    s, kbo,
    awards: (n) => kbo.filter((r) => r.awards.includes(n)).length,
    seasons: (f) => kbo.filter(f).length,
    tag: (t) => tally(`tag:${t}`),
    opt: (id) => tally(`opt:${id}`),
    ability: (k) => getAb(s.player.abilities, k as never),
    longestStay: Math.max(0, ...Object.values(stay)),
  };

  const have = new Set(s.perks ?? []);
  for (const a of ABILITIES) {
    if (a.kind && a.kind !== s.player.kind) continue;
    if (have.has(a.id)) {
      if (a.lose?.(ctx)) {
        have.delete(a.id);
        log(s, {
          icon: a.blue ? "🌤️" : "🍂", title: `특수능력 상실 — ${a.name}`,
          tone: a.blue ? "good" : "bad", body: a.desc,
        });
        notify(s, {
          icon: a.blue ? "🌤️" : "🍂", eyebrow: "Ability",
          title: a.blue ? `${a.name}에서 벗어났다` : `${a.name}을(를) 잃었다`,
          tone: a.blue ? "good" : "bad", body: a.desc,
          change: [{ label: "특수능력", from: a.name, to: "없음" }],
        });
      }
      continue;
    }
    const got = a.gain(ctx);
    // 얻는 조건은 역대 누적이라, 잃을 몸인 채로 이듬해 다시 얻기를 되풀이했다 (실제로 겪음)
    if (!got || a.lose?.(ctx)) continue;
    have.add(a.id);
    (s.perkYears ??= {})[a.id] = s.year;
    // 가지가 여럿인 조건은 **딴 가지**를 적는다 — 조건 목록을 그대로 쓰면
    // 최다이닝으로 딴 사람에게 "180이닝 2시즌"이 같이 붙는다 (실제로 겪음)
    const why = typeof got === "string" ? got : a.how;
    (s.perkWhy ??= {})[a.id] = why;
    log(s, {
      icon: a.icon, title: `특수능력 획득 — ${a.name}`,
      tone: a.blue ? "bad" : "epic", body: `${a.desc} (${why})`,
    });
    if (!a.blue) {
      cheers.push({ icon: a.icon, title: `${a.name} 획득`, sub: `${a.desc} (${why})` });
      continue;
    }
    notify(s, {
      icon: a.icon, eyebrow: "Ability", title: `꼬리표 — ${a.name}`, tone: "bad",
      body: `${a.desc}. 원치 않아도 따라붙습니다.`,
      change: [{ label: "얻은 계기", from: "—", to: why }],
    });
  }
  s.perks = [...have];
  return cheers;
}

function closeSeason(s: GameState, rng: RNG) {
  const p = s.player;
  const team = s.contract ? teamById(s.contract.teamId) : null;
  // 한 해 동안 1군에서 보낸 비중으로 그 시즌의 소속을 정한다
  const level: LevelTag = s.seasonLevel === "ARMY" ? "ARMY"
    : s.kboShare >= 0.35 ? "KBO" : "MINOR";
  const regular = s.seasonLine ?? mergeLines([s.halfLine]);
  const isRookie = level === "KBO" && s.serviceYears === 0;
  // 그 해의 리그 기준선은 한 번만 뽑아 나와 동기가 **같은 선**을 놓고 다툰다
  const lead = leagueLeaders(rng);
  // 1군 상은 1군 기록으로만 — 1군 6홀드 + 2군 21홀드로 홀드왕이 됐다 (실제로 겪음)
  const kboLine = level === "KBO" ? s.seasonByLevel?.KBO ?? regular : regular;
  const awards = judgeAwards(p, kboLine, level, isRookie, rng, lead);
  const allStar = s.allStar && !s.futuresStar;
  if (allStar) awards.unshift("올스타");

  // 동기들도 한 해를 치른다 — 부문 1위는 리그에 한 명뿐이다
  if (s.rivals?.length) {
    s.rivals = advanceRivals(s.rivals, rng, s.year, lead);
    if (level === "KBO") {
      const settled = settleTitles(awards, kboLine, s.rivals, TITLE_STAT);
      awards.length = 0;
      awards.push(...settled.mine);
      for (const { title, to } of settled.lost) {
        log(s, {
          icon: "😤", title: `${title}을(를) 놓쳤다`, tone: "bad",
          body: `${teamById(to.teamId)?.short ?? ""} ${to.name}에게 밀렸습니다. 같은 해에 입단한 동기입니다.`,
        });
      }
    }
    const justRetired = s.rivals.filter((r) => r.retiredYear === s.year);
    for (const r of justRetired) {
      log(s, {
        icon: "🎽", title: `동기 ${r.name} 은퇴`, tone: "neutral",
        body: `${r.epitaph ? `${r.epitaph.replace(/\.$/, "")}. ` : ""}같은 해에 입단해 함께 뛰던 선수입니다.`,
      });
    }
    // 동기가 받은 상은 리그 소식으로 전한다 — 내 상만 보이면 리그가 비어 보인다
    const shout = s.rivals
      .filter((r) => r.lastAwards.some((a) => a === "정규시즌 MVP" || MAJOR_TITLES.includes(a)))
      .slice(0, 2);
    for (const r of shout) {
      log(s, {
        icon: "📰", title: `동기 ${r.name} ${r.lastAwards[0]}`, tone: "neutral",
        body: `${teamById(r.teamId)?.short ?? ""} ${r.name}이(가) ${r.lastAwards.join(" · ")}을(를) 받았습니다.`,
      });
    }
  }

  const rec: SeasonRecord = {
    year: s.year, age: p.age, level,
    teamId: team?.id ?? "-", teamName: team?.name ?? "-",
    position: p.position, role: seasonRoleOf(s, level) ?? s.seasonRole ?? defaultRole(p),
    salary: s.contract?.salary ?? 0,
    line: regular,
    awards: [...new Set(awards)],
    teamRank: s.teamRank ?? undefined,
    teamWL: s.teamRank && team && s.standings?.year === s.year ? recordText(rowOf(s.standings, team.id)!) : undefined,
    champion: s.postseason?.champion ?? false,
    byLevel: s.seasonByLevel && s.seasonByLevel.KBO && s.seasonByLevel.MINOR
      ? { KBO: s.seasonByLevel.KBO, MINOR: s.seasonByLevel.MINOR }
      : undefined,
    note: [
      s.seasonNote ?? "",
      // 전역한 해는 전반기가 부대다 — 없던 "2군 86경기"를 적지 않는다
      s.kboShare > 0 && s.kboShare < 1 && s.seasonByLevel?.KBO && s.seasonByLevel?.MINOR
        /**
         * `kboShare`(등록 기간)가 아니라 **실제로 나선 경기**를 적는다.
         * "110경기를 결장" 옆에 "1군 13경기 · 2군 131경기"가 붙으면
         * 등록 기간이라고 밝혀도 모순으로 읽힌다. (두 번 겪음)
         */
        ? `1군에서 ${s.seasonByLevel.KBO.g}경기, 2군에서 ${s.seasonByLevel.MINOR.g}경기에 나섰습니다.`
        : "",
    ].filter(Boolean).join(" ") || undefined,
    hurt: s.injury ?? undefined,
    half: s.halfLine ?? undefined,
    ps: s.postseason ?? undefined,
    allStar,
    allStarGame: (allStar && s.allStarGame) || undefined,
    potm: s.potmMonths?.length ? s.potmMonths : undefined,
  };
  /**
   * 스카우팅 리포트 수정 — 기대를 넘는 시즌은 천장을 다시 연다.
   * 1군에서 제대로 뛴 시즌만 본다(짧은 표본의 반짝 성적은 추정을 못 바꾼다).
   */
  let revised: ReturnType<typeof reviseUpside> = [];
  if (level === "KBO" && enoughToJudge(regular)) {
    // 기준은 자기 자신 — 지금까지의 1군 최고 WAR
    const bestWar = s.seasons
      .filter((r) => r.level === "KBO")
      .reduce((a, r) => Math.max(a, r.line.war), 0);
    revised = reviseUpside(p, regular.war, bestWar, rec.awards, rng);
    for (const r of revised) {
      log(s, {
        icon: "🔭", title: "스카우팅 리포트 수정", tone: "good",
        body: `${ABILITY_LABEL[r.key] ?? r.key} 잠재력 평가가 ${r.from} → ${r.to}(으)로 올라갔습니다. `
          + "기대를 넘는 시즌이 스카우트의 추정을 바꿨습니다.",
      });
    }
  }
  // 그해의 대기록
  rec.feats = rollFeats(regular, level, rng);
  // 구단 목표
  if (s.seasonGoal) {
    const { met, reason } = judgeSeasonGoal(s.seasonGoal, regular, s.kboShare);
    rec.goal = { label: s.seasonGoal.label, met, reason };
    s.trust = clamp(s.trust + (met ? s.seasonGoal.reward : s.seasonGoal.penalty), 0, 100);
    log(s, {
      icon: met ? "🎯" : "🚧",
      title: met ? "구단 목표 달성" : "구단 목표 미달",
      tone: met ? "good" : "bad",
      body: met
        ? `«${s.seasonGoal.label}» 목표를 이뤘습니다. 구단의 신뢰가 올랐습니다.`
        : reason,
    });
    s.seasonGoal = null;
  }

  s.seasons.push(rec);
  s.lastSeasonIndex = s.seasons.length - 1;
  // 특수능력은 그해 기록이 들어간 뒤에 판정한다 — 앞에서 하니 작년 타이틀을 올해 축하했다 (실제로 겪음)
  const gained = judgeAbilities(s);

  // 통산 이정표 (기록을 넣은 뒤 계산한다)
  rec.milestones = newMilestones(s.seasons, p.kind);
  for (const m of rec.milestones) {
    log(s, { icon: "🗿", title: "대기록", tone: "epic", body: m });
    p.fame = clamp(p.fame + 4, 0, 100);
  }
  for (const f of rec.feats) {
    log(s, { icon: "✨", title: f, tone: "epic", body: `${p.name} 선수가 ${f}을(를) 달성했습니다!` });
    p.fame = clamp(p.fame + 5, 0, 100);
  }
  const cheers: Cheer[] = [
    ...rec.milestones.map(milestoneCheer),
    ...rec.feats.map((f) => ({ icon: "✨", title: f, sub: `${s.year} 시즌` })),
    ...gained,
  ];
  // 재평가는 축하할 일이 있는 해면 그 장에 얹고, 혼자일 때는 꽃가루 없이 조용히 알린다
  if (cheers.length && revised.length) {
    cheers.push({
      icon: "🔭", title: "잠재력 재평가",
      sub: revised.map((r) => `${ABILITY_LABEL[r.key] ?? r.key} ${r.from} → ${r.to}`).join(" · "),
    });
  } else if (revised.length) {
    notify(s, {
      icon: "🔭", eyebrow: "Scouting", title: "잠재력 재평가", tone: "epic",
      body: "기대를 넘는 시즌이었습니다. 한계로 보이던 선이 뒤로 물러났습니다.",
      change: revised.map((r) => ({
        label: ABILITY_LABEL[r.key] ?? r.key, from: `잠재 ${r.from}`, to: `잠재 ${r.to}`,
      })),
    });
  }
  celebrate(s, cheers);

  // 1군 등록 기간만 서비스타임으로 쌓인다.
  // 실제 KBO는 **등록일수**로 센다 — 부상자 명단에 올라 있어도 일수는 인정된다.
  // 여기에 가동률을 또 곱하면 이중 차감이 된다(크게 다치면 2군으로 내려가
  // 이미 kboShare가 줄어든다). 그래서 1군 시즌당 0.83년만 쌓여
  // 프로 13년차가 FA를 못 가는 일이 있었다.
  s.serviceYears += clamp(s.kboShare, 0, 1);

  /**
   * 인지도를 그해 성적 쪽으로 끌어당긴다.
   *
   * 한 해 동안 승부처·수상으로 붙은 가산은 그대로 두되, 시즌이 닫힐 때
   * "지금 받아 마땅한" 값 쪽으로 일부 당긴다. 그래야 잘한 해에 오르고
   * 못한 해에 내린다 — 눈금이 살아 있다.
   */
  {
    const { target, floor } = deservedFame(s);
    // "언론 친화"는 올라가는 쪽만 빠르게 한다 — 내려가는 속도는 그대로
    const pullRate = target > p.fame ? 0.42 * (mergeEffects(s.perks).fameMul ?? 1) : 0.42;
    const pulled = p.fame + (target - p.fame) * clamp(pullRate, 0, 0.8);
    p.fame = clamp(Math.round(Math.max(pulled, floor)), 0, 100);
  }

  // 한 해를 어떤 마음으로 치렀는지는 구단이 본다 — 헌신은 자리로 돌아온다
  const R = resolveEffect(s);
  if (R.trust) s.trust = clamp(s.trust + R.trust, 0, 100);
  /**
   * 동료 관계는 가만두면 옅어진다.
   *
   * 올리는 일만 있고 내리는 일이 없어 30%가 100에 붙어 있었다 —
   * 인지도와 같은 포화다. 눈금이 꽉 차 있으면 인터뷰에서 "팀 덕분입니다"를
   * 골라도 아무 일도 안 일어난다. 해마다 조금씩 60 쪽으로 당겨,
   * 라커룸을 챙기는 일이 **매년 값을 하게** 한다.
   */
  s.teammate = clamp(Math.round(s.teammate + (60 - s.teammate) * 0.12), 0, 100);

  // 특수능력이 매 시즌 얹는 것 (라커룸 리더)
  const PKS = mergeEffects(s.perks);
  if (PKS.trustPerSeason) s.trust = clamp(s.trust + PKS.trustPerSeason, 0, 100);
  if (PKS.teammatePerSeason) s.teammate = clamp(s.teammate + PKS.teammatePerSeason, 0, 100);
  if (rec.awards.length) {
    log(s, { icon: "🏆", title: "수상", tone: "epic", body: `${rec.awards.join(", ")} 수상!` });
    p.fame = clamp(p.fame + rec.awards.length * 4, 0, 100);
    s.trust = clamp(s.trust + rec.awards.length * 3, 0, 100);
  }
  if (rec.champion) {
    log(s, { icon: "🎊", title: "한국시리즈 우승", tone: "epic", body: `${team?.name ?? ""}이(가) 정상에 올랐습니다!` });
    s.teammate = clamp(s.teammate + 8, 0, 100);
  }
  // FA 계약 옵션 달성 판정
  const inc = s.contract?.incentivePerYear ?? 0;
  if (inc > 0 && level === "KBO") {
    const term = s.contract?.incentiveTerm;
    const met = incentiveMet(term, kboLine, rec.awards);
    const what = term?.replace(/ (달성 )?시 (연 )?지급$/, "") ?? (isHitterLine(regular) ? "400타석 + WAR 2.0" : "120이닝(또는 40경기) + WAR 1.5");
    log(s, {
      icon: met ? "💵" : "📄",
      title: met ? "계약 옵션 달성" : "계약 옵션 미달",
      tone: met ? "good" : "neutral",
      body: met
        ? `조건(${what})을 채워 옵션 ${formatMoney(inc)}을 수령했습니다.`
        : `옵션 조건(${what})을 채우지 못했습니다.`,
    });
  }

  // 활약에 따라 구단 신뢰가 움직인다
  s.trust = clamp(s.trust + clamp(regular.war * 2.2 - 1.5, -10, 10), 0, 100);
  p.condition = clamp(p.condition + rng.int(-10, 12) + (s.seasonNote ? -8 : 4), 25, 100);
  rollEvent(s, rng);
  return rec;
}

/** 시즌 종료 후 다음 단계 결정 */
function routeAfterSeason(s: GameState, rng: RNG, interviewDone = false) {
  /**
   * 기자가 먼저 묻는다.
   *
   * 은퇴·갈림길보다 앞에 둔다 — 은퇴를 통보받은 뒤에 "좋은 한 해였습니다"를
   * 물으면 그 해가 이미 닫힌 뒤가 된다. 1군 시즌에만 연다.
   */
  const last = s.seasons[s.lastSeasonIndex ?? -1];
  // 답을 하고 돌아온 길에서는 다시 묻지 않는다 (안 그러면 여기서 무한루프)
  if (!interviewDone && !s.pendingInterview && last && (last.level === "KBO" || last.level === "MINOR")) {
    s.pendingInterview = pickInterview(mediaContext(s, last)).id;
    s.phase = "INTERVIEW";
    return;
  }
  s.pendingInterview = null;

  // 지난 선택의 결과가 돌아온다
  const due = s.chains.filter((c) => c.dueYear <= s.year);
  const won: Cheer[] = [];
  for (const c of due) {
    const cheer = chainByKey(c.key)?.resolve(s, c.choice, rng, (e) => log(s, e));
    if (cheer) won.push(cheer);
  }
  celebrate(s, won);
  s.chains = s.chains.filter((c) => c.dueYear > s.year);

  const forced = shouldForceRetire(s);
  if (forced) {
    s.retireReason = exitReason(s, forced);
    s.retireWhy = forced;
    s.retireForced = true;
    s.phase = "RETIRE_CHOICE";
    log(s, forced === "AGE"
      ? { icon: "🌅", title: "마지막 시즌", tone: "neutral", body: s.retireReason }
      : { icon: "🚪", title: "커리어의 끝", tone: "bad", body: s.retireReason });
    return;
  }

  // 강제는 아니지만 구단이 은퇴를 권하는 시점 — 거부하고 더 뛸 수 있다
  const advised = retirementAdvice(s);
  if (advised) {
    s.retireReason = advised;
    s.retireWhy = "ADVICE";
    s.retireForced = false;
    s.phase = "RETIRE_CHOICE";
    log(s, { icon: "🕯️", title: "은퇴 권고", tone: "bad", body: advised });
    return;
  }

  // 새 갈림길이 있으면 먼저 고르게 한다
  const next = pickChain(s, rng);
  if (next) {
    s.pendingEvent = next.prompt(s);
    s.phase = "EVENT";
    return;
  }
  // 국제대회와 병역은 이듬해 시즌 시작 전에 처리한다
  routeToOffseason(s, rng);
}

function routeToOffseason(s: GameState, rng: RNG) {
  // 3) FA 또는 연봉 협상
  const faEligible = s.serviceYears >= FA_SERVICE + s.faUsed * 4 && (s.contract?.remaining ?? 0) <= 0;
  if (faEligible) {
    s.pendingOffers = makeFaOffers(s, rng);
    s.phase = "FA";
    log(s, s.faUsed > 0
      ? { icon: "💰", title: "FA 자격 재취득", tone: "epic", body: "계약을 마치고 다시 자유계약선수가 되었습니다." }
      : { icon: "💰", title: "FA 자격 취득", tone: "epic", body: "자유계약선수 자격을 얻었습니다." });
    return;
  }
  const rec = s.seasons[s.lastSeasonIndex ?? s.seasons.length - 1];
  const multiYear = (s.contract?.years ?? 1) > 1 && (s.contract?.remaining ?? 0) > 0;
  if (s.contract && !multiYear) {
    s.pendingNegotiation = buildNegotiation(s, rec);
    s.phase = "NEGOTIATION";
    return;
  }
  s.phase = "STOVE";
  s.pendingTransfers = makeTransferTargets(s, rng);
}

/** 다음 시즌 준비 — 해를 넘긴다 */
function startNextYear(s: GameState, rng: RNG) {
  s.player.age += 1;
  s.year += 1;
  if (s.contract && s.contract.remaining > 0) s.contract.remaining -= 1;
  s.pendingTransfers = null;
  s.transferRequested = false;
  s.monthLines = null;
  s.seasonRoleGames = null;
  s.potmMonths = null;
  s.retireRefusedYear = null;
  s.halfLine = null;
  s.seasonLine = null;
  s.postseason = null;
  s.teamRank = null;
  s.allStar = false; s.futuresStar = false;
  s.allStarGame = null;
  s.seasonNote = null;
  s.injury = null;
  s.kboShare = 0;
  s.calledUpThisSeason = false;
  s.seasonByLevel = undefined;
  s.pendingTrade = null;
  s.sangmuApplied = false;

  // 입영은 시즌이 시작되기 전에 결정된다
  if (s.military === "PENDING" && s.player.age >= MILITARY_DEADLINE) {
    log(s, {
      icon: "🪖", title: "입영 통지", tone: "bad",
      body: `${MILITARY_DEADLINE}세가 되어 더 이상 병역을 미룰 수 없습니다. 복무 형태를 선택하세요.`,
    });
    s.phase = "MILITARY_CHOICE";
    return;
  }
  s.pendingTraining = makeTrainingOptions(s.player, rng);
  s.phase = "SPRING_CAMP";
}

/* ------------------------------------------------------------------ */
/* 메인 리듀서                                                          */
/* ------------------------------------------------------------------ */

export type Action =
  | { type: "SIM_AMATEUR" }
  | { type: "CHOOSE_PATH"; path: "DRAFT" | "COLLEGE"; college?: string }
  | { type: "DO_DRAFT" }
  | { type: "TRAIN"; optionId: string; hell?: boolean; resolveId?: string }
  | { type: "PLAY_FIRST_HALF" }
  | { type: "FINISH_HALF" }
  | { type: "RESOLVE_CLUTCH"; choice: string; where?: "AS" | "INTL" | "PS" | "AM"; /** 직접 치르고 온 결말 — 한 해에 한 번 */ hand?: DuelEnd; /** 그 타구의 방향 */ deg?: number }
  | { type: "PLAY_SECOND_HALF" }
  | { type: "PLAY_POSTSEASON" }
  | { type: "FINISH_SEASON" }
  | { type: "ANSWER_INTERVIEW"; optionId: string }
  | { type: "JOIN_NATIONAL"; join: boolean; /** 이번부터 대표팀에 나가지 않는다 */ quit?: boolean }
  | { type: "ENLIST"; option: "SANGMU" | "ACTIVE" }
  | { type: "SERVE"; optionId?: string }
  | { type: "NEGOTIATE"; optionId: string }
  | { type: "REQUEST_TRANSFER"; teamId: string }
  | { type: "APPLY_SANGMU" }
  | { type: "SKIP_STOVE" }
  | { type: "ACCEPT_OFFER"; teamId: string }
  | { type: "DEFER_FA" }
  | { type: "CHOOSE_EVENT"; optionId: string }
  | { type: "TRADE_DECIDE"; accept: boolean }
  | { type: "KEEP_PLAYING" }
  | { type: "RETIRE" }
  | { type: "CHOOSE_SECOND_LIFE"; pathId: SecondLifeId }
  | { type: "HOF_BALLOT" };

export function advance(prev: GameState, action: Action): GameState {
  const s = clone(prev);
  // 입단 계약서는 지명 직후 한 번만 보여준다.
  // UI가 없는 자동 플레이에서도 다음 액션이 오면 자동으로 닫힌다.
  if (action.type !== "DO_DRAFT") s.rookieDeal = null;
  const rng = new RNG(s.seed);
  const bump = () => { s.seed = rng.int(1, 2 ** 30); };

  switch (action.type) {
    /* ---- 아마추어 ---- */
    case "SIM_AMATEUR": {
      const level: LevelTag = s.phase === "HS_SEASON" ? "HS" : "COLLEGE";
      runAmateurSeason(s, rng, level);
      if (level === "HS") s.phase = "PATH_CHOICE";
      else {
        // 대학은 2년 단위 — 2학년·4학년에 드래프트 기회
        const done = s.seasons.filter((x) => x.level === "COLLEGE").length;
        const span = done >= 2 ? 1 : 2; // 4학년을 마치면 졸업까지 한 해
        s.player.age += span;
        s.year += span;
        // 두 해를 치른 기록이다 — 끝난 해로 적는다 (2028년 대회가 "2026 시즌 결과"로 떴다)
        const rec = s.seasons[s.seasons.length - 1];
        rec.year = s.year; rec.age = s.player.age;
        // 마지막 한 해분은 아래 훈련으로 대신한다 — 안 그러면 성장이 이중으로 들어가
        // 대학 경로가 프로(매년 캠프 1회)보다 일방적으로 유리해진다
        const collegeRate = developmentRate("COLLEGE", "주전", s.player.age) * amateurDevBonus(s);
        for (let i = 0; i < span - 1; i++) grow(s.player, rng, null, collegeRate);
        // 대학에도 비시즌 훈련이 있다. 이게 없으면 매년 캠프를 도는 고졸 프로에 비해
        // 대학 경로가 일방적으로 불리해진다.
        s.pendingTraining = makeTrainingOptions(s.player, rng);
        s.phase = "SPRING_CAMP";
      }
      bump();
      return s;
    }

    case "CHOOSE_PATH": {
      // 이미 미지명된 상태에서 프로행을 고르면 육성선수 입단이다
      if (action.path === "DRAFT" && s.draftMissed) {
        const team = rng.pick(TEAMS.filter((t) => t.youth >= 55));
        s.draftPick = { round: 0, overall: 0, teamId: team.id };
        s.contract = { teamId: team.id, salary: MIN_SALARY, years: 1, remaining: 1, role: "육성선수" };
        log(s, {
          icon: "🪶", title: "육성선수 입단", tone: "neutral",
          body: `${team.name}에 육성선수(신고선수)로 입단합니다. 등록조차 되지 않은 바닥에서 시작합니다.`,
        });
        // 지명받은 선수와 똑같이 이듬해 봄에 합류한다 — 안 넘기면 한 해에 고교와 프로를 다 뛴다
        s.player.age += 1;
        s.year += 1;
        grow(s.player, rng, null, developmentRate("HS", "주전", s.player.age) * amateurDevBonus(s));
        s.pendingTraining = makeTrainingOptions(s.player, rng);
        s.phase = "SPRING_CAMP";
        bump();
        return s;
      }
      if (action.path === "DRAFT") {
        // 지명은 마지막 시즌을 마친 그 상태로 받는다.
        // 여기서 나이를 올리고 성장시키면 진로 화면의 지명 확률과 드래프트 화면의 확률이
        // 어긋나 보인다 (유저가 고르기만 했는데 확률이 오른다).
        s.phase = "DRAFT";
        log(s, { icon: "📋", title: "신인 드래프트 신청", tone: "neutral", body: "프로 지명을 기다립니다." });
      } else {
        // 대학 진학도 지명과 마찬가지로 나이를 여기서 올리지 않는다.
        // 입단 시점(DO_DRAFT)에 한 번만 올려야 고졸·대졸 입단 나이가 어긋나지 않는다.
        s.draftMissed = false;
        s.phase = "COLLEGE_SEASON";
        grow(s.player, rng, null, developmentRate("HS", "주전", s.player.age) * amateurDevBonus(s));
        // 3학년 때는 다니던 학교에 그대로 남는다
        const stay = !!collegeByName(s.college);
        if (!stay) s.college = collegeByName(action.college)?.name ?? collegeOffers(collegeKey(s))[1].name;
        log(s, stay
          ? { icon: "🎓", title: "대학 잔류", tone: "neutral", body: `${s.college}에서 두 해를 더 뛰고 졸업한 뒤 다시 도전합니다.` }
          : { icon: "🎓", title: `${s.college} 진학`, tone: "neutral", body: "두 시즌을 더 뛰며 기량을 높인 뒤 드래프트에 도전합니다." });
      }
      bump();
      return s;
    }

    case "DO_DRAFT": {
      runDraft(s, rng);
      if (s.phase !== "PATH_CHOICE") {
        // 같은 해에 지명받은 동기들 — 여기서부터 같이 늙는다
        s.rivals = makeRivals(rng, s.contract?.teamId ?? "DAG", s.player.age + 1, s.player.kind, s.draftPick?.overall);
        // 지명을 받은 뒤 한 해를 넘겨 프로 첫 캠프에 합류한다 (가을 지명 → 이듬해 봄 입단)
        s.player.age += 1;
        s.year += 1;
        grow(s.player, rng, null, developmentRate("HS", "주전", s.player.age) * amateurDevBonus(s));
        s.pendingTraining = makeTrainingOptions(s.player, rng);
        s.phase = "SPRING_CAMP";
      }
      bump();
      return s;
    }

    /* ---- 스프링캠프 ---- */
    case "TRAIN": {
      const opt: TrainingOption | undefined = s.pendingTraining?.find((o) => o.id === action.optionId);
      const styleBefore = styleOf(s.player);
      const abBefore = { ...s.player.abilities };
      let campInjury = 0, campName = "";
      // 캠프 훈련 "전" 값을 기록한다 — 지난 시즌 종료 시점과 같다
      s.ovrAtSeasonStart = overall(s.player);
      // 지옥 훈련 — 커리어 두 번뿐인 도박. 되면 크게 늘고 안 되면 한 해를 버린다.
      const hell = !!action.hell && (s.hellUsed ?? 0) < HELL_LIMIT;
      let hellMul = 1;
      let hellWon = false;
      if (hell) {
        s.hellUsed = (s.hellUsed ?? 0) + 1;
        hellWon = rng.chance(hellOdds(s.player));
        hellMul = hellWon ? 2.3 : 0.42;
      }
      // 평범한 겨울도 늘 같지는 않다 — 같은 메뉴를 골라도 잘 풀린 해와 헛돈 해가 갈린다.
      // 지옥 훈련은 성공/실패가 이미 드라마이므로 등급을 겹쳐 씌우지 않는다.
      const grade = hell ? null : rollTrainGrade(s.player, rng, mergeEffects(s.perks).trainTilt ?? 0);
      if (grade) hellMul *= grade.mul;
      if (opt) {
        // 부상 위험 자체는 낮다 — 지옥의 위험은 부상이 아니라 "헛수고"다
        const risk = opt.risk * (hell ? 2.2 : 1);
        campName = opt.name;
        if (rng.chance(clamp(risk * injuryRiskMultiplier(s.player), 0, 0.75))) {
          s.player.condition = clamp(s.player.condition - 25, 20, 100);
          setAb(s.player.abilities, "durability" as never, clamp(getAb(s.player.abilities, "durability" as never) - rng.int(2, 5), 10, ABILITY_MAX));
          // 캠프에서 다치면 시즌 출발이 늦어진다
          campInjury = rng.float(0.15, 0.45);
          log(s, {
            icon: "⚠️", title: "캠프 중 부상", tone: "bad",
            body: `«${opt.name}» 훈련을 하다 다쳤습니다. 개막을 재활로 맞습니다.`,
          });
        }
        // 라커룸 분위기는 몸 상태로 나타난다 — 동료 관계가 좋으면 시즌을 가볍게 시작한다
        const clubhouse = (s.teammate - 55) * 0.16;
        s.player.condition = clamp(
          s.player.condition * 0.55 + 75 * 0.45 - opt.conditionCost * (hell ? 2.4 : 1) + clubhouse,
          25, 100);
        // 직전 시즌을 어디서 뛰었는지가 성장 폭을 좌우한다
        const devRate = campRate(s);
        // 지난 시즌의 각오가 이 겨울의 성장으로 돌아온다 (몸을 만든 해는 크게 자란다)
        const RG = resolveEffect(s);
        const ovrBefore = overall(s.player);
        const { deltas, gains, aging, opened } = grow(s.player, rng, opt, devRate * RG.growth, hellMul,
          { breakMul: RG.breakMul, declineGuard: RG.declineGuard, hellWon });
        const ovrAfter = overall(s.player);
        /**
         * 오른 것만 보여주면 화면이 거짓말을 한다.
         *
         * 서른다섯 선수는 훈련이 잘 풀려도 노쇠가 상승분을 상쇄해 **총합이
         * 0 근처**가 된다. 오른 항목만 세면 "훈련이 잘 풀렸다 · 성장 없음"이
         * 되어 앞뒤가 안 맞는다. 실제로는 구속 +2, 스태미나 −3처럼
         * 오르내림이 같이 있었다. (실제로 겪음)
         *
         * 그렇다고 합쳐진 값을 "훈련 결과"라고 적으면 이번엔 반대로 거짓말이
         * 된다 — **훈련은 능력치를 깎지 않는다.** 깎은 건 나이다.
         * 훈련이 보탠 몫(`gains`)과 세월이 가져간 몫(`aging`)을 따로 적는다.
         */
        const pick = (src: Partial<Record<string, number>>, keep: (v: number) => boolean) =>
          (Object.entries(src) as [string, number][])
            .filter(([, v]) => keep(v))
            .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
        const moves = pick(deltas, (v) => v !== 0).sort((a, b) => b[1] - a[1]);
        const ups = moves.filter(([, v]) => v > 0);
        const downs = moves.filter(([, v]) => v < 0);
        const trained = pick(gains, (v) => v > 0);
        const aged = pick(aging, (v) => v < 0);
        /** 훈련이 없었어도 컸을 몫 — 어릴수록 크다 */
        const grown = pick(aging, (v) => v > 0);
        const fmtMove = (list: [string, number][]) =>
          list.map(([k, v]) => `${ABILITY_LABEL[k] ?? k} ${v > 0 ? "+" : "−"}${Math.abs(v)}`).join(", ");
        const gainText = moves.length
          // 합쳐서 "상승"으로 적으니 "헛돈 겨울" 옆에 구속 +7이 떴다 (실제로 겪음). 통보처럼 몫을 갈라 적는다
          ? [trained.length ? `훈련 ${fmtMove(trained)}` : "", grown.length ? `자연 성장 ${fmtMove(grown)}` : "",
            aged.length ? `${s.player.age >= 30 ? "나이 영향" : "내려감"} ${fmtMove(aged)}` : ""]
            .filter(Boolean).join(" · ")
          : (s.player.age >= 31
            ? "오르지도 내리지도 않았습니다. 이 나이엔 지키는 것도 성과입니다."
            : "눈에 띄는 성장은 없었습니다.");
        // 나이가 들어 하락을 막은 해는 "성장 없음"이 아니라 "방어"다
        const defended = s.player.age >= 31 && !ups.length && downs.length > 0;
        /** 훈련은 제 몫을 했는데 나이가 그보다 크게 가져간 겨울 */
        const outrun = trained.length > 0 && ovrAfter < ovrBefore;
        /**
         * 통보에 올릴 줄 — 훈련이 보탠 것 · 저절로 자란 것 · 세월이 가져간 것.
         *
         * 저절로 자란 몫을 빼놓으면 OVR이 왜 올랐는지 말해 주는 줄이 없다.
         * 스물한 살은 한 해 상한을 그 몫만으로 채우기도 해서, 실패한 지옥 훈련에
         * "소득 없음 · OVR 74 → 80"이 나란히 떴다. (실제로 겪음)
         */
        const campRows: NonNullable<Notice["change"]> = [
          // 라벨은 통보 카드의 라벨 칸(한 줄)에 들어가야 한다 — 길면 두 줄로 깨진다
          {
            label: "훈련 효과", from: "—",
            to: trained.length ? fmtMove(trained.slice(0, 4)) : "소득 없음",
            ...(trained.length ? { mood: "up" as const } : {}),
          },
          ...(grown.length
            ? [{
              label: "자연 성장", from: "—", mood: "up" as const,
              to: fmtMove(grown.slice(0, 4)) + (grown.length > 4 ? ` 외 ${grown.length - 4}개` : ""),
            }]
            : []),
          // 스무 살의 하락은 나이 탓이 아니라 그해가 안 풀린 것이다 — 말을 나눈다
          ...(aged.length
            ? [{ label: s.player.age >= 30 ? "나이 영향" : "내려감", from: "—", to: fmtMove(aged.slice(0, 4)), mood: "down" as const }]
            : []),
          ...(Object.keys(opened).length
            ? [{ label: "잠재력", from: "—", to: fmtMove(pick(opened, (v) => v > 0)), mood: "up" as const }]
            : []),
          {
            label: "OVR", from: String(ovrBefore), to: String(ovrAfter),
            ...(ovrAfter !== ovrBefore ? { mood: ovrAfter > ovrBefore ? "up" as const : "down" as const } : {}),
          },
        ];
        /** 실패한 지옥 훈련의 뒷말 — 실제로 는 만큼, 는 까닭대로만 말한다 */
        const hellLost = ovrAfter <= ovrBefore ? "갈아 넣은 겨울이 기량으로 돌아오지 않았습니다."
          : trained.length ? "늘긴 했지만, 갈아 넣은 값은 못 했습니다."
            : s.player.age <= 26 ? "기량이 늘어난 건 훈련이 아니라 한창 크는 나이 덕입니다."
              : "기량이 조금 늘어난 건 훈련 덕이 아닙니다.";

        if (hell) {
          const left = HELL_LIMIT - (s.hellUsed ?? 0);
          log(s, {
            icon: hellWon ? "🔥" : "💤",
            title: hellWon ? "지옥 훈련 성공" : "지옥 훈련 실패",
            tone: hellWon ? "epic" : "bad",
            /**
             * 실패인데 상승폭이 크게 찍히면 화면이 스스로를 부정한다.
             * 지옥 훈련의 대가는 "안 자라는 것"이 아니라 **덜 자라는 것**이다 —
             * 어린 선수는 실패해도 나이 덕에 몸이 큰다. 문구가 그걸 말해야 한다.
             * (실제로 겪음: "한 해를 흘려보냈습니다 · 구속 +8, 변화구 +6…")
             */
            body: hellWon
              ? `몸이 버텨냈습니다. ${gainText}`
              : `몸이 따라주지 않아 겨울이 어그러졌습니다. ${hellLost} ${gainText}`,
          });
          notify(s, {
            icon: hellWon ? "🔥" : "💤", eyebrow: "Hell Training",
            title: hellWon ? "지옥 훈련 성공" : "지옥 훈련 실패",
            tone: hellWon ? "epic" : "bad",
            body: hellWon
              ? `${opt.name} — 몸을 갈아 넣은 겨울이 결실을 맺었습니다.`
              : `${opt.name} — 몸이 따라주지 않았습니다. ${hellLost}`,
            change: [
              ...campRows,
              { label: "남은 기회", from: `${left + 1}회`, to: `${left}회` },
            ],
          });
        } else if (grade) {
          log(s, {
            icon: grade.icon, title: `${opt.name} — ${grade.label}`, tone: grade.tone,
            body: `${defended || outrun ? "나이를 이길 수는 없지만, 갈아 넣은 만큼 덜 빠졌습니다." : grade.note} ${gainText}`,
          });
          // 훈련은 선수가 직접 고른 선택이다 — 결과를 로그에만 남기면
          // 무엇이 달라졌는지 모른 채 시즌으로 넘어간다. 오버레이로 띄운다.
          notify(s, {
            icon: grade.icon, eyebrow: "Spring Camp", title: grade.label, tone: grade.tone,
            body: outrun
              ? `${opt.name} — ${grade.note} 훈련은 제 몫을 했지만, 나이가 그보다 더 가져갔습니다.`
              : `${opt.name} — ${grade.note}`,
            change: [
              { label: "훈련 방향", from: "—", to: opt.name },
              ...campRows,
            ],
          });
        }
      }
      /*
       * 훈련을 거듭하면 선수 유형 자체가 바뀐다.
       *
       * **여기가 유형이 바뀌는 유일한 자리다.** 화면은 `styleOf`로 저장된 값만
       * 읽으므로, 여기서 갈아 끼우지 않는 한 고른 유형이 그대로 간다.
       * `restyle`은 지금 유형보다 뚜렷하게 더 들어맞을 때만 갈아탄다.
       * 그리고 **방금 키운 능력과 반대로 가는 유형**으로는 바뀌지 않는다.
       */
      const path = TRAINING_PATHS.find((t) => t.id === opt?.id);
      const styleAfter = restyle(s.player, path && {
        main: path.main, leadsTo: path.leadsTo,
        dropped: path.main.some((k) => getAb(s.player.abilities, k) < getAb(abBefore, k)),
      });
      if (styleAfter.id !== styleBefore.id) {
        s.player.styleId = styleAfter.id;
        log(s, {
          icon: "🔀", title: "유형 변화", tone: "good",
          body: `${styleBefore.name} → ${styleAfter.name}. ${styleAfter.desc}. (${styleBasis(s.player, styleAfter)})`,
        });
        /**
         * 유형이 바뀌는 건 **커리어의 방향이 바뀌는 일**이다.
         * 로그에만 남기면 겨울을 몇 번 넘기는 사이 조용히 다른 선수가 되어 있다 —
         * 무엇이 언제 바뀌었는지 모른 채 넘어간다. 확인을 받는다.
         */
        notify(s, {
          icon: "🔀", eyebrow: "Style", title: "유형 변화", tone: "epic",
          body: `${styleAfter.desc}. 이번 겨울을 지나며 몸에 맞는 야구가 달라졌습니다.`,
          change: [
            { label: "선수 유형", from: styleBefore.name, to: styleAfter.name },
            { label: "강점", from: styleBasis(s.player, styleBefore), to: styleBasis(s.player, styleAfter) },
          ],
        });
      }
      /**
       * 각오는 **성장 계산이 끝난 뒤에** 갈아 끼운다.
       * 이 겨울의 성장은 *지난 시즌* 각오의 결과다 — 몸을 만든 해의 보상이
       * 다음 캠프에서 돌아와야 "올해를 버리고 내년을 산다"가 성립한다.
       */
      const nextResolve = RESOLVES.find((r) => r.id === action.resolveId);
      if (nextResolve) {
        s.seasonResolve = nextResolve.id;
        s.resolveHistory = [...(s.resolveHistory ?? []), nextResolve.id];
        log(s, {
          icon: nextResolve.icon, title: `올해의 각오 — ${nextResolve.name}`, tone: "neutral",
          body: `${nextResolve.desc} (${nextResolve.trade})`,
        });
      }
      s.pendingResolve = null;
      s.pendingTraining = null;

      // 아마추어(대학) 훈련이면 프로 시즌 셋업 없이 진로로 돌아간다
      if (!s.contract) {
        const collegeDone = s.seasons.filter((x) => x.level === "COLLEGE").length;
        s.phase = collegeDone >= 2 ? "DRAFT" : "PATH_CHOICE";
        bump();
        return s;
      }

      openSeason(s, rng, campInjury, 1, campName);
      // 대표팀 발탁은 시즌 개막 전에 통보된다 (대회는 시즌 중에 치른다)
      const tourney = tournamentOf(s.year);
      // 그 달을 통째로 쉴 선수는 부르지 않는다 (WBC는 개막 앞이라 4월을 본다)
      const month = tourney && { PRE: 0, MID: H1_MONTHS.length - 1, LATE: H1_MONTHS.length + 1, POST: -1 }[tourney.slot];
      const lying = month !== null && month !== undefined && (s.monthAvail?.[month] ?? 1) <= OUT_ALL_MONTH;
      if (tourney && s.seasonLevel === "KBO" && !lying && isCalledUp(s, tourney, rng)) {
        s.pendingTournament = tourney.id;
        notify(s, {
          icon: tourney.icon, eyebrow: "National Team", title: `${tourney.name} 대표팀 발탁`,
          tone: "epic",
          body: `${s.year}년 ${tourney.month}에 열리는 ${tourney.name} 예비 명단에 이름을 올렸습니다.`
            + (tourney.exemption && s.military === "PENDING" ? ` ${tourney.exemption}.` : ""),
        });
        s.phase = "INTERNATIONAL";
      } else {
        armClutch(s, rng, H1_MONTHS);
        s.phase = "FIRST_HALF";
      }
      bump();
      return s;
    }

    /* ---- 전반기 ---- */
    /**
     * 반기는 **계산까지만** 한다.
     * 올스타 선정·트레이드 제안은 전반기 성적을 보고 판정하는데, 그 사이에
     * 중계에서 승부처를 치르면 기록이 한 번 더 바뀐다. 판정을 여기서 해버리면
     * 6월에 친 끝내기 홈런이 올스타 선정에 반영되지 않는다.
     * 그래서 판정은 중계가 끝난 뒤 FINISH_HALF로 미룬다.
     */
    case "PLAY_FIRST_HALF": {
      runTournament(s, rng, "PRE");
      s.monthLines = playHalf(s, rng, H1_MONTHS);
      playStandings(s, H1_MONTHS.length, s.monthLines);
      s.halfLine = mergeLines(s.monthLines.map((m) => m.line));
      s.liveHalf = "H1";
      s.phase = "HALF_REVIEW";
      bump();
      return s;
    }

    /* ---- 후반기 ---- */
    case "PLAY_SECOND_HALF": {
      // 승부처를 고르지 않고 넘어갔다면, 여기서라도 올스타전 결과는 남긴다
      if (s.allStarGame?.clutchSituation && !s.allStarGame.clutch) {
        logAllStarGame(s, s.allStarGame);
      }
      s.monthLines = playHalf(s, rng, H2_MONTHS, true);
      playStandings(s, H1_MONTHS.length + H2_MONTHS.length, s.monthLines);
      s.seasonLine = mergeLines([s.halfLine, ...s.monthLines.map((m) => m.line)]);
      s.liveHalf = "H2";
      s.phase = "HALF_REVIEW";
      bump();
      return s;
    }

    /**
     * 중계가 끝났다. 이제 전반기 성적을 보고 판정한다.
     * 승부처까지 반영된 최종 기록으로 올스타·트레이드·순위가 정해진다.
     */
    case "FINISH_HALF": {
      if (s.phase !== "HALF_REVIEW") return s;
      const which = s.liveHalf;
      s.liveHalf = null;
      s.pendingClutch = null;

      if (which === "H1") {
        runTournament(s, rng, "MID");

        // 트레이드 데드라인 — 하위권 팀의 좋은 선수에게 우승 도전팀이 손을 내민다
        s.pendingTrade = null;
        if (s.seasonLevel === "KBO" && s.contract && (s.contract.remaining ?? 0) > 0) {
          const home = teamById(s.contract.teamId);
          const value = s.halfLine?.war ?? 0;
          const weak = powerOf(s, home.id) <= 66;
          const chance = clamp((weak ? 0.18 : 0.05) + value * 0.07, 0, 0.45);
          if (rng.chance(chance)) {
            const contenders = TEAMS.filter((t) => t.id !== home.id && powerOf(s, t.id) >= 70);
            if (contenders.length) {
              const to = rng.pick(contenders);
              const proYears = s.seasons.filter((r) => r.level === "KBO" || r.level === "MINOR").length;
              const { role } = assignRole(s.player, to, s.serviceYears, 55, rng, proYears, 0, powerOf(s, to.id));
              // 전력이 좋아도 올해 순위가 처졌으면 "우승 도전"이 아니다
              const race = (s.standings ? rowOf(s.standings, to.id)?.rank ?? 9 : 1) <= PS_CUT;
              s.pendingTrade = {
                teamId: to.id, role,
                note: josa(`${to.name}이(가) ${race ? "우승에 도전하기 위해" : "순위를 끌어올리려고"} ${s.player.name} 선수를 원합니다.`),
              };
              log(s, {
                icon: "📞", title: "트레이드 제안", tone: "neutral",
                body: `${home.name} → ${to.name}. ${race ? "후반기를 순위 싸움 하는 팀에서 보낼 수 있습니다." : "후반기를 새 팀에서 보낼 수 있습니다."}`,
              });
            }
          }
        }

        s.allStar = judgeAllStar(
          // 지금 뛰는 곳의 기록만 본다 — 6월에 올라온 불펜이 2군 성적으로 뽑혔다 (실제로 겪음)
          s.seasonByLevel?.[s.seasonLevel === "KBO" ? "KBO" : "MINOR"] ?? s.halfLine!, s.seasonLevel ?? "MINOR", s.player.fame, rng, s.seasonRole);
        s.futuresStar = s.allStar && s.seasonLevel !== "KBO";
        s.allStarGame = null;
        if (s.allStar && s.contract) {
          // 2군에서 뽑히면 퓨처스 올스타다 — 무대가 작은 만큼 인지도도 덜 오른다
          const futures = s.seasonLevel === "MINOR";
          const label = futures ? "퓨처스 올스타" : "올스타";
          s.player.fame = clamp(s.player.fame + (futures ? rng.int(1, 3) : rng.int(3, 7)), 0, 100);
          log(s, {
            icon: "⭐", title: `${label} 선정`, tone: futures ? "good" : "epic",
            body: futures
              ? "퓨처스리그 전반기 활약을 인정받아 퓨처스 올스타에 선정되었습니다."
              : "전반기 활약을 인정받아 올스타에 선정되었습니다.",
          });
          const game = simAllStarGame(s.player, s.contract.teamId, rng, futures ? "MINOR" : "KBO");
          // 7월도 8월도 통째로 쉬는 선수가 그 사이의 올스타전에 나갈 수는 없다
          const k = H1_MONTHS.length;
          const lying = (s.monthAvail?.[k - 1] ?? 1) <= OUT_ALL_MONTH && (s.monthAvail?.[k] ?? 1) <= OUT_ALL_MONTH;
          s.allStarGame = lying ? null : game;
          if (lying) log(s, { icon: "🏥", title: `${label} 불참`, tone: "neutral", body: "다친 몸이 낫지 않아 경기에는 나서지 못했습니다. 선정 기록은 그대로 남습니다." });
          // 큰 무대에도 승부처를 하나씩 — 보는 눈이 다른 만큼 인지도가 크게 움직인다
          if (!futures && s.allStarGame) {
            s.allStarGame.clutchSituation = rollStageClutch("AS", s, rng, "올스타전", s.allStarGame.won);
          }
          const ag = s.allStarGame;
          if (ag?.mvp) s.player.fame = clamp(s.player.fame + 7, 0, 100);
          // 승부처가 걸려 있으면 결과를 아직 적지 않는다 —
          // 9회 2사를 고르기도 전에 소식란에 스코어가 먼저 뜬다. (실제로 겪음)
          if (ag && !ag.clutchSituation) logAllStarGame(s, ag);
        }
        armClutch(s, rng, H2_MONTHS);
        s.phase = "ALL_STAR";
        bump();
        return s;
      }

      // 부상은 시즌을 다 치른 뒤에 적는다 — 7월에 적었더니 9월에 다칠 것을 미리 말했다 (실제로 겪음)
      if (s.seasonNote) log(s, { icon: "🏥", title: "부상", tone: "bad",
        body: `${s.injury?.how ? `${s.injury.when ? `${s.injury.when}, ` : ""}${s.injury.how} ` : ""}${s.seasonNote}` });
      runTournament(s, rng, "LATE");
      const team = s.contract ? teamById(s.contract.teamId) : null;
      if (s.seasonLevel === "KBO" && team && s.seasonLine) {
        // 순위표가 없던 세이브는 후반기 중계 중에 들어올 수 있다 — 빈 달을 메운다
        playStandings(s, H1_MONTHS.length + H2_MONTHS.length, s.monthLines ?? []);
        s.teamRank = rowOf(s.standings!, team.id)!.rank;
      } else {
        s.teamRank = null;
      }
      if (s.teamRank && s.teamRank <= PS_CUT && team) {
        s.phase = "POSTSEASON";
      } else {
        runTournament(s, rng, "POST");
        closeSeason(s, rng);
        s.phase = "SEASON_END";
      }
      bump();
      return s;
    }

    /**
     * 승부처를 지금 치른다 — 중계가 그 달에 멈춰 선택을 기다린다.
     * 결과는 그 달 기록에 더해지고, 반기·시즌 합계를 다시 맞춘다.
     */
    case "RESOLVE_CLUTCH": {
      // 직접 치르는 것은 한 해에 한 번이다. 실제로 승부가 풀렸을 때만 썼다고 적는다
      const hand = action.hand && canDuel(s) ? action.hand : undefined;
      const spent = () => { if (hand) s.duelYear = s.year; };
      /** 무대 하나를 처리한다 — 기록에 타석을 얹고 인지도·신뢰를 움직인다 */
      const settle = (
        situation: Clutch | undefined,
        put: (r: ClutchResult, line: StatLine) => void,
        /** 큰 무대는 보는 눈이 달라 인지도가 더 크게 움직인다 */
        fameScale = 1,
      ): GameState | null => {
        if (!situation) return null;
        const r = resolveClutch(situation, action.choice, s, rng, hand, action.deg);
        spent();
        tallyClutch(s, situation, r);
        put(r, applyClutchToLine(emptyLine(s.player.kind), r));
        s.player.fame = clamp(s.player.fame + Math.round(r.outcome.fame * fameScale), 0, 100);
        s.trust = clamp(s.trust + r.outcome.trust, 0, 100);
        s.player.condition = clamp(s.player.condition + r.outcome.condition, 25, 100);
        bump();
        return s;
      };

      if (action.where === "AS" && s.allStarGame?.clutchSituation && !s.allStarGame.clutch) {
        const ag = s.allStarGame;
        return settle(ag.clutchSituation, (r) => {
          ag.clutch = r;
          ag.line = applyClutchToLine(ag.line, r);
          ag.score = fitScore(ag.score, ag.won, ag.line);
          logAllStarGame(s, ag);
        }, 1.6) ?? s;
      }
      if (action.where === "PS" && s.postseason?.clutchSituation && !s.postseason.clutch) {
        const ps = s.postseason;
        return settle(ps.clutchSituation, (r) => {
          ps.clutch = r;
          /**
           * 승부처는 **마지막 시리즈의 한 타석**이다.
           * 시리즈별 기록에 얹고 **합계는 다시 합해서** 낸다 —
           * 두 곳에 따로 더하면 갈라진다. (실제로 겪음: 가을야구 안타 합계가
           * 늘 시리즈합 +1 / 자책 상한이 시리즈에만 걸려 ERA가 어긋났다)
           */
          const lastRound = ps.rounds[ps.rounds.length - 1];
          if (lastRound) {
            lastRound.before = lastRound.line;
            lastRound.line = applyClutchToLine(lastRound.line, r);
          }
          ps.line = ps.rounds.length ? mergeLines(ps.rounds.map((x) => x.line)) : applyClutchToLine(ps.line, r);
          /**
           * 가을야구는 시즌을 닫은 뒤(중계 중)에 승부처를 치른다.
           * clone()이 JSON 왕복이라 SeasonRecord.ps와 s.postseason은 이미
           * 서로 다른 객체다 — 둘 다 손대지 않으면 기록에 남지 않는다.
           */
          const rec = s.seasons[s.lastSeasonIndex ?? -1];
          if (rec?.ps) rec.ps = ps;
        }, 1.8) ?? s;
      }
      if (action.where === "AM") {
        const rec = s.seasons[s.lastSeasonIndex ?? -1];
        if (!rec?.clutchSituation || rec.clutch) return s;
        return settle(rec.clutchSituation, (r) => {
          rec.clutch = r;
          rec.line = applyClutchToLine(rec.line, r);
        }, 0.5) ?? s;
      }
      if (action.where === "INTL") {
        // 지난 대회에서 건너뛴 승부처가 남아 있을 수 있다 — 올해 것만 푼다
        const intl = s.intlResults.find((x) => x.year === s.year && x.clutchSituation && !x.clutch);
        if (!intl) return s;
        return settle(intl.clutchSituation, (r) => {
          intl.clutch = r;
          // 승부처는 실제로 나간 마지막 경기의 한 타석이다 —
          // 경기별 기록에 얹고, 대회 합계는 경기들을 다시 합해서 낸다
          const target = intl.games[clutchGameIndex(intl.games)];
          if (target) {
            target.line = applyClutchToLine(target.line, r);
            target.score = fitScore(target.score, target.won, target.line);
          }
          intl.line = intl.games.length
            ? mergeLines(intl.games.map((x) => x.line))
            : applyClutchToLine(intl.line, r);
          intl.note = intlNote(intl.medal, intl.rank, intl.line);
        }, 2) ?? s;
      }

      const lines = s.monthLines;
      const mi = lines?.findIndex((m) => m.clutchSituation && !m.clutch) ?? -1;
      if (!lines || mi < 0) return s;
      const m = lines[mi];
      const r = resolveClutch(m.clutchSituation!, action.choice, s, rng, hand, action.deg);
      spent();
      tallyClutch(s, m.clutchSituation!, r);
      m.line = applyClutchToLine(m.line, r);
      m.clutch = r;
      // 2군은 보는 눈이 적다 — 같은 활약이어도 이름이 덜 알려진다
      const fameScale = m.level === "MINOR" ? 0.35 : 1;
      s.player.fame = clamp(s.player.fame + Math.round(r.outcome.fame * fameScale), 0, 100);
      s.trust = clamp(s.trust + r.outcome.trust, 0, 100);
      s.player.condition = clamp(s.player.condition + r.outcome.condition, 25, 100);
      const bucket = s.seasonByLevel;
      if (bucket?.[m.level as "KBO" | "MINOR"]) {
        bucket[m.level as "KBO" | "MINOR"] = applyClutchToLine(bucket[m.level as "KBO" | "MINOR"]!, r);
      }
      // 승부처가 얹혔으니 합계를 다시 낸다
      if (s.liveHalf === "H1") {
        s.halfLine = mergeLines(lines.map((x) => x.line));
      } else {
        s.seasonLine = mergeLines([s.halfLine, ...lines.map((x) => x.line)]);
      }
      bump();
      return s;
    }

    /* ---- 가을야구 ---- */
    case "PLAY_POSTSEASON": {
      const team = s.contract ? teamById(s.contract.teamId) : null;
      if (team && s.teamRank) {
        s.postseason = simPostseason(s.player, team.id, s.teamRank, s.seasonAvailability, rng, (id) => powerOf(s, id),
          s.standings?.year === s.year && isFinal(s.standings) ? tableOf(s.standings).map((r) => r.id) : undefined, s.seasonRole ?? undefined);
        const last = s.postseason.rounds[s.postseason.rounds.length - 1];
        // 승부처는 마지막 시리즈의 한 타석이다 — 그 시리즈의 결과에 말을 맞춘다
        s.postseason.clutchSituation = rollStageClutch("PS", s, rng, "가을야구", last?.win, "", [], (() => {
          const [w, l] = (last?.score.match(/\d+/g) ?? ["0", "0"]).map(Number);
          const ps = s.postseason, at = ps.rounds.length - 1;
          return { round: last?.name, games: w + l, losses: l, nth: ps.rounds.length, fits: (t: string) => canStage(ps, at, t) };
        })());
        // 결과 문구는 시리즈가 아니라 **승부처가 걸린 그 경기**의 승패를 따른다 — 전광판이 바로 뒤에 뜬다
        s.postseason.clutchSituation.teamWon = clutchGameWon(s.postseason, s.player.name, s.year);
        log(s, {
          icon: s.postseason.champion ? "🏆" : "🍁",
          title: s.postseason.champion ? "한국시리즈 제패" : `${last?.name ?? "가을야구"} 탈락`,
          tone: s.postseason.champion ? "epic" : "neutral",
          body: s.postseason.rounds.map((r) => `${r.name} ${r.win ? "승" : "패"}(${r.score}${evenNote(r.score)})`).join(" · "),
        });
      }
      runTournament(s, rng, "POST");
      closeSeason(s, rng);
      s.phase = "SEASON_END";
      bump();
      return s;
    }

    /* ---- 시즌 총평 ---- */
    case "FINISH_SEASON": {
      routeAfterSeason(s, rng);
      bump();
      return s;
    }

    /* ---- 시즌 결산 인터뷰 ---- */
    case "ANSWER_INTERVIEW": {
      const rec = s.seasons[s.lastSeasonIndex ?? -1];
      const q = INTERVIEWS.find((x) => x.id === s.pendingInterview);
      if (q && rec) {
        const ctx = mediaContext(s, rec);
        const r = applyInterview(s, q, action.optionId, ctx);
        const moved = [
          r.trust ? `구단 신뢰 ${r.trust > 0 ? "+" : "−"}${Math.abs(r.trust)}` : "",
          r.teammate ? `동료 관계 ${r.teammate > 0 ? "+" : "−"}${Math.abs(r.teammate)}` : "",
          r.fame ? `인지도 ${r.fame > 0 ? "+" : "−"}${Math.abs(r.fame)}` : "",
        ].filter(Boolean).join(" · ") || "아무 일도 일어나지 않았습니다";
        log(s, {
          icon: r.flop ? "🎙️" : "🎤", title: `인터뷰 — ${r.option.label}`,
          tone: r.flop ? "bad" : r.fame >= 6 ? "good" : "neutral",
          body: `${r.note ?? r.option.desc} ${moved}.`,
        });
        /**
         * 오버레이는 **말이 빗나갔을 때만** 띄운다.
         *
         * 인터뷰 카드가 고르기 전에 이미 "구단 신뢰 +3 · 동료 +6"을 보여준다 —
         * 그대로 된 걸 또 확인시키면 같은 소식에 두 번 멈추게 된다
         * (커리어당 17회였다). 빗나간 것만 news다.
         */
        if (r.flop) {
          notify(s, {
            icon: "🎙️", eyebrow: "Media", title: "말이 앞섰다", tone: "bad",
            body: `${q.question} — ${r.option.label} ${r.note ?? ""}`,
            change: [
              { label: "구단 신뢰", from: `${s.trust - r.trust}`, to: `${s.trust}` },
              { label: "동료 관계", from: `${s.teammate - r.teammate}`, to: `${s.teammate}` },
              { label: "인지도", from: `${s.player.fame - r.fame}`, to: `${s.player.fame}` },
            ],
          });
        }
      }
      s.pendingInterview = null;
      routeAfterSeason(s, rng, true);
      bump();
      return s;
    }

    /* ---- 국제대회 (발탁 통보 — 대회는 전반기 뒤에 치른다) ---- */
    case "JOIN_NATIONAL": {
      const t = s.pendingTournament ? TOURNAMENTS[s.pendingTournament] : null;
      if (t && action.join) {
        s.intlJoined = true;
        log(s, {
          icon: t.icon, title: `${t.name} 대표팀 승선`, tone: "good",
          body: `${s.year}년 ${t.month}에 열리는 ${t.name}에 출전합니다. ${
            t.slot === "PRE" ? "개막 전에 대회가 열립니다."
              : t.slot === "MID" ? "올스타 브레이크 무렵에 대회가 열립니다."
                : t.slot === "LATE" ? "후반기 중에 대회가 열립니다."
                  : "시즌을 모두 마친 뒤 대회가 열립니다."}`,
        });
      } else if (t && action.quit && canQuitNational(s)) {
        // 거절할 때마다 깎이는 인지도는 깎지 않는다. 대신 앞으로 얻을 기회를 내려놓는다
        s.intlJoined = false;
        s.pendingTournament = null;
        s.nationalQuit = s.year;
        const times = s.intlResults.length;
        log(s, {
          icon: "🇰🇷", title: "대표팀 은퇴", tone: "neutral",
          body: times ? `태극마크를 ${times}번 달고 국가대표 생활을 마쳤습니다. 이제 소속팀에 전념합니다.`
            : "앞으로 대표팀에 나가지 않기로 했습니다. 소속팀에 전념합니다.",
        });
      } else if (t) {
        s.intlJoined = false;
        s.pendingTournament = null;
        s.player.fame = clamp(s.player.fame - 4, 0, 100);
        log(s, { icon: "🙅", title: "대표팀 고사", tone: "neutral", body: `${t.name} 발탁을 고사하고 소속팀에 전념합니다.` });
      }
      armClutch(s, rng, H1_MONTHS);
      s.phase = "FIRST_HALF";
      bump();
      return s;
    }

    /* ---- 병역 ---- */
    /* ---- 상무 지원 — 지원한다고 다 가는 곳이 아니다 ---- */
    case "APPLY_SANGMU": {
      const odds = sangmuOdds(s, overall(s.player));
      s.sangmuApplied = true;
      s.sangmuTries = (s.sangmuTries ?? 0) + 1;
      if (rng.chance(odds)) {
        s.military = "SANGMU";
        s.militaryLeft = MILITARY_OPTIONS.find((o) => o.id === "SANGMU")!.seasons;
        log(s, {
          icon: "🎽", title: "상무 합격", tone: "good",
          body: "국군체육부대 야구단에 최종 합격했습니다. 다음 시즌부터 퓨처스리그에서 뜁니다.",
        });
        notify(s, {
          icon: "🎽", eyebrow: "Sangmu", title: "상무 야구단 합격", tone: "epic",
          body: "지원자 가운데 최종 선발되었습니다. 다음 시즌부터 18개월간 퓨처스리그에서 실전 감각을 유지하며 복무합니다.",
          change: [{ label: "병역", from: "미필", to: "상무 복무 예정" }],
        });
        s.player.age += 1;
        s.year += 1;
        s.monthLines = null; s.halfLine = null; s.seasonLine = null;
        s.postseason = null; s.teamRank = null; s.allStar = false; s.futuresStar = false; s.allStarGame = null; s.seasonNote = null; s.injury = null;
        // 입대 전 해의 것이 전역한 해에 따라왔다 — 부대에 있던 7월에 "이달의 선수"가 붙었다 (실제로 겪음)
        s.seasonRoleGames = null; s.potmMonths = null; s.pendingTransfers = null; s.transferRequested = false;
        s.kboShare = 0; s.seasonByLevel = undefined; s.calledUpThisSeason = false; s.sangmuApplied = false;
        s.pendingTraining = null;
        s.phase = "MILITARY_SEASON";
      } else {
        log(s, {
          icon: "📪", title: "상무 불합격", tone: "bad",
          body: "경쟁에서 밀려 선발되지 못했습니다."
            + (canRetrySangmu(s) ? " 내년에 다시 지원할 수 있습니다." : " 더 이상 지원할 기회가 없습니다."),
        });
        notify(s, {
          icon: "📪", eyebrow: "Sangmu", title: "상무 불합격", tone: "bad",
          body: `선발 경쟁에서 밀렸습니다 (선발 확률 ${Math.round(odds * 100)}%). `
            + (canRetrySangmu(s)
              ? `기회가 한 번 더 남았습니다. 놓치면 ${MILITARY_DEADLINE}세에 현역으로 갑니다.`
              : `더 이상 상무에 지원할 수 없습니다. ${MILITARY_DEADLINE}세가 되면 현역으로 갑니다.`),
        });
      }
      bump();
      return s;
    }

    /* ---- 병역 ---- */
    case "ENLIST": {
      const id = action.option;
      const opt = MILITARY_OPTIONS.find((o) => o.id === id)!;
      s.military = id;
      s.militaryLeft = opt.seasons;
      log(s, {
        icon: "🪖", title: opt.name, tone: id === "SANGMU" ? "neutral" : "bad",
        body: id === "SANGMU"
          ? "상무 야구단에 입대했습니다. 퓨처스리그에서 경기를 이어갑니다."
          : "현역으로 입대했습니다. 18개월 동안 야구를 떠납니다.",
      });
      s.pendingTraining = null;
      s.phase = "MILITARY_SEASON";
      bump();
      return s;
    }

    case "SERVE": {
      const p = s.player;
      // 열여덟 달이면 다 낫는다 — 전역한 뒤에 두 해 전 부상의 재활 이야기를 이어가지 않는다
      s.nextSeasonAvailability = 1;
      s.chains = s.chains.filter((c) => c.key !== "INJURY_RETURN");
      const keys = abilityKeys(p.kind);
      // 병역은 18개월 — 첫 해는 통째로, 둘째 해는 반 시즌만 복무하고 후반기에 복귀한다
      const half = s.militaryLeft <= 1;
      const serveShare = half ? 0.5 : 1;
      // 복무에도 방침이 있다 — 상무와 현역은 고를 수 있는 것이 다르다
      const sv = serviceOptionById(s.military, action.optionId);
      let line: StatLine;
      if (s.military === "SANGMU") {
        const inp = {
          player: p, level: "ARMY" as LevelTag, role: defaultRole(p),
          teamPower: 60, availability: 1, rng, share: serveShare,
          extraAdj: sv.adj,
        };
        line = p.kind === "HITTER" ? simHitter(inp) : simPitcher(inp);
        grow(p, rng, null, developmentRate("ARMY", "주전", p.age) * serveShare * sv.drill);
      } else {
        line = p.kind === "HITTER"
          ? simHitter({ player: p, level: "ARMY", role: defaultRole(p), teamPower: 60, availability: 0, rng })
          : simPitcher({ player: p, level: "ARMY", role: defaultRole(p), teamPower: 60, availability: 0, rng });
        for (const k of keys) {
          // 방침이 떨어지는 속도를 바꾼다 — 몸을 만든 사람은 덜 빠진다
          const loss = (k === "mental" ? rng.float(0, 1) : rng.float(1.5, 4.5) * sv.drill) * serveShare;
          setAb(p.abilities, k, clamp(Math.round(getAb(p.abilities, k) - loss), 15, ABILITY_MAX));
        }
      }
      // 방침이 직접 건드리는 것들
      if (sv.mental) setAb(p.abilities, "mental" as never, clamp(getAb(p.abilities, "mental" as never) + Math.round(sv.mental * serveShare), 15, ABILITY_MAX));
      if (sv.durability) setAb(p.abilities, "durability" as never, clamp(getAb(p.abilities, "durability" as never) + Math.round(sv.durability * serveShare), 15, ABILITY_MAX));
      if (sv.trust) s.trust = clamp(s.trust + Math.round(sv.trust * serveShare), 0, 100);
      log(s, {
        icon: sv.icon, title: `복무 방침 — ${sv.name}`, tone: "neutral",
        body: `${sv.desc} (${sv.trade})`,
      });

      /**
       * 부대 소식 — 이 시기를 통째로 비워 두지 않는다.
       * 야구 밖에서도 몸과 마음이 움직이고, 그게 전역 뒤에 남는다.
       */
      const news = rollBarracks(s.military, rng);
      for (const [k, v] of Object.entries(news.bump ?? {}) as [string, number][]) {
        setAb(p.abilities, k as never, clamp(getAb(p.abilities, k as never) + (v ?? 0), 15, ABILITY_MAX));
      }
      if (news.fame) p.fame = clamp(p.fame + news.fame, 0, 100);
      if (news.trust) s.trust = clamp(s.trust + news.trust, 0, 100);
      if (news.condition) p.condition = clamp(p.condition + news.condition, 25, 100);
      log(s, { icon: news.icon, title: news.title, tone: news.tone, body: news.body });
      notify(s, {
        icon: news.icon, eyebrow: s.military === "SANGMU" ? "Sangmu" : "Service",
        title: news.title, tone: news.tone, body: news.body,
        change: [
          { label: "복무 방침", from: "—", to: sv.name },
          { label: "남은 복무", from: `${Math.round(s.militaryLeft * 12)}개월`, to: `${Math.max(0, Math.round((s.militaryLeft - serveShare) * 12))}개월` },
        ],
      });

      s.militaryLeft = Math.round((s.militaryLeft - serveShare) * 10) / 10;
      const discharged = s.militaryLeft <= 0;

      // 전역하는 해는 시즌 기록을 따로 남기지 않는다 —
      // 전반기는 부대에, 후반기는 팀에 있으므로 그 해는 소속팀 시즌으로 친다.
      if (!discharged) {
        s.seasons.push({
          year: s.year, age: p.age, level: "ARMY", teamId: "-",
          teamName: s.military === "SANGMU" ? "상무 야구단" : "현역 복무",
          position: p.position, role: s.military === "SANGMU" ? "주전" : "복무",
          salary: 0, line, awards: [],
          note: s.military === "SANGMU" ? undefined : "야구를 떠나 있는 동안 기량이 떨어졌습니다.",
        });
        s.lastSeasonIndex = s.seasons.length - 1;
        // 부대에 있어도 동기들은 한 해를 치른다 — 안 돌리니 전역 뒤로 줄곧 나보다 한 살 어렸다 (실제로 겪음).
        // 주사위를 따로 써서 내 커리어의 흐름은 건드리지 않는다
        if (s.rivals?.length) {
          const own = new RNG((s.seed ^ (s.year * 7919)) >>> 0);
          s.rivals = advanceRivals(s.rivals, own, s.year, leagueLeaders(own));
          settleTitles([], line, s.rivals, TITLE_STAT);
          for (const r of s.rivals.filter((x) => x.retiredYear === s.year)) {
            log(s, { icon: "🎽", title: `동기 ${r.name} 은퇴`, tone: "neutral", body: `${r.epitaph ?? ""} 부대에서 소식을 들었습니다.`.trim() });
          }
        }
        s.player.age += 1;
        s.year += 1;
        bump();
        return s;
      }

      /* ---- 전역 — 그 해 후반기부터 뛴다 ---- */
      const wasSangmu = s.military === "SANGMU";
      s.military = "DONE";
      s.monthLines = null; s.seasonLine = null;
      s.postseason = null; s.teamRank = null; s.allStar = false; s.futuresStar = false; s.allStarGame = null;
      s.pendingTraining = null;
      s.ovrAtSeasonStart = overall(p);
      // 전반기는 부대에 있었으므로 기록이 없다
      s.halfLine = emptyLine(p.kind);
      // 스프링캠프를 건너뛰고 곧바로 시즌에 합류한다 (후반기만 뛸 수 있다)
      openSeason(s, rng, 0, 0.8);
      // 리그는 나 없이 전반기를 치렀다 — 안 채우면 입대 전 해의 순위표가 떠 있다 (실제로 겪음)
      playStandings(s, H1_MONTHS.length, []);
      // 반 시즌만 뛰는 해에 "1군 잔류 70%"는 채울 수 없는 목표다 (실제로 겪음)
      s.seasonGoal = null;
      s.logs = s.logs.filter((l) => !(l.year === s.year && l.title === "구단이 제시한 목표"));
      s.phase = "ALL_STAR";

      log(s, {
        icon: "🎽", title: "전역", tone: "good",
        body: `18개월 복무를 마치고 ${s.year} 시즌 후반기부터 팀에 합류합니다.`,
      });
      notify(s, {
        icon: "🎽", eyebrow: "Discharge", title: "전역 · 후반기 합류", tone: "epic",
        body: wasSangmu
          ? "상무에서 실전 감각을 유지한 채 돌아왔습니다. 올스타 브레이크에 맞춰 "
            + (s.seasonLevel === "KBO" ? "1군에 합류합니다." : "2군에 합류해 콜업을 준비합니다.")
          : "18개월을 야구와 떨어져 지냈습니다. 몸을 끌어올리며 후반기부터 뛰게 됩니다.",
        change: [
          { label: "소속", from: wasSangmu ? "상무 야구단" : "현역 복무", to: `${s.seasonLevel === "KBO" ? "1군" : "2군"} ${s.seasonRole}` },
          { label: "출전", from: "—", to: "후반기부터" },
        ],
      });
      bump();
      return s;
    }

    /* ---- 연봉 협상 ---- */
    case "NEGOTIATE": {
      const nego = s.pendingNegotiation;
      const opt = nego?.options.find((o) => o.id === action.optionId);
      if (nego && opt && s.contract) {
        const success = opt.id === "accept" || rng.chance(opt.odds);
        const trustBefore = s.trust;
        const cap = MAX_SALARY;
        const next = clamp(success ? opt.onSuccess : opt.onFail, MIN_SALARY, cap);
        s.contract.salary = next;
        // 다년 계약은 끝났다 — 남겨 두면 끝난 계약의 옵션이 해마다 정산된다 (실제로 겪음)
        if (s.contract.remaining <= 0) s.contract = { ...s.contract, years: 1, incentivePerYear: 0, incentiveTerm: undefined };
        s.trust = clamp(s.trust + (success ? opt.trustOnSuccess : opt.trustOnFail), 0, 100);
        const diff = next - nego.previous;
        const change = `${formatMoney(nego.previous)} → ${formatMoney(next)} (${diff >= 0 ? "+" : "−"}${formatMoney(Math.abs(diff))})`;
        // 구단이 삭감을 제시한 해에는 협상에 성공해도 작년보다 적을 수 있다.
        // "성공인데 마이너스"로 읽히지 않게 무엇이 달라졌는지 밝힌다.
        const cut = success && diff < 0;
        /**
         * "삭감 폭을 줄였다"는 **제시액보다 끌어올렸을 때만** 할 수 있는 말이다.
         * 수용(accept)은 제시액을 그대로 받는 것이라 `next === nego.offer`인데,
         * 삭감 제안을 수용하면 이 가지에 걸려
         * "구단이 5억원까지 깎으려 했지만 5억원으로 막았습니다"가 됐다. (실제로 겪음)
         */
        const pushedBack = cut && next > nego.offer;
        const title = opt.id === "accept" ? (cut ? "연봉 삭감 수용" : "연봉 계약 완료")
          : success
            ? pushedBack ? `${opt.label} — 삭감 폭 축소`
              : cut ? `${opt.label} 성공 — 삭감은 그대로` : `${opt.label} 성공`
            : `${opt.label} 결렬`;
        const icon = opt.id === "accept" ? (cut ? "📉" : "✍️") : success ? (cut ? "🩹" : "📈") : "📉";
        const body = !success
          ? next < nego.offer ? `요구가 받아들여지지 않아 제시액(${formatMoney(nego.offer)})보다 낮은 금액에 사인했습니다.`
            : `요구가 받아들여지지 않았습니다. 금액은 ${next === nego.offer ? "구단이 처음 제시한 그대로" : formatMoney(next)}입니다.`
          : opt.id === "accept"
            ? cut
              ? "구단이 내민 삭감안을 그대로 받아들였습니다."
              : "구단이 제시한 금액에 그대로 사인했습니다."
            : pushedBack
              ? `구단이 ${formatMoney(nego.offer)}까지 깎으려 했지만 ${formatMoney(next)}으로 막았습니다.`
              : cut
                ? "요구는 통했지만 삭감 자체를 되돌리지는 못했습니다."
                : diff === 0 ? "요구가 통해 올해 연봉을 지켰습니다."
                : "성적을 근거로 한 요구가 받아들여졌습니다.";

        log(s, {
          icon, title,
          tone: success ? (cut ? "neutral" : "good") : "bad",
          body: `${body} ${change}`,
        });
        // 협상 결과는 바로 스토브리그로 넘어가 놓치기 쉽다 — 확인을 받는다
        notify(s, {
          icon, eyebrow: "Contract", title,
          tone: success && !cut ? "epic" : cut || !success ? "bad" : "neutral",
          body,
          change: [
            { label: "연봉", from: formatMoney(nego.previous), to: formatMoney(next) },
            { label: "구단 신뢰", from: String(Math.round(trustBefore)), to: String(Math.round(s.trust)) },
          ],
        });
      }
      s.pendingNegotiation = null;
      s.pendingTransfers = makeTransferTargets(s, rng);
      s.phase = "STOVE";
      bump();
      return s;
    }

    /* ---- 이적 신청 ---- */
    case "REQUEST_TRANSFER": {
      const target = s.pendingTransfers?.find((t) => t.teamId === action.teamId);
      if (target && s.contract) {
        s.transferRequested = true;
        const before = s.trust, roleBefore = s.contract.role;
        if (rng.chance(target.odds)) {
          const from = teamById(s.contract.teamId);
          s.contract.teamId = target.teamId;
          leaveTeam(s);   // 새 팀에는 아는 얼굴도, 나를 아는 감독도 없다
          s.seasonGoal = null;   // 옛 구단이 건 목표로 새 구단이 평가하지 않는다
          s.contract.role = target.role;
          s.seasonRole = target.role;
          s.trust = clamp(55 + rng.int(-5, 10), 0, 100);
          s.teammate = clamp(45 + rng.int(-5, 10), 0, 100);
          const to = teamById(target.teamId);
          log(s, {
            icon: "🔁", title: "이적 성사", tone: "good",
            body: `${from.name} → ${to.name}. 새 팀은 ${target.level === "MINOR" ? "2군 " : ""}${target.role} 자리를 생각하고 있습니다. 개막 보직은 캠프에서 정해집니다.`,
          });
          notify(s, {
            icon: "🔁", eyebrow: "Transfer", title: "이적 성사", tone: "epic",
            accent: to.color,
            body: `${to.name}이(가) 영입을 받아들였습니다. 새 유니폼을 입고 다음 시즌을 시작합니다.`,
            change: [
              { label: "소속", from: from.name, to: to.name },
              { label: "예상 보직", from: roleBefore === target.role ? "—" : roleBefore, to: target.role },
            ],
          });
        } else {
          s.trust = clamp(s.trust - rng.int(5, 12), 0, 100);
          const to = teamById(target.teamId);
          /**
           * 무산은 **로그로만** 남긴다.
           *
           * 내가 신청해서 안 된 일이라 이미 알고 있는 소식인데, 커리어당
           * 5.7회나 화면을 멈춰 세우고 있었다. 대신 오버레이가 들고 있던
           * 정보(신뢰가 얼마나 떨어졌는지)를 로그 문장에 옮긴다 —
           * 멈추는 걸 없앤다고 알려주던 것까지 잃으면 안 된다.
           */
          log(s, {
            icon: "🚫", title: "이적 무산", tone: "bad",
            body: `${to.name}이(가) 영입을 포기했습니다. 신청 사실이 알려져 원소속팀과의 관계가 나빠졌습니다.`
              + ` 구단 신뢰 ${Math.round(before)} → ${Math.round(s.trust)}.`,
          });
        }
        s.pendingTransfers = makeTransferTargets(s, rng);
      }
      bump();
      return s;
    }

    case "SKIP_STOVE": {
      startNextYear(s, rng);
      bump();
      return s;
    }

    /* ---- FA ---- */
    case "ACCEPT_OFFER": {
      const offer = s.pendingOffers?.find((o) => o.teamId === action.teamId);
      if (offer) {
        const moved = s.contract && s.contract.teamId !== offer.teamId;
        s.contract = {
          teamId: offer.teamId, salary: offer.salary, years: offer.years,
          remaining: offer.years, role: offer.role,
          signingBonus: offer.signingBonus,
          incentivePerYear: Math.round(offer.incentive / Math.max(1, offer.years)),
          incentiveTerm: offer.incentive > 0 ? offer.incentiveNote : undefined,
        };
        s.seasonRole = offer.role;
        s.faUsed += 1;
        s.player.fame = clamp(s.player.fame + 5, 0, 100);
        if (moved) { s.trust = 55; s.teammate = clamp(s.teammate - 10, 0, 100); leaveTeam(s); }
        log(s, {
          icon: "✍️", title: "FA 계약", tone: "epic",
          body: `${teamById(offer.teamId).name}와(과) ${offer.years}년 총액 ${formatMoney(offer.total)} 계약 체결! `
            + `(계약금 ${formatMoney(offer.signingBonus)} · 연봉 ${formatMoney(offer.salary)} · 옵션 ${formatMoney(offer.incentive)})`,
        });
      }
      s.pendingOffers = null;
      startNextYear(s, rng);
      bump();
      return s;
    }

    /* ---- 트레이드 데드라인 ---- */
    case "TRADE_DECIDE": {
      const offer = s.pendingTrade;
      if (offer && s.contract) {
        if (action.accept) {
          const from = teamById(s.contract.teamId);
          const to = teamById(offer.teamId);
          s.contract.teamId = offer.teamId;
          leaveTeam(s);   // 새 팀에는 아는 얼굴도, 나를 아는 감독도 없다
          s.seasonGoal = null;   // 옛 구단이 건 목표로 새 구단이 평가하지 않는다
          s.contract.role = offer.role;
          s.seasonRole = offer.role;
          s.trust = clamp(55 + rng.int(-5, 10), 0, 100);
          s.teammate = clamp(s.teammate - 12, 0, 100);
          s.player.fame = clamp(s.player.fame + 5, 0, 100);
          log(s, {
            icon: "🔁", title: "트레이드 성사", tone: "good",
            body: `${from.name} → ${to.name}. 시즌 도중 유니폼을 갈아입고 ${offer.role}(으)로 후반기를 시작합니다.`,
          });
        } else {
          s.teammate = clamp(s.teammate + 6, 0, 100);
          log(s, {
            icon: "🛑", title: "트레이드 거부", tone: "neutral",
            body: "팀에 남기로 했습니다. 동료들과의 관계가 더 단단해졌습니다.",
          });
        }
      }
      s.pendingTrade = null;
      bump();
      return s;
    }

    /* ---- 커리어 갈림길 ---- */
    case "CHOOSE_EVENT": {
      const prompt = s.pendingEvent;
      const def = prompt ? chainByKey(prompt.key) : null;
      if (prompt && def) {
        def.apply(s, action.optionId, rng, (e) => log(s, e));
        s.chains.push({ key: def.key, choice: action.optionId, dueYear: s.year + def.dueIn });
        if (!s.seenEvents.includes(def.key)) s.seenEvents.push(def.key);
      }
      s.pendingEvent = null;
      routeToOffseason(s, rng);
      bump();
      return s;
    }

    /* ---- FA 1년 연기 ---- */
    case "DEFER_FA": {
      s.pendingOffers = null;
      log(s, {
        icon: "⏳", title: "FA 신청 보류", tone: "neutral",
        body: "올해는 권리를 행사하지 않고 팀에 남습니다. 한 시즌 더 뛰고 내년에 다시 자격을 행사할 수 있습니다.",
      });
      s.trust = clamp(s.trust + 4, 0, 100);
      const rec = s.seasons[s.lastSeasonIndex ?? s.seasons.length - 1];
      if (s.contract) {
        s.pendingNegotiation = buildNegotiation(s, rec);
        s.phase = "NEGOTIATION";
      } else {
        s.pendingTransfers = makeTransferTargets(s, rng);
        s.phase = "STOVE";
      }
      bump();
      return s;
    }

    /* ---- 은퇴 권고를 뿌리치고 한 시즌 더 ---- */
    case "KEEP_PLAYING": {
      s.retireReason = undefined;
      s.retireWhy = null;
      s.retireForced = false;
      // 나가라고 한 구단이 그해에 연봉을 올려줄 리 없다 — 협상이 이걸 알아야 한다
      s.retireRefusedYear = s.year;
      // 구단은 달가워하지 않는다 — 신뢰가 깎이고 입지가 좁아진다
      s.trust = clamp(s.trust - rng.int(8, 16), 0, 100);
      s.player.fame = clamp(s.player.fame - rng.int(2, 5), 0, 100);
      log(s, {
        icon: "🔥", title: "현역 연장", tone: "neutral",
        body: "은퇴 권고를 뿌리치고 한 시즌을 더 뛰기로 했습니다. 구단은 달가워하지 않습니다.",
      });
      routeToOffseason(s, rng);
      bump();
      return s;
    }

    case "RETIRE": {
      s.phase = "SECOND_LIFE";
      const hof = computeHof(s);
      s.hofScore = hof.score;
      const honor = retirementHonors(s);
      if (honor) {
        const t = teamById(honor.teamId);
        log(s, {
          icon: honor.kind === "영구결번" ? "🎽" : "🎤",
          title: honor.kind === "영구결번" ? `${t.name} 영구결번` : `${t.name} 은퇴식`,
          tone: "epic",
          body: honorLine(s, honor),
        });
      }
      // 권고문은 묻는 말이다 — 그대로 두면 은퇴한 사람에게 은퇴 시기를 묻는다 (실제로 겪음)
      if (!s.retireReason) {
        s.retireReason = "스스로 유니폼을 벗기로 결정했습니다.";
        s.retireWhy = "SELF";
      }
      else if (s.retireForced === false) s.retireReason = ADVICE_TAKEN;
      log(s, {
        icon: "🎖️", title: "은퇴", tone: "epic",
        body: `${s.player.name} 선수가 ${s.player.age}세의 나이로 은퇴했습니다. 통산 평가: ${hof.tier}`,
      });
      const bye = farewellScene(s);
      log(s, { icon: bye.icon, title: bye.title, tone: "neutral", body: bye.body });
      // 은퇴 5년 뒤부터 명예의 전당 투표가 열린다
      s.hofVote = newHofVote(s, hof.score);
      s.secondLife = null;
      bump();
      return s;
    }

    /* ---- 은퇴 후 진로 ---- */
    case "CHOOSE_SECOND_LIFE": {
      const ctx = legacyContext(s, s.hofScore ?? computeHof(s).score);
      const life = resolveSecondLife(ctx, action.pathId, rng);
      s.secondLife = life;
      s.phase = "RETIRED";
      log(s, {
        icon: life.icon, title: `은퇴 후 — ${life.name}`,
        tone: life.success ? "epic" : "neutral", body: life.story,
      });
      bump();
      return s;
    }

    /* ---- 명예의 전당 투표 한 해 진행 ---- */
    case "HOF_BALLOT": {
      if (s.hofVote) {
        const next = advanceHofVote(s.hofVote, rng);
        if (next) {
          s.hofVote = next;
          const last = next.ballots[next.ballots.length - 1];
          log(s, {
            icon: next.inducted ? "🏛️" : next.closed ? "📪" : "🗳️",
            title: next.inducted
              ? "명예의 전당 헌액"
              : next.closed ? "명예의 전당 후보 자격 상실" : `명예의 전당 ${last.ballot}차 투표`,
            tone: next.inducted ? "epic" : next.closed ? "bad" : "neutral",
            body: next.inducted
              ? `${last.year}년 ${last.ballot}차 투표에서 득표율 ${last.share}%로 명예의 전당에 헌액되었습니다.`
              : next.closed
                ? `득표율 ${last.share}%. 더 이상 후보로 오르지 못합니다.`
                : `${last.year}년 ${last.ballot}차 투표 득표율 ${last.share}% (헌액 기준 ${HOF_CUT}%).`,
          });
        }
      }
      bump();
      return s;
    }
  }
  return s;
}

export { canRetrySangmu, canVolunteer, isServing, sangmuOdds, SANGMU_MAX_TRIES, MILITARY_OPTIONS, MILITARY_DEADLINE, tournamentOf };
export { legacyContext, secondLifeOptions, HOF_CUT, HOF_WAIT } from "./legacy";

/* ------------------------------------------------------------------ */
/* 통산 기록                                                            */
/* ------------------------------------------------------------------ */

export { seasonsAtLevel };

export function careerTotals(seasons: SeasonRecord[], kind: "HITTER" | "PITCHER", level?: LevelTag) {
  const rows = level ? seasonsAtLevel(seasons, level) : seasons;
  if (kind === "HITTER") {
    const t = rows.reduce((a, s) => {
      const l = s.line as HitterLine;
      a.g += l.g; a.pa += l.pa; a.ab += l.ab; a.h += l.h; a.b2 += l.b2; a.b3 += l.b3;
      a.hr += l.hr; a.rbi += l.rbi; a.r += l.r; a.bb += l.bb; a.so += l.so; a.sb += l.sb;
      a.cs += l.cs; a.hbp += l.hbp; a.war += l.war;
      return a;
    }, { g: 0, pa: 0, ab: 0, h: 0, b2: 0, b3: 0, hr: 0, rbi: 0, r: 0, bb: 0, so: 0, sb: 0, cs: 0, hbp: 0, war: 0 });
    const singles = t.h - t.b2 - t.b3 - t.hr;
    const tb = singles + t.b2 * 2 + t.b3 * 3 + t.hr * 4;
    const obp = t.pa ? Math.round(((t.h + t.bb + t.hbp) / t.pa) * 1000) / 1000 : 0;
    const slg = t.ab ? Math.round((tb / t.ab) * 1000) / 1000 : 0;
    return {
      ...t,
      war: Math.round(t.war * 10) / 10,
      avg: t.ab ? Math.round((t.h / t.ab) * 1000) / 1000 : 0,
      obp,
      slg,
      // 화면의 출루율과 장타율을 눈으로 더한 값과 같아야 한다
      ops: Math.round((obp + slg) * 1000) / 1000,
    };
  }
  const t = rows.reduce((a, s) => {
    const l = s.line as PitcherLine;
    a.g += l.g; a.gs += l.gs; a.ip += l.ip; a.w += l.w; a.l += l.l; a.sv += l.sv;
    a.hld += l.hld; a.h += l.h; a.bb += l.bb; a.so += l.so; a.er += l.er; a.war += l.war;
    return a;
  }, { g: 0, gs: 0, ip: 0, w: 0, l: 0, sv: 0, hld: 0, h: 0, bb: 0, so: 0, er: 0, war: 0 });
  return {
    ...t,
    ip: thirds(t.ip),
    war: Math.round(t.war * 10) / 10,
    era: t.ip ? Math.round(((t.er * 9) / t.ip) * 100) / 100 : 0,
    whip: t.ip ? Math.round(((t.h + t.bb) / t.ip) * 100) / 100 : 0,
    k9: t.ip ? Math.round(((t.so * 9) / t.ip) * 100) / 100 : 0,
  };
}
