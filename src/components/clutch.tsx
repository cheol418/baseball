"use client";

import { Fragment, useState } from "react";
import { Art, Figure, SceneArt } from "@/components/art";
import { BaseState } from "@/components/bases";
import { DuelOverlay, useDuelArt } from "@/components/duel";
import { bodyOf, figureOf, sceneOf, type ArtName } from "@/lib/art";
import { situationOf, type Clutch, type ClutchOutcome, type ClutchResult } from "@/lib/clutch";
import type { DuelEnd } from "@/lib/duel";
import { readDuel } from "@/lib/duelkeep";
import { useBgm, useSfxOnce } from "@/lib/sound";
import type { Player } from "@/lib/types";

/** 승부처에 설 사람과 무대 */
export interface ClutchArt { p: Player; color: string; bg: ArtName }

/**
 * 타석(마운드) 뒤에서 본 장면.
 * 글로만 "9회말 2사 만루"라고 하면 표를 고르는 일이 된다 — 상대가 눈앞에 서 있어야 한다.
 */
function DuelStage({ art, clutch }: { art: ClutchArt; clutch: Clutch }) {
  const pit = art.p.kind === "PITCHER";
  const body = bodyOf(art.p);
  // 뒷모습은 한 벌뿐이라 체형은 폭으로만 살린다
  const sx = body === "heavy" ? 1.14 : body === "slim" ? 0.93 : 1;
  const at = (x: number, bottom: number): React.CSSProperties => ({ position: "absolute", left: `${x}%`, bottom });
  return (
    <div className="relative mb-3 h-[226px] overflow-hidden rounded-xl">
      <Art name={art.bg} y={pit ? 0.42 : 0.6} eager style={{ position: "absolute", inset: 0 }} />
      {pit ? (
        <>
          <Figure name="opp-umpire" h={78} style={at(30, 92)} />
          <Figure name="opp-catcher" h={52} style={at(31, 84)} />
          <Figure name="opp-batter" h={96} className="art-shadow" style={at(12, 78)} />
          <Figure name="back-set" color={art.color} h={262} className="art-shadow" style={{ ...at(54, -58), transform: `scaleX(${sx})` }} />
        </>
      ) : (
        <>
          <Figure name="opp-pitcher" h={92} className="art-shadow" style={at(56, 92)} />
          <Figure name="back-stance" color={art.color} h={236} className="art-shadow" style={{ ...at(6, -34), transform: `scaleX(${sx})` }} />
        </>
      )}
      <div className="absolute inset-x-0 top-0 px-3 pb-6 pt-2.5" style={{ background: "linear-gradient(rgba(4,12,24,.72), transparent)" }}>
        <div className="text-[10px] font-black uppercase tracking-[0.2em] opacity-75">
          Clutch · {clutch.monthLabel}{clutch.opponent ? ` · vs ${clutch.opponent}` : ""}
        </div>
        <div className="text-[12px] font-bold">{clutch.eyebrow}</div>
        {/* 결과가 주자를 말하므로 고르기 전에 보여야 한다 */}
        <div className="mt-1"><BaseState at={situationOf(clutch)} /></div>
      </div>
    </div>
  );
}

/** 성공 확률 눈금 — 숫자만 있으면 넷을 견주는 데 품이 든다 */
function OddsRing({ odds }: { odds: number }) {
  const pct = Math.round(odds * 100);
  const tone = pct >= 55 ? "#8cc79a" : pct >= 38 ? "#e3c07a" : "#dba498";
  return (
    <span className="relative flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full"
      aria-label={`성공 ${pct}%`}
      style={{ background: `conic-gradient(${tone} ${pct}%, rgba(255,255,255,.14) 0)` }}>
      <span className="num flex h-[33px] w-[33px] items-center justify-center rounded-full bg-[#0b1a2d] text-[12px] font-bold">
        {pct}<span className="text-[8px] opacity-70">%</span>
      </span>
    </span>
  );
}

/**
 * 승부처 선택 카드.
 *
 * 반기를 시작할 때 고르고, 무엇이 나왔는지는 중계가 그 달에 닿아야 안다.
 * 버튼 하나 누르고 지켜보기만 하던 자리에 판단을 하나 끼워 넣는다.
 */
