"use client";

import { useEffect } from "react";
import { useBack } from "@/components/toss";
import { injuryRisk, riskWord } from "@/lib/injury";
import { STAT_HELP, usesNow, type StatId, type StatUse } from "@/lib/stathelp";
import type { Player } from "@/lib/types";

/** 설명을 여는 이름 — 숫자 넷과 부상 */
export type HelpId = StatId | "injury";

/** 설명 창의 틀. 페이지 최상위에서 그린다 (`.stage` 안의 fixed는 탭 바에 깔린다) */
function Sheet({ name, right, children, onClose }: {
  name: string; right: React.ReactNode; children: React.ReactNode; onClose: () => void;
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  useBack(onClose);
  return (
    <div className="fit fixed inset-0 z-[60] flex items-center justify-center bg-black/55 px-5 backdrop-blur-[2px]" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`${name} 설명`} onClick={(e) => e.stopPropagation()}
        className="pop flex max-h-[88dvh] w-full max-w-[420px] flex-col rounded-2xl bg-[var(--surface)] shadow-2xl">
        <div className="flex shrink-0 items-baseline justify-between px-5 pt-5">
          <h2 className="text-[19px] font-black">{name}</h2>
          <span className="num text-[26px] font-black leading-none text-[var(--brand-2)]">{right}</span>
        </div>
        <div className="min-h-0 overflow-y-auto px-5 pb-1">
          {children}
        </div>
        <div className="shrink-0 px-5 pb-4 pt-3">
          <button autoFocus onClick={onClose} className="btn btn-primary w-full py-2.5 text-[13px]">닫기</button>
        </div>
      </div>
    </div>
  );
}

/** 숫자를 누르면 뜨는 설명 */
export function StatHelpSheet({ id, value, pro, onClose }: {
  id: StatId; value: number; pro: boolean; onClose: () => void;
}) {
  const h = STAT_HELP[id];
  const name = id === "trust" && !pro ? "감독 신뢰" : h.name;
  const { now, later } = usesNow(id, pro ? "PRO" : "AM");
  return (
    <Sheet name={name} right={Math.round(value)} onClose={onClose}>
      <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--ink-2)]">{(!pro && h.amLead) || h.lead}</p>
      {now.length > 0 && <Uses title="지금 쓰이는 곳" list={now} />}
      {later.length > 0 && <Uses title={pro ? "은퇴한 뒤" : "프로에 가면"} list={pro ? later : later.filter((u) => u.stage === "PRO")} dim />}
      <dl className="mt-3 flex flex-col gap-1.5 rounded-xl bg-[var(--surface-2)] px-3.5 py-3 text-[11.5px] leading-relaxed">
        <Line k="올라갈 때" v={h.up} />
        <Line k="내려갈 때" v={h.down} />
        <Line k="상관없는 것" v={h.not} />
      </dl>
    </Sheet>
  );
}

/** 부상은 왜 생기는가 — 확률은 엔진이 쓰는 식(`injuryRisk`) 그대로다 */
export function InjuryHelpSheet({ p, resolveId, perks, pro, onClose }: {
  p: Player; resolveId?: string | null; perks?: string[]; pro: boolean; onClose: () => void;
}) {
  const r = injuryRisk(p, pro ? resolveId : null, pro ? perks : []);
  return (
    <Sheet name="부상 위험" right={<>{Math.round(r.chance * 100)}%</>} onClose={onClose}>
      <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--ink-2)]">
        지금 몸으로 한 시즌에 다칠 확률입니다. <b>{riskWord(r.chance, true)} 편</b>입니다. 절반 넘게는 열 경기 안팎 쉬는 가벼운 부상입니다.
      </p>
      <section className="mt-3">
        <h3 className="text-[11px] font-black text-[var(--ink-3)]">내 위험을 움직인 것</h3>
        <ul className="mt-1.5 flex flex-col gap-1 text-[12.5px]">
          <li className="flex justify-between"><span>누구나 갖는 위험</span><span className="num font-black">30%</span></li>
          {r.factors.map((f) => (
            <li key={f.label} className="flex justify-between gap-3">
              <span className="min-w-0">{f.label}</span>
              <span className="num shrink-0 font-black" style={{ color: f.pts > 0 ? "var(--danger)" : "var(--brand-2)" }}>
                {f.pts > 0 ? "+" : "−"}{Math.abs(f.pts)}%p
              </span>
            </li>
          ))}
        </ul>
      </section>
      <Uses title="부상이 생기는 때" list={pro ? INJURY_WAYS : INJURY_WAYS.slice(0, 1)} />
      <dl className="mt-3 flex flex-col gap-1.5 rounded-xl bg-[var(--surface-2)] px-3.5 py-3 text-[11.5px] leading-relaxed">
        <Line k="줄이려면" v={pro ? "내구성을 올리는 훈련, «무리하지 않는다»나 «몸을 만든다» 각오" : "내구성을 올리는 훈련"} />
        <Line k="커질 때" v={pro ? "«타이틀에 도전한다» 각오, 만 33세와 36세, 심각한 부상 뒤 내구성이 깎였을 때" : "내구성이 낮을 때"} />
        <Line k="다치면" v={pro ? "그 기간 경기에 못 나섭니다. 크게 다친 채 개막을 맞으면 2군에서 재활하고, 나으면 다시 올라옵니다." : "리그 경기를 쉽니다. 전국대회는 참고 나갑니다."} />
      </dl>
    </Sheet>
  );
}

const INJURY_WAYS: StatUse[] = [
  { icon: "⚾", title: "시즌 중", body: "경기를 뛰다 다칩니다. 위에 적은 확률입니다.", stage: "ALL" },
  { icon: "🏕️", title: "스프링캠프", body: "훈련을 하다 다치면 개막을 재활로 맞습니다. 드물지만 지옥 훈련은 두 배 넘게 위험합니다.", stage: "PRO" },
  { icon: "🩹", title: "지난해 부상", body: "재활 계획에서 완전히 회복하는 쪽을 고르면 개막 뒤 한두 달을 쉽니다.", stage: "PRO" },
];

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
