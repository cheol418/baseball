import { josa } from "./josa";
import { seasonsAtLevel } from "./records";
import { roleTier } from "./roles";
import { teamById } from "./teams";
import type { GameState, HitterLine, PitcherLine, SeasonRecord } from "./types";

/**
 * 은퇴의 까닭과 마지막 모습.
 *
 * 마흔셋이 되면 누구에게나 "몸이 더 이상 버텨주지 않았습니다"가 떴다. 한 경기도 안 빠진
 * 선수에게도 그랬다 (실제로 들은 말). 나머지 은퇴의 80%도 두 문장이 전부였다.
 * 여기서는 **그 선수의 기록에 있는 것만** 말한다 — 몸 이야기는 다친 해에만, 우승 이야기는 우승한 해에만.
 *
 * 난수를 쓰지 않는다. 같은 선수는 언제 열어 봐도 같은 모습으로 떠난다.
 */

/** 누가 어떻게 끝냈는가 — `GameState.retireWhy` */
export type RetireWhy =
  /** 스스로 · 권고를 받아들여 · 마흔셋 */
  | "SELF" | "ADVICE" | "AGE"
  /** 두 해 연속 2군 · 남은 계약을 떠안은 방출 · 재계약 불가 · 벤치로 밀려서 */
  | "MINOR" | "BUYOUT" | "CUT" | "BENCH";

export type FarewellKind =
  | "NO_KBO" | "CHAMPION" | "TITLE" | "RECORD" | "HURT" | "MINOR" | "AGELESS" | "ONE_CLUB"
  | "PRESS" | "HANDOVER" | "FAMILY" | "FANS" | "FIELD";

export interface Farewell { kind: FarewellKind; icon: string; title: string; body: string }

const hash = (t: string) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h ^ (h >>> 13)) >>> 0; };
const pick = <T,>(s: GameState, salt: string, list: T[]): T => list[hash(`${s.player.name}|${s.year}|${salt}`) % list.length];

const proOf = (s: GameState) => s.seasons.filter((r) => r.level === "KBO" || r.level === "MINOR");
const titlesOf = (r?: SeasonRecord) => (r?.level === "KBO" ? r.awards.filter((a) => a !== "올스타") : []);

/** 다쳐서 그해를 크게 비웠는가 — 진단 이름이 아니라 실제로 뛴 경기로 본다 */
function hurtBadly(last?: SeasonRecord, prev?: SeasonRecord): boolean {
  return !!last?.hurt && !!prev && last.line.g < prev.line.g * 0.65;
}

/** 은퇴를 부른 까닭 한두 문장. 앞 문장은 그해에 있었던 일, 뒤 문장은 구단이 한 일이다 */
export function exitReason(s: GameState, why: Exclude<RetireWhy, "SELF" | "ADVICE">): string {
  const pro = proOf(s), last = pro[pro.length - 1], prev = pro[pro.length - 2];
  const hit = s.player.kind === "HITTER", age = s.player.age;
  if (why === "MINOR") {
    return s.seasons.slice(-2).some((r) => (r.byLevel?.KBO?.g ?? 0) > 0)
      ? "두 시즌 연속 1군에 자리 잡지 못하고 방출 통보를 받았습니다."
      : "두 시즌 연속 1군의 부름을 받지 못하고 방출 통보를 받았습니다.";
  }
  if (why === "AGE") {
    if (last?.level === "KBO" && last.champion) return `${age}세에 우승 반지를 끼었습니다. 더 바랄 것이 없어 여기서 멈추기로 했습니다.`;
    if (hurtBadly(last, prev)) return `${age}세, 다친 몸이 돌아오는 데 걸리는 시간이 길어졌습니다. 이제 그만 쉬기로 했습니다.`;
    if (last?.level === "KBO" && last.line.war >= 1.5) {
      return `${age}세에도 1군에서 ${last.line.g}경기에 나섰습니다. 아직 ${hit ? "칠" : "던질"} 수 있을 때 내려오기로 했습니다.`;
    }
    return `${age}세, 리그에서 손꼽히는 최고참이 됐습니다. 후배에게 자리를 내주기로 했습니다.`;
  }
  const k = last?.byLevel?.KBO ?? (last?.level === "KBO" ? last.line : null);
  const lead = !last ? ""
    : last.level === "MINOR" ? "마지막 시즌은 2군에서 보냈습니다."
      : hurtBadly(last, prev) ? "부상으로 많은 경기를 비웠습니다."
        : k && k.war >= 2 ? "성적은 아직 남아 있었지만, 구단은 젊은 선수를 택했습니다."
          : prev?.level === "KBO" && last.line.war <= prev.line.war - 1.5 ? "성적이 한 해 사이에 크게 떨어졌습니다."
            : why === "BENCH" || (prev?.level === "KBO" && roleTier(last.role) < roleTier(prev.role)) ? "주전 경쟁에서 밀려 설 자리가 좁아졌습니다."
              : pick(s, "why", [
                "기량이 예전 같지 않다는 평가를 받았습니다.",
                "구단이 세대교체를 시작했습니다.",
                hit ? "빠른 공에 방망이가 조금씩 늦기 시작했습니다." : "타자들이 공을 따라오기 시작했습니다.",
              ]);
  const tail = why === "BUYOUT" ? "구단이 남은 계약을 떠안고 방출을 결정했습니다."
    : why === "BENCH" ? "구단이 은퇴를 권했습니다."
      : "재계약 대상에서 제외되었습니다.";
  return `${lead} ${tail}`.trim();
}

