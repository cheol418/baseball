/**
 * 부상의 **까닭** — 왜 다치는가 · 어쩌다 다쳤는가 · 언제 돌아오는가.
 *
 * "발목 인대 손상 때문에 나서지 못했습니다"만 뜨니 무엇이 부상을 부르는지, 어떻게 하면 줄어드는지
 * 게임 안에서 알 길이 없었다 (실제로 들은 말). 위험을 셈하는 식이 여기 하나뿐이고,
 * 엔진(`rollInjury`)도 화면도 같은 식을 본다 — 화면에 적힌 확률이 곧 실제 확률이다.
 */
import { abilityById } from "./ability";
import { getAb } from "./player";
import { RESOLVES } from "./resolve";
import { clamp, n50 } from "./rng";
import type { AbilityKey, Player } from "./types";

/** 부상 위험을 올리거나 내린 것 하나. `pts`는 확률을 몇 %p 움직였는가 */
export interface RiskFactor { label: string; pts: number }
export interface InjuryRisk { chance: number; factors: RiskFactor[] }

/** 한 시즌에 다칠 확률과 그 내역 */
export function injuryRisk(p: Player, resolveId?: string | null, perks: string[] = []): InjuryRisk {
  const factors: RiskFactor[] = [];
  const add = (label: string, d: number) => { if (Math.abs(d) >= 0.005) factors.push({ label, pts: Math.round(d * 100) }); };
  const dur = getAb(p.abilities, "durability" as AbilityKey);
  let c = clamp(0.30 - n50(dur) * 0.2, 0.04, 0.55);
  add(c > 0.30 ? `낮은 내구성 (${Math.round(dur)})` : `내구성 ${Math.round(dur)}`, c - 0.30);
  if (p.trait === "glass") { c += 0.14; add("특성 유리몸", 0.14); }
  if (p.trait === "ironman") { c -= 0.12; add("특성 철강왕", -0.12); }
  const age = (p.age >= 33 ? 0.08 : 0) + (p.age >= 36 ? 0.07 : 0);
  c += age;
  add(p.age >= 36 ? "만 36세 이상" : "만 33세 이상", age);
  const r = RESOLVES.find((x) => x.id === resolveId);
  if (r) { add(`각오 «${r.name}»`, c * (r.injury - 1)); c *= r.injury; }
  for (const id of perks) {
    const a = abilityById(id), m = a?.effect.injuryMul;
    if (a && m) { add(`특수능력 ${a.name}`, c * (m - 1)); c *= m; }
  }
  if (c > 0.72) add("더는 오르지 않습니다", 0.72 - c);
  return { chance: clamp(c, 0.02, 0.72), factors: factors.filter((f) => f.pts).sort((a, b) => b.pts - a.pts) };
}

/** 위험의 크기를 말로 — `adj`면 "높은 편"처럼 꾸미는 말로 돌려준다 */
export function riskWord(chance: number, adj = false): string {
  const i = chance < 0.15 ? 0 : chance < 0.3 ? 1 : chance < 0.45 ? 2 : 3;
  return (adj ? ["낮은", "보통인", "높은", "매우 높은"] : ["낮음", "보통", "높음", "매우 높음"])[i];
}

/** 그해 부상 이야기. 개막 때 정해지고 시즌 기록에 함께 남는다 */
export interface InjuryStory {
  /** 올해 새로 다친 것 — "발목 인대 손상" · "중간" */
  name: string | null;
  grade: string | null;
  /** 어쩌다 */
  how: string | null;
  /** 언제 — "7월" · "개막 전". 학생이거나 참고 뛰었으면 없다 */
  when: string | null;
  /** 위험을 키운 것들 */
  risks: string[];
  /** 그때 한 시즌에 다칠 확률 (%) */
  chance: number;
  /** 개막 전에 안고 온 것 — 한 문장. 없으면 null */
  before: string | null;
  /** 안고 온 것 때문에 빠지는 경기 수 */
  beforeGames: number;
}

