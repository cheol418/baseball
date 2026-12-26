import { josa } from "./josa";
import type { Team } from "./types";

/**
 * 10개 구단.
 *
 * **실제 구단명·구단색·구장명을 쓰지 않는다** — 스토어에 올릴 앱이고 셋 다 남의 것이다.
 * 이름만 뜻이나 소리로 어느 팀이 모델인지 떠올리게 하고(제미니스·타이탄스),
 * 나머지(색·구장·엠블럼)는 일부러 멀리 둔다. 기사에서 실제로 쓰는
 * 별명("거인군단")도 피한다.
 *
 * 이름은 **여기 한 곳**에만 적는다. 바꾸면 `RENAMED`에 옛 이름을 넘겨
 * 저장된 세이브의 글자까지 같이 바꾼다. 검사는 `scripts/teamname.ts`.
 *
 * 전력·육성·자금 수치는 밸런스 검증을 거친 값이라 그대로 둔다.
 */
/**
 * 헤더·탭 바·중계 배경처럼 넓은 면을 칠하므로 채도를 누른 색을 쓴다.
 * 가장 가까운 두 팀 사이 ΔE 13.4 · 흰 글씨 대비는 전 구단 5.4 이상이다.
 * `accent`는 엠블럼 마크 색이라 밝은 쪽에 둔다.
 */
/**
 * 구장 계수는 **실제 파크팩터를 눌러 담은 게임용 값**이다.
 *
 * 실제 값(1.18 ↔ 0.84)을 그대로 쓰면 구장 하나가 시즌 OPS를
 * 40이나 흔들어, 어느 팀에 가느냐가 실력보다 커진다.
 * 60%(홈런)·45%(안타)로 눌러 담았고, `sim.ts`에서 다시 절반만 적용한다
 * (홈경기가 절반이므로). 최종 효과는 최고↔최저 구장 사이
 * **홈런 2개 · OPS 26 · 타자 WAR 0.5 · ERA 0.13**이다 — `scripts/park.ts`.
 * 실제 KBO의 구장 간 격차(OPS 20~30)와 같은 크기다.
 */
export const TEAMS: Team[] = [
  {
    // 쌍둥이 별자리 — 보라. 리그에서 가장 넓은 구장을 쓰는 인기구단
    id: "SEO", name: "서울 제미니스", short: "제미니스", city: "서울",
    color: "#4b3a78", accent: "#e5e0f0",
    park: { name: "한강 베이스볼파크", hr: 0.9, hit: 0.986, label: "극단적 투수친화 · 리그에서 가장 넓다" },
    power: 82, youth: 42, money: 95,
  },
  {
    // 곰 발바닥 — 먹색. 제미니스와 구장을 나눠 쓰는 육성 구단
    id: "JAM", name: "서울 그리즐스", short: "그리즐스", city: "서울",
    color: "#3f4650", accent: "#e2e5e9",
    park: { name: "한강 베이스볼파크", hr: 0.92, hit: 0.986, label: "투수친화 · 넓은 외야를 함께 쓴다" },
    power: 67, youth: 63, money: 69,
  },
  {
    // 펼친 책과 별 — 진파랑. 돔구장을 쓰는 구단
    id: "KHO", name: "서울 히로익스", short: "히로익스", city: "서울",
    color: "#1f3f7a", accent: "#dfe6f2",
    park: { name: "구로 스타돔", hr: 0.97, hit: 0.996, label: "중립 · 날씨의 영향이 없는 실내 구장" },
    power: 58, youth: 78, money: 61,
  },
  {
    // 파도를 가르는 상륙정 — 청록. 홈런이 잘 나오는 구장
    id: "INC", name: "인천 랜드폴스", short: "랜드폴스", city: "인천",
    color: "#1f6b73", accent: "#dcecee",
    park: { name: "서해 오션파크", hr: 1.09, hit: 1.009, label: "타자친화 · 짧은 좌우 펜스" },
    power: 74, youth: 58, money: 78,
  },
  {
    // 탑이 있는 학교와 별 — 성벽 갈색
    id: "SUW", name: "수원 매지션스", short: "매지션스", city: "수원",
    color: "#7a6544", accent: "#eee8dd",
    park: { name: "팔달 파크", hr: 1.05, hit: 1.004, label: "약한 타자친화" },
    power: 69, youth: 61, money: 70,
  },
  {
    // 편대비행 — 올리브. 젊은 선수에게 기회를 많이 준다
    id: "DAJ", name: "대전 파이어윙스", short: "파이어윙스", city: "대전",
    color: "#66701f", accent: "#eaecd9",
    park: { name: "한밭 사이언스파크", hr: 1.01, hit: 1.0, label: "중립 · 새로 지은 구장" },
    power: 55, youth: 84, money: 52,
  },
  {
    // 포효하는 사자 — 불꽃 주황. 리그에서 가장 좁은 구장
    id: "DAG", name: "대구 라이언하츠", short: "라이언하츠", city: "대구",
    color: "#a8482c", accent: "#f0e2dc",
    park: { name: "달구벌 파크", hr: 1.11, hit: 1.014, label: "홈런 공장 · 리그에서 가장 좁다" },
    power: 77, youth: 49, money: 88,
  },
  {
    // 성벽 너머의 거인 — 바다 파랑. 바닷바람이 타구를 잡는다
    id: "BUS", name: "부산 타이탄스", short: "타이탄스", city: "부산",
    color: "#2a7199", accent: "#dcebf3",
    park: { name: "해운대 베이파크", hr: 0.96, hit: 1.0, label: "투수친화 · 바닷바람" },
    power: 61, youth: 72, money: 74,
  },
  {
    // 굴 속의 눈 — 자홍. 전통의 강팀
    id: "GWJ", name: "광주 타이곤스", short: "타이곤스", city: "광주",
    color: "#8c2f5f", accent: "#f0dfe8",
    park: { name: "빛고을 파크", hr: 1.04, hit: 1.004, label: "약한 타자친화" },
    power: 71, youth: 55, money: 66,
  },
  {
    // 티라노사우루스 — 초록. 데이터로 팀을 만든 구단
    id: "CHW", name: "창원 티렉스", short: "티렉스", city: "창원",
    color: "#2f6b45", accent: "#dcebe2",
    park: { name: "합포 스타디움", hr: 1.0, hit: 0.996, label: "중립" },
    power: 64, youth: 66, money: 58,
  },
];