/** 1군에서 남긴 것 한 줄 — 보직에 맞는 숫자를 고른다 */
function tally(s: GameState): string | null {
  const rows = seasonsAtLevel(s.seasons, "KBO");
  const sum = (k: string) => rows.reduce((a, r) => a + ((r.line as unknown as Record<string, number>)[k] ?? 0), 0);
  if (s.player.kind === "HITTER") {
    const h = sum("h" satisfies keyof HitterLine), hr = sum("hr" satisfies keyof HitterLine);
    return h < 100 ? null : hr >= 30 ? `${h.toLocaleString()}안타 ${hr}홈런` : `${h.toLocaleString()}안타`;
  }
  const w = sum("w" satisfies keyof PitcherLine), sv = sum("sv" satisfies keyof PitcherLine), hld = sum("hld" satisfies keyof PitcherLine);
  const top = Math.max(w, sv, hld);
  return top < 20 ? null : top === sv ? `${sv}세이브` : top === hld ? `${hld}홀드` : `${w}승`;
}

/**
 * 마지막 모습. 앞에 있는 것일수록 드문 일이다 — 해당하는 첫 장면을 쓴다.
 * 아무 일도 없던 해에는 형편(동료 · 인지도)에 맞는 것 가운데 하나를 고른다.
 */
