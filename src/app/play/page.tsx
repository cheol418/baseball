"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useBack } from "@/components/toss";
import { AbilityBar, AppBar, Column, Container, Empty, Fold, Pill, Section, SeasonProgress } from "@/components/ui";
import { Broadcast, type BroadcastKind } from "@/components/broadcast";
import { CheerOverlay } from "@/components/cheer";
import { FastBar, FastRecap } from "@/components/fast";
import { InjuryHelpSheet, StatHelpSheet, type HelpId } from "@/components/stathelp";
import { injuryRisk, riskWord } from "@/lib/injury";
import type { StatId } from "@/lib/stathelp";
import { KeyStats, SeasonTable, fmt2, fmt3, fmtIP } from "@/components/stats";
import {
  FA_SERVICE, MAX_SALARY, MILITARY_DEADLINE, MILITARY_OPTIONS, advance,
  canRetrySangmu, canVolunteer, careerTotals, computeHof, draftForecast, formatMoney, sangmuOdds,
  seasonsAtLevel,
  retirementHonors, type Action,
  faGradeOf,
  canDuel,
  campRate, collegeKey,
} from "@/lib/career";
import { collegeOffers, collegeShare, type CollegeTier } from "@/lib/school";
import { foeOf } from "@/lib/duel";
import { duelKey, openDuel } from "@/lib/duelkeep";
import { lifeBreak, seasonBreak, startBreaks } from "@/lib/adbreak";
import { shareCard } from "@/lib/card";
import { KeepNudge } from "@/components/cloud";
import { Waiting } from "@/components/waiting";
import { ShareCardBox } from "@/components/share";
import { fastForward, type FastResult } from "@/lib/fast";
import { fanFeed, seasonHeadline } from "@/lib/flavor";
import { farewellScene, honorLine, whyOf } from "@/lib/farewell";
import { HOF_CUT, HOF_WAIT, legacyContext, secondLifeOptions } from "@/lib/legacy";
import { evenNote } from "@/lib/postseason";
import { allTimeRanks, nickname } from "@/lib/records";
import { canQuitNational, isAgeEligible, TOURNAMENTS } from "@/lib/national";
import {
  abilityKeys, armSlotById, DEV_RATE_LABEL, gradeOf, keepsStyle, styleOf,
  HELL_LIMIT, hellOdds,
  HAND_LABEL, overall, platoonProfile, POSITION_LABEL, scoutedOverall,
  scoutedPotential, traitById,
} from "@/lib/player";
import { isHitterLine, MAJOR_TITLES, subtractLine, titleOfStat } from "@/lib/sim";
import { chosenResolve, RESOLVES } from "@/lib/resolve";
import { myRankAmong } from "@/lib/rivals";
import { monthsLeft, serviceOptions } from "@/lib/military";
import { abilityById } from "@/lib/ability";
import { blockerOf, competesWith, mateLabel, mateRole, SLOT_LABEL } from "@/lib/squad";
import { managerFit, managerStyle, managerView } from "@/lib/manager";
import { powerOf, powerTrend, projectedRanks, rankOf, teamPhase } from "@/lib/league";
import { josa } from "@/lib/josa";
import { answerOf, INTERVIEWS, mediaContext } from "@/lib/media";
import { saveGame, useGame } from "@/lib/storage";
import { isFranchiseRole } from "@/lib/roles";
import { useBgm, useSfxOnce } from "@/lib/sound";
import type { SfxName } from "@/lib/soundlist";
import { teamById } from "@/lib/teams";
import { ask, IN_TOSS } from "@/lib/toss";
import { Emblem } from "@/components/emblem";
import { BottomBar, NavIcon } from "@/components/homenav";
import { useHoldSaveAsk } from "@/components/savefull";
import { StandingsFold } from "@/components/standings";
import { SubTabs } from "@/components/ui";
import { ClutchCard, ClutchReveal } from "@/components/clutch";
import { Avatar, Banner, HeroArt, PlayerBanner, ShotBanner } from "@/components/art";
import { eventShot,
  exitShot, farewellOf, farewellShot, groundOf, homeOf, managerArt, mateArt, NATIONAL_COLOR, noticeShot, SCHOOL_COLOR, seasonShot, type Shot,
} from "@/lib/art";
import {
  MILITARY_LABEL, type GameState, type HitterLine, type HofVote, type IntlResult,
  type Notice, type PitcherLine,
  type SeasonRecord, type StatLine,
} from "@/lib/types";

type Tab = "season" | "career" | "player" | "log";

const CHAIN_LABEL: Record<string, string> = {
  FIRST_CALLUP: "첫 콜업 적응",
  INJURY_RETURN: "재활 계획",
  POSITION_CHANGE: "포지션 전환",
  TURNING_POINT: "커리어 전환점",
  NEW_PITCH: "새 구종",
  SWING_CHANGE: "타격폼 수정",
  CAPTAINCY: "주장 완장",
  ENDORSEMENT: "광고 촬영",
  MENTORING: "후배 지도",
  SLUMP_TALK: "부진 탈출",
  OVERSEAS_LOOK: "해외의 눈",
  SPEED_SHIFT: "중견수 전환",
  ROLE_SWITCH: "보직 전환",
};

/*
 * 세이브 id는 **쿼리로 받는다**(`/play?id=...`).
 * 경로 매개변수(`/play/[id]`)로 두면 id가 런타임 생성이라 미리 알 수 없어
 * 정적 빌드(`output: "export"`)가 만들 페이지가 없다 — 앱으로 감쌀 번들이 안 나온다.
 * `useSearchParams`는 정적 렌더에서 Suspense 경계를 요구하므로 한 겹 두른다.
 */
export default function PlayPage() {
  return (
    <Suspense fallback={<Waiting />}>
      <PlayScreen />
    </Suspense>
  );
}

const PLAY_TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "season", label: "시즌", icon: <NavIcon d="M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M6 5.5c3 3.5 3 9.500 0 13M18 5.500c-3 3.500-3 9.500 0 13" /> },
  { id: "career", label: "커리어", icon: <NavIcon d="M4 20V10M10 20V4M16 20v-7M21 20H3" /> },
  { id: "player", label: "선수", icon: <NavIcon d="M8 4 3 7l2 5 2-1v9h10v-9l2 1 2-5-5-3-4 4zM12 8v12" /> },
  { id: "log", label: "기록", icon: <NavIcon d="M6 3h12v18H6zM9 8h6M9 12h6M9 16h4" /> },
];

/** 그림을 거는 단계 — 같은 사람이 머리와 장면에 두 번 크게 서지 않게 한다 */
const SCENE_PHASES = new Set<GameState["phase"]>(["DRAFT", "MILITARY_CHOICE", "MILITARY_SEASON", "INTERVIEW", "NEGOTIATION", "RETIRE_CHOICE",
  "HS_SEASON", "COLLEGE_SEASON", "SPRING_CAMP", "FIRST_HALF", "POSTSEASON", "INTERNATIONAL", "FA"]);

function PlayScreen() {
  const id = useSearchParams().get("id") ?? "";
  const { game: g, hydrated } = useGame(id);
  const [tab, setTabRaw] = useState<Tab>("season");
  const setTab = (t: Tab) => { setTabRaw(t); window.scrollTo(0, 0); };
  const [busy, setBusy] = useState(false);
  /**
   * 재생할 중계 큐. 국제대회는 리그 일정과 섞지 않고 뒤에 따로 붙인다 —
   * 같은 진행 바에 넣으면 남은 칸 수가 예선 탈락인지 결승인지를 미리 알려준다.
   */
  const [animQueue, setAnimQueue] = useState<BroadcastKind[]>([]);
  // 중계 도중 새로고침하면 animQueue가 비지만 phase는 HALF_REVIEW로 남는다 —
  // 그 경우 중계를 다시 틀어 판정까지 이어지게 한다
  // 빠른 진행의 요약이 떠 있는 동안에는 뒤에서 중계를 틀지 않는다
  const [recap, setRecap] = useState<FastResult | null>(null);
  /** 눌러 본 숫자의 설명 */
  const [help, setHelp] = useState<HelpId | null>(null);
  // 캠프에서는 아직 정하지 않은 각오로도 위험을 견줘 본다
  const [tryResolve, setTryResolve] = useState<string | null>(null);
  const openRisk = useCallback((resolveId?: string | null) => { setTryResolve(resolveId ?? null); setHelp("injury"); }, []);
  const closeHelp = useCallback(() => setHelp(null), []);
  const anim: BroadcastKind | null = recap ? null : animQueue[0]
    ?? (g?.phase === "HALF_REVIEW" ? (g.liveHalf === "H2" ? "H2" : "H1") : null);

  // 가을야구·대회·학교의 중계는 phase로 되살릴 수 없다 — 직접 치르던 승부가 있으면 그 중계를 다시 건다
  const [checked, setChecked] = useState("");
  if (g && checked !== g.id) {
    setChecked(g.id);
    const at = openDuel(g)?.where;
    // 개막 전 대회(WBC) 뒤에는 전반기 중계가 남아 있다 — 빼먹으면 대회가 끝나자마자 올스타로 넘어간다 (실제로 겪음)
    if (at && at !== "AS") setAnimQueue([at === "AM" ? "HS" : at, ...(at === "INTL" && g.phase === "HALF_REVIEW" ? [g.liveHalf === "H2" ? "H2" as const : "H1" as const] : [])]);
  }

  const run = (action: Action) => {
    if (busy || !g) return;
    setBusy(true);
    const current = g;
    setTimeout(() => {
      const next = advance(current, action);
      saveGame(next);
      setBusy(false);
      seasonBreak(current, next);
      /**
       * 중계 도중에 일어나는 액션(승부처)은 큐를 건드리면 안 된다.
       * 새로 계산하면 빈 큐가 되어 보고 있던 중계가 통째로 사라진다 —
       * 가을야구·국제대회처럼 phase로 되살릴 수 없는 중계는 결과도 못 보고 끝난다.
       */
      if (action.type === "RESOLVE_CLUTCH") {
        // 올스타전 승부처는 화면 중간에 있다 — 맨 위로 올리면 결과 장면이 화면 밖에서 지나간다 (실제로 겪음)
        if (action.where === "AS") {
          requestAnimationFrame(() => document.getElementById("clutch-reveal")?.scrollIntoView({ block: "start" }));
        } else window.scrollTo({ top: 0, behavior: "auto" });
        return;
      }

      const kind: BroadcastKind | null =
        action.type === "PLAY_FIRST_HALF" ? "H1"
        : action.type === "PLAY_SECOND_HALF" ? "H2"
        : action.type === "PLAY_POSTSEASON" ? "PS"
        : action.type === "SIM_AMATEUR" ? "HS" : null;

      // 이번 구간에 국제대회가 치러졌다면 리그 중계 뒤에 이어 붙인다
      const intl = next.intlResults.find((r) => r.year === next.year);
      const played = intl && !current.intlResults.some(
        (r) => r.year === intl.year && r.tournamentId === intl.tournamentId);
      const queue: BroadcastKind[] = [];
      if (kind) queue.push(kind);
      if (played) {
        // 개막 전에 열리는 대회(WBC)는 전반기보다 앞에 온다
        if (TOURNAMENTS[intl.tournamentId].slot === "PRE") queue.unshift("INTL");
        else queue.push("INTL");
      }
      setAnimQueue(queue);
      window.scrollTo({ top: 0, behavior: queue.length ? "auto" : "smooth" });
    }, 340);
  };

  const runFast = () => {
    if (busy || !g) return;
    setBusy(true);
    setTimeout(() => {
      const r = fastForward(g);
      saveGame(r.state);
      seasonBreak(g, r.state);
      setAnimQueue([]);
      setRecap(r);
      setBusy(false);
      window.scrollTo(0, 0);
    }, 340);
  };

  // 중계의 곡은 중계가, 승부처의 곡은 승부처가 덮는다
  useBgm(!g ? null : g.phase === "RETIRED" || g.phase === "RETIRE_CHOICE" || g.phase === "SECOND_LIFE" ? "farewell" : "lounge");

  useHoldSaveAsk(anim !== null);
  useEffect(startBreaks, []);

  // 통보는 중계가 끝난 뒤에 띄운다 (중계 중에 덮으면 경기를 가린다)
  const notice = !anim && !recap ? g?.notices?.[0] ?? null : null;
  const dismissNotice = () => {
    if (!g) return;
    saveGame({ ...g, notices: (g.notices ?? []).slice(1) });
  };

  if (!hydrated) return <Waiting />;
  if (!g) {
    return (
      <main>
        <AppBar title="선수를 찾을 수 없음" back="/" />
        <Section><Empty>저장된 기록이 없습니다.<br /><Link href="/" className="underline">홈으로 돌아가기</Link></Empty></Section>
      </main>
    );
  }

  const p = g.player;
  const last = g.lastSeasonIndex !== null ? g.seasons[g.lastSeasonIndex] : null;
  const headerTeamId = g.phase === "RETIRED" ? last?.teamId : g.contract?.teamId;
  const team = headerTeamId && headerTeamId !== "-" ? teamById(headerTeamId) : null;
  const ovr = overall(p);
  // 지금 어디 소속인지 — 시즌이 확정됐으면 올 시즌, 아니면 직전 시즌 기준
  // 중계 중에는 내린다 — 아직 안 본 달의 기록으로 붙은 별명일 수 있다
  const nick = anim ? null : nickname(g);
  /**
   * 은퇴한 선수에게 "1군 필승조"를 계속 달아두면 아직 뛰는 사람처럼 읽힌다.
   * 마지막 소속은 커리어 요약이 말해주므로, 헤더는 지금의 신분만 말한다.
   */
  const retired = g.phase === "RETIRED" || g.phase === "SECOND_LIFE";
  /**
   * 중계가 도는 동안에는 헤더의 입지 배지를 내린다.
   *
   * `g.seasonLevel`은 **반기가 다 끝난 뒤**의 소속이다. 7월 2군 경기를 보고
   * 있는데 머리 위에 "1군 추격조"가 붙어 있으면, 화면이 결과를 앞질러 말하고
   * 지금 보는 것과도 부딪힌다. (실제로 겪음)
   * 지금 어디 있는지는 중계 안의 Live 배지가 달별로 말해준다.
   */
  /**
   * **프로 계약을 맺었으면 고교 시절 배지는 내린다.**
   *
   * 아직 시즌이 열리지 않은 사이(`seasonLevel`이 비어 있는 입단 직후)에는
   * 지난 시즌으로 되짚는데, 그 지난 시즌이 고교·대학이면 구단 이름 옆에
   * **"고교 주전"**이 붙는다 — 프로 구단 소속인데 고교 주전이라고 적혀
   * 스프링캠프 내내 남아 있었다 (실제로 겪음).
   * 보직은 계약이 알고 있으므로 그걸 쓰고, 소속은 비워 둔다.
   */
  const lastWasAmateur = last?.level === "HS" || last?.level === "COLLEGE";
  // 대학에 막 들어간 해도 마찬가지다 — "한강대 야구부 · 고교 주전"이 된다
  const stale = !g.seasonLevel && lastWasAmateur && (!!g.contract || (g.phase === "COLLEGE_SEASON" && last?.level === "HS"));
  const beforeAir = !!recap && g.phase === "HALF_REVIEW"; // 요약이 중계보다 앞서 말하지 않게
  const levelNow = retired || anim || beforeAir || stale ? null : g.seasonLevel ?? last?.level ?? null;
  const roleNow = retired || anim || beforeAir
    ? null
    : stale
      ? (g.contract?.role ?? null)
      : g.seasonRole ?? last?.role ?? g.contract?.role ?? null;
  // 프로 연차 — 1군·2군을 가리지 않고 프로에서 보낸 시즌 수 (진행 중인 시즌 포함)
  const proSeasons = g.seasons.filter((r) => r.level === "KBO" || r.level === "MINOR" || r.level === "ARMY").length;
  // 총평에서는 올해 기록이 이미 seasons에 들어 있다 — 더하면 첫해가 "2년차"가 된다
  const thisYearDone = g.seasons.some((r) => r.year === g.year && r.level !== "HS" && r.level !== "COLLEGE");
  // 중계 중과 은퇴 뒤에는 머리를 낮춘다 — 바로 아래에 같은 사람이 크게 서 있다
  // 기록을 보는 탭도 낮춘다. 장면이 크게 걸리는 단계도 같다 — 머리를 낮춰야 그림과 선택지가 한 화면에 들어온다
  const hero = !anim && !retired && (tab === "season"
    ? !SCENE_PHASES.has(g.phase) && !(g.phase === "SEASON_END" && last && seasonShot(last)) : tab === "player");
  const proYears = retired ? proSeasons : g.contract ? proSeasons + (g.seasonLevel && !thisYearDone ? 1 : 0) : 0;

  const club = team ? team.name
    : g.military === "SANGMU" || g.military === "ACTIVE" ? "군 복무"
    : g.phase === "COLLEGE_SEASON" || g.seasons.some((r) => r.level === "COLLEGE") ? `${g.college || "대학"} 야구부` : "고교 야구부";
  // 부대에 있는 동안 "1군 주전"이 붙어 있으면 어디 있는지 알 수 없다
  const serving = g.military === "SANGMU" || g.military === "ACTIVE";
  const who = [
    POSITION_LABEL[p.position], styleOf(p).name, `${p.age}세`, `${HAND_LABEL[p.throws]}투${HAND_LABEL[p.bats]}타`,
    ...(proYears > 0 ? [`프로 ${proYears}년차`] : []),
  ];

  return (
    <main className="screen">
      {notice?.cheers?.length ? (
        <CheerOverlay key={notice.id} notice={notice} p={p} color={team?.color ?? SCHOOL_COLOR}
          soundKey={`${g.id}|${notice.id}`} onClose={dismissNotice} />
      ) : notice && <NoticeOverlay g={g} notice={notice} onClose={dismissNotice} />}
      {recap && <FastRecap key={`${recap.year}|${recap.state.phase}`} r={recap} busy={busy} onAgain={runFast} onClose={() => setRecap(null)} />}
      {!anim && !recap && g.phase === "EVENT" && g.pendingEvent && (
        <EventModal g={g} ev={g.pendingEvent} busy={busy} run={run} />
      )}
      {help === "injury" && (
        <InjuryHelpSheet p={p} pro={!!g.contract} resolveId={tryResolve ?? g.seasonResolve} perks={g.perks} onClose={closeHelp} />
      )}
      {help && help !== "injury" && (
        <StatHelpSheet id={help} pro={!!g.contract || retired || g.seasons.some((r) => r.level !== "HS" && r.level !== "COLLEGE")} onClose={closeHelp}
          value={help === "fame" ? p.fame : help === "condition" ? p.condition : help === "trust" ? g.trust : g.teammate} />
      )}
      {!anim && g.rookieDeal && (
        <SignModal g={g} onSign={() => saveGame({ ...g, rookieDeal: null })} />
      )}
      <AppBar
        title={`${p.name} · ${g.year}년`}
        back="/"
        // 토스에서는 오른쪽을 토스 단추가 쓴다. 이름을 남기고 아래 숫자판에도 있는 OVR을 내린다
        right={!IN_TOSS && <span className="rounded-full bg-white/15 px-2 py-[3px] text-[10px] font-black">{gradeOf(ovr)} {ovr}</span>}
      />

      {/*
        중계가 도는 동안에는 머리를 낮춘다 — 그림을 그대로 두면 정작 중계가
        첫 화면 아래로 밀려난다. 같은 선수가 중계 안에도 서 있다.
      */}
      <div
        className="pinstripe relative overflow-hidden"
        style={{ backgroundColor: team?.color ?? SCHOOL_COLOR }}
      >
        {hero && <HeroArt p={p} color={team?.color ?? SCHOOL_COLOR} />}
        <Container className="relative px-4 py-4">
        <div className={`flex gap-3 text-white ${hero ? "min-h-[118px] items-end" : "items-center"}`}>
          <div className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-[22px] font-black jersey">
            {p.number}
            {team && (
              <span className="absolute -bottom-2 -right-2 flex rounded-full bg-white p-[2px] shadow">
                <Emblem teamId={team.id} size={18} />
              </span>
            )}
          </div>
          {/* 오른쪽은 얼굴 자리다 — 글은 그 앞에서 멈춘다 */}
          <div className="min-w-0 flex-1" style={hero ? { maxWidth: "calc(100% - 184px)" } : undefined}>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`truncate font-black ${hero ? "text-[25px] leading-tight" : "text-[18px]"}`}>{p.name}</span>
              {nick && (
                <span className="shrink-0 rounded bg-white/20 px-1.5 py-[2px] text-[10px] font-extrabold">
                  {nick}
                </span>
              )}
              {retired ? (
                <span className="shrink-0 rounded bg-white/20 px-1.5 py-[2px] text-[10px] font-extrabold">은퇴</span>
              ) : levelNow && !serving && <LevelBadge level={levelNow} role={roleNow} />}
              {serving && (
                <span className="rounded bg-white/20 px-1.5 py-[1px] text-[9.5px] font-bold">
                  🪖 {g.military === "SANGMU" ? "상무" : "현역"} 복무중
                </span>
              )}
            </div>
            {hero ? (
              <div className="mt-1 whitespace-nowrap text-[11px] font-semibold leading-[1.45]" style={{ textShadow: "0 1px 3px rgba(4,12,24,.8)" }}>
                <div>{club}</div>
                <div>{who.slice(0, 2).join(" · ")}</div>
                <div>{who.slice(2).join(" · ")}</div>
              </div>
            ) : (
              <div className="mt-0.5 text-[11.5px] opacity-85">
                {[club, ...who].map((w, i) => <span key={w} className="inline-block whitespace-pre">{w}{i < who.length ? " · " : ""}</span>)}
              </div>
            )}
          </div>
        </div>
        {/* 중계 중에는 숫자판을 내린다 — 승부처 선택지 네 개가 한 화면에 들어와야 한다 */}
        <div className={`mt-3 grid-cols-4 gap-1.5 text-white ${anim ? "hidden" : "grid"}`}>
          {/* 학생에게는 연봉도 구단도 없다 */}
          {g.contract ? <MiniStat label="연봉" value={formatMoney(g.contract.salary)} />
            : <MiniStat label="인지도" value={`${Math.round(p.fame)}`} onHelp={() => setHelp("fame")} />}
          <MiniStat label="OVR" value={`${gradeOf(ovr)} ${ovr}`} />
          <MiniStat label={g.contract ? "구단 신뢰" : "감독 신뢰"} value={`${Math.round(g.trust)}`} onHelp={() => setHelp("trust")} />
          {g.military === "PENDING" ? (
            <MiniStat label="병역" value={`D-${Math.max(0, MILITARY_DEADLINE - p.age)}년`} alert />
          ) : g.military === "EXEMPT" ? (
            <MiniStat label="병역" value="면제" />
          ) : g.military === "DONE" ? (
            <MiniStat label="인지도" value={`${Math.round(p.fame)}`} onHelp={() => setHelp("fame")} />
          ) : (
            <MiniStat label="병역" value={g.military === "SANGMU" ? "상무" : "현역"} alert />
          )}
        </div>
        </Container>
        <div className="seam-line" />
      </div>

      <Container className="flex-1 pb-4">
        {tab === "season" && !anim && (
          <SeasonProgress
            phase={g.phase}
            year={g.year}
            extra={g.pendingTournament && g.intlJoined
              ? `${TOURNAMENTS[g.pendingTournament].short} 대표팀`
              : g.military === "SANGMU" || g.military === "ACTIVE" ? "복무 중" : null}
          />
        )}
        {tab === "season" && !anim && <FastBar g={g} busy={busy} onFast={runFast} />}
        {/* 중계 앞에서 멈췄으면 뒤를 비워 둔다 — 그 단계의 화면은 중계뿐이다 (은퇴 화면이 비쳤다) */}
        {tab === "season" && !(recap && g.phase === "HALF_REVIEW") && (
          anim ? (
            <Broadcast
              key={anim} g={g} kind={anim} busy={busy}
              onAction={(a) => run(a)}
              onDone={() => {
                setAnimQueue((q) => q.slice(1));
                // 중계가 끝나야 반기 판정을 한다 — 승부처까지 반영된 기록으로
                if (animQueue.length <= 1 && g.phase === "HALF_REVIEW") run({ type: "FINISH_HALF" });
              }}
            />
          ) : (
            <div key={g.phase} className="stage">
              <div className="min-w-0">
                {(g.phase === "SEASON_END" || g.phase === "PATH_CHOICE" || g.phase === "DRAFT") && <SeasonReview g={g} onRisk={openRisk} />}
                <ActionCard g={g} busy={busy} run={run} onRisk={openRisk} />
              </div>
            </div>
          )
        )}
        {tab === "career" && <CareerTab g={g} />}
        {tab === "player" && <Column><PlayerTab g={g} onHelp={setHelp} onRisk={openRisk} /></Column>}
        {tab === "log" && <Column><TimelineTab g={g} /></Column>}
      </Container>
      {/*
        메뉴는 아래에 둔다 — 위에 두면 이름표·진행 바와 겹겹이 쌓여
        정작 그 화면의 할 일이 첫 화면 밖으로 밀린다.
      */}
      {!anim && (
        <BottomBar items={PLAY_TABS.map((t) => ({ ...t, on: tab === t.id, onClick: () => setTab(t.id) }))} />
      )}
    </main>
  );
}