/**
 * 예전 세이브가 쓰던 구단 id.
 * 구단 재편 때 GOY는 KHO로, JEO는 JAM으로 자리를 옮겼다.
 */
export const TEAM_ID_ALIAS: Record<string, string> = {
  GOY: "KHO",
  JEO: "JAM",
};

export const teamById = (id: string): Team =>
  TEAMS.find((t) => t.id === (TEAM_ID_ALIAS[id] ?? id)) ?? TEAMS[0];

/**
 * 예전 구단명 → id. 세이브에는 이름이 **글자로** 남는다(시즌 기록·로그·통보).
 * 화면에 옛 이름이 다시 뜨지 않도록 `migrate.ts`가 읽을 때 갈아 끼운다.
 */
const RENAMED: [full: string, short: string, id: string][] = [
  ["서울 트윈스", "트윈스", "SEO"],
  ["잠실 베어스", "베어스", "JAM"],
  ["고척 히어로즈", "히어로즈", "KHO"],
  ["인천 랜더스", "랜더스", "INC"],
  ["수원 위즈", "위즈", "SUW"],
  ["대전 이글스", "이글스", "DAJ"],
  ["대구 라이온즈", "라이온즈", "DAG"],
  ["부산 자이언츠", "자이언츠", "BUS"],
  ["광주 타이거즈", "타이거즈", "GWJ"],
  ["창원 다이노스", "다이노스", "CHW"],
  ["고양 드래곤즈", "드래곤즈", "KHO"],
  ["전주 블레이즈", "블레이즈", "JAM"],
  // 2026-12-26 하루 쓴 이름 — 동화 제목 같다고 바꿨다
  ["서울 쌍둥이자리", "쌍둥이자리", "SEO"],
  ["서울 곰발바닥", "곰발바닥", "JAM"],
  ["서울 영웅담", "영웅담", "KHO"],
  ["인천 상륙작전", "상륙작전", "INC"],
  ["수원 마법학교", "마법학교", "SUW"],
  ["대전 독수리비행단", "독수리비행단", "DAJ"],
  ["대구 사자후", "사자후", "DAG"],
  ["부산 거인국", "거인국", "BUS"],
  ["광주 호랑이굴", "호랑이굴", "GWJ"],
  ["창원 공룡시대", "공룡시대", "CHW"],
];

const OLD_NAME = new RegExp(
  `(${RENAMED.flatMap(([full, short]) => [full, short]).sort((a, b) => b.length - a.length).join("|")})` +
  `(?:(으로|로|은|는|이|가|을|를|과|와)(?![가-힣]))?`, "g",
);
const PARTICLE: Record<string, string> = {
  이: "이(가)", 가: "이(가)", 을: "을(를)", 를: "을(를)", 은: "은(는)", 는: "은(는)", 과: "와(과)", 와: "와(과)", 로: "(으)로", 으로: "(으)로",
};

/** 문장 속 옛 구단명을 지금 이름으로 — 받침이 달라지므로 조사도 다시 고른다 */
export function renameTeams(text: string): string {
  return text.replace(OLD_NAME, (_, old: string, particle?: string) => {
    const hit = RENAMED.find(([full, short]) => old === full || old === short)!;
    const t = teamById(hit[2]);
    return josa((old === hit[0] ? t.name : t.short) + (particle ? PARTICLE[particle] : ""));
  });
}