type Say = { bat?: string[]; field?: string[]; catcher?: string[]; pitch: string[] };
/** 타자는 방망이와 발로, 수비수는 글러브로, 투수는 마운드에서 다친다 — 지명타자가 수비하다 다치지 않는다 */
const HOW: Record<string, Say> = {
  "햄스트링 부상": {
    bat: ["1루로 전력 질주하다 허벅지 뒤쪽이 올라왔습니다.", "베이스를 돌다 허벅지 뒤쪽을 움켜쥐고 멈춰 섰습니다."],
    field: ["타구를 쫓아 뛰다 허벅지 뒤쪽이 올라왔습니다."],
    pitch: ["1루 커버를 들어가다 허벅지 뒤쪽이 올라왔습니다."],
  },
  "옆구리 통증": {
    bat: ["방망이를 크게 돌리다 옆구리 근육을 다쳤습니다.", "헛스윙을 한 순간 옆구리에 통증이 왔습니다."],
    pitch: ["공을 놓는 순간 옆구리에 통증이 왔습니다.", "몸을 풀다 옆구리 근육을 다쳤습니다."],
  },
  "손목 염좌": {
    bat: ["몸쪽 공을 받아치다 손목이 꺾였습니다.", "슬라이딩하다 땅을 짚은 손목이 꺾였습니다."],
    field: ["타구를 향해 몸을 던지다 손목이 꺾였습니다."],
    pitch: ["정면으로 날아온 타구를 막다 손목이 꺾였습니다."],
  },
  "어깨 염증": {
    bat: ["스윙을 되풀이한 어깨에 염증이 생겼습니다."],
    field: ["송구가 쌓인 어깨에 염증이 생겼습니다."],
    pitch: ["투구가 쌓인 어깨에 염증이 생겼습니다."],
  },
  "무릎 통증": {
    bat: ["베이스를 돌다 무릎에 통증이 왔습니다.", "슬라이딩하다 무릎을 부딪혔습니다."],
    catcher: ["쪼그려 앉는 자세가 쌓여 무릎이 부어올랐습니다."],
    pitch: ["디딤발을 내딛다 무릎에 통증이 왔습니다."],
  },
  "피로 골절": {
    bat: ["쉬지 못하고 쌓인 피로로 발등 뼈에 금이 갔습니다.", "쉬지 못하고 쌓인 피로로 정강이뼈에 금이 갔습니다."],
    pitch: ["쉬지 못하고 쌓인 피로로 팔꿈치 뼈에 금이 갔습니다."],
  },
  "발목 인대 손상": {
    bat: ["1루 베이스를 밟다 발목이 돌아갔습니다.", "슬라이딩하다 발이 베이스에 걸렸습니다."],
    field: ["타구를 잡고 착지하다 발목이 돌아갔습니다."],
    pitch: ["번트 타구를 처리하다 발목이 돌아갔습니다."],
  },
  "허리 디스크": {
    bat: ["스윙할 때마다 울리던 허리가 버티지 못했습니다."],
    pitch: ["던질 때마다 울리던 허리가 버티지 못했습니다."],
  },
};
export const INJURY_NAMES = Object.keys(HOW);

const hash = (t: string) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h ^ (h >>> 13)) >>> 0; };

/** 어쩌다 다쳤는가. 난수를 쓰지 않는다 — 엔진의 주사위 순서가 바뀌면 같은 시드가 다른 커리어가 된다 */
export function howHurt(name: string, p: Player, year: number): string | null {
  const say = HOW[name];
  if (!say) return null;
  const pool = p.kind === "PITCHER" ? say.pitch
    : [...(say.bat ?? []), ...(p.position === "DH" ? [] : say.field ?? []), ...(p.position === "C" ? say.catcher ?? [] : [])];
  return pool[hash(`${p.name}${p.number}${year}${name}`) % pool.length];
}
