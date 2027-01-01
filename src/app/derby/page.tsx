"use client";

/** 홈런 더비 — 타자를 고르고, 직접 열 번 친다. 커리어 기록에는 남지 않는다 */

import { useCallback, useEffect, useState } from "react";
import { Avatar, Banner, Figure } from "@/components/art";
import { DerbyPlay } from "@/components/derby";
import { HomeNav } from "@/components/homenav";
import { useBack } from "@/components/toss";
import { AppBar, Section } from "@/components/ui";
import { atBat, bodyOf, faceOf, figureOf, SCHOOL_COLOR, type ArtName, type BatPose, type Body } from "@/lib/art";
import { BALLS, batterOf, GUESTS, type Batter, type Round } from "@/lib/derby";
import { recordDerby, useDerby } from "@/lib/derbyscore";
import { sfx, useBgm } from "@/lib/sound";
import { useGames } from "@/lib/storage";
import { teamById } from "@/lib/teams";

interface Pick { b: Batter; body: Body; color: string; face: ArtName; joy: ArtName; down: ArtName; note: string }
const WIDE = { heavy: 1, slim: 0.93, mid: 1, pit: 1 };

function Meter({ label, value }: { label: string; value: number }) {
  return (
    <span className="flex items-center gap-1 text-[10.5px] text-[var(--ink-3)]">
      {label}<b className="num text-[12.5px] text-[var(--ink)]">{value}</b>
    </span>
  );
}

