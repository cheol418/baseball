"use client";

import { useRewardedAd } from "@/components/rewardad";
import { Bgm } from "@/components/sound";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Intro } from "@/components/intro";
import { useBack } from "@/components/toss";
import { AbilityBar, AppBar, Column, Pill, Section } from "@/components/ui";
import { AD_MODE } from "@/lib/ads";
import { newGame } from "@/lib/career";
import {
  abilityKeys, ABILITY_LABEL, ABILITY_MAX, ARM_SLOTS, HAND_LABEL, HITTER_POSITIONS, overall,
  CANDIDATE_KINDS, PITCHER_POSITIONS, platoonProfile, RECOMMENDED_POSITIONS, rollCandidate,
  randomCreateOptions, scoutedOverall, scoutedPotential, STYLES, traitById, type CreateOptions,
} from "@/lib/player";
import { RNG } from "@/lib/rng";
import { schoolOf } from "@/lib/school";
import { saveGame } from "@/lib/storage";
import { TEAMS } from "@/lib/teams";
import { Emblem } from "@/components/emblem";
import { Banner, Figure } from "@/components/art";
import { bodyOfStyle, SCHOOL_COLOR, type ArtName } from "@/lib/art";
import type { ArmSlot, Hand, Kind, Position } from "@/lib/types";

/** 재능은 자라는 빠르기다 — "재능 60"이라고 적으면 잠재력과 무엇이 다른지 알 수 없다 */
const paceOf = (talent: number) => (talent < 0.7 ? "느림" : talent < 0.88 ? "보통" : talent < 1.05 ? "빠름" : "아주 빠름");

const HANDS: Hand[] = ["R", "L", "S"];

/**
 * 만들던 선수의 뽑기 — 후보의 씨앗과, 무료 다시 뽑기를 썼는가 (선수 한 명에 한 번).
 *
 * **광고가 켜진 빌드에서만 적는다.** 메모리에만 두면 새로고침할 때마다 무료가 되살아나고,
 * 씨앗을 안 적으면 홈에 다녀오기만 해도 광고 없이 세 명이 새로 뽑힌다 (둘 다 실제로 겪음).
 * 세션에 적고, 못 적는 기기에서는 메모리가 받친다. 선수로 시작하면 지운다.
 */
const HAS_ADS = AD_MODE !== "off";
const ROLL_KEY = "slb:reroll";
interface Roll { seed?: number; used?: boolean }
let rollInMemory: Roll | null = null;
const readRoll = (): Roll => {
  if (!HAS_ADS) return {};
  if (rollInMemory) return rollInMemory;
  try { return (JSON.parse(sessionStorage.getItem(ROLL_KEY) ?? "{}") as Roll | null) ?? {}; } catch { return {}; }
};
const keepRoll = (next: Roll) => {
  if (!HAS_ADS) return;
  rollInMemory = next;
  try { sessionStorage.setItem(ROLL_KEY, JSON.stringify(next)); } catch { /* 저장 못 해도 진행 */ }
};

