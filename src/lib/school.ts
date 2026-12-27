import { clamp } from "./rng";
import type { LevelTag } from "./types";

/**
 * 출신 학교.
 *
 * 이름만 받아놓고 아무것도 하지 않으면 입력받는 의미가 없다.
 * 그래서 **이름에서 전력을 뽑아낸다** — 같은 이름은 언제나 같은 전력이라
 * "그 학교로 다시 시작"이 가능하다.
 *
 * 전력이 높으면 전국대회 성적이 좋지만 **주전 경쟁이 치열하다.**
 * 약팀에서 혼자 다 하느냐, 강팀에서 자리를 다투느냐의 맞바꿈이다.
 */
export interface School {
  name: string;
  /** 팀 전력 0~100 (평범한 학교가 55 안팎) */
  power: number;
  /** 실제 야구 명문 */
  elite: boolean;
  /** 화면에 보여줄 한 줄 */
  note: string;
}

/**
 * 실제로 프로 선수를 많이 배출한 학교들.
 * 이름을 그대로 적으면 알아본다 — 숨겨둔 재미.
 */
const ELITE_HS: Record<string, number> = {
  덕수고: 92, 경남고: 91, 광주일고: 90, 북일고: 89, 천안북일고: 89,
  경북고: 88, 부산고: 88, 충암고: 87, 휘문고: 87, 장충고: 86,
  신일고: 86, 대구고: 85, 동산고: 85, 군산상고: 85, 마산용마고: 84,
  유신고: 84, 야탑고: 83, 세광고: 83, 개성고: 83, 진흥고: 82,
  서울고: 82, 인천고: 82, 청주고: 81, 공주고: 81, 전주고: 81,
  성남고: 80, 배재고: 80, 제물포고: 80, 강릉고: 79, 원주고: 79,
  동성고: 79, 광주동성고: 79, 상원고: 85, 대전고: 80, 순천효천고: 78,
};

/**
 * 대학 — 진학할 때 셋 중 하나를 고른다. 이름은 전부 지어낸 것이다.
 *
 * 예전에는 고를 자리가 없어 **고교 이름으로 대학 전력을 뽑았다** — 덕수고(92) 출신이
 * 대학에선 해시로 73이 됐다. 게다가 대학생은 기량이 올라 강팀에 가도 거의 매 경기
 * 나가서 대가가 없었다. 셋의 값은 `scripts/college.ts`가 지킨다.
 */
export type CollegeTier = "STRONG" | "MID" | "WEAK";
export interface College {
  name: string;
  tier: CollegeTier;
  power: number;
  /** 실전을 얼마나 맡기는가 — 성장에 곱한다 */
  dev: number;
}
const COLLEGE_DEV: Record<CollegeTier, number> = { STRONG: 0.91, MID: 1, WEAK: 1.08 };
const college = (tier: CollegeTier, name: string, power: number): College => ({ tier, name, power, dev: COLLEGE_DEV[tier] });
export const COLLEGES: Record<CollegeTier, College[]> = {
  STRONG: [college("STRONG", "한강대", 86), college("STRONG", "태백대", 84), college("STRONG", "백두대", 85)],
  MID: [college("MID", "해솔대", 58), college("MID", "은하대", 60), college("MID", "남산대", 59)],
  WEAK: [college("WEAK", "솔뫼대", 40), college("WEAK", "강변대", 42), college("WEAK", "산들대", 41)],
};
export const collegeByName = (name?: string): College | undefined =>
  Object.values(COLLEGES).flat().find((c) => c.name === name);

/** 나를 부르는 세 학교 — 같은 선수에게는 언제나 같은 셋이다 (난수를 쓰지 않는다) */
export function collegeOffers(key: string): College[] {
  const at = Math.floor(hashPower(key, 0, 3));
  return (["STRONG", "MID", "WEAK"] as const).map((t, i) => COLLEGES[t][(at + i) % 3]);
}

/**
 * 대학은 무대 수준이 고교보다 13 높다(`FIELD_LEVEL` 60 ↔ 47).
 * 그만큼 빼고 재야 "강팀일수록 자리 얻기 어렵다"가 대학에서도 성립한다.
 */
export const collegeShare = (power: number, ovr: number) => playingShare(power, ovr - 13);

/** 이름에서 전력을 뽑는다 — 같은 이름이면 언제나 같은 값 */
function hashPower(name: string, lo: number, hi: number): number {
  let h = 2166136261;
  for (const ch of name) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return lo + (h % 1000) / 1000 * (hi - lo);
}

/** 입력한 이름에서 공백·'야구부' 같은 군더더기를 뗀다 */
const normalize = (raw: string) =>
  raw.trim().replace(/\s+/g, "").replace(/(야구부|학교)$/, "");

export function schoolOf(raw: string, level: LevelTag = "HS"): School {
  const name = normalize(raw);
  const fallback = level === "COLLEGE" ? "OO대학교" : "OO고등학교";

  if (!name) {
    return { name: fallback, power: 55, elite: false, note: "평범한 학교" };
  }

  const picked = level === "COLLEGE" ? collegeByName(name) : undefined;
  if (picked) {
    return { name, power: picked.power, elite: false, note: picked.tier === "STRONG" ? "대학 최강" : picked.tier === "MID" ? "해볼 만한 전력" : "야구부가 작다" };
  }

  const elitePower = level === "COLLEGE" ? undefined : ELITE_HS[name];
  if (elitePower !== undefined) {
    return {
      name,
      power: elitePower,
      elite: true,
      note: elitePower >= 88 ? "전국 최강 — 프로 지명자를 매년 배출한다"
        : elitePower >= 84 ? "전통의 강호 — 4강은 기본이다"
          : "이름난 야구 명문",
    };
  }

  const power = Math.round(hashPower(name, 38, 74));
  return {
    name,
    power,
    elite: false,
    note: power >= 68 ? "지역 강호"
      : power >= 58 ? "해볼 만한 전력"
        : power >= 48 ? "평범한 학교" : "야구부가 작다",
  };
}

/**
 * 그 학교에서 얼마나 나갈 수 있는가 (0.3~1).
 * 강팀일수록 주전 자리를 얻기 어렵다 — 명문고의 대가다.
 */
export function playingShare(schoolPower: number, ovr: number): number {
  return clamp(0.62 + (ovr - schoolPower * 0.58) * 0.03, 0.45, 1);
}
