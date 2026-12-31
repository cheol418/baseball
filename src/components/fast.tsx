"use client";

import { KeyStats } from "@/components/stats";
import { useBack } from "@/components/toss";
import { canFast, LATE, type FastResult } from "@/lib/fast";
import { josa } from "@/lib/josa";
import type { GameState } from "@/lib/types";

/** 진행 바 아래의 한 줄 — 어느 단계에서나 같은 자리에 있어야 찾지 않는다 */
export function FastBar({ g, busy, onFast }: { g: GameState; busy: boolean; onFast: () => void }) {
  if (!canFast(g)) return null;
  return (
    <button onClick={onFast} disabled={busy}
      className="-mt-1 mb-3 flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-left disabled:opacity-50">
      <span className="text-[12.5px] font-extrabold text-[var(--brand-2)]">
        ⏩ {LATE.has(g.phase) ? "다음 봄까지 빠르게" : "올해 빠르게 넘기기"}
      </span>
      <span className="text-[10.5px] text-[var(--ink-3)]">큰일이 생기면 멈춥니다</span>
    </button>
  );
}

/** 넘긴 한 해를 한 장으로 — 무엇을 대신 골랐고 왜 멈췄는지 */
export function FastRecap({ r, busy, onAgain, onClose }: {
  r: FastResult; busy: boolean; onAgain: () => void; onClose: () => void;
}) {
  useBack(onClose);
  const { season, stop } = r;
  const level = season?.level === "KBO" ? "1군" : season?.level === "MINOR" ? "2군" : "";
  const again = r.state.phase === "SPRING_CAMP" && !r.state.notices?.length && canFast(r.state);
  return (
    <div className="fit fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-5 backdrop-blur-[2px]">
      <div className="pop max-h-[92dvh] w-full max-w-[420px] overflow-y-auto rounded-2xl bg-[var(--surface)] px-5 pb-5 pt-5 shadow-2xl">
        <div className="text-[9.5px] font-black uppercase tracking-[0.2em] text-[var(--ink-3)]">Fast Forward</div>
        <div className="mt-0.5 text-[20px] font-black">{r.winter ? `${r.year}년 겨울` : `${r.year} 시즌${season ? "" : " · 여기까지"}`}</div>
        {season && (
          <>
            <div className="mb-2 mt-0.5 text-[11.5px] font-semibold text-[var(--ink-3)]">
              {season.teamName} · {level} {season.role}{season.teamRank ? ` · 팀 ${season.teamRank}위${season.teamWL ? ` (${season.teamWL})` : ""}` : ""}
            </div>
            <KeyStats line={season.line} awards={season.awards} />
          </>
        )}
        {r.notes.length > 0 && (
          <ul className="mt-3 flex flex-col gap-1.5">
            {r.notes.map((n, i) => (
              <li key={i} className="flex items-start gap-2 rounded-lg bg-[var(--surface-2)] px-3 py-2 text-[12px] font-semibold">
                <span>{n.icon}</span><span className="min-w-0">{josa(n.text)}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 rounded-xl px-3.5 py-3" style={{ background: "color-mix(in srgb, var(--brand) 8%, transparent)" }}>
          <div className="text-[13.5px] font-black">{stop.icon} {josa(stop.title)}</div>
          <p className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--ink-2)]">{stop.body}</p>
        </div>
        <p className="mt-2 text-[10.5px] leading-relaxed text-[var(--ink-3)]">
          훈련·승부처·인터뷰·연봉은 대신 골랐습니다. 각오는 골라 둔 것을, 없으면 지난해 것을 씁니다.
        </p>
        {again ? (
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button onClick={onClose} disabled={busy} className="btn btn-ghost py-3 text-[13px]">직접 하기</button>
            <button onClick={onAgain} disabled={busy} className="btn btn-primary py-3 text-[13px]">⏩ 한 해 더</button>
          </div>
        ) : (
          <button onClick={onClose} className="btn btn-primary mt-4 w-full py-3 text-[14px]">이어서 하기</button>
        )}
      </div>
    </div>
  );
}
