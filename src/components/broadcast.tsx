"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { fmt2, fmt3, fmtIP } from "./stats";
import { isHitterLine, mergeLines } from "@/lib/sim";
import { TOURNAMENTS, clutchGameIndex } from "@/lib/national";

import { isRotationRole, roleShift, roleTier } from "@/lib/roles";
import { RNG } from "@/lib/rng";
import { amateurSlot, type Clutch, type ClutchResult } from "@/lib/clutch";
import { canDuel } from "@/lib/career";
import { foeOf, type DuelEnd } from "@/lib/duel";
import { duelKey, readDuel } from "@/lib/duelkeep";
import { ClutchCard, ClutchReveal } from "@/components/clutch";
import { Art, Banner, Figure } from "@/components/art";
import { figureOf, groundOf, NATIONAL_COLOR, SCHOOL_COLOR, type ArtName, type Pose } from "@/lib/art";
import { josa } from "@/lib/josa";
import { FORM_STYLE, formNote, judgeMonthForm, type MonthForm } from "@/lib/form";
import { absenceOf, type Absence } from "@/lib/absence";
import { buzzOf, type Buzz } from "@/lib/buzz";
import { sfx, useBgm } from "@/lib/sound";
import type { SfxName } from "@/lib/soundlist";
import { TEAMS, teamById } from "@/lib/teams";
import { powerOf } from "@/lib/league";
import { gapText, recordText, tableOf, type StandingRow } from "@/lib/standings";
import { LADDER, PS_CUT, evenNote } from "@/lib/postseason";
import { seriesOf, type PsGame, type PsSeries } from "@/lib/psgame";
import { MatchPanel, PsGamePanel, type Sides } from "@/components/psboard";
import type {
  AmateurTournament, GameState, Player, HitterLine, IntlGame, MonthLine, PitcherLine, StatLine, TournamentSlot,
} from "@/lib/types";

export type BroadcastKind = "H1" | "H2" | "PS" | "HS" | "INTL";

type Step =
  /** `level`·`role`은 **그 달의 자리**다 — 반기가 끝난 시점의 소속으로 적으면,
      8월에 내려간 선수의 5월 카드에까지 "2군"이 붙는다 */
  | {
      kind: "month"; label: string; line: StatLine; cume: StatLine; form: MonthForm; note: string;
      potm?: boolean; level?: MonthLine["level"]; role?: string;
      /** 다쳐서 비운 달 — 까닭과 돌아올 때를 그 자리에서 말한다 */
      absence?: Absence | null;
      /** 그 달까지의 우리 팀 성적 — "3위 · 48승 38패" */
      standing?: string;
      /** 그달의 기사와 댓글 — 반응이 시즌 끝이 아니라 달마다 돌아온다 */
      buzz?: Buzz;
    }
  /** 승부처 — 중계가 그 달에 닿으면 멈춰서 선택을 받고, 그 자리에서 결과가 열린다 */
  | {
      kind: "clutch"; situation: Clutch; r?: ClutchResult; where?: "AS" | "INTL" | "PS" | "AM";
      level?: MonthLine["level"]; role?: string;
      /** 어느 경기의 승부처인가 — 가을야구는 전광판이 바로 뒤에 돈다 */
      lead?: string;
    }
  | { kind: "card"; icon: string; title: string; body: string; tone: "good" | "bad" | "epic" | "neutral"; scene?: ArtName }
  | { kind: "round"; name: string; opponent: string; win: boolean; score: string; line: StatLine }
  /** 가을야구 — 시리즈 앞의 대진 카드와 경기마다 도는 전광판 */
  | { kind: "match"; s: PsSeries; side: Sides }
  | { kind: "psgame"; s: PsSeries; q: PsGame; side: Sides }
  | { kind: "hs"; t: AmateurTournament }
  /** 엔트리 이동 통보 — 콜업·말소는 커리어가 꺾이는 순간이라 따로 보여준다 */
  | {
      kind: "move"; move: NonNullable<MonthLine["move"]>; month: string; teamName: string;
      fromRole: string; fromLabel: string; toLabel: string;
    }
  /** 올스타전 · 국제대회 한 경기 */
  | { kind: "game"; tag: string; round: string; opponent: string; won: boolean; score: string; line: StatLine; mvp?: boolean; appeared?: boolean };



const MONTH_MS = 1500;
const CARD_MS = 2000;
const MATCH_MS = 4200;

/**
 * 한 단계가 화면에 머무는 시간.
 *
 * 기사와 댓글이 붙은 달은 조금 더 머문다 — **1.5초에 기사 제목과 댓글 세 줄을
 * 읽을 수는 없다.** 그렇다고 넉넉히 주면 한 시즌 중계가 늘어지므로, 댓글
 * 한 줄당 250ms만 얹고 **읽고 싶은 사람은 멈출 수 있게** 했다(일시정지).
 */
function stepDuration(st: Step): number {
  if (st.kind === "match") return MATCH_MS;
  if (st.kind !== "month") return CARD_MS;
  return MONTH_MS + (st.buzz?.comments.length ?? 0) * 250 + (st.absence?.how ? 500 : 0);
}

/* ------------------------------------------------------------------ */

/** 한 달 성적을 3칸으로 요약 */
function cells(line: StatLine): { k: string; v: string }[] {
  if (isHitterLine(line)) {
    return [
      { k: "AVG", v: line.ab ? fmt3(line.avg) : "-" },
      { k: "HR", v: String(line.hr) },
      { k: "RBI", v: String(line.rbi) },
      { k: "OPS", v: line.ab ? fmt3(line.ops) : "-" },
    ];
  }
  const p = line as PitcherLine;
  return [
    { k: "ERA", v: p.ip ? fmt2(p.era) : "-" },
    { k: "IP", v: fmtIP(p.ip) },
    { k: p.sv > p.hld ? "SV" : p.hld > 0 ? "HLD" : "W-L", v: p.sv > p.hld ? String(p.sv) : p.hld > 0 ? String(p.hld) : `${p.w}-${p.l}` },
    { k: "SO", v: String(p.so) },
  ];
}

/** 그해 국제대회를 경기 단위로 펼친다 — 해당 시점에 열리는 대회만 */
function intlSteps(g: GameState, slot: TournamentSlot): Step[] {
  const intl = g.intlResults.find((r) => r.year === g.year);
  if (!intl) return [];
  const t = TOURNAMENTS[intl.tournamentId];
  if (t.slot !== slot) return [];

  const steps: Step[] = intl.games.map((gm) => ({
    kind: "game" as const, tag: `${t.icon} ${t.name}`, round: gm.round,
    opponent: gm.opponent, won: gm.won, score: gm.score, line: gm.line,
    appeared: gm.appeared,
  }));
  // 승부처는 **실제로 나간 마지막 경기** 직전에 온다 — 기록을 얹는 자리와 같은 경기다
  const ci = clutchGameIndex(intl.games);
  if (intl.clutchSituation && ci >= 0) {
    steps.splice(ci, 0, {
      kind: "clutch", situation: intl.clutchSituation, r: intl.clutch, where: "INTL",
    });
  }
  steps.push({
    kind: "card",
    icon: intl.medal === "금" ? "🥇" : intl.medal === "은" ? "🥈" : intl.medal === "동" ? "🥉" : t.icon,
    title: `${t.name} ${intl.medal ? `${intl.medal}메달` : `${intl.rank}위`}`,
    body: intl.exempted ? `${intl.note} — 병역 면제 대상이 되었습니다!` : intl.note,
    tone: intl.exempted ? "epic" : intl.medal ? "good" : "neutral",
  });
  return steps;
}