export default function CreatePage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  useBack(step > 0 ? () => setStep(step - 1) : null);
  /**
   * 도입 연출은 한 번만 — 세션 안에서 다시 만들 때는 건너뛴다.
   *
   * sessionStorage를 초기 state에서 읽으면 서버(항상 true)와 클라이언트가
   * 달라져 hydration이 깨진다. 마운트 뒤에 켠다.
   */
  /**
   * 마운트 여부.
   * effect 안에서 setState하면 연쇄 렌더가 되고, 초기 state에서
   * sessionStorage를 읽으면 서버와 값이 달라 hydration이 깨진다.
   * 서버 스냅샷이 따로 있는 useSyncExternalStore가 둘 다 피한다.
   */
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const [skipped, setSkipped] = useState(false);
  const seen = mounted && (() => {
    try { return sessionStorage.getItem("slb:intro") === "done"; } catch { return false; }
  })();
  const intro = mounted && !seen && !skipped;
  const closeIntro = () => {
    try { sessionStorage.setItem("slb:intro", "done"); } catch { /* 저장 못 해도 진행 */ }
    setSkipped(true);
  };
  const [name, setName] = useState("");
  const [school, setSchool] = useState("");
  const schoolInfo = useMemo(() => schoolOf(school), [school]);
  const [number, setNumber] = useState(7);
  // 입력 중에는 빈 칸을 허용해야 지우고 다시 칠 수 있다 — 확정값은 `number`가 쥔다
  const [numberText, setNumberText] = useState("7");
  const [kind, setKind] = useState<Kind>("HITTER");
  const [position, setPosition] = useState<Position>("CF");
  const [bats, setBats] = useState<Hand>("R");
  const [throwsH, setThrows] = useState<Hand>("R");
  const [styleId, setStyleId] = useState("toolsy");
  const [armSlot, setArmSlot] = useState<ArmSlot>("THREE_QUARTER");
  const [wishTeam, setWishTeam] = useState(TEAMS[0].id);
  // 서버와 값이 달라도 된다 — 첫 화면(1단계)은 씨앗을 그리지 않는다
  const [baseSeed, setBaseSeed] = useState(() => readRoll().seed ?? Math.floor(Math.random() * 1e9));
  useEffect(() => { keepRoll({ ...readRoll(), seed: baseSeed }); }, [baseSeed]);
  const [picked, setPicked] = useState<number | null>(null);
  /**
   * 후보 카드를 덮어둔다.
   * 세 명을 펼쳐놓고 고르게 하면 표를 비교하는 일이 되지만,
   * 뒤집어서 하나씩 여는 순간 "무엇이 나올까"가 된다.
   */
  const [opened, setOpened] = useState<number[]>([]);

  /** 다시 뽑기 — 광고가 켜진 빌드에서만 첫 번 뒤로 광고를 본다 */
  const [freeTaken, setFreeTaken] = useState(false);
  const needAd = HAS_ADS && (freeTaken || (mounted && !!readRoll().used));
  const ad = useRewardedAd("reroll", needAd && step === 3);
  const adFailed = needAd && ad.state === "failed";
  const adBlocked = needAd && ad.state === "blocked";
  const reroll = () => { setBaseSeed(Math.floor(Math.random() * 1e9)); setPicked(null); };

  const styles = STYLES.filter((s) => s.kind === kind);
  const positions = kind === "HITTER" ? HITTER_POSITIONS : PITCHER_POSITIONS;

  const opts: CreateOptions = {
    name: name.trim() || "이름없음",
    number, kind, position, bats, throws: throwsH, styleId,
    armSlot: kind === "PITCHER" ? armSlot : undefined,
  };

  const candidates = useMemo(
    () => CANDIDATE_KINDS.map((c, i) => {
      const seed = baseSeed + i * 7919 + 1;
      return { seed, kind: c, player: rollCandidate({ ...opts, bias: c.bias }, new RNG(seed)) };
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [baseSeed, name, number, kind, position, bats, throwsH, styleId, armSlot],
  );

  const switchKind = (k: Kind) => {
    setKind(k);
    setPosition(k === "HITTER" ? "CF" : "SP");
    setStyleId(k === "HITTER" ? "toolsy" : "power_p");
    if (k === "PITCHER") setArmSlot("THREE_QUARTER");
  };

  /**
   * 주사위 — **지금 보고 있는 단계의 항목만** 굴린다.
   *
   * 한 번에 4단계까지 밀어버리면 무엇이 정해졌는지 못 보고 넘어간다.
   * 각 화면에서 굴리고, 마음에 들면 "다음"으로 넘어가게 둔다.
   */
  const shuffle = () => {
    const o = randomCreateOptions(new RNG(Math.floor(Math.random() * 1e9)));
    if (step === 0) {
      setName(o.name);
      setSchool(o.school);
      setNumber(o.number);
      setNumberText(String(o.number));
      // 구분이 바뀌면 유형·포지션도 함께 옮겨야 앞뒤가 맞는다
      if (o.kind !== kind) switchKind(o.kind);
      setBats(o.bats);
      setThrows(o.throws);
      if (o.kind === "PITCHER" && o.armSlot) setArmSlot(o.armSlot);
      return;
    }
    if (step === 1) {
      // 유형은 지금 고른 구분 안에서 뽑는다
      const pool = styles.filter((x) => x.id !== styleId);
      const next = (pool.length ? pool : styles)[Math.floor(Math.random() * (pool.length || styles.length))];
      setStyleId(next.id);
      // 유형이 바뀌면 추천 포지션도 따라간다
      const spots = RECOMMENDED_POSITIONS[next.id] ?? [];
      if (spots.length) setPosition(spots[Math.floor(Math.random() * spots.length)]);
      return;
    }
    if (step === 2) {
      const spots = RECOMMENDED_POSITIONS[styleId] ?? positions.map((x) => x.id);
      setPosition(spots[Math.floor(Math.random() * spots.length)]);
      setWishTeam(TEAMS[Math.floor(Math.random() * TEAMS.length)].id);
      return;
    }
    // 후보 선택 — 세 장을 다시 뽑는다 (누구를 고를지는 여전히 플레이어의 몫)
    setBaseSeed(Math.floor(Math.random() * 1e9));
    setPicked(null);
    setOpened([]);
  };

  const start = () => {
    if (picked === null) return;
    const c = candidates[picked];
    const g = newGame(c.player, wishTeam, new RNG(c.seed).int(1, 2 ** 30), school);
    saveGame(g);
    keepRoll({});
    router.push(`/play?id=${g.id}`);
  };

  /**
   * 랜덤 생성은 헤더가 아니라 **그 단계 제목 옆**에 둔다.
   * 지금 단계의 항목만 굴리므로(4단계를 한 번에 밀지 않는다) 제목에 붙어 있어야
   * 무엇이 정해지는지 읽힌다. 4단계는 카드 바로 위에 "다시 뽑기"가 따로 있어 빼둔다.
   */
  const randomBtn = (
    <button onClick={shuffle} className="btn btn-ghost shrink-0 px-3 py-1.5 text-[12px]">
      🎲 랜덤 생성
    </button>
  );

  const body = kind === "PITCHER" ? "pit" : bodyOfStyle(styleId);
  const stance: ArtName = body === "pit" ? "pit-rookie-set" : `${body}-rookie-stance`;

  return (
    <main className="pb-28">
      <Bgm name="title" />
      {intro && <Intro onDone={closeIntro} />}
      {ad.view}
      <AppBar title="선수 생성" back="/" right={
        <span className="text-[11px] opacity-70">{step + 1}/4</span>
      } />

      <div className="h-1 w-full bg-[var(--line)]">
        <div className="h-full bg-[var(--danger)] transition-all" style={{ width: `${((step + 1) / 4) * 100}%` }} />
      </div>
      <Column>

      {step === 0 && (
        <Section eyebrow="Step 1" title="기본 정보" action={randomBtn}>
          <div className="card flex flex-col gap-4 px-4 py-4">
            <Field label="이름">
              <input
                value={name} onChange={(e) => setName(e.target.value.slice(0, 8))}
                placeholder="선수 이름 (최대 8자)" maxLength={8}
                className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2.5 text-[14px] outline-none focus:border-[var(--brand)]"
              />
            </Field>

            <Field label="출신 고교">
              <input
                value={school} onChange={(e) => setSchool(e.target.value.slice(0, 12))}
                placeholder="예: 백호고 (비워두면 평범한 학교)" maxLength={12}
                className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2.5 text-[14px] outline-none focus:border-[var(--brand)]"
              />
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <Pill tone={schoolInfo.elite ? "gold" : schoolInfo.power >= 65 ? "brand" : "neutral"}>
                  {schoolInfo.elite && "★ "}팀 전력 {schoolInfo.power}
                </Pill>
                <span className="text-[11px] text-[var(--ink-3)]">{schoolInfo.note}</span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-[var(--ink-3)]">
                강팀일수록 전국대회 성적이 좋지만 <b>주전 자리를 얻기 어렵습니다.</b>
              </p>
            </Field>

            <Field label="등번호">
              {/*
                슬라이더로는 원하는 번호를 딱 맞추기 어렵다 — 등번호는 폭이
                아니라 "그 번호"라서, 직접 치는 편이 빠르다.
                비운 상태(빈 문자열)를 허용해야 지우고 다시 칠 수 있다.
              */}
              <input
                type="text" inputMode="numeric" value={numberText}
                onChange={(e) => {
                  const v = e.target.value.replace(/[^0-9]/g, "").slice(0, 2);
                  setNumberText(v);
                  if (v !== "") setNumber(Number(v));
                }}
                onBlur={() => { if (numberText === "") setNumberText(String(number)); }}
                placeholder="0~99" maxLength={2}
                className="tabular w-full rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2.5 text-[14px] outline-none focus:border-[var(--brand)]"
              />
            </Field>

            <Field label="선수 구분" group>
              <Choice
                items={[{ id: "HITTER", label: "야수" }, { id: "PITCHER", label: "투수" }]}
                value={kind} onChange={(v) => switchKind(v as Kind)}
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="타석" group>
                <Choice items={HANDS.map((h) => ({ id: h, label: HAND_LABEL[h] }))} value={bats} onChange={(v) => setBats(v as Hand)} />
              </Field>
              <Field label="투구" group>
                <Choice items={HANDS.filter((h) => h !== "S").map((h) => ({ id: h, label: HAND_LABEL[h] }))} value={throwsH} onChange={(v) => setThrows(v as Hand)} />
              </Field>
            </div>

            {kind === "PITCHER" && (() => {
              const sel = ARM_SLOTS.find((a) => a.id === armSlot)!;
              const pl = platoonProfile({ throws: throwsH, armSlot } as never);
              return (
                <Field label="투구폼" group>
                  <Choice
                    items={ARM_SLOTS.map((a) => ({ id: a.id, label: a.name }))}
                    value={armSlot} onChange={(v) => setArmSlot(v as ArmSlot)} wrap
                  />
                  <div className="mt-2 rounded-lg bg-[var(--surface-2)] px-3 py-2.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[12.5px] font-extrabold">{sel.name}</span>
                      <Pill tone={pl.severity >= 0.6 ? "danger" : pl.severity >= 0.3 ? "gold" : "neutral"}>
                        좌우 편차 {Math.round(pl.gap * 100)}%
                      </Pill>
                    </div>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--ink-2)]">{sel.desc}</p>
                    <div className="mt-1.5 text-[11px] font-bold">
                      <span className="text-[var(--brand-2)]">{pl.strongSide} 상대 강함</span>
                      <span className="mx-1.5 text-[var(--ink-3)]">·</span>
                      <span className="text-[var(--danger)]">{pl.weakSide} 상대 약함</span>
                    </div>
                    <p className="mt-1.5 text-[10.5px] leading-relaxed text-[var(--ink-3)]">
                      팔이 내려갈수록 탈삼진은 줄지만 땅볼을 유도해 피홈런이 적습니다.
                      편차가 큰 폼은 선발로 불리하고, 매치업을 골라 쓰는 불펜에서 강합니다.
                    </p>
                  </div>
                </Field>
              );
            })()}
          </div>
        </Section>
      )}

      {step === 1 && (
        <Section eyebrow="Step 2" title="선수 유형" action={randomBtn}>
          <p className="mb-3 text-[12.5px] leading-relaxed text-[var(--ink-2)]">
            어떤 선수로 자라고 싶은지 정합니다. 시작 능력치 배분이 달라지며, 이후 훈련에 따라 유형은 바뀔 수 있습니다.
          </p>
          <div className="flex flex-col gap-2">
            {styles.map((s) => (
              <button key={s.id} onClick={() => setStyleId(s.id)}
                className={`card relative h-[92px] overflow-hidden py-3 pl-[104px] pr-4 text-left transition ${styleId === s.id ? "!border-[var(--brand)] ring-2 ring-[var(--brand)]/20" : ""}`}>
                {/* 유형이 몸을 정한다 — 고르기 전에 체형부터 보인다 */}
                <span aria-hidden className="absolute inset-y-0 left-0 block w-[90px] overflow-hidden bg-[var(--surface-2)]">
                  <Figure name={(kind === "PITCHER" ? "pit-rookie-set" : `${bodyOfStyle(s.id)}-rookie-stance`) as ArtName}
                    color={SCHOOL_COLOR} h={196} style={{ position: "absolute", top: kind === "PITCHER" ? 8 : -26, left: "50%", transform: "translateX(-50%)" }} />
                </span>
                <div className="text-[14.5px] font-extrabold">{s.name}</div>
                <div className="mt-0.5 text-[12px] leading-relaxed text-[var(--ink-3)]">{s.desc}</div>
              </button>
            ))}
          </div>

        </Section>
      )}

      {step === 2 && (
        <Section eyebrow="Step 3" title="포지션과 희망 구단" action={randomBtn}>
          <div className="eyebrow mb-2">포지션</div>
          <div className="flex flex-wrap gap-1.5">
            {positions.map((pos) => {
              const rec = (RECOMMENDED_POSITIONS[styleId] ?? []).includes(pos.id);
              return (
                <button key={pos.id} type="button" onClick={() => setPosition(pos.id)}
                  className={`btn relative px-3 py-2 text-[12.5px] ${position === pos.id ? "btn-primary" : "btn-ghost"}`}>
                  {pos.label}
                  {rec && position !== pos.id && (
                    <span className="ml-1 text-[9.5px] font-black text-[var(--brand-2)]">추천</span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--ink-3)]">
            포지션은 수비 부담에 따라 평가가 달라집니다. 포수·유격수는 같은 성적이라도 더 높게,
            1루수·지명타자는 더 낮게 쳐줍니다.
          </p>
          <div className="mt-5">
            <div className="eyebrow mb-2">희망 구단</div>
            <div className="grid grid-cols-2 gap-2">
              {TEAMS.map((t) => (
                <button key={t.id} onClick={() => setWishTeam(t.id)}
                  className={`card flex items-center gap-2 px-3 py-2.5 text-left transition ${wishTeam === t.id ? "!border-[var(--brand)] ring-2 ring-[var(--brand)]/20" : ""}`}>
                  <Emblem teamId={t.id} size={24} />
                  <span className="min-w-0">
                    <span className="block truncate text-[12.5px] font-bold">{t.short}</span>
                    <span className="block text-[10px] text-[var(--ink-3)]">{t.city} · 전력 {t.power}</span>
                    <span className="block truncate text-[9.5px] text-[var(--ink-3)]">
                      {t.park.hr >= 1.06 ? "🔥" : t.park.hr <= 0.95 ? "🧊" : "▪️"} {t.park.name}
                    </span>
                  </span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-[var(--ink-3)]">
              희망 구단에 반드시 지명되는 것은 아닙니다 (지명 순위가 높고 육성 성향이 강한 팀일수록 확률이 오릅니다).
              <b> 못 가더라도 그 구단은 이적·FA 시장에서 끝까지 관심을 보이고, 그 유니폼을 입은 해에는 구단 신뢰와 동료 관계가 더 쌓입니다.</b>
              🔥는 타자친화, 🧊는 투수친화 구장입니다. 한 시즌 기준 홈런 ±1개, OPS ±13 정도로 흐름을 바꿉니다 — 거들 뿐, 커리어를 뒤집지는 않습니다.
            </p>
          </div>
        </Section>
      )}

      {step === 3 && (
        <Section eyebrow="Step 4" title="후보 선수 선택">
          {/* 세 장이 주인공이다 — 그림은 띠로만 두고 카드가 한 화면에 들어오게 한다.
              세로가 짧은 폰에서는 띠도 접는다 (다시 뽑을 때마다 맨 아래 장이 안 보였다) */}
          <Banner bg="bg-school" color={SCHOOL_COLOR} h={132} y={0.62} className="mb-3 [@media(max-height:789px)]:hidden"
            actors={[{ name: stance, color: SCHOOL_COLOR, h: 232, x: 0.78, bottom: -112 }]}>
            <div className="text-[18px] font-black">{name.trim() || "이름없음"} <span className="num opacity-70">#{number}</span></div>
            <div className="text-[11.5px] font-bold opacity-80">
              {positions.find((x) => x.id === position)?.label} · {styles.find((x) => x.id === styleId)?.name}
            </div>
          </Banner>
          <div className="mb-2.5 flex min-h-[30px] items-center gap-2">
            <p role="status" className="flex-1 text-[11.5px] text-[var(--ink-3)]">
              {opened.length < candidates.length
                ? "카드를 눌러 확인하세요."
                : adFailed ? "광고를 불러오지 못했습니다."
                : adBlocked ? "지금은 광고를 볼 수 없습니다. 이 셋 중에서 골라 주세요."
                : "누르면 선택되고 능력치가 펼쳐집니다."}
            </p>
            {/*
              * 세 장을 **다 열어본 뒤에만** "다시 뽑기"를 보여준다.
              * 덮인 카드를 앞에 두고 다시 뽑는 건 아무것도 바꾸지 않는다.
              * 제목 옆이 아니라 카드 바로 위에 둔다 — 누르면 바뀌는 것이 눈앞에 있어야 한다.
              */}
            {opened.length < candidates.length ? (
              <button onClick={() => setOpened(candidates.map((_, i) => i))}
                className="btn btn-ghost shrink-0 px-3 py-1.5 text-[12px]">모두 열기</button>
            ) : !needAd ? (
              <button onClick={() => { keepRoll({ ...readRoll(), used: true }); setFreeTaken(true); reroll(); }}
                className="btn btn-ghost shrink-0 px-3 py-1.5 text-[12px]">
                🎲 다시 뽑기{HAS_ADS && " (무료 1회)"}
              </button>
            ) : adBlocked ? null : adFailed ? (
              // 말없이 치우면 단추가 고장 난 것처럼 보인다 — 왼쪽에 까닭을 적고 다시 받을 길을 준다
              <button onClick={ad.retry}
                className="btn btn-ghost shrink-0 px-3 py-1.5 text-[12px]">다시 시도</button>
            ) : (
              <button onClick={() => ad.show(reroll)} disabled={ad.state !== "ready"}
                className="btn btn-ghost shrink-0 px-3 py-1.5 text-[12px]">
                {ad.state === "loading" ? "광고 준비 중…" : "🎬 광고 보고 다시 뽑기"}
              </button>
            )}
          </div>

          <div className="flex flex-col gap-2.5">
            {candidates.map((c, i) => {
              /*
               * 덮인 카드도 열린 카드와 **같은 자리·같은 높이**로 둔다.
               * 열 때마다 배치가 바뀌면 무엇이 어디 있었는지 놓친다.
               */
              if (!opened.includes(i)) {
                return (
                  <button
                    key={i}
                    onClick={() => setOpened((v) => [...v, i])}
                    className="card flex min-h-[124px] flex-col items-center justify-center gap-1.5 border-dashed transition hover:!border-[var(--brand-2)]"
                  >
                    <span className="text-[10px] font-black tracking-[0.2em] text-[var(--ink-3)]">
                      0{i + 1}
                    </span>
                    <span className="text-[32px] font-black leading-none text-[var(--ink-3)]/45">?</span>
                    <span className="text-[11.5px] font-bold text-[var(--ink-3)]">눌러서 확인</span>
                  </button>
                );
              }
              const ovr = overall(c.player);
              const scout = scoutedOverall(c.player, 0, c.seed);
              const trait = traitById(c.player.trait);
              const on = picked === i;
              const ab = c.player.abilities as unknown as Record<string, number>;
              const best = [...abilityKeys(kind)].sort((x, y) => ab[y] - ab[x]).slice(0, 2);
              const pct = (v: number) => `${Math.min(100, (v / ABILITY_MAX) * 100)}%`;
              return (
                <button key={i} type="button" aria-pressed={on} onClick={() => setPicked(i)}
                  className={`card min-h-[124px] px-4 py-3 text-left transition ${
                    on ? "!border-[var(--brand)] ring-2 ring-[var(--brand)]/20"
                      : c.player.gifted ? "!border-[var(--gold)]" : ""
                  }`}>
                  <div className="flex items-center gap-2">
                    <span className="text-[15px] font-extrabold">
                      {c.player.gifted && "★ "}{c.kind.name}
                    </span>
                    {c.player.gifted && <Pill tone="gold">특급 유망주</Pill>}
                    <span className={`ml-auto flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 text-[11px] font-black ${
                      on ? "border-[var(--brand)] bg-[var(--brand)] text-white" : "border-[var(--line)] text-transparent"}`} aria-hidden>✓</span>
                  </div>
                  <div className="text-[11.5px] text-[var(--ink-3)]">
                    {c.player.gifted ? "완성도와 성장 여지를 모두 갖췄다. 좀처럼 나오지 않는다" : c.kind.desc}
                  </div>
                  {/* 셋을 견주는 자리 — 같은 눈금 위에 지금과 잠재력을 나란히 놓는다 */}
                  <div className="mt-2 flex items-center gap-2.5">
                    <span className="shrink-0 text-[11px] font-bold text-[var(--ink-3)]">
                      지금 <b className="num text-[17px] text-[var(--ink)]">{ovr}</b>
                    </span>
                    <span className="relative h-2 flex-1 overflow-hidden rounded-full bg-[var(--surface-2)]">
                      <span className="absolute inset-y-0" style={{ left: pct(scout.lo), width: `${((scout.hi - scout.lo) / ABILITY_MAX) * 100}%`, background: "var(--gold)", opacity: 0.55 }} />
                      <span className="absolute inset-y-0 left-0 rounded-full bg-[var(--brand)]" style={{ width: pct(ovr) }} />
                    </span>
                    <span className="shrink-0 text-[11px] font-bold text-[var(--ink-3)]">
                      잠재력 <b className="num text-[17px] text-[var(--gold)]">{scout.lo}~{scout.hi}</b>
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-1.5 text-[11px] text-[var(--ink-2)]">
                    <Pill>{trait.name}</Pill>
                    <span className="min-w-0 flex-1">
                      {on ? trait.desc : `강점 ${best.map((k) => `${ABILITY_LABEL[k]} ${ab[k]}`).join(" · ")}`}
                    </span>
                    <span className="shrink-0 text-[var(--ink-3)]">성장 <b className="text-[var(--ink-2)]">{paceOf(c.player.talent)}</b></span>
                  </div>
                  {on && (
                    <div className="mt-3 border-t border-[var(--line)] pt-2.5">
                      <div className="mb-1.5 flex justify-end gap-2 text-[9.5px] font-bold text-[var(--ink-3)]">
                        <span>지금</span><span className="w-[44px] text-right">잠재력</span>
                      </div>
                      <div className="grid gap-y-1.5">
                        {abilityKeys(kind).map((k) => {
                          const sc = scoutedPotential(c.player, k, 0, c.seed);
                          return <AbilityBar key={k} k={k} value={ab[k]} potential={sc.lo} potentialHi={sc.hi} known={sc.known} />;
                        })}
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-[var(--ink-3)]">
            잠재력은 <b>스카우트의 추정치</b>라 정확하지 않습니다. 프로에서 시즌을 보낼수록 범위가 좁혀지고,
            결국 진짜 한계가 드러납니다. 같은 출발점이라도 어떤 강점을 고르느냐에 따라 커리어가 달라집니다.
          </p>
        </Section>
      )}

      </Column>
      <div className="foot fixed inset-x-0 bottom-0 z-30 mx-auto flex w-full max-w-[460px] gap-2 border-t border-[var(--line)] bg-[var(--surface)] px-4 py-3">
        {step > 0 && (
          <button onClick={() => setStep(step - 1)} className="btn btn-ghost flex-1 py-3 text-[14px]">이전</button>
        )}
        {step < 3 ? (
          <button onClick={() => setStep(step + 1)} disabled={step === 0 && !name.trim()}
            className="btn btn-primary flex-[2] py-3 text-[14px]">
            다음 <span aria-hidden>→</span>
          </button>
        ) : (
          <button onClick={start} disabled={picked === null} className="btn btn-primary flex-[2] py-3 text-[14px]">
            {picked === null ? "후보를 골라 주세요" : "이 선수로 시작하기"}
          </button>
        )}
      </div>
    </main>
  );
}

/**
 * 단추가 든 칸(`group`)은 `<label>`로 감싸지 않는다 — 이름이나 설명을 누르면
 * 브라우저가 **첫 단추를 대신 눌러** 언더핸드가 오버핸드로 바뀌었다 (실제로 겪음).
 */
function Field({ label, group, children }: { label: string; group?: boolean; children: React.ReactNode }) {
  const head = <span className="eyebrow mb-1.5 block">{label}</span>;
  return group
    ? <div role="group" aria-label={label}>{head}{children}</div>
    : <label className="block">{head}{children}</label>;
}

function Choice({ items, value, onChange, wrap }: {
  items: { id: string; label: string }[]; value: string; onChange: (v: string) => void; wrap?: boolean;
}) {
  return (
    <div className={`flex gap-1.5 ${wrap ? "flex-wrap" : ""}`}>
      {items.map((it) => (
        <button key={it.id} type="button" onClick={() => onChange(it.id)}
          className={`btn px-3 py-2 text-[12.5px] ${value === it.id ? "btn-primary" : "btn-ghost"} ${wrap ? "" : "flex-1"}`}>
          {it.label}
        </button>
      ))}
    </div>
  );
}
