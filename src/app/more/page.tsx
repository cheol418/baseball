"use client";

/** 더보기 — 기록 옮기기와 게임 방법. 매번 볼 것이 아니라 홈에서 뺐다 */

import Link from "next/link";
import { BackupPanel } from "@/components/backup";
import { AccountPanel } from "@/components/cloud";
import { HomeNav } from "@/components/homenav";
import { SoundPanel } from "@/components/sound";
import { AppBar, Section } from "@/components/ui";
import { MILITARY_DEADLINE } from "@/lib/career";
import { CLOUD } from "@/lib/host";
import { IN_TOSS } from "@/lib/toss";

export default function MorePage() {
  return (
    <main className="screen">
      <AppBar title="더보기" back="/" />
      <div className="flex-1">
        {/* 타이틀의 로그인 단추가 여기로 온다 — 맨 위에 둔다 */}
        <AccountPanel />
        <Section eyebrow="Sound" title="소리">
          <SoundPanel />
        </Section>
        <Section eyebrow="Backup" title="기록 옮기기">
          <BackupPanel />
        </Section>
        <Section eyebrow="How to play" title="게임 방법">
        <ol className="card flex flex-col gap-2.5 px-4 py-4 text-[12.5px] leading-relaxed text-[var(--ink-2)]">
          <li><b className="text-[var(--ink)]">1. 선수 생성</b> — 이름·등번호·투타·포지션과 유형을 정하고, 세 명의 후보 중 하나를 고릅니다.</li>
          <li><b className="text-[var(--ink)]">2. 고교 시즌</b> — 마지막 고교 시즌 성적이 드래프트 순위를 좌우합니다.</li>
          <li><b className="text-[var(--ink)]">3. 진로 선택</b> — 바로 드래프트에 도전하거나, 대학에서 두 시즌 더 뛰고 재도전합니다.</li>
          <li><b className="text-[var(--ink)]">4. 시즌</b> — 스프링캠프(훈련) → 전반기 → 올스타 → 후반기 → 가을야구 순으로 한 해를 치릅니다. 월말마다 1군 콜업·2군 말소가 갈립니다.</li>
          <li><b className="text-[var(--ink)]">5. 스토브리그</b> — 연봉 협상을 직접 하고, 원하면 다른 구단에 이적을 신청합니다.</li>
          <li><b className="text-[var(--ink)]">6. 국가대표와 병역</b> — 아시안게임 금메달·올림픽 메달이면 병역이 면제됩니다. 상무는 지원해서 뽑혀야 가고, {MILITARY_DEADLINE}세까지 못 풀면 현역으로 18개월을 복무합니다.</li>
          <li><b className="text-[var(--ink)]">7. FA와 은퇴</b> — 1군 8시즌을 채우면 FA 자격을 얻습니다. 은퇴 후에는 진로를 고르고, 5년 뒤 명예의 전당 투표를 받습니다.</li>
        </ol>
        <Link href="/guide/" className="btn btn-primary mt-2.5 w-full py-3 text-[13.5px]">게임 가이드 자세히 보기</Link>
        <p className="mt-3 text-center text-[11px] text-[var(--ink-3)]">
          {IN_TOSS ? "모든 기록은 이 기기에만 저장됩니다." : CLOUD ? "기록은 이 브라우저에 저장되고, 로그인하면 보관함에도 저장됩니다." : "모든 기록은 브라우저에만 저장됩니다 (localStorage)."}
          <br />게임 속 그림은 AI로 만들었으며, 실존 인물·구단과 관계가 없습니다.
        </p>
        {/* 웹 이야기(호스팅·웹 광고)라 토스에서는 길을 두지 않는다 */}
        {!IN_TOSS && (
          <p className="mt-2 text-center text-[12px]">
            <Link href="/privacy/" className="inline-block px-3 py-2 font-bold text-[var(--ink-2)] underline underline-offset-2">개인정보처리방침</Link>
          </p>
        )}
        </Section>
      </div>
      <HomeNav current="more" />
    </main>
  );
}
