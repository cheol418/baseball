import { isEverydayRole, isRotationRole } from "./roles";
import { RNG } from "./rng";
import { isHitterLine, missedGames } from "./sim";
import type { SeasonRecord, StatLine } from "./types";



/** 그 시즌이 어느 정도였는지 — 보직까지 감안해서 판정한다 */
type Tier = "star" | "good" | "solid" | "fringe" | "bad";

/** 아마추어는 프로 잣대로 못 잰다 — 전국대회 성적과 성적표로 따로 본다 */
type AmTier = "amStar" | "amGood" | "amPlain";

const isAmateur = (rec: SeasonRecord) => rec.level === "HS" || rec.level === "COLLEGE";

/**
 * 아마추어 한 해의 무게.
 *
 * **WAR로 재지 않는다** — 고교는 한 시즌이 수십 타석이라 WAR가 늘 0 근처다.
 * 전국대회에서 어디까지 갔는지와 그때의 타격이 전부다.
 */
function amTierOf(rec: SeasonRecord): AmTier {
  const l = rec.line;
  const ts = rec.tournaments ?? [];
  const wins = ts.filter((t) => t.placement === "우승").length;
  const finals = ts.filter((t) => t.placement === "우승" || t.placement === "준우승").length;
  const deep = ts.filter((t) => t.placement !== "16강 탈락" && t.placement !== "8강").length;
  const mvp = ts.some((t) => t.award);
  const hot = isHitterLine(l) ? l.ops >= 0.95 : l.era <= 2.6;

  // 팀이 우승해도 타율 .000이면 "단연 눈에 띄는" 선수는 아니다 (실제로 겪음)
  const cold = isHitterLine(l) ? l.ops < 0.62 : l.era >= 5;
  if (cold && !mvp) return "amPlain";
  if (mvp || (finals >= 1 && hot)) return "amStar";
  if (finals >= 1 || deep >= 2 || hot) return "amGood";
  return "amPlain";
}

function tierOf(rec: SeasonRecord): Tier {
  const l = rec.line;
  const war = l.war;
  const starter = isEverydayRole(rec.role);
  if (rec.level !== "KBO") return "fringe";
  // 우승했다고 2홈런짜리 백업이 "리그 최고 타자"가 되지는 않는다
  if ((rec.champion && war >= 2.2) || rec.awards.some((a) => a.includes("MVP")) || war >= 4.5) return "star";
  if (war >= 2.2) return "good";
  if (starter && war >= 1.0) return "solid";
  if (!starter) return "fringe";
  return "bad";
}

/** 그해 다쳤는가 — `note`에는 1군·2군을 오간 안내도 들어가므로 글자를 본다 */
/** 캠프에서 다쳐 쉰 경기도 센다 — 부상 이름이 없으면 note에 안 남는다 */
const wasHurt = (rec: SeasonRecord) => Math.max(missedGames(rec.note), rec.hurt?.beforeGames ?? 0) >= 20;

