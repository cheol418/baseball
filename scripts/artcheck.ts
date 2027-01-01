/**
 * 화면이 부를 수 있는 그림을 전부 열어 본다 — 없는 파일을 부르면 빈칸이 뜬다.
 * 체형 × 나이 × 자세, 장면, 통보 전 종류, 그리고 구단색 마스크까지.
 */
import fs from "node:fs";
import { atBat, onMound, figureOf, farewellOf, groundOf, homeOf, managerArt, mateArt, noticeShot, portraitOf, faceOf, eventShot, exitShot, farewellShot, FACE, FRAME, HEAD, COLUMN, sceneFit, bodyOfStyle, type ArtName, type Pose } from "../src/lib/art";
import { ART } from "../src/lib/artsize";
import { STYLES } from "../src/lib/player";
import type { Player } from "../src/lib/types";

let bad = 0, n = 0;
const used = new Set<string>();
const need = (name: ArtName, why: string) => {
  n++; used.add(name);
  const meta = ART[name];
  const miss = !meta ? "목록에 없음" : !fs.existsSync(`public/art/${name}.webp`) ? "파일 없음"
    : meta[2] && !fs.existsSync(`public/art/${name}.m.webp`) ? "마스크 없음" : null;
  if (miss) { bad++; console.log(`✗ ${name} — ${miss} (${why})`); }
};
const POSES: Pose[] = ["ready", "act", "joy", "down"];
for (const st of STYLES) for (let age = 17; age <= 45; age++) {
  const p = { kind: st.kind, styleId: st.id, age, abilities: {}, potential: {} } as unknown as Player;
  for (const pose of POSES) { need(figureOf(p, pose), `${st.name} ${age}세 ${pose}`); need(figureOf(p, pose, true), "홈런"); }
  const f = portraitOf(p); if (f) need(f, `${st.name} ${age}세 초상`);
  need(farewellOf(p), `${st.name} 은퇴`); need(faceOf(p), `${st.name} ${age}세 얼굴`);
  if (st.kind === "HITTER") { need(`${bodyOfStyle(st.id)}-rookie-stance` as ArtName, "생성"); }
}
for (const l of ["HS", "COLLEGE", "MINOR", "ARMY", "KBO", null] as const) for (const d of [true, false]) need(groundOf(l, d), `구장 ${l}`);
for (const e of [0, 80000, 500000]) need(homeOf(e).art, "집");
for (const m of ["youth", "veteran", "result", "defense", "stubborn", "?"]) need(managerArt(m), `감독 ${m}`);
for (const slot of ["rival", "star", "veteran", "peer", "rookie"]) for (const position of ["C", "SP", "CF"]) for (const age of [20, 27, 35])
  need(mateArt({ slot, position, player: { age } }), "동료");
