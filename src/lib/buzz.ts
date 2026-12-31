import { judgeMonthForm, type MonthForm } from "./form";
import { isRotationRole, roleTier } from "./roles";
import { RNG } from "./rng";
import { isHitterLine } from "./sim";
import type { HitterLine, LevelTag, PitcherLine, Player, Position, StatLine } from "./types";

/**
 * 기사와 댓글 — **한 달마다 돌아오는 반응**.
 *
 * 예전에는 팬 반응이 `flavor.ts`의 `fanFeed` 하나뿐이었고, 그것도
 * **시즌이 끝나야** 네 줄 나왔다. 열다섯 시즌짜리 게임에서 피드백이
 * 1년에 한 번 온다는 뜻이다 — 잘한 달도 못한 달도 그 자리에서는
 * 아무도 아무 말을 하지 않았다. "잘되는 게 느껴지지 않는다"는 체감의
 * 뿌리가 여기였다.
 *
 * 그래서 반응을 **달 단위**로 내린다. 중계가 한 달을 지날 때마다
 * 기사 한 줄과 댓글이 달린다.
 *
 * ## 지키는 것
 *
 * 1. **댓글은 그달 기록을 읽는다.** 무홈런인 달에 홈런 이야기가 달리면
 *    그 자리에서 몰입이 깨진다. 모든 댓글에 `when`이 붙고,
 *    `scripts/buzz.ts`가 기록과 대조해 모순을 센다.
 * 2. **아마추어·2군에 1군의 말을 시키지 않는다.** `flavor.ts`에서 이미
 *    한 번 겪은 사고다(고등학생에게 "풀타임을 소화해줬으면"). 레벨마다
 *    풀을 가른다.
 * 3. **타자와 투수를 갈라 쓴다.** 승부처 장면에서 겪은 것과 같은 이유다.
 * 4. **힌트는 댓글에 숨긴다.** 화면이 "변화구를 올리세요"라고 적지 않는다.
 *    팬이 "타순 한 바퀴 돌면 다 읽힌다"고 말한다 — 읽는 사람만 가져간다.
 * 5. **난수를 엔진에서 꺼내 쓰지 않는다.** 이 모듈은 화면이 부르고,
 *    씨앗은 `g.seed + 달 번호`다. `advance`의 난수 흐름과 섞이지 않으므로
 *    같은 시드는 같은 커리어를 유지한다(`scripts/determinism.ts`).
 */

/* ------------------------------------------------------------------ */
/* 입력                                                                */
/* ------------------------------------------------------------------ */

export interface BuzzCtx {
  /** 그 달 기록 */
  line: StatLine;
  /** 그 달이 끝난 시점의 누적 */
  cume: StatLine;
  /** 월 표기 — "4월" */
  month: string;
  level: LevelTag;
  role: string;
  teamId: string;
  teamShort: string;
  player: Player;
  year: number;
  /** 이달의 선수 */
  potm: boolean;
  /** 그 달 승부처를 이겼는가 (승부처가 걸린 달만) */
  clutchWon?: boolean;
  seed: number;
}

export interface BuzzComment {
  nick: string;
  text: string;
  /** 성장 힌트를 품은 댓글 — 화면에서 살짝 다르게 그린다 */
  hint?: boolean;
  /** 시비를 거는 댓글에 달리는 반박 */
  reply?: string;
}

export interface Buzz {
  outlet: string;
  headline: string;
  comments: BuzzComment[];
}

/* ------------------------------------------------------------------ */
/* 그달의 사실 — 모든 조건이 여기만 본다                                 */
/* ------------------------------------------------------------------ */

interface Facts {
  /** 그달에 나선 경기 */
  games: number;
  hitter: boolean;
  form: MonthForm;
  level: LevelTag;
  role: string;
  pos: Position;
  age: number;
  fame: number;
  potm: boolean;
  clutchWon?: boolean;
  starter: boolean;
  /** 그 달에 뛰기는 했는가 */
  played: boolean;

  // 타자
  pa: number; h: number; hr: number; rbi: number; r: number;
  bb: number; so: number; sb: number; cs: number; b2: number; b3: number;
  avg: number; obp: number; slg: number; ops: number;
  kRate: number; bbRate: number;

  // 투수
  ip: number; w: number; l: number; sv: number; hld: number;
  er: number; era: number; whip: number; k9: number; bb9: number; hrAllowed: number;

  war: number;

  // 누적 (시즌)
  cumeHr: number; cumeRbi: number; cumeSb: number; cumeAvg: number;
  cumeW: number; cumeSv: number; cumeHld: number; cumeEra: number; cumeIp: number;

  // 능력치 — 힌트 댓글이 읽는다
  contact: number; power: number; eye: number; speed: number; defense: number; arm: number;
  velocity: number; control: number; movement: number; breaking: number; stamina: number;
  durability: number;
}

const ZERO_H: HitterLine = {
  g: 0, pa: 0, ab: 0, h: 0, b2: 0, b3: 0, hr: 0, rbi: 0, r: 0,
  bb: 0, so: 0, sb: 0, cs: 0, hbp: 0, avg: 0, obp: 0, slg: 0, ops: 0, war: 0,
};
const ZERO_P: PitcherLine = {
  g: 0, gs: 0, ip: 0, w: 0, l: 0, sv: 0, hld: 0,
  h: 0, hrAllowed: 0, bb: 0, so: 0, er: 0, era: 0, whip: 0, k9: 0, war: 0,
};

