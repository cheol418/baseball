"use client";

import { useEffect } from "react";
import { useBack } from "@/components/toss";
import { STAT_HELP, usesNow, type StatId, type StatUse } from "@/lib/stathelp";

/** 숫자를 누르면 뜨는 설명. 페이지 최상위에서 그린다 (`.stage` 안의 fixed는 탭 바에 깔린다) */
export function StatHelpSheet({ id, value, pro, onClose }: {
  id: StatId; value: number; pro: boolean; onClose: () => void;
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  useBack(onClose);
  const h = STAT_HELP[id];
  const name = id === "trust" && !pro ? "감독 신뢰" : h.name;
  const { now, later } = usesNow(id, pro ? "PRO" : "AM");
  return (
    <div className="fit fixed inset-0 z-[60] flex items-center justify-center bg-black/55 px-5 backdrop-blur-[2px]" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`${name} 설명`} onClick={(e) => e.stopPropagation()}
        className="pop flex max-h-[88dvh] w-full max-w-[420px] flex-col rounded-2xl bg-[var(--surface)] shadow-2xl">
        <div className="flex shrink-0 items-baseline justify-between px-5 pt-5">
          <h2 className="text-[19px] font-black">{name}</h2>
          <span className="num text-[26px] font-black leading-none text-[var(--brand-2)]">{Math.round(value)}</span>
        </div>
        <div className="min-h-0 overflow-y-auto px-5 pb-1">
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--ink-2)]">{(!pro && h.amLead) || h.lead}</p>
          {now.length > 0 && <Uses title="지금 쓰이는 곳" list={now} />}
          {later.length > 0 && <Uses title={pro ? "은퇴한 뒤" : "프로에 가면"} list={pro ? later : later.filter((u) => u.stage === "PRO")} dim />}
          <dl className="mt-3 flex flex-col gap-1.5 rounded-xl bg-[var(--surface-2)] px-3.5 py-3 text-[11.5px] leading-relaxed">
            <Line k="올라갈 때" v={h.up} />
            <Line k="내려갈 때" v={h.down} />
            <Line k="상관없는 것" v={h.not} />
          </dl>
        </div>
        <div className="shrink-0 px-5 pb-4 pt-3">
          <button autoFocus onClick={onClose} className="btn btn-primary w-full py-2.5 text-[13px]">닫기</button>
        </div>
      </div>
    </div>
  );
}

function Uses({ title, list, dim }: { title: string; list: StatUse[]; dim?: boolean }) {
  return (
    <section className="mt-3">
      <h3 className="text-[11px] font-black text-[var(--ink-3)]">{title}</h3>
      <ul className={`mt-1.5 flex flex-col gap-2 ${dim ? "opacity-70" : ""}`}>
        {list.map((u) => (
          <li key={u.title} className="flex gap-2.5">
            <span aria-hidden className="w-5 shrink-0 text-center text-[15px] leading-[1.3]">{u.icon}</span>
            <div className="min-w-0 flex-1 leading-snug">
              <span className="text-[12.5px] font-extrabold">{u.title}</span>
              {u.big && !dim && <span className="ml-1.5 rounded bg-[var(--gold)] px-1 py-[1px] text-[9.5px] font-black text-white">영향 큼</span>}
              <div className="mt-0.5 text-[11.5px] text-[var(--ink-2)]">{u.body}</div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Line({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-2.5">
      <dt className="w-[58px] shrink-0 font-bold text-[var(--ink-3)]">{k}</dt>
      <dd className="min-w-0 flex-1 text-[var(--ink-2)]">{v}</dd>
    </div>
  );
}