export default function DerbyPage() {
  const { games, hydrated } = useGames();
  const best = useDerby();
  const [view, setView] = useState<"pick" | "play" | "done">("pick");
  const [chosen, setChosen] = useState<Pick | null>(null);
  const [turn, setTurn] = useState(0);
  const [result, setResult] = useState<{ round: Round; rank: number } | null>(null);
  useBgm(view === "done" ? "title" : null);

  const mine: Pick[] = games.filter((g) => g.player.kind === "HITTER")
    .sort((a, z) => (z.savedAt ?? z.createdAt) - (a.savedAt ?? a.createdAt))
    .map((g) => {
      const team = g.contract ? teamById(g.contract.teamId) : null;
      return {
        b: batterOf(g.id, g.player), body: bodyOf(g.player), color: team?.color ?? SCHOOL_COLOR, face: faceOf(g.player),
        joy: figureOf(g.player, "joy"), down: figureOf(g.player, "down"),
        note: `${g.player.age}세 · ${g.phase === "RETIRED" ? "은퇴" : team?.short ?? "아마추어"}`,
      };
    });
  const guests: Pick[] = GUESTS.map((b) => {
    const body: Body = b.power > b.contact ? "heavy" : "slim";
    return { b, body, color: SCHOOL_COLOR, face: body === "heavy" ? "heavy-prime-stance" : "face-slim-prime", joy: `${body}-prime-joy` as ArtName, down: `${body}-prime-down` as ArtName, note: "누구나" };
  });

  // 타석 그림을 미리 받아 둔다 — 첫 공이 날아오는데 타자가 아직 안 서 있으면 안 된다
  useEffect(() => {
    const bats = (["mid", "heavy"] as const).flatMap((b) => (["ready", "load", "hit", "finish"] as BatPose[]).map((k) => atBat(b, k)));
    for (const n of ["bg-night", ...["pit-prime-set", "pit-prime-kick", ...bats].flatMap((x) => [x, `${x}.m`])]) new Image().src = `/art/${n}.webp`;
  }, []);

  const start = (p: Pick) => { setChosen(p); setTurn((t) => t + 1); setView("play"); };
  const batter = chosen?.b;
  const done = useCallback((round: Round) => {
    const rank = batter ? recordDerby(batter, round) : 0;
    setResult({ round, rank }); setView("done");
    sfx(rank === 1 ? "epic" : round.homers >= 5 ? "good" : "sign");
  }, [batter]);
  const quit = useCallback(() => setView("pick"), []);
  useBack(view === "done" ? quit : null);

  if (view === "play" && chosen) return <DerbyPlay key={turn} batter={chosen.b} body={chosen.body} wide={WIDE[chosen.body]} color={chosen.color} onDone={done} onQuit={quit} />;

  const board = best.length > 0 && (
    <ol className="card overflow-hidden">
      {best.map((r, i) => {
        const now = view === "done" && result?.rank === i + 1;
        return (
          <li key={r.at + r.batter} className="flex items-center gap-3 border-b border-[var(--line)] px-3.5 py-2.5 last:border-0"
            style={now ? { background: "color-mix(in srgb, var(--gold) 14%, transparent)" } : undefined}>
            <span className="num w-4 text-center text-[15px] font-bold text-[var(--ink-3)]">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate text-[13px] font-extrabold">{r.name}</span>
            <span className="text-[11px] text-[var(--ink-3)]">{r.homers}홈런 · {r.longest}m</span>
            <span className="num text-[17px] font-bold">{r.score.toLocaleString()}</span>
          </li>
        );
      })}
    </ol>
  );

  if (view === "done" && chosen && result) {
    const { round, rank } = result, good = round.homers >= 4;
    return (
      <main className="screen">
        <AppBar title="홈런 더비" />
        <div className="flex-1 px-4 pb-5 pt-4">
          <div className="relative h-[228px] overflow-hidden rounded-xl text-white" style={{ background: "#0b1a2d" }}>
            <Banner bg="bg-night" h={228} y={0.5} rounded={false} />
            <Figure name={good ? chosen.joy : chosen.down} color={chosen.color} h={290} className="art-shadow" style={{ position: "absolute", right: 6, top: 18 }} />
            <div className="absolute inset-y-0 left-0 flex w-[62%] flex-col justify-center px-4" style={{ background: "linear-gradient(90deg, rgba(4,12,24,.86) 60%, transparent)" }}>
              <div className="truncate text-[12px] font-bold opacity-80">{chosen.b.name}</div>
              <div className="num text-[50px] font-bold leading-none" style={{ color: "#ffd34d" }}>{round.score.toLocaleString()}</div>
              <div className="mt-2 text-[13px] font-extrabold">
                {rank === 1 ? "최고 기록!" : rank ? `이 기기 ${rank}위` : round.homers === BALLS ? "전부 넘겼다!" : round.homers ? "다음엔 순위 안으로" : "감을 잡아봅시다"}
              </div>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            {([["홈런", `${round.homers} / ${BALLS}`], ["최장 비거리", round.longest ? `${round.longest}m` : "-"], ["최다 연속", `${round.bestStreak}`]] as const).map(([l, v]) => (
              <div key={l} className="card py-2.5"><div className="text-[10.5px] text-[var(--ink-3)]">{l}</div><div className="num mt-0.5 text-[20px] font-bold leading-tight">{v}</div></div>
            ))}
          </div>
          <button type="button" onClick={() => start(chosen)} className="btn btn-primary mt-3 w-full py-3.5 text-[15px]">한 판 더</button>
          <button type="button" onClick={quit} className="btn mt-2 w-full border border-[var(--line)] py-3 text-[13px]">타자 바꾸기</button>
          {board && <div className="mt-5"><h2 className="mb-2 text-[15px] font-extrabold">이 기기 순위</h2>{board}</div>}
        </div>
      </main>
    );
  }

  const row = (p: Pick) => (
    <li key={p.b.id}>
      <button type="button" onClick={() => start(p)} data-sfx="ok" className="card flex w-full items-center gap-3 px-3.5 py-2.5 text-left">
        <Avatar name={p.face} color={p.color} size={50} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-1.5"><b className="truncate text-[14px]">{p.b.name}</b><span className="shrink-0 text-[11px] text-[var(--ink-3)]">{p.b.tag}</span></span>
          <span className="mt-0.5 flex flex-wrap gap-x-2.5"><Meter label="파워" value={p.b.power} /><Meter label="컨택" value={p.b.contact} /><Meter label="선구" value={p.b.eye} /></span>
        </span>
        <span className="shrink-0 text-[11px] text-[var(--ink-3)]">{p.note}</span>
      </button>
    </li>
  );
  return (
    <main className="screen">
      <AppBar title="홈런 더비" back="/" />
      <div className="flex-1">
        <div className="px-4 pt-4">
          <Banner bg="bg-night" h={172} y={0.36}>
            <div className="menu-title text-[22px] leading-tight">공 {BALLS}개, 몇 개를 넘길까</div>
            <div className="mt-0.5 text-[12px] font-bold opacity-85">연속으로 넘기면 점수가 커지고, 마지막 황금공은 두 배입니다</div>
          </Banner>
          <p className="mt-2.5 text-[12px] leading-relaxed text-[var(--ink-2)]">
            빨간 점이 공이 올 자리입니다. 조준점을 겹쳐 두고, 줄어드는 고리가 닿을 때 치세요. 손가락은 화면 아무 데나 대고 끌면 조준점이 따라 움직이고, 떼면 휘두릅니다. 마우스는 누르면 휘두릅니다. <b>파워</b>는 비거리, <b>컨택</b>은 조준점 크기, <b>선구</b>는 공을 알아보는 때를 정합니다. 커리어 기록에는 남지 않습니다.
          </p>
        </div>
        <Section title="누가 칠까요">
          <ul className="flex flex-col gap-2">{hydrated && mine.map(row)}{guests.map(row)}</ul>
        </Section>
        {board && <Section title="이 기기 순위">{board}</Section>}
      </div>
      <HomeNav current="home" />
    </main>
  );
}