function factsOf(c: BuzzCtx): Facts {
  const hitter = isHitterLine(c.line);
  const h = (hitter ? c.line : ZERO_H) as HitterLine;
  const p = (hitter ? ZERO_P : c.line) as PitcherLine;
  const ch = (isHitterLine(c.cume) ? c.cume : ZERO_H) as HitterLine;
  const cp = (isHitterLine(c.cume) ? ZERO_P : c.cume) as PitcherLine;
  const a = c.player.abilities as unknown as Record<string, number>;

  return {
    hitter,
    form: judgeMonthForm(c.line, c.level),
    level: c.level,
    role: c.role,
    pos: c.player.position,
    age: c.player.age,
    fame: c.player.fame,
    potm: c.potm,
    clutchWon: c.clutchWon,
    starter: isRotationRole(c.role),
    played: hitter ? h.pa >= 8 : p.ip >= 3,
    games: c.line.g,

    pa: h.pa, h: h.h, hr: h.hr, rbi: h.rbi, r: h.r,
    bb: h.bb, so: hitter ? h.so : p.so, sb: h.sb, cs: h.cs, b2: h.b2, b3: h.b3,
    avg: h.avg, obp: h.obp, slg: h.slg, ops: h.ops,
    kRate: h.pa > 0 ? h.so / h.pa : 0,
    bbRate: h.pa > 0 ? h.bb / h.pa : 0,

    ip: p.ip, w: p.w, l: p.l, sv: p.sv, hld: p.hld,
    er: p.er, era: p.era, whip: p.whip, k9: p.k9,
    bb9: p.ip > 0 ? (p.bb * 9) / p.ip : 0,
    hrAllowed: p.hrAllowed,

    war: c.line.war,

    cumeHr: ch.hr, cumeRbi: ch.rbi, cumeSb: ch.sb, cumeAvg: ch.avg,
    cumeW: cp.w, cumeSv: cp.sv, cumeHld: cp.hld, cumeEra: cp.era, cumeIp: cp.ip,

    contact: a.contact ?? 0, power: a.power ?? 0, eye: a.eye ?? 0,
    speed: a.speed ?? 0, defense: a.defense ?? 0, arm: a.arm ?? 0,
    velocity: a.velocity ?? 0, control: a.control ?? 0, movement: a.movement ?? 0,
    breaking: a.breaking ?? 0, stamina: a.stamina ?? 0,
    durability: a.durability ?? 0,
  };
}

/* ------------------------------------------------------------------ */
/* 기사                                                                */
/* ------------------------------------------------------------------ */

const OUTLETS = [
  "데일리 베이스볼", "스포츠 리포트", "그라운드 뉴스",
  "야구 타임스", "다이아몬드 위클리", "리그 인사이드",
];

/** 기사 제목 — 그달의 가장 큰 사실 하나를 집는다 */
function headlineOf(f: Facts, c: BuzzCtx): string {
  const who = c.player.name;
  const m = c.month;

  if (f.level === "MINOR") {
    if (!f.played) return f.games > 0 ? `${who}, ${m} 퓨처스 ${f.games}경기 출장` : `${who}, ${m} 퓨처스 경기 출장 없어`;
    if (f.form === "peak" || f.form === "hot") {
      return f.hitter
        ? `${who}, 퓨처스에서 ${m} 타율 ${fmtAvg(f.avg)}… 콜업 목소리`
        : `${who}, 퓨처스 ${m} 평균자책 ${f.era.toFixed(2)}… 1군이 지켜본다`;
    }
    if (f.form === "slump" || f.form === "cold") {
      return f.hitter
        ? `${who}, 퓨처스 ${m} 타율 ${fmtAvg(f.avg)}… 숨 고르는 시간`
        : `${who}, 퓨처스 ${m} 평균자책 ${f.era.toFixed(2)}… 숨 고르는 시간`;
    }
    /*
     * 평범한 달은 제목이 하나뿐이면 매달 같은 기사가 된다 — 기록을 섞어 쓴다.
     * 씨앗은 달마다 다르므로 같은 시드면 같은 제목이 나온다.
     */
    const plain = f.hitter
      ? [
          `${who}, 퓨처스 ${m} 타율 ${fmtAvg(f.avg)} ${f.hr}홈런`,
          `${who}, ${m} 2군에서 ${f.pa}타석`,
          `${who}, ${m}을 2군에서 보내`,
        ]
      : [
          `${who}, 퓨처스 ${m} ${fmtIp(f.ip)}이닝 평균자책 ${f.era.toFixed(2)}`,
          `${who}, ${m} 2군에서 ${f.so}탈삼진`,
          `${who}, ${m}을 2군에서 보내`,
        ];
    return plain[Math.abs(c.seed) % plain.length];
  }

  // 두 이닝을 던진 달도 있다 — 뛴 달에 "통째로"라고 쓰지 않는다 (실제로 겪음)
  if (!f.played) return f.games > 0 ? `${who}, ${m} ${f.games}경기 출장에 그쳐` : `${who}, ${m} 한 달 통째로 결장`;

  if (f.potm) return `${who}, ${m} 이달의 선수 선정`;

  if (f.hitter) {
    if (f.hr >= 8) return `${who}, ${m}에만 ${f.hr}홈런… 담장이 가깝다`;
    if (f.hr >= 6) return `${who} ${m} ${f.hr}홈런 ${f.rbi}타점, 타선을 끌고 갔다`;
    if (f.avg >= 0.38) return `${who}, ${m} 타율 ${fmtAvg(f.avg)}의 맹타`;
    if (f.sb >= 8) return `${who}, ${m}에만 ${f.sb}도루… 발이 살아 있다`;
    if (f.ops >= 0.95) return `${who} ${m} OPS ${fmtAvg(f.ops)}, 중심을 잡았다`;
    if (f.form === "slump") return `${who}, ${m} 타율 ${fmtAvg(f.avg)}… 식어버린 방망이`;
    if (f.form === "cold") return `${who}의 ${m}, 방망이가 무거웠다`;
    // 조건 하나에 제목 하나를 걸면 다섯 달 내리 같은 기사가 된다 — 그달에 맞는 것 가운데 고른다
    const fit = [
      `${who}의 ${m}, 타율 ${fmtAvg(f.avg)} ${f.hr}홈런 ${f.rbi}타점`,
      ...(f.rbi >= 22 ? [`${who}, ${m} ${f.rbi}타점… 주자만 있으면`, `${who}, ${m}에 ${f.rbi}명을 불러들였다`] : []),
      ...(f.h >= 28 ? [`${who}, ${m} ${f.h}안타… 방망이가 쉬지 않는다`] : []),
      ...(f.r >= 18 ? [`${who}, ${m} ${f.r}득점… 나가면 들어온다`] : []),
      ...(f.sb >= 4 ? [`${who}, ${m} ${f.sb}도루… 틈이 보이면 뛴다`] : []),
      ...(f.bb >= 14 ? [`${who}, ${m} 볼넷 ${f.bb}개… 공을 고른다`] : []),
      ...(f.b2 >= 7 ? [`${who}, ${m} 2루타 ${f.b2}개… 외야를 갈랐다`] : []),
    ];
    return fit[Math.abs(c.seed) % fit.length];
  }

  if (f.sv >= 8) return `${who}, ${m}에만 ${f.sv}세이브… 뒷문은 잠겼다`;
  if (f.hld >= 8) return `${who}, ${m} ${f.hld}홀드… 가장 바쁜 어깨`;
  if (f.era <= 1.30 && f.ip >= 15) return `${who}, ${m} 평균자책 ${f.era.toFixed(2)}의 완벽투`;
  if (f.k9 >= 11 && f.ip >= 15) return `${who}, ${m} 9이닝당 ${f.k9.toFixed(1)}탈삼진`;
  if (f.w >= 5) return `${who}, ${m}에만 ${f.w}승… 로테이션의 기둥`;
  if (f.form === "slump") return `${who}, ${m} 평균자책 ${f.era.toFixed(2)}… 흔들린 한 달`;
  if (f.form === "cold") return `${who}의 ${m}, 공이 가운데로 몰렸다`;
  return `${who}의 ${m}, ${fmtIp(f.ip)}이닝 평균자책 ${f.era.toFixed(2)}`;
}

