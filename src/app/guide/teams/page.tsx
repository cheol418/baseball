import type { Metadata } from "next";
import { Block, Guide, Rows } from "@/components/guide";
import { TEAMS } from "@/lib/teams";

export const metadata: Metadata = {
  title: "열 구단과 구장 — 게임 가이드 | 야구는 9회말 2아웃부터",
  description: "게임에 나오는 가상의 열 구단을 전력, 육성, 자금력으로 비교하고 홈런이 잘 나오는 구장과 투수에게 유리한 구장을 소개합니다.",
};

/** 구단을 한눈에 가르는 말. 수치는 `teams.ts`가 단일 소스다 */
const traits = (t: (typeof TEAMS)[number]) =>
  [t.power >= 74 && "강팀", t.youth >= 70 && "육성", t.money >= 78 && "자금력"].filter(Boolean).join(" · ") || "균형";

export default function Page() {
  return (
    <Guide slug="teams" lead="선수를 만들 때 희망 구단을 고릅니다. 드래프트에서 꼭 그 팀에 간다는 보장은 없지만, 어느 팀에서 시작하느냐에 따라 첫 몇 해가 달라집니다.">
      <Block title="어떤 팀이 나에게 맞을까">
        <p>강팀은 우승에 가깝지만 자리를 얻기 어렵습니다. 육성에 힘쓰는 팀은 1군 문턱이 조금 낮고, 희망 구단으로 골랐을 때 지명될 확률도 높습니다. 자금력이 있는 팀은 FA 때 큰 금액을 부르는 편입니다.</p>
        <p>처음이라면 육성 구단에서 자리를 잡고, FA로 강팀에 가는 길을 추천합니다.</p>
      </Block>

      <Block title="열 구단">
        <Rows items={TEAMS.map((t) => ({ name: t.name, note: traits(t), desc: <>{t.park.name}<br />{t.park.label}</> }))} />
        <p className="text-[12px] text-[var(--ink-3)]">시작할 때의 모습입니다. 해가 지나면 팀 전력은 바뀝니다. 구단과 구장은 모두 지어낸 것이며 실제 구단과 관계가 없습니다.</p>
      </Block>

      <Block title="구장이 기록에 주는 영향">
        <p>홈런이 잘 나오는 구장은 거포에게, 넓은 구장은 투수에게 반갑습니다. 다만 차이는 크지 않습니다. 가장 좁은 구장과 가장 넓은 구장을 견줘도 한 시즌 홈런이 두 개쯤 달라지는 정도입니다. 구장보다 내가 뛸 자리가 있는 팀을 먼저 보세요.</p>
      </Block>
    </Guide>
  );
}
