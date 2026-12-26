/**
 * 홈런 더비 — 손 빠르기 × 능력치로 잰다.
 * 능력치가 오르면 더 넘어가야 하고(키운 보람), 손이 좋으면 더 넘어가야 한다(아케이드).
 * 신인도 재미있어야 하고, 전성기라도 아무렇게나 눌러서는 안 넘어가야 한다.
 */
import { addSwing, BALLS, EMPTY_ROUND, fenceAt, judge, pitchAt, type Batter, type Round } from "../src/lib/derby";
import { RNG } from "../src/lib/rng";

const HANDS = [["잘함", 32, 18], ["보통", 60, 32], ["처음", 95, 48], ["아무렇게나", 450, 90]] as const;
const BATS: [string, number, number][] = [["신인 52/52", 52, 52], ["주전 72/72", 72, 72], ["교타자 66/92", 66, 92], ["거포 92/56", 92, 56], ["전성기 100/95", 100, 95], ["최고 120/120", 120, 120]];
const N = 4000;
let bad = 0;
const fail = (m: string) => { bad++; console.log("✗", m); };
const table: number[][] = [];
console.log("홈런 / 10개 (평균 점수 · 최장 · 맞힌 비율)");
for (const [name, power, contact] of BATS) {
  const row: number[] = [], meet: number[] = [];
  const cells = HANDS.map(([, sd, px], hi) => {
    let hr = 0, score = 0, far = 0, met = 0;
    const rng = new RNG(1000 + hi);
    const b: Batter = { id: "t", name, tag: "", power, contact, eye: 70, lefty: hi % 2 === 1 };
    for (let n = 0; n < N; n++) {
      let r: Round = EMPTY_ROUND;
      for (let i = 0; i < BALLS; i++) {
        const p = pitchAt(rng, i);
        const s = judge(b, rng.normal() * 1.414 * sd, [rng.normal() * 1.414 * px, rng.normal() * 1.414 * px], rng);
        if (!Number.isFinite(s.dist) || s.dist < 0 || s.dist > 160) fail(`비거리 ${s.dist}`);
        if (s.kind === "homer" && s.dist < fenceAt(s.deg)) fail("담장 앞 홈런");
        if (p.flight < 600 || p.flight > 1500) fail(`구속 ${p.flight}`);
        if (s.kind !== "whiff") met++;
        r = addSwing(r, s, p.gold);
      }
      if (r.balls.length !== BALLS || r.balls.filter((k) => k === "homer").length !== r.homers) fail("공 수");
      hr += r.homers; score += r.score; far = Math.max(far, r.longest);
    }
    row.push(hr / N); meet.push(met / N / BALLS);
    return `${(hr / N).toFixed(1)} (${Math.round(score / N)}점 · ${far}m · 맞힘 ${Math.round((met / N / BALLS) * 100)}%)`.padEnd(32);
  });
  table.push(row);
  // 너무 정확해야만 맞으면 재미가 없다 (실제로 겪음)
  if (meet[1] < 0.85) fail(`${name} — 보통 손이 ${Math.round(meet[1] * 100)}%밖에 못 맞힌다`);
  console.log(name.padEnd(16), cells.join(""));
}
console.log(" ".repeat(16), HANDS.map(([n, s]) => `${n} ±${s}ms`.padEnd(32)).join(""));
for (const row of table) for (let i = 1; i < row.length; i++) if (row[i] >= row[i - 1]) fail("손이 나쁜데 더 넘어간다");
for (let h = 0; h < 3; h++) for (const [a, z] of [[0, 1], [1, 4], [4, 5]]) if (table[a][h] >= table[z][h]) fail(`키워도 안 는다 (${BATS[a][0]} → ${BATS[z][0]})`);
if (table[0][1] < 2) fail("신인이 보통 손으로 두 개도 못 넘긴다");
if (table[3][1] - table[0][1] < 1.2) fail("키운 보람이 손에 안 잡힌다");
// 잘하는 손과 전성기가 만나면 만점은 상이다. 보통 손까지 늘 만점이면 할 일이 없다
if (table[4][1] > 8) fail("전성기면 보통 손도 만점이다");
if (table[5][3] > 3.5) fail("아무렇게나 눌러도 넘어간다");
console.log(bad ? `문제 ${bad}건` : "문제 0건");
process.exit(bad ? 1 : 0);