/** 시즌 총평 한 줄 */
export function seasonHeadline(rec: SeasonRecord): string {
  const l = rec.line;
  if (rec.champion) return "우승 반지를 낀 시즌";
  if (rec.awards.some((a) => a.includes("MVP"))) return "리그를 지배한 시즌";
  /*
   * 아마추어를 프로 가지로 흘려보내면 **언제나** "기회를 기다린 시즌"이 된다
   * (`pa < 150`인데 고교는 150타석을 넘을 수가 없다 — 실제로 겪음).
   * 전국대회 2관왕에게 "기회를 기다렸다"고 적던 자리다.
   */
  if (isAmateur(rec)) {
    const ts = rec.tournaments ?? [];
    const wins = ts.filter((t) => t.placement === "우승").length;
    const college = rec.level === "COLLEGE";
    if (ts.some((t) => t.award)) return "이름을 알린 시즌";
    if (wins >= 2) return "전국을 제패한 시즌";
    if (wins >= 1) return "우승 트로피를 든 시즌";
    if (ts.some((t) => t.placement === "준우승")) return "결승에서 멈춘 시즌";
    if (ts.some((t) => t.placement === "4강")) return "4강까지 올라간 시즌";
    if (isHitterLine(l) ? l.ops >= 0.95 : l.era <= 2.6) return "스카우트의 눈에 든 시즌";
    if (ts.length === 0) return college ? "전국대회를 밟지 못한 시즌" : "전국 무대를 밟지 못한 시즌";
    return college ? "다음을 준비한 시즌" : "아직 보여줄 게 남은 시즌";
  }
  if (rec.level === "MINOR") {
    // 다쳐서 한 해를 비운 간판타자는 콜업을 준비한 게 아니다
    const few = isHitterLine(l) ? l.pa < 150 : l.ip < 40;
    if (rec.byLevel?.KBO) return "1군과 2군을 오간 시즌";
    return wasHurt(rec) && few ? "재활에 매달린 시즌" : "1군 콜업을 준비한 시즌";
  }
  if (rec.level === "ARMY") return rec.role === "복무" ? "야구를 잠시 떠난 시즌" : "실전 감각을 지킨 시즌";
  if (wasHurt(rec) && l.war < 2) return "부상과 싸운 시즌";
  if (rec.half?.g === 0 && l.g > 0 && !wasHurt(rec)) return "그라운드로 돌아온 시즌";

  if (isHitterLine(l)) {
    if (l.pa < 150) return "기회를 기다린 시즌";
    if (wasHurt(rec)) return "부상을 딛고 버틴 시즌";
    if (l.ops >= 0.95) return "타선의 중심에 선 시즌";
    if (l.hr >= 25) return "한 방으로 말한 시즌";
    if (l.avg >= 0.31) return "꾸준함이 빛난 시즌";
    if (l.war >= 3) return "팀에 꼭 필요했던 시즌";
    if (l.ops < 0.68) return "고전한 시즌";
    return "제 몫을 해낸 시즌";
  }
  if (l.ip < 40 && l.sv + l.hld < 10) return "등판 기회가 적었던 시즌";
  if (wasHurt(rec)) return "부상을 딛고 버틴 시즌";
  if (l.era <= 2.8) return "마운드를 지배한 시즌";
  if (l.sv >= 30) return "뒷문을 걸어 잠근 시즌";
  if (l.w >= 15) return "승수를 쌓아 올린 시즌";
  if (l.war >= 3) return "팀 마운드의 기둥이 된 시즌";
  if (l.era >= 5.2) return "난타당한 시즌";
  return "제 몫을 해낸 시즌";
}

/**
 * 선발에게만 할 수 있는 말.
 *
 * 투수 풀을 하나로 두니 60경기를 던진 마무리에게 "로테이션을 든든하게 지켰다"가
 * 붙었다. 구원 투수는 이 말들을 빼고 `RELIEF`를 대신 쓴다.
 */
const STARTER_ONLY = /로테이션|에이스|제 차례|이닝을 먹어|이닝은 먹어|등판일만/;
const RELIEF: Record<Tier, string[]> = {
  star: ["뒤에 이 투수가 있으면 6회부터 마음이 편하다.", "불펜에 이런 투수 하나 있는 게 얼마나 큰지 알았다."],
  good: ["불펜을 든든하게 지켰다.", "급할 때 믿고 올릴 수 있는 투수다."],
  solid: ["기복은 있었지만 불펜에서 제 몫은 했다.", "궂은 이닝을 맡아준 게 어디냐."],
  fringe: ["다음 시즌엔 더 중요한 이닝을 맡았으면."],
  bad: [],
};