export function farewellScene(s: GameState): Farewell {
  const pro = proOf(s), last = pro[pro.length - 1], prev = pro[pro.length - 2];
  const kbo = seasonsAtLevel(s.seasons, "KBO").filter((r) => r.line.g > 0);
  const p = s.player, hit = p.kind === "HITTER", why = whyOf(s);
  const team = last ? teamById(last.teamId).name : "";
  const made = tally(s);
  const at = (kind: FarewellKind, icon: string, title: string, body: string): Farewell => ({ kind, icon, title, body: josa(body) });

  if (!kbo.length) {
    return at("NO_KBO", "🌙", "1군에 닿지 못한 길", pro.length
      ? `퓨처스 구장의 조명이 꺼질 때까지 남아 있었습니다. 1군은 밟지 못했지만 ${pro.length}년을 프로로 살았습니다.`
      : "프로의 문은 열리지 않았습니다. 쓰던 글러브를 잘 닦아 상자에 넣었습니다.");
  }
  if (last.level === "KBO" && last.champion) {
    return at("CHAMPION", "🏆", "우승하고 떠난다", "마지막 시즌의 끝이 우승이었습니다. 내년에는 이 자리에 없지만 반지는 남습니다.");
  }
  const title = titlesOf(last)[0];
  if (title) return at("TITLE", "🏅", "상을 안고 떠난다", `마지막 시즌에 ${title}을(를) 받았습니다. 내려오는 길에도 이름이 불렸습니다.`);
  if (hurtBadly(last, prev)) {
    return at("HURT", "🩹", "재활실의 마지막 날", "마지막 해는 부상과 싸우며 보냈습니다. 건강하게 뛰던 날들을 더 오래 기억하기로 했습니다.");
  }
  if (last.level === "MINOR") {
    return at("MINOR", "🌾", "퓨처스 구장의 마지막 경기", "마지막 경기는 2군 구장에서 치렀습니다. 관중은 많지 않았지만 평소처럼 몸을 풀고 나갔습니다.");
  }
  const mark = last.milestones?.[0]?.replace(/ 달성$/, "");
  if (mark) return at("RECORD", "📜", "기록을 채우고", `마지막 시즌에 ${mark}을(를) 채웠습니다. ${pick(s, "mark", [
    "그 공은 집 진열장에 놓였습니다.",
    "전광판에 이름이 뜨자 양 팀 팬들이 함께 박수를 쳤습니다.",
    "경기가 끝난 뒤 동료들이 물을 뿌리며 축하했습니다.",
  ])}`);
  if (p.age >= 40) {
    return at("AGELESS", "👏", hit ? "마지막 타석의 박수" : "마지막 등판의 박수",
      `${p.age}세까지 뛰었습니다. 마지막 ${hit ? "타석" : "등판"}에서는 상대 더그아웃도 일어나 박수를 보냈습니다.`);
  }
  if (why === "SELF") {
    return at("PRESS", "🎙️", "직접 전한 은퇴", `기자들 앞에서 직접 은퇴를 알렸습니다. ${made ? `1군에서 남긴 ${made}보다 ` : ""}함께 뛴 사람들 이야기를 더 오래 했습니다.`);
  }
  if (kbo.length >= 10 && pro.every((r) => r.teamId === last.teamId)) {
    return at("ONE_CLUB", "👕", "한 벌의 유니폼", `프로에서 입은 유니폼은 ${team} 하나뿐이었습니다. ${pick(s, "club", [
      `${pro.length}년을 쓴 라커에서 이름표를 떼어 가져왔습니다.`,
      `${pro.length}년 동안 드나든 선수 출입구에서 경비원과 오래 악수를 나눴습니다.`,
      `홈구장 관리인이 ${hit ? "타석" : "마운드"}의 흙을 작은 병에 담아 주었습니다.`,
    ])}`);
  }

  const rest: Farewell[] = [
    at("FIELD", "🌃", "마지막 홈경기", `마지막 홈경기를 마치고 관중석을 한참 바라봤습니다. ${made ? `1군에서 쌓은 ${made}이(가) 하나씩 떠올랐습니다.` : "처음 1군에 올라온 날이 떠올랐습니다."}`),
    at("FAMILY", "🏠", "집으로 돌아온 날", pick(s, "home", [
      "오랜만에 집에서 저녁을 먹었습니다. 어머니는 첫 글러브를 아직 갖고 계셨습니다.",
      "짐을 내려놓자 아버지가 수고했다고 하셨습니다. 그 말을 듣고서야 끝난 줄 알았습니다.",
    ])),
  ];
  if (s.teammate >= 55) rest.push(at("HANDOVER", "🧤", "물려준 글러브", "라커를 비우면서 쓰던 글러브를 후배에게 건넸습니다. 이듬해 봄에 그 글러브가 중계에 잡혔습니다."));
  if (p.fame >= 60) rest.push(at("FANS", "📣", "구장 앞에 모인 팬들", "은퇴 소식이 알려지자 팬들이 구장 앞에 모였습니다. 이름을 부르는 소리가 한참 이어졌습니다."));
  return pick(s, "scene", rest);
}

/** 예전 세이브에는 까닭이 글로만 남아 있다 */
export function whyOf(s: GameState): RetireWhy {
  if (s.retireWhy) return s.retireWhy;
  const t = s.retireReason ?? "";
  return t.startsWith("스스로") || !t ? "SELF" : t.startsWith("구단의 권유") || s.retireForced === false ? "ADVICE"
    : t.startsWith("마흔을") ? "AGE" : t.startsWith("두 시즌 연속") ? "MINOR" : "CUT";
}

/** 구단이 열어 주는 자리 — 영구결번식과 은퇴식 */
export function honorLine(s: GameState, honor: { teamId: string; kind: "영구결번" | "은퇴식" }): string {
  const pro = proOf(s), last = pro[pro.length - 1], t = teamById(honor.teamId).name;
  const away = last && last.teamId !== honor.teamId;
  if (honor.kind === "영구결번") {
    return josa(away
      ? `마지막 유니폼은 달랐지만 ${t}이(가) 다시 불렀습니다. 만원 관중 앞에서 등번호 ${s.player.number}번이 외야 벽에 걸렸습니다.`
      : `만원 관중 앞에서 등번호 ${s.player.number}번이 ${t} 홈구장 외야 벽에 걸렸습니다.`);
  }
  return josa(away
    ? `가장 오래 뛴 ${t}이(가) 은퇴식을 열어 주었습니다. 옛 홈 팬들이 이름을 불렀습니다.`
    : `${t} 홈구장에서 은퇴식이 열렸습니다. 동료들이 한 줄로 서서 배웅했습니다.`);
}
