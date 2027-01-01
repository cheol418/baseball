"use client";

/**
 * 타이틀 화면 — **한 화면에서 끝난다.** 스크롤이 없다.
 *
 * 선수단·전당·도감·백업·게임 방법을 여기 세로로 쌓아 두었더니
 * 켤 때마다 게임이 아니라 문서를 여는 것 같았다. 여기서는 시작만 한다.
 * 키우던 선수가 있으면 **그 선수가 자기 유니폼을 입고** 서 있다.
 */

import Link from "next/link";
import { Art, Figure } from "@/components/art";
import { figureOf, portraitOf } from "@/lib/art";
import { HomeNav } from "@/components/homenav";
import { LoginChip } from "@/components/cloud";
import { SoundButton } from "@/components/sound";
import { Logo } from "@/components/logo";
import { Waiting } from "@/components/waiting";
import { SCHOOL_COLOR } from "@/lib/art";
import { CLOUD } from "@/lib/host";
import { josa } from "@/lib/josa";
import { PHASE_LABEL } from "@/lib/phases";
import { gradeOf, overall, POSITION_LABEL } from "@/lib/player";
import { useGames } from "@/lib/storage";
import { teamById } from "@/lib/teams";

export default function Home() {
  const { games, hydrated } = useGames();
  const last = games
    .filter((g) => g.phase !== "RETIRED")
    .sort((a, b) => (b.savedAt ?? b.createdAt) - (a.savedAt ?? a.createdAt))[0];
  const team = last?.contract ? teamById(last.contract.teamId) : null;
  // 초상이 없는 선수(거포·노장)는 밤 구장에 전신으로 선다
  const face = last ? portraitOf(last.player) : "face-mid-prime";
  const suit = last ? team?.color ?? SCHOOL_COLOR : "#2a7199";
  // 늘 붙는 안내보다 그해에 벌어진 일을 앞세운다
  // 중계를 보다 나갔으면 비운다 — 기록은 중계보다 먼저 쌓여 아직 못 본 달을 앞질러 말한다
  // 가을야구와 여름 국제대회도 결과가 먼저 쌓인다. 그 단계에서는 화면에 들어가서 본다
  const news = last && ["HALF_REVIEW", "ALL_STAR", "SEASON_END"].includes(last.phase) ? undefined
    : last?.logs.slice(0, 12).find((l) => l.tone !== "neutral") ?? last?.logs[0];

  return (
    <main className="screen screen-fixed overflow-hidden text-white" style={{ background: "#071528" }}>
      {/* 저장소를 읽기 전에는 아무도 세우지 않는다 — 남의 얼굴이 먼저 떴다가 바뀐다 */}
      {hydrated && (
        <Art key={last?.id ?? "none"} name={face ?? "bg-night"} eager y={0} color={suit} className="title-art"
          style={{ position: "absolute", left: 0, right: 0, bottom: 0, width: "100%",
            // 그림의 하늘이 밝은 선수도 있다 — 위 가장자리를 지워 이음매를 없앤다
            maskImage: "linear-gradient(transparent, #000 26%)", WebkitMaskImage: "linear-gradient(transparent, #000 26%)" }} />
      )}
      {hydrated && last && !face && (
        <Figure name={figureOf(last.player, "ready")} color={suit} h={620} className="title-figure art-shadow"
          style={{ position: "absolute", left: "50%", top: "24%", transform: "translateX(-50%)" }} />
      )}
      <span aria-hidden className="absolute inset-0"
        style={{ background: "linear-gradient(180deg, #071528 13%, rgba(7,21,40,.35) 27%, rgba(7,21,40,0) 40%, rgba(7,21,40,.55) 58%, rgba(7,21,40,.94) 78%)" }} />

      <LoginChip className="absolute! left-2 top-1.5 z-10" />
      <SoundButton className="home-sound absolute! right-2 top-2 z-10 bg-black/25" />
      {/* 로그인 단추가 있으면 로고를 그만큼 내린다 — 첫 글자를 덮었다 (실제로 겪음) */}
      <div className={`relative flex min-h-0 flex-1 flex-col px-5 pb-4 ${CLOUD ? "pt-9" : "pt-5"}`}>
        <Logo className="mx-auto w-full max-w-[350px] shrink-0" />
        <div className="flex-1" />
        {!hydrated && <Waiting dark />}

        {last && (
          <>
            {news && (
              <div className="home-news mb-2 rounded-lg border border-white/20 bg-[#071528]/75 px-3 py-2 text-[11.5px]">
                <div className="flex min-w-0 items-center gap-2">
                  <b className="shrink-0 text-[10.5px]" style={{ color: "#ffd34d" }}>최근 소식</b>
                  <span className="truncate font-bold">{news.year} · {josa(news.title)}</span>
                </div>
                {/* 제목만 두면 "부상" 두 글자뿐이라 무슨 일인지 알 수 없다. 첫 화면은 스크롤이 없어 두 줄에서 멈춘다 */}
                <p className="mt-0.5 line-clamp-2 leading-snug text-white/75">{josa(news.body)}</p>
              </div>
            )}
            <Link href={`/play?id=${last.id}`} className="menu-key" style={{ background: "linear-gradient(180deg, #ffe58f, #ffc93c)", color: "#3a2500" }}>
              <span className="min-w-0 flex-1">
                <span className="menu-title block text-[23px] leading-tight">이어하기</span>
                <span className="mt-0.5 block truncate text-[11.5px] font-bold opacity-75">
                  {last.player.name} · {team?.short ?? "아마추어"} {POSITION_LABEL[last.player.position]} · {last.year}년 {PHASE_LABEL[last.phase] ?? ""}
                </span>
              </span>
              <span className="num shrink-0 rounded-lg bg-black/12 px-2.5 py-1.5 text-center text-[17px] font-bold leading-none">
                {gradeOf(overall(last.player))} {overall(last.player)}
              </span>
            </Link>
          </>
        )}
        {/* 키우던 선수가 있으면 둘을 나란히 — 첫 화면은 스크롤이 없어 줄을 더 쌓지 않는다 */}
        <div className={`mt-2.5 grid gap-2.5 ${last ? "grid-cols-[1.45fr_1fr]" : ""} ${hydrated ? "" : "invisible"}`}>
          <Link href="/create" className="menu-key justify-center"
            style={last
              ? { background: "linear-gradient(180deg, #2f6fb0, #1d4f86)", color: "#fff", paddingInline: 8 }
              : { background: "linear-gradient(180deg, #ffe58f, #ffc93c)", color: "#3a2500" }}>
            <span className={`menu-title whitespace-nowrap ${last ? "text-[17px]" : "py-1 text-[23px]"}`}>새로운 인생 시작</span>
          </Link>
          <Link href="/derby" className="menu-key justify-center" style={{ background: "linear-gradient(180deg, #d9503f, #a62d22)", color: "#fff", paddingInline: 8 }}>
            <span className="menu-title whitespace-nowrap text-[17px]">홈런 더비</span>
          </Link>
        </div>
      </div>
      <HomeNav current="home" />
    </main>
  );
}
