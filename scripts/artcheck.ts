/**
 * 화면이 부를 수 있는 그림을 전부 열어 본다 — 없는 파일을 부르면 빈칸이 뜬다.
 * 체형 × 나이 × 자세, 장면, 통보 전 종류, 그리고 구단색 마스크까지.
 */
import fs from "node:fs";
import { figureOf, farewellOf, groundOf, homeOf, managerArt, mateArt, noticeShot, portraitOf, faceOf, eventShot, FACE, HEAD, COLUMN, sceneFit, bodyOfStyle, type ArtName, type Pose } from "../src/lib/art";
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
for (const k of Object.keys(FACE)) need(k as ArtName, "얼굴 자리");
// 화면 코드에 글자로 적힌 이름
for (const f of ["src/app/page.tsx", "src/app/hall/page.tsx", "src/app/players/page.tsx", "src/app/create/page.tsx", "src/app/play/page.tsx", "src/components/art.tsx", "src/components/clutch.tsx", "src/components/broadcast.tsx", "src/components/intro.tsx", "src/lib/art.ts"])
  for (const m of fs.readFileSync(f, "utf8").matchAll(/"((?:bg|scene|face|bye|cut|back|opp|civ|mgr|mate|hr|run|pit|slim|mid|heavy)-[a-z-]+[a-z])"/g)) {
    // "face-heavy"처럼 앞머리만 적은 것은 이름이 아니다
    if (!(m[1] in ART) && Object.keys(ART).some((k) => k.startsWith(`${m[1]}-`))) continue;
    need(m[1] as ArtName, f);
  }

/*
 * 가로 칸에 건 장면의 머리가 잘리는가. 폭마다 잘리는 곳이 달라 한 폭으로는 못 본다
 * (390px에서 멀쩡하던 인터뷰가 460px에서 모자를 잃었다).
 */
let cut = 0;
for (const name of Object.keys(ART).filter((k) => /^(scene|bye|face|cut)-/.test(k)) as ArtName[]) {
  const head = HEAD[name];
  if (!head) { cut++; console.log(`✗ ${name} — 머리 자리를 재지 않았다 (art.ts HEAD)`); continue; }
  const H0 = ART[name][1] / ART[name][0];
  for (let w = 280; w <= COLUMN; w += 5) for (const h of [120, 150, 190, 240, 300]) for (const text of [false, true]) {
    const f = sceneFit(name, h, text);
    const up = Math.min(0, -f.up * w + f.room), box = f.heightAt(w);
    const top = head[0] * H0 * w + up, chin = head[1] * H0 * w + up;
    if (top < 0 || chin > box - (text ? 30 : 0) || H0 * w + up < box) { cut++; if (cut < 6) console.log(`✗ ${name} ${w}×${h} 머리 ${top.toFixed(0)}~${chin.toFixed(0)} / 칸 ${box.toFixed(0)}`); }
  }
}
bad += cut;
console.log(`머리가 잘리는 칸 ${cut}`);

const idle = Object.keys(ART).filter((k) => !used.has(k));
console.log(`통보 ${eyebrows.size}종 · 확인 ${n}회 · 쓰이는 그림 ${used.size}/${Object.keys(ART).length} · 빠진 그림 ${bad}`);
if (idle.length) console.log(`아직 안 쓰는 그림: ${idle.join(", ")}`);
process.exit(bad ? 1 : 0);