const fmtAvg = (v: number) => v.toFixed(3).replace(/^0/, "");
/** 이닝은 3분의 1 단위로 적는다 — `161.7이닝`은 야구에 없는 숫자다 */
function fmtIp(ip: number): string {
  // 아웃 수로 먼저 바꾼다 — 소수부만 올리면 15.97이 "15.3이닝"이 된다 (실제로 겪음)
  const outs = Math.round(ip * 3);
  const whole = Math.floor(outs / 3);
  const rest = outs % 3;
  return rest === 0 ? `${whole}` : `${whole}.${rest}`;
}

/* ------------------------------------------------------------------ */
/* 댓글                                                                */
/* ------------------------------------------------------------------ */

interface Say {
  id: string;
  text: string;
  when: (f: Facts) => boolean;
  hint?: boolean;
  aggro?: boolean;
}

/** 1군 타자 */
const HIT_SAY: Say[] = [
  // --- 잘한 달 ---
  { id: "h_peak1", text: "이 달은 진짜 손도 못 대겠더라", when: (f) => f.form === "peak" },
  { id: "h_peak2", text: "타석 들어설 때마다 뭔가 나왔음", when: (f) => f.form === "peak" },
  { id: "h_peak3", text: "상대 벤치가 승부를 피하는 게 보인다", when: (f) => f.form === "peak" },
  { id: "h_hot1", text: "요즘 타격감 미쳤다 진짜", when: (f) => f.form === "hot" || f.form === "peak" },
  { id: "h_hot2", text: "이 페이스만 유지해줘라 제발", when: (f) => f.form === "hot" },
  { id: "h_hot3", text: "타순 올려야 하는 거 아니냐", when: (f) => f.form === "hot" && roleTier(f.role) <= 3 },

  // --- 홈런 (친 달에만) ---
  { id: "h_hr1", text: "넘어가는 순간 소리부터 다름", when: (f) => f.hr >= 1 },
  { id: "h_hr1b", text: "타구 뜨자마자 자리에서 일어났다", when: (f) => f.hr >= 1 },
  { id: "h_hr1c", text: "그 각도는 들어가자마자 아는 거지", when: (f) => f.hr >= 1 },
  { id: "h_hr1d", text: "공 주우러 간 사람이 부럽다", when: (f) => f.hr >= 2 },
  { id: "h_hr2", text: "한 달에 이만큼 넘기는 게 쉬운 게 아닌데", when: (f) => f.hr >= 6 },
  { id: "h_hr3", text: "홈런왕 한번 가보자", when: (f) => f.cumeHr >= 20 && f.hr >= 4 },
  { id: "h_hr4", text: "담장 앞에서 잡히는 것만 몇 개냐 구장이 아깝다", when: (f) => f.hr >= 3 && f.slg >= 0.5 },

  // --- 타점·클러치 (실제로 올린 달에만) ---
  { id: "h_rbi1", text: "주자만 있으면 해결해준다", when: (f) => f.rbi >= 18 },
  { id: "h_rbi2", text: "찬스에서 믿고 보는 타자", when: (f) => f.rbi >= 15 && f.avg >= 0.29 },
  { id: "h_clutch1", text: "그 장면 아직도 돌려본다", when: (f) => f.clutchWon === true },
  { id: "h_clutch2", text: "중요할 때 한 방이 나오니까 보는 맛이 있지", when: (f) => f.clutchWon === true },
  { id: "h_clutch3", text: "결정적일 때 아쉬웠던 건 사실", when: (f) => f.clutchWon === false },

  // --- 타율·출루 ---
  { id: "h_avg1", text: "맞히는 건 리그에서 손에 꼽는다", when: (f) => f.avg >= 0.33 },
  { id: "h_obp1", text: "출루가 깡패다 진짜", when: (f) => f.obp >= 0.42 },
  { id: "h_bb1", text: "볼을 안 건드리니까 투수가 먼저 지침", when: (f) => f.bbRate >= 0.14 },
  { id: "h_sb1", text: "1루만 나가면 2루는 간 거나 마찬가지", when: (f) => f.sb >= 6 },
  { id: "h_sb2", text: "도루 실패가 좀 아쉽긴 하다", when: (f) => f.cs >= 2 },

  // --- 평범한 달 ---
  { id: "h_norm1", text: "튀진 않아도 제 몫은 한다", when: (f) => f.form === "normal" },
  { id: "h_norm2", text: "하나만 터지면 확 올라갈 것 같은데", when: (f) => f.form === "normal" },
  { id: "h_norm3", text: "안 보이는 데서 하나씩 해주는 선수다", when: (f) => f.form === "normal" },
  { id: "h_norm4", text: "잘 친 날과 아닌 날이 반반인 듯", when: (f) => f.form === "normal" },

  // --- 못한 달 ---
  { id: "h_cold1", text: "방망이가 좀 식었네", when: (f) => f.form === "cold" },
  { id: "h_cold2", text: "타이밍이 계속 늦는다", when: (f) => f.form === "cold" || f.form === "slump" },
  { id: "h_slump1", text: "이 정도면 좀 쉬게 해주는 게 낫지 않나", when: (f) => f.form === "slump" },
  { id: "h_slump2", text: "바닥 찍었으니 이제 올라오겠지", when: (f) => f.form === "slump" },
  { id: "h_k1", text: "헛스윙이 너무 많아졌다", when: (f) => f.kRate >= 0.28 },
  { id: "h_hr0", text: "큰 타구가 좀처럼 안 나오는 달이네", when: (f) => f.played && f.hr === 0 && f.b2 + f.b3 <= 2 },

  // --- 결장 ---
  { id: "h_out1", text: "몸 상태가 걱정이다 무리하지 마라", when: (f) => f.games === 0 },
  { id: "h_out3", text: "급하게 돌아오지 말고 제대로 낫고 와라", when: (f) => f.games === 0 },
  { id: "h_out4", text: "타순에 구멍이 난 게 보인다", when: (f) => f.games === 0 },
  { id: "h_out5", text: "복귀 소식만 기다리는 중", when: (f) => f.games === 0 },
  { id: "h_out6", text: "한 달이 이렇게 길었나", when: (f) => f.games === 0 },
  { id: "h_out2", text: "라인업에 이름이 없으니까 허전하네", when: (f) => f.games === 0 && f.fame >= 55 },
  // --- 몇 번 못 나선 달 ---
  { id: "h_few1", text: "몇 타석으로는 뭐라 말을 못 하겠다", when: (f) => !f.played && f.games > 0 },
  { id: "h_few2", text: "나올 때마다 반갑긴 한데 너무 가끔이다", when: (f) => !f.played && f.games > 0 },
  { id: "h_few3", text: "벤치에 있는 모습이 더 익숙한 달이었네", when: (f) => !f.played && f.games > 0 },
  { id: "h_few4", text: "좀 더 자주 보고 싶다", when: (f) => !f.played && f.games > 0 },
  { id: "h_few5", text: "타석이 쌓여야 감도 오지", when: (f) => !f.played && f.games > 0 },

  // --- 인지도 ---
  { id: "h_fame1", text: "이 선수 기사 뜨면 일단 들어오고 본다", when: (f) => f.fame >= 75 && f.form !== "cold" && f.form !== "slump" },
  { id: "h_fame2", text: "이름값 생각하면 이 성적은 아쉽지", when: (f) => f.fame >= 75 && (f.form === "cold" || f.form === "slump") },

  // --- 힌트 (능력치를 읽는다) ---
  { id: "hint_power", hint: true, text: "콘택트는 좋은데 한 방이 아쉽다 포지션 생각하면 더",
    when: (f) => f.power <= 70 && ["1B", "DH", "LF", "RF"].includes(f.pos) },
  { id: "hint_eye", hint: true, text: "공을 너무 쫓아간다 볼만 골라도 성적 확 뛸 텐데",
    when: (f) => f.eye <= 62 && f.bbRate <= 0.08 },
  { id: "hint_contact", hint: true, text: "맞히기만 하면 다 넘어갈 것 같은데 그게 안 되네",
    when: (f) => f.contact <= 62 && f.power >= 78 },
  { id: "hint_def", hint: true, text: "타구 판단이 반 박자 늦는다 자리를 옮기는 게 나을지도",
    when: (f) => f.defense <= 62 && ["SS", "2B", "3B", "CF", "C"].includes(f.pos) },
  { id: "hint_speed", hint: true, text: "한 베이스 더 못 가는 게 눈에 보인다",
    when: (f) => f.speed <= 58 && f.h >= 15 },
  { id: "hint_dur", hint: true, text: "실력보다 몸이 버텨줄지가 제일 걱정이다",
    when: (f) => f.durability <= 58 },
  { id: "hint_oldeye", hint: true, text: "나이 먹어도 눈은 안 늙는다더니 진짜네",
    when: (f) => f.age >= 34 && f.eye >= 80 && f.obp >= 0.37 },
  { id: "hint_arm", hint: true, text: "송구가 약하니까 주자들이 한 베이스씩 더 간다",
    when: (f) => f.arm <= 58 && ["C", "RF", "CF", "SS", "3B"].includes(f.pos) },

  // --- 어그로 ---
  { id: "ag_h1", aggro: true, text: "솔직히 거품 아니냐", when: (f) => f.form === "hot" || f.form === "peak" },
  { id: "ag_h2", aggro: true, text: "연봉값은 하고 있는 거 맞나", when: (f) => f.form === "cold" || f.form === "slump" },
  { id: "ag_h3", aggro: true, text: "우리 팀 아니었으면 진작 2군이지", when: (f) => f.form === "slump" },
];

