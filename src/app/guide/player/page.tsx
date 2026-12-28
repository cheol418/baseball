import type { Metadata } from "next";
import { Block, Guide, Rows } from "@/components/guide";
import { ABILITY_LABEL, ABILITY_MAX, ARM_SLOTS, COMMON_KEYS, HITTER_KEYS, PITCHER_KEYS, STYLES } from "@/lib/player";

export const metadata: Metadata = {
  title: "선수 만들기 — 게임 가이드 | 야구는 9회말 2아웃부터",
  description: "컨택과 파워부터 구속과 제구까지 능력치가 하는 일, 타자와 투수 유형, 투구폼의 차이를 설명합니다.",
};

const ABOUT: Record<string, string> = {
  contact: "삼진을 줄이고 안타를 늘립니다. 타율의 바탕입니다.",
  power: "타구가 담장을 넘어갈 확률을 올립니다.",
  eye: "볼을 골라 볼넷으로 나갑니다. 서른이 넘어도 오래 버티는 능력입니다.",
  speed: "도루와 한 베이스 더 가는 주루를 맡습니다. 가장 먼저 꺾입니다.",
  defense: "수비로 막아낸 점수가 됩니다. 유격수나 중견수처럼 바쁜 자리일수록 중요합니다.",
  arm: "강한 송구로 수비를 돕습니다.",
  velocity: "빠른 공으로 삼진을 잡습니다. 나이가 들면 일찍 떨어집니다.",
  control: "볼넷을 줄입니다. 가장 늦게까지 남는 투수의 무기입니다.",
  movement: "공을 지저분하게 만들어 홈런을 덜 맞습니다.",
  breaking: "변화구로 헛스윙을 끌어냅니다.",
  stamina: "한 경기에 더 많은 이닝을 던집니다.",
  fielding: "투수 앞 타구를 처리합니다.",
  durability: "덜 다치게 합니다.",
  mental: "승부처와 힘든 훈련에서 버티는 힘입니다.",
};
const rows = (keys: string[]) => keys.map((k) => ({ name: ABILITY_LABEL[k], desc: ABOUT[k] }));
const styles = (kind: "HITTER" | "PITCHER") => STYLES.filter((s) => s.kind === kind).map((s) => ({ name: s.name, desc: `${s.desc}.` }));

export default function Page() {
  return (
    <Guide slug="player" lead="이름과 등번호, 투타, 포지션을 정하고 유형을 고르면 후보 세 명이 나옵니다. 그중 한 명이 앞으로 스무 해 가까이 함께할 선수입니다.">
      <Block title="능력치 읽는 법">
        <p>능력치는 {ABILITY_MAX}이 끝입니다. 막대에는 지금 값과 함께 앞으로 자랄 수 있는 폭이 보입니다. 지금 조금 낮아도 여지가 큰 선수가 나중에 앞설 수 있습니다.</p>
        <h3 className="mt-1 text-[14px] font-extrabold text-[var(--ink)]">타자</h3>
        <Rows items={rows(HITTER_KEYS)} />
        <h3 className="mt-1 text-[14px] font-extrabold text-[var(--ink)]">투수</h3>
        <Rows items={rows(PITCHER_KEYS)} />
        <h3 className="mt-1 text-[14px] font-extrabold text-[var(--ink)]">함께 쓰는 능력</h3>
        <Rows items={rows(COMMON_KEYS)} />
      </Block>

      <Block title="타자 유형">
        <p>유형은 처음 능력치가 어디에 몰리는지를 정합니다. 평생 굳는 것은 아니어서, 다른 쪽을 꾸준히 훈련하면 유형도 바뀝니다.</p>
        <Rows items={styles("HITTER")} />
      </Block>

      <Block title="투수 유형">
        <Rows items={styles("PITCHER")} />
      </Block>

      <Block title="투구폼">
        <p>투수는 팔 각도도 고릅니다. 어느 폼이 더 센 것이 아니라 성격이 다릅니다. 위에서 던질수록 삼진이 늘고, 아래로 내려갈수록 삼진은 줄지만 홈런을 덜 맞습니다.</p>
        <Rows items={ARM_SLOTS.map((a) => ({ name: a.name, desc: a.desc }))} />
        <p>사이드암과 언더핸드는 같은 손 타자에게 강하고 반대 손 타자에게 약합니다. 상대를 가려서 나오는 불펜과 마무리에게는 장점이 되고, 모두를 상대하는 선발에게는 부담이 됩니다.</p>
      </Block>

      <Block title="왼손과 오른손">
        <p>리그에는 오른손 투수가 많아서 왼손 타자와 양손 타자가 조금 유리합니다. 처음이라 고민된다면 좌타나 스위치 타자로 시작해 보세요.</p>
      </Block>
    </Guide>
  );
}