/**
 * 그 장면의 소리. 타자는 방망이, 투수는 미트다.
 * 평범한 달까지 함성을 지르면 좋은 달이 좋은 줄 모른다 — 넘기는 소리만 낸다.
 */
function cuesOf(st: Step, pitcher: boolean): [SfxName, number?][] {
  const mine: SfxName = pitcher ? "mitt" : "crack";
  switch (st.kind) {
    case "month":
      return st.potm || st.form === "peak" ? [[pitcher ? "mitt" : "homer"], ["cheer", 0.18]]
        : st.form === "hot" ? [[mine]] : st.form === "slump" || st.form === "cold" ? [["page"], ["groan", 0.15]] : [["page"]];
    case "game": return st.won ? [[mine], ["cheer", 0.2]] : [["groan"]];
    case "round": return st.win ? [[mine], ["cheer", 0.2]] : [["groan"]];
    case "hs": return RANK[st.t.placement] >= 3 ? [[mine], ["cheer", 0.2]] : [["page"]];
    case "move": return st.move.type === "UP" ? [["good"]] : st.move.type === "DOWN" ? [["bad"]] : [["page"]];
    case "card": return st.scene ? [["epic"], ["roar", 0.6]] : st.tone === "epic" ? [["epic"]] : st.tone === "good" ? [["good"]] : [["page"]];
    // 승부처는 카드와 결과가 저마다 소리를 낸다 (`clutch.tsx`)
    case "clutch": return [];
    case "match": return [["page"]];
    // 전광판은 도는 동안 제 소리를 낸다 (`psboard.tsx`)
    case "psgame": return [];
  }
}

function standingText(rows: StandingRow[], teamId?: string): string | undefined {
  const me = rows.find((r) => r.id === teamId);
  if (!me) return undefined;
  const tied = rows.filter((r) => r.rank === me.rank).length > 1;
  return `${tied ? "공동 " : ""}${me.rank}위 · ${recordText(me)}`;
}