/** 1군 투수 */
const PIT_SAY: Say[] = [
  // --- 잘한 달 ---
  { id: "p_peak1", text: "등판일만 기다려진다", when: (f) => f.form === "peak" },
  { id: "p_peak2", text: "타자들이 방망이를 헛돌리는 게 보인다", when: (f) => f.form === "peak" },
  { id: "p_hot1", text: "요즘 구위 진짜 좋다", when: (f) => f.form === "hot" || f.form === "peak" },
  { id: "p_hot2", text: "올라오면 경기가 안정된다", when: (f) => f.form === "hot" },

  // --- 보직별 (자리에 맞는 말만) ---
  { id: "p_sv1", text: "9회에 나오면 마음이 편하다", when: (f) => f.sv >= 5 },
  { id: "p_sv2", text: "뒷문 걱정은 안 해도 되겠다", when: (f) => f.sv >= 7 && f.era <= 3.0 },
  { id: "p_sv3", text: "세이브 상황에서 심장이 쫄깃하긴 하다", when: (f) => f.sv >= 4 && f.era >= 3.5 },
  { id: "p_hld1", text: "필승조가 제일 고생이다 어깨 좀 아껴줘라", when: (f) => f.hld >= 6 },
  { id: "p_hld2", text: "불 끄러 들어가서 불 끄고 나온다", when: (f) => f.hld >= 5 && f.era <= 3.0 },
  { id: "p_w1", text: "이닝을 먹어주니까 불펜이 산다", when: (f) => f.starter && f.ip >= 28 },
  { id: "p_w2", text: "나오면 이긴다는 믿음이 생겼다", when: (f) => f.w >= 4 && f.era <= 3.2 },
  { id: "p_k1", text: "삼진 잡는 맛이 있다", when: (f) => f.k9 >= 10 && f.ip >= 12 },
  { id: "p_qs1", text: "선발이 길게 가주는 게 이렇게 좋은 거구나", when: (f) => f.starter && f.ip >= 32 && f.era <= 3.5 },

  // --- 승부처 ---
  { id: "p_clutch1", text: "그 이닝 막아낸 거 진짜 컸다", when: (f) => f.clutchWon === true },
  { id: "p_clutch2", text: "위기에서 흔들리지 않는 게 제일 크다", when: (f) => f.clutchWon === true },
  { id: "p_clutch3", text: "그 상황만 막았어도 분위기가 달랐을 텐데", when: (f) => f.clutchWon === false },

  // --- 평범한 달 ---
  { id: "p_norm1", text: "크게 무너지지 않은 것만 해도 됐다", when: (f) => f.form === "normal" },
  { id: "p_norm2", text: "잘 던진 날과 아닌 날이 반반인 듯", when: (f) => f.form === "normal" },
  { id: "p_norm3", text: "이 정도면 제 몫은 한 거지", when: (f) => f.form === "normal" },
  { id: "p_norm4", text: "한 경기 한 경기 버티는 맛으로 본다", when: (f) => f.form === "normal" },
  { id: "p_norm5", text: "한 끗만 더 올라오면 좋겠는데", when: (f) => f.form === "normal" },
  { id: "p_norm6", text: "맞을 때 몰아서 맞는 것만 줄이자", when: (f) => f.form === "normal" && f.era >= 3.8 },
  { id: "p_norm7", text: "점수는 줘도 볼넷을 안 주니 볼 만하다", when: (f) => f.form === "normal" && f.bb9 <= 2.5 && f.ip >= 8 },
  { id: "p_norm8", text: "승운이 이렇게 없을 수가 있나", when: (f) => f.starter && f.w === 0 && f.era <= 4.2 && f.ip >= 15 },
  { id: "p_norm9", text: "선발이 자기 차례 지켜주는 게 어디냐", when: (f) => f.form === "normal" && f.starter && f.ip >= 18 },
  { id: "p_norm10", text: "티는 안 나도 불펜에서 할 일은 하고 있다", when: (f) => f.form === "normal" && !f.starter },
  { id: "p_norm11", text: "삼진 하나 필요할 때 잡아주면 더 바랄 게 없다", when: (f) => f.form === "normal" && f.k9 < 7 },

  // --- 못한 달 ---
  { id: "p_cold3", text: "곧 다른 모습 보여주겠지", when: (f) => f.form === "cold" || f.form === "slump" },
  { id: "p_cold4", text: "점수 주는 게 너무 쉬워 보인다", when: (f) => f.form === "cold" || f.form === "slump" },
  { id: "p_cold1", text: "공이 가운데로 몰린다", when: (f) => f.form === "cold" },
  { id: "p_cold2", text: "구속은 나오는데 맞아 나가네", when: (f) => f.form === "cold" && f.velocity >= 75 },
  { id: "p_slump1", text: "보직을 좀 바꿔주는 게 낫지 않나", when: (f) => f.form === "slump" },
  { id: "p_slump2", text: "자신감이 떨어진 게 공에서 보인다", when: (f) => f.form === "slump" },
  { id: "p_bb1", text: "볼넷만 줄이면 되는데 그게 제일 어렵지", when: (f) => f.bb9 >= 4.5 && f.ip >= 10 },
  { id: "p_hr1", text: "맞으면 꼭 솔로가 아니라 투런이다", when: (f) => f.hrAllowed >= 4 },

  // --- 결장 ---
  { id: "p_out1", text: "몸 상태가 걱정된다 쉬어가는 것도 방법", when: (f) => f.games === 0 },
  { id: "p_out3", text: "급하게 돌아오지 말고 제대로 낫고 와라", when: (f) => f.games === 0 },
  { id: "p_out4", text: "마운드에 없으니까 빈자리가 보인다", when: (f) => f.games === 0 },
  { id: "p_out5", text: "복귀 소식만 기다리는 중", when: (f) => f.games === 0 },
  { id: "p_out6", text: "한 달이 이렇게 길었나", when: (f) => f.games === 0 },
  { id: "p_out2", text: "로테이션에 이름이 없으니 불안하네", when: (f) => f.games === 0 && f.starter && f.fame >= 55 },
  // --- 몇 번 못 나선 달 ---
  { id: "p_few1", text: "몇 이닝으로는 뭐라 말을 못 하겠다", when: (f) => !f.played && f.games > 0 },
  { id: "p_few2", text: "나올 때마다 반갑긴 한데 너무 가끔이다", when: (f) => !f.played && f.games > 0 },
  { id: "p_few3", text: "불펜에서 몸만 풀다 끝난 달 같다", when: (f) => !f.starter && !f.played && f.games > 0 },
  { id: "p_few4", text: "좀 더 자주 보고 싶다", when: (f) => !f.played && f.games > 0 },
  { id: "p_few5", text: "던져야 감도 올라오지", when: (f) => !f.played && f.games > 0 },

  // --- 인지도 ---
  { id: "p_fame1", text: "이 선수 선발 예고 뜨면 표부터 끊는다", when: (f) => f.fame >= 75 && f.starter && f.form !== "cold" && f.form !== "slump" },
  { id: "p_fame2", text: "이름값 생각하면 이건 아쉽다", when: (f) => f.fame >= 75 && (f.form === "cold" || f.form === "slump") },

  // --- 힌트 ---
  { id: "hint_brk", hint: true, text: "직구 하나로 버틴다 타순 한 바퀴 돌면 다 읽힌다",
    when: (f) => f.breaking <= 70 && f.starter },
  { id: "hint_ctrl", hint: true, text: "스트라이크만 꽂으면 되는데 그게 안 된다",
    when: (f) => f.control <= 62 },
  { id: "hint_sta", hint: true, text: "5회만 되면 눈에 띄게 힘이 떨어진다",
    when: (f) => f.stamina <= 62 && f.starter },
  { id: "hint_velo", hint: true, text: "변화구는 좋은데 직구가 안 받쳐주니 다 기다린다",
    when: (f) => f.velocity <= 62 && f.breaking >= 78 },
  { id: "hint_mov", hint: true, text: "공이 너무 밋밋하게 들어간다 가운데면 바로 맞는다",
    when: (f) => f.movement <= 62 },
  { id: "hint_pdur", hint: true, text: "공은 좋은데 몸이 오래 버텨줄지가 걱정이다",
    when: (f) => f.durability <= 58 },
  { id: "hint_oldctrl", hint: true, text: "구속은 떨어졌는데 제구로 버틴다 이게 연차지",
    when: (f) => f.age >= 34 && f.velocity <= 70 && f.control >= 80 && f.era <= 4.0 },

  // --- 어그로 ---
  { id: "ag_p1", aggro: true, text: "상대 타선이 약했던 거지", when: (f) => f.form === "hot" || f.form === "peak" },
  { id: "ag_p2", aggro: true, text: "이 정도면 2군 한번 다녀와야지", when: (f) => f.form === "slump" },
  { id: "ag_p3", aggro: true, text: "기록만 좋지 중요한 경기에 약하다", when: (f) => f.clutchWon === false },
];

