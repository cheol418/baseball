import type { Metadata } from "next";
import { Block, Guide, Rows } from "@/components/guide";
import { HOF_CUT, HOF_DROP, HOF_MAX_BALLOTS, HOF_WAIT } from "@/lib/legacy";
import { ACTIVE_OPTIONS, SANGMU_OPTIONS } from "@/lib/military";
import { MILITARY_DEADLINE, SANGMU_MAX_TRIES, tournamentOf, VETERAN_AGE } from "@/lib/national";

export const metadata: Metadata = {
  title: "국가대표 · 병역 · 은퇴 — 게임 가이드 | 야구는 9회말 2아웃부터",
  description: "병역이 면제되는 국제대회와 상무 지원 조건, 나이에 따른 능력치 변화, 은퇴 뒤의 진로와 명예의 전당 투표를 설명합니다.",
};

/** 대회는 네 해마다 돌아온다 — 아시안게임부터 한 바퀴 */
const CYCLE = [2026, 2027, 2028, 2029];

export default function Page() {
  return (
    <Guide slug="career" lead="커리어의 길이는 실력만으로 정해지지 않습니다. 병역을 언제 푸는지, 몸을 어떻게 아끼는지에 따라 몇 해가 달라집니다.">
      <Block title="국제대회">
        <p>해마다 대회가 하나씩 열리고, 네 해가 지나면 다시 돌아옵니다. 성적이 좋고 인지도가 높을수록 대표팀에 뽑히기 쉽습니다. 직전 시즌을 2군에서 마쳤다면 뽑히지 않습니다. {VETERAN_AGE}세부터는 해마다 덜 뽑히지만, 지난 시즌에 타이틀을 땄다면 나이를 따지지 않습니다. 서른이 넘고 병역을 마쳤다면 대표팀에서 은퇴할 수도 있습니다.</p>
        <Rows items={CYCLE.map((y) => {
          const t = tournamentOf(y)!;
          return { name: t.name, desc: t.exemption ?? "병역 혜택은 없습니다.", note: `${t.month} · ${y}, ${y + 4}년…` };
        })} />
        <p>아시안게임은 병역을 마치지 않은 젊은 선수를 더 많이 데려갑니다. 병역을 메달로 풀 생각이라면 가장 가까운 길입니다.</p>
      </Block>

      <Block title="병역">
        <p>메달로 면제받지 못했다면 18개월을 복무합니다. 22세부터 {MILITARY_DEADLINE - 1}세까지 상무에 지원할 수 있고, 기회는 {SANGMU_MAX_TRIES}번입니다. {MILITARY_DEADLINE}세까지 풀지 못하면 현역으로 입대합니다.</p>
        <p>상무에서는 퓨처스리그 경기를 계속 뛰어 능력치가 조금 자랍니다. 현역은 경기를 쉬는 동안 기량이 떨어집니다. 어느 쪽이든 복무 기간을 어떻게 보낼지 고릅니다.</p>
        <h3 className="mt-1 text-[14px] font-extrabold text-[var(--ink)]">상무</h3>
        <Rows items={SANGMU_OPTIONS.map((o) => ({ name: o.name, desc: <>{o.desc}<br /><b className="text-[var(--ink)]">{o.trade}</b></> }))} />
        <h3 className="mt-1 text-[14px] font-extrabold text-[var(--ink)]">현역</h3>
        <Rows items={ACTIVE_OPTIONS.map((o) => ({ name: o.name, desc: <>{o.desc}<br /><b className="text-[var(--ink)]">{o.trade}</b></> }))} />
      </Block>

      <Block title="나이가 들면">
        <p>능력치마다 꺾이는 때가 다릅니다. 주력과 수비, 구속은 20대 중반에 정점을 찍고 내려옵니다. 컨택과 파워는 서른 무렵까지 버티고, 선구와 제구, 멘탈은 30대 중반 가까이까지 자랍니다.</p>
        <p>발이나 빠른 공으로 시작한 선수라면 20대 후반부터 선구나 제구를 함께 키워 두세요. 오래 뛰는 선수는 대개 그렇게 모습을 바꿉니다.</p>
      </Block>

      <Block title="은퇴와 두 번째 인생">
        <p>유니폼을 벗으면 다음 진로를 고릅니다. 스카우트나 야구 아카데미는 누구나 갈 수 있지만, 해설위원은 인지도가, 감독은 긴 1군 경력과 좋은 동료 관계가 있어야 길이 열립니다.</p>
      </Block>

      <Block title="명예의 전당">
        <p>은퇴하고 {HOF_WAIT}년이 지나면 투표가 시작됩니다. 득표율이 {HOF_CUT}%를 넘으면 헌액됩니다. 넘지 못해도 {HOF_MAX_BALLOTS}번까지 다시 도전할 수 있지만, {HOF_DROP}%에 못 미치면 그해로 후보 자격을 잃습니다.</p>
        <p>평가에는 통산 WAR이 가장 크게 들어가고 MVP와 타이틀, 우승, 국제대회 메달, 대기록이 더해집니다. 한 번 반짝한 선수보다 오래 잘한 선수가 유리합니다.</p>
        <p>한 선수의 이야기가 끝나도 도감은 남습니다. 다음 선수로 다른 유형과 포지션을 골라 빈칸을 채워 보세요.</p>
      </Block>
    </Guide>
  );
}