/** 팬 반응 — 타자/투수와 보직에 맞는 말만 나오게 한다 */
const FEED: Record<Tier, { hit: string[]; pit: string[] }> = {
  star: {
    hit: [
      "이런 타자가 우리 팀에 있다는 게 든든하다.",
      "타석에 들어설 때마다 뭔가 일어날 것 같다.",
      "리그 최고 타자 이야기에 이 이름이 빠지면 안 된다.",
      "올해는 진짜 다른 레벨이었다.",
    ],
    pit: [
      "이 선수 등판일만 기다려진다.",
      "에이스라는 말이 아깝지 않은 시즌.",
      "마운드에 올라오면 경기가 안정된다.",
      "상대 타자들이 손도 못 댔다.",
    ],
  },
  good: {
    hit: [
      "중심 타선을 든든하게 지켰다.",
      "해줘야 할 때 해주는 타자다.",
      "이 정도면 확실한 주전이다.",
      "내년에도 이 페이스면 더 바랄 게 없다.",
    ],
    pit: [
      "로테이션을 든든하게 지켰다.",
      "계산이 서는 투수라는 게 크다.",
      "이 정도 이닝을 먹어주는 것만으로 값어치를 한다.",
      "큰 경기에서도 흔들리지 않았다.",
    ],
  },
  solid: {
    hit: [
      "기복은 있었지만 자리는 지켰다.",
      "한 방만 더해지면 완성형인데.",
      "출루라도 꾸준히 해준 게 어디냐.",
      "무난했던 한 해였다.",
    ],
    pit: [
      "기복은 있었지만 제 차례는 지켰다.",
      "제구만 더 다듬으면 한 단계 올라선다.",
      "이닝은 먹어줬으니 내용은 내년에.",
      "무난했던 한 해였다.",
    ],
  },
  fringe: {
    hit: [
      "기회를 더 받았으면 좋겠다.",
      "1군에서 제대로 증명할 차례다.",
      "타석이 적어 평가하기 이르다.",
      "대타로 나올 때마다 눈이 간다.",
      "선발 라인업에서 더 자주 보고 싶다.",
      "벤치에 두기엔 아까운 방망이다.",
      "꾸준히 내보내면 어디까지 할지 궁금하다.",
      "다음 시즌엔 풀타임을 소화해줬으면.",
    ],
    pit: [
      "등판 기회를 더 받았으면 좋겠다.",
      "1군에서 제대로 증명할 차례다.",
      "이닝이 적어 평가하기 이르다.",
      "다음 시즌엔 로테이션에 자리 잡았으면.",
    ],
  },
  bad: {
    hit: [
      "올해는 아쉬웠다. 다음을 기대한다.",
      "방망이가 끝내 살아나지 않았다.",
      "기대가 컸던 만큼 실망도 컸다.",
      "몸 상태부터 추스르는 게 먼저다.",
    ],
    pit: [
      "올해는 아쉬웠다. 다음을 기대한다.",
      "맞아나가는 장면이 너무 많았다.",
      "기대가 컸던 만큼 실망도 컸다.",
      "몸 상태부터 추스르는 게 먼저다.",
    ],
  },
};

/**
 * 아마추어 시절의 입소문 — **스카우트·학교·동네**가 하는 말이다.
 *
 * 예전엔 고교·대학 시즌이 전부 `fringe`로 떨어져 고등학생에게
 * "1군에서 제대로 증명할 차례다"가 붙었다 (실제로 겪음). 1군도 풀타임도
 * 아직 없는 사람에게 프로의 말을 시키면 화면이 나를 안 보고 있는 게 된다.
 */