/** 2군 — 1군의 말을 쓰지 않는다. 보는 쪽도 팬이 아니라 지켜보는 사람들이다 */
const MINOR_SAY: Say[] = [
  { id: "m_hot1", text: "퓨처스에서 이 정도면 올려봐야 하는 거 아닌가", when: (f) => f.form === "hot" || f.form === "peak" },
  { id: "m_hot2", text: "2군에서 할 건 다 한 것 같은데", when: (f) => f.form === "peak" },
  { id: "m_hot3", text: "콜업 명단 볼 때마다 이 이름 찾는다", when: (f) => (f.form === "hot" || f.form === "peak") && f.fame >= 40 },
  { id: "m_norm1", text: "조급해하지 말고 한 해만 더 다듬자", when: (f) => f.form === "normal" && f.age < 30 },
  { id: "m_norm2", text: "퓨처스 성적이 그대로 1군에서 나오는 건 아니니까", when: (f) => f.form === "normal" || f.form === "hot" },
  { id: "m_cold1", text: "2군에서도 이러면 좀 곤란한데", when: (f) => f.form === "cold" || f.form === "slump" },
  { id: "m_cold2", text: "올라갈 기회는 계속 오니까 버텨라", when: (f) => f.form === "cold" || f.form === "slump" },
  { id: "m_out1", text: "경기를 못 뛰면 아무것도 안 쌓인다 몸부터 만들자", when: (f) => f.games === 0 },
  { id: "m_out2", text: "퓨처스 명단에도 이름이 없네", when: (f) => f.games === 0 },
  { id: "m_out3", text: "조용할 때 준비 잘해서 돌아오면 된다", when: (f) => f.games === 0 },
  { id: "m_out4", text: "언제 다시 볼 수 있으려나", when: (f) => f.games === 0 },
  { id: "m_out5", text: "급하게 나올 필요 없다", when: (f) => f.games === 0 },
  // --- 몇 번 못 나선 달 ---
  { id: "m_few1", text: "몇 경기 갖고는 판단이 안 된다", when: (f) => !f.played && f.games > 0 },
  { id: "m_few2", text: "2군이면 더 자주 나와야 할 텐데", when: (f) => !f.played && f.games > 0 },
  { id: "m_few3", text: "조금씩이라도 나오는 게 어디냐", when: (f) => !f.played && f.games > 0 },
  { id: "m_few4", text: "출전 명단에 더 자주 보이길", when: (f) => !f.played && f.games > 0 },
  { id: "m_few5", text: "실전 감각부터 찾자", when: (f) => !f.played && f.games > 0 },
  { id: "m_young", text: "어린 선수니까 이런 시간도 필요하다", when: (f) => f.age <= 22 },
  { id: "m_old", text: "이 나이에 2군은 마음이 급할 수밖에 없다", when: (f) => f.age >= 30 },
  { id: "m_hr", text: "퓨처스 담장은 넘겼다 1군 담장도 넘겨보자", when: (f) => f.hitter && f.hr >= 3 },
  { id: "m_era", text: "2군 타자는 잡는다 문제는 그다음이지", when: (f) => !f.hitter && f.era <= 2.5 && f.ip >= 10 },
  { id: "hint_m_dur", hint: true, text: "몸이 더 단단해져야 1군에서 오래 버틴다", when: (f) => f.durability <= 58 },

  /*
   * 아래는 **평범한 달을 메우려고** 더 둔 것이다.
   *
   * 처음엔 2군 풀이 13종이었는데, 평범한 달을 보내는 스무 살에게 조건을 다 걸고 나면
   * 남는 후보가 **셋뿐**이었다 — 카드가 셋을 보여주므로 4월과 8월의 댓글이
   * 순서만 다르고 글자까지 똑같이 나왔다 (실제로 겪음).
   * 커리어 전체의 다양성(41.9종)만 재고 **연속한 달**을 안 봐서 놓쳤다.
   */
  { id: "m_norm3", text: "퓨처스 중계 챙겨보는 사람 나뿐인가", when: (f) => f.played },
  { id: "m_norm4", text: "1군에서 자리 하나 비면 바로 올라갈 것 같은데", when: (f) => f.form === "normal" || f.form === "hot" || f.form === "peak" },
  { id: "m_norm5", text: "숫자만 보면 나쁘지 않다 문제는 상대 수준이지", when: (f) => f.form === "normal" || f.form === "hot" },
  { id: "m_norm6", text: "경기 수를 채우는 것도 실력이다", when: (f) => f.played },
  { id: "m_norm7", text: "여기서 뭘 더 배우고 있는지가 중요하다", when: (f) => f.played },
  { id: "m_sp", text: "선발로 꾸준히 돌고 있는 건 좋은 신호다", when: (f) => f.starter && f.ip >= 15 },
  { id: "m_rp", text: "짧게 끊어 던지면서 자신감부터 찾는 것도 방법", when: (f) => !f.hitter && !f.starter && f.ip >= 5 },
  { id: "m_bat", text: "타석은 충분히 받고 있다 이제 결과만 내면 된다", when: (f) => f.hitter && f.pa >= 40 },
  { id: "m_k", text: "삼진을 이만큼 잡으면 공은 되는 거다", when: (f) => !f.hitter && f.k9 >= 8 && f.ip >= 10 },
  { id: "m_bb", text: "볼넷이 많은 건 2군에서 고쳐 와야 한다", when: (f) => !f.hitter && f.bb9 >= 4.0 && f.ip >= 10 },
  { id: "m_mid", text: "스무 살 넘어가면 시간이 생각보다 빨리 간다", when: (f) => f.age >= 23 && f.age <= 27 },
  { id: "m_fame", text: "이름값 있는 선수가 2군에 있으면 눈에 띈다", when: (f) => f.fame >= 50 },
  { id: "m_clutch", text: "그 상황을 넘긴 건 퓨처스라도 값지다", when: (f) => f.clutchWon === true },
  { id: "m_clutchno", text: "결정적인 순간에 흔들리는 건 경험이 쌓여야 한다", when: (f) => f.clutchWon === false },
];

