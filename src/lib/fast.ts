import { advance, canVolunteer, formatMoney, MILITARY_DEADLINE, type Action } from "./career";
import { worthOf } from "./clutch";
import { INTERVIEWS } from "./media";
import { TOURNAMENTS } from "./national";
import { keepsStyle } from "./player";
import { chosenResolve, currentResolve } from "./resolve";
import { MAJOR_TITLES, missedGames } from "./sim";
import type { GameState, Notice, SeasonRecord, TrainingOption } from "./types";

/* ------------------------------------------------------------------ */
/* 빠른 진행 — 별일 없는 해는 한 번에, 큰일이 생기면 그 자리에서 멈춘다        */
/* ------------------------------------------------------------------ */

/**
 * 한 커리어에 단추를 250~350번 눌렀다. 2군의 두세 해와 주전이 된 뒤의 여덟 해가
 * 특히 같은 손놀림의 되풀이였다 (실제로 겪음).
 *
 * 새 규칙을 만들지 않는다. **사람이 누를 단추를 대신 누를 뿐**이라 전부 `advance`를
 * 지나고, 같은 선택을 손으로 한 것과 결과가 글자까지 같다.
 *
 * 무엇을 대신 고르는가 — 전부 무난한 쪽이다. 욕심은 직접 부릴 때만 낸다.
 *  · 각오는 골라 둔 것, 없으면 지난해 그대로 · 훈련은 내 유형 가운데 여지가 가장 큰 것(지옥 훈련은 안 쓴다)
 *  · 승부처는 기대값이 가장 큰 것 — 확률만 보면 거포도 늘 볼넷을 골랐다 · 인터뷰는 가장 덜 흔들리는 것 · 연봉은 제시액 수용
 */
export interface FastNote { icon: string; text: string }

export interface FastResult {
  state: GameState;
  /** 넘긴 해 */
  year: number;
  /** 시즌이 끝난 뒤에 눌렀는가 — 겨울만 넘긴 것이다 */
  winter: boolean;
  /** 이번에 끝난 시즌 (시즌 중에 멈췄으면 null) */
  season: SeasonRecord | null;
  notes: FastNote[];
  /** 왜 멈췄는가 */
  stop: { icon: string; title: string; body: string };
}

/** 어차피 지나갈 소식 — 멈추지 않고 요약에 한 줄로 적는다. 나머지 통보는 전부 멈춘다 */
const quiet = (n: Notice) =>
  n.eyebrow === "Spring Camp" || n.eyebrow === "Scouting" || n.eyebrow === "New Manager"
  || (n.eyebrow === "Clubhouse" && n.title !== "자리가 비었다")
  // 삭감은 제시받은 자리에서 이미 한 번 멈췄다 — 받아들인 뒤에 또 세우지 않는다
  || n.eyebrow === "Contract";

/** 대신 고르는 훈련 — 내 유형을 지키는 쪽 가운데 자랄 데가 가장 많은 것 */
function campPick(s: GameState): TrainingOption | null {
  const all = s.pendingTraining ?? [];
  const mine = all.filter((o) => keepsStyle(s.player, o.id));
  return (mine.length ? mine : all).reduce<TrainingOption | null>((a, o) => (!a || (o.room ?? 0) > (a.room ?? 0) ? o : a), null);
}

/** 이 단계를 대신 넘길 단추. 사람이 직접 골라야 하는 자리면 null */
export function fastAction(s: GameState): Action | null {
  // 서명하지 않은 입단 계약서가 떠 있다
  if (s.rookieDeal) return null;
  // 대표팀 경기는 중계로 본다 — 그 대회가 낀 반기를 통째로 직접 치른다
  const slot = s.intlJoined && s.pendingTournament ? TOURNAMENTS[s.pendingTournament].slot : null;
  switch (s.phase) {
    case "SPRING_CAMP": {
      const o = campPick(s);
      return o && { type: "TRAIN", optionId: o.id, resolveId: chosenResolve(s) };
    }
    case "FIRST_HALF": return slot === "PRE" || slot === "MID" ? null : { type: "PLAY_FIRST_HALF" };
    case "HALF_REVIEW": {
      const m = s.monthLines?.find((x) => x.clutchSituation && !x.clutch);
      if (!m?.clutchSituation) return { type: "FINISH_HALF" };
      const best = m.clutchSituation.options.reduce((a, o) => (worthOf(s, o) > worthOf(s, a) ? o : a));
      return { type: "RESOLVE_CLUTCH", choice: best.id };
    }
    case "ALL_STAR":
      if (s.pendingTrade || slot) return null;
      return s.allStarGame?.clutchSituation && !s.allStarGame.clutch ? null : { type: "PLAY_SECOND_HALF" };
    // 중계에서 건너뛴 승부처는 여기서 고를 데가 없다 — 기다리면 해마다 헛되이 멈춘다 (실제로 겪음)
    case "SEASON_END": return { type: "FINISH_SEASON" };
    case "INTERVIEW": {
      const q = INTERVIEWS.find((x) => x.id === s.pendingInterview);
      if (!q) return null;
      const stir = (o: (typeof q.options)[number]) => Math.abs(o.trust) + Math.abs(o.teammate) + Math.abs(o.fame) + (o.needsWar ? 99 : 0);
      return { type: "ANSWER_INTERVIEW", optionId: q.options.reduce((a, o) => (stir(o) < stir(a) ? o : a)).id };
    }
    case "NEGOTIATION": return { type: "NEGOTIATE", optionId: "accept" };
    case "STOVE": return { type: "SKIP_STOVE" };
    default: return null;
  }
}