// 통보 종류는 엔진 소스에서 그대로 읽는다 — 손으로 적으면 새 통보가 빠진다
const src = fs.readFileSync("src/lib/career.ts", "utf8");
const eyebrows = new Set([...src.matchAll(/eyebrow: (?:[^,\n]*\? )?"([^"]+)"(?: : "([^"]+)")?/g)].flatMap((m) => [m[1], m[2]].filter(Boolean)));
for (const eyebrow of eyebrows) for (const tone of ["good", "bad", "epic", "neutral"] as const) {
  const s = noticeShot({ eyebrow, tone, title: "" }, "youth");
  if ("scene" in s) need(s.scene, `통보 ${eyebrow}`); else { need(s.bg, `통보 ${eyebrow}`); if (s.who) need(s.who, `통보 ${eyebrow}`); }
}
// 갈림길도 엔진에서 읽는다
for (const [, key] of fs.readFileSync("src/lib/events.ts", "utf8").matchAll(/ key: "([A-Z_]+)", icon/g)) {
  const s = eventShot(key);
  if ("scene" in s) need(s.scene, `갈림길 ${key}`); else { need(s.bg, `갈림길 ${key}`); if (s.who) need(s.who, `갈림길 ${key}`); }
}
// 은퇴 — 갈래도 엔진에서 읽는다
const byeSrc = fs.readFileSync("src/lib/farewell.ts", "utf8");
const shots = [
  ...["SELF", "ADVICE", "AGE", "MINOR", "BUYOUT", "CUT", "BENCH"].map((w) => exitShot(w as never, "youth")),
  ...[...byeSrc.matchAll(/at\("([A-Z_]+)"/g)].flatMap(([, kind]) => [0, 80000, 500000].flatMap((e) =>
    ["아버지", "어머니"].map((body) => farewellShot({ kind: kind as never, body }, e)))),
];
for (const s of shots) { if (!s) { bad++; console.log("✗ 그림이 없는 은퇴 갈래"); } else if ("scene" in s) need(s.scene, "은퇴"); else { need(s.bg, "은퇴"); if (s.who) need(s.who, "은퇴"); } }
for (const k of Object.keys(FACE)) need(k as ArtName, "얼굴 자리");
// 화면 코드에 글자로 적힌 이름
for (const f of ["src/app/page.tsx", "src/app/hall/page.tsx", "src/app/players/page.tsx", "src/app/create/page.tsx", "src/app/play/page.tsx", "src/components/art.tsx", "src/components/clutch.tsx", "src/components/broadcast.tsx", "src/components/intro.tsx", "src/lib/art.ts"])
  for (const m of fs.readFileSync(f, "utf8").matchAll(/"((?:bg|scene|face|bye|cut|back|opp|civ|mgr|mate|hr|run|pit|slim|mid|heavy)-[a-z-]+[a-z])"/g)) {
    // "face-heavy"처럼 앞머리만 적은 것은 이름이 아니다
    if (!(m[1] in ART) && Object.keys(ART).some((k) => k.startsWith(`${m[1]}-`))) continue;
    need(m[1] as ArtName, f);
  }

/*
 * 가로 칸에 건 장면이 **무슨 장면인지 보이는가**. 머리만 안 잘리게 했더니
 * 계약 그림에서 악수와 계약서가 사라졌다 — 범위(`FRAME`)가 어느 폭에서도 다 들어오고,
 * 그 범위가 머리를 품고, 그림이 칸의 42%는 채워야 한다. 칸 높이는 화면 코드에서 읽는다.
 */
let cut = 0;
const cutLog = (m: string) => { cut++; if (cut < 9) console.log(`✗ ${m}`); };
const hung: { who: RegExp; h: number; max?: number }[] = [{ who: /^cut/, h: 390 }];
for (const f of ["src/app/play/page.tsx", "src/app/hall/page.tsx", "src/app/create/page.tsx", "src/components/broadcast.tsx"]) {
  const code = fs.readFileSync(f, "utf8");
  for (const { index } of code.matchAll(/<(?:Shot)?Banner /g)) {
    const tag = code.slice(index, index + 420), h = tag.match(/ h=\{(?:[^}]*\? )?(\d+)(?: : (\d+))?\}/);
    const name = tag.match(/^<Banner scene="([a-z-]+)"/)?.[1];
    // 이름이 글자로 없으면 거기 올 수 있는 것을 전부 본다
    const who = name ? new RegExp(`^${name}(-heavy)?$`) : /^<ShotBanner shot=\{shot\}/.test(tag) ? /^(bye|scene-(champion|award|injury|interview))/ : /^<ShotBanner/.test(tag) ? /^scene/ : /^<Banner scene=\{farewell/.test(tag) ? /^bye/
      : /^<Banner scene=\{season/.test(tag) ? /^scene-(champion|award)/ : /^<Banner scene=\{step/.test(tag) ? /^scene-champion/ : /^<Banner \{\.\.\.\(face/.test(tag) ? /^face/ : null;
    if (who && h) for (const v of [h[1], h[2]]) if (v) hung.push({ who, h: +v, max: /^<ShotBanner shot=\{(event|notice)/.test(tag) ? 420 : undefined });
  }
}
for (const name of Object.keys(ART).filter((k) => /^(scene|bye|face|cut)-/.test(k)) as ArtName[]) {
  const head = HEAD[name], fr = FRAME[name];
  if (!head || !fr) { cutLog(`${name} — 머리·범위를 재지 않았다 (art.ts HEAD · FRAME)`); continue; }
  if (fr[0] > head[0] - 0.01 || fr[1] < head[1] + 0.2) cutLog(`${name} — 범위 ${fr}가 머리 ${head}와 그 아래 몸을 품지 않는다`);
  for (let w = 280; w <= COLUMN; w += 5) for (const { h, max } of hung.filter((x) => x.who.test(name))) {
    // 통보·갈림길 창은 420px이 끝이다
    if (max && w > max) continue;
    const f = sceneFit(name, h), box = f.heightAt(w), wide = Math.min(w, f.width), tall = wide * ART[name][1] / ART[name][0];
    if ((fr[1] - fr[0]) * tall > box + 0.5) cutLog(`${name} ${w}×${h} 범위가 칸을 넘는다`);
    if ((1 - fr[0]) * tall < box - 0.5) cutLog(`${name} ${w}×${h} 아래가 빈다`);
    if (wide < w * 0.42) cutLog(`${name} ${w}×${h} 그림이 칸의 ${Math.round(wide / w * 100)}%뿐이다`);
    if (box < 180) cutLog(`${name} ${w}×${h} 칸이 ${box.toFixed(0)}px로 납작하다`);
  }
}
console.log(`장면을 거는 자리 ${hung.length}곳`);
bad += cut;
console.log(`장면이 다 안 보이는 칸 ${cut}`);

// 홈런 더비의 타석
for (const b of ["mid", "heavy"] as const) for (const k of ["ready", "load", "hit", "finish"] as const) need(atBat(b, k), "홈런 더비");
for (const slot of ["OVER", "THREE_QUARTER", "SIDE", "UNDER"] as const) for (const k of ["set", "kick", "cock", "release", "follow"] as const) need(onMound(slot, k), `투구 ${slot} ${k}`);
const idle = Object.keys(ART).filter((k) => !used.has(k));
console.log(`통보 ${eyebrows.size}종 · 확인 ${n}회 · 쓰이는 그림 ${used.size}/${Object.keys(ART).length} · 빠진 그림 ${bad}`);
if (idle.length) console.log(`아직 안 쓰는 그림: ${idle.join(", ")}`);
process.exit(bad ? 1 : 0);