/** 구단별 — 그 팀 사람들끼리만 통하는 말 */
const TEAM_SAY: Record<string, Say[]> = {
  SEO: [
    { id: "t_seo1", text: "우리 구장이 넓어서 그렇지 다른 데였으면 열 개는 더 쳤다", when: (f) => f.hitter && f.hr >= 3 },
    { id: "t_seo2", text: "이 넓은 구장에서 이 성적이면 환산해서 봐야 한다", when: (f) => f.hitter && (f.form === "hot" || f.form === "peak") },
  ],
  JAM: [
    { id: "t_jam1", text: "우리 팀에서 크는 거 보는 맛이 있다", when: (f) => f.age <= 24 && (f.form === "hot" || f.form === "peak") },
    { id: "t_jam2", text: "발바닥 도장 제대로 찍었네", when: (f) => f.age <= 23 && f.form === "peak" },
  ],
  KHO: [
    { id: "t_kho1", text: "이건 영웅담에 한 줄 들어가야 된다", when: (f) => f.form === "peak" },
    { id: "t_kho2", text: "제발 우리 팀에 오래 있어줘라", when: (f) => f.fame >= 65 && f.form === "hot" },
  ],
  INC: [
    { id: "t_inc1", text: "우리 구장은 치는 맛이 있지", when: (f) => f.hitter && f.hr >= 4 },
    { id: "t_inc2", text: "투수는 우리 구장에서 고생이 많다", when: (f) => !f.hitter && f.era >= 4.5 },
  ],
  SUW: [
    { id: "t_suw1", text: "표값이 하나도 안 아깝다", when: (f) => f.fame >= 60 && (f.form === "hot" || f.form === "peak") },
    { id: "t_suw2", text: "데이터로 보면 더 좋아질 선수다", when: (f) => f.form === "normal" || f.form === "hot" },
  ],
  DAJ: [
    { id: "t_daj1", text: "우리 팬들은 이런 거 하나 보고 버틴다", when: (f) => f.form === "peak" || f.form === "hot" },
    { id: "t_daj2", text: "날갯짓은 하고 있다 곧 뜬다", when: (f) => f.form === "normal" },
  ],
  DAG: [
    { id: "t_dag1", text: "오늘은 우리가 포효할 차례다", when: (f) => f.form === "peak" },
    { id: "t_dag2", text: "우리 팀은 투수를 이렇게 쓰면 안 된다", when: (f) => !f.hitter && f.ip >= 28 },
  ],
  BUS: [
    { id: "t_bus1", text: "오늘 같은 날은 노래 부를 맛 난다", when: (f) => f.form === "peak" || f.form === "hot" },
    { id: "t_bus2", text: "타이탄 덩치값 제대로 한다 아이가", when: (f) => f.form === "peak" },
  ],
  GWJ: [
    { id: "t_gwj1", text: "우리 이빨 무서운 거 이제 다들 알겠지", when: (f) => f.form === "peak" },
    { id: "t_gwj2", text: "우리 유니폼이 잘 어울린다", when: (f) => f.form === "hot" },
  ],
  CHW: [
    { id: "t_chw1", text: "티렉스가 깨어났다", when: (f) => f.form === "peak" },
    { id: "t_chw2", text: "우리도 이제 이런 선수가 있다", when: (f) => f.fame >= 60 && f.form === "hot" },
  ],
};