/**
 * 넘길 수는 있지만 **보여주고 싶은 자리.** 여기서 멈추고, 그 자리에서 다시 누르면 넘어간다.
 * 멈춰 놓고 까닭을 안 적으면 고장으로 보이므로 늘 말과 함께 돌려준다.
 */
function scene(s: GameState): FastResult["stop"] | null {
  const last = s.seasons[s.lastSeasonIndex ?? -1];
  switch (s.phase) {
    case "FIRST_HALF":
      return s.seasonLevel === "KBO" && !s.seasons.some((r) => r.level === "KBO" || r.byLevel?.KBO)
        ? { icon: "🎉", title: "1군에서 개막을 맞습니다", body: "처음으로 1군 개막 엔트리에 이름을 올렸습니다." } : null;
    case "ALL_STAR":
      return s.allStar ? { icon: "🌟", title: "올스타에 뽑혔습니다", body: s.allStarGame ? "별들의 잔치는 직접 보고 가세요." : "다친 몸이 낫지 않아 경기에는 나서지 못합니다." } : null;
    case "SEASON_END": {
      if (!last) return null;
      const won = last.champion ? "한국시리즈 우승" : last.awards.find((a) => a.includes("MVP") || a === "신인왕" || a === "골든글러브" || MAJOR_TITLES.includes(a));
      if (won) return { icon: "🏆", title: won, body: "그냥 넘기기엔 아까운 해입니다." };
      const mark = last.feats?.[0] ?? last.milestones?.[0];
      return mark ? { icon: "📜", title: mark, body: "기록에 남을 한 해였습니다." } : null;
    }
    case "NEGOTIATION": {
      const n = s.pendingNegotiation;
      return n && n.offer < n.previous
        ? { icon: "💸", title: "구단이 삭감을 제시했습니다", body: `${formatMoney(n.previous)} → ${formatMoney(n.offer)}. 받아들일지 맞설지 정하세요.` } : null;
    }
    case "STOVE":
      return canVolunteer(s) && !s.sangmuApplied && s.player.age >= MILITARY_DEADLINE - 2
        ? { icon: "🪖", title: "병역을 정할 때입니다", body: `입영까지 ${MILITARY_DEADLINE - s.player.age}년 남았습니다. 상무에 지원하려면 지금입니다.` } : null;
    default: return null;
  }
}

/** 직접 골라야 하는 자리에서 멈춘 까닭 */
function why(s: GameState): FastResult["stop"] {
  const at = (icon: string, title: string, body: string) => ({ icon, title, body });
  if (s.intlJoined && s.pendingTournament && (s.phase === "FIRST_HALF" || s.phase === "ALL_STAR")) {
    const t = TOURNAMENTS[s.pendingTournament];
    return at(t.icon, `${t.name}이(가) 기다립니다`, "태극마크를 달고 뛰는 경기는 직접 치릅니다.");
  }
  switch (s.phase) {
    case "ALL_STAR": return s.pendingTrade
      ? at("🔁", "트레이드 제안이 왔습니다", "다른 구단이 나를 원합니다.") : at("🌟", "올스타에 뽑혔습니다", "별들의 잔치는 직접 보고 가세요.");
    case "POSTSEASON": return at("🍁", "가을야구에 올랐습니다", `정규시즌 ${s.teamRank}위. 여기부터는 직접 치릅니다.`);
    case "INTERNATIONAL": return at("🇰🇷", "대표팀에 뽑혔습니다", "태극마크를 달지 정하세요.");
    case "MILITARY_CHOICE": return at("🪖", "입영 통지서가 왔습니다", "어떻게 복무할지 정하세요.");
    case "MILITARY_SEASON": return at("🪖", "복무가 시작됩니다", "열여덟 달을 어떻게 보낼지 정하세요.");
    case "EVENT": return at("🔀", "갈림길에 섰습니다", "이 선택의 결과는 이듬해에 돌아옵니다.");
    case "FA": return at("💰", "FA 자격을 얻었습니다", "구단들의 제안이 도착했습니다.");
    case "RETIRE_CHOICE": return s.retireWhy === "AGE"
      ? at("🌅", "마지막 시즌을 마쳤습니다", "이제 유니폼을 벗을 때를 정했습니다.") : s.retireForced
      ? at("🚪", "커리어의 끝에 닿았습니다", "더 뛸 자리가 남아 있지 않습니다.") : at("🕯️", "유니폼을 벗을 때인가", "구단이 은퇴 이야기를 꺼냈습니다.");
    default: return at("⏸️", "여기서부터 직접 정합니다", "골라야 할 것이 있습니다.");
  }
}

