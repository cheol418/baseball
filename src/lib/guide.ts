/**
 * 게임 가이드의 차례 — **여기 한 곳**이다.
 * 가이드 첫 장 · 앞뒤 이동 · 사이트맵이 함께 쓴다. 장을 늘리면 `app/guide/<slug>/page.tsx`를 만들고 여기에 적는다.
 */
export interface GuideDef { slug: string; title: string; desc: string }

export const GUIDES: GuideDef[] = [
  { slug: "player", title: "선수 만들기", desc: "능력치 읽는 법과 타자·투수 유형, 투구폼 고르기" },
  { slug: "season", title: "한 시즌 보내기", desc: "각오와 훈련, 승부처, 콜업과 말소, 가을야구까지" },
  { slug: "contract", title: "연봉과 이적", desc: "연봉 협상, FA 계약, 구단 신뢰와 이적 신청" },
  { slug: "career", title: "국가대표 · 병역 · 은퇴", desc: "국제대회와 병역 면제, 은퇴 뒤의 진로와 명예의 전당" },
  { slug: "teams", title: "열 구단과 구장", desc: "구단마다 다른 전력과 육성, 구장의 성격" },
];

export const guideHref = (slug: string) => `/guide/${slug}/`;
