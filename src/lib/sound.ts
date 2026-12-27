"use client";

/**
 * 소리 — 배경음악과 효과음의 단일 소스.
 *
 * 음원은 전부 `scripts/sound.mjs`가 굽는다(남의 음원 없음). 화면은 이름만 부른다.
 *
 * - 브라우저는 **첫 터치 전에는 소리를 못 낸다.** 그때 부른 효과음은 버린다 —
 *   모아 두었다 한꺼번에 터뜨리면 엉뚱한 자리에서 함성이 난다. 배경음악은 이름만 기억했다가 켠다
 * - 화면을 끄거나 다른 앱으로 가면 멈춘다
 * - 듣고 있던 음악 앱을 끊지 않고, 아이폰의 무음 스위치도 따른다(`audioSession`)
 */
import { useEffect, useSyncExternalStore } from "react";
import { BGM, LOOP_PAD, SFX, type BgmName, type SfxName } from "./soundlist";

const KEY = "slb:sound";
/** 크기(0~1)는 끄고 켜는 것과 따로 둔다 — 다시 켰을 때 듣던 크기로 돌아온다 */
export interface SoundPref { bgm: boolean; sfx: boolean; bgmVol: number; sfxVol: number }
const DEFAULT: SoundPref = { bgm: true, sfx: true, bgmVol: 1, sfxVol: 1 };
const vol = (v: unknown) => (typeof v === "number" && v > 0 && v <= 1 ? v : 1);

/* ── 설정 ── */
const listeners = new Set<() => void>();
let raw: string | null = null, pref: SoundPref = DEFAULT;
function read(): SoundPref {
  let now: string | null = null;
  try { now = localStorage.getItem(KEY); } catch { /* 저장소가 막힌 자리 — 켠 채로 둔다 */ return pref; }
  if (now !== raw) {
    raw = now;
    try { const v = JSON.parse(now ?? "null"); pref = v && typeof v === "object" ? { bgm: v.bgm !== false, sfx: v.sfx !== false, bgmVol: vol(v.bgmVol), sfxVol: vol(v.sfxVol) } : DEFAULT; } catch { pref = DEFAULT; }
  }
  return pref;
}
export function setSound(next: SoundPref) {
  pref = next;
  try { raw = JSON.stringify(next); localStorage.setItem(KEY, raw); } catch { /* 이번 판에만 남는다 */ }
  listeners.forEach((l) => l());
  level();
  // 다 꺼 둔 채로 켰으면 아직 깨어 있지 않다
  wake(); settle();
}
const subscribe = (cb: () => void) => {
  const other = (e: StorageEvent) => { if (e.key === KEY) { cb(); settle(); } };
  listeners.add(cb); window.addEventListener("storage", other);
  return () => { listeners.delete(cb); window.removeEventListener("storage", other); };
};
export const useSound = () => useSyncExternalStore(subscribe, read, () => DEFAULT);
/** 막대를 민다. 0까지 내리면 끈 것이고, 크기는 내리기 전 값을 남긴다 */
export function setVolume(key: "bgm" | "sfx", v: number) {
  const now = read();
  setSound(v > 0 ? { ...now, [key]: true, [`${key}Vol`]: Math.min(1, v) } : { ...now, [key]: false });
}

/* ── 기계 ── */
/** 효과음은 자리마다 크기가 다르다 — 누르는 소리가 함성만큼 크면 귀가 아프다 */
const LEVEL: Record<SfxName, number> = {
  tap: 0.16, ok: 0.3, page: 0.16, crack: 0.75, homer: 0.95, dull: 0.55, mitt: 0.7, cheer: 0.5, roar: 0.62, groan: 0.42,
  good: 0.42, bad: 0.42, epic: 0.6, sign: 0.4, stamp: 0.7, shutter: 0.34,
};
const MUSIC = 0.42;
/** 귀는 크기를 비율로 듣는다 — 그대로 곱하면 막대의 아래쪽 절반이 다 비슷하게 들린다 */
const curve = (v: number) => v * v;
const musicLevel = () => MUSIC * curve(read().bgmVol);
function level() {
  if (!ctx || !music || !effects) return;
  const t = ctx.currentTime;
  music.gain.cancelScheduledValues(t); music.gain.setTargetAtTime(musicLevel(), t, 0.03);
  effects.gain.setTargetAtTime(curve(read().sfxVol), t, 0.03);
}
let ctx: AudioContext | null = null, music: GainNode | null = null, effects: GainNode | null = null;
const cache = new Map<string, Promise<AudioBuffer | null>>();
let playing: { name: BgmName; src: AudioBufferSourceNode; gain: GainNode } | null = null;
let turn = 0;

