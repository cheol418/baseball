import { isEverydayRole } from "./roles";
import { RNG } from "./rng";
import { isHitterLine } from "./sim";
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

  if (wins >= 1 || mvp || (finals >= 1 && hot)) return "amStar";
  if (finals >= 1 || deep >= 2 || hot) return "amGood";
  return "amPlain";
}

function tierOf(rec: SeasonRecord): Tier {
  const l = rec.line;
  const war = l.war;
  const starter = isEverydayRole(rec.role);
  if (rec.level !== "KBO") return "fringe";
  if (rec.champion || rec.awards.some((a) => a.includes("MVP")) || war >= 4.5) return "star";
  if (war >= 2.2) return "good";
  if (starter && war >= 1.0) return "solid";
  if (!starter) return "fringe";
  return "bad";
}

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
  if (rec.level === "MINOR") return "1군 콜업을 준비한 시즌";
  if (rec.level === "ARMY") return rec.role === "복무" ? "야구를 잠시 떠난 시즌" : "실전 감각을 지킨 시즌";
  if (rec.note && l.war < 2) return "부상과 싸운 시즌";

  if (isHitterLine(l)) {
    if (l.pa < 150) return "기회를 기다린 시즌";
    if (rec.note) return "부상을 딛고 버틴 시즌";
    if (l.ops >= 0.95) return "타선의 중심에 선 시즌";
    if (l.hr >= 25) return "한 방으로 말한 시즌";
    if (l.avg >= 0.31) return "꾸준함이 빛난 시즌";
    if (l.war >= 3) return "팀에 꼭 필요했던 시즌";
    if (l.ops < 0.68) return "고전한 시즌";
    return "제 몫을 해낸 시즌";
  }
  if (l.ip < 40 && l.sv + l.hld < 10) return "등판 기회가 적었던 시즌";
  if (rec.note) return "부상을 딛고 버틴 시즌";
  if (l.era <= 2.8) return "마운드를 지배한 시즌";
  if (l.sv >= 30) return "뒷문을 걸어 잠근 시즌";
  if (l.w >= 15) return "승수를 쌓아 올린 시즌";
  if (l.war >= 3) return "팀 마운드의 기둥이 된 시즌";
  if (l.era >= 5.2) return "난타당한 시즌";
  return "제 몫을 해낸 시즌";
}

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
      "상위 지명은 떼어 놓은 당상이라는 말이 돈다.",
    ],
    pit: [
      "스카우트들이 단체로 스피드건을 들고 왔다.",
      "이번 세대 투수 중에선 단연 눈에 띈다.",
      "이 공을 고교에서 치라는 건 무리다.",
      "상위 지명은 떼어 놓은 당상이라는 말이 돈다.",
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
    if (rec.note) head.push("몸만 성했으면 더 보여줬을 텐데.");
    return [...rng.shuffle(head).slice(0, 1), ...rng.shuffle(pool)].slice(0, count);
  }

  const tier = tierOf(rec);
  const pool = [...(isHitterLine(l) ? FEED[tier].hit : FEED[tier].pit)];

  // 상황에 맞는 한 줄을 앞에 얹는다
  const extra: string[] = [];
  if (rec.champion) extra.push("우승 순간을 함께해줘서 고맙다.");
  if (rec.allStar) extra.push("올스타에서 보니 확실히 급이 다르더라.");
  if (rec.note) extra.push("부상만 없었으면 숫자가 더 좋았을 텐데.");
  if (rec.teamRank && rec.teamRank <= 3 && tier !== "bad") extra.push("팀 순위가 이만큼 오른 데는 이 선수 지분이 크다.");

  return [...rng.shuffle(extra).slice(0, 1), ...rng.shuffle(pool)].slice(0, count);
}
