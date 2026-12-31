/**
 * 승부처의 **장면 · 버튼 · 결과**가 같은 주자와 아웃을 말하는가.
 * 주자가 없는데 병살을 노리거나, 만루가 아닌데 밀어내기로 이기면 안 된다.
 * 고교·대학은 그해 **실제로 치른 경기**여야 하고 승패도 맞아야 한다.
 * 코드의 판정 함수를 부르지 않고 화면 글자만 읽는다 — 주자도 카드에 그려 주는 말("1사 1·2루")에서 읽는다.
 */
import { RNG } from "../src/lib/rng";
import { rollCandidate } from "../src/lib/player";
import { newGame } from "../src/lib/career";
import { situationOf, situationText, type Clutch, type ClutchResult } from "../src/lib/clutch";
import { autoPlay } from "./autoplay";

const bad = new Map<string, number>();
const add = (k: string) => bad.set(k, (bad.get(k) ?? 0) + 1);
let n = 0, am = 0;
const amScenes = new Set<string>();

function look(c: Clutch, r?: ClutchResult) {
  n++;
  const t = `${c.eyebrow} ${c.title} ${c.body}`;
  const shown = situationText(situationOf(c));
  const loaded = shown.includes("만루"), two = shown.includes("2사"), empty = shown.includes("주자 없음");
  const on = loaded ? 3 : (shown.split(" ")[1].match(/[123]/g) ?? []).length, first = loaded || / 1/.test(shown), third = loaded || /3루/.test(shown);
  // 카드에 그린 주자가 장면의 말과 다르면 안 된다
  const said = t.match(/([12])사 /)?.[1] ?? (/무사 [123만]/.test(t) ? "무" : null);
  if (said && !shown.startsWith(said)) add(`아웃 ${shown}: ${c.eyebrow}`);
  if (t.includes("만루") !== loaded) add(`만루 ${shown}: ${c.eyebrow}`);
  if (/주자 없음|9회말 선두타자|퍼펙트|첫 타석|첫 등판|출루하면/.test(t) && !empty) add(`없어야 할 주자 ${shown}: ${c.eyebrow}`);
  if (/주자가|주자를|득점권|연달아 나갔/.test(t) && empty && !/출루하면|내가 동점 주자가/.test(t)) add(`있어야 할 주자 ${shown}: ${c.eyebrow}`);
  for (const m of t.matchAll(/([12])·([23])루/g)) if (!loaded && !shown.includes(m[0])) add(`자리 ${shown}: ${c.eyebrow}`);
  const outs = (r?.pool ?? []).map((o) => `${o.title} ${o.body}`);
  for (const [kind, list] of [["버튼", c.options.map((o) => `${o.label} ${o.desc}`)], ["결과", outs]] as const) {
    for (const x of list) {
      if (!loaded && /만루|밀어내기|주자 셋|넉 점/.test(x)) add(`만루가 아닌데 ${kind}: ${c.eyebrow} → ${x}`);
      if (empty && /병살|주자를|주자들|주자 셋|3루 주자|싹쓸이|적시|역전/.test(x)) add(`주자가 없는데 ${kind}: ${c.eyebrow} → ${x}`);
      if (!first && /병살/.test(x)) add(`1루가 비었는데 ${kind}: ${c.eyebrow} → ${x}`);
      if (!third && /희생플라이|3루 주자/.test(x)) add(`3루가 비었는데 ${kind}: ${c.eyebrow} → ${x}`);
      if (on === 1 && /주자들/.test(x)) add(`주자가 하나인데 ${kind}: ${c.eyebrow} → ${x}`);
      if (two && /병살|희생플라이/.test(x)) add(`2사인데 ${kind}: ${c.eyebrow} → ${x}`);
      // 동점 9회말의 마운드는 한 점이면 끝난다 — 맞은 쪽의 "끝내기"는 맞는 말이다
      if (!c.walkoff && !(kind === "결과" && /동점 9회말/.test(c.eyebrow)) && /끝내기/.test(x)) add(`끝낼 수 없는데 ${kind}: ${c.eyebrow} → ${x}`);
    }
  }
  for (const o of r?.pool ?? []) {
    const rbi = o.stat.rbi ?? 0;
    if (/만루홈런/.test(o.title) !== (rbi === 4)) add(`만루홈런과 타점 ${rbi}: ${o.title}`);
    if (/솔로/.test(o.title) && rbi !== 1) add(`솔로인데 타점 ${rbi}`);
    // 장면이 말한 점수 차 (단추에 가려진 문장은 카드 글자에서 그대로 읽는다)
    const gm = t.match(/(\d+|한|두) ?점 차/)?.[1], gap = gm ? (gm === "한" ? 1 : gm === "두" ? 2 : +gm) : 0;
    if (gap && c.teamWon !== false && rbi && rbi <= gap && /결승|역전|끝내기|이겼/.test(`${o.title} ${o.body}`)) add(`${gap}점 차에 ${rbi}타점인데: ${o.title}`);
    if (gap && (o.stat.er ?? 0) > 0 && o.stat.er! <= gap && /역전/.test(o.title)) add(`${gap}점 차에 ${o.stat.er}실점인데: ${o.title}`);
    if (o.stat.hr && rbi !== on + 1) add(`${shown} 홈런에 타점 ${rbi}: ${o.title}`);
    if (!o.stat.hr && rbi > on) add(`${shown} 주자보다 많은 타점 ${rbi}: ${o.title}`);
    if (o.stat.hrAllowed && on && o.stat.er !== on + 1) add(`${shown} 피홈런에 자책 ${o.stat.er}`);
    if (loaded && o.stat.bb && !(o.stat.rbi || o.stat.er)) add(`만루 볼넷에 점수가 없다: ${o.title}`);
  }
}