export const LEVEL_SHORT: Record<string, string> = {
  KBO: "1군", MINOR: "2군", ARMY: "군", COLLEGE: "대학", HS: "고교",
};

/** 지금 1군인지 2군인지 — 가장 자주 확인하게 되는 정보라 이름 옆에 붙인다 */
function LevelBadge({ level, role }: { level: string; role: string | null }) {
  const short = LEVEL_SHORT[level] ?? level;
  const first = level === "KBO";
  // 팀의 간판은 금색으로 따로 보인다
  const franchise = first && isFranchiseRole(role);
  return (
    <span
      className="shrink-0 rounded px-1.5 py-[2px] text-[9.5px] font-black"
      style={{
        background: franchise ? "var(--gold)" : first ? "rgba(255,255,255,0.92)" : "rgba(0,0,0,0.28)",
        color: first ? "#0e2a4d" : "rgba(255,255,255,0.92)",
      }}
    >
      {franchise ? "★ " : ""}{short}{role && level !== "ARMY" ? ` ${role}` : ""}
    </span>
  );
}

function MiniStat({ label, value, alert, onHelp }: { label: string; value: string; alert?: boolean; onHelp?: () => void }) {
  const box = `rounded-lg px-1.5 py-1.5 text-center ${alert ? "bg-black/60 ring-1 ring-white/35" : "bg-black/50"}`;
  const inner = (
    <>
      <div className="whitespace-nowrap text-[9.5px] font-black uppercase tracking-[0.08em]"><span className="opacity-70">{label}</span>{onHelp && <HelpMark />}</div>
      <div className="scoreboard-num whitespace-nowrap text-[13px] font-black max-[340px]:text-[12px] max-[340px]:tracking-tight">{value}</div>
    </>
  );
  return onHelp
    ? <button type="button" onClick={onHelp} aria-label={`${label} ${value} 설명 보기`} className={box}>{inner}</button>
    : <div className={box}>{inner}</div>;
}

/** 누르면 설명이 있다는 표시 */
function HelpMark() {
  return <span aria-hidden className="ml-[3px] inline-flex h-[11px] w-[11px] items-center justify-center rounded-full border border-current align-[1px] text-[8px] font-black leading-none tracking-normal opacity-80">?</span>;
}

/* ================================================================== */
/* 상단 결과 패널 — 성적이 항상 액션보다 위에 온다                        */
/* ================================================================== */

