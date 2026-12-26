/** `scripts/sound.mjs`가 만든다 — 손대지 않는다 */
export const LOOP_PAD = 0.1;
/** 도돌이 한 바퀴의 길이(초) */
export const BGM = {
  title: 41.73914,
  lounge: 46.82927,
  game: 32.54238,
  stage: 29.09091,
  clutch: 25.26315,
  farewell: 41.14286
} as const;
export const SFX = ["tap","ok","page","crack","homer","dull","mitt","cheer","roar","groan","good","bad","epic","sign","stamp","shutter"] as const;
export type BgmName = keyof typeof BGM;
export type SfxName = (typeof SFX)[number];