/**
 * 이 확률에 무엇이 얹혔는지 그대로 적는다.
 *
 * 표기 확률에 이미 더해져 있으므로(`withPerks`), 여기서는 **근거만** 보여준다.
 * 안 그러면 "왜 44%지?"가 되어, 애써 얻은 능력이 안 보인다.
 */
function PerkRow({ perks, dark }: { perks: { name: string; icon: string; delta: number }[]; dark?: boolean }) {
  const total = perks[0]?.delta ?? 0;   // 상한을 적용한 실제 합계
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1">
      {perks.map((p) => (
        <span key={p.name}
          className={`rounded-full px-1.5 py-[1px] text-[9px] font-black ${
            dark ? "bg-white/15" : "bg-[var(--gold)]/15 text-[var(--gold)]"}`}>
          {p.icon} {p.name}
        </span>
      ))}
      <span className={`tabular text-[9px] font-black ${
        total >= 0 ? (dark ? "text-[#8ef0b0]" : "text-[var(--brand-2)]") : "text-[var(--danger)]"}`}>
        {total >= 0 ? "+" : "−"}{Math.abs(Math.round(total * 100))}%p
      </span>
    </span>
  );
}

/**
 * 확정 버튼 — 고른 선택지 바로 아래에 붙는다.
 * 맨 밑에 두면 작은 폰에서는 고르고 나서 한 화면을 더 내려가야 했다 (실제로 겪음).
 */
function Decide({ dark, busy, onClick }: { dark?: boolean; busy: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} disabled={busy}
      className={dark
        ? "w-full rounded-xl bg-white/90 py-2.5 text-[13px] font-extrabold text-[#0e2a4d] transition hover:bg-white disabled:opacity-40"
        : "btn btn-primary w-full py-3 text-[14px]"}>
      이대로 승부한다 ⚾
    </button>
  );
}

