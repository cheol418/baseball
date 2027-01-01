import { ART } from "./artsize";
import type { Farewell, RetireWhy } from "./farewell";
import { styleOf } from "./player";
import type { ArmSlot, LevelTag, Notice, Player, SeasonRecord } from "./types";

/**
 * 어떤 그림을 쓸지 고르는 **단일 소스**.
 *
 * 화면은 파일 이름을 직접 적지 않고 여기에 묻는다 — 나이대·체형·투타가 곱해져
 * 마흔 장이 넘으므로, 화면마다 이름을 조립하면 하나쯤 없는 파일을 부른다.
 * `scripts/artcheck.ts`가 나올 수 있는 조합을 전부 열어 본다.
 */
export type ArtName = keyof typeof ART;

/** 유형이 몸을 정한다 — 발과 컨택으로 먹고사는 선수는 날씬하고, 거포는 묵직하다 */
const SLIM = new Set(["contact", "onbase", "speedster", "toolsy"]);
const HEAVY = new Set(["slugger"]);

export type Body = "slim" | "mid" | "heavy" | "pit";
export function bodyOf(p: Player): Body {
  if (p.kind === "PITCHER") return "pit";
  return bodyOfStyle(styleOf(p).id);
}
export function bodyOfStyle(styleId: string): Exclude<Body, "pit"> {
  return SLIM.has(styleId) ? "slim" : HEAVY.has(styleId) ? "heavy" : "mid";
}

export type Stage = "rookie" | "prime" | "vet";
export const stageOf = (age: number): Stage => (age <= 22 ? "rookie" : age <= 33 ? "prime" : "vet");

/** 서 있는 모습 — ready 준비 · act 스윙/투구 · joy 환호 · down 낙담 */
export type Pose = "ready" | "act" | "joy" | "down";
export function figureOf(p: Player, pose: Pose, homer = false): ArtName {
  const body = bodyOf(p);
  // 큰 체구에게만 있는 그림 — 손가락을 들고 베이스를 돈다
  if (homer && body === "heavy") return "hr-trot";
  // 대도는 방망이보다 발이다 (스물셋~서른셋의 그림만 있다)
  if (p.kind === "HITTER" && stageOf(p.age) === "prime" && styleOf(p).id === "speedster") {
    if (pose === "ready") return "run-lead";
    if (pose === "act") return "run-sprint";
  }
  const word = body === "pit"
    ? { ready: "set", act: "kick", joy: "joy", down: "down" }[pose]
    : { ready: "stance", act: "swing", joy: "joy", down: "down" }[pose];
  return `${body}-${stageOf(p.age)}-${word}` as ArtName;
}
/** 홈런 더비의 타석 — 포수 뒤에서 본 네 동작. 날씬한 체형은 보통 체형을 조금 좁혀 쓴다 */
export type BatPose = "ready" | "load" | "hit" | "finish";
/** 마운드의 다섯 동작 — 포수 뒤에서 본 우투수. 팔 각도마다 젖히고 · 놓고 · 숙이는 그림이 따로 있다 */
export type ThrowPose = "set" | "kick" | "cock" | "release" | "follow";
const SLOT_ART: Record<ArmSlot, string> = { OVER: "over", THREE_QUARTER: "tq", SIDE: "side", UNDER: "under" };
export function onMound(slot: ArmSlot, pose: ThrowPose): ArtName {
  if (pose === "set") return "throw-set";
  if (pose === "kick") return "throw-kick";
  return `throw-${SLOT_ART[slot]}-${pose}` as ArtName;
}
export const atBat = (body: Body, pose: BatPose) => `bat-${body === "heavy" ? "heavy" : "mid"}-${pose}` as ArtName;

/**
 * 상반신 초상. 쓸 만한 초상이 없으면 `null` — 그때는 전신 그림을 세운다.
 * 노장은 모자를 벗은 은퇴식 그림뿐이고, 거포와 어린 날쌘돌이의 초상은 겁먹은 얼굴이거나
 * 모자가 검어 구단색을 못 입는다 (우승한 다음 날에도 울상이었다 — 실제로 겪음).
 */
export function portraitFor(body: Body, st: Stage): ArtName | null {
  if (st === "vet" || body === "heavy" || (body === "slim" && st === "rookie")) return null;
  return `face-${body}-${st}` as ArtName;
}
export const portraitOf = (p: Player) => portraitFor(bodyOf(p), stageOf(p.age));
/** 목록에 쓰는 얼굴 — 초상이 없으면 전신 그림에서 얼굴만 오린다 */
export const faceOf = (p: Player): ArtName =>
  portraitOf(p) ?? (stageOf(p.age) === "vet" ? farewellOf(p) : (`${bodyOf(p)}-${stageOf(p.age)}-stance` as ArtName));