function buildSteps(g: GameState, kind: BroadcastKind): Step[] {
  // 태극마크는 리그 일정과 분리해 따로 보여준다
  if (kind === "INTL") {
    const intl = g.intlResults.find((r) => r.year === g.year);
    if (!intl) return [];
    const t = TOURNAMENTS[intl.tournamentId];
    return [
      {
        kind: "card", icon: t.icon, title: `${t.name} 개막`, tone: "epic",
        body: `${g.year}년 ${t.month}. 태극마크를 달고 나섭니다.`
          + (t.exemption && (g.military === "PENDING" || intl.exempted) ? ` ${t.exemption}.` : ""),
      },
      ...intlSteps(g, t.slot),
    ];
  }

  if (kind === "HS") {
    const rec = g.lastSeasonIndex !== null ? g.seasons[g.lastSeasonIndex] : null;
    const list = rec?.tournaments ?? [];
    const steps: Step[] = list.map((t) => ({ kind: "hs" as const, t }));
    // 아마추어 승부처는 **그 경기가 있던 대회 카드 바로 앞에** 온다 — 결과를 먼저 보여주지 않는다
    if (rec?.clutchSituation) {
      steps.splice(amateurSlot(rec.clutchSituation, list)?.at ?? list.length, 0, { kind: "clutch", situation: rec.clutchSituation, r: rec.clutch, where: "AM" });
    }
    const best = list.reduce((a, b) => (RANK[b.placement] > RANK[a.placement] ? b : a), list[0]);
    if (best) {
      const total = list.reduce((a, t) => a + RANK[t.placement], 0);
      // 우승 한 번에 "아쉬움이 남는 시즌"이라고 하지 않는다
      const fine = total >= 5 || best.placement === "우승";
      steps.push({
        kind: "card",
        icon: total >= 9 ? "🏆" : fine ? "⚾" : "🌧️",
        title: best.placement === "우승" ? "전국 제패" : `최고 성적 ${best.placement}`,
        body: total >= 9 ? "스카우트들이 주목하는 시즌이었습니다."
          : fine ? "전국 무대에서 이름을 알렸습니다."
          : rec?.level === "COLLEGE" ? "아쉬움이 남는 대학 시즌이었습니다." : "아쉬움이 남는 고교 마지막 시즌이었습니다.",
        tone: total >= 9 ? "epic" : fine ? "good" : "neutral",
      });
    }
    return steps;
  }
  if (kind === "PS") {
    const ps = g.postseason;
    if (!ps) return [];
    const me = teamById(g.contract?.teamId ?? "");
    const steps: Step[] = [];
    ps.rounds.forEach((r, i) => {
      const s = seriesOf(ps, i, g.player.name, g.year);
      const opp = TEAMS.find((t) => t.name === r.opponent);
      const side: Sides = {
        me, power: [powerOf(g, me.id), opp ? powerOf(g, opp.id) : 0],
        pitcher: g.player.kind === "PITCHER", starter: g.player.position === "SP",
      };
      steps.push({ kind: "match", s, side });
      s.games.forEach((q, k) => {
        // 승부처는 **그 경기의 전광판 바로 앞**에 온다 — 고른 결과가 그 회에 찍힌다
        if (ps.clutchSituation && k === s.clutchGame) {
          steps.push({
            kind: "clutch", situation: ps.clutchSituation, r: ps.clutch, where: "PS",
            lead: s.maxGames === 1 ? r.name : `${r.name} ${q.no}차전 · 시리즈 ${q.w - (q.won ? 1 : 0)}승 ${q.l - (q.won ? 0 : 1)}패`,
          });
        }
        steps.push({ kind: "psgame", s, q, side });
      });
      // 우승은 바로 뒤의 큰 장면이 말한다 — 같은 소식을 두 번 띄우지 않는다
      if (!(ps.champion && i === ps.rounds.length - 1)) {
        steps.push({ kind: "round", name: r.name, opponent: r.opponent, win: r.win, score: r.score, line: r.line });
      }
    });
    steps.push(ps.champion
      ? { kind: "card", icon: "🏆", scene: "scene-champion", title: "한국시리즈 우승", body: josa(`${teamById(g.contract?.teamId ?? "").name}이(가) 정상에 올랐습니다!`), tone: "epic" }
      : { kind: "card", icon: "🍁", title: "가을야구 종료", body: "다음을 기약합니다.", tone: "neutral" });
    return steps;
  }

  const months = g.monthLines ?? [];
  const base: StatLine[] = kind === "H2" && g.halfLine ? [g.halfLine] : [];
  // 3월에 열리는 대회(WBC)는 개막 전이므로 월별 기록보다 앞에 온다
  const steps: Step[] = [];
  const teamName = g.contract ? teamById(g.contract.teamId).name : "";
  // `seasonLevel`은 반기가 끝난 뒤의 자리다 — 첫 달의 자리로 시작을 말한다
  const start = { level: months[0]?.level ?? g.seasonLevel, role: months[0]?.role ?? g.seasonRole ?? "" };
  // 첫 달을 통째로 쉬면 "주전으로 시작합니다"가 아니다 — 바로 다음 카드가 결장이었다 (실제로 겪음)
  const hurt = !!months[0] && !!absenceOf(g, months[0].label, months[0].line.g)?.full;
  const back = g.seasons[g.seasons.length - 1]?.level === "ARMY";
  steps.push({
    kind: "card",
    icon: kind === "H1" ? "⚾" : "🔥",
    title: kind === "H1" ? `${g.year} 시즌 개막` : "후반기 시작",
    tone: "good",
    body: kind === "H1"
      ? hurt ? `${teamName} · 재활로 한 해를 시작합니다.`
        : josa(`${teamName} · ${start.level === "KBO" ? "1군" : "2군"} ${start.role}(으)로 한 해를 시작합니다.`)
      : hurt ? "재활로 후반기를 맞습니다."
        : back ? "18개월 복무를 마치고 팀에 합류했습니다."
          : start.level === "KBO" ? "짧은 휴식을 마치고 순위 싸움에 들어갑니다." : "짧은 휴식을 마치고 퓨처스 후반기에 들어갑니다.",
  });
  const team = g.contract ? teamById(g.contract.teamId) : null;
  // 순위는 **그 달까지만** 본다 — 반기 계산은 이미 끝나 있어서 마지막 순위를 쓰면 앞질러 말한다
  const tableAt = (upto: number) => (g.standings?.year === g.year ? tableOf(g.standings, upto) : []);
  const before = kind === "H2" ? 4 : 0;
  for (let i = 0; i < months.length; i++) {
    const m = months[i];
    const form = judgeMonthForm(m.line, m.level);
    const cume = mergeLines([...base, ...months.slice(0, i + 1).map((x) => x.line)]);
    // 승부처는 그 달 기록을 만든 사건이므로 월 카드보다 먼저 온다
    if (m.clutchSituation) {
      steps.push({ kind: "clutch", situation: m.clutchSituation, r: m.clutch, level: m.level, role: m.role });
    }
    steps.push({
      kind: "month",
      label: m.label,
      line: m.line,
      cume,
      form,
      note: formNote(m.line, form, g.seed + i, isRotationRole(m.role), m.level, { potm: m.potm, prevGames: months[i - 1]?.line.g }),
      potm: m.potm,
      level: m.level,
      role: m.role,
      absence: absenceOf(g, m.label, m.line.g),
      standing: standingText(tableAt(before + i + 1), team?.id),
      /**
       * 기사·댓글은 **아마추어 단계에는 붙지 않는다** — 고교·대학은 월 카드가
       * 아니라 전국대회 카드(`hs`)로 흘러가고, 거기에 프로의 말을 붙이면
       * `flavor.ts`에서 이미 한 번 겪은 사고가 되풀이된다.
       */
      buzz: team && (m.level === "KBO" || m.level === "MINOR")
        ? buzzOf({
            line: m.line, cume, month: m.label, level: m.level, role: m.role,
            teamId: team.id, teamShort: team.short, player: g.player, year: g.year,
            potm: !!m.potm, clutchWon: m.clutch?.success, seed: g.seed + i * 977 + g.year,
          })
        : undefined,
    });
    // 그 달이 끝나고 엔트리가 바뀌었다면 바로 이어서 통보한다
    if (m.move) {
      /**
       * 옮겨 간 자리는 **이동 종류가 말한다** — 다음 달 기록이 아니라.
       * 반기 마지막 달에 콜업되면 다음 달이 없어 `m.level`로 되돌아가,
       * "1군 엔트리 등록"이라고 써놓고 그 아래에 "2군 불펜 → 2군 추격조"가
       * 찍혔다. (실제로 겪음)
       */
      const toLevel = m.move.type === "UP" ? "KBO" : m.move.type === "DOWN" ? "MINOR" : m.level;
      steps.push({
        kind: "move", move: m.move, month: m.label, teamName,
        fromRole: m.role,
        fromLabel: `${m.level === "KBO" ? "1군" : "2군"} ${m.role}`,
        toLabel: `${toLevel === "KBO" ? "1군" : "2군"} ${m.move.role}`,
      });
    }
  }

  if (kind === "H1") {
    /**
     * 올스타 선정 발표는 여기서 하지 않는다.
     *
     * 이 중계는 `HALF_REVIEW`에서 그려지는데, 올스타 판정은 그 다음 단계인
     * `FINISH_HALF`에서 난다 — 전반기 승부처 결과까지 반영해서 뽑아야 하기 때문이다.
     * 여기서 `g.allStar`를 읽으면 **아직 판정 전의 false**를 읽어,
     * 뽑힌 선수에게도 늘 "불발"이라고 말한 뒤 올스타전으로 내보내게 된다.
     * (실제로 겪음: 전반기 중계 2000회 전부 "불발" 표시, 그중 15%가 실제 선정)
     * 선정 발표와 올스타전은 `ALL_STAR` 화면이 맡는다.
     */
    steps.push({
      kind: "card", icon: "🛋️", title: "전반기 종료",
      body: [standingText(tableAt(4), team?.id), team && gapText(tableAt(4), team.id)].filter(Boolean).join(" · ")
        || "올스타 브레이크로 넘어갑니다.",
      tone: "neutral",
    });
  } else {
    /**
     * `g.teamRank`는 이 중계가 끝난 뒤(`FINISH_HALF`)에 정해진다 — 그걸 읽던 때는
     * 몇 위로 끝나든 "시즌 종료"만 떴다. (실제로 겪음) 순위표는 이미 다 찼으니 거기서 본다.
     */
    const row = tableAt(7).find((r) => r.id === team?.id);
    const fall = !!row && row.rank <= PS_CUT;
    // 2군에서 시즌을 마치면 팀이 가을야구에 가도 나는 못 간다
    const mine = g.seasonLevel === "KBO";
    steps.push(row
      ? {
          kind: "card", icon: fall ? "🍁" : "🏁",
          title: `정규시즌 ${row.rank}위`,
          body: `${recordText(row)}. ${!fall ? "시즌이 끝났습니다." : mine ? "가을야구 진출!" : "팀은 가을야구에 가지만 1군 엔트리에는 들지 못했습니다."}`,
          tone: fall && mine ? "good" : "neutral",
        }
      : { kind: "card", icon: "🏁", title: "시즌 종료", body: "한 해가 마무리되었습니다.", tone: "neutral" });
  }
  return steps;
}

/* ------------------------------------------------------------------ */

/**
 * 중계 시작 전 로딩 화면.
 *
 * 계산은 즉시 끝나지만, 결과가 툭 튀어나오면 한 해가 없었던 일처럼 느껴진다.
 * 그 자리에 일정표를 채워 넣어 **기다림 자체를 콘텐츠로** 만든다.
 */
function LoadingPanel({ title, subtitle, rows, tail }: {
  title: string; subtitle: string; rows: { when: string; what: string }[]; tail: string;
}) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (n >= rows.length) return;
    const t = setTimeout(() => setN((v) => v + 1), 260);
    return () => clearTimeout(t);
  }, [n, rows.length]);
  return (
    <div className="pop text-center">
      <div className="text-[10px] font-black uppercase tracking-[0.24em] opacity-55">{subtitle}</div>
      <div className="mt-1 text-[22px] font-black">{title}</div>
      <div className="mt-4 flex flex-col gap-1.5 text-left">
        {rows.map((r, i) => (
          <div
            key={r.when + r.what}
            className={`flex items-center gap-2.5 rounded-xl px-3 py-2 transition-opacity duration-300 ${
              i < n ? "bg-white/12 opacity-100" : "bg-white/5 opacity-30"
            }`}
          >
            <span className="w-10 shrink-0 text-[10.5px] font-black opacity-60">{r.when}</span>
            <span className="text-[12.5px] font-extrabold">{r.what}</span>
            {i < n && <span className="ml-auto text-[11px] opacity-70">✓</span>}
          </div>
        ))}
      </div>
      <div className="mt-4 h-[3px] w-full overflow-hidden rounded-full bg-white/15">
        <div
          className="h-full rounded-full bg-white/70 transition-[width] duration-300 ease-out"
          style={{ width: `${(n / Math.max(1, rows.length)) * 100}%` }}
        />
      </div>
      <p className="mt-3 text-[11.5px] opacity-70">{tail}</p>
    </div>
  );
}