/** 시즌이 끝난 뒤의 단계 */
export const LATE = new Set<GameState["phase"]>(["SEASON_END", "INTERVIEW", "NEGOTIATION", "STOVE"]);

/** 이 화면에서 빠른 진행을 쓸 수 있는가 (중계가 도는 동안은 안 된다) */
export const canFast = (s: GameState) => s.phase !== "HALF_REVIEW" && !!fastAction(s);

/** 다음 봄까지 달린다. 큰일이 생기면 그 자리에서 멈춘다 */
export function fastForward(start: GameState): FastResult {
  const notes: FastNote[] = [];
  const closed = (g: GameState) => g.seasons.length;
  let s = start, clutch = 0, hit = 0;
  let stop: FastResult["stop"] | null = null;

  for (let i = 0; i < 40 && !stop; i++) {
    const a = fastAction(s);
    if (!a) { stop = why(s); break; }
    const before = s, known = new Set((s.notices ?? []).map((n) => n.id));
    s = advance(s, a);

    // 어떤 각오로 치른 해인지 적는다 — 말이 없어 고른 것과 다른 각오가 걸려도 몰랐다 (실제로 겪음)
    if (a.type === "TRAIN") {
      const r = currentResolve(s);
      if (r) notes.push({ icon: r.icon, text: `각오 · ${r.name}` });
    }
    if (a.type === "RESOLVE_CLUTCH") {
      clutch++;
      const done = s.monthLines?.filter((m) => m.clutch).pop()?.clutch;
      if (done?.success) hit++;
    }
    if (a.type === "NEGOTIATE" && before.contract && s.contract) {
      notes.push({ icon: "✍️", text: `연봉 ${formatMoney(before.contract.salary)} → ${formatMoney(s.contract.salary)}` });
    }
    const fresh = (s.notices ?? []).filter((n) => !known.has(n.id));
    for (const n of fresh.filter(quiet)) {
      if (n.eyebrow === "Contract") continue;
      const ovr = n.change?.find((c) => c.label === "OVR");
      const way = n.change?.find((c) => c.label === "훈련 방향");
      notes.push({ icon: n.icon, text: way && ovr
        // 깎은 것은 훈련이 아니라 나이다 — 까닭 없이 적으면 훈련 탓으로 읽힌다
        ? `${way.to} · OVR ${ovr.from} → ${ovr.to}${Number(ovr.to) < Number(ovr.from) && n.change?.some((c) => c.label === "나이 영향") ? " (나이 영향)" : ""}`
        // "새 경쟁자"만으로는 누군지 모른다 — 첫 문장까지 옮긴다
        : n.eyebrow === "New Manager" ? n.title : `${n.title} — ${n.body.split(/(?<=다\.)\s/)[0]}` });
    }
    if (fresh.length) s = { ...s, notices: (s.notices ?? []).filter((n) => known.has(n.id) || !quiet(n)) };

    // 중계 중에 생긴 소식은 미리 말하지 않는다 — 그 달의 중계가 말한다
    const loud = fresh.find((n) => !quiet(n));
    if (loud) {
      stop = s.phase === "HALF_REVIEW"
        ? { icon: "📺", title: "시즌 중에 소식이 있습니다", body: "무슨 일인지 중계에서 직접 확인하세요." }
        : { icon: loud.icon, title: loud.title, body: "확인하고 넘어가야 할 소식입니다." };
    } else if (s.phase === "SPRING_CAMP") {
      stop = { icon: "🌱", title: `${s.year}년의 봄`, body: "새 시즌을 준비합니다." };
    } else stop = scene(s);
  }

  if (clutch) notes.push({ icon: "🎯", text: `대신 치른 승부처 ${clutch}번 중 ${hit}번 성공` });
  const season = closed(s) > closed(start) ? s.seasons[s.seasons.length - 1] : null;
  const out = missedGames(season?.note);
  if (out >= 15) notes.unshift({ icon: "🏥", text: `다쳐서 약 ${out}경기를 못 뛰었습니다` });
  if (season?.potm?.length) notes.push({ icon: "🏅", text: `이달의 선수 · ${season.potm.join(" · ")}` });
  if (season?.goal) notes.push({ icon: season.goal.met ? "✅" : "▫️", text: `구단 목표 ${season.goal.label} ${season.goal.met ? "달성" : "미달"}` });
  return { state: s, year: start.year, winter: LATE.has(start.phase), season, notes, stop: stop ?? why(s) };
}
