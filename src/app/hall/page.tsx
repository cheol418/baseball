"use client";

/** 명예의 전당 — 은퇴한 선수들. 점수순으로 줄을 세운다 */

import Link from "next/link";
import { Avatar, Banner } from "@/components/art";
import { HomeNav } from "@/components/homenav";
import { AppBar, Empty, Pill } from "@/components/ui";
import { farewellOf, SCHOOL_COLOR } from "@/lib/art";
import { computeHof } from "@/lib/career";
import { useGames } from "@/lib/storage";
import { teamById } from "@/lib/teams";

export default function HallPage() {
  const { games } = useGames();
  const retired = games
    .filter((g) => g.phase === "RETIRED")
    .sort((a, b) => (b.hofScore ?? 0) - (a.hofScore ?? 0));

  return (
    <main className="screen">
      <AppBar title="명예의 전당" back="/" right={<span className="num text-[13px] opacity-70">{retired.length}명</span>} />
      <Banner scene="scene-champion" color="#1c3f94" h={190} rounded={false}>
        <div className="text-[13px] font-extrabold">그라운드를 떠나도 이름은 남습니다</div>
      </Banner>
      <div className="flex-1 px-4 py-4">
        {retired.length === 0 ? (
          <Empty>은퇴한 선수가 없습니다.</Empty>
        ) : (
          <ul className="flex flex-col gap-2">
            {retired.map((g, i) => {
              const hof = computeHof(g);
              return (
                <li key={g.id}>
                  <Link href={`/play?id=${g.id}`} className="card flex items-center gap-3 px-3.5 py-3">
                    <span className="w-6 text-center text-[14px] font-black text-[var(--gold)]">
                      {i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : i + 1}
                    </span>
                    <Avatar name={farewellOf(g.player)} size={48}
                      color={teamById(g.seasons[g.seasons.length - 1]?.teamId ?? "")?.color ?? SCHOOL_COLOR} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[14px] font-extrabold">{g.player.name}</span>
                        <Pill tone="gold">{hof.tier}</Pill>
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-[var(--ink-3)]">
                        {hof.seasons}시즌 · WAR {hof.war} · 수상 {hof.awards}회
                        {hof.rings > 0 && ` · 우승 ${hof.rings}회`}
                      </div>
                    </div>
                    <span className="tabular text-[13px] font-black">{hof.score}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <HomeNav current="hall" />
    </main>
  );
}