/**
 * 장면 속의 그 사람 — 거포가 계약서에 서명하는데 날씬한 사람이 앉아 있었다 (실제로 겪음).
 * 큰 체구의 그림이 있으면 그것을, 없으면 원래 장면을 준다. 화면은 `Banner`에 `p`만 넘긴다.
 */
export function sceneOf(name: ArtName, p?: Player | null): ArtName {
  const big = `${name}-heavy`;
  return p && bodyOf(p) === "heavy" && big in ART ? (big as ArtName) : name;
}
export const farewellOf = (p: Player): ArtName => `bye-${bodyOf(p)}` as ArtName;

/** 얼굴이 있는 자리(0~1) — 얼굴만 오려 쓸 때 가운데에 맞춘다 */
export const FACE: Partial<Record<ArtName, [number, number]>> = {
  "face-mid-prime": [.52, 0.307], "face-mid-rookie": [.51, 0.307], "face-pit-prime": [.5, 0.307], "face-pit-rookie": [.5, 0.307],
  "face-slim-prime": [.51, 0.284],
  "heavy-prime-stance": [.57, .21], "heavy-rookie-stance": [.57, .215], "slim-rookie-stance": [.57, .21],
  "bye-heavy": [.52, 0.295], "bye-mid": [.5, 0.364], "bye-pit": [.5, 0.364], "bye-slim": [.5, 0.33],
  "scene-alone": [.5, 0.386], "scene-award": [.72, 0.341], "scene-champion": [.52, 0.409], "scene-interview": [.48, 0.455],
  "scene-draft": [.5, 0.375], "scene-contract": [.5, 0.375], "scene-injury": [.45, 0.341], "scene-army": [.5, 0.307], "scene-winter": [.55, 0.273],
  "mgr-stern": [.5, .19], "mgr-warm": [.5, .19], "mgr-analyst": [.5, .19], "mgr-fiery": [.42, .19],
  "mate-star": [.5, .2], "mate-catcher": [.52, .2], "mate-vet": [.55, .2], "mate-rookie": [.48, .23],
  "civ-agent": [.52, .2], "civ-father": [.5, .2], "civ-mother": [.5, .24], "civ-reporter": [.48, .22],
};

/** 아직 구단이 없는 학생 선수의 유니폼 */
export const SCHOOL_COLOR = "#2b5d73";
/** 국가대표 유니폼 */
export const NATIONAL_COLOR = "#1c3f94";

export function groundOf(level?: LevelTag | null, day = false): ArtName {
  if (level === "HS" || level === "COLLEGE") return "bg-school";
  if (level === "MINOR" || level === "ARMY") return "bg-minor";
  return day ? "bg-day" : "bg-night";
}

/** 감독 성향 → 얼굴 */
export function managerArt(styleId: string): ArtName {
  return ({
    youth: "mgr-warm", veteran: "mgr-warm", result: "mgr-stern", defense: "mgr-analyst", stubborn: "mgr-fiery",
  } as Record<string, ArtName>)[styleId] ?? "mgr-stern";
}

export function mateArt(m: { slot: string; position: string; player: { age: number } }): ArtName {
  if (m.position === "C") return "mate-catcher";
  if (m.slot === "star") return "mate-star";
  return m.player.age <= 23 ? "mate-rookie" : m.player.age >= 31 ? "mate-vet" : "mate-star";
}

/**
 * 스토브리그에 돌아가는 집 — 지금까지 번 돈(만원)이 정한다.
 * 연봉이 숫자로만 쌓이면 부자가 된 줄 모른다.
 */
export function homeOf(earned: number): { art: ArtName; name: string; line: string } {
  if (earned >= 500000) return { art: "bg-penthouse", name: "강이 보이는 펜트하우스", line: "벽 한 면을 유니폼과 트로피로 채웠습니다." };
  if (earned >= 80000) return { art: "bg-apartment", name: "내 명의의 아파트", line: "베란다 너머로 도시의 불빛이 보입니다." };
  return { art: "bg-studio", name: "작은 원룸", line: "이불 옆에 배트와 글러브를 두고 잡니다." };
}