function SeasonReview({ g, onRisk }: { g: GameState; onRisk: () => void }) {
  const last = g.lastSeasonIndex !== null ? g.seasons[g.lastSeasonIndex] : null;
  const [view, setView] = useState<"line" | "games" | "buzz">("line");
  const shot = last && seasonShot(last);
  useSfxOnce(shot ? `${g.id}|${last.year}|review` : null, 
    // 우승의 함성은 중계가 이미 질렀다 — 같은 소식에 팡파르를 두 번 울리지 않는다
    // 축하 화면이 떠 있으면 거기서 울린다
    () => g.notices?.some((n) => n.cheers) ? [] : last!.champion ? [["cheer", 0.2]] : [["good"], ["cheer", 0.35]]);
  if (!last) return null;
  const ovrNow = overall(g.player);
  const delta = ovrNow - g.ovrAtSeasonStart;
  const amateur = last.level === "HS" || last.level === "COLLEGE";

  return (
    <Section eyebrow="Season Review" title={`${last.year} 시즌 결과`}>
      {/* 성적·경기·반응을 한 줄로 늘어놓으면 두 화면이 넘는다 — 볼 것을 골라 본다 */}
      <SubTabs value={view} onChange={setView} items={[
        { id: "line", label: "성적" },
        { id: "games", label: amateur ? "전국대회" : "경기별" },
        { id: "buzz", label: amateur ? "주변의 평가" : "팬 반응" },
      ]} />
      <div key={view} className="card rise overflow-hidden px-4 py-4">
        {view === "line" && (<>
        {seasonShot(last) && (
          <Banner scene={seasonShot(last)!} p={g.player} color={teamById(last.teamId)?.color} h={310} rounded={false} className="-mx-4 -mt-4 mb-3.5">
            <div className="text-[18px] font-black">
              {last.champion ? "한국시리즈 우승" : last.awards.slice(0, 2).join(" · ")}
            </div>
          </Banner>
        )}
        <div className="text-[15px] font-black">{seasonHeadline(last)}</div>
        <div className="mt-2 mb-3 flex flex-wrap items-center gap-1.5">
          <Pill tone="brand">{!amateur && <Emblem teamId={last.teamId} size={13} className="mr-1 -ml-0.5 align-[-2px]" />}{last.teamName}</Pill>
          <Pill>{last.role}</Pill>
          {last.byLevel
            ? <Pill>1군 · 2군</Pill>
            : last.level === "MINOR" && <Pill>2군</Pill>}
          {last.level === "ARMY" && <Pill tone="danger">🪖 복무</Pill>}
          {last.allStar && <Pill tone="gold">⭐ 올스타</Pill>}
          {last.teamRank && <Pill tone={last.teamRank <= 3 ? "gold" : "neutral"}>정규시즌 {last.teamRank}위{last.teamWL ? ` · ${last.teamWL}` : ""}</Pill>}
          {last.champion && <Pill tone="gold">🏆 한국시리즈 우승</Pill>}
        </div>

        <KeyStats line={last.line} awards={last.awards} />

        {(last.awards.length > 0 || last.potm?.length) && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {last.awards.map((a) => <Pill key={a} tone="gold">🏅 {a}</Pill>)}
            {last.potm?.length ? (
              <Pill tone="gold">🏆 이달의 선수 {last.potm.length}회 ({last.potm.join(" · ")})</Pill>
            ) : null}
          </div>
        )}
        {last.goal && (
          <div className={`mt-3 rounded-lg px-3 py-2 text-[11.5px] font-semibold ${
            last.goal.met ? "bg-[var(--brand)]/8 text-[var(--brand)]" : "bg-[var(--danger)]/8 text-[var(--danger)]"
          }`}>
            🎯 구단 목표 «{last.goal.label}» {last.goal.met ? "달성" : "미달"}
            {!last.goal.met && last.goal.reason && (
              <span className="ml-1 font-semibold opacity-75">— {last.goal.reason}</span>
            )}
          </div>
        )}
        {((last.feats?.length ?? 0) + (last.milestones?.length ?? 0)) > 0 && (
          <div className="mt-3 rounded-xl bg-[var(--gold)]/10 px-3 py-2.5">
            <div className="eyebrow mb-1.5" style={{ color: "var(--gold)" }}>대기록</div>
            <ul className="flex flex-col gap-1">
              {last.milestones?.map((m) => (
                <li key={m} className="text-[12px] font-extrabold text-[var(--gold)]">🗿 {m}</li>
              ))}
              {last.feats?.map((f) => (
                <li key={f} className="text-[12px] font-extrabold text-[var(--gold)]">✨ {f}</li>
              ))}
            </ul>
          </div>
        )}
        {last.hurt && <HurtCard rec={last} onRisk={g.phase === "SEASON_END" ? onRisk : undefined} />}
        {!last.hurt && last.note && (
          <p className="mt-3 rounded-lg bg-[var(--danger)]/8 px-3 py-2 text-[11.5px] text-[var(--danger)]">{last.note}</p>
        )}

        <div className="mt-3 flex items-center justify-between rounded-xl bg-[var(--surface-2)] px-3 py-2.5">
          <span className="eyebrow">OVR 변화</span>
          <span className="tabular text-[14px] font-extrabold">
            {g.ovrAtSeasonStart} <span className="text-[var(--ink-3)]">→</span>{" "}
            <span style={{ color: delta > 0 ? "var(--brand-2)" : delta < 0 ? "var(--danger)" : "inherit" }}>
              {ovrNow}{delta !== 0 && ` (${delta > 0 ? "+" : ""}${delta})`}
            </span>
          </span>
        </div>
        </>)}

        {view === "games" && (<>
        {last.tournaments && last.tournaments.length > 0 && (
          <div className="mt-3 rounded-xl bg-[var(--surface-2)] px-3 py-2.5">
            <div className="eyebrow mb-2">{last.level === "COLLEGE" ? "대학" : "고교"} 전국대회</div>
            <ul className="flex flex-col gap-1.5">
              {last.tournaments.map((t) => (
                <li key={t.id} className="flex items-center gap-2 text-[12px]">
                  <span className="tabular w-[26px] shrink-0 text-[var(--ink-3)]">{t.month}월</span>
                  <span className="min-w-0 flex-1 truncate font-bold">{t.name}</span>
                  {t.award && <Pill tone="gold">🏅 {t.award}</Pill>}
                  <span className={`shrink-0 font-extrabold ${
                    t.placement === "우승" ? "text-[var(--gold)]"
                    : t.placement === "준우승" ? "text-[var(--brand)]" : "text-[var(--ink-2)]"
                  }`}>{t.placement}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {last.half && last.half.g > 0 && <SplitBox rec={last} />}
        {last.ps && <PostseasonBox rec={last} />}
        {last.allStarGame && (
          <div className="mt-3 rounded-xl bg-[var(--surface-2)] px-3 py-2.5">
            <div className="eyebrow mb-1.5">올스타전</div>
            <div className="flex items-center gap-2">
              <span className="text-[20px]">{last.allStarGame.mvp ? "🌟" : "🎪"}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[13px] font-extrabold">
                    {last.allStarGame.side} {last.allStarGame.won ? "승리" : "패배"} {last.allStarGame.score}
                  </span>
                  {last.allStarGame.mvp && <Pill tone="gold">MVP</Pill>}
                </div>
                <div className="mt-0.5 text-[11.5px] text-[var(--ink-3)]">vs {last.allStarGame.opponent}</div>
              </div>
            </div>
          </div>
        )}
        {g.intlResults.filter((r) => r.year === last.year).map((r) => (
          <IntlBox key={r.tournamentId} res={r} />
        ))}
        <div className="mt-3 border-t border-[var(--line)] pt-1">
          <Fold title="상세 기록" count={isHitterLine(last.line) ? "타자" : "투수"}>
            <DetailLine line={last.line} awards={last.awards} />
          </Fold>
        </div>
        </>)}

        {view === "buzz" && (
          // 아마추어에겐 아직 팬이 없다 — 보고 있는 건 스카우트와 동네다
          <ul className="flex flex-col gap-2">
            {fanFeed(last, g.seed).map((c, i) => (
              <li key={i} className="flex gap-2 rounded-xl bg-[var(--surface-2)] px-3 py-2.5 text-[12.5px] leading-relaxed text-[var(--ink-2)]">
                <span className="text-[var(--danger)]">{amateur ? "▸" : "♥"}</span>{c}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}

/** 전반기 / 후반기 비교 */
function SplitBox({ rec }: { rec: SeasonRecord }) {
  const h1 = rec.half!;
  const full = rec.line;
  const row = (l: StatLine) => isHitterLine(l)
    ? [fmt3(l.avg), String(l.hr), String(l.rbi), fmt3(l.ops)]
    : [fmt2((l as PitcherLine).era), fmtIP((l as PitcherLine).ip),
       String((l as PitcherLine).so), fmt2((l as PitcherLine).whip)];
  const head = isHitterLine(full) ? ["AVG", "HR", "RBI", "OPS"] : ["ERA", "IP", "SO", "WHIP"];
  // 후반기 = 시즌 전체 − 전반기
  const h2 = subtractLine(full, h1);

  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-[var(--line)]">
      <table className="tabular w-full text-[11.5px]">
        <thead>
          <tr className="bg-[var(--surface-2)] text-[9.5px] text-[var(--ink-3)]">
            <th className="px-2.5 py-1.5 text-left font-bold">구간</th>
            {head.map((h) => <th key={h} className="px-2 py-1.5 text-right font-bold">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-[var(--line)]">
            <th className="px-2.5 py-1.5 text-left font-bold">전반기</th>
            {row(h1).map((v, i) => <td key={i} className="px-2 py-1.5 text-right">{v}</td>)}
          </tr>
          <tr className="border-t border-[var(--line)]">
            <th className="px-2.5 py-1.5 text-left font-bold">후반기</th>
            {row(h2).map((v, i) => <td key={i} className="px-2 py-1.5 text-right">{v}</td>)}
          </tr>
          <tr className="border-t border-[var(--line)] bg-[var(--surface-2)] font-extrabold">
            <th className="px-2.5 py-1.5 text-left">시즌 전체</th>
            {row(full).map((v, i) => <td key={i} className="px-2 py-1.5 text-right">{v}</td>)}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function PostseasonBox({ rec }: { rec: SeasonRecord }) {
  const ps = rec.ps!;
  const hitter = isHitterLine(ps.line);
  const head = hitter ? ["G", "AVG", "HR", "RBI", "OPS"] : ["G", "IP", "ERA", "SO", "WHIP"];
  const row = (l: StatLine) => hitter
    ? [String(l.g), fmt3((l as HitterLine).avg), String((l as HitterLine).hr),
       String((l as HitterLine).rbi), fmt3((l as HitterLine).ops)]
    : [String(l.g), fmtIP((l as PitcherLine).ip), fmt2((l as PitcherLine).era),
       String((l as PitcherLine).so), fmt2((l as PitcherLine).whip)];

  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-[var(--line)]">
      <div className="flex items-center justify-between bg-[var(--surface-2)] px-3 py-2">
        <span className="eyebrow">가을야구 · {ps.seed}위 진출</span>
        {ps.champion && <span className="text-[11.5px] font-black text-[var(--gold)]">🏆 한국시리즈 우승</span>}
      </div>
      <table className="tabular w-full whitespace-nowrap text-[11.5px]">
        <thead>
          <tr className="border-y border-[var(--line)] text-[9.5px] text-[var(--ink-3)]">
            <th className="px-2.5 py-1.5 text-left font-bold">시리즈</th>
            <th className="px-1.5 py-1.5 text-right font-bold">결과</th>
            {head.map((h) => <th key={h} className="px-1.5 py-1.5 text-right font-bold">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {ps.rounds.map((r, i) => (
            <tr key={i} className="border-b border-[var(--line)] last:border-0">
              <td className={`px-2.5 py-1.5 font-bold ${r.win ? "text-[var(--brand)]" : "text-[var(--ink-3)]"}`}>
                {r.name}
                <span className="block text-[9.5px] font-semibold text-[var(--ink-3)]">{r.opponent.replace(/^\S+\s/, "")}</span>
              </td>
              <td className={`px-1.5 py-1.5 text-right font-extrabold ${r.win ? "text-[var(--brand)]" : "text-[var(--danger)]"}`}>
                {r.score}
                {evenNote(r.score) && <span className="block text-[9.5px] font-semibold text-[var(--ink-3)]">4위 +1승</span>}
              </td>
              {row(r.line ?? ps.line).map((v, j) => <td key={j} className="px-1.5 py-1.5 text-right text-[var(--ink-2)]">{v}</td>)}
            </tr>
          ))}
          <tr className="bg-[var(--surface-2)] font-extrabold">
            <td className="px-2.5 py-1.5" colSpan={2}>가을야구 통산</td>
            {row(ps.line).map((v, j) => <td key={j} className="px-1.5 py-1.5 text-right">{v}</td>)}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/* ================================================================== */
/* 다음 행동                                                           */
/* ================================================================== */

function Wrap({ eyebrow, title, desc, children, art }: {
  eyebrow: string; title: string; desc?: string; children: React.ReactNode;
  /** 제목 아래에 거는 그림 */
  art?: React.ReactNode;
}) {
  return (
    <Section eyebrow={eyebrow} title={title}>
      {art}
      {desc && <p className="mb-3 text-[12.5px] leading-relaxed text-[var(--ink-2)]">{desc}</p>}
      {children}
    </Section>
  );
}

/** 이 자리가 처음 뜰 때 한 번 나는 소리 */
function Cue({ id, name }: { id: string; name: SfxName }) {
  useSfxOnce(id, () => [[name, 0.15]]);
  return null;
}

function Primary({ onClick, busy, children, label }: {
  onClick: () => void; busy: boolean; children: React.ReactNode; label?: string;
}) {
  return (
    <button onClick={onClick} disabled={busy} className="btn btn-primary w-full py-3.5 text-[15px]">
      {busy ? (label ?? "진행 중…") : children}
    </button>
  );
}

/** 대학 셋의 성격 — 숫자는 엔진 값을 그대로 쓰고 말만 붙인다 */
const COLLEGE_SAY: Record<CollegeTier, { icon: string; tag: string; cup: string; desc: string }> = {
  STRONG: { icon: "🏆", tag: "대학 최강", cup: "유리", desc: "큰 무대에서 스카우트 눈에 띕니다. 대신 자리 경쟁이 치열하고 실전이 적어 더디게 큽니다." },
  MID: { icon: "⚖️", tag: "중위권", cup: "보통", desc: "뛸 자리도 있고 대회에서도 겨뤄볼 만합니다. 어느 쪽도 크게 잃지 않습니다." },
  WEAK: { icon: "🌱", tag: "약체", cup: "불리", desc: "첫해부터 매 경기 나가며 빠르게 큽니다. 대신 전국대회에서 이름을 알리기 어렵습니다." },
};

/** 그해 부상 — 언제 · 어쩌다 · 왜 위험했나. 이름과 경기 수만 적으니 까닭을 알 길이 없었다 */
function HurtCard({ rec, onRisk }: { rec: SeasonRecord; onRisk?: () => void }) {
  const h = rec.hurt!;
  return (
    <div className="mt-3 rounded-lg bg-[var(--danger)]/8 px-3 py-2.5 text-[11.5px] leading-relaxed">
      <div className="text-[12.5px] font-black text-[var(--danger)]">
        🏥 {h.name ? <>{h.when && `${h.when} · `}{h.name}{h.grade && ` (${h.grade})`}</> : "개막을 재활로 맞은 해"}
      </div>
      {h.before && <p className="mt-0.5">{h.before}{h.beforeGames > 0 && ` 그 때문에 개막부터 약 ${h.beforeGames}경기를 쉬었습니다.`}</p>}
      {h.how && <p className="mt-0.5">{h.how}</p>}
      {rec.note && <p className="mt-0.5 text-[var(--ink-3)]">{rec.note}</p>}
      {h.name && (
        <p className="mt-1 font-bold">
          {h.risks.length ? <>위험을 키운 것 <span className="opacity-50">|</span> {h.risks.join(" · ")}</> : "위험을 키운 것은 없었습니다. 운이 나빴습니다."}
        </p>
      )}
      {onRisk && (
        <button type="button" onClick={() => onRisk()} className="mt-1.5 font-bold text-[var(--brand-2)] underline underline-offset-2">부상은 왜 생기나요?</button>
      )}
    </div>
  );
}

function ActionCard({ g, busy, run, onRisk }: { g: GameState; busy: boolean; run: (a: Action) => void; onRisk: (resolveId?: string | null) => void }) {
  // 각오는 지난해 것을 그대로 이어가는 게 기본 — 매년 다시 고르게 하면 피로하다
  const resolve = chosenResolve(g);
  const setResolve = (id: string) => { if (!busy) saveGame({ ...g, pendingResolve: id }); };
  // 지옥 훈련은 방향과 별개로 켜고 끄는 토글이다
  const [hell, setHell] = useState(false);
  // 스프링캠프는 두 장 — 각오를 정하고 나서 훈련을 고른다
  const [camp, setCamp] = useState<"resolve" | "train">("resolve");
  // 스토브리그는 집에서 시작한다. 이적 시장은 들어가야 보인다
  const [market, setMarket] = useState(false);
  // 대학 진학을 누르면 세 학교를 견준다
  const [campus, setCampus] = useState(false);
  const [aim, setAim] = useState<string | null>(null);
  const [epilogue, setEpilogue] = useState<"sum" | "vote" | "card">("sum");
  const turn = (fn: () => void) => { fn(); window.scrollTo(0, 0); };
  // 훈련 장은 선수 소개를 지나 선택지부터 보여준다 — 작은 폰에서는 한 화면을 다 차지한다
  const campRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (camp === "train") campRef.current?.scrollIntoView({ block: "start" });
  }, [camp]);
  // 세 학교는 지난 시즌 결과 아래에 있다 — 맨 위가 아니라 그 자리로 보낸다
  const campusRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (campus) campusRef.current?.scrollIntoView({ block: "start" });
  }, [campus]);
  const p = g.player;
  const team = g.contract ? teamById(g.contract.teamId) : null;
  const suit = team?.color ?? SCHOOL_COLOR;

  switch (g.phase) {
    case "HS_SEASON":
      return (
        <Wrap eyebrow="Next" title="고교 3학년 시즌" art={<PlayerBanner p={p} bg="bg-school" pose="act" color={suit} />} desc="마지막 고교 시즌입니다. 여기서의 성적이 드래프트 평가를 좌우합니다.">
          <Primary onClick={() => run({ type: "SIM_AMATEUR" })} busy={busy} label="시즌 진행 중…">시즌 치르기 ⚾</Primary>
        </Wrap>
      );

    case "PATH_CHOICE": {
      const f = draftForecast(g);
      const collegeDone = g.seasons.filter((s) => s.level === "COLLEGE").length;
      if (campus && !collegeDone) {
        return (
          <div ref={campusRef} className="scroll-mt-[64px]"><Wrap eyebrow="College" title="어느 대학으로 갈까" desc="한 번 정하면 졸업할 때까지 그 학교에서 뜁니다.">
            <div className="flex flex-col gap-2">
              {collegeOffers(collegeKey(g)).map((c) => {
                const say = COLLEGE_SAY[c.tier];
                return (
                  <button key={c.name} onClick={() => run({ type: "CHOOSE_PATH", path: "COLLEGE", college: c.name })} disabled={busy}
                    className="card px-4 py-3.5 text-left transition hover:!border-[var(--brand)] disabled:opacity-50">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[14px] font-extrabold">{say.icon} {c.name}</span>
                      <span className="shrink-0 text-[11px] font-bold text-[var(--ink-3)]">{say.tag} · 전력 {c.power}</span>
                    </div>
                    <div className="mt-0.5 text-[12px] leading-relaxed text-[var(--ink-3)]">{say.desc}</div>
                    <div className="mt-2.5 flex gap-2">
                      <Mini label="전국대회" value={say.cup} />
                      <Mini label="출전 기회" value={`${Math.round(collegeShare(c.power, overall(p)) * 100)}%`} />
                      <Mini label="성장" value={`×${c.dev.toFixed(2)}`} />
                    </div>
                  </button>
                );
              })}
              <button onClick={() => setCampus(false)} disabled={busy} className="btn btn-ghost py-3 text-[13px]">진로 다시 고르기</button>
            </div>
          </Wrap></div>
        );
      }
      return (
        <Wrap eyebrow="Career Path" title="졸업 후 진로">
          <div className="flex flex-col gap-2">
            <button onClick={() => run({ type: "CHOOSE_PATH", path: "DRAFT" })} disabled={busy}
              className="card px-4 py-3.5 text-left transition hover:!border-[var(--brand)] disabled:opacity-50">
              {g.draftMissed ? (
                <>
                  <div className="text-[14px] font-extrabold">🪶 육성선수로 입단</div>
                  <div className="mt-0.5 text-[12px] leading-relaxed text-[var(--ink-3)]">
                    지명은 받지 못했지만 신고선수로 프로에 들어갑니다. 등록조차 되지 않은 바닥에서 시작하지만,
                    2군에서 실력을 증명하면 길이 열립니다.
                  </div>
                </>
              ) : (
                <>
                  <div className="text-[14px] font-extrabold">🏟️ 프로 드래프트 참가</div>
                  <div className="mt-0.5 text-[12px] text-[var(--ink-3)]">현재 성적과 능력치로 신인 드래프트에 도전합니다.</div>
                  <div className="mt-2.5 flex gap-2">
                    <Mini label="지명 확률" value={`${Math.round(f.odds * 100)}%`} />
                    <Mini label="예상 지명" value={f.round} />
                    <Mini label={`${f.wishName} 입단`} value={`${Math.round(f.wishOdds * 100)}%`} />
                  </div>
                </>
              )}
            </button>
            {collegeDone < 2 && (
              <button onClick={() => collegeDone ? run({ type: "CHOOSE_PATH", path: "COLLEGE" }) : setCampus(true)} disabled={busy}
                className="card px-4 py-3.5 text-left transition hover:!border-[var(--brand)] disabled:opacity-50">
                <div className="text-[14px] font-extrabold">🎓 {collegeDone ? `${g.college || "대학"}에 남기` : "대학 진학"}</div>
                <div className="mt-0.5 text-[12px] text-[var(--ink-3)]">{collegeDone
                  ? "졸업까지 두 시즌을 더 뛰고 다시 도전합니다."
                  : "세 학교 중 하나를 골라 두 시즌 더 성장한 뒤 재도전합니다."}</div>
                <div className="mt-2.5 flex gap-2">
                  <Mini label="성장 기간" value="2년" />
                  <Mini label="남은 기회" value={`${2 - collegeDone}회`} />
                </div>
              </button>
            )}
          </div>
        </Wrap>
      );
    }

    case "COLLEGE_SEASON": {
      const n = g.seasons.filter((s) => s.level === "COLLEGE").length;
      return (
        <Wrap eyebrow="College" title={`${g.college || "대학"} ${n === 0 ? "1~2" : "3~4"}학년`} art={<PlayerBanner p={p} bg="bg-school" pose="act" color={suit} />} desc="두 시즌을 치르며 기량을 끌어올립니다.">
          <Primary onClick={() => run({ type: "SIM_AMATEUR" })} busy={busy} label="시즌 진행 중…">두 시즌 치르기 ⚾</Primary>
        </Wrap>
      );
    }

    case "DRAFT": {
      const f = draftForecast(g);
      return (
        <Wrap eyebrow="Rookie Draft" title="신인 드래프트" art={<Banner scene="scene-draft" p={p} h={300} className="mb-3" />}
          desc={`희망 구단: ${teamById(g.wishTeamId).name}`}>
          <div className="card mb-3 flex gap-2 px-4 py-3">
            <Mini label="지명 확률" value={`${Math.round(f.odds * 100)}%`} />
            <Mini label="예상 지명" value={f.round} />
            <Mini label={`${f.wishName} 입단`} value={`${Math.round(f.wishOdds * 100)}%`} />
          </div>
          <p className="mb-3 text-[11px] leading-relaxed text-[var(--ink-3)]">
            지명 순위가 높을수록 희망 구단에 갈 여지가 커집니다. 못 가더라도 그 구단은
            <b> 이적·FA 시장에서 끝까지 관심을 보입니다.</b>
          </p>
          <Primary onClick={() => run({ type: "DO_DRAFT" })} busy={busy} label="호명을 기다리는 중…">드래프트 참가하기 📋</Primary>
        </Wrap>
      );
    }

    case "SPRING_CAMP": {
      const prev = g.seasons[g.seasons.length - 1];
      const rate = campRate(g);
      const where = prev
        ? prev.level === "MINOR" ? prev.byLevel ? "1군 · 2군" : "2군"
          : prev.level === "COLLEGE" ? g.college || "대학"
          : prev.level === "HS" ? "고교"
          : prev.level === "ARMY" ? (prev.role === "복무" ? "현역 복무" : "상무")
          : `1군 ${prev.role}`
        : null;
      return (
        <Wrap eyebrow="Spring Camp" title={`${g.year} 스프링캠프`}
          // 훈련을 고르는 장에서는 그림을 내린다 — 선택지가 첫 화면에 들어와야 한다
          art={camp === "train" ? null : <PlayerBanner p={p} bg="bg-gym" pose="act" color={suit} h={132} />}>
          <div ref={campRef} className="scroll-mt-[64px]" />
          <SubTabs value={camp} onChange={(v) => turn(() => setCamp(v))} items={[
            { id: "resolve", label: "1. 올해의 각오" }, { id: "train", label: "2. 훈련" },
          ]} />
          {camp === "train" && where && (
            <div className="card mb-2 flex items-center justify-between gap-2 px-3.5 py-1.5 text-[11.5px]">
              <span className="min-w-0 truncate text-[var(--ink-3)]">지난 시즌 <b className="text-[var(--ink)]">{where}</b></span>
              <span className="shrink-0 font-black"
                style={{ color: rate >= 1.08 ? "var(--brand-2)" : rate >= 0.95 ? "var(--ink)" : "var(--danger)" }}>
                성장 {DEV_RATE_LABEL(rate)} <span className="tabular font-bold">×{rate.toFixed(2)}</span>
              </span>
            </div>
          )}
          {camp === "resolve" && (<>
          <p className="mb-2 text-[11px] leading-relaxed text-[var(--ink-3)]">
            올해를 어떤 마음으로 치를지 정합니다. <b>성적·부상·성장·구단 신뢰에 한 해 내내 걸립니다.</b>
            {" "}몸을 만든 해의 보상은 <b>다음 겨울</b>에 돌아옵니다.
          </p>
          <div className="mb-4 grid grid-cols-2 gap-2">
            {RESOLVES.map((r) => (
              <button key={r.id} type="button" onClick={() => setResolve(r.id)}
                className={`card px-3 py-2.5 text-left transition ${
                  resolve === r.id ? "!border-[var(--brand)] ring-2 ring-[var(--brand)]/20" : ""}`}>
                <div className="text-[12.5px] font-extrabold">{r.icon} {r.name}</div>
                <div className="mt-0.5 text-[10px] leading-relaxed text-[var(--ink-3)]">{r.desc}</div>
                <div className="mt-1 text-[9.5px] font-bold text-[var(--brand-2)]">{r.trade}</div>
              </button>
            ))}
          </div>

          {g.contract && <RiskRow p={p} resolveId={resolve} perks={g.perks} onOpen={() => onRisk(resolve)} />}
          <Primary onClick={() => turn(() => setCamp("train"))} busy={busy}>훈련 고르기 →</Primary>
          <RetireLink run={run} busy={busy} />
          </>)}

          {camp === "train" && (<>
          <HellToggle g={g} on={hell} onChange={setHell} />

          <p className="mb-1.5 mt-2 text-[11px] leading-snug text-[var(--ink-3)]">
            <b className="text-[var(--gold)]">내 유형</b> 훈련을 하면 {styleOf(p).name} 색깔을 지킵니다.
            {hell && <b className="text-[var(--danger)]"> 지옥 훈련이 켜져 있습니다.</b>}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {g.pendingTraining?.map((o, i, all) => (
              <button key={o.id} onClick={() => run({ type: "TRAIN", optionId: o.id, hell, resolveId: resolve })} disabled={busy}
                className={`card flex flex-col px-3 py-2 text-left transition hover:!border-[var(--brand)] disabled:opacity-50 ${
                  all.length % 2 && i === all.length - 1 ? "col-span-2" : ""}`}>
                <span className="text-[13px] font-extrabold leading-tight">{o.icon} {o.name}</span>
                <span className="mt-0.5 block text-[11px] leading-snug text-[var(--ink-3)]">{o.desc}</span>
                <span className="mt-auto flex flex-wrap items-center gap-1 pt-1">
                  {o.room !== undefined && (
                    <Pill tone={o.room >= 8 ? "brand" : o.room >= 3 ? "neutral" : "danger"}>
                      성장 여지 {o.room}
                    </Pill>
                  )}
                  {keepsStyle(p, o.id) && <Pill tone="gold">내 유형</Pill>}
                </span>
              </button>
            ))}
          </div>
          </>)}
        </Wrap>
      );
    }

    case "FIRST_HALF":
      return (
        <Wrap eyebrow="First Half" title={`${g.year} 전반기`}
          art={<PlayerBanner p={p} bg={groundOf(g.seasonLevel, true)} pose="ready" color={suit} />}
          desc={(g.monthAvail?.[0] ?? 1) < 0.05 ? `${team?.name ?? ""} · 재활로 시즌을 시작합니다.`
            : josa(`${team?.name ?? ""} · ${g.seasonLevel === "KBO" ? "1군" : "2군"} ${g.seasonRole}(으)로 시즌을 시작합니다.`)}>
          {g.seasonGoal && <GoalCard g={g} />}
          <Primary onClick={() => run({ type: "PLAY_FIRST_HALF" })} busy={busy} label="전반기 진행 중…">전반기 시작 ⚾</Primary>
        </Wrap>
      );

    case "ALL_STAR":
      return (
        <Wrap eyebrow="All-Star Break" title="올스타 브레이크"
          desc={g.seasons[g.seasons.length - 1]?.level === "ARMY" ? "18개월 복무를 마치고 팀에 합류했습니다. 후반기부터 뜁니다."
            : g.allStarGame?.clutchSituation && !g.allStarGame.clutch ? "올스타전의 승부처가 남았습니다."
            : g.allStarGame ? "올스타전을 마치고 후반기에 들어갑니다." : g.allStar ? "올스타에 뽑혔지만 다친 몸이 낫지 않아 경기에는 나서지 못했습니다." : "짧은 휴식을 마치고 후반기에 들어갑니다."}>
          {g.seasonGoal && <GoalCard g={g} />}
          {/*
            올스타전은 중계가 따로 없다. 승부처만 덩그러니 띄우면
            후반기를 시작하려는 화면에 웬 타석이 하나 박힌 꼴이 된다 —
            경기 결과와 한 덩어리로 묶어 "그 경기의 한 장면"으로 보여준다.
          */}
          {g.allStarGame && (() => {
            const asPending = !!g.allStarGame.clutchSituation && !g.allStarGame.clutch;
            return (
            <div
              className="mb-3 overflow-hidden rounded-xl text-white"
              style={{ background: "linear-gradient(150deg, var(--brand-2), var(--brand) 60%, #06182c)" }}
            >
              {/*
                승부처가 아직 열려 있으면 최종 스코어를 보여주지 않는다.
                9회 2사 상황을 고르라면서 그 위에 결과가 떠 있으면
                고를 이유가 사라진다. (실제로 겪음)
              */}
              <div className="flex items-center gap-2 px-4 pt-3.5">
                <span className="text-[18px]">{asPending ? "🎪" : g.allStarGame.mvp ? "🌟" : "🎪"}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[9.5px] font-black uppercase tracking-[0.18em] opacity-55">
                    All-Star Game
                  </div>
                  <div className="text-[13.5px] font-extrabold">
                    {asPending ? (
                      <>{g.allStarGame.side} vs {g.allStarGame.opponent}<span className="ml-1.5 text-[11px] opacity-60">경기 진행 중</span></>
                    ) : (
                      <>
                        {g.allStarGame.side} {g.allStarGame.won ? "승리" : "패배"}
                        <span className="num ml-1.5">{g.allStarGame.score}</span>
                        {g.allStarGame.mvp && <span className="ml-1.5 text-[11px] text-[#e3c07a]">· MVP</span>}
                      </>
                    )}
                  </div>
                </div>
              </div>
              <div className="px-4 pb-4 pt-3">
                {g.allStarGame.clutchSituation && !g.allStarGame.clutch ? (
                  <ClutchCard
                    art={{ p, color: suit, bg: "bg-night" }}
                    clutch={g.allStarGame.clutchSituation} busy={busy} dark
                    foe={canDuel(g) ? foeOf("AS") : null}
                    keep={duelKey(g, "AS", g.allStarGame.clutchSituation!)}
                    onPick={(id, hand, deg) => run({ type: "RESOLVE_CLUTCH", choice: id, where: "AS", hand, deg })}
                  />
                ) : g.allStarGame.clutch ? (
                  <ClutchReveal r={g.allStarGame.clutch} art={{ p, color: suit, bg: "bg-night" }} />
                ) : null}
              </div>
            </div>
            );
          })()}
          {g.halfLine && g.halfLine.g > 0 && <Strip label="전반기 성적" line={g.halfLine} where={whereLabel(g, true)} />}
          {g.pendingTrade ? (
            <div className="card mb-3 px-4 py-3.5">
              <div className="flex items-center gap-2">
                <span className="text-[18px]">📞</span>
                <span className="text-[14px] font-extrabold">트레이드 데드라인</span>
              </div>
              <p className="mt-1 text-[12px] leading-relaxed text-[var(--ink-2)]">{g.pendingTrade.note}</p>
              <div className="mt-2.5 flex items-center gap-2 rounded-lg bg-[var(--surface-2)] px-3 py-2">
                <Emblem teamId={g.pendingTrade.teamId} size={28} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-extrabold">{teamById(g.pendingTrade.teamId).name}</span>
                  <span className="block text-[10.5px] text-[var(--ink-3)]">
                    전력 {Math.round(powerOf(g, g.pendingTrade.teamId))} · 예상 보직 {g.pendingTrade.role} · {teamById(g.pendingTrade.teamId).park.name}
                  </span>
                </span>
              </div>
              <div className="mt-2.5 flex gap-2">
                <button onClick={() => run({ type: "TRADE_DECIDE", accept: true })} disabled={busy}
                  className="btn btn-primary flex-1 py-2.5 text-[13px]">이적 수락</button>
                <button onClick={() => run({ type: "TRADE_DECIDE", accept: false })} disabled={busy}
                  className="btn btn-ghost flex-1 py-2.5 text-[13px]">팀에 남는다</button>
              </div>
            </div>
          ) : (
            <>
            <div className="mb-3"><StandingsFold g={g} tone="card" /></div>
            {/* 승부처를 두고 넘어가면 그 타석이 말없이 사라졌다 (실제로 겪음) */}
            {g.allStarGame?.clutchSituation && !g.allStarGame.clutch
              ? <p className="py-2 text-center text-[12.5px] font-bold text-[var(--ink-3)]">올스타전의 승부처를 고르면 후반기가 열립니다</p>
              : <Primary onClick={() => run({ type: "PLAY_SECOND_HALF" })} busy={busy} label="후반기 진행 중…">후반기 시작 ⚾</Primary>}
            </>
          )}
        </Wrap>
      );

    case "POSTSEASON":
      return (
        <Wrap eyebrow="October" title="가을야구" art={<PlayerBanner p={p} bg="bg-night" pose="ready" color={suit} />}
          desc={`정규시즌 ${g.teamRank}위로 포스트시즌에 진출했습니다.`}>
          {g.seasonLine && <Strip label="정규시즌 최종" line={g.seasonLine} where={whereLabel(g)} />}
          <div className="mb-3"><StandingsFold g={g} tone="card" /></div>
          <Primary onClick={() => run({ type: "PLAY_POSTSEASON" })} busy={busy} label="가을야구 진행 중…">가을야구 시작 🍁</Primary>
        </Wrap>
      );

    case "EVENT":
      // 갈림길은 페이지 최상위에서 화면을 덮는다(EventModal).
      // 여기서 그리면 .stage의 transform 애니메이션이 만든 stacking context에
      // fixed가 갇혀, sticky 탭 바보다 아래로 깔린다. (실제로 겪음)
      return null;

    case "SEASON_END":
      return (
        <Wrap eyebrow="Next" title="시즌 종료">
          <Primary onClick={() => run({ type: "FINISH_SEASON" })} busy={busy}>다음 →</Primary>
        </Wrap>
      );

    case "INTERNATIONAL": {
      const t = g.pendingTournament ? TOURNAMENTS[g.pendingTournament] : null;
      if (!t) return null;
      return (
        <Wrap eyebrow="National Team" title={`${t.icon} ${t.name} 대표팀 발탁`}
          art={<PlayerBanner p={p} bg="bg-day" pose="joy" color={NATIONAL_COLOR} />}
          desc={`개막을 앞두고 국가대표 예비 명단에 이름을 올렸습니다. 대회는 ${g.year}년 ${t.month}, ${t.slot === "PRE" ? "개막 전에" : t.slot === "POST" ? "시즌이 끝난 뒤" : "시즌 중에"} 치러집니다.`}>
          <div className="card mb-3 px-4 py-3">
            <div className="flex items-center justify-between text-[12.5px]">
              <span className="text-[var(--ink-3)]">병역 혜택</span>
              <span className="font-bold">{!t.exemption ? "없음" : g.military === "PENDING" ? t.exemption : "해당 없음 (병역 해결)"}</span>
            </div>
            {t.id === "ASIAN_GAMES" && (
              <div className="mt-2 flex items-center justify-between text-[12.5px]">
                <span className="text-[var(--ink-3)]">선발 자격</span>
                <span className="font-bold">
                  {isAgeEligible(g) ? "만 25세 이하 · 4년차 이하" : "⭐ 와일드카드 (3명)"}
                </span>
              </div>
            )}
            {t.exemption && g.military === "PENDING" && (
              <p className="mt-2 rounded-lg bg-[var(--gold)]/12 px-3 py-2 text-[11.5px] font-semibold text-[var(--gold)]">
                🪖 아직 병역 미필입니다. 이번이 기회입니다.
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <Primary onClick={() => run({ type: "JOIN_NATIONAL", join: true })} busy={busy}>
              태극마크를 단다 {t.icon}
            </Primary>
            <button onClick={() => run({ type: "JOIN_NATIONAL", join: false })} disabled={busy}
              className="btn btn-ghost w-full py-3 text-[13px]">이번 대회는 고사하기</button>
            {canQuitNational(g) && (
              <button disabled={busy}
                onClick={async () => { if (await ask("대표팀에서 은퇴할까요? 이번 대회부터 나가지 않고, 앞으로 발탁 소식도 오지 않습니다. 되돌릴 수 없습니다.", "대표팀 은퇴")) run({ type: "JOIN_NATIONAL", join: false, quit: true }); }}
                className="w-full py-2.5 text-center text-[12px] text-[var(--ink-3)] underline underline-offset-2">대표팀 은퇴하기</button>
            )}
          </div>
        </Wrap>
      );
    }

    case "MILITARY_CHOICE":
      return (
        <Wrap eyebrow="Military Service" title="입영 통지" art={<Banner scene="scene-army" p={p} h={290} className="mb-3" />}
          desc={`${MILITARY_DEADLINE}세가 되어 더 이상 병역을 미룰 수 없습니다.`
            + (canVolunteer(g) ? " 복무 형태를 선택하세요." : " 상무는 그 전에 지원해 합격해야 갈 수 있어, 이제 현역 입대만 남았습니다.")}>
          <div className="flex flex-col gap-2">
            {/* 상무는 스토브리그에 지원해서 뽑혀야 간다 — 입영 통지 시점에는 대개 현역뿐이다 */}
            {MILITARY_OPTIONS.filter((o) => o.id === "ACTIVE" || canVolunteer(g)).map((o) => (
              <button key={o.id} onClick={() => run({ type: "ENLIST", option: o.id })} disabled={busy}
                className="card px-4 py-3.5 text-left transition hover:!border-[var(--brand)] disabled:opacity-50">
                <div className="flex items-center gap-2">
                  <span className="text-[14px] font-extrabold">{o.id === "SANGMU" ? "🎽" : "🪖"} {o.name}</span>
                  {o.id === "ACTIVE" && <Pill tone="danger">능력치 하락</Pill>}
                </div>
                <div className="mt-0.5 text-[12px] leading-relaxed text-[var(--ink-3)]">{o.desc}</div>
                <div className="mt-2 text-[11px] font-bold text-[var(--brand)]">{o.effect}</div>
              </button>
            ))}
          </div>
        </Wrap>
      );

    case "MILITARY_SEASON": {
      const sangmu = g.military === "SANGMU";
      const left = monthsLeft(g);
      return (
        <Wrap eyebrow="Service" title={sangmu ? "상무 복무" : "현역 복무"}
          desc={sangmu
            ? `국군체육부대에서 퓨처스리그를 뜁니다. ${left > 12 ? "이 한 해를" : "남은 반년을"} 어떻게 쓸지 정하세요.`
            : `야구를 떠나 있는 기간입니다. ${left > 12 ? "이 한 해를" : "남은 반년을"} 어떻게 쓸지 정하세요.`}>
          {/* 전역까지 — 복무는 시즌이 아니라 개월로 센다 */}
          <div className="mb-3 overflow-hidden rounded-xl text-white"
            style={{ background: "linear-gradient(150deg, #3f4a36, #2b3327 60%, #161b13)" }}>
            <Banner scene="scene-army" p={p} h={270} rounded={false} />
            <div className="flex items-center gap-3 px-4 py-3.5">
              <span className="text-[22px]">🎖️</span>
              <div className="min-w-0 flex-1">
                <div className="text-[9.5px] font-black uppercase tracking-[0.18em] opacity-55">
                  {sangmu ? "Sangmu" : "Active Duty"}
                </div>
                <div className="text-[14px] font-extrabold">
                  {sangmu ? "국군체육부대 야구단" : "현역 복무 중"}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="text-[9.5px] font-black uppercase tracking-[0.16em] opacity-55">전역까지</div>
                <div className="num text-[20px] font-black">D-{left}<span className="ml-0.5 text-[11px] opacity-70">개월</span></div>
              </div>
            </div>
            <span className="block h-[4px] w-full bg-white/15">
              <span className="block h-full bg-white/70"
                style={{ width: `${Math.round((1 - left / 18) * 100)}%` }} />
            </span>
          </div>

          <div className="eyebrow mb-2">복무 방침</div>
          <p className="mb-2 text-[11px] leading-relaxed text-[var(--ink-3)]">
            {sangmu
              ? "경기에 나갈지, 몸을 키울지, 부대에 충실할지 — 전역할 때 다른 선수가 되어 나옵니다."
              : "야구를 못 하는 기간이지만, 어떻게 보내느냐에 따라 떨어지는 속도가 달라집니다."}
          </p>
          <div className="flex flex-col gap-2">
            {serviceOptions(g.military).map((o) => (
              <button key={o.id} onClick={() => run({ type: "SERVE", optionId: o.id })} disabled={busy}
                className="card px-4 py-3 text-left transition hover:!border-[var(--brand)] disabled:opacity-50">
                <div className="text-[13.5px] font-extrabold">{o.icon} {o.name}</div>
                <div className="mt-0.5 text-[12px] leading-relaxed text-[var(--ink-3)]">{o.desc}</div>
                <div className="mt-1 text-[10.5px] font-bold text-[var(--brand-2)]">{o.trade}</div>
              </button>
            ))}
          </div>
        </Wrap>
      );
    }

    case "INTERVIEW": {
      const rec = g.seasons[g.lastSeasonIndex ?? -1];
      const q = INTERVIEWS.find((x) => x.id === g.pendingInterview);
      if (!q || !rec) return null;
      const ctx = mediaContext(g, rec);
      return (
        <Wrap eyebrow="Media" title="시즌 결산 인터뷰"
          desc="대답에 따라 구단 신뢰 · 동료 관계 · 인지도가 갈립니다.">
          {/* 기자회견장 — 마이크 앞에 선 자리 */}
          <Cue id={`${g.id}|${g.year}|press`} name="shutter" />
          <div className="mb-3 overflow-hidden rounded-xl text-white" style={{ background: "#12151c" }}>
            <Banner scene="scene-interview" p={p} color={suit} h={290} rounded={false} />
            <div className="flex items-start gap-3 px-3.5 py-3.5">
              <Avatar name="civ-reporter" size={46} className="bg-white/10" />
              <div className="min-w-0 flex-1">
                <div className="text-[9.5px] font-black uppercase tracking-[0.18em] opacity-55">{q.eyebrow}</div>
                <p className="mt-0.5 text-[14px] font-extrabold leading-relaxed">{q.question}</p>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            {q.options.map((o) => {
              const r = answerOf(q, o.id, ctx);
              return (
                <button key={o.id} onClick={() => run({ type: "ANSWER_INTERVIEW", optionId: o.id })} disabled={busy}
                  className="card px-4 py-3 text-left transition hover:!border-[var(--brand)] disabled:opacity-50">
                  <div className="text-[13.5px] font-extrabold">{o.label}</div>
                  <div className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--ink-3)]">{o.desc}</div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {([["구단 신뢰", r.trust], ["동료", r.teammate], ["인지도", r.fame]] as const)
                      .filter(([, v]) => v !== 0).map(([k, v]) => (
                        <span key={k} className="tabular rounded-full px-1.5 py-[1px] text-[9.5px] font-black"
                          style={{
                            background: v > 0 ? "color-mix(in srgb, var(--brand-2) 9%, transparent)" : "color-mix(in srgb, var(--danger) 9%, transparent)",
                            color: v > 0 ? "var(--brand-2)" : "var(--danger)",
                          }}>
                          {k} {v > 0 ? "+" : "−"}{Math.abs(v)}
                        </span>
                      ))}
                    {/* 근거 없는 큰소리는 역효과다 — 미리 알려준다 */}
                    {r.flop && (
                      <span className="text-[9.5px] font-bold text-[var(--danger)]">
                        ⚠ 올해 성적으로는 받아들여지지 않습니다
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </Wrap>
      );
    }

    case "NEGOTIATION": {
      const n = g.pendingNegotiation;
      if (!n) return null;
      const diff = n.offer - n.previous;
      return (
        <Wrap eyebrow="Contract" title="연봉 협상" art={<Banner scene="scene-contract" p={p} h={290} className="mb-3" />}
          desc={josa(`${team?.name ?? "구단"}이(가) 내년 연봉을 제시했습니다.`)}>
          <div className="card mb-3 flex items-center justify-between gap-3 px-4 py-2.5">
            <div>
              <div className="eyebrow">구단 제시액</div>
              <div className="tabular text-[24px] font-black leading-tight">{formatMoney(n.offer)}</div>
            </div>
            <div className="tabular text-right text-[12px] text-[var(--ink-3)]">
              올해 {formatMoney(n.previous)}
              <span className="block font-bold" style={{ color: diff >= 0 ? "var(--brand-2)" : "var(--danger)" }}>
                ({diff >= 0 ? "+" : "−"}{formatMoney(Math.abs(diff))})
              </span>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            {n.options.map((o) => (
              <button key={o.id} onClick={() => run({ type: "NEGOTIATE", optionId: o.id })} disabled={busy}
                className="card px-4 py-3 text-left transition hover:!border-[var(--brand)] disabled:opacity-50">
                <div className="flex items-center gap-2">
                  <span className="text-[13.5px] font-extrabold">{o.label}</span>
                  {o.id !== "accept" && (
                    <Pill tone={o.odds >= 0.5 ? "brand" : "danger"}>성공 {Math.round(o.odds * 100)}%</Pill>
                  )}
                </div>
                <div className="mt-0.5 text-[12px] text-[var(--ink-3)]">{o.desc}</div>
                {o.id !== "accept" && (
                  <div className="tabular mt-1.5 text-[11px] font-bold">
                    <span className="text-[var(--brand-2)]">성공 {formatMoney(o.onSuccess)}</span>
                    <span className="mx-1.5 text-[var(--ink-3)]">/</span>
                    <span className="text-[var(--danger)]">
                      실패 {formatMoney(o.onFail)}
                      {o.onFail < n.previous && " ↓"}
                    </span>
                  </div>
                )}
              </button>
            ))}
          </div>
        </Wrap>
      );
    }

    case "STOVE":
      return (
        <Wrap eyebrow="Stove League" title={`${g.year} 스토브리그`}
          art={market && !g.transferRequested ? null : <HomeBanner g={g} />}
          desc={g.transferRequested
            ? undefined
            : market ? undefined
            : "다른 구단으로 이적을 신청하거나, 팀에 남아 다음 시즌을 준비합니다."}>
          {g.transferRequested && (() => {
            // 무산은 통보로 세우지 않으므로 이 자리가 유일하게 결과를 말한다
            const res = g.logs.find((l) => l.year === g.year && l.title.startsWith("이적"));
            return (
              <div className="card mb-3 px-4 py-3">
                <div className="text-[13.5px] font-extrabold" style={{ color: res?.tone === "bad" ? "var(--danger)" : "var(--brand)" }}>
                  {res ? `${res.icon} ${res.title}` : "이적 신청을 마쳤습니다"}
                </div>
                {res && <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--ink-2)]">{josa(res.body)}</p>}
              </div>
            );
          })()}
          {!g.transferRequested && !market && !!g.pendingTransfers?.length && (
            <button onClick={() => turn(() => { setAim(null); setMarket(true); })}
              className="card mb-2 flex w-full items-center gap-3 px-4 py-3 text-left transition hover:!border-[var(--brand)]">
              <span className="text-[20px]">🔁</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-extrabold">이적 시장 보기</span>
                <span className="block text-[11.5px] text-[var(--ink-3)]">
                  {(() => {
                    const best = [...g.pendingTransfers!].sort((a, b) => b.odds - a.odds)[0];
                    return `가장 적극적인 구단은 ${teamById(best.teamId).short} · 성사 ${Math.round(best.odds * 100)}%`;
                  })()}
                </span>
              </span>
              <span className="text-[var(--ink-3)]">→</span>
            </button>
          )}
          {!g.transferRequested && market && (
            <>
              <button onClick={() => turn(() => setMarket(false))} className="btn btn-ghost mb-3 px-3 py-1.5 text-[12px]">← 집으로</button>
              <div className="eyebrow mb-2">이적 신청 · 구단별 영입 관심도</div>
              <p className="mb-2 text-[11px] leading-relaxed text-[var(--ink-3)]">
                구단을 골라 신청하면 성사 여부가 결정됩니다. 실패하면 구단 신뢰가 떨어지고, 신청은 스토브리그마다 한 번만 할 수 있습니다.
              </p>
              <div className="mb-3 flex flex-col gap-2">
                {g.pendingTransfers?.map((t) => {
                  const tm = teamById(t.teamId);
                  return (
                    <Fragment key={t.teamId}>
                    <button onClick={() => setAim(aim === t.teamId ? null : t.teamId)} disabled={busy}
                      className={`card flex items-center gap-3 px-3.5 py-2.5 text-left transition hover:!border-[var(--brand)] disabled:opacity-50 ${aim === t.teamId ? "!border-[var(--brand)] ring-2 ring-[var(--brand)]/20" : ""}`}>
                      <Emblem teamId={tm.id} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-[13px] font-extrabold">{tm.name}</span>
                          <Pill tone={t.projRank <= 3 ? "gold" : t.projRank <= 6 ? "brand" : "neutral"}>
                            예상 {t.projRank}위
                          </Pill>
                          <span className="tabular shrink-0 text-[10px] text-[var(--ink-3)]">전력 {t.power}</span>
                        </span>
                        <span className="block truncate text-[10.5px] text-[var(--ink-3)]">{t.outlook} · {t.note}</span>
                        <span className="block text-[10.5px] font-bold text-[var(--ink-2)]">예상 보직 {t.level === "MINOR" ? "2군 " : ""}{t.role}</span>
                        <span className="mt-1 block h-[4px] w-full overflow-hidden rounded-full bg-[var(--line)]">
                          <span className="block h-full rounded-full bg-[var(--brand-2)]" style={{ width: `${t.interest}%` }} />
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="tabular block text-[12px] font-black">{t.interest}</span>
                        <span className="tabular block text-[10px] text-[var(--ink-3)]">성사 {Math.round(t.odds * 100)}%</span>
                      </span>
                    </button>
                    {/* 한 해에 한 번뿐이고 실패하면 신뢰가 깎인다 — 한 번 더 묻는다 */}
                    {aim === t.teamId && (
                      <Primary onClick={() => run({ type: "REQUEST_TRANSFER", teamId: t.teamId })} busy={busy}>
                        {tm.short}에 이적 신청하기 · 성사 {Math.round(t.odds * 100)}%
                      </Primary>
                    )}
                    </Fragment>
                  );
                })}
              </div>
            </>
          )}
          {(!market || g.transferRequested) && (<>
          {canVolunteer(g) && !g.sangmuApplied && (
            <button onClick={() => run({ type: "APPLY_SANGMU" })} disabled={busy}
              className="card mb-2 w-full px-4 py-3 text-left transition hover:border-[var(--brand)]">
              <div className="flex items-center gap-2">
                <span className="text-[13.5px] font-extrabold">🎽 상무 야구단 지원</span>
                <Pill tone="gold">선발 확률 {Math.round(sangmuOdds(g, overall(g.player)) * 100)}%</Pill>
              </div>
              <div className="mt-0.5 text-[11.5px] text-[var(--ink-3)]">
                해마다 정원이 있어 지원해도 떨어질 수 있습니다. 합격하면 18개월간 퓨처스리그에서 뜁니다.
              </div>
            </button>
          )}
          {g.sangmuApplied && g.military === "PENDING" && (
            <div className="card mb-2 px-4 py-3 text-[11.5px] text-[var(--ink-3)]">
              🎽 올해 상무 지원에서 떨어졌습니다.{" "}
              {canRetrySangmu(g) ? "내년에 다시 지원할 수 있습니다."
                : canVolunteer(g) ? "내년에는 입영 통지가 나옵니다."
                  : "지원 기회를 모두 썼습니다 — 다음은 현역 입대입니다."}
            </div>
          )}
          <Primary onClick={() => run({ type: "SKIP_STOVE" })} busy={busy}>
            {g.military === "PENDING" && p.age + 1 >= MILITARY_DEADLINE ? `${g.year + 1}년으로 →` : `${g.year + 1} 스프링캠프로 →`}
          </Primary>
          <KeepNudge risky />
          <RetireLink run={run} busy={busy} />
          </>)}
        </Wrap>
      );

    case "FA":
      return (
        <Wrap eyebrow="Free Agent" title="FA 협상"
          art={(
            <Banner bg={homeOf(computeHof(g).earned).art} h={200} y={0.35} className="mb-3" actors={[{ name: "civ-agent", h: 184, x: 0.27, bottom: 0 }]}>
              <div className="pl-[45%] text-[12.5px] font-extrabold leading-snug">에이전트가 제안서를 들고 찾아왔습니다.</div>
            </Banner>
          )}
          desc="구단 제안을 비교해 다음 행선지를 정합니다. 지금 계약이 마음에 들지 않으면 1년 미룰 수도 있습니다.">
          {(() => {
            /* 등급이 높을수록 보상이 무거워 붙는 구단이 줄어든다 */
            const fa = faGradeOf(g.contract?.salary ?? 0);
            const tone = fa.grade === "A" ? "var(--gold)" : fa.grade === "B" ? "var(--brand-2)" : "var(--ink-3)";
            return (
              <div className="card mb-3 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <span
                    className="num flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[17px] font-black text-white"
                    style={{ background: tone }}
                  >
                    {fa.grade}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[9.5px] font-black uppercase tracking-[0.18em] text-[var(--ink-3)]">
                      FA 등급
                    </div>
                    <div className="text-[12.5px] font-extrabold">
                      {fa.grade}등급 · 영입 구단 보상 부담 {fa.grade === "A" ? "큼" : fa.grade === "B" ? "보통" : "작음"}
                    </div>
                  </div>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-[var(--ink-3)]">
                  보상 {fa.compensation}.
                  {fa.grade === "A"
                    ? " 대우가 좋았던 만큼 데려가는 쪽 부담이 커서, 붙는 구단이 적습니다."
                    : fa.grade === "C"
                      ? " 보상 부담이 가벼워 여러 구단이 관심을 보입니다."
                      : " 적당한 보상이라 시장이 크게 좁아지지는 않습니다."}
                </p>
              </div>
            );
          })()}
          <div className="flex flex-col gap-2">
            {g.pendingOffers?.map((o) => {
              const t = teamById(o.teamId);
              return (
                <button key={o.teamId} onClick={() => run({ type: "ACCEPT_OFFER", teamId: o.teamId })} disabled={busy}
                  className="card px-4 py-3.5 text-left transition hover:!border-[var(--brand)] disabled:opacity-50">
                  <div className="flex items-center gap-3">
                    <Emblem teamId={t.id} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-extrabold">{t.name}</span>
                      <span className="block truncate text-[11px] text-[var(--ink-3)]">{o.note} · 전력 {Math.round(powerOf(g, t.id))}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="num block text-[12px] font-bold text-[var(--ink-3)]">{o.years}년</span>
                      <span className="num block text-[16px] font-black">{formatMoney(o.total)}</span>
                    </span>
                  </div>

                  {/* 같은 총액이라도 어떻게 짜였는지가 다르다 — 그걸 먼저 보여준다 */}
                  <div className="mt-2 flex items-center gap-1.5">
                    <Pill tone={o.incentive === 0 ? "brand" : o.incentive / o.total >= 0.3 ? "danger" : "neutral"}>
                      {o.styleNote.split(" —")[0]}
                    </Pill>
                    <span className="num text-[10.5px] font-bold text-[var(--ink-3)]">
                      보장 {Math.round((o.guaranteed / o.total) * 100)}%
                    </span>
                  </div>

                  <div className="mt-2.5 border-t border-[var(--line)] pt-2.5">
                    <div className="num flex items-baseline gap-2 text-[11.5px]">
                      <span className="w-[34px] shrink-0 font-extrabold text-[var(--brand)]">보장</span>
                      <span className="font-extrabold">{formatMoney(o.guaranteed)}</span>
                      <span className="text-[var(--ink-3)]">
                        계약금 {formatMoney(o.signingBonus)} · 연봉 {formatMoney(o.salary)}/년
                      </span>
                    </div>
                    <div className="num mt-1 flex items-baseline gap-2 text-[11.5px]">
                      <span className="w-[34px] shrink-0 font-extrabold text-[var(--gold)]">옵션</span>
                      <span className="shrink-0 font-extrabold">{o.incentive > 0 ? formatMoney(o.incentive) : "없음"}</span>
                      <span className="min-w-0 text-[var(--ink-3)]">{o.incentiveNote}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <button onClick={() => run({ type: "DEFER_FA" })} disabled={busy}
            className="card mt-3 w-full px-4 py-3 text-left transition hover:!border-[var(--brand)] disabled:opacity-50">
            <div className="text-[13.5px] font-extrabold">⏳ FA 신청 보류 (1년 연기)</div>
            <div className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--ink-3)]">
              올해는 권리를 행사하지 않고 팀에 남습니다. 한 시즌 더 뛰고 내년에 다시 자격을 얻습니다 —
              성적을 끌어올리면 더 좋은 제안을 받을 수 있지만, 나이가 한 살 더 들고 부상 위험도 함께 갑니다.
            </div>
          </button>
        </Wrap>
      );

    case "RETIRE_CHOICE": {
      // 방출은 되돌릴 수 없지만, 권고는 뿌리칠 수 있다
      const forced = g.retireForced !== false;
      return (
        <Wrap
          eyebrow="The End"
          title={whyOf(g) === "AGE" ? "마지막 시즌" : forced ? "커리어의 끝" : "은퇴 권고"}
          art={<div className="mb-3"><ShotBanner shot={exitShot(whyOf(g), g.manager?.styleId)} p={p} color={suit} h={300} rounded /></div>}
          desc={g.retireReason}>
          {forced ? (
            <Primary onClick={() => run({ type: "RETIRE" })} busy={busy}>유니폼을 벗는다 🎖️</Primary>
          ) : (
            <div className="flex flex-col gap-2">
              <button
                className="card px-4 py-3 text-left transition hover:border-[var(--brand)]"
                disabled={busy}
                onClick={() => run({ type: "KEEP_PLAYING" })}>
                <div className="text-[14px] font-extrabold">🔥 한 시즌 더 뛴다</div>
                <div className="mt-0.5 text-[11.5px] text-[var(--ink-3)]">
                  구단 신뢰와 인지도가 떨어지고, 자리를 지키기 어려워집니다.
                </div>
              </button>
              <button
                className="card px-4 py-3 text-left transition hover:border-[var(--brand)]"
                disabled={busy}
                onClick={() => run({ type: "RETIRE" })}>
                <div className="text-[14px] font-extrabold">🎖️ 유니폼을 벗는다</div>
                <div className="mt-0.5 text-[11.5px] text-[var(--ink-3)]">
                  박수받을 때 떠납니다. 통산 기록이 그대로 남습니다.
                </div>
              </button>
            </div>
          )}
        </Wrap>
      );
    }

    case "SECOND_LIFE": {
      const ctx = legacyContext(g, g.hofScore ?? 0);
      const opts = secondLifeOptions(ctx);
      const bye = farewellScene(g);
      return (
        <Wrap
          eyebrow="After Baseball"
          title={bye.title}
          art={<div className="mb-3"><ShotBanner shot={farewellShot(bye, computeHof(g).earned)} p={p} color={suit} h={300} rounded /></div>}
          desc={`${bye.body} 이제 무엇을 하며 살아갈지 고릅니다.`}>
          <div className="flex flex-col gap-2">
            {opts.map((o) => (
              <button
                key={o.id}
                className="card px-4 py-3 text-left transition hover:border-[var(--brand)]"
                disabled={busy}
                onClick={() => run({ type: "CHOOSE_SECOND_LIFE", pathId: o.id })}>
                <div className="text-[14px] font-extrabold">{o.icon} {o.name}</div>
                <div className="mt-0.5 text-[11.5px] text-[var(--ink-3)]">{o.desc}</div>
              </button>
            ))}
          </div>
        </Wrap>
      );
    }

    default: {
      const hof = computeHof(g);
      const vote = g.hofVote;
      const life = g.secondLife;
      const honor = retirementHonors(g), bye = farewellScene(g);
      // 구단이 식을 열어 준 사람만 꽃가루 아래에서 모자를 벗는다. 가족이나 후배 그림에는 내 이름을 얹지 않는다
      const own = farewellShot(bye, hof.earned);
      const shot: Shot = honor || ("who" in own && own.who) ? { scene: farewellOf(p) } : own;
      return (
        <Section eyebrow="Career Summary" title="은퇴">
          <div className="card overflow-hidden px-4 pb-5 text-center">
            <ShotBanner shot={shot} p={p} h={epilogue === "sum" ? 330 : 270} className="-mx-4 mb-3"
              color={teamById(honor?.teamId ?? g.seasons[g.seasons.length - 1]?.teamId ?? "")?.color ?? suit}>
              <div className="text-[10px] font-black uppercase tracking-[0.24em] opacity-60">{g.year} · Farewell</div>
              <div className="text-[24px] font-black leading-tight">{p.name}</div>
              <div className="mt-0.5 text-[15px] font-extrabold" style={{ color: "#ffd98a" }}>{hof.tier}</div>
            </ShotBanner>
            <SubTabs value={epilogue} onChange={setEpilogue} items={[
              { id: "sum", label: "커리어" },
              { id: "vote", label: vote ? "전당 투표" : "은퇴 후" },
              { id: "card", label: "성적표" },
            ]} />
            {epilogue === "sum" && (<>
            {(() => {
              if (!honor) return null;
              const t = teamById(honor.teamId);
              return (
                <div className="mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-extrabold"
                  style={{ background: `${t.color}18`, color: t.color }}>
                  {honor.kind === "영구결번" ? "🎽" : "🎤"} {t.short} {honor.kind}
                  {honor.kind === "영구결번" && ` · ${p.number}번`}
                </div>
              );
            })()}
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--ink-2)]">
              {p.name} 선수는 {p.age}세에 은퇴했습니다.<br />{g.retireReason}
            </p>
            <div className="mt-3 rounded-xl bg-[var(--surface-2)] px-3.5 py-3 text-left">
              <div className="text-[13px] font-extrabold">{bye.icon} {bye.title}</div>
              <p className="mt-1 text-[12px] leading-relaxed text-[var(--ink-2)]">{bye.body}{honor && ` ${honorLine(g, honor)}`}</p>
            </div>
            <div className="mt-4 grid grid-cols-6 gap-1.5">
              <SumCell label="시즌" value={hof.seasons} />
              <SumCell label="WAR" value={hof.war} />
              <SumCell label="수상" value={hof.awards} />
              <SumCell label="우승" value={hof.rings} />
              <SumCell label="메달" value={hof.medals} />
              <SumCell label="대기록" value={hof.feats} />
            </div>
            {/* 야구로 번 돈 — 커리어를 갈무리할 때 궁금해지는 숫자다 */}
            <div className="mt-2 rounded-xl bg-[var(--surface-2)] px-4 py-2.5">
              <div className="eyebrow">통산 연봉</div>
              <div className="num text-[19px] font-black text-[var(--ink)]">{formatMoney(hof.earned)}</div>
            </div>
            {allTimeRanks(g.seasons, p.kind).slice(0, 3).length > 0 && (
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {allTimeRanks(g.seasons, p.kind).slice(0, 3).map((r) => (
                  <Pill key={r.label} tone={r.rank <= 3 ? "gold" : "neutral"}>
                    {r.label} 역대 {r.rank}위
                  </Pill>
                ))}
              </div>
            )}
            <div className="mt-4 rounded-xl bg-[var(--brand)]/8 px-3 py-2.5">
              <span className="eyebrow">명예의 전당 점수</span>
              <div className="tabular text-[24px] font-black text-[var(--brand)]">{hof.score}</div>
            </div>
            </>)}

            {epilogue === "vote" && life && (
              <div className="mt-3 rounded-xl border border-[var(--line)] px-3.5 py-3 text-left">
                <div className="eyebrow mb-1">은퇴 후</div>
                <div className="text-[13.5px] font-extrabold">
                  {life.icon} {life.name}
                  {life.success && <span className="ml-1.5 text-[11px] text-[var(--gold)]">성공</span>}
                </div>
                <p className="mt-1 text-[12px] leading-relaxed text-[var(--ink-2)]">{life.story}</p>
              </div>
            )}

            {epilogue === "vote" && vote && <HofVoteBox g={g} vote={vote} busy={busy} run={run} />}

            {/*
              밖으로 나가는 한 장 — 열다섯 시즌을 걸어놓고 보여줄 게
              스크린샷뿐이면 아깝다. 서버가 없으므로 기기 안에서 그린다.
            */}
            {epilogue === "card" && <div className="text-left">
              <p className="text-[11.5px] leading-relaxed text-[var(--ink-3)]">
                {IN_TOSS ? "한 장으로 정리했습니다. 이미지로 저장할 수 있습니다." : "한 장으로 정리했습니다. 저장하거나 그대로 공유할 수 있습니다."}
              </p>
              <ShareCardBox card={shareCard(g)} />
              <KeepNudge />
            </div>}

            <Link href="/create" onClick={() => lifeBreak(g)} className="btn btn-primary mt-5 w-full py-3 text-[14px]">새로운 인생 시작하기</Link>
          </div>
        </Section>
      );
    }
  }
}

/**
 * 통보 오버레이 — 콜업·이적·발탁처럼 커리어가 꺾이는 사건은
 * 로그 한 줄로 흘려보내지 않고 확인을 받고 넘어간다.
 */
/** 겨울에 돌아가는 집 — 번 돈이 숫자가 아니라 방으로 보인다 */
function HomeBanner({ g }: { g: GameState }) {
  const home = homeOf(computeHof(g).earned);
  return (
    <Banner bg={home.art} h={200} y={0.35} className="mb-3">
      <div className="text-[9.5px] font-black uppercase tracking-[0.2em] opacity-60">Home</div>
      <div className="text-[15px] font-black">{home.name}</div>
      <div className="text-[11.5px] opacity-80">{home.line}</div>
    </Banner>
  );
}

/** 지옥 훈련 — 커리어 두 번뿐인 도박 */
function HellToggle({ g, on, onChange }: {
  g: GameState; on: boolean; onChange: (v: boolean) => void;
}) {
  const left = HELL_LIMIT - (g.hellUsed ?? 0);
  const odds = Math.round(hellOdds(g.player) * 100);
  const spent = left <= 0;

  return (
    <div className="grid grid-cols-2 gap-2">
      <button
        onClick={() => onChange(false)}
        className={`rounded-xl border px-3 py-2 text-left transition ${
          !on ? "border-[var(--brand)] bg-[var(--brand)]/6" : "border-[var(--line)] bg-[var(--surface)]"
        }`}>
        <div className="text-[13.5px] font-extrabold">🏋️ 일반 훈련</div>
        <p className="mt-0.5 text-[11px] leading-snug text-[var(--ink-3)]">
          정석대로. 결과가 확실합니다.
        </p>
      </button>

      <button
        onClick={() => !spent && onChange(true)}
        disabled={spent}
        className={`rounded-xl border px-3 py-2 text-left transition ${
          spent ? "border-[var(--line)] bg-[var(--surface-2)] opacity-55"
            : on ? "border-[var(--danger)] bg-[var(--danger)]/8" : "border-[var(--line)] bg-[var(--surface)]"
        }`}>
        <div className="flex items-center gap-1.5">
          <span className="text-[13.5px] font-extrabold">🔥 지옥 훈련</span>
          {spent
            ? <Pill tone="neutral">소진</Pill>
            : <Pill tone={on ? "danger" : "gold"}>{left}회 남음</Pill>}
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-[var(--ink-3)]">
          {spent
            ? `${HELL_LIMIT}번을 모두 썼습니다.`
            : <>성공 <b>{odds}%</b>. 크게 늘고 잠재력도 열립니다. 실패하면 한 해를 버립니다.</>}
        </p>
      </button>
    </div>
  );
}

/**
 * 커리어 갈림길.
 *
 * 화면을 덮어 잠깐 멈춰 세운다. **페이지 최상위에서 그린다** —
 * 애니메이션이 걸린 컨테이너 안에서 그리면 fixed가 그 안에 갇힌다.
 */
/**
 * 입단 계약서.
 *
 * 지명 결과를 로그 한 줄로 흘려보내면 커리어가 시작된 느낌이 없다.
 * 어느 팀이, 몇 순위로, 얼마에 데려가는지를 계약서 한 장으로 보여주고
 * **직접 서명해야** 다음으로 넘어간다.
 */
function SignModal({ g, onSign }: { g: GameState; onSign: () => void }) {
  const d = g.rookieDeal!;
  const t = teamById(d.teamId);
  const [signed, setSigned] = useState(false);
  return (
    <div className="fit fixed inset-0 z-[60] flex items-center justify-center bg-black/55 px-5 backdrop-blur-[2px]">
      <div className="pop max-h-[88dvh] w-full max-w-[420px] overflow-y-auto rounded-2xl bg-[var(--surface)] shadow-2xl">
        <Banner scene="scene-contract" p={g.player} h={230} rounded={false} />
        <div className="pinstripe px-5 py-4 text-white" style={{ backgroundColor: t.color }}>
          <div className="flex items-center gap-2.5">
            <Emblem teamId={t.id} size={34} />
            <div className="min-w-0 flex-1">
              <div className="text-[9.5px] font-black uppercase tracking-[0.2em] opacity-60">
                Player Contract
              </div>
              <div className="truncate text-[16px] font-black">{t.name}</div>
            </div>
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="flex flex-col gap-px overflow-hidden rounded-xl bg-[var(--line)]">
            <Row2 k="지명" v={d.overall === 0 ? "미지명 · 육성선수 계약" : `${d.round}라운드 전체 ${d.overall}순위`} />
            <Row2 k="계약금" v={d.bonus > 0 ? formatMoney(d.bonus) : "없음"} big />
            <Row2 k="첫해 연봉" v={formatMoney(d.salary)} big />
            <Row2 k="보직" v={`${d.role}`} />
            <Row2 k="구단" v={`전력 ${Math.round(powerOf(g, t.id))} · ${t.park.name}`} />
          </div>
          {d.wish && (
            <p className="mt-2.5 text-center text-[11.5px] font-extrabold text-[var(--brand-2)]">
              희망하던 구단의 지명을 받았습니다.
            </p>
          )}

          <div className="mt-4">
            <div className="eyebrow mb-1.5">서명란</div>
            <button
              onClick={() => setSigned(true)}
              data-sfx="sign"
              disabled={signed}
              className="relative flex h-[74px] w-full items-center justify-center rounded-xl border-2 border-dashed border-[var(--line)] bg-[var(--surface-2)] transition hover:border-[var(--brand-2)] disabled:border-solid disabled:border-[var(--brand)]"
            >
              {signed ? (
                <span className="sign text-[26px] font-black text-[var(--brand)]">{g.player.name}</span>
              ) : (
                <span className="text-[12px] font-bold text-[var(--ink-3)]">여기를 눌러 서명하세요</span>
              )}
            </button>
          </div>

          <button
            onClick={onSign}
            data-sfx="stamp"
            disabled={!signed}
            className="btn btn-primary mt-3 w-full py-3.5 text-[15px]"
          >
            {signed ? "계약서 제출 ✍️" : "서명이 필요합니다"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Row2({ k, v, big }: { k: string; v: string; big?: boolean }) {
  return (
    <div className="flex items-center gap-3 bg-[var(--surface)] px-3.5 py-2.5">
      <span className="w-[64px] shrink-0 text-[11px] font-bold text-[var(--ink-3)]">{k}</span>
      <span className={`num flex-1 text-right font-black ${big ? "text-[16px]" : "text-[12.5px]"}`}>{v}</span>
    </div>
  );
}

function EventModal({ g, ev, busy, run }: {
  g: GameState; ev: NonNullable<GameState["pendingEvent"]>; busy: boolean; run: (a: Action) => void;
}) {
  return (
    <div className="fit fixed inset-0 z-[60] flex items-center justify-center bg-black/50 px-5 backdrop-blur-[2px]">
      <div className="pop max-h-[86dvh] w-full max-w-[420px] overflow-y-auto rounded-2xl bg-[var(--surface)] shadow-2xl">
        <ShotBanner shot={eventShot(ev.key)} p={g.player} color={g.contract ? teamById(g.contract.teamId).color : SCHOOL_COLOR} h={250} />
        <div className="px-6 pt-4 text-center">
          <div className="text-[9.5px] font-black uppercase tracking-[0.2em] text-[var(--ink-3)]">
            Turning Point
          </div>
          <div className="text-[19px] font-black">{ev.icon} {josa(ev.title)}</div>
        </div>
        <div className="px-5 py-4">
          <p className="text-[12.5px] leading-relaxed text-[var(--ink-2)]">{josa(ev.body)}</p>
          <div className="mt-3 flex flex-col gap-2">
            {ev.options.map((o) => (
              <button key={o.id} onClick={() => run({ type: "CHOOSE_EVENT", optionId: o.id })} disabled={busy}
                className="card px-4 py-3 text-left transition hover:!border-[var(--brand)] disabled:opacity-50">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[13.5px] font-extrabold">{josa(o.label)}</span>
                  {o.risky && <Pill tone="danger">위험</Pill>}
                </div>
                <div className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--ink-3)]">{o.desc}</div>
              </button>
            ))}
          </div>
          <p className="mt-3 text-center text-[10.5px] leading-relaxed text-[var(--ink-3)]">
            {ev.key === "SPEED_SHIFT" || ev.key === "ROLE_SWITCH" ? "자리를 옮기면 그 결과는" : "이 선택의 결과는"} 다음 시즌이 끝날 때 드러납니다.
          </p>
        </div>
      </div>
    </div>
  );
}

function NoticeOverlay({ g, notice, onClose }: { g: GameState; notice: Notice; onClose: () => void }) {
  useSfxOnce(`${g.id}|${g.year}|${notice.eyebrow}|${notice.title}|${notice.body}`,
    () => notice.tone === "epic" ? [["epic"]] : notice.tone === "good" ? [["good"]] : notice.tone === "bad" ? [["bad"]] : [["page"]]);
  useBack(onClose);
  const suit = notice.eyebrow === "National Team" ? NATIONAL_COLOR
    : g.contract ? teamById(g.contract.teamId).color : SCHOOL_COLOR;
  const accent = notice.accent
    ?? (notice.tone === "bad" ? "var(--danger)" : notice.tone === "epic" ? "var(--gold)" : "var(--brand)");
  return (
    <div
      className="fit fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-5 backdrop-blur-[2px]"
      onClick={onClose}>
      <div
        className="pop max-h-[92dvh] w-full max-w-[420px] overflow-y-auto rounded-2xl bg-[var(--surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}>
        <ShotBanner shot={noticeShot(notice, g.manager?.styleId)} p={g.player} color={suit} h={250} />
        <div className="px-6 pt-4 text-center">
          <div className="text-[9.5px] font-black uppercase tracking-[0.2em] text-[var(--ink-3)]">
            {notice.eyebrow}
          </div>
          <div className="mt-0.5 text-[20px] font-black" style={{ color: accent }}>
            {notice.icon} {notice.title}
          </div>
        </div>

        <div className="px-6 py-4">
          <p className="text-[12.5px] leading-relaxed text-[var(--ink-2)]">{notice.body}</p>

          {notice.change && notice.change.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1.5">
              {notice.change.map((c, i) => (
                // 값이 길면 여러 줄이 된다 — 라벨은 한 줄로 두고 위쪽에 맞춘다
                <li key={i} className="flex items-start gap-2 rounded-lg bg-[var(--surface-2)] px-3 py-2 text-[12px]">
                  <span className="w-[68px] shrink-0 whitespace-nowrap text-[var(--ink-3)]">{c.label}</span>
                  <span className="text-[var(--ink-3)]">{c.from}</span>
                  <span className="text-[var(--ink-3)]">→</span>
                  <span className="font-extrabold" style={{
                    color: c.mood === "down" ? "var(--danger)"
                      : c.mood === "up" && notice.tone === "bad" ? "var(--turf)" : accent,
                  }}>{c.to}</span>
                </li>
              ))}
            </ul>
          )}

          <button onClick={onClose} className="btn btn-primary mt-4 w-full py-2.5 text-[13px]">
            확인
          </button>
        </div>
      </div>
    </div>
  );
}

/** 그해 국제대회 — 경기별 기록과 대회 통산 */
function IntlBox({ res }: { res: IntlResult }) {
  const hitter = isHitterLine(res.line);
  const head = hitter ? ["G", "AVG", "HR", "RBI", "OPS"] : ["G", "IP", "ERA", "SO", "WHIP"];
  const row = (l: StatLine) => hitter
    ? [String(l.g), fmt3((l as HitterLine).avg), String((l as HitterLine).hr),
       String((l as HitterLine).rbi), fmt3((l as HitterLine).ops)]
    : [String(l.g), fmtIP((l as PitcherLine).ip), fmt2((l as PitcherLine).era),
       String((l as PitcherLine).so), fmt2((l as PitcherLine).whip)];
  const icon = res.medal === "금" ? "🥇" : res.medal === "은" ? "🥈" : res.medal === "동" ? "🥉"
    : TOURNAMENTS[res.tournamentId].icon;

  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-[var(--line)]">
      <div className="flex items-center justify-between bg-[var(--surface-2)] px-3 py-2">
        <span className="eyebrow">국가대표 · {res.tournamentName}</span>
        <span className="flex items-center gap-1.5 text-[11.5px] font-extrabold">
          {icon} {res.medal ? `${res.medal}메달` : `${res.rank}위`}
          {res.exempted && <Pill tone="gold">🎖️ 병역 면제</Pill>}
        </span>
      </div>
      <table className="tabular w-full text-[11.5px]">
        <thead>
          <tr className="border-y border-[var(--line)] text-[9.5px] text-[var(--ink-3)]">
            <th className="px-2.5 py-1.5 text-left font-bold">라운드</th>
            <th className="px-2 py-1.5 text-left font-bold">상대</th>
            <th className="px-2 py-1.5 text-right font-bold">결과</th>
            {head.map((h) => <th key={h} className="px-2 py-1.5 text-right font-bold">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {res.games.map((gm, i) => (
            <tr key={i} className="border-b border-[var(--line)] last:border-0">
              <td className={`px-2.5 py-1.5 font-bold ${gm.won ? "text-[var(--brand)]" : "text-[var(--ink-3)]"}`}>{gm.round}</td>
              <td className="px-2 py-1.5 text-[var(--ink-2)]">{gm.opponent}</td>
              <td className={`px-2 py-1.5 text-right font-extrabold ${gm.won ? "text-[var(--brand)]" : "text-[var(--danger)]"}`}>
                {gm.won ? "승" : "패"} {gm.score}
              </td>
              {gm.appeared === false
                ? <td className="px-2 py-1.5 text-right text-[var(--ink-3)]" colSpan={head.length}>결장</td>
                : row(gm.line).map((v, j) => <td key={j} className="px-2 py-1.5 text-right text-[var(--ink-2)]">{v}</td>)}
            </tr>
          ))}
          <tr className="bg-[var(--surface-2)] font-extrabold">
            <td className="px-2.5 py-1.5" colSpan={3}>대회 통산</td>
            {row(res.line).map((v, j) => <td key={j} className="px-2 py-1.5 text-right">{v}</td>)}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** 은퇴 5년 뒤부터 열리는 명예의 전당 헌액 투표 */
function HofVoteBox({ g, vote, busy, run }: {
  g: GameState; vote: HofVote; busy: boolean; run: (a: Action) => void;
}) {
  useSfxOnce(vote.inducted ? `${g.id}|hof` : null, () => [["epic"], ["roar", 0.8]]);
  const next = vote.firstYear + vote.ballots.length;
  return (
    <div className="mt-3 rounded-xl border border-[var(--line)] px-3.5 py-3 text-left">
      <div className="eyebrow mb-1.5">명예의 전당 헌액 투표</div>

      {vote.ballots.length === 0 && !vote.closed && (
        <p className="text-[12px] leading-relaxed text-[var(--ink-2)]">
          은퇴 {HOF_WAIT}년 뒤인 <b>{vote.firstYear}년</b>부터 후보에 오릅니다.
          기자단 투표에서 {HOF_CUT}% 이상을 얻어야 헌액됩니다.
        </p>
      )}

      {vote.ballots.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {vote.ballots.map((b) => (
            <li key={b.ballot} className="flex items-center gap-2">
              <span className="w-[62px] shrink-0 text-[11px] font-bold text-[var(--ink-3)]">
                {b.year} {b.ballot}차
              </span>
              <span className="h-[7px] flex-1 overflow-hidden rounded-full bg-[var(--surface-2)]">
                <span
                  className="block h-full rounded-full"
                  style={{
                    width: `${b.share}%`,
                    background: b.share >= HOF_CUT ? "var(--gold)" : "var(--brand)",
                  }}
                />
              </span>
              <span className="tabular w-[42px] shrink-0 text-right text-[11.5px] font-extrabold">
                {b.share}%
              </span>
            </li>
          ))}
        </ul>
      )}

      {vote.inducted && (
        <div className="mt-2.5 rounded-lg bg-[var(--gold)]/15 px-3 py-2 text-center text-[12.5px] font-black text-[var(--gold)]">
          🏛️ 명예의 전당 헌액 · {g.player.name}
        </div>
      )}
      {vote.closed && !vote.inducted && (
        <p className="mt-2.5 text-[11.5px] text-[var(--ink-3)]">
          후보 자격을 잃었습니다. 기록은 남지만 전당에는 오르지 못했습니다.
        </p>
      )}
      {!vote.closed && (
        <button
          className="btn btn-ghost mt-2.5 w-full py-2 text-[12.5px]"
          disabled={busy}
          onClick={() => run({ type: "HOF_BALLOT" })}>
          {next}년 투표 결과 확인 🗳️
        </button>
      )}
    </div>
  );
}

/** 접힌 형태의 성적 요약 한 줄 */
/**
 * 이 기록을 어디서 쌓았는가.
 * 지금 소속을 그대로 쓰면, 6월까지 1군에서 뛰고 7월에 내려간 선수의
 * 전반기 기록이 통째로 "2군"으로 적힌다.
 */
function whereLabel(g: GameState, half = false): { text: string; pro: boolean } | null {
  const by = g.seasonByLevel;
  // 트레이드로 자리가 바뀌어도 전반기는 전반기에 맡은 자리로 적는다
  const role = (half ? g.monthLines?.[g.monthLines.length - 1]?.role : null) ?? g.seasonRole ?? "";
  // 전반기 마지막에 콜업되면 `seasonRole`은 이미 새 자리다 — "2군 · 백업"이 된다
  if (half && by && !(by.KBO && by.MINOR) && (by.KBO ? "KBO" : "MINOR") !== g.seasonLevel) {
    return { text: by.KBO ? "1군" : "2군", pro: !!by.KBO };
  }
  if (by?.KBO && by?.MINOR) return { text: "1군 · 2군", pro: true };
  if (by?.KBO) return { text: `1군 · ${role}`, pro: true };
  if (by?.MINOR) return { text: `2군 · ${role}`, pro: false };
  if (!g.seasonLevel) return null;
  return {
    text: `${LEVEL_SHORT[g.seasonLevel] ?? g.seasonLevel}${g.seasonRole ? ` · ${g.seasonRole}` : ""}`,
    pro: g.seasonLevel === "KBO",
  };
}

function Strip({ label, line, where }: {
  label: string; line: StatLine; where?: { text: string; pro: boolean } | null;
}) {
  const cells = isHitterLine(line)
    ? [["AVG", fmt3(line.avg)], ["HR", String(line.hr)], ["RBI", String(line.rbi)],
       ["OPS", fmt3(line.ops)], ["WAR", line.war.toFixed(1)]]
    : [["ERA", fmt2((line as PitcherLine).era)], ["IP", fmtIP((line as PitcherLine).ip)],
       ["SO", String((line as PitcherLine).so)],
       ["WHIP", fmt2((line as PitcherLine).whip)], ["WAR", line.war.toFixed(1)]];
  return (
    <div className="card mb-3 px-3.5 py-3">
      <div className="mb-1.5 flex items-center gap-1.5">
        <span className="eyebrow">{label}</span>
        {where && <Pill tone={where.pro ? "brand" : "neutral"}>{where.text}</Pill>}
      </div>
      <div className="tabular grid grid-cols-5 gap-1">
        {cells.map(([k, v]) => (
          <div key={k} className="text-center">
            <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--ink-3)]">{k}</div>
            <div className="text-[14px] font-extrabold">{v}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** 구단이 제시한 시즌 목표 */
function GoalCard({ g }: { g: GameState }) {
  const goal = g.seasonGoal!;
  return (
    <div className="card mb-3 flex items-start gap-3 px-3.5 py-3">
      <span className="text-[18px] leading-none">🎯</span>
      <div className="min-w-0 flex-1">
        <div className="eyebrow">구단이 제시한 목표</div>
        <div className="text-[13.5px] font-extrabold">{goal.label}</div>
        <div className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--ink-3)]">{goal.desc}</div>
      </div>
      <span className="tabular shrink-0 text-right text-[10.5px] font-bold">
        <span className="block text-[var(--brand-2)]">달성 +{goal.reward}</span>
        <span className="block text-[var(--danger)]">실패 {goal.penalty}</span>
      </span>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex-1 rounded-lg bg-[var(--surface-2)] px-2 py-1.5 text-center">
      <div className="eyebrow">{label}</div>
      <div className="tabular text-[12.5px] font-extrabold">{value}</div>
    </div>
  );
}

function SumCell({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-xl bg-[var(--surface-2)] px-1 py-2">
      <div className="eyebrow">{label}</div>
      <div className="tabular text-[15px] font-extrabold">{value}</div>
    </div>
  );
}

function RetireLink({ run, busy }: { run: (a: Action) => void; busy: boolean }) {
  return (
    <button
      onClick={async () => { if (await ask("정말 은퇴하시겠습니까? 되돌릴 수 없습니다.", "은퇴")) run({ type: "RETIRE" }); }}
      disabled={busy}
      className="mt-4 w-full text-center text-[11.5px] text-[var(--ink-3)] underline underline-offset-2 hover:text-[var(--danger)]"
    >은퇴 선언하기</button>
  );
}

/* ================================================================== */

function DetailLine({ line, awards }: { line: StatLine; awards?: string[] }) {
  // [표시 이름, 값, 타이틀 대응 키] — 요약 5칸에 없는 부문(안타·득점·출루율·장타율·도루·이닝·세이브·홀드)은 이 표에만 나온다
  const items: [string, string | number, string?][] = isHitterLine(line)
    ? [["G", line.g], ["PA", line.pa], ["H", line.h, "h"], ["2B", line.b2], ["3B", line.b3],
       ["R", line.r, "r"], ["BB", line.bb], ["SO", line.so], ["SB", line.sb, "sb"],
       ["OBP", fmt3(line.obp), "obp"], ["SLG", fmt3(line.slg), "slg"]]
    : [["G", line.g], ["GS", (line as PitcherLine).gs], ["IP", fmtIP((line as PitcherLine).ip), "ip"],
       ["SV", (line as PitcherLine).sv, "sv"], ["HLD", (line as PitcherLine).hld, "hld"],
       ["H", line.h], ["BB", line.bb], ["SO", line.so, "so"], ["HR", (line as PitcherLine).hrAllowed],
       ["WHIP", fmt2((line as PitcherLine).whip)], ["K/9", fmt2((line as PitcherLine).k9)]];
  return (
    <div className="tabular grid grid-cols-4 gap-y-2 text-[11.5px]">
      {items.map(([k, v, stat]) => {
        const title = stat ? titleOfStat(awards, stat) : null;
        return (
          <div key={k} className="flex flex-col" title={title ?? undefined}>
            <span className={`text-[9.5px] font-bold uppercase tracking-wider ${
              title ? "text-[var(--gold)]" : "text-[var(--ink-3)]"
            }`}>{title ? "👑 " : ""}{k}</span>
            <span className={`font-bold ${title ? "text-[var(--gold)]" : ""}`}>{v}</span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * 동기 보드 — 같은 해에 지명받은 선수들이 지금 어디까지 왔는가.
 * "내가 리그 1위"보다 "내가 류태호를 제쳤다"가 기록에 무게를 싣는다.
 */
function RivalBoard({ g, myWar }: { g: GameState; myWar: number }) {
  const rows = [
    ...(g.rivals ?? []).map((r) => ({
      key: r.id, name: r.name, teamId: r.teamId, pick: `${r.pick}순위`,
      pos: r.position, seasons: r.seasons, war: r.war,
      titles: r.titles, mvp: r.mvp, gone: r.retiredYear, epitaph: r.epitaph, me: false,
    })),
    {
      key: "me", name: g.player.name, teamId: g.contract?.teamId ?? "-",
      pick: g.draftPick ? (g.draftPick.overall === 0 ? "육성" : `${g.draftPick.overall}순위`) : "—",
      pos: g.player.position,
      seasons: seasonsAtLevel(g.seasons, "KBO").length, war: myWar,
      titles: g.seasons.reduce((a, s) => a + s.awards.filter((w) => MAJOR_TITLES.includes(w) && w !== "정규시즌 MVP").length, 0),
      mvp: g.seasons.reduce((a, s) => a + s.awards.filter((w) => w === "정규시즌 MVP").length, 0),
      gone: (g.phase === "RETIRED" || g.phase === "SECOND_LIFE" ? g.year : null) as number | null, epitaph: null as string | null, me: true,
    },
  ].sort((a, b) => b.war - a.war);

  return (
    <div className="flex flex-col gap-1.5">
      {rows.map((r, i) => (
        <div key={r.key}
          className="flex items-center gap-2 rounded-lg px-2.5 py-2"
          style={{
            background: r.me ? "var(--brand)" : "var(--surface-2)",
            color: r.me ? "#fff" : undefined,
            opacity: r.gone ? 0.6 : 1,
          }}>
          <span className={`num w-[18px] shrink-0 text-center text-[12px] font-black ${r.me ? "" : "text-[var(--ink-3)]"}`}>{i + 1}</span>
          <Emblem teamId={r.teamId} size={20} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12.5px] font-extrabold">
              {r.name}{r.me && " (나)"}
            </span>
            <span className={`block text-[9.5px] ${r.me ? "opacity-70" : "text-[var(--ink-3)]"}`}>
              {r.pick} · {r.pos} · {r.seasons > 0 ? `1군 ${r.seasons}시즌` : r.gone ? "1군 기록 없음" : "2군"}{r.gone ? ` · ${r.gone} 은퇴` : ""}
            </span>
          </span>
          <span className="shrink-0 text-right">
            <span className="num block text-[13px] font-black">{r.war.toFixed(1)}</span>
            <span className={`block text-[9px] ${r.me ? "opacity-70" : "text-[var(--ink-3)]"}`}>
              WAR{r.mvp ? ` · MVP ${r.mvp}` : r.titles ? ` · 타이틀 ${r.titles}` : ""}
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * 우리 팀 — 이름 있는 동료들.
 * **내 자리를 막고 있는 사람**을 맨 위에 띄운다 — 그게 지금 가장 중요한 정보다.
 */
function SquadBoard({ g }: { g: GameState }) {
  const me = { kind: g.player.kind, position: g.player.position };
  const blocker = blockerOf(g.squad, me);
  const myOvr = overall(g.player);
  const rows = (g.squad ?? []).slice().sort((a, b) => {
    const ra = a.id === blocker?.id ? 0 : competesWith(me, a) ? 1 : 2;
    const rb = b.id === blocker?.id ? 0 : competesWith(me, b) ? 1 : 2;
    return ra - rb || overall(b.player) - overall(a.player);
  });
  return (
    <div className="flex flex-col gap-1.5">
      {rows.map((m) => {
        const ovr = overall(m.player);
        const isBlocker = m.id === blocker?.id;
        const rival = competesWith(me, m);
        return (
          <div key={m.id} className="flex items-center gap-2 rounded-lg px-2.5 py-2"
            style={{
              // 나보다 센 경쟁자만 금색으로 세운다 — 내가 앞선 해까지 강조하면 늘 경고처럼 보인다
              background: isBlocker && ovr > myOvr ? "color-mix(in srgb, var(--gold) 9%, transparent)" : "var(--surface-2)",
              boxShadow: isBlocker && ovr > myOvr ? "inset 0 0 0 1px var(--gold)" : undefined,
            }}>
            <span className="relative shrink-0">
              <Avatar name={mateArt(m)} color={g.contract ? teamById(g.contract.teamId).color : undefined} size={42} />
              <span className="jersey absolute -bottom-1 -right-1 rounded bg-[var(--brand)] px-1 text-[9px] text-white">{m.player.number}</span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-1.5">
                <b className="text-[12.5px]">{m.name}</b>
                {rival && (
                  <span className="rounded-full px-1.5 py-[1px] text-[9px] font-black"
                    style={{ background: "color-mix(in srgb, var(--gold) 13%, transparent)", color: "var(--gold)" }}>
                    {isBlocker && ovr > myOvr ? "내 자리를 막고 있다" : isBlocker ? "내가 앞서 있다" : "자리 경쟁"}
                  </span>
                )}
                {!rival && (
                  <span className="text-[9.5px] font-bold text-[var(--ink-3)]">{SLOT_LABEL[mateLabel(m)]}</span>
                )}
              </span>
              <span className="block text-[9.5px] text-[var(--ink-3)]">
                {POSITION_LABEL[m.position] ?? m.position} · {m.player.age}세 · {mateRole(m)}
              </span>
            </span>
            <span className="shrink-0 text-right">
              <span className="num block text-[13px] font-black"
                style={{ color: rival ? (ovr > myOvr ? "var(--danger)" : "var(--brand-2)") : undefined }}>
                {ovr}
              </span>
              <span className="block text-[9px] text-[var(--ink-3)]">OVR</span>
            </span>
          </div>
        );
      })}
      <p className="mt-1 text-[11px] leading-relaxed text-[var(--ink-3)]">
        같은 자리를 보는 선수가 <b>이 팀의 보통 경쟁자보다 센지</b>가 내 보직에 반영됩니다.
        동료는 해마다 은퇴하고, FA로 떠나고, 새로 들어옵니다.
      </p>
    </div>
  );
}

function CareerTab({ g }: { g: GameState }) {
  const kbo = seasonsAtLevel(g.seasons, "KBO");
  // 1군을 오간 시즌은 2군 표에도 그 몫만 들어간다
  const other = [
    ...g.seasons.filter((x) => x.level !== "KBO" && x.level !== "MINOR"),
    ...seasonsAtLevel(g.seasons, "MINOR"),
  ].sort((a, b) => a.year - b.year || (a.level === "MINOR" ? 1 : -1));
  const totals = careerTotals(g.seasons, g.player.kind, "KBO");
  const counted = g.seasons.flatMap((s) => s.awards)
    .reduce<Record<string, number>>((a, x) => ({ ...a, [x]: (a[x] ?? 0) + 1 }), {});
  // 이달의 선수는 시즌 수상 배열이 아니라 달 단위로 쌓이므로 따로 센다
  const potmTotal = g.seasons.reduce((a, s) => a + (s.potm?.length ?? 0), 0);
  if (potmTotal) counted["이달의 선수"] = potmTotal;

  const [view, setView] = useState<"line" | "class" | "nation">("line");

  return (
    <div className="mx-auto w-full max-w-[460px]">
      <div className="px-4 pt-4">
        <SubTabs value={view} onChange={setView} items={[
          { id: "line", label: "통산 기록" }, { id: "class", label: "동기" }, { id: "nation", label: "국가대표" },
        ]} />
      </div>
      {view === "class" && !g.rivals?.length && <Section><Empty>드래프트를 거치면 동기 여섯 명이 생깁니다.</Empty></Section>}
      {view === "nation" && !g.intlResults.length && <Section><Empty>{g.nationalQuit ? `태극마크를 달지 않고 ${g.nationalQuit}년에 대표팀에서 은퇴했습니다.` : "아직 태극마크를 단 적이 없습니다."}</Empty></Section>}
      {view === "line" && <Section eyebrow="KBO" title="프로 통산 기록">
        {kbo.length === 0
          ? <Empty>아직 1군 기록이 없습니다.</Empty>
          : <SeasonTable seasons={kbo} kind={g.player.kind} totals={totals as unknown as Record<string, number>} />}
      </Section>}

      {view === "class" && !!g.rivals?.length && (
        <Section eyebrow="Draft Class" title={`${g.rivals.length + 1}인의 동기`}>
          <Fold open title="같은 해에 입단한 선수들"
            count={`통산 WAR ${myRankAmong(g.rivals, (totals as unknown as Record<string, number>).war)}위 / ${g.rivals.length + 1}명`}>
            <RivalBoard g={g} myWar={(totals as unknown as Record<string, number>).war} />
          </Fold>
        </Section>
      )}

      {view === "line" && allTimeRanks(g.seasons, g.player.kind).length > 0 && (
        <Section eyebrow="All-Time" title="KBO 역대 순위">
          <div className="card flex flex-wrap gap-2 px-4 py-3.5">
            {allTimeRanks(g.seasons, g.player.kind).map((r) => (
              <span key={r.label}
                className="tabular rounded-lg px-2.5 py-1.5 text-[11.5px] font-extrabold"
                style={{
                  background: r.rank <= 3 ? "var(--gold)" : "var(--surface-2)",
                  color: r.rank <= 3 ? "#fff" : "var(--ink)",
                }}>
                통산 {r.label} {r.value.toLocaleString()} · 역대 {r.rank}위
              </span>
            ))}
          </div>
        </Section>
      )}

      {view === "nation" && g.intlResults.length > 0 && (
        <Section eyebrow="National Team" title="국가대표 전적">
          {g.nationalQuit && <p className="mb-2 text-[12px] text-[var(--ink-3)]">{g.nationalQuit}년에 대표팀에서 은퇴했습니다.</p>}
          <ul className="flex flex-col gap-2">
            {g.intlResults.map((r, i) => (
              <li key={i} className="card flex items-center gap-3 px-3.5 py-3">
                <span className="text-[18px]">{TOURNAMENTS[r.tournamentId].icon}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[13px] font-extrabold">{r.year} {r.tournamentName}</span>
                    {r.medal && <Pill tone="gold">{r.medal}메달</Pill>}
                    {r.exempted && <Pill tone="brand">병역 면제</Pill>}
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-[var(--ink-3)]">{r.note}</div>
                  {r.games.length > 0 && (
                    <ul className="tabular mt-1.5 flex flex-col gap-0.5">
                      {r.games.map((gm, j) => (
                        <li key={j} className="flex items-center gap-2 text-[11px]">
                          <span className="w-[78px] shrink-0 text-[var(--ink-3)]">{gm.round}</span>
                          <span className="min-w-0 flex-1 truncate">vs {gm.opponent}</span>
                          <span className={`font-extrabold ${gm.won ? "text-[var(--brand)]" : "text-[var(--danger)]"}`}>
                            {gm.won ? "승" : "패"} {gm.score}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {view === "line" && Object.keys(counted).length > 0 && (
        <Section eyebrow="Awards" title="수상 내역">
          <div className="card flex flex-wrap gap-1.5 px-4 py-3.5">
            {Object.entries(counted).sort((a, b) => b[1] - a[1])
              .map(([k, v]) => <Pill key={k} tone="gold">🏅 {k}{v > 1 ? ` ×${v}` : ""}</Pill>)}
          </div>
        </Section>
      )}

      {view === "line" && other.length > 0 && (
        <div className="px-4 py-4">
          {/* 1군 기록이 먼저다 — 그 아래 기록은 찾아볼 때만 편다 */}
          <Fold title="아마추어 · 2군 · 군 복무" count={`${other.length}시즌`} tone="card">
            <SeasonTable seasons={other} kind={g.player.kind} />
          </Fold>
        </div>
      )}
    </div>
  );
}

function PlayerTab({ g, onHelp, onRisk }: { g: GameState; onHelp: (id: StatId) => void; onRisk: () => void }) {
  const p = g.player;
  const ovr = overall(p);
  const proYears = g.seasons.filter((r) => r.level === "KBO" || r.level === "MINOR").length;
  const scout = scoutedOverall(p, proYears, g.createdAt);
  const trait = traitById(p.trait);
  const style = styleOf(p);
  const nick2 = nickname(g);
  // 유니폼을 벗은 뒤에는 계약도 감독도 자리 경쟁도 지난 일이다
  const done = g.phase === "RETIRED" || g.phase === "SECOND_LIFE";
  const team = g.contract ? teamById(g.contract.teamId) : null;
  const ab = p.abilities as unknown as Record<string, number>;
  const [view, setView] = useState<"ability" | "team" | "info">("ability");

  return (
    <>
      <div className="px-4 pt-4">
        <SubTabs value={view} onChange={setView} items={[
          { id: "ability", label: "능력" }, { id: "team", label: "우리 팀" }, { id: "info", label: "정보" },
        ]} />
      </div>
      {view === "team" && !g.contract && <Section><Empty>아직 프로 구단에 입단하지 않았습니다.</Empty></Section>}
      {view === "team" && g.league && g.contract && (
        <Section eyebrow="League" title="리그 판도">
          <StandingsFold g={g} open />
          <Fold title={g.phase === "SPRING_CAMP" ? "지난해 구단 전력" : "올해 구단 전력"} count={`${teamById(g.contract.teamId).short} ${rankOf(g, g.contract.teamId)}위권`}>
            <div className="flex flex-col gap-1">
              {projectedRanks(g).map((r) => {
                const t = teamById(r.id);
                const mine = r.id === g.contract!.teamId;
                const tr = powerTrend(g, r.id);
                return (
                  <div key={r.id} className="flex items-center gap-2 rounded-lg px-2.5 py-1.5"
                    style={{ background: mine ? "var(--brand)" : "var(--surface-2)", color: mine ? "#fff" : undefined }}>
                    <span className={`num w-[18px] shrink-0 text-center text-[11px] font-black ${mine ? "" : "text-[var(--ink-3)]"}`}>{r.rank}</span>
                    <Emblem teamId={r.id} size={18} />
                    <span className="min-w-0 flex-1 truncate text-[12px] font-bold">{t.short}</span>
                    {/* 작년 대비 — 지금 뜨는 팀인지 지는 팀인지가 이적 판단의 전부다 */}
                    <span className="num shrink-0 text-[10px] font-bold"
                      style={{ color: mine ? "rgba(255,255,255,.75)" : tr >= 1 ? "var(--brand-2)" : tr <= -1 ? "var(--danger)" : "var(--ink-3)" }}>
                      {tr >= 1 ? `▲${tr.toFixed(0)}` : tr <= -1 ? `▼${Math.abs(tr).toFixed(0)}` : "—"}
                    </span>
                    <span className="num w-[26px] shrink-0 text-right text-[12px] font-black">{Math.round(r.power)}</span>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-[var(--ink-3)]">
              구단 전력은 <b>해마다 움직입니다</b> — 리그 평균은 그대로이고 팀끼리 주고받습니다.
              지금 우리 팀은 <b>{teamPhase(g, g.contract!.teamId)}</b>입니다.
            </p>
          </Fold>
        </Section>
      )}

      {view === "team" && g.manager && g.contract && !done && (
        <Section eyebrow="Manager" title="감독">
          <div className="card flex items-center gap-3 px-4 py-3.5">
            <Avatar name={managerArt(g.manager.styleId)} color={teamById(g.contract.teamId).color} size={58} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-1.5">
                <b className="text-[13.5px]">{g.manager.name}</b>
                <Pill>{managerStyle(g.manager.styleId).name}</Pill>
                <span className="num text-[9.5px] text-[var(--ink-3)]">부임 {g.manager.since}년 · {g.manager.seasons + 1}년차</span>
              </span>
              <span className="mt-0.5 block text-[11.5px] leading-relaxed text-[var(--ink-3)]">
                {managerStyle(g.manager.styleId).desc}
              </span>
            </span>
            <span className="shrink-0 text-right">
              <span className="eyebrow">나를 보는 눈</span>
              <span className="block text-[11.5px] font-extrabold"
                style={{ color: managerFit(g.manager, g) >= 0.8 ? "var(--brand-2)" : managerFit(g.manager, g) <= -0.8 ? "var(--danger)" : undefined }}>
                {managerView(g.manager, g)}
              </span>
            </span>
          </div>
        </Section>
      )}

      {view === "team" && !!g.squad?.length && g.contract && !done && (
        <Section eyebrow="Clubhouse" title="우리 팀">
          <Fold open title="같이 뛰는 선수들" count={`${g.squad.length}명`}>
            <SquadBoard g={g} />
          </Fold>
        </Section>
      )}

      {view === "ability" && (<>
      <Section eyebrow="Ability" title="능력치"
        action={
          <div className="flex gap-1.5">
            <Pill tone="brand">OVR {ovr}</Pill>
            <Pill tone="gold">잠재 {scout.known ? scout.lo : `${scout.lo}~${scout.hi}`}</Pill>
          </div>
        }>
        <div className="card grid gap-2.5 px-4 py-4 sm:grid-cols-2 sm:gap-x-8">
          {abilityKeys(p.kind).map((k) => {
            const sc = scoutedPotential(p, k, proYears, g.createdAt);
            return (
              <AbilityBar key={k} k={k} value={ab[k]}
                potential={sc.lo} potentialHi={sc.hi} known={sc.known} />
            );
          })}
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-[var(--ink-3)]">
          {scout.known
            ? "프로에서 충분히 뛰어 잠재력이 확정되었습니다."
            : `잠재력은 스카우트의 추정치입니다. 프로 시즌을 보낼수록 범위가 좁혀집니다 (현재 ${proYears}시즌).`}
        </p>
        {!g.retireReason && <div className="mt-3"><RiskRow p={p} resolveId={g.contract ? g.seasonResolve : null} perks={g.contract ? g.perks : []} onOpen={() => onRisk()} /></div>}
      </Section>

      {!!g.perks?.length && (
        <Section eyebrow="Specials" title="특수능력" >
          <div className="flex flex-col gap-2">
            {g.perks.map((id) => abilityById(id)).filter(Boolean).map((a) => (
              <div key={a!.id} className="card flex items-start gap-2.5 px-3.5 py-2.5"
                style={a!.blue ? { borderColor: "var(--danger)" } : undefined}>
                <span className="text-[17px] leading-none">{a!.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <b className="text-[13px]" style={{ color: a!.blue ? "var(--danger)" : "var(--gold)" }}>{a!.name}</b>
                    {g.perkYears?.[a!.id] && (
                      <span className="text-[9.5px] text-[var(--ink-3)]">
                        <span className="num">{g.perkYears[a!.id]}</span>년 획득
                        {g.perkWhy?.[a!.id] ? ` · ${g.perkWhy[a!.id]}` : ""}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-[11.5px] leading-relaxed text-[var(--ink-2)]">{a!.desc}</span>
                </span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--ink-3)]">
            특수능력은 커리어 중에 <b>얻고 잃습니다.</b> 승부처에 걸리는 능력은 해당 상황의 성공률에
            이미 반영되어 표시됩니다 (한 장면 최대 ±20%p).
          </p>
        </Section>
      )}
      </>)}

      {view === "info" && (<>
      <Section eyebrow="Status" title="상태">
        <div className="grid grid-cols-2 gap-2">
          <Gauge label="컨디션" value={p.condition} onHelp={() => onHelp("condition")} />
          <Gauge label="인지도" value={p.fame} onHelp={() => onHelp("fame")} />
          <Gauge label={g.contract ? "구단 신뢰" : "감독 신뢰"} value={g.trust} onHelp={() => onHelp("trust")} />
          <Gauge label="동료 관계" value={g.teammate} onHelp={() => onHelp("teammate")} />
        </div>
      </Section>

      <Section eyebrow="Profile" title="선수 정보">
        <dl className="card divide-y divide-[var(--line)] px-4 text-[12.5px]">
          <Row k="선수 유형" v={<><b>{style.name}</b> <span className="text-[var(--ink-3)]">— {style.desc}</span></>} />
          <Row k="특성" v={<><b>{trait.name}</b> <span className="text-[var(--ink-3)]">— {trait.desc}</span></>} />
          <Row k="소속" v={team ? done ? `${team.name} (은퇴)` : `${team.name} (${g.contract?.role})` : "아마추어"} />
          {team && (
            <Row k="홈구장" v={<><b>{team.park.name}</b> <span className="text-[var(--ink-3)]">— {team.park.label}</span></>} />
          )}
          {nick2 && <Row k="별명" v={<b>{nick2}</b>} />}
          <Row k={done ? "마지막 연봉" : "연봉"} v={done && g.contract ? formatMoney(g.contract.salary) : g.contract
            ? `${formatMoney(g.contract.salary)} · ${g.contract.years}년 계약${
              // 1년 계약에 남은 해를 적으면 신인 첫해가 "1년 계약 · 잔여 2년"이 된다
              g.contract.years <= 1 ? ""
                : g.contract.remaining <= 0 ? " · 마지막 해" : ` · 올해 포함 ${g.contract.remaining + 1}년 남음`
            }`
            : "—"} />
          {!done && !!g.contract?.incentivePerYear && g.contract.incentiveTerm && (
            <Row k="계약 옵션" v={`${formatMoney(g.contract.incentivePerYear)} · ${g.contract.incentiveTerm}`} />
          )}
          <Row k="병역" v={
            <span className={g.military === "PENDING" ? "text-[var(--danger)]" : undefined}>
              {MILITARY_LABEL[g.military]}
              {g.military === "PENDING" && ` (${Math.max(0, MILITARY_DEADLINE - p.age)}년 남음)`}
            </span>
          } />
          <Row k="드래프트" v={g.draftPick
            ? (g.draftPick.overall === 0 ? "미지명 (육성선수)" : `${g.draftPick.round}라운드 전체 ${g.draftPick.overall}순위 · ${teamById(g.draftPick.teamId).short}`)
            : "미정"} />
          {/* FA를 막는 조건이 둘이다(등록일수·계약 잔여) — 지금 걸려 있는 쪽을 보여준다 */}
          <Row k="1군 등록" v={(() => {
            const need = Math.max(0, FA_SERVICE + g.faUsed * 4 - g.serviceYears);
            const svc = `${g.serviceYears.toFixed(1)}년`;
            if (done) return svc;
            if (need > 0) return `${svc} · FA까지 ${need.toFixed(1)}년`;
            if ((g.contract?.remaining ?? 0) > 0) return `${svc} · FA 자격 충족 (계약 ${g.contract!.remaining + 1}년 남음)`;
            return `${svc} · 이번 시즌 뒤 FA`;
          })()} />
          <Row k="투/타" v={`${HAND_LABEL[p.throws]}투 ${HAND_LABEL[p.bats]}타`} />
          {g.chains.length > 0 && !done && (
            <Row k="진행 중" v={
              <span className="text-[var(--brand)]">
                {g.chains.map((c) => CHAIN_LABEL[c.key] ?? c.key).join(", ")} — {g.chains[0].dueYear < g.year ? "복귀 뒤 결과" : `${g.chains[0].dueYear}년 결과`}
              </span>
            } />
          )}
          {p.kind === "PITCHER" && (() => {
            const slot = armSlotById(p.armSlot);
            const pl = platoonProfile(p);
            return (
              <>
                <Row k="투구폼" v={<><b>{slot.name}</b> <span className="text-[var(--ink-3)]">— {slot.desc}</span></>} />
                {p.pitches && <Row k="구종" v={p.pitches.join(" · ")} />}
                <Row k="좌우 상대" v={
                  <span>
                    <span className="text-[var(--brand-2)]">{pl.strongSide} 강함</span>
                    <span className="mx-1 text-[var(--ink-3)]">/</span>
                    <span className="text-[var(--danger)]">{pl.weakSide} 약함</span>
                    <span className="ml-1.5 text-[var(--ink-3)]">(편차 {Math.round(pl.gap * 100)}%)</span>
                  </span>
                } />
              </>
            );
          })()}
          {p.kind === "HITTER" && p.bats !== "R" && (
            <Row k="타석 이점" v={
              <span className="text-[var(--brand-2)]">
                {p.bats === "S" ? "스위치 — 항상 유리한 쪽에서 친다" : "좌타 — 우완 상대가 많아 유리"}
              </span>
            } />
          )}
        </dl>
      </Section>
      </>)}
    </>
  );
}

/** 부상 위험 한 줄 — 누르면 무엇이 올리고 내렸는지 펼친다 */
function RiskRow({ p, resolveId, perks, onOpen }: { p: GameState["player"]; resolveId?: string | null; perks?: string[]; onOpen: () => void }) {
  const { chance } = injuryRisk(p, resolveId, perks);
  const tone = chance < 0.15 ? "var(--brand-2)" : chance < 0.3 ? "var(--ink)" : "var(--danger)";
  return (
    <button type="button" onClick={onOpen} aria-label={`부상 위험 ${Math.round(chance * 100)}% 설명 보기`}
      className="card mb-3 flex w-full items-center justify-between px-3.5 py-2.5 text-left">
      <span className="text-[12px] font-bold">🏥 올해 부상 위험<HelpMark /></span>
      <span className="text-[12px] font-black" style={{ color: tone }}>{riskWord(chance)} <span className="num text-[14px]">{Math.round(chance * 100)}%</span></span>
    </button>
  );
}

function Gauge({ label, value, onHelp }: { label: string; value: number; onHelp: () => void }) {
  const v = Math.round(value);
  const tone = v >= 70 ? "var(--brand-2)" : v >= 45 ? "var(--gold)" : "var(--danger)";
  return (
    <button type="button" onClick={onHelp} aria-label={`${label} ${v} 설명 보기`} className="card block w-full px-3.5 py-3 text-left">
      <div className="flex items-baseline justify-between">
        <span className="eyebrow">{label}<HelpMark /></span>
        <span className="tabular text-[14px] font-extrabold">{v}</span>
      </div>
      <div className="mt-1.5 h-[6px] overflow-hidden rounded-full bg-[var(--line)]">
        <div className="h-full rounded-full transition-all" style={{ width: `${v}%`, background: tone }} />
      </div>
    </button>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2.5">
      <dt className="w-[72px] shrink-0 text-[var(--ink-3)]">{k}</dt>
      <dd className="min-w-0 flex-1 text-right font-semibold">{v}</dd>
    </div>
  );
}

/** 커리어 기록 — 연도별로 묶는다 */
function TimelineTab({ g }: { g: GameState }) {
  const years = [...new Set(g.logs.map((l) => l.year))].sort((a, b) => b - a);
  // 고르지 않았으면 늘 가장 최근 해 — 시즌을 넘기고 돌아와도 옛 해에 머물지 않는다
  const [picked, setPicked] = useState<number | null>(null);
  if (!years.length) return <Section eyebrow="Timeline" title="커리어 기록"><Empty>아직 기록이 없습니다.</Empty></Section>;
  const year = picked !== null && years.includes(picked) ? picked : years[0];
  const rec = g.seasons.find((s) => s.year === year);

  return (
    <Section eyebrow="Timeline" title="커리어 기록">
      {/* 열다섯 해를 세로로 다 펴면 여섯 화면이 된다 — 한 해씩 넘겨 본다 */}
      <div className="no-bar -mx-4 mb-3 flex gap-1.5 overflow-x-auto px-4">
        {years.map((y) => (
          <button key={y} type="button" onClick={() => setPicked(y)} aria-pressed={y === year}
            className="num shrink-0 rounded-lg px-3 py-1.5 text-[13px] font-bold transition"
            style={y === year
              ? { background: "var(--brand)", color: "#fff" }
              : { background: "var(--surface)", color: "var(--ink-3)", border: "1px solid var(--line)" }}>
            {y}
          </button>
        ))}
      </div>
      {rec && (
        <div className="mb-2 flex items-center gap-2">
          <span className="text-[12px] font-bold text-[var(--ink-2)]">{rec.age}세 · {rec.teamName}</span>
          <Pill tone={rec.level === "KBO" ? "brand" : "neutral"}>
            {LEVEL_SHORT[rec.level] ?? rec.level}{rec.level !== "ARMY" ? ` ${rec.role}` : ""}
          </Pill>
        </div>
      )}
      <LogList logs={g.logs.filter((l) => l.year === year)} />
    </Section>
  );
}

function LogList({ logs }: { logs: GameState["logs"] }) {
  if (!logs.length) return <Empty>아직 기록이 없습니다.</Empty>;
  const tone = { good: "var(--brand-2)", bad: "var(--danger)", epic: "var(--gold)", neutral: "var(--ink-3)" };
  return (
    <ul className="flex flex-col gap-2">
      {logs.map((l, i) => (
        <li key={i} className="card flex gap-3 px-3.5 py-3">
          <span className="text-[18px] leading-none">{l.icon}</span>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <span className="text-[13px] font-extrabold" style={{ color: tone[l.tone] }}>{l.title}</span>
              </div>
            <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--ink-2)]">{l.body}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
