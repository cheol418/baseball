"use client";

import { Emblem } from "@/components/emblem";
import { Fold } from "@/components/ui";
import { PS_CUT } from "@/lib/postseason";
import { gapText, recordText, SEASON_GAMES, shownMonths, tableOf } from "@/lib/standings";
import { teamById } from "@/lib/teams";
import type { GameState } from "@/lib/types";

/** 정규시즌 순위표 — 5위 아래에 가을야구 선을 긋는다 */
export function StandingsFold({ g, open = false, tone }: { g: GameState; open?: boolean; tone?: "plain" | "card" }) {
  const st = g.standings;
  // 시즌 중인데 지난해 표가 남아 있으면(순위표가 없던 세이브) 띄우지 않는다
  if (!st || !g.contract || (g.phase === "ALL_STAR" && st.year !== g.year)) return null;
  const upto = shownMonths(st, g), rows = tableOf(st, upto), id = g.contract.teamId;
  const me = rows.find((r) => r.id === id);
  if (!me) return null;
  const played = me.w + me.l, done = played === SEASON_GAMES;
  return (
    <Fold open={open} tone={tone} title={`${st.year} ${done ? "정규시즌 순위" : "순위표"}`} count={`${teamById(id).short} ${me.rank}위`}>
      <table className="w-full table-fixed text-[12px]">
        <thead>
          <tr className="text-[10px] font-bold text-[var(--ink-3)]">
            <th className="w-[30px] pb-1.5 font-bold">순위</th>
            <th className="pb-1.5 pl-2 text-left font-bold">팀</th>
            <th className="w-[34px] pb-1.5 font-bold">승</th>
            <th className="w-[34px] pb-1.5 font-bold">패</th>
            <th className="w-[46px] pb-1.5 font-bold">승률</th>
            <th className="w-[42px] pb-1.5 font-bold">게임차</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const mine = r.id === id;
            return (
              <tr key={r.id} className="text-center"
                style={{
                  background: mine ? "var(--brand)" : undefined, color: mine ? "#fff" : undefined,
                  borderTop: i === PS_CUT ? "2px dashed var(--gold)" : i ? "1px solid var(--line)" : undefined,
                }}>
                <td className="num py-1.5 font-black">{r.rank}</td>
                <td className="py-1.5 pl-2 text-left font-bold">
                  <span className="flex items-center gap-1.5"><Emblem teamId={r.id} size={17} /><span className="truncate">{teamById(r.id).short}</span></span>
                </td>
                <td className="num py-1.5 font-bold">{r.w}</td>
                <td className="num py-1.5 font-bold">{r.l}</td>
                <td className="num py-1.5">{(r.w / played).toFixed(3).replace(/^0/, "")}</td>
                <td className="num py-1.5">{r.gb || "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] leading-relaxed text-[var(--ink-3)]">
        {done ? `${recordText(me)} · ${gapText(rows, id)}` : `${played}경기를 치렀습니다 · ${gapText(rows, id)}`}. 점선 위 다섯 팀이 가을야구에 갑니다.
      </p>
    </Fold>
  );
}