/** 통보 화면의 그림 — 장면 한 장이거나, 배경 위에 선 사람이다 */
export type Shot = { scene: ArtName } | { bg: ArtName; pose?: Pose; who?: ArtName };
export function noticeShot(n: Pick<Notice, "eyebrow" | "tone" | "title">, managerStyleId?: string): Shot {
  const bad = n.tone === "bad";
  switch (n.eyebrow) {
    case "Injury": return { scene: "scene-injury" };
    case "New Manager": return { bg: "bg-locker", who: managerArt(managerStyleId ?? "") };
    case "Sangmu": return bad ? { scene: "scene-alone" } : { scene: "scene-army" };
    case "Service": case "Discharge": return { scene: "scene-army" };
    case "Hell Training": return { scene: "scene-winter" };
    case "Media": return { scene: "scene-interview" };
    case "Contract": return bad ? { bg: "bg-locker", pose: "down" } : { scene: "scene-contract" };
    case "Transfer": return { scene: "scene-contract" };
    case "Clubhouse": return { bg: "bg-locker", pose: bad ? "down" : "ready" };
    case "Spring Camp": return { bg: "bg-gym", pose: bad ? "down" : n.tone === "epic" ? "joy" : "act" };
    case "Roster": return bad ? { bg: "bg-minor", pose: "down" } : { bg: "bg-night", pose: "joy" };
    case "National Team": return { bg: "bg-day", pose: "joy" };
    default: return { bg: "bg-day", pose: bad ? "down" : n.tone === "epic" ? "joy" : "ready" };
  }
}

/** 갈림길마다 거는 그림 — 광고 제안에도 완장에도 절망한 얼굴이 떴다 (실제로 겪음) */
export function eventShot(key: string): Shot {
  switch (key) {
    case "FIRST_CALLUP": case "OVERSEAS_LOOK": return { bg: "bg-night", pose: "ready" };
    case "INJURY_RETURN": return { scene: "scene-injury" };
    case "CAPTAINCY": return { bg: "bg-locker", pose: "joy" };
    case "MENTORING": return { bg: "bg-locker", who: "mate-rookie" };
    case "ENDORSEMENT": return { scene: "scene-interview" };
    case "TURNING_POINT": case "SLUMP_TALK": return { scene: "scene-alone" };
    default: return { bg: "bg-gym", pose: "act" };
  }
}

/** 은퇴를 정하는 자리 — 누구든 어두운 라커룸에 혼자 앉아 있었다 (실제로 겪음) */
export function exitShot(why: RetireWhy, managerStyleId?: string): Shot {
  switch (why) {
    case "AGE": case "SELF": return { bg: "bg-day", pose: "ready" };
    case "ADVICE": return { bg: "bg-locker", who: managerArt(managerStyleId ?? "") };
    case "MINOR": return { bg: "bg-minor", pose: "down" };
    default: return { scene: "scene-alone" };
  }
}

/** 마지막 모습마다 거는 그림 (`farewell.ts`) — 집은 번 돈이 정한다 */
export function farewellShot(f: Pick<Farewell, "kind" | "body">, earned: number): Shot {
  switch (f.kind) {
    case "CHAMPION": return { scene: "scene-champion" };
    case "TITLE": return { scene: "scene-award" };
    case "HURT": return { scene: "scene-injury" };
    case "PRESS": return { scene: "scene-interview" };
    case "NO_KBO": return { bg: "bg-minor", pose: "down" };
    case "MINOR": return { bg: "bg-minor", pose: "ready" };
    case "RECORD": return { bg: "bg-day", pose: "joy" };
    case "AGELESS": return { bg: "bg-night", pose: "joy" };
    case "ONE_CLUB": return { bg: "bg-locker", pose: "ready" };
    case "HANDOVER": return { bg: "bg-locker", who: "mate-rookie" };
    case "FAMILY": return { bg: homeOf(earned).art, who: f.body.includes("아버지") ? "civ-father" : "civ-mother" };
    case "FANS": return { bg: "bg-day", pose: "joy" };
    case "FIELD": return { bg: "bg-night", pose: "ready" };
  }
}

/** 시즌 총평 머리에 거는 장면 — 우승 > 수상. 평범한 해에는 걸지 않는다 */
export function seasonShot(r: SeasonRecord): ArtName | null {
  if (r.champion) return "scene-champion";
  return r.level === "KBO" && r.awards.length > 0 ? "scene-award" : null;
}

/**
 * 그림에서 머리가 차지하는 높이 [꼭대기, 턱] (0 위 ~ 1 아래). 모자와 든 팔까지 센다.
 * 가로로 긴 칸에 걸 때 머리가 잘리지 않게 하는 기준이다.
 */
