/**
 * 시즌 사이의 전면 광고가 약속한 만큼만 뜨는가.
 *   npx tsx scripts/adbreak.ts
 * 한 해에 걸리는 시간을 바꿔 가며 커리어 하나에 몇 번 뜨는지 세고, 지켜야 할 간격이 깨지면 실패한다.
 */
import { breakDue, FREE_SEASONS, GAP_MS, GAP_SEASONS } from "../src/lib/adbreak";

const YEARS = 17;
let bad = 0;
console.log(`프로 ${YEARS}시즌 · 처음 ${FREE_SEASONS}시즌 없음 · ${GAP_SEASONS}시즌과 ${GAP_MS / 60_000}분 간격\n`);
for (const [name, sec] of [["빠른 진행만", 10], ["섞어서", 60], ["거의 직접", 150], ["전부 직접", 300]] as const) {
  let c = { at: 0, seasons: 0 }, lastYear = -99;
  const years: number[] = [];
  for (let y = 1; y <= YEARS; y++) {
    const now = y * sec * 1000;
    c = { ...c, seasons: c.seasons + 1 };
    if (!breakDue(c, now, y)) continue;
    if (y < FREE_SEASONS || y - lastYear < GAP_SEASONS || now - c.at < GAP_MS) bad++;
    years.push(y); lastYear = y;
    c = { at: now, seasons: 0 };
  }
  console.log(`${name.padEnd(7)} 한 해 ${String(sec).padStart(3)}초 · ${(YEARS * sec / 60).toFixed(0).padStart(3)}분 → ${years.length}번 (${years.join(", ")}년차)`);
}
console.log(`\n간격이 깨진 곳 ${bad}건`);
process.exit(bad ? 1 : 0);