const AM_FEED: Record<AmTier, { hit: string[]; pit: string[] }> = {
  amStar: {
    hit: [
      "스카우트들이 단체로 뒷자리에 앉아 있었다.",
      "이번 세대 야수 중에선 단연 눈에 띈다.",
      "이 타구음은 아마추어 수준이 아니다.",
      "대회가 끝나고 이름을 묻는 전화가 부쩍 늘었다.",
    ],
    pit: [
      "스카우트들이 단체로 포수 뒤에 자리를 잡았다.",
      "이번 세대 투수 중에선 단연 눈에 띈다.",
      "이 공을 또래더러 치라는 건 무리다.",
      "대회가 끝나고 이름을 묻는 전화가 부쩍 늘었다.",
    ],
  },
  amGood: {
    hit: [
      "큰 경기에서 방망이가 식지 않았다.",
      "지역에서는 이미 이름이 알려졌다.",
      "체격이 더 붙으면 물건이 될 것 같다.",
      "프로 지명권에는 충분히 들어간다는 평가다.",
    ],
    pit: [
      "큰 경기에서 공이 흔들리지 않았다.",
      "지역에서는 이미 이름이 알려졌다.",
      "구속이 더 붙으면 물건이 될 것 같다.",
      "프로 지명권에는 충분히 들어간다는 평가다.",
    ],
  },
  amPlain: {
    hit: [
      "전국 무대에서 한 번은 보여줘야 한다.",
      "기본기는 좋은데 한 방이 아쉽다.",
      "아직 스카우트 리포트에 이름이 없다.",
      "겨울을 어떻게 보내느냐에 달렸다.",
    ],
    pit: [
      "전국 무대에서 한 번은 보여줘야 한다.",
      "기본기는 좋은데 결정구가 아쉽다.",
      "아직 스카우트 리포트에 이름이 없다.",
      "겨울을 어떻게 보내느냐에 달렸다.",
    ],
  },
};

/**
 * 2군에서 보낸 한 해.
 *
 * `tierOf`가 1군이 아니면 전부 `fringe`를 돌려줘, 퓨처스에서 165이닝을 던진
 * 선발에게 "이닝이 적어 평가하기 이르다"가 붙었다 (실제로 겪음).
 * 뛴 양과 성적을 따로 본다.
 */
function minorFeed(l: StatLine): string[] {
  const hit = isHitterLine(l);
  if (hit ? l.pa < 150 : l.ip < 40) return [
    "뛴 경기가 적어 아직은 뭐라 말하기 어렵다.",
    "내년에는 경기에 더 자주 나왔으면.",
    "몸부터 만들고 차근차근 가자.",
    "퓨처스에서 자리부터 잡아야 한다.",
  ];
  if (hit ? l.ops >= 0.85 : l.era <= 3.5) return [
    "2군에서 보여줄 건 다 보여줬다.",
    "내년에는 1군에서 보고 싶다.",
    "이 성적이면 기회 한 번은 줘야 한다.",
    "퓨처스 기록을 챙겨보게 만드는 선수다.",
  ];
  if (hit ? l.ops < 0.68 : l.era >= 5.2) return [
    "2군에서도 쉽지 않은 한 해였다.",
    "겨울에 하나는 확실히 바꿔 와야 한다.",
    "급할 것 없다. 기본부터 다시 가자.",
    "경험은 쌓였으니 이제 결과가 필요하다.",
  ];
  return [
    hit ? "한 해 내내 타석에 선 것만으로 큰 공부다." : "한 해 내내 마운드에 오른 것만으로 큰 공부다.",
    "꾸준히 뛰었으니 이제 한 단계 올라설 차례다.",
    "나쁘지 않은데 콜업까지는 한 끗이 모자랐다.",
    "올겨울이 중요하다.",
  ];
}

const ARMY_FEED = [
  "건강하게만 다녀와라.",
  "돌아오면 자리는 있을 거다.",
  "전역 날짜 세고 있는 팬 여기 있다.",
  "다녀와서 더 잘하는 선수도 많다.",
];

