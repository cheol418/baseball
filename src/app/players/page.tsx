"use client";

/** 선수단 — 지금 키우는 선수들 */

import Link from "next/link";
import { Avatar, faceOf } from "@/components/art";
import { Emblem } from "@/components/emblem";
import { HomeNav } from "@/components/homenav";
import { AppBar, Empty, Pill } from "@/components/ui";
import { ask } from "@/lib/toss";
import { SCHOOL_COLOR } from "@/lib/art";
import { PHASE_LABEL } from "@/lib/phases";
import { gradeOf, overall, POSITION_LABEL } from "@/lib/player";
import { deleteGame, useGames } from "@/lib/storage";
import { teamById } from "@/lib/teams";

export default function PlayersPage() {
  const { games, hydrated } = useGames();
  const active = games.filter((g) => g.phase !== "RETIRED")
    .sort((a, b) => (b.savedAt ?? b.createdAt) - (a.savedAt ?? a.createdAt));

  const remove = async (id: string) => {
    if (!await ask("이 선수 기록을 삭제할까요? 되돌릴 수 없습니다.", "삭제")) return;
    deleteGame(id);
  };

  return (
    <main className="screen">
      <AppBar title="선수단" back="/" right={hydrated && <span className="num text-[13px] opacity-70">{active.length}명</span>} />
      <div className="flex-1 px-4 py-4">
        {!hydrated ? (
          <Empty>불러오는 중…</Empty>
        ) : active.length === 0 ? (
          <Empty>아직 키우는 선수가 없습니다.<br />새 인생을 시작해보세요.</Empty>
        ) : (
          <ul className="flex flex-col gap-2">
            {active.map((g) => {
              const team = g.contract ? teamById(g.contract.teamId) : null;
              const ovr = overall(g.player);
              return (
                <li key={g.id} className="card flex items-center gap-3 px-3.5 py-3">
                  <div className="relative shrink-0">
                    <Avatar name={faceOf(g.player)} color={team?.color ?? SCHOOL_COLOR} size={54} />
                    {team && (
                      <span className="absolute -bottom-1 -right-1 rounded-full bg-[var(--surface)] p-[1.5px]">
                        <Emblem teamId={team.id} size={17} />
                      </span>
                    )}
                  </div>
                  <Link href={`/play?id=${g.id}`} className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[14px] font-extrabold">{g.player.name}</span>
                      <Pill tone="brand">{gradeOf(ovr)} · {ovr}</Pill>
                    </div>
                    <div className="mt-0.5 truncate text-[11.5px] text-[var(--ink-3)]">
                      {g.year}년 · {g.player.age}세 · {POSITION_LABEL[g.player.position]} ·{" "}
                      {team?.short ?? "아마추어"} · {PHASE_LABEL[g.phase] ?? g.phase}
                    </div>
                  </Link>
                  <button onClick={() => remove(g.id)} aria-label="삭제"
                    className="shrink-0 rounded-lg px-2 py-1 text-[11px] text-[var(--ink-3)] hover:text-[var(--danger)]">
                    삭제
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <Link href="/create" className="btn btn-primary mt-3 flex w-full py-3.5 text-[14px]">⚾ 새로운 인생 시작</Link>
      </div>
      <HomeNav current="players" />
    </main>
  );
}
