/**
 * 부상 이야기가 **달력과 맞는가.**
 *
 * 8월에 갑자기 "지난 시즌 부상 때문에 한 경기도 나서지 못했습니다"가 떴다 (실제로 겪음).
 * 개막 전에 안고 온 것(지난해 재활 · 캠프 부상 · 전역)은 시즌 앞에서만 까닭이 될 수 있다.
 * 월 카드 하나만 보면 멀쩡해서 `absence.ts`가 못 잡았다 — 여기서는 **앞 달과 이어 놓고** 본다.
 */
import { absenceOf } from "../src/lib/absence";
import { injuryRisk } from "../src/lib/injury";
import { newGame } from "../src/lib/career";
import { rollCandidate } from "../src/lib/player";
import { TOURNAMENTS } from "../src/lib/national";
import { RNG } from "../src/lib/rng";
import { missedGames } from "../src/lib/sim";
import type { GameState, MonthLine } from "../src/lib/types";
import { autoPlay } from "./autoplay";

/** 몇 개를, 몇 번째부터 — 나눠서 동시에 돌릴 수 있다 */
const N = Number(process.argv[2] ?? 200), FROM = Number(process.argv[3] ?? 0);
const bad = new Map<string, { n: number; ex: string }>(), seen = new Map<string, number>();
const hit = (k: string, ex: string) => { const b = bad.get(k); if (b) b.n++; else bad.set(k, { n: 1, ex }); };
const count = (k: string) => seen.set(k, (seen.get(k) ?? 0) + 1);
const risk = { n: 0, want: 0, got: 0 };
const BEFORE = /지난 시즌 부상|캠프에서 다친 몸|전역 뒤/;

