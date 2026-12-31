import type { Metadata } from "next";
import { Block, Guide, Rows } from "@/components/guide";
import { HELL_LIMIT } from "@/lib/player";
import { ROUND_GAMES } from "@/lib/postseason";
import { RESOLVES } from "@/lib/resolve";
import { STAT_HELP } from "@/lib/stathelp";

export const metadata: Metadata = {
  title: "한 시즌 보내기 — 게임 가이드 | 야구는 9회말 2아웃부터",
  description: "스프링캠프의 각오와 훈련, 승부처, 월말 콜업과 말소, 가을야구 진출 방식까지 한 시즌의 흐름을 설명합니다.",
};

export default function Page() {
  return (
    <Guide slug="season" lead="한 해는 스프링캠프에서 시작해 가을야구로 끝납니다. 겨울에 무엇을 준비했는지가 봄부터 성적으로 나타납니다.">
      <Block title="올해의 각오">
        <p>캠프에 들어가면 한 해를 어떤 마음으로 치를지 고릅니다. 성적, 부상, 성장, 구단 신뢰에 한 해 내내 영향을 줍니다. 늘 옳은 답은 없습니다.</p>
        <Rows items={RESOLVES.map((r) => ({ name: r.name, desc: <>{r.desc}<br /><b className="text-[var(--ink)]">{r.trade}</b></> }))} />
        <p>어릴 때는 몸을 만들고, 전성기에는 타이틀을 노리고, 서른을 넘기면 무리하지 않는 식으로 나이에 맞춰 바꿔 보세요.</p>
      </Block>

      <Block title="훈련">
        <p>각오를 정하면 키울 능력을 고릅니다. 같은 훈련이라도 해마다 성과가 다르고, 컨디션이 좋을수록 잘 풀릴 확률이 오릅니다.</p>
        <p>지옥 훈련은 커리어에서 {HELL_LIMIT}번만 쓸 수 있습니다. 성공하면 크게 늘지만 실패하면 한 해를 버립니다. 멘탈과 내구성이 높고 나이가 어릴수록 성공하기 쉽습니다.</p>
      </Block>

      <Block title="콜업과 말소">
        <p>시즌은 한 달씩 진행됩니다. 월말마다 엔트리가 바뀌어서, 2군에서 잘하면 1군에 올라가고 1군에서 부진하면 내려갑니다. 실력이 비슷하면 구단 신뢰가 높은 쪽이 자리를 받습니다.</p>
      </Block>

      <Block title="승부처와 직접 승부">
        <p>만루나 끝내기 같은 장면에서는 어떻게 승부할지 고릅니다. 선택지마다 성공 확률이 적혀 있습니다. 내 능력치와 상대의 수준을 견준 값이라, 같은 실력이면 큰 무대일수록 어렵습니다. 확률이 높은 쪽은 안전하고, 낮은 쪽은 성공했을 때 더 많이 얻습니다.</p>
        <p>한 해에 한 번은 직접 치거나 던질 수 있습니다. 언제 쓸지도 선택입니다. 시즌 초에 써 버리면 가을의 결정적인 순간에는 쓸 수 없습니다.</p>
      </Block>

      <Block title="가을야구">
        <p>정규시즌 5위 안에 들면 가을야구에 나갑니다. 순위가 높을수록 치러야 할 시리즈가 적습니다. 1위는 한국시리즈에서 기다리고, 4위와 5위는 와일드카드부터 올라갑니다. 와일드카드에서 4위는 한 번만 이기면 되지만 5위는 두 번 다 이겨야 합니다.</p>
        <Rows items={Object.entries(ROUND_GAMES).map(([name, n]) => ({ name, desc: name === "와일드카드" ? "4위와 5위가 만납니다." : `먼저 ${Math.ceil(n / 2)}번 이기는 팀이 이깁니다.`, note: `최대 ${n}경기` }))} />
      </Block>

      <Block title="화면에 보이는 네 숫자">
        <p>능력치 말고도 선수의 처지를 나타내는 숫자가 있습니다.</p>
        <Rows items={Object.values(STAT_HELP).map((h) => ({ name: h.name, desc: <>{h.lead}<br />오를 때: {h.up}</> }))} />
      </Block>
    </Guide>
  );
}