/** 어그로에 달리는 반박 */
const REPLIES = [
  "기록 좀 보고 와라",
  "그래서 너는 뭘 했는데",
  "이런 댓글 꼭 하나씩 있다",
  "작년에도 똑같은 소리 하던 사람 같은데",
  "경기는 보고 쓰는 거 맞냐",
];

/**
 * 닉네임도 **읽히는 글자**다.
 *
 * 한 풀을 같이 쓰다가 투수의 월별 카드에 "타격폼분석"이 떴다 (실제로 겪음).
 * 쓴 사람 이름일 뿐이지만 화면에서는 내 기록을 분석한 말처럼 보인다.
 * 누구에게나 붙는 것만 공용에 두고, 치는 말과 던지는 말은 갈라 둔다.
 */
const NICKS = [
  "야구보는직장인", "9회말2아웃", "직관러", "중계만봄", "어제도졌다",
  "데이터덕후", "스탯충", "응원단장", "치킨먹으며", "외야석1열",
  "라커룸청소부", "유니폼수집가", "새벽에재방", "야알못",
];
const NICKS_HIT = ["홈런공줍기", "타격폼분석", "타구속도측정", "라인업확인", "배트수집가", "밀어치기장인"];
const NICKS_PIT = ["삼진만세", "투구폼분석", "구속측정기", "등판일체크", "포수미트소리", "변화구감별사"];
/** 검증 스크립트도 같은 풀을 본다 */
export const nicksFor = (hitter: boolean) => [...NICKS, ...(hitter ? NICKS_HIT : NICKS_PIT)];