for (let i = FROM; i < FROM + N; i++) {
  const pit = i % 2 === 1;
  const p = rollCandidate({
    name: "김시험", number: 1, kind: pit ? "PITCHER" : "HITTER", position: pit ? (["SP", "RP", "CP"] as const)[i % 3] : (["CF", "C", "DH"] as const)[i % 3],
    bats: "R", throws: "R", styleId: pit ? "power_p" : "gap", armSlot: pit ? "OVER" : undefined,
  }, new RNG(31000 + i * 7));
  if (i % 4 === 0) p.trait = "glass"; // 드문 갈래까지 밟게 한다
  const done = new Set<string>();
  let year = 0, line: { m: MonthLine; why: string | null; full: boolean }[] = [], came = false;
  const outs = new Map<number, number>();
  const end = autoPlay(newGame(p, "DAG", i * 23), {
    college: i % 5 === 0, military: i % 3 ? "ACTIVE" : "SANGMU", resolve: (["team", "title", "body", undefined] as const)[i % 4],
    onStep: (g: GameState) => {
      // 12. 화면에 적는 확률이 실제와 같은가 (전역한 해도 같은 식이다)
      if (g.phase === "FIRST_HALF" && !done.has(`${g.year}R`)) {
        done.add(`${g.year}R`); risk.n++; risk.want += injuryRisk(g.player, g.seasonResolve, g.perks).chance; risk.got += g.seasonNote ? 1 : 0;
      }
      const at = `#${i} ${g.year}`;
      if (g.phase === "HALF_REVIEW" && g.monthLines && !done.has(`${g.year}${g.liveHalf}`)) {
        done.add(`${g.year}${g.liveHalf}`);
        if (g.year !== year) { year = g.year; line = []; came = g.liveHalf === "H2"; }
        for (const m of g.monthLines) {
          const a = absenceOf(g, m.label, m.line.g), prev = line[line.length - 1];
          // 10. 빠지기 시작한 달에는 어쩌다 그랬는지를 적고, 이어지는 달에는 되풀이하지 않는다
          if (a) {
            const start = !prev?.why || prev.why !== a.cause;
            if (start && !a.how) hit("다친 까닭을 안 적은 달", `${at} ${m.label} ${a.line} · ${g.injury?.when}`);
            if (!start && a.how) hit("다친 까닭을 두 번 적은 달", `${at} ${m.label} ${a.how}`);
            if (a.how) {
              count("다친 까닭");
              if (g.player.kind === "PITCHER" && /방망이|스윙|슬라이딩|베이스를 돌/.test(a.how)) hit("투수가 타석에서 다쳤다", `${at} ${a.how}`);
              if (g.player.position === "DH" && /타구|송구|쪼그려/.test(a.how)) hit("지명타자가 수비하다 다쳤다", `${at} ${a.how}`);
            }
          }
          count("월 카드");
          if (a) count(BEFORE.test(a.cause) ? "개막 전에 안고 온 몸" : "올해 다침");
          // 1. 앞 달을 제대로 뛰었는데 이제 와서 개막 전 이야기를 한다
          if (a && BEFORE.test(a.cause) && prev && !(prev.why && BEFORE.test(prev.why)))
            hit("시즌 중간에 개막 전 부상이 까닭으로 뜬다", `${at} ${m.label} "${a.line}" (${prev.m.label} ${prev.m.line.g}경기)`);
          // 2. 전역해 합류하는 해, 통보는 바로 합류한다고 했다
          if (a?.full && /전역 뒤/.test(a.cause)) hit("바로 합류한다던 전역 선수가 통째로 빠진다", `${at} ${m.label}`);
          // 3. 까닭 없이 "부상 결장" 배지만 붙는다
          if (m.level === "KBO" && m.line.g === 0 && !a) hit("1군인데 까닭 없는 부상 결장", `${at} ${m.label} ${m.role}`);
          // 4. 복귀 장면 — 바로 앞 달을 다쳐서 비웠어야 한다
          const c = m.clutchSituation;
          if (c && /부상 복귀|재활/.test(c.eyebrow)) {
            count("복귀 장면");
            let gone = 0;
            for (let k = line.length - 1; k >= 0 && line[k].full; k--) gone++;
            if (!gone) hit("다친 적 없는데 복귀 장면", `${at} ${m.label} ${c.eyebrow}`);
            else if (/반년/.test(c.body) && gone < 5) hit("몇 달 쉬고 '재활에만 반년'", `${at} ${m.label} ${gone}개월 비움`);
          }
          line.push({ m, why: a?.cause ?? null, full: !!a?.full });
        }
      }
      if (g.phase === "ALL_STAR" && !done.has(`${g.year}AS`)) {
        done.add(`${g.year}AS`);
        const lost = (from: number, to: number) => (g.monthAvail ?? []).slice(from, to).some((v) => v < 0.9);
        const told = g.logs.some((l) => l.year === g.year && l.title === "부상");
        // 5. 8월 이후에 다칠 것을 7월에 말한다
        if (told && missedGames(g.seasonNote) > 0 && !lost(0, 4)) hit("아직 안 다친 부상을 올스타 때 말한다", `${at} ${g.seasonNote} · 달력 ${g.monthAvail?.map((v) => v.toFixed(1))}`);
        // 6. 다쳐서 누워 있는데 올스타전에 나간다
        if (g.allStarGame && (g.monthAvail?.[3] ?? 1) <= 0.02 && (g.monthAvail?.[4] ?? 1) <= 0.02) hit("7·8월을 통째로 쉬는데 올스타전 출전", at);
      }
      if (g.phase === "SEASON_END" && !done.has(`${g.year}E`)) {
        done.add(`${g.year}E`);
        const rec = g.seasons[g.lastSeasonIndex ?? -1];
        const out = missedGames(rec?.note);
        const cal = g.monthAvail ?? [];
        // 7. 결장했다는 해의 중계에 다친 달이 없다 (전역하는 해는 후반기만 본다)
        if (year === g.year && out >= 15 && !line.some((x) => x.why && (/겹쳐/.test(rec!.note!) || !BEFORE.test(x.why))))
          hit("결장을 적었는데 중계에는 다친 달이 없다", `${at} ${out}경기 · ${came ? "전역한 해 · " : ""}달력 ${cal.map((v) => v.toFixed(1))}`);
        outs.set(g.year, out);
        // 11. 총평이 말하는 달과 중계가 비운 달이 같다
        const h = rec?.hurt;
        if (out >= 1 && !h?.how) hit("결장했는데 총평에 까닭이 없다", `${at} ${rec?.note}`);
        if (year === g.year && h?.when && h.when !== "개막 전" && h.when > "" && line.some((x) => x.m.label === h.when)
          && !line.find((x) => x.m.label === h.when)!.why?.includes(h.name!)) hit("다쳤다는 달이 중계와 다르다", `${at} ${h.when} ${h.name}`);
        // 9. 누워 있다던 달에 국제대회를 뛴다
        for (const t of g.intlResults.filter((x) => x.year === g.year)) {
          const slot = TOURNAMENTS[t.tournamentId].slot, at2 = slot === "MID" ? "7월" : slot === "LATE" ? "9월" : null;
          if (at2) count("시즌 중 국제대회");
          if (at2 && line.find((x) => x.m.label === at2)?.full) hit("통째로 쉰 달에 국제대회 출전", `${at} ${t.tournamentName} ${at2}`);
        }
      }
      if (g.pendingEvent?.key === "INJURY_RETURN" && !done.has(`${g.year}IR`)) {
        done.add(`${g.year}IR`); count("재활 갈림길");
        const rec = g.seasons[g.seasons.length - 1];
        const camp = g.logs.some((l) => l.year === rec.year && l.title === "캠프 중 부상");
        if (missedGames(rec.note) < 30 && !camp) hit("얼마 안 빠졌는데 '시즌 상당 기간을 날렸습니다'", `${at} ${rec.note}`);
      }
    },
  });
  // 8. 지난해 재활의 결말이 올해 일과 부딪힌다 — 총평이 끝난 뒤에 적히므로 마지막에 훑는다
  for (const l of end.logs) {
    if (!/^(몸을 되찾다|복귀 성공)$/.test(l.title)) continue;
    count("재활의 결말");
    if ((outs.get(l.year) ?? 0) >= 40) hit("올해 또 크게 다쳤는데 다 나았다고 한다", `#${i} ${l.year} ${l.title} · ${outs.get(l.year)}경기 결장`);
  }
}
console.log(`■ 커리어 ${N}개 · ${[...seen].map(([k, n]) => `${k} ${n}`).join(" · ")}`);
const gap = (risk.got - risk.want) / Math.max(1, risk.n) * 100;
console.log(`■ 화면에 적는 부상 위험 평균 ${(risk.want / risk.n * 100).toFixed(1)}% · 실제 ${(risk.got / risk.n * 100).toFixed(1)}% (${risk.n}시즌)`);
if (Math.abs(gap) > 2.5) hit("적힌 위험과 실제가 다르다", `${gap.toFixed(1)}%p`);
console.log(`■ 달력과 어긋난 부상 이야기 ${bad.size}종 (0이어야 한다)`);
for (const [k, b] of bad) console.log(`  ✗ ${k} ${b.n}건\n      예: ${b.ex}`);
// 아무것도 안 돌리고 "0종"이라고 하지 않는다
if (!seen.get("월 카드") || !seen.get("개막 전에 안고 온 몸")) { console.log("  ✗ 본 것이 없다 — 인자를 확인한다"); process.exit(1); }
process.exit(bad.size ? 1 : 0);