export const HEAD: Partial<Record<ArtName, readonly [number, number]>> = {
  "bye-heavy": [0.176, 0.386], "bye-mid": [0.222, 0.432], "bye-pit": [0.222, 0.432], "bye-slim": [0.233, 0.42],
  "face-mid-prime": [0.222, 0.409], "face-mid-rookie": [0.222, 0.432],
  "face-pit-prime": [0.222, 0.42], "face-pit-rookie": [0.222, 0.432],
  "face-slim-prime": [0.21, 0.375],
  "cut-hit": [0.125, 0.409], "cut-pitch": [0.205, 0.432],
  "scene-alone": [0.227, 0.489], "scene-army": [0.227, 0.432], "scene-award": [0.233, 0.455],
  "scene-champion": [0.153, 0.386], "scene-contract": [0.227, 0.455], "scene-draft": [0.227, 0.443],
  "scene-injury": [0.222, 0.432], "scene-interview": [0.222, 0.443], "scene-winter": [0.114, 0.318],
  "cut-hit-heavy": [0.155, 0.47],
  "scene-alone-heavy": [0.33, 0.535], "scene-army-heavy": [0.25, 0.41], "scene-award-heavy": [0.24, 0.43],
  "scene-champion-heavy": [0.19, 0.455], "scene-contract-heavy": [0.32, 0.51], "scene-draft-heavy": [0.25, 0.43],
  "scene-injury-heavy": [0.345, 0.63], "scene-interview-heavy": [0.315, 0.53], "scene-winter-heavy": [0.28, 0.45],
};

/** 화면 한 열의 최대 폭 — `.app-shell` */
export const COLUMN = 460;

/**
 * 장면에서 **꼭 보여야 하는 세로 범위** [위, 아래] (0~1).
 *
 * 예전에는 머리만 안 잘리게 맞췄다. 그랬더니 계약 그림에서 악수도 계약서도 잘려 나가
 * 웃는 얼굴만 남고, **무슨 장면인지 알 수 없었다** (실제로 겪음).
 * 얼굴이 아니라 "무슨 일이 벌어지는가"(악수 · 트로피 · 마이크 · 거수경례)가 들어와야 한다.
 */
export const FRAME: Partial<Record<ArtName, readonly [number, number]>> = {
  "scene-contract": [.19, .95], "scene-contract-heavy": [.29, .95],
  "scene-interview": [.19, .86], "scene-interview-heavy": [.28, .9],
  "scene-champion": [.13, .84], "scene-champion-heavy": [.16, .92],
  "scene-award": [.2, .8], "scene-award-heavy": [.22, .8],
  "scene-draft": [.19, .74], "scene-draft-heavy": [.22, .78],
  "scene-injury": [.19, .86], "scene-injury-heavy": [.33, .98],
  "scene-army": [.19, .86], "scene-army-heavy": [.22, .92],
  "scene-winter": [.09, .97], "scene-winter-heavy": [.25, .98],
  "scene-alone": [.19, .97], "scene-alone-heavy": [.3, .99],
  "bye-heavy": [.14, .76], "bye-mid": [.19, .82], "bye-pit": [.19, .84], "bye-slim": [.2, .8],
  "face-mid-prime": [.19, .8], "face-mid-rookie": [.19, .8], "face-pit-prime": [.19, .8], "face-pit-rookie": [.19, .8], "face-slim-prime": [.18, .72],
  "cut-hit": [.11, .98], "cut-pitch": [.17, .93], "cut-hit-heavy": [.13, .98],
};

/**
 * 장면을 가로 칸에 거는 법.
 *
 * 범위가 칸 높이에 딱 차도록 그림의 크기를 정한다. 칸보다 좁아지면 양옆은 같은 그림을
 * 흐리게 깔아 메운다. 칸이 좁아 그림이 폭에 먼저 닿으면 **칸이 낮아진다** — 어느 폭에서도
 * 범위 밖이 잘릴 뿐, 범위 안은 잘리지 않는다.
 */
export function sceneFit(name: ArtName, h: number) {
  const [w0, h0] = ART[name], [top, bottom] = FRAME[name] ?? [0.1, 0.9];
  /** 칸 폭 대비 높이의 한계 */
  const most = (bottom - top) * (h0 / w0);
  return { top, most, width: h / most, heightAt: (w: number) => Math.min(h, w * most) };
}