function load(name: string) {
  let p = cache.get(name);
  if (!p) {
    p = fetch(`/sound/${name}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((b) => ctx!.decodeAudioData(b))
      // 못 받았으면 다음에 다시 받는다 — 소리가 없다고 게임이 서지는 않는다
      .catch(() => { cache.delete(name); return null; });
    cache.set(name, p);
  }
  return p;
}
const live = () => !!ctx && ctx.state === "running" && !document.hidden;

/** 광고가 떠 있는 동안 — 광고 소리와 게임 소리가 겹치지 않게 재운다. 이때는 눌러도 깨지 않는다 */
let held = false;
export function holdSound(on: boolean) {
  held = on;
  if (!ctx) return;
  if (on) void ctx.suspend(); else if (!document.hidden) wake();
}

/** 첫 터치에 깨운다. 전화가 오거나 하면 다시 잠기므로 누를 때마다 확인한다 */
function wake() {
  const { bgm, sfx } = read();
  if (held || (!bgm && !sfx)) return;
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return;
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "ambient";
    ctx = new C();
    music = ctx.createGain(); music.gain.value = musicLevel(); music.connect(ctx.destination);
    effects = ctx.createGain(); effects.gain.value = curve(read().sfxVol); effects.connect(ctx.destination);
    SFX.forEach((n) => void load(n));
  }
  if (ctx.state !== "running") void ctx.resume().then(settle, () => {}); else settle();
}

/* ── 배경음악 ── */
/** 지금 걸어 달라는 곡들. 무게가 큰 쪽이, 같으면 나중 것이 이긴다 */
const asks: { name: BgmName; weight: number }[] = [];
let want: BgmName | null = null;
function settle() {
  // 화면이 바뀌는 사이 잠깐 비어도 듣던 곡을 이어 간다
  const top = asks.reduce<(typeof asks)[number] | null>((a, x) => (!a || x.weight >= a.weight ? x : a), null);
  if (top) want = top.name;
  const on = read().bgm ? want : null;
  if (!ctx || !music || (playing?.name ?? null) === on) return;
  const id = ++turn;
  const fade = (g: GainNode, to: number, sec: number) => { const t = ctx!.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(to, t + sec); };
  const stop = () => { if (!playing) return; const { src, gain } = playing; playing = null; fade(gain, 0, 0.7); src.stop(ctx!.currentTime + 0.8); src.onended = () => { src.disconnect(); gain.disconnect(); }; };
  if (!on) { stop(); return; }
  void load(`bgm-${on}`).then((buf) => {
    // 받는 사이 다른 곡으로 넘어갔으면 버린다
    if (!buf || id !== turn || !ctx || !music) return;
    stop();
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buf; src.loop = true; src.loopStart = LOOP_PAD; src.loopEnd = LOOP_PAD + BGM[on];
    gain.gain.value = 0; src.connect(gain).connect(music); src.start(0, LOOP_PAD); playing = { name: on, src, gain }; fade(gain, 1, 1);
    // 풀어 놓은 곡은 10MB가 넘는다 — 지금 곡만 들고 있는다
    for (const k of cache.keys()) if (k.startsWith("bgm-") && k !== `bgm-${on}`) cache.delete(k);
  });
}
/** 이 화면이 떠 있는 동안 이 곡을 건다. `weight`가 크면 바깥 화면의 곡을 덮는다 */
export function useBgm(name: BgmName | null, weight = 0) {
  useEffect(() => {
    if (!name) return;
    const ask = { name, weight };
    asks.push(ask); settle();
    // 곧바로 다음 곡이 걸릴 때가 많다 — 한 박자 뒤에 정리해야 앞 곡이 끊겼다 이어지지 않는다
    return () => { asks.splice(asks.indexOf(ask), 1); setTimeout(settle, 0); };
  }, [name, weight]);
}

/* ── 효과음 ── */
const last = new Map<SfxName, number>();
export function sfx(name: SfxName, delay = 0) {
  if (!read().sfx || !live()) return;
  void load(name).then((buf) => {
    if (!buf || !ctx || !effects || !live()) return;
    const t = ctx.currentTime;
    // 같은 소리가 겹치면 뭉개진다
    if (t + delay - (last.get(name) ?? -1) < 0.05) return;
    last.set(name, t + delay);
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf; g.gain.value = LEVEL[name];
    src.connect(g).connect(effects); src.start(t + delay);
    // 팡파르와 함성 밑에서는 음악이 물러선다
    if (music && (name === "epic" || name === "roar")) {
      const m = music.gain, at = t + delay, full = musicLevel();
      m.cancelScheduledValues(t); m.setValueAtTime(m.value, t); m.linearRampToValueAtTime(full * 0.4, at + 0.15); m.setValueAtTime(full * 0.4, at + buf.duration * 0.6); m.linearRampToValueAtTime(full, at + buf.duration * 0.6 + 1.2);
    }
  });
}

/** 한 장면에 한 번. 탭을 오가며 다시 그려져도 두 번 울리지 않는다 */
const heard = new Set<string>();
export function useSfxOnce(key: string | null, cues: () => [SfxName, number?][]) {
  useEffect(() => {
    if (!key || heard.has(key)) return;
    heard.add(key);
    for (const [n, d] of cues()) sfx(n, d);
    // `cues`는 그릴 때마다 새 함수다 — 열쇠가 같으면 같은 장면이다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

/** 앱 전체에 한 번 건다 — 첫 터치에 깨우고, 누르는 소리를 낸다 */
export function startSound() {
  const press = () => wake();
  const click = (e: MouseEvent) => {
    wake();
    const el = (e.target as Element | null)?.closest?.("button, a, summary");
    if (!el || (el as HTMLButtonElement).disabled) return;
    const own = el.getAttribute("data-sfx");
    if (own !== "none") sfx((own as SfxName) ?? (el.matches(".btn-primary, .menu-key") ? "ok" : "tap"));
  };
  const hide = () => { if (!ctx) return; if (document.hidden || held) void ctx.suspend(); else { const { bgm, sfx: s } = read(); if (bgm || s) void ctx.resume().then(settle, () => {}); } };
  // 누르는 순간에 깨워야 떼는 순간의 첫 소리가 난다
  window.addEventListener("pointerdown", press, true); window.addEventListener("keydown", press, true);
  window.addEventListener("click", click, true); document.addEventListener("visibilitychange", hide);
  return () => { window.removeEventListener("pointerdown", press, true); window.removeEventListener("keydown", press, true); window.removeEventListener("click", click, true); document.removeEventListener("visibilitychange", hide); };
}
/** 검사용 — 지금 무엇이 울리는가 */
export const soundNow = () => ({ state: ctx?.state ?? "none", bgm: playing?.name ?? null, want });