for (let i = 0; i < 160; i++) {
  const pit = i % 2 === 1;
  const p = rollCandidate({
    name: "표본", number: 1, kind: pit ? "PITCHER" : "HITTER", position: pit ? (i % 4 === 1 ? "SP" : "CP") : "CF",
    bats: "R", throws: "R", styleId: pit ? "power_p" : "slugger", armSlot: pit ? "OVER" : undefined,
  }, new RNG(4100 + i * 11));
  const seen = new Set<string>();
  autoPlay(newGame(p, "INC", i * 41), {
    college: i % 3 === 0, clutchPick: (i >> 1) % 4,
    onStep: (g) => {
      const one = (key: string, c?: Clutch | null, r?: ClutchResult | null) => {
        if (!c || !r || seen.has(key)) return;
        seen.add(key); look(c, r);
      };
      for (const m of g.monthLines ?? []) one(`${g.year}${m.key}`, m.clutchSituation, m.clutch);
      one(`${g.year}as`, g.allStarGame?.clutchSituation, g.allStarGame?.clutch);
      one(`${g.year}ps`, g.postseason?.clutchSituation, g.postseason?.clutch);
      const ps = g.postseason;
      if (ps?.clutchSituation) {
        const t = ps.clutchSituation.eyebrow, last = ps.rounds[ps.rounds.length - 1];
        const [w, l] = (last.score.match(/\d+/g) ?? []).map(Number);
        if (/7차전/.test(t) && !(last.name === "한국시리즈" && w + l === 7)) add(`없던 7차전: ${last.name} ${last.score}`);
        if (/2패 뒤/.test(t) && l < 2) add(`없던 2패: ${last.name} ${last.score}`);
        if (/길어진/.test(t) && w + l < 5) add(`짧은 시리즈: ${last.score}`);
      }
      for (const x of g.intlResults) for (const gm of x.games) {
        const [my, opp] = gm.score.split("-").map(Number);
        const q = gm.line as { rbi?: number; r?: number; er?: number };
        if (Math.max(q.rbi ?? 0, q.r ?? 0) > my || (q.er ?? 0) > opp || (my > opp) !== gm.won) add(`점수와 기록: ${gm.score} 타점 ${q.rbi} 자책 ${q.er}`);
      }
      if (g.intlResults.filter((x) => x.exempted).length > 1) add("병역 면제를 두 번");
      for (const x of g.intlResults) one(`${x.year}${x.tournamentId}`, x.clutchSituation, x.clutch);
      g.seasons.forEach((rec) => {
        const c = rec.clutchSituation, k = `am${rec.year}`;
        if (!c || !rec.clutch || !rec.tournaments || seen.has(k)) return;
        am++; amScenes.add(c.eyebrow);
        const t = `${c.eyebrow} ${c.title} ${c.body}`;
        const names = rec.tournaments.flatMap((x) => x.rounds.map((q) => q.name));
        if (/결승/.test(t) && !/준결승/.test(t) && !names.includes("결승")) add(`못 간 결승: ${c.eyebrow}`);
        if (/준결승/.test(t) && !names.includes("4강")) add(`못 간 준결승: ${c.eyebrow}`);
        if (/전국대회 8강/.test(t) && !names.includes("8강")) add(`못 간 8강: ${c.eyebrow}`);
        one(k, c, rec.clutch);
      });
    },
  });
}
console.log(`■ 승부처 ${n}건 (아마추어 ${am}건 · 장면 ${amScenes.size}종)`);
console.log(`■ 장면·버튼·결과가 어긋난 곳 ${bad.size}종 (0이어야 한다)`);
[...bad].sort((a, b) => b[1] - a[1]).slice(0, 25).forEach(([k, v]) => console.log(`  ${v}회 ${k}`));
process.exitCode = bad.size ? 1 : 0;
