"use client";

/**
 * 가을야구 중계 — 시리즈 앞의 대진 카드와, 경기마다 도는 이닝 전광판.
 *
 * 숫자는 전부 `lib/psgame.ts`가 정한다. 여기서는 **아직 안 지난 이닝을 먼저 말하지
 * 않는 것**만 지킨다 — 시리즈 전적도 경기가 끝난 뒤에 하나 올린다.
 */
import { useEffect, useState } from "react";
import { Emblem } from "@/components/emblem";
import { isHitterLine } from "@/lib/sim";
import { sfx } from "@/lib/sound";
import { TEAMS } from "@/lib/teams";
import type { PsBox, PsGame, PsSeries } from "@/lib/psgame";
import type { HitterLine, PitcherLine, Team } from "@/lib/types";
import { fmtIP } from "./stats";

export interface Sides { me: Team; power: [number, number]; pitcher: boolean; starter: boolean }
interface Row { t?: Team; name: string; runs: (number | null)[]; box: PsBox; me: boolean; off: number }
const teamOf = (name: string) => TEAMS.find((t) => t.name === name);
const GOLD = "#e3c07a";
const NEXT: Record<string, string> = { 와일드카드: "준플레이오프", 준플레이오프: "플레이오프", 플레이오프: "한국시리즈" };
const KEY = "mt-3 w-full rounded-xl bg-white/90 py-2.5 text-[13px] font-extrabold text-[#0e2a4d] transition hover:bg-white";

/** 몇 승이 남았는지 점으로 */
function Wins({ n, need, mine }: { n: number; need: number; mine?: boolean }) {
  return (
    <span className="flex gap-1" aria-label={`${n}승`}>
      {Array.from({ length: need }, (_, i) => (
        <span key={i} className="h-[7px] w-[7px] rounded-full"
          style={i < n ? { background: mine ? GOLD : "#fff" } : { boxShadow: "inset 0 0 0 1px rgba(255,255,255,.4)" }} />
      ))}
    </span>
  );
}

/* ------------------------------------------------------------------ */

