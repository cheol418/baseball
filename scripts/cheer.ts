/**
 * 축하 화면이 그해에 이룬 것을 빠짐없이, 한 번씩만 말하는가.
 *
 * 기록(`milestones`·`feats`·`perkYears`)과 통보를 따로 읽어 맞춰 본다.
 * 구종은 **제안한 공 = 익힌 공 = 선수 탭의 공**이어야 한다. 전부 0건이어야 한다.
 */
import { ABILITIES } from "../src/lib/ability";
import { newGame } from "../src/lib/career";
import { migrateSave } from "../src/lib/migrate";
import { ARM_SLOTS, rollCandidate } from "../src/lib/player";
import { RNG } from "../src/lib/rng";
import type { Cheer, GameState } from "../src/lib/types";
import { autoPlay } from "./autoplay";

const N = Number(process.argv[2] ?? 120);
const WHO = [
  ["PITCHER", "SP", "power_p"], ["HITTER", "CF", "toolsy"], ["PITCHER", "CP", "strikeout_p"],
  ["HITTER", "1B", "slugger"], ["PITCHER", "RP", "ground_p"], ["HITTER", "C", "contact"],
] as const;
const bad = new Map<string, { n: number; ex: string }>();
const fail = (k: string, ex: string) => { const b = bad.get(k); if (b) b.n++; else bad.set(k, { n: 1, ex }); };
const sizes: Record<number, number> = {}, balls: Record<string, number> = {};
let cards = 0, asked = 0, learned = 0, stops = 0;

for (let i = 0; i < N; i++) {
  const [kind, position, styleId] = WHO[i % WHO.length];
  const pit = kind === "PITCHER";
  const p = rollCandidate({
    name: `표본${i}`, number: 1 + (i % 90), kind, position, bats: "R", throws: "R", styleId,
    armSlot: pit ? ARM_SLOTS[(i >> 1) % 4].id : undefined,
  }, new RNG(4100 + i * 7));
  const first = newGame(p, "DAG", 900 + i * 31);
  let offer = "";
  const g = autoPlay(first, {
    clutchPick: i % 4, college: i % 4 === 0,
    onStep: (s) => { if (s.pendingEvent?.key === "NEW_PITCH" && !offer) { asked++; offer = s.pendingEvent.title.split("을(를)")[0]; } },
  });
  stops += g.notices?.length ?? 0;

  /* 해마다 이룬 것 ↔ 축하 */
  const byYear = new Map<number, Cheer[][]>();
  for (const n of g.notices ?? []) {
    if (!n.cheers) continue;
    cards++; sizes[n.cheers.length] = (sizes[n.cheers.length] ?? 0) + 1;
    const y = Number(n.id.slice(0, 4));
    byYear.set(y, [...(byYear.get(y) ?? []), n.cheers]);
    for (const c of n.cheers) {
      const t = `${c.num ?? ""}${c.title} ${c.sub ?? ""}`;
      if (!c.title.trim() || /undefined|null|NaN|을\(를\)|이\(가\)/.test(t)) fail("빈칸·조사", t);
    }
  }
  const isPitch = (c: Cheer) => c.title.includes("익혔습니다");
  const perks = Object.entries(g.perkYears ?? {}).map(([id, y]) => ({ a: ABILITIES.find((x) => x.id === id)!, y }));
  for (const r of g.seasons) {
    const all = (byYear.get(r.year) ?? []).flat();
    if ((byYear.get(r.year) ?? []).filter((c) => !c.every(isPitch)).length > 1) fail("한 시즌에 축하를 두 번", `${r.year}`);
    const say = all.map((c) => (c.num ? `통산 ${c.num}${c.title}` : c.title));
    const want = [...(r.milestones ?? []), ...(r.feats ?? []), ...perks.filter((x) => x.y === r.year && !x.a.blue).map((x) => `${x.a.name} 획득`)];
    for (const w of want) if (say.filter((x) => x === w).length !== 1) fail("이룬 것과 축하가 다르다", `${r.year} ${w} (${say.join(" / ")})`);
  }

  /* 구종 */
  const has = g.player.pitches ?? [], start = first.player.pitches ?? [];
  if (!pit) { if (has.length) fail("타자에게 구종", has.join()); continue; }
  if (start.length !== 3 || new Set(has).size !== has.length) fail("구종이 비거나 겹친다", has.join());
  const won = [...byYear.values()].flat(2).filter(isPitch);
  if (won.length) {
    learned++; balls[offer] = (balls[offer] ?? 0) + 1;
    if (!won[0].title.startsWith(offer) || has[has.length - 1] !== offer) fail("제안한 공과 익힌 공이 다르다", `${offer} → ${won[0].title} / ${has.join()}`);
  }
  if (has.length !== start.length + won.length) fail("익힌 만큼 늘지 않았다", `${start.join()} → ${has.join()}`);

  /* 구버전 세이브 — 필드도, 이름도 없던 시절 */
  const old = JSON.parse(JSON.stringify(g)) as GameState;
  delete old.player.pitches;
  const logged = old.logs.find((l) => / 손에 붙었다$/.test(l.title));
  if (logged) logged.title = "새 구종이 손에 붙었다";
  const back = migrateSave(old)?.player.pitches ?? [];
  if (back.length !== start.length + (logged ? 1 : 0) || back.some((b) => !has.includes(b))) fail("구버전 세이브의 구종", `${has.join()} ↔ ${back.join()}`);
}

console.log(`■ 축하 ${cards}장 (커리어당 ${(cards / N).toFixed(1)}) · 한 장에 ${Object.entries(sizes).map(([k, v]) => `${k}개 ${v}`).join(" · ")}`);
console.log(`■ 멈추는 통보 전체 커리어당 ${(stops / N).toFixed(1)}`);
console.log(`■ 새 구종 제안 ${asked} · 익힘 ${learned} — ${Object.entries(balls).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
console.log(`■ 어긋남 ${bad.size}종 (0이어야 한다)`);
for (const [k, b] of bad) console.log(`  ✗ ${k} ${b.n}건 — ${b.ex}`);
if (bad.size) process.exitCode = 1;
