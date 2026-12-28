import type { Metadata } from "next";
import Link from "next/link";
import { Block, Doc } from "@/components/guide";
import { GUIDES, guideHref } from "@/lib/guide";

export const metadata: Metadata = {
  title: "게임 가이드 — 야구는 9회말 2아웃부터",
  description: "고교 3학년부터 드래프트, 프로 시즌, FA, 은퇴까지. 야구선수 커리어 시뮬레이션을 처음 하는 분을 위한 안내입니다.",
};

export default function GuidePage() {
  return (
    <Doc title="게임 가이드" back="/more/">
      <p className="text-[14px] font-bold leading-relaxed">
        야구선수 한 명을 고교 3학년부터 은퇴까지 키우는 게임입니다. 경기는 능력치에 따라 자동으로 치러지고, 갈림길마다 무엇을 고를지는 직접 정합니다.
      </p>

      <Block title="어떻게 흘러가나요">
        <p>고교 마지막 시즌을 치르고 나면 바로 드래프트에 나갈지, 대학에서 두 시즌을 더 뛸지 고릅니다. 지명을 받으면 프로 생활이 시작됩니다.</p>
        <p>프로에서는 한 해가 스프링캠프, 전반기, 올스타 브레이크, 후반기, 가을야구 순으로 지나갑니다. 겨울에는 연봉을 협상하고, 필요하면 다른 구단으로 옮깁니다. 이렇게 해를 거듭하다 은퇴하면 통산 기록으로 평가를 받고, 명예의 전당 투표를 기다립니다.</p>
      </Block>

      <Block title="처음이라면 이것만">
        <ul className="card list-disc space-y-1.5 py-3 pl-8 pr-4 text-[12.5px]">
          <li>후보를 고를 때는 지금 능력치와 함께 앞으로 얼마나 더 자랄 수 있는지도 보세요.</li>
          <li>훈련은 내 유형이 잘하는 쪽을 먼저 키우면 자리를 잡기 쉽습니다.</li>
          <li>병역은 28세 전에 풀어야 합니다. 국제대회 메달이나 상무 지원을 미리 생각해 두세요.</li>
          <li>빠른 진행을 쓰면 별일 없는 해는 한 번에 넘어가고, 큰일이 생기면 그 자리에서 멈춥니다.</li>
        </ul>
      </Block>

      <Block title="차례">
        <ol className="flex flex-col gap-2">
          {GUIDES.map((g, i) => (
            <li key={g.slug}>
              <Link href={guideHref(g.slug)} className="card card-hover flex items-center gap-3 px-4 py-3">
                <span className="num text-[18px] font-bold text-[var(--danger)]">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-extrabold text-[var(--ink)]">{g.title}</span>
                  <span className="mt-0.5 block text-[12px] text-[var(--ink-2)]">{g.desc}</span>
                </span>
                <span aria-hidden className="text-[var(--ink-3)]">→</span>
              </Link>
            </li>
          ))}
        </ol>
      </Block>
    </Doc>
  );
}