export function fanFeed(rec: SeasonRecord, seed: number, count = 4): string[] {
  const rng = new RNG(seed);
  const l: StatLine = rec.line;

  /* 아마추어는 프로 풀을 쓰지 않는다 — 1군·풀타임·로테이션이 아직 없는 사람이다 */
  if (isAmateur(rec)) {
    const am = AM_FEED[amTierOf(rec)];
    const pool = [...(isHitterLine(l) ? am.hit : am.pit)];
    const head: string[] = [];
    const ts = rec.tournaments ?? [];
    const won = ts.find((t) => t.placement === "우승");
    const award = ts.find((t) => t.award);
    if (award) head.push(`${award.name} ${award.award} — 이름을 제대로 알렸다.`);
    else if (won) head.push(`${won.name} 우승. 학교가 뒤집혔다.`);
    if (wasHurt(rec)) head.push("몸만 성했으면 더 보여줬을 텐데.");
    return [...rng.shuffle(head).slice(0, 1), ...rng.shuffle(pool)].slice(0, count);
  }

  if (rec.level === "ARMY") return rng.shuffle([...ARMY_FEED]).slice(0, count);
  if (rec.level === "MINOR") {
    if (wasHurt(rec) && (isHitterLine(l) ? l.pa < 150 : l.ip < 40)) {
      return rng.shuffle([
        "성적은 됐고 건강하게만 돌아와라.", "없으니까 빈자리가 더 크게 보인 한 해였다.",
        "급하게 돌아오지 말고 제대로 낫자.", "내년에는 1군에서 보고 싶다.",
      ]).slice(0, count);
    }
    const head = wasHurt(rec) ? ["부상만 없었으면 더 뛰었을 텐데."] : [];
    return [...head, ...rng.shuffle(minorFeed(l))].slice(0, count);
  }

  const tier = tierOf(rec);
  // 충분히 뛴 사람에게 "이닝이 적다"고 하지 않는다
  const few = isHitterLine(l) ? l.pa < 200 : l.ip < 40;
  const relief = !isHitterLine(l) && !isRotationRole(rec.role);
  const pool = (isHitterLine(l) ? FEED[tier].hit
    : relief ? [...FEED[tier].pit.filter((t) => !STARTER_ONLY.test(t)), ...RELIEF[tier]] : FEED[tier].pit)
    .filter((t) => few || !/적어 평가|기회를 더 받|대타로|벤치에 두기|더 자주 보고|풀타임을|꾸준히 내보내면/.test(t))
    // 서른 넘은 선수에게 "이제 증명할 차례"라고 하지 않는다
    .filter((t) => wasHurt(rec) || !/몸 상태부터/.test(t))
    .filter((t) => isRotationRole(rec.role) ? !/로테이션에 자리/.test(t) : true)
    .filter((t) => !/손도 못 댔다/.test(t) || (!isHitterLine(l) && l.era <= 2.8))
    // 1군에서 이미 해 본 사람에게 "이제 증명할 차례"라고 하지 않는다
    .filter((t) => !/증명할 차례/.test(t) || few)
    .filter((t) => rec.age < 30 || !/증명할 차례|풀타임을|로테이션에 자리/.test(t));
  if (tier === "fringe" && rec.age >= 30) {
    pool.push("백업이 든든해야 팀이 버틴다.", "나올 때마다 제 몫을 하려는 게 보인다.", "이런 선수가 더그아웃에 있는 게 크다.");
  }

  if (tier === "fringe" && !few) pool.push("쓰임새가 분명한 선수다.", "자리는 스스로 넓혀 가는 중이다.", "내년에는 한 걸음 더 나아갔으면.", "조금만 더 하면 주전이 보인다.");

  // 상황에 맞는 한 줄을 앞에 얹는다
  const extra: string[] = [];
  if (rec.champion) extra.push("우승 순간을 함께해줘서 고맙다.");
  if (rec.allStarGame) extra.push("올스타에서 보니 확실히 급이 다르더라.");
  if (wasHurt(rec)) extra.push("부상만 없었으면 숫자가 더 좋았을 텐데.");
  if (rec.teamRank && rec.teamRank <= 3 && l.war >= 1.5) extra.push("팀이 이 순위에 있는 데는 이 선수 지분이 크다.");

  return [...rng.shuffle(extra).slice(0, 1), ...rng.shuffle(pool)].slice(0, count);
}
