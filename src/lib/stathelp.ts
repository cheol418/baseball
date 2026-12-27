/**
 * 숫자 설명 — "이 숫자가 어디에 쓰이는가".
 *
 * 인지도·신뢰·동료·컨디션은 화면에 늘 떠 있는데 무엇을 바꾸는지 알 길이 없었다.
 * **엔진에 실제로 있는 것만 적는다.** 식을 고치면 여기도 고친다 — `scripts/stathelp.ts`가
 * 같은 상황에서 숫자만 바꿔 넣어 방향과 문턱을 확인한다.
 */
export type StatId = "fame" | "trust" | "teammate" | "condition";

/** 언제 쓰이는가 — 고교생에게 연봉 이야기를 "지금"이라고 하지 않는다 */
export type StatStage = "AM" | "PRO" | "END" | "ALL";

/** `big`은 재 보고 붙인다 — 컨디션 35 → 90이 시즌 WAR +0.1인데 "영향 큼"이라고 적을 뻔했다 */
export interface StatUse { icon: string; title: string; body: string; stage: StatStage; big?: boolean }
export interface StatHelp {
  name: string;
  lead: string;
  /** 학생에게는 다르게 말한다 */
  amLead?: string;
  uses: StatUse[];
  /** 흔히 오해하는, 상관없는 것 */
  not: string;
  up: string;
  down: string;
}

export const STAT_HELP: Record<StatId, StatHelp> = {
  fame: {
    name: "인지도",
    lead: "얼마나 알려진 선수인가. 돈과 선발에서 덕을 봅니다.",
    uses: [
      { icon: "📋", title: "드래프트", body: "높을수록 스카우트 평가가 올라 더 빨리 불립니다.", stage: "AM", big: true },
      { icon: "💰", title: "FA 몸값", body: "이름값이 계약 총액에 얹힙니다.", stage: "PRO", big: true },
      { icon: "🇰🇷", title: "대표팀 발탁", body: "성적이 비슷하면 알려진 선수가 뽑힙니다.", stage: "PRO", big: true },
      { icon: "✍️", title: "연봉 협상", body: "55보다 높으면 제시액이 조금 오르고, 낮으면 조금 깎입니다.", stage: "PRO" },
      { icon: "🌟", title: "올스타 · 이적", body: "올스타에 뽑힐 확률과 다른 구단의 관심이 조금 오릅니다.", stage: "PRO" },
      { icon: "📺", title: "광고와 구설수", body: "30부터 구설수, 35부터 광고 촬영이 생깁니다. 68을 넘으면 큰 광고 제안이 올 수 있습니다.", stage: "PRO" },
      { icon: "🎙️", title: "해설위원", body: "45 이상이어야 길이 열립니다.", stage: "END" },
    ],
    not: "경기 성적, 훈련 성장, 1군 보직, 명예의 전당 투표",
    up: "좋은 성적과 수상, 큰 무대의 승부처, 자신 있는 인터뷰",
    down: "부진한 시즌, 구설수. 해마다 지금 성적에 어울리는 값으로 조금씩 움직입니다.",
  },
  trust: {
    name: "구단 신뢰",
    lead: "구단이 나를 얼마나 믿는가. 55가 기준이고, 높으면 자리와 협상에서 앞섭니다.",
    amLead: "감독이 나를 얼마나 믿는가. 학생 때는 아직 쓰이는 곳이 없고, 쌓아 둔 만큼 프로 첫해로 이어집니다.",
    uses: [
      { icon: "⚾", title: "1군 입지", body: "신뢰가 높으면 같은 실력으로도 더 좋은 자리를 받습니다.", stage: "PRO", big: true },
      { icon: "🤝", title: "재협상", body: "버텼을 때 구단이 물러설 확률이 오릅니다.", stage: "PRO", big: true },
      { icon: "✍️", title: "연봉 제시액", body: "구단이 처음 내미는 금액이 조금 오릅니다.", stage: "PRO" },
      { icon: "🧳", title: "이적 신청", body: "반대로 움직입니다. 믿는 선수일수록 구단이 놓아주지 않습니다.", stage: "PRO", big: true },
      { icon: "🅲", title: "주장 제안", body: "55 이상인 베테랑에게 주장 자리를 맡아 달라고 할 수 있습니다.", stage: "PRO" },
      { icon: "🏢", title: "구단 프런트", body: "구단에서 일하는 길이 더 잘 풀립니다.", stage: "END" },
    ],
    not: "경기 성적, 훈련 성장, FA 몸값",
    up: "시즌 목표 달성, 좋은 성적과 수상, 승부처 성공, 팀을 앞세우는 각오",
    down: "목표 실패, 협상 결렬, 이적 무산. 감독이 바뀌거나 팀을 옮기면 기준 가까이로 돌아갑니다.",
  },
  teammate: {
    name: "동료 관계",
    lead: "라커룸에서의 사이. 55가 기준이고, 시즌을 시작하는 몸 상태로 나타납니다.",
    uses: [
      { icon: "🏕️", title: "캠프 뒤 컨디션", body: "사이가 좋으면 가벼운 몸으로 시즌을 시작합니다. 컨디션은 승부처와 경기 성적으로 이어집니다.", stage: "ALL" },
      { icon: "🎩", title: "감독 · 코치", body: "45 이상이어야 감독의 길이 열립니다. 코치 생활도 더 잘 풀립니다.", stage: "END", big: true },
    ],
    not: "연봉, 1군 보직, FA 몸값",
    up: "우승, 공을 동료에게 돌리는 인터뷰, 주장",
    down: "나를 앞세우는 인터뷰, 이적. 해마다 60 쪽으로 조금씩 돌아옵니다.",
  },
  condition: {
    name: "컨디션",
    lead: "지금의 몸 상태. 경기에 바로 나타나지만 폭은 크지 않습니다. 능력치가 훨씬 중요합니다.",
    uses: [
      { icon: "⚾", title: "경기 성적", body: "타자는 안타와 홈런, 투수는 탈삼진이 조금 달라집니다.", stage: "ALL" },
      { icon: "🎯", title: "승부처", body: "결정적인 장면의 성공 확률이 달라집니다.", stage: "ALL", big: true },
      { icon: "🏋️", title: "겨울 훈련", body: "몸이 가벼울수록 훈련이 잘 풀릴 확률이 오릅니다.", stage: "ALL" },
    ],
    not: "연봉, 드래프트 평가, 대표팀 발탁",
    up: "승부처 성공, 좋은 동료 관계",
    down: "지옥 훈련, 부상, 승부처 실패. 스프링캠프마다 보통 수준으로 되돌아옵니다.",
  },
};

/** 지금 쓰이는 것과 나중에 쓰일 것을 가른다 */
export function usesNow(id: StatId, now: "AM" | "PRO"): { now: StatUse[]; later: StatUse[] } {
  const all = STAT_HELP[id].uses;
  const on = (u: StatUse) => u.stage === "ALL" || u.stage === now;
  // 지나간 것(프로에게 드래프트)은 아예 뺀다
  return { now: all.filter(on), later: all.filter((u) => !on(u) && u.stage !== "AM") };
}