/* ------------------------------------------------------------------ */
/* 조립                                                                */
/* ------------------------------------------------------------------ */

/** 보여줄 댓글 수 */
const MAX_COMMENTS = 3;

export function buzzOf(c: BuzzCtx): Buzz {
  const f = factsOf(c);
  const rng = new RNG(c.seed * 31 + 7);

  const base = f.level === "MINOR" ? MINOR_SAY : f.hitter ? HIT_SAY : PIT_SAY;
  const team = f.level === "KBO" ? (TEAM_SAY[c.teamId] ?? []) : [];
  const pool = [...base, ...team].filter((s) => s.when(f));

  const plain = pool.filter((s) => !s.hint && !s.aggro);
  // 한 달을 쉰 사람에게 "5회만 되면 힘이 떨어진다"고 하지 않는다
  const hints = f.played ? pool.filter((s) => s.hint) : [];
  const aggros = pool.filter((s) => s.aggro);

  const picked: Say[] = [];

  /**
   * 힌트는 **가끔** 끼어든다.
   *
   * 매달 나오면 화면이 대놓고 알려주는 것과 같아지고, 읽는 재미가 없다.
   * 조건을 만족하는 달의 35%에만 붙인다.
   */
  if (hints.length > 0 && rng.next() < 0.35) picked.push(pick(hints, rng));
  /** 시비는 더 드물게 — 매달 있으면 피로하다 */
  if (aggros.length > 0 && rng.next() < 0.22) picked.push(pick(aggros, rng));

  const rest = shuffle(plain, rng);
  for (const s of rest) {
    if (picked.length >= MAX_COMMENTS) break;
    if (picked.some((p) => p.id === s.id)) continue;
    picked.push(s);
  }

  // 고른 것을 섞어 힌트·어그로가 늘 맨 위에 오지 않게 한다
  const order = shuffle(picked, rng);
  const nicks = shuffle(nicksFor(f.hitter), rng);

  const comments: BuzzComment[] = order.map((s, idx) => ({
    nick: nicks[idx % nicks.length],
    text: s.text,
    ...(s.hint ? { hint: true as const } : {}),
    ...(s.aggro ? { reply: REPLIES[Math.floor(rng.next() * REPLIES.length)] } : {}),
  }));

  return {
    outlet: OUTLETS[Math.abs(c.seed) % OUTLETS.length],
    headline: headlineOf(f, c),
    comments,
  };
}

function pick<T>(list: T[], rng: RNG): T {
  return list[Math.floor(rng.next() * list.length)];
}

function shuffle<T>(list: T[], rng: RNG): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 검증 스크립트가 쓰는 출구 — 풀 전체를 한 곳에서 본다 */
export const ALL_SAY = { HIT_SAY, PIT_SAY, MINOR_SAY, TEAM_SAY, REPLIES, OUTLETS };
export { factsOf };
export type { Facts, Say };