/**
 * 대회 현황판.
 *
 * 경기 카드만 넘어가면 "지금 몇 라운드인지, 올라가고 있는지"가 안 보인다.
 * 조별리그는 전적으로, 녹아웃은 대진으로 진행 상황을 계속 띄워둔다.
 */
/**
 * `done`은 **결과가 이미 공개된 경기 수**, `current`는 지금 카드에 떠 있는 경기다.
 * 둘을 합쳐 세면 현황판이 아래 카드보다 먼저 승패를 말한다 —
 * "1승 0패"를 읽고 나서 그 1차전 카드를 보게 된다. (실제로 겪음)
 */
function TourneyBoard({ games, done, current }: { games: IntlGame[]; done: number; current: number }) {
  const group = games.filter((x) => x.stage === "GROUP" || x.stage === "SUPER");
  const knock = games.filter((x) => x.stage === "KNOCKOUT" || x.stage === "FINAL");
  const gW = group.filter((x) => games.indexOf(x) < done && x.won).length;
  const gL = group.filter((x) => games.indexOf(x) < done && !x.won).length;
  // 조별리그를 다 치렀고 녹아웃이 있으면 그때부터 "통과" — 결과를 미리 말하는 게 아니다
  const groupDone = done >= group.length && knock.length > 0;

  return (
    <div className="mb-3 rounded-xl bg-black/25 px-3 py-2.5">
      {group.length > 0 && (
        <div className="flex items-center gap-2">
          <span className="text-[9px] font-black uppercase tracking-[0.16em] opacity-55">
            {group[0].stage === "SUPER" ? "슈퍼라운드" : group.some((x) => x.stage === "SUPER") ? "조별·슈퍼라운드" : "조별리그"}
          </span>
          <span className="tabular text-[11.5px] font-extrabold">
            {gW}승 {gL}패
          </span>
          <span className="ml-auto flex gap-1">
            {group.map((x) => {
              const idx = games.indexOf(x);
              return (
                <span
                  key={x.round}
                  // 지금 치르는 경기는 흰 점 — 아직 결과를 말하지 않는다
                  className={`h-2 w-2 rounded-full ${idx === current ? "animate-pulse" : ""}`}
                  style={{
                    background: idx === current ? "rgba(255,255,255,0.85)"
                      : idx >= done ? "rgba(255,255,255,0.18)"
                        : x.won ? "#8cc79a" : "#cf8d7f",
                  }}
                />
              );
            })}
          </span>
          {groupDone && <span className="ml-1 text-[10px] font-bold opacity-70">통과</span>}
        </div>
      )}
      {knock.length > 0 && (
        <div className="mt-2 flex items-center gap-1">
          {knock.map((x) => {
            const idx = games.indexOf(x);
            const shown = idx < done;
            const now = idx === current;
            return (
              <span key={x.round} className="flex flex-1 items-center gap-1">
                <span
                  className={`flex-1 truncate rounded-md px-1.5 py-1 text-center text-[9.5px] font-extrabold transition ${
                    now ? "bg-white/25"
                      : shown ? (x.won ? "bg-[#8cc79a]/25" : "bg-[#cf8d7f]/25")
                        : "bg-white/8 opacity-45"
                  }`}
                >
                  {x.round}
                </span>
                {x !== knock[knock.length - 1] && <span className="opacity-35">›</span>}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * 달마다 걸리는 일정 문구.
 *
 * KBO는 **3연전 단위**로 돌고 월요일은 쉰다 — 홈 연전은 세 시리즈를 붙여도
 * 9경기가 최대다. "홈 10연전"은 있을 수 없는 일정이다. (실제로 겪음)
 * 고정 문구 네 줄만 두면 매 시즌 같은 화면이 뜨므로, 그해 시드로 골라 쓴다.
 * 실제 달력에 있는 것만 적는다 — 어린이날·광복절 3연전, 장마철 더블헤더,
 * 7월 31일 트레이드 마감, 9월 1일 확대 엔트리.
 */
const SCHEDULE: Record<string, string[]> = {
  "4": ["개막 시리즈", "개막전 홈 3연전", "시즌 첫 원정 3연전", "4월 마지막 주중 3연전", "쌀쌀한 저녁 경기"],
  "5": ["어린이날 홈 3연전", "홈 9연전", "원정 6연전", "주말 라이벌 3연전", "5월 첫 주중 3연전"],
  "6": ["장마철 원정", "우천 취소 · 더블헤더", "전반기 순위 굳히기", "6월 홈 6연전", "무더위 시작"],
  "7": ["올스타 브레이크 직전", "트레이드 마감 직전", "전반기 마지막 3연전", "폭염 속 원정 3연전"],
  "8": ["폭염 속 연전", "광복절 홈 3연전", "8월 원정 9연전", "우천 순연 · 더블헤더", "8월 막바지 주말 3연전"],
  "9": ["순위 싸움", "확대 엔트리", "9월 맞대결 3연전", "가을야구 매직넘버", "잔여 경기 편성"],
  "10": ["시즌 마지막 경기", "정규시즌 최종전", "잔여 경기 소화", "10월 첫 주 홈 3연전"],
};
/** 2군은 일정이 다르다 — 1군 콜업을 기다리는 달들이다 */
const SCHEDULE_MINOR: Record<string, string[]> = {
  "4": ["퓨처스리그 개막", "퓨처스 홈 3연전", "북부리그 원정"],
  "5": ["퓨처스 홈 6연전", "1군 콜업 대기", "상무와 3연전"],
  "6": ["장마철 순연", "퓨처스 원정 3연전", "1군 코칭스태프 방문"],
  "7": ["퓨처스 올스타 브레이크", "한여름 낮경기", "콜업 경쟁"],
  "8": ["퓨처스 홈 6연전", "폭염 속 낮경기", "1군 엔트리 변동"],
  "9": ["확대 엔트리 · 콜업", "퓨처스 순위 싸움", "시즌 막바지"],
  "10": ["퓨처스리그 폐막", "마무리캠프 명단", "시즌 마지막 경기"],
};
const TAIL_H1 = [
  "경기 일정과 선수 기록을 계산하고 있습니다.",
  "개막까지 얼마 남지 않았습니다.",
  "긴 시즌의 첫 넉 달입니다.",
  "라인업과 로테이션을 맞추는 중입니다.",
];
const TAIL_H2 = [
  "가을야구가 걸린 석 달입니다.",
  "여기서부터는 한 경기가 순위를 바꿉니다.",
  "남은 경기가 얼마 없습니다.",
  "확대 엔트리로 벤치가 두꺼워집니다.",
];

/** 그해 일정 — 같은 시즌이면 늘 같게, 시즌이 바뀌면 다르게 */
function scheduleRows(g: GameState, months: string[]): { when: string; what: string }[] {
  const rng = new RNG(g.seed + g.year * 977);
  const pool = (g.monthLines?.[0]?.level ?? g.seasonLevel) === "MINOR" ? SCHEDULE_MINOR : SCHEDULE;
  return months.map((m) => ({ when: `${m}월`, what: rng.pick(pool[m] ?? ["경기"]) }));
}

/** 중계 종류별 로딩 화면 내용 */
function loadingOf(g: GameState, kind: BroadcastKind): { title: string; subtitle: string; rows: { when: string; what: string }[]; tail: string } | null {
  if (kind === "H1") {
    return {
      subtitle: `${g.year} · ${(g.monthLines?.[0]?.level ?? g.seasonLevel) === "MINOR" ? "퓨처스리그" : "정규시즌"}`,
      title: "전반기 일정을 짭니다",
      rows: scheduleRows(g, ["4", "5", "6", "7"]),
      tail: new RNG(g.seed + g.year * 31).pick(TAIL_H1),
    };
  }
  if (kind === "H2") {
    return {
      subtitle: `${g.year} · ${(g.monthLines?.[0]?.level ?? g.seasonLevel) === "MINOR" ? "퓨처스리그" : "순위 싸움"}`,
      title: "후반기가 시작됩니다",
      rows: scheduleRows(g, ["8", "9", "10"]),
      tail: new RNG(g.seed + g.year * 53).pick(TAIL_H2),
    };
  }
  if (kind === "PS") {
    return {
      subtitle: `${g.year} · 포스트시즌`,
      title: "가을야구가 열립니다",
      // 올라갈 길만 보여준다 — 치른 시리즈를 적으면 어디서 끝나는지 먼저 안다
      rows: (LADDER[g.postseason?.seed ?? 0] ?? []).map((name, i) => ({
        when: "", what: i ? name : `${name} vs ${g.postseason?.rounds[0]?.opponent ?? ""}`,
      })),
      tail: "한 경기에 한 해가 걸려 있습니다.",
    };
  }
  if (kind === "INTL") {
    const intl = g.intlResults.find((r) => r.year === g.year);
    if (!intl) return null;
    const t = TOURNAMENTS[intl.tournamentId];
    const seen = new Set<string>();
    const rows: { when: string; what: string }[] = [];
    for (const gm of intl.games) {
      const label = gm.stage === "GROUP" ? "조별리그"
        : gm.stage === "SUPER" ? "슈퍼라운드"
          : gm.stage === "KNOCKOUT" ? "녹아웃" : "메달 결정전";
      if (seen.has(label)) continue;
      seen.add(label);
      rows.push({ when: "", what: label });
    }
    return {
      subtitle: `${g.year} · 국가대표`,
      title: `${t.name} 대진이 나왔습니다`,
      rows,
      tail: `${t.month} 개최 · 태극마크를 달고 나섭니다.`,
    };
  }
  if (kind === "HS") {
    const rec = g.lastSeasonIndex !== null ? g.seasons[g.lastSeasonIndex] : null;
    return {
      subtitle: `${g.year} · ${rec?.level === "COLLEGE" ? "대학" : "고교"}`,
      title: "전국대회가 시작됩니다",
      rows: (rec?.tournaments ?? []).map((t) => ({ when: "", what: t.name })),
      tail: "스탠드에 프로 스카우트들이 앉아 있습니다.",
    };
  }
  return null;
}

export function Broadcast({ g, kind, onDone, onAction, busy = false }: {
  g: GameState; kind: BroadcastKind; onDone: () => void;
  /** 중계 도중 상태를 바꿔야 할 때 (승부처) */
  onAction?: (a: { type: "RESOLVE_CLUTCH"; choice: string; where?: "AS" | "INTL" | "PS" | "AM"; hand?: DuelEnd; deg?: number }) => void;
  busy?: boolean;
}) {
  const steps = useMemo(() => buildSteps(g, kind), [g, kind]);
  /** 치르던 직접 승부가 있으면 그 자리에서 시작한다 — 앞을 다시 보게 하면 건너뛰어 승부를 피할 수 있다 */
  const [resumed] = useState(() => (canDuel(g) ? steps.findIndex((x) => x.kind === "clutch" && !x.r && !!readDuel(duelKey(g, x.where, x.situation))) : -1));
  const [i, setI] = useState(Math.max(0, resumed));
  /**
   * 중계를 멈춰 두고 읽는다.
   *
   * 기사와 댓글이 붙으면서 월 카드에 **읽을 것**이 생겼다. 기본 속도는
   * 그대로 두고(늘리면 한 시즌 중계가 늘어진다), 읽고 싶은 사람만
   * 멈출 수 있게 한다. 멈춘 동안에는 진행 바도 같이 선다.
   */
  const [paused, setPaused] = useState(false);
  const loading = useMemo(() => loadingOf(g, kind), [g, kind]);
  // 로딩 화면을 먼저 보여주고 중계로 넘어간다
  const [warmup, setWarmup] = useState(() => !!loading && resumed < 0);
  useEffect(() => {
    if (!warmup) return;
    const t = setTimeout(() => setWarmup(false), 1500);
    return () => clearTimeout(t);
  }, [warmup]);
  // 가을야구와 국가대표는 곡부터 다르다
  useBgm(kind === "PS" || kind === "INTL" ? "stage" : "game", 1);
  const shownStep = warmup ? null : steps[i] ?? null;
  useEffect(() => { if (shownStep) for (const [n, d] of cuesOf(shownStep, g.player.kind === "PITCHER")) sfx(n, d); }, [shownStep, g.player.kind]);
  const team = g.contract ? teamById(g.contract.teamId) : null;
  const accent = team?.color ?? "#0e2a4d";

  useEffect(() => {
    if (warmup || paused) return;
    if (i >= steps.length) {
      const t = setTimeout(onDone, 450);
      return () => clearTimeout(t);
    }
    /**
     * 승부처는 유저가 직접 고른 결과다 — 지나가버리면 고른 의미가 없다.
     *
     * 엔트리 이동은 **그 달 자리에 카드로 세우되 멈추지는 않는다.**
     * 1군↔2군은 중계가 끝난 뒤 오버레이로 다시 확인을 받으므로, 여기서도
     * 멈추면 같은 소식에 두 번 확인을 누르게 된다.
     * 보직만 바뀌는 이동(ROLE)은 오버레이가 없으니 여기서 확인을 받는다.
     */
    const st = steps[i];
    if (st.kind === "clutch") return;
    // 전광판은 이닝을 다 돌고 스스로 넘긴다
    if (st.kind === "psgame") return;
    if (st.kind === "move" && st.move.type === "ROLE") return;
    const dur = stepDuration(steps[i]);
    const t = setTimeout(() => setI((v) => v + 1), dur);
    return () => clearTimeout(t);
  }, [i, steps, onDone, warmup, paused]);

  const next = useCallback(() => setI((v) => v + 1), []);

  const amateurLabel = (g.lastSeasonIndex !== null && g.seasons[g.lastSeasonIndex]?.level === "COLLEGE") ? "대학" : "고교";
  const intlOfYear = g.intlResults.find((r) => r.year === g.year);
  const title = kind === "HS" ? `${g.year} ${amateurLabel} 전국대회`
    : kind === "PS" ? `${g.year} 가을야구`
    : kind === "INTL" ? `${g.year} ${intlOfYear ? TOURNAMENTS[intlOfYear.tournamentId].name : "국가대표"}`
    : kind === "H1" ? `${g.year} 전반기` : `${g.year} 후반기`;
  /**
   * 뱃지는 **지금 보고 있는 달의 자리**를 말한다.
   *
   * `g.seasonLevel`은 반기가 다 끝난 뒤의 소속이다. 그걸 그대로 쓰면
   * 8월에 1군으로 올라간 선수의 5월 카드에도 "1군 주전"이 붙고,
   * 반대로 10월에 내려간 선수는 중계 내내 "2군"으로 찍힌다. (실제로 겪음)
   * 자리를 모르는 단계(총평 카드 등)는 **직전에 지나온 달**을 그대로 쓴다.
   */
  const seat = (() => {
    for (let k = Math.min(i, steps.length - 1); k >= 0; k--) {
      const st = steps[k];
      if ((st.kind === "month" || st.kind === "clutch") && st.level) {
        return { level: st.level, role: st.role };
      }
    }
    // 아직 첫 달 전이면 첫 달의 자리 — 반기 뒤의 소속을 쓰면 콜업을 미리 말한다
    const first = steps.find((x) => x.kind === "month");
    if (first?.kind === "month" && first.level) return { level: first.level, role: first.role };
    return { level: g.seasonLevel, role: g.seasonRole ?? undefined };
  })();
  const levelText = kind === "INTL" ? "국가대표"
    : seat.level === "KBO" ? "1군" : seat.level === "MINOR" ? "2군" : null;
  /**
   * 화면에 그리는 인덱스는 따로 둔다.
   *
   * `i`는 마지막 단계를 지나 `steps.length`까지 한 칸 더 올라간다(정리하는 중).
   * 그 값을 그대로 key에 쓰면 **마지막 카드가 다시 마운트돼 등장 연출을 한 번 더
   * 재생한다** — 같은 장면이 두 번 뜬 것처럼 보인다. (실제로 겪음)
   */
  const cur = Math.min(i, steps.length - 1);
  /** 결과가 이미 공개된 경기 수 — 현황판은 지금 카드보다 앞서 가면 안 된다 */
  const gamesShown = steps.slice(0, cur).filter((x) => x.kind === "game").length;
  const flushing = i >= steps.length;
  const step = steps[cur];
  if (!step) return null;
  const stepMs = stepDuration(step);
  /** 무대 — 어디서 뛰는 달인지가 배경으로 보인다. 낮 경기는 봄과 초가을에만 둔다 */
  const amateur = kind === "HS";
  const dayGame = step.kind === "month" && /^(4|5|9)월/.test(step.label);
  const ground = amateur ? groundOf("HS")
    : groundOf(kind === "H1" || kind === "H2" ? seat.level as MonthLine["level"] : "KBO", dayGame);
  const suit = kind === "INTL" ? NATIONAL_COLOR : amateur ? SCHOOL_COLOR : accent;
  const art = { p: g.player, color: suit, bg: ground };

  return (
    <div className="flex min-h-[62vh] flex-col justify-center px-4 py-6">
      {/* hidden이면 단추로 초점이 옮겨 갈 때 안쪽이 통째로 밀려 카드가 어긋난다 — clip은 밀리지 않는다 */}
      <div className="ballpark relative overflow-clip rounded-2xl text-white shadow-lg"
        style={{ background: `linear-gradient(150deg, ${accent}, ${accent}dd 60%, #06182c)` }}>
        <Art key={ground} name={ground} y={0.3} eager style={{ position: "absolute", inset: 0, opacity: 0.55 }} />
        <span aria-hidden className="absolute inset-0"
          style={{ background: `linear-gradient(180deg, ${accent}cc, ${accent}99 30%, rgba(6,18,34,.88) 78%)` }} />
        {/* 헤더 */}
        <div className="relative flex items-center justify-between gap-2 px-4 pt-4">
          <div className="min-w-0">
            <div className="text-[9.5px] font-black uppercase tracking-[0.18em] opacity-60">Live</div>
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span className="text-[15px] font-black leading-tight">{title}</span>
              {levelText && (
                <span className="shrink-0 rounded bg-white/20 px-1.5 py-[1px] text-[9.5px] font-black">
                  {levelText}{kind !== "INTL" && seat.role ? ` ${seat.role}` : ""}
                </span>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {!warmup && (
              <button
                onClick={() => setPaused((v) => !v)}
                aria-label={paused ? "중계 재생" : "중계 일시정지"}
                className="rounded-full bg-white/15 px-3 py-1.5 text-[11.5px] font-bold hover:bg-white/25"
              >
                {paused ? "▶ 재생" : "❚❚ 멈춤"}
              </button>
            )}
            <button onClick={onDone} className="rounded-full bg-white/15 px-3 py-1.5 text-[11.5px] font-bold hover:bg-white/25">
              건너뛰기
            </button>
          </div>
        </div>

        {/* 진행 표시 — 국제대회와 가을야구는 남은 경기 수가 결과를 알려주므로 칸을 나누지 않는다 */}
        <div className="relative mt-3 flex gap-1 px-4">
          {(kind === "INTL" || kind === "PS" ? [0] : steps).map((_, idx) => {
            // 로딩 화면이 떠 있는 동안에는 채우지 않는다. 여기서 애니메이션을
            // 걸어두면 첫 칸만 로딩 시간(1.5초)까지 얹혀 혼자 느리게 찬다.
            const active = !warmup && idx === cur && !flushing;
            return (
              <span key={idx} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/20">
                <span
                  // 그 칸이 차례가 될 때만 다시 마운트한다 — `i`를 섞으면 매 단계마다
                  // 모든 칸의 애니메이션이 처음부터 다시 돈다
                  key={`${idx}-${active ? "on" : "off"}`}
                  className="block h-full rounded-full bg-white"
                  style={
                    idx < cur || flushing ? { width: "100%", opacity: 0.55 }
                    : active && step.kind !== "move" && step.kind !== "clutch"
                      // 멈춘 동안에는 칸도 같이 선다 — 바만 계속 차면 화면이 거짓말을 한다
                      ? { animation: `fillBar ${stepMs}ms linear forwards`, animationPlayState: paused ? "paused" : "running" }
                    : active ? { width: "100%" }
                    : { width: 0 }
                  }
                />
              </span>
            );
          })}
        </div>

        <div className="relative px-4 pb-5 pt-4">
          {/* 국제대회는 대회 현황을 계속 띄워둔다 — 어디까지 왔는지가 보여야 한다 */}
          {!warmup && kind === "INTL" && intlOfYear && (
            <TourneyBoard
              games={intlOfYear.games}
              // 지금 카드 **앞까지** 센다 — 현황판이 카드보다 먼저 결과를 말하면 안 된다
              done={gamesShown}
              // 승부처는 그 경기 안에서 일어난다 — 그 경기를 '지금'으로 표시한다
              current={step.kind === "game" || step.kind === "clutch" ? gamesShown : -1}
            />
          )}
          {warmup && loading && <LoadingPanel key="warm" {...loading} />}
          {!warmup && step.kind === "month" && <MonthPanel key={`m${cur}`} step={step} p={g.player} color={suit} />}
          {!warmup && step.kind === "card" && <CardPanel key={`c${cur}`} step={step} p={g.player} color={suit} />}
          {!warmup && step.kind === "round" && <RoundPanel key={`r${cur}`} step={step} p={g.player} color={suit} />}
          {!warmup && step.kind === "hs" && <HsPanel key={`h${cur}`} step={step} p={g.player} color={suit} />}
          {!warmup && step.kind === "game" && <GamePanel key={`g${cur}`} step={step} p={g.player} color={suit} />}
          {!warmup && step.kind === "match" && <MatchPanel key={`t${cur}`} s={step.s} side={step.side} onNext={next} />}
          {!warmup && step.kind === "psgame" && <PsGamePanel key={`p${cur}`} s={step.s} q={step.q} side={step.side} paused={paused || flushing} onEnd={next} />}
          {!warmup && step.kind === "clutch" && (
            <div key={`k${cur}`}>
              {step.lead && <div className="mb-2 text-[12.5px] font-extrabold opacity-80">{step.lead}</div>}
              {step.r ? (
                <>
                  <ClutchReveal r={step.r} art={art} />
                  <button
                    onClick={() => setI((v) => v + 1)}
                    className="mt-4 w-full rounded-xl bg-white/90 py-2.5 text-[13px] font-extrabold text-[#0e2a4d] transition hover:bg-white">
                    확인
                  </button>
                </>
              ) : (
                <ClutchCard
                  art={art}
                  clutch={step.situation}
                  busy={busy}
                  dark
                  foe={canDuel(g) ? foeOf(step.where, step.where === "AM" ? g.seasons[g.lastSeasonIndex ?? -1]?.level : step.level) : null}
                  keep={duelKey(g, step.where, step.situation)}
                  onPick={(id, hand, deg) => onAction?.({ type: "RESOLVE_CLUTCH", choice: id, where: step.where, hand, deg })}
                />
              )}
            </div>
          )}
          {!warmup && step.kind === "move" && (
            <div key={`v${cur}`}>
              <MovePanel step={step} p={g.player} color={suit} />
              {/* 1군↔2군은 중계 뒤 오버레이가 확인을 받는다 — 여기서 또 멈추지 않는다 */}
              {step.move.type === "ROLE" && (
                <button
                  onClick={() => setI((v) => v + 1)}
                  className="mt-4 w-full rounded-xl bg-white/90 py-2.5 text-[13px] font-extrabold text-[#0e2a4d] transition hover:bg-white">
                  확인
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <p className="mt-3 text-center text-[11px] text-[var(--ink-3)]">
        {i >= steps.length ? "정리하는 중…" : "시즌이 진행 중입니다"}
      </p>
    </div>
  );
}

/** 카드 오른쪽에 서는 선수 — 그달이 어땠는지 몸짓으로 먼저 읽힌다 */
function Side({ p, color, pose, h = 128 }: { p: Player; color: string; pose: Pose; h?: number }) {
  return <Figure name={figureOf(p, pose)} color={color} h={h} className="art-shadow" style={{ position: "absolute", right: 0, top: 0 }} />;
}
type Who = { p: Player; color: string };
const FORM_POSE: Record<MonthForm, Pose | null> = {
  peak: "joy", hot: "act", normal: "ready", cold: "down", slump: "down", injured: null, few: "ready", out: null,
};

/** 1군 콜업 · 2군 말소 통보 */
function MovePanel({ step, p, color }: { step: Extract<Step, { kind: "move" }> } & Who) {
  const t = step.move.type;
  // 티어가 같은 이동은 **옆으로 간 것**이다 — 하락으로 적으면 안 한 일을 적는다
  const shift = roleShift(step.fromRole, step.move.role);
  const good = t === "UP" || (t === "ROLE" && shift === "UP");
  const side = t === "ROLE" && shift === "SIDE";
  const title = t === "UP" ? "1군 엔트리 등록"
    : t === "DOWN" ? "1군 엔트리 말소"
      : shift === "UP" ? "보직 상승" : shift === "SIDE" ? "보직 변경" : "보직 하락";
  return (
    <div className="pop text-center">
      <Banner bg={t === "UP" ? "bg-night" : t === "DOWN" ? "bg-minor" : "bg-locker"} h={170} y={0.45}
        actors={[{ name: figureOf(p, good ? "joy" : side ? "ready" : "down"), color, h: 214, bottom: -62 }]} />
      <div className="mt-2 text-[10px] font-black uppercase tracking-[0.2em] opacity-60">
        {step.teamName} · {step.month} 종료
      </div>
      <div className="mt-1 text-[24px] font-black"
        style={{ color: side ? "#e8e2d6" : good ? "#e3c07a" : "#dba498" }}>
        {title}
      </div>
      <p className="mt-1.5 text-[12.5px] leading-relaxed opacity-85">
        {t === "UP" ? josa(`${step.move.role}(으)로 1군에 올라갑니다.`)
          : t === "DOWN" ? "2군에서 다시 준비합니다."
            : shift === "UP" ? "더 무거운 자리를 맡습니다."
              : side ? "같은 무게의 다른 자리를 맡습니다."
                : "자리를 지키지 못했습니다."}
      </p>
      <div className="mt-3 inline-flex items-center gap-2 rounded-xl bg-white/12 px-3.5 py-2 text-[12px] font-extrabold">
        <span className="opacity-70">{step.fromLabel}</span>
        <span className="opacity-50">→</span>
        <span>{step.toLabel}</span>
      </div>
    </div>
  );
}

function MonthPanel({ step, p, color }: { step: Extract<Step, { kind: "month" }> } & Who) {
  const away = step.absence;
  // 다쳐서 비운 달은 1군이든 2군이든 "출장 없음"이 아니라 부상이다
  const m = FORM_STYLE[away?.full ? "injured" : step.form];
  const pose = away?.full ? "down" : FORM_POSE[step.form];
  return (
    <div className="pop">
      <div className="relative flex min-h-[128px] flex-col justify-end pr-[104px]">
        {pose && <Side p={p} color={color} pose={pose} />}
        <span className="text-[38px] font-black leading-none">{step.label}</span>
        <span className="mt-1 text-[12px] font-bold" style={{ color: m.color }}>{m.badge}</span>
        <div className="mt-1 text-[12px] leading-snug opacity-85">{away?.full ? away.line : step.note}</div>
      </div>

      {away && (
        <div className="mt-2.5 flex items-center gap-2 rounded-xl px-3 py-2"
          style={{ background: "rgba(219,164,152,0.16)", boxShadow: "inset 0 0 0 1px rgba(219,164,152,0.4)" }}>
          <span className="text-[18px] leading-none">🏥</span>
          <div className="min-w-0 text-[12px] font-bold leading-snug">
            {away.full ? <>{away.cause} <span className="opacity-60">·</span> {away.back}</> : away.line}
            {away.how && <div className="mt-0.5 text-[11.5px] font-semibold opacity-80">{away.how}</div>}
          </div>
        </div>
      )}

      {/* 이달의 선수는 그 달의 하이라이트다 — 배지보다 크게 보여준다 */}
      {step.potm && (
        <div
          className="mt-2.5 flex items-center gap-2 rounded-xl px-3 py-2"
          style={{ background: "rgba(255,194,51,0.18)", boxShadow: "inset 0 0 0 1px rgba(255,194,51,0.45)" }}
        >
          <span className="text-[20px] leading-none">🏆</span>
          <div>
            <div className="text-[9px] font-black uppercase tracking-[0.18em]" style={{ color: "#d9ab55" }}>
              Player of the Month
            </div>
            <div className="text-[13px] font-black" style={{ color: "#d9ab55" }}>
              {step.label} 이달의 선수 선정
            </div>
          </div>
        </div>
      )}

      {!away?.full && <div className="mt-3 grid grid-cols-4 gap-1.5">
        {cells(step.line).map((c) => (
          <div key={c.k} className="rounded-xl bg-white/12 px-1 py-2 text-center">
            <div className="text-[9px] font-bold uppercase tracking-wider opacity-65">{c.k}</div>
            <div className="tabular text-[15px] font-extrabold">{c.v}</div>
          </div>
        ))}
      </div>}

      <div className="mt-3 rounded-xl bg-black/20 px-3 py-2">
        <div className="flex items-baseline justify-between gap-2 text-[9px] font-black tracking-[0.16em]">
          <span className="opacity-55">누적</span>
          {step.standing && <span className="tabular text-[10.5px] tracking-normal opacity-80">팀 {step.standing}</span>}
        </div>
        <div className="tabular mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] font-bold">
          {cells(step.cume).map((c) => (
            <span key={c.k}><span className="opacity-60">{c.k}</span> {c.v}</span>
          ))}
        </div>
      </div>

      {step.buzz && <BuzzPanel buzz={step.buzz} />}
    </div>
  );
}

/**
 * 그달의 기사와 댓글.
 *
 * 반응이 시즌 끝에 네 줄 몰려 있던 것을 **달마다** 내린 자리다.
 * 댓글은 그달 기록을 읽고 말하므로(`buzz.ts`), 무홈런인 달에 홈런
 * 이야기가 달리지 않는다.
 */
function BuzzPanel({ buzz }: { buzz: Buzz }) {
  return (
    <div className="mt-2.5 rounded-xl px-3 py-2.5"
      style={{ background: "rgba(0,0,0,0.26)", boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.09)" }}>
      <div className="text-[8.5px] font-black uppercase tracking-[0.18em] opacity-50">{buzz.outlet}</div>
      <div className="mt-0.5 text-[12.5px] font-extrabold leading-snug">{buzz.headline}</div>

      {buzz.comments.length > 0 && (
        <div className="mt-2 space-y-1 border-t border-white/10 pt-2">
          {buzz.comments.map((c, idx) => (
            <div key={idx}>
              <div className="flex gap-1.5 text-[10.5px] leading-snug">
                <span className="shrink-0 font-bold opacity-45">{c.nick}</span>
                <span className={c.hint ? "font-semibold" : "opacity-85"}
                  style={c.hint ? { color: "#e3c07a" } : undefined}>
                  {c.text}
                </span>
              </div>
              {/* 시비를 거는 댓글에는 반박이 달린다 — 실제 커뮤니티가 그렇다 */}
              {c.reply && (
                <div className="mt-0.5 flex gap-1.5 pl-3 text-[10px] leading-snug opacity-55">
                  <span className="shrink-0">↳</span>
                  <span>{c.reply}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const RANK: Record<string, number> = {
  "16강 탈락": 0, "8강": 1, "4강": 2, "준우승": 3, "우승": 4,
};

function HsPanel({ step, p, color }: { step: Extract<Step, { kind: "hs" }> } & Who) {
  const { t } = step;
  const good = RANK[t.placement] >= 3;
  return (
    <div className="pop">
      <div className="relative flex min-h-[118px] flex-col justify-end pr-[104px]">
        <Side p={p} color={color} h={118} pose={good ? "joy" : RANK[t.placement] >= 1 ? "ready" : "down"} />
        <span className="text-[26px] font-black leading-none">{t.month}월</span>
        <span className="mt-1 text-[15px] font-extrabold">{t.name}</span>
      </div>
      <div className="mt-1.5 flex items-center gap-2">
        <span className="rounded-lg px-2.5 py-1 text-[16px] font-black"
          style={{ background: good ? "rgba(255,255,255,0.92)" : "rgba(0,0,0,0.28)", color: good ? "#0e2a4d" : "#fff" }}>
          {t.placement}
        </span>
        {t.award && <span className="text-[11.5px] font-bold" style={{ color: "#e3c07a" }}>🏅 {t.award}</span>}
      </div>

      <ul className="mt-3 flex flex-col gap-1">
        {t.rounds.map((r, i) => (
          <li key={i} className="tabular flex items-center gap-2 text-[11.5px]">
            <span className="w-[34px] shrink-0 opacity-60">{r.name}</span>
            <span className="min-w-0 flex-1 truncate">vs {r.opponent}</span>
            <span className={`font-extrabold ${r.won ? "" : "opacity-60"}`}>{r.won ? "승" : "패"} {r.score}</span>
          </li>
        ))}
      </ul>

      <div className="mt-3 rounded-xl bg-black/20 px-3 py-2">
        <div className="text-[9px] font-black uppercase tracking-[0.16em] opacity-55">대회 성적</div>
        <div className="tabular mt-0.5 flex flex-wrap gap-x-3 text-[11.5px] font-bold">
          {cells(t.line).map((c) => (
            <span key={c.k}><span className="opacity-60">{c.k}</span> {c.v}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** 올스타전 · 국제대회 단일 경기 */
function GamePanel({ step, p, color }: { step: Extract<Step, { kind: "game" }> } & Who) {
  return (
    <div className="pop">
      <div className="relative flex min-h-[118px] flex-col justify-end pr-[104px]">
        <Side p={p} color={color} h={118} pose={step.won ? "joy" : "down"} />
      <div className="text-[10px] font-black uppercase tracking-[0.16em] opacity-60">{step.tag}</div>
      <div className="mt-0.5 flex items-baseline gap-2">
        <span className="text-[17px] font-black">{step.round}</span>
        {step.mvp && <span className="text-[11px] font-black" style={{ color: "#e3c07a" }}>🌟 MVP</span>}
      </div>
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-3">
        <span className="min-w-0 flex-1 truncate text-[15px] font-extrabold">vs {step.opponent}</span>
        <span className={`tabular rounded-lg px-2.5 py-1 text-[15px] font-black ${
          step.won ? "bg-white text-[#0e2a4d]" : "bg-black/35"
        }`}>
          {step.won ? "승" : "패"} {step.score}
        </span>
      </div>

      <div className="mt-3 rounded-xl bg-black/20 px-3 py-2">
        <div className="text-[9px] font-black uppercase tracking-[0.16em] opacity-55">개인 기록</div>
        {step.appeared === false ? (
          <div className="mt-0.5 text-[11.5px] font-bold opacity-60">등판 없음 (벤치 대기)</div>
        ) : (
          <div className="tabular mt-0.5 flex flex-wrap gap-x-3 text-[11.5px] font-bold">
            {cells(step.line).map((c) => (
              <span key={c.k}><span className="opacity-60">{c.k}</span> {c.v}</span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function CardPanel({ step, p, color }: { step: Extract<Step, { kind: "card" }> } & Who) {
  return (
    <div className="pop py-3 text-center">
      {step.scene
        ? <Banner scene={step.scene} p={p} color={color} h={340} />
        : <div className="text-[40px] leading-none">{step.icon}</div>}
      <div className="mt-2 text-[19px] font-black">{step.title}</div>
      <div className="mt-1 text-[12.5px] opacity-80">{step.body}</div>
    </div>
  );
}

function RoundPanel({ step, p, color }: { step: Extract<Step, { kind: "round" }> } & Who) {
  return (
    <div className="pop py-2">
      <Banner bg="bg-night" h={170} y={0.45} className="mb-3"
        actors={[{ name: figureOf(p, step.win ? "joy" : "down"), color, h: 214, bottom: -62 }]} />
      <div className="text-[11px] font-black uppercase tracking-[0.16em] opacity-60">{step.name}</div>
      <div className="mt-1 flex items-center justify-between gap-3">
        <span className="min-w-0 flex-1 truncate text-[15px] font-extrabold">vs {step.opponent}</span>
        <span className={`rounded-lg px-2.5 py-1 text-[15px] font-black ${step.win ? "bg-white text-[#0e2a4d]" : "bg-black/35"}`}>
          {step.win ? "승리" : "패배"}
        </span>
      </div>
      <div className="tabular mt-1.5 text-[12.5px] opacity-80">시리즈 전적 {step.score}{evenNote(step.score)}</div>
      <div className="mt-3 rounded-xl bg-black/20 px-3 py-2">
        <div className="text-[11px] font-bold opacity-60">시리즈 내 기록</div>
        <div className="tabular mt-0.5 flex flex-wrap gap-x-3 text-[12px] font-bold">
          {cells(step.line).map((c) => <span key={c.k}><span className="opacity-60">{c.k}</span> {c.v}</span>)}
        </div>
      </div>
    </div>
  );
}

export type { HitterLine };