export function MatchPanel({ s, side, onNext }: { s: PsSeries; side: Sides; onNext: () => void }) {
  const opp = teamOf(s.opponent);
  const first = s.games[0], park = (first.home ? side.me : opp)?.park.name;
  const [mine, theirs] = side.power.map(Math.round);
  const rows = [
    { t: side.me, rank: s.myRank, me: true, name: side.me.short },
    { t: opp, rank: s.oppRank, me: false, name: opp?.short ?? s.opponent },
  ];
  return (
    <div className="pop">
      <div className="text-center">
        <div className="text-[22px] font-black leading-tight">{s.name}</div>
        <div className="mt-1 text-[12px] font-bold opacity-75">
          {s.need < s.oppNeed ? `1승을 안고 시작 · 한 번만 이기면 ${NEXT[s.name]}`
            : s.need > s.oppNeed ? `두 번 다 이겨야 ${NEXT[s.name]}`
              : `${s.maxGames === 1 ? "한 경기로 가립니다" : `${s.maxGames}전 ${s.need}선승제`} · 이기면 ${NEXT[s.name] ?? "우승"}`}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        {rows.map(({ t, rank, me, name }, i) => (
          <div key={i} className="min-w-0 text-center" style={{ order: i * 2 }}>
            <span className="inline-flex h-[68px] w-[68px] items-center justify-center rounded-full bg-white/92">
              {t && <Emblem teamId={t.id} size={50} />}
            </span>
            <div className="mt-2 text-[15px] font-black leading-tight" style={me ? { color: GOLD } : undefined}>{name}</div>
            <div className="mt-0.5 text-[11px] font-bold opacity-70">정규시즌 {rank}위</div>
          </div>
        ))}
        <span className="num text-[20px] font-bold opacity-60" style={{ order: 1 }}>VS</span>
      </div>

      <div className="mt-4 rounded-xl bg-black/25 px-3 py-2.5">
        <div className="flex items-center justify-between text-[11px] font-bold">
          <span className="num text-[15px]" style={{ color: GOLD }}>{mine}</span>
          <span className="opacity-65">올해 전력</span>
          <span className="num text-[15px]">{theirs}</span>
        </div>
        <div className="mt-1.5 flex h-[5px] gap-[2px] overflow-hidden rounded-full">
          <span style={{ flex: mine, background: GOLD }} /><span style={{ flex: theirs, background: "rgba(255,255,255,.5)" }} />
        </div>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2 text-[11.5px]">
        <div className="rounded-xl bg-black/25 px-3 py-2">
          <div className="font-bold opacity-60">1차전 {first.home ? "홈" : "원정"}</div>
          <div className="mt-0.5 font-extrabold leading-snug">{park}</div>
        </div>
        <div className="rounded-xl bg-black/25 px-3 py-2">
          <div className="font-bold opacity-60">{s.maxGames === 1 ? "내 자리" : "우리 홈경기"}</div>
          <div className="mt-0.5 font-extrabold leading-snug">
            {s.maxGames === 1
              ? side.pitcher ? (first.appeared && side.starter ? "선발 등판" : "불펜 대기") : "선발 출전"
              : s.homeGames.length ? `${s.homeGames.join("·")}차전` : "없음 · 모두 원정"}
          </div>
        </div>
      </div>
      <button onClick={onNext} className={KEY}>1차전 시작</button>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function mineText(q: PsGame): string {
  if (isHitterLine(q.line)) {
    const l = q.line as HitterLine;
    return [`${l.ab}타수 ${l.h}안타`, l.hr && `${l.hr}홈런`, l.rbi && `${l.rbi}타점`, l.r && `${l.r}득점`, l.bb && `${l.bb}볼넷`, l.sb && `${l.sb}도루`].filter(Boolean).join(" · ");
  }
  const l = q.line as PitcherLine;
  return [`${fmtIP(l.ip)}이닝 ${l.er ? `${l.er}자책` : "무자책"}`, `${l.h}피안타`, l.bb && `${l.bb}볼넷`, `${l.so}탈삼진`].filter(Boolean).join(" · ");
}

export function PsGamePanel({ s, q, side, paused, onEnd }: {
  s: PsSeries; q: PsGame; side: Sides; paused: boolean; onEnd: () => void;
}) {
  const N = q.my.length, last = q.no === s.games.length;
  // 치르지 않은 9회말은 돌지 않는다
  const total = N * 2 - ((q.home ? q.my : q.opp)[N - 1] === null ? 1 : 0);
  /** 지금까지 끝난 반 이닝 수 */
  const [t, setT] = useState(0);
  const done = t >= total;
  const pitcher = !isHitterLine(q.line);
  /** 내 장면은 타자면 우리 공격, 투수면 상대 공격이 끝날 때 뜬다 */
  const halfOf = (inning: number) => (inning - 1) * 2 + (q.home !== pitcher ? 1 : 0);
  const shown = q.plays.filter((p) => halfOf(p.inning) < t);

  useEffect(() => {
    if (paused) return;
    const mine = q.plays.some((p) => halfOf(p.inning) === t - 1);
    // 시리즈가 걸린 경기는 조금 천천히 돈다. 내 장면이 나온 회에는 읽을 틈을 준다
    const wait = done ? (last ? 2600 : 1700) : (last ? 170 : 110) + (mine ? 560 : 0);
    const id = setTimeout(() => (done ? onEnd() : setT((v) => v + 1)), wait);
    return () => clearTimeout(id);
    // `halfOf`는 q에서만 나온다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, paused, done, last, q, onEnd]);

  /* 소리 — 홈런과 적시타, 그리고 시리즈가 끝나는 순간에만 */
  const now = shown.length ? shown[shown.length - 1] : null;
  const beat = now && halfOf(now.inning) === t - 1 ? `${now.inning}${now.text}` : "";
  useEffect(() => {
    if (!beat || !now) return;
    if (now.homer) { sfx("homer"); sfx("cheer", 0.2); }
    else if (now.tone === "good") sfx(pitcher ? "mitt" : "crack");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beat]);
  useEffect(() => {
    if (!done) return;
    if (last) sfx(q.won ? "cheer" : "groan"); else sfx("page");
  }, [done, last, q.won]);

  const opp = teamOf(s.opponent);
  const mineRow: Row = { t: side.me, name: side.me.short, runs: q.my, box: q.myBox, me: true, off: q.home ? 1 : 0 };
  const oppRow: Row = { t: opp, name: opp?.short ?? s.opponent, runs: q.opp, box: q.oppBox, me: false, off: q.home ? 0 : 1 };
  const rows = q.home ? [oppRow, mineRow] : [mineRow, oppRow];
  const seen = (off: number, i: number) => i * 2 + off < t;
  const score = (r: Row) => r.runs.reduce<number>((a, v, i) => a + (seen(r.off, i) ? v ?? 0 : 0), 0);
  const at = Math.min(t, total - 1), live = { inning: Math.floor(at / 2), off: at % 2 };
  // 연장 칸은 들어가서야 는다 — 처음부터 열 칸이면 연장인 줄 먼저 안다
  const cols = Math.max(9, live.inning + 1);
  const w = done ? q.w : q.w - (q.won ? 1 : 0), l = done ? q.l : q.l - (q.won ? 0 : 1);
  // 원래 말 공격이 있어야 하는 회에 점수를 내고 끝났으면 끝내기다
  const walkoff = done && total === N * 2 && q.won === q.home;
  const rest = !q.appeared ? (side.starter ? "오늘은 등판 날이 아닙니다" : "불펜에서 대기했습니다") : null;

  return (
    <div className="pop">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-[14px] font-black">
          {s.name}{s.maxGames > 1 ? ` ${q.no}차전` : ""}
          <span className="ml-1.5 text-[11px] font-bold opacity-60">{q.home ? "홈" : "원정"}</span>
        </span>
        {s.maxGames > 1 && (
          <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-bold">
            <Wins n={w} need={s.need} mine /><span className="num opacity-70">{w}-{l}</span><Wins n={l} need={s.oppNeed} />
          </span>
        )}
      </div>

      <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center">
        {rows.map((r, i) => (
          <div key={i} className="min-w-0" style={{ order: i * 2 }}>
            <div className="flex items-center justify-center gap-2" style={{ flexDirection: i ? "row-reverse" : "row" }}>
              <span className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-white/92">
                {r.t && <Emblem teamId={r.t.id} size={25} />}
              </span>
              <span className="scoreboard-num text-[36px] font-bold leading-none" style={{ color: r.me ? GOLD : "#fff" }}>{score(r)}</span>
            </div>
            <div className="mt-1 truncate text-[11.5px] font-extrabold" style={r.me ? { color: GOLD } : undefined}>{r.name}</div>
          </div>
        ))}
        <span className="w-[58px] text-[13px] font-black" style={{ order: 1 }} aria-live="off">
          {done ? (
            <>
              <span className="pop block text-[20px] leading-tight" style={{ color: q.won ? GOLD : "#dba498" }}>{q.won ? "승리" : "패배"}</span>
              <span className="block text-[10.5px] font-bold opacity-70">{walkoff ? "끝내기" : N > 9 ? `연장 ${N}회` : "경기 끝"}</span>
            </>
          ) : `${live.inning + 1}회${live.off ? "말" : "초"}`}
        </span>
      </div>

      {/* 이닝 전광판 — 열두 회까지 가도 340px에 들어온다 */}
      <table className="scoreboard num mt-3 w-full table-fixed overflow-hidden rounded-lg text-center text-[12px]">
        <thead>
          <tr className="text-[10px] opacity-55">
            <th className="w-[26px] py-1" aria-label="팀" />
            {q.my.slice(0, cols).map((_, i) => <th key={i} className="font-semibold">{i + 1}</th>)}
            {["R", "H", "E", "B"].map((h) => <th key={h} className="w-[18px] font-bold">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, k) => (
            <tr key={k} className="border-t border-white/10">
              <td className="py-1.5"><span className="inline-block h-[14px] w-[14px] rounded-full align-middle"
                style={{ background: r.t?.color ?? "#888", boxShadow: `0 0 0 1.5px ${r.me ? GOLD : "rgba(255,255,255,.55)"}` }} /></td>
              {r.runs.slice(0, cols).map((v, i) => {
                const on = !done && live.inning === i && live.off === r.off;
                return (
                  <td key={i} style={{ background: on ? "rgba(255,255,255,.16)" : undefined, color: v ? GOLD : undefined, fontWeight: v ? 700 : 500 }}>
                    {v === null ? (done ? "X" : "") : seen(r.off, i) ? v : ""}
                  </td>
                );
              })}
              <td className="font-bold" style={{ color: r.me ? GOLD : "#fff" }}>{score(r)}</td>
              {[r.box.h, r.box.e, r.box.b].map((v, i) => <td key={i} className="opacity-75">{done ? v : ""}</td>)}
            </tr>
          ))}
        </tbody>
      </table>

      {/* 높이를 잡아 둔다 — 장면이 붙을 때마다 아래 단추가 밀리면 누를 수가 없다 */}
      <div className="mt-2 min-h-[146px] rounded-xl bg-black/25 px-3 py-2">
        <div className="flex items-center justify-between text-[11px] font-bold">
          <span className="opacity-60">오늘의 나</span>
          {done && q.decision && <span style={{ color: q.decision === "패" ? "#dba498" : GOLD }}>{q.decision === "승" ? "승리투수" : q.decision === "패" ? "패전투수" : q.decision}</span>}
        </div>
        {rest ? <div className="mt-1.5 text-[12.5px] font-bold opacity-70">{done ? rest : side.starter ? rest : "불펜에서 대기합니다"}</div> : (
          <ul className="mt-1 flex flex-col gap-[3px]">
            {shown.slice(-4).map((p) => (
              <li key={`${p.inning}${p.text}`} className="rise flex items-baseline gap-2 text-[12.5px] leading-snug">
                <span className="num w-[30px] shrink-0 text-[11.5px] opacity-60">{p.inning}회</span>
                <span className="min-w-0 font-extrabold"
                  style={{ color: p.tone === "good" ? GOLD : p.tone === "bad" ? "#dba498" : undefined, opacity: p.tone === "plain" ? 0.8 : 1 }}>
                  {p.text}
                  {p.clutch && <span className="ml-1.5 rounded bg-white/18 px-1 py-[1px] text-[10px] font-bold text-white">승부처</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
        {done && !rest && <div className="mt-1.5 border-t border-white/12 pt-1.5 text-[12px] font-bold">{mineText(q)}</div>}
      </div>

      <button onClick={() => (done ? onEnd() : setT(total))} data-sfx={done ? undefined : "none"} className={KEY}>
        {!done ? "결과 보기" : last ? "계속" : `${q.no + 1}차전으로`}
      </button>
    </div>
  );
}