export function ClutchCard({ clutch, onPick, busy, dark = false, art, foe = null, keep }: {
  clutch: Clutch; onPick: (id: string, hand?: DuelEnd, deg?: number) => void; busy: boolean; art: ClutchArt;
  /** 직접 치를 수 있으면 상대의 수준, 올해 이미 썼으면 null */
  foe?: number | null;
  /** 직접 승부의 진행을 적어 두는 이름 (`duelKey`) */
  keep: string;
  /** 중계 화면(어두운 배경) 안에서 쓰는가 */
  dark?: boolean;
}) {
  const [sel, setSel] = useState<string | null>(null);
  // 치르다 만 승부가 있으면 바로 거기서 잇는다
  const [duel, setDuel] = useState(() => foe !== null && !!readDuel(keep));
  useDuelArt(art.p, foe !== null);
  /** 버튼 대신 내 손으로 — 한 해에 한 번이라 어디에 쓸지가 선택이 된다 */
  const mine = foe !== null && (
    <>
      <button type="button" onClick={() => setDuel(true)} disabled={busy}
        className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[#0b1a2d] disabled:opacity-50"
        style={{ background: "linear-gradient(180deg, #ffe08a, #ffc93a)", boxShadow: "0 3px 0 rgba(0,0,0,.35)" }}>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-black">{art.p.kind === "PITCHER" ? "직접 던진다" : "직접 친다"}</span>
          <span className="mt-0.5 block text-[11px] font-bold opacity-75">
            {art.p.kind === "PITCHER" ? "이 타자를 내 손으로 잡는다" : "이 타석을 내 손으로 친다"}
          </span>
        </span>
        <span className="shrink-0 rounded-full bg-[#0b1a2d] px-2.5 py-1 text-[10.5px] font-black text-[#ffd34d]">올해 한 번</span>
      </button>
      {duel && <DuelOverlay clutch={clutch} keep={keep} foe={foe} p={art.p} color={art.color} bg={art.bg} onQuit={() => setDuel(false)}
        onEnd={(e, deg) => { setDuel(false); onPick(clutch.options[0].id, e, deg); }} />}
    </>
  );
  // 고르는 동안 심장 소리만 남는다
  useBgm("clutch", 2);
  if (dark) {
    return (
      <div className="pop">
        <DuelStage art={art} clutch={clutch} />
        {/* 고르자마자 터져야 하는 그림이라 미리 받아 둔다 */}
        <span aria-hidden className="absolute h-0 w-0 overflow-hidden">
          <Art name={sceneOf(art.p.kind === "PITCHER" ? "cut-pitch" : "cut-hit", art.p)} color={art.color} eager />
          <Art name={figureOf(art.p, "joy")} color={art.color} eager />
          <Art name={figureOf(art.p, "down")} color={art.color} eager />
        </span>
        <div className="text-[22px] font-black leading-tight">{clutch.title}</div>
        <p className="mt-1.5 text-[12.5px] leading-relaxed opacity-85">{clutch.body}</p>

        {mine && <div className="mt-3">{mine}</div>}
        <div className="mt-3 flex flex-col gap-1.5">
          {clutch.options.map((o) => {
            const on = sel === o.id;
            return (
              <Fragment key={o.id}>
              <button
                onClick={() => setSel(o.id)}
                disabled={busy}
                className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition disabled:opacity-50 ${
                  on ? "bg-white/25 ring-1 ring-white/70" : "bg-black/30 hover:bg-black/20"
                }`}
              >
                <OddsRing odds={o.odds} />
                <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="text-[13px] font-extrabold">{o.label}</span>
                  <span className="ml-auto text-[9px] font-bold opacity-60">{o.leans}</span>
                </span>
                <span className="mt-0.5 block text-[10.5px] leading-relaxed opacity-70">{o.desc}</span>
                {!!o.perks?.length && <PerkRow perks={o.perks} dark />}
                </span>
              </button>
              {on && <Decide dark busy={busy} onClick={() => onPick(o.id)} />}
              </Fragment>
            );
          })}
        </div>
      </div>
    );
  }
  return (
    <div className="card mb-3 overflow-hidden">
      <div className="bg-[var(--brand)] px-4 py-3 text-white">
        <div className="text-[9.5px] font-black uppercase tracking-[0.18em] opacity-70">
          Clutch · {clutch.monthLabel}{clutch.opponent ? ` · vs ${clutch.opponent}` : ""}
        </div>
        <div className="mt-1 text-[11px] font-bold opacity-85">{clutch.eyebrow}</div>
        <div className="my-1"><BaseState at={situationOf(clutch)} /></div>
        <div className="text-[18px] font-black">{clutch.title}</div>
        <p className="mt-1 text-[11.5px] leading-relaxed opacity-80">{clutch.body}</p>
      </div>

      <div className="px-3.5 py-3">
        {mine && <div className="mb-3">{mine}</div>}
        <div className="eyebrow mb-2">어떻게 승부할 것인가</div>
        <div className="flex flex-col gap-2">
          {clutch.options.map((o) => {
            const on = sel === o.id;
            return (
              <Fragment key={o.id}>
              <button
                onClick={() => setSel(o.id)}
                disabled={busy}
                className={`rounded-xl border px-3.5 py-2.5 text-left transition disabled:opacity-50 ${
                  on ? "border-[var(--brand)] bg-[var(--brand)]/6" : "border-[var(--line)] hover:border-[var(--brand-2)]"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <span className="text-[13px] font-extrabold">{o.label}</span>
                  <span className="tabular rounded-full bg-[var(--surface-2)] px-1.5 py-[1px] text-[10px] font-black text-[var(--ink-3)]">
                    성공 {Math.round(o.odds * 100)}%
                  </span>
                  <span className="ml-auto text-[9.5px] font-bold text-[var(--ink-3)]">{o.leans}</span>
                </span>
                <span className="mt-0.5 block text-[11px] leading-relaxed text-[var(--ink-3)]">{o.desc}</span>
                {!!o.perks?.length && <PerkRow perks={o.perks} />}
              </button>
              {on && <Decide busy={busy} onClick={() => onPick(o.id)} />}
              </Fragment>
            );
          })}
        </div>
        <p className="mt-2 text-[10.5px] leading-relaxed text-[var(--ink-3)]">
          결과는 {clutch.monthLabel} 중계에서 공개됩니다. 기록에 그대로 반영됩니다.
        </p>
      </div>
    </div>
  );
}

/**
 * 뽑기 결과 공개.
 *
 * 나온 것만 보여주면 주사위가 굴러갔다는 게 느껴지지 않는다.
 * **나오지 않은 결과까지 함께** 흐리게 깔아두면 무엇을 피했는지가 보인다.
 */
export function DrawReveal({ pool, hit, title }: {
  pool: ClutchOutcome[]; hit: string; title?: string;
}) {
  return (
    <div className="rounded-xl bg-black/25 p-2.5">
      <div className="mb-1.5 text-[9px] font-black uppercase tracking-[0.18em] opacity-55">
        {title ?? "Draw Complete"}
      </div>
      <div className="flex flex-col gap-1">
        {pool.map((o) => {
          const on = o.id === hit;
          return (
            <div
              key={o.id}
              className={`rounded-lg px-2.5 py-1.5 transition ${on ? "bg-white/18" : "opacity-35"}`}
            >
              <div className={`text-[12px] font-extrabold ${on ? "" : "line-through decoration-white/30"}`}>
                {o.title}
              </div>
              {on && <div className="mt-0.5 text-[11px] leading-relaxed opacity-85">{o.body}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** 중계 안에서 승부처 결과를 펼친다 */
export function ClutchReveal({ r, art }: { r: ClutchResult; art: ClutchArt }) {
  const tone = r.success ? "#ffd98a" : "#f0b8aa";
  const pitcher = art.p.kind === "PITCHER";
  const homer = r.success && !pitcher && r.outcome.title.includes("홈런");
  // 그림이 치고 지나간 다음에 관중이 반응한다. 삼진은 방망이가 아니라 미트가 운다
  const k = /삼진|헛스윙|루킹/.test(r.outcome.title);
  useSfxOnce(`${art.p.name}|${r.monthLabel}|${r.optionLabel}|${r.outcome.id}|${r.outcome.body}`, () => [
    [homer ? "homer" : pitcher === r.success || (!pitcher && k) ? "mitt" : r.success || pitcher ? "crack" : "dull", 0.12],
    [homer ? "roar" : r.success ? "cheer" : "groan", homer ? 0.7 : 0.85],
  ]);
  // 공을 맞히지 못한 타석에 방망이가 공을 때리는 그림이 먼저 스치면 안 된다 (실제로 겪음)
  const cut = pitcher || !(k || r.outcome.title.includes("볼넷"));
  const late = cut ? "after-cut" : "";
  return (
    <div id="clutch-reveal" className="scroll-mt-[76px]">
      <div className="relative h-[390px] overflow-hidden rounded-xl">
        <Art name={art.bg} y={0.42} eager style={{
          position: "absolute", inset: 0, filter: r.success ? "brightness(.9)" : "brightness(.42) saturate(.5)",
        }} />
        <Figure name={figureOf(art.p, r.success ? "joy" : "down", homer)} color={art.color} h={400} className={`${late} art-shadow`}
          style={{ position: "absolute", inset: "14px 0 auto", margin: "0 auto" }} />
        <div className={`${late} absolute inset-x-0 bottom-0 px-4 pb-3.5 pt-16 text-center`}
          style={{ background: "linear-gradient(transparent, rgba(4,12,24,.92) 58%)" }}>
          <div className="text-[11.5px] font-bold opacity-80">{r.monthLabel} · {r.optionLabel}</div>
          <div className="text-[29px] font-black leading-tight" style={{ color: tone, textShadow: "0 3px 14px rgba(0,0,0,.7)" }}>
            {r.outcome.title}
          </div>
        </div>
        {cut && (
          <span aria-hidden className="cut absolute inset-0 overflow-hidden">
            <SceneArt name={sceneOf(pitcher ? "cut-pitch" : "cut-hit", art.p)} color={art.color} h="390px" />
          </span>
        )}
      </div>
      <div className={late}>
        <p className="mt-2.5 text-[12.5px] leading-relaxed opacity-90">{r.outcome.body}</p>
        {/* 직접 치른 승부에는 나오지 않은 결과라는 것이 없다 */}
        {r.pool.length > 1 && (
          <div className="mt-3">
            <DrawReveal pool={r.pool} hit={r.outcome.id} />
          </div>
        )}
      </div>
    </div>
  );
}
