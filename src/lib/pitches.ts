import type { ArmSlot, Player } from "./types";

/**
 * 구종 — 투수가 던지는 공의 **이름**.
 *
 * 예전에는 "새 구종을 배울 것인가"라고 묻고 한 해 뒤에 "새 구종이 손에 붙었다"고만
 * 적었다. 무슨 공인지 말하지 않으니 1년을 기다린 결과가 로그 한 줄로 지나갔다.
 *
 * **이름일 뿐 성적에는 걸리지 않는다** — 기량은 구속·변화구·무브먼트가 이미 말한다.
 * 여기에 효과를 또 얹으면 같은 것을 두 번 세게 된다.
 *
 * 난수를 쓰지 않는다. `advance`의 난수 흐름에 끼면 같은 시드가 다른 커리어가 된다.
 * `GameState.seed`도 안 쓴다 — 액션마다 바뀌어 제안한 공과 익힌 공이 갈린다.
 */

/** 팔 각도마다 처음 쥐는 공과 나중에 배울 만한 공. 두 목록은 겹치지 않는다 */
const BY_SLOT: Record<ArmSlot, { base: string; first: string[]; later: string[] }> = {
  OVER: { base: "포심", first: ["커브", "슬라이더", "체인지업"], later: ["포크볼", "커터", "너클커브"] },
  THREE_QUARTER: { base: "포심", first: ["슬라이더", "체인지업", "커브"], later: ["스위퍼", "커터", "스플리터", "투심"] },
  SIDE: { base: "투심", first: ["슬라이더", "커브", "체인지업"], later: ["스위퍼", "싱커", "커터"] },
  UNDER: { base: "싱커", first: ["커브", "슬라이더", "체인지업"], later: ["스위퍼", "포심", "투심"] },
};

type Arm = Pick<Player, "name" | "number" | "talent" | "armSlot">;

/** 커리어 내내 변하지 않는 것으로만 만든 열쇠 */
function keyOf(p: Arm, salt: string): number {
  let h = 2166136261;
  for (const c of `${salt}|${p.name}|${p.number}|${p.talent}|${p.armSlot}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h ^ (h >>> 15)) >>> 0;
}

/** 프로에 들고 들어오는 공 세 가지 */
export function startPitches(p: Arm): string[] {
  const { base, first } = BY_SLOT[p.armSlot ?? "THREE_QUARTER"];
  const drop = keyOf(p, "first") % first.length;
  return [base, ...first.filter((_, i) => i !== drop)];
}

/** 이 투수가 다음에 배울 공 — **제안할 때와 익혔을 때가 같은 곳을 본다** */
export function nextPitch(p: Player): string {
  const { later } = BY_SLOT[p.armSlot ?? "THREE_QUARTER"];
  const left = later.filter((x) => !p.pitches?.includes(x));
  const pool = left.length ? left : later;
  return pool[keyOf(p, "next") % pool.length];
}
