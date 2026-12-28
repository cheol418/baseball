/** 저장소가 가득 찼을 때 — 멈추지 않는가, 자리가 나면 다 저장되는가 */
import { RNG } from "../src/lib/rng";
import { rollCandidate } from "../src/lib/player";
import { newGame } from "../src/lib/career";
import { autoPlay } from "./autoplay";
import type { GameState } from "../src/lib/types";

/** 브라우저처럼 한도를 넘으면 던지고, 예전 값은 그대로 두는 저장소 */
const box = new Map<string, string>();
let quota = Infinity;
const used = (skip = "") => [...box].reduce((a, [k, v]) => a + (k === skip ? 0 : k.length + v.length), 0);
const ls = {
  getItem: (k: string) => box.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (used(k) + k.length + v.length > quota) throw new DOMException("exceeded the quota", "QuotaExceededError");
    box.set(k, v);
  },
};
Object.assign(globalThis, { localStorage: ls, window: globalThis });

const make = (i: number, done = true): GameState => {
  const p = rollCandidate({ name: `선수${i}`, number: i, kind: "HITTER", position: "CF", bats: "R", throws: "R", styleId: "gap" }, new RNG(400 + i));
  const g = { ...newGame(p, "DAG", i * 13), id: `g${i}`, createdAt: i };
  return done ? autoPlay(g, {}) : g;
};
let bad = 0;
const ok = (label: string, v: boolean) => { if (!v) bad++; console.log(`  ${v ? "✅" : "❌"} ${label}`); };

async function main() {
  const st = await import("../src/lib/storage");
  const disk = () => JSON.parse(box.get("slb:games") ?? "{}") as Record<string, GameState>;
  const now = (id: string) => st.getSnapshot().find((g) => g.id === id);

  console.log("■ 넉넉할 때");
  for (const i of [1, 2, 3]) st.saveGame(make(i));
  const live = make(9, false);
  st.saveGame(live);
  ok("넷 다 저장소에 있다", Object.keys(disk()).length === 4 && !st.isUnsaved("g9"));
  ok("목록의 참조가 안 바뀐다", st.getSnapshot() === st.getSnapshot());

  console.log("■ 가득 찼을 때");
  quota = used() + 200;
  const grown = { ...make(9), id: "g9", createdAt: 9 };
  let threw = false;
  try { st.saveGame(grown); } catch { threw = true; }
  ok("예외를 던지지 않는다", !threw);
  ok("화면은 새 진행을 본다", now("g9")?.seasons.length === grown.seasons.length);
  ok("저장소에는 예전 진행이 남아 있다", disk().g9?.seasons.length === live.seasons.length);
  ok("저장 안 된 선수로 표시된다", st.isUnsaved("g9"));
  ok("목록의 참조가 안 바뀐다", st.getSnapshot() === st.getSnapshot());
  const before = box.get("slb:games");
  ok("자리가 모자란 가져오기는 아무것도 안 바꾼다", st.importAll({ games: [make(5)], codex: { ids: [], careers: [] }, derby: [] }) === null && box.get("slb:games") === before && !now("g5"));

  console.log("■ 조금만 비웠을 때");
  const full = quota;
  quota = used() - 1000; // 지운 만큼으로도 모자라게
  const tiny = { ...make(3), id: "g3" };
  const need = JSON.stringify(grown).length;
  quota = used() - JSON.stringify(tiny).length + need - JSON.stringify(live).length - 5000;
  ok("아직 모자라다고 말한다", st.deleteGames(["g3"]) === false);
  ok("지운 선수는 저장소에서도 사라졌다", !disk().g3 && !now("g3"));
  ok("진행은 여전히 들고 있다", now("g9")?.seasons.length === grown.seasons.length);

  console.log("■ 충분히 비웠을 때");
  quota = full;
  ok("다 저장됐다고 말한다", st.deleteGames(["g1", "g2"]) === true);
  ok("저장소에 새 진행이 있다", disk().g9?.seasons.length === grown.seasons.length && !st.isUnsaved("g9"));
  const codex = JSON.parse(box.get("slb:codex") ?? "{}") as { careers: { id: string }[] };
  ok("도감 명부에 넷 다 있다", ["g1", "g2", "g3", "g9"].every((id) => codex.careers.some((c) => c.id === id)));

  console.log(`\n어긋남 ${bad}건 (0이어야 한다)`);
  process.exit(bad ? 1 : 0);
}
void main();
