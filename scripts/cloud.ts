/** 보관함 맞추기 — 두 기기를 번갈아 써도 진행이 사라지지 않는가. 서버는 메모리로 흉내 낸다 */
import { type Book, type Head, isDirty, type Link, type Local, Refused, type Remote, stampOf, syncBook, syncSaves, twinId } from "../src/lib/cloudsync";
import { mergeCodex, mergeSaves } from "../src/lib/backup";
import { newGame } from "../src/lib/career";
import { mergeDerby } from "../src/lib/derbyscore";
import { rollCandidate } from "../src/lib/player";
import { RNG } from "../src/lib/rng";
import type { GameState } from "../src/lib/types";

let bad = 0;
const ok = (label: string, v: boolean) => { if (!v) bad++; console.log(`  ${v ? "✅" : "❌"} ${label}`); };
let clock = 1000;

/** `supabase/migrations`의 함수들과 같은 규칙 */
class Box implements Remote {
  rows = new Map<string, { at: number; gone: boolean; data: GameState | null }>();
  book: Book | null = null;
  limit = 60; cut = 0; before: (() => void) | null = null;
  private step() { if (this.cut && --this.cut === 0) throw new Error("끊김"); }
  async heads(): Promise<Head[]> { this.step(); return [...this.rows].map(([id, r]) => ({ id, savedAt: r.at, gone: r.gone })); }
  async read(ids: string[]) {
    this.step(); const f = this.before; this.before = null; f?.();
    return ids.map((id) => this.rows.get(id)).filter((r) => r && !r.gone).map((r) => structuredClone(r!.data));
  }
  async write(g: GameState, base: number | null) {
    this.step();
    const cur = this.rows.get(g.id);
    if (cur && !cur.gone && cur.at !== base) return false;
    if ((!cur || cur.gone) && [...this.rows.values()].filter((r) => !r.gone).length >= this.limit) throw new Refused("TOO_MANY");
    this.rows.set(g.id, { at: stampOf(g), gone: false, data: structuredClone(g) });
    return true;
  }
  async drop(id: string, base: number) {
    this.step();
    const cur = this.rows.get(id);
    if (!cur || cur.gone) return true;
    if (cur.at !== base) return false;
    this.rows.set(id, { at: ++clock, gone: true, data: null });
    return true;
  }
  async readBook() { return structuredClone(this.book); }
  async writeBook(b: Book) { this.book = structuredClone(b); }
}

class Device implements Local {
  list: GameState[] = []; b: Book = { codex: { ids: [], careers: [] }, derby: [] };
  l: Link = { user: "u", base: {}, gone: [] }; room = 99;
  games() { return this.list; }
  apply(d: Parameters<Local["apply"]>[0]) {
    const next = mergeSaves(this.list, d.games, "replace").result;
    if (next.length > this.room) return false;
    this.list = next;
    this.b = { codex: mergeCodex(this.b.codex, d.codex), derby: mergeDerby(this.b.derby, d.derby) };
    return true;
  }
  remove(ids: string[]) { this.list = this.list.filter((g) => !ids.includes(g.id)); }
  book() { return this.b; }
  link() { return this.l; }
  note(f: (l: Link) => void) { f(this.l); }
  /** 손으로 하는 일들 */
  make(id: string) { const p = rollCandidate({ name: id, number: 7, kind: "HITTER", position: "CF", bats: "R", throws: "R", styleId: "gap" }, new RNG(7)); this.list = [{ ...newGame(p, "DAG", 7), id, createdAt: ++clock, savedAt: clock }, ...this.list]; }
  play(id: string, year: number) { this.list = this.list.map((g) => g.id === id ? { ...g, year, savedAt: ++clock } : g); }
  del(id: string) { this.remove([id]); if (this.l.base[id] !== undefined) this.l.gone.push(id); }
  year(id: string) { return this.list.find((g) => g.id === id)?.year; }
  async sync(r: Remote, pull = true) { let last; for (let i = 0; i < 3; i++) { last = await syncSaves(r, this, pull); if (!last.again) break; } return last!; }
}

async function main() {
  console.log("■ 다른 기기에서 이어 하기");
  let box = new Box(), pc = new Device(), phone = new Device();
  for (const id of ["a", "b", "c", "d", "e", "f"]) pc.make(id);
  ok("맞추기 전에는 올릴 것이 있다", isDirty(pc.l, pc.list));
  ok("여섯을 올린다", (await pc.sync(box)).up === 6 && !isDirty(pc.l, pc.list));
  ok("새 기기가 여섯을 받는다", (await phone.sync(box)).down === 6 && phone.list.length === 6);
  ok("또 맞춰도 오가는 것이 없다", await phone.sync(box).then((r) => r.up + r.down === 0));
  phone.play("a", 2040); await phone.sync(box); await pc.sync(box);
  ok("폰의 진행이 PC로 온다", pc.year("a") === 2040);

  console.log("■ 맞추지 않은 기기에서 한 번 더 눌렀을 때");
  phone.play("a", 2045); await phone.sync(box);
  pc.play("a", 2041); // PC는 폰의 다섯 시즌을 모른다. 시각은 PC가 더 늦다
  const r = await pc.sync(box);
  const twin = pc.list.find((g) => g.id.startsWith("a-t"));
  ok("둘 다 남는다", r.up > 0 && pc.year("a") === 2041 && twin?.year === 2045);
  await phone.sync(box); await pc.sync(box);
  ok("두 기기가 같아지고 더 불어나지 않는다", phone.list.length === 7 && pc.list.length === 7 && phone.year(twin!.id) === 2045);
  ok("복사본의 이름은 어디서 만들어도 같다", twinId("a", 5) === twinId("a", 5));

  console.log("■ 지우기");
  pc.del("b"); await pc.sync(box); await phone.sync(box);
  ok("한쪽에서 지우면 다른 쪽에서도 없어진다", phone.year("b") === undefined && pc.year("b") === undefined);
  phone.play("c", 2050); await phone.sync(box); pc.del("c"); await pc.sync(box);
  ok("그새 더 진행한 선수는 지우지 않고 돌려준다", pc.year("c") === 2050);
  pc.del("d"); await pc.sync(box); phone.play("d", 2033); await phone.sync(box); await pc.sync(box);
  ok("지운 줄 모르고 더 진행하면 되살아난다", pc.year("d") === 2033);

  console.log("■ 중계 중");
  phone.play("e", 2060); await phone.sync(box); await pc.sync(box, false);
  ok("받지 않는다", pc.year("e") !== 2060);
  pc.play("f", 2061); await pc.sync(box, false); await pc.sync(box);
  ok("올리기는 한다 · 끝나면 받는다", box.rows.get("f")?.data?.year === 2061 && pc.year("e") === 2060);

  console.log("■ 받는 사이에 진행했을 때");
  phone.play("e", 2070); await phone.sync(box);
  box.before = () => pc.play("e", 2065);
  await pc.sync(box);
  ok("둘 다 남는다", pc.year("e") === 2065 && pc.list.some((g) => g.id.startsWith("e-t") && g.year === 2070));

  console.log("■ 다른 기기에서 계정을 지웠을 때");
  box = new Box(); pc = new Device(); phone = new Device();
  pc.make("a"); pc.make("b"); await pc.sync(box); await phone.sync(box);
  // 회원이 없어지면 줄이 통째로 사라지고, 로그인이 풀리기 전까지 쓰기는 서버가 막는다
  box.rows.clear(); box.book = null; box.write = async () => { throw new Error("foreign key"); };
  phone.play("a", 2031);
  await phone.sync(box).catch(() => {});
  ok("남은 기기의 선수는 그대로다", phone.list.length === 2 && phone.year("a") === 2031);
  box = new Box(); phone.l = { user: "새 회원", base: {}, gone: [] };
  ok("다시 가입하면 전부 새로 올라간다", (await phone.sync(box)).up === 2 && phone.list.length === 2);

  console.log("■ 끊기고 막혔을 때");
  let lost = 0, dup = 0;
  for (let cut = 1; cut <= 25; cut++) {
    box = new Box(); pc = new Device(); phone = new Device();
    for (const id of ["a", "b", "c"]) pc.make(id);
    await pc.sync(box); await phone.sync(box);
    phone.play("a", 2045); phone.play("b", 2046); phone.del("c"); await phone.sync(box);
    pc.play("a", 2041); pc.make("n");
    box.cut = cut; await pc.sync(box).catch(() => {}); box.cut = 0;
    await pc.sync(box); await phone.sync(box); await pc.sync(box);
    for (const d of [pc, phone]) {
      const years = d.list.filter((g) => g.id.startsWith("a")).map((g) => g.year).sort();
      if (years.join() !== "2041,2045" || d.year("b") !== 2046 || d.year("n") === undefined) lost++;
      if (d.list.length !== 4) dup++;
    }
  }
  ok(`어디서 끊겨도 잃는 것 ${lost}건 · 늘어난 것 ${dup}건`, lost + dup === 0);

  box = new Box(); box.limit = 2; pc = new Device(); for (const id of ["a", "b", "c"]) pc.make(id);
  ok("보관함이 가득 차면 나머지만 못 올린다", await pc.sync(box).then((x) => x.up === 2 && x.refused === 1) && pc.list.length === 3);
  phone = new Device(); phone.room = 1;
  ok("기기가 가득 차면 받지 않고 알린다", await phone.sync(box).then((x) => x.full) && phone.list.length === 0);
  phone.room = 99; await phone.sync(box);
  ok("자리가 나면 받는다", phone.list.length === 2);

  console.log("■ 도감과 더비");
  const career = (id: string, hof = false) => ({ id, name: id, position: "CF", kind: "HITTER" as const, from: 1, to: 2, seasons: 1, war: 1, teamId: "", nickname: null, hof });
  pc.b = { codex: { ids: ["x", "y"], careers: [career("p")] }, derby: [{ name: "n", batter: "b", score: 5, homers: 1, longest: 100, at: 1 }] };
  phone.b = { codex: { ids: ["y", "z"], careers: [career("p", true), career("q")] }, derby: [{ name: "n", batter: "b", score: 9, homers: 1, longest: 100, at: 2 }] };
  await syncBook(box, pc); await syncBook(box, phone); await syncBook(box, pc);
  const same = (d: Device) => [...d.b.codex.ids].sort().join() === "x,y,z" && d.b.codex.careers.length === 2 && d.b.codex.careers.find((c) => c.id === "p")!.hof && d.b.derby.length === 2;
  ok("양쪽이 합친 것으로 같아진다", same(pc) && same(phone));

  console.log(bad ? `\n❌ 어긋남 ${bad}건` : "\n✅ 어긋남 0건");
  process.exit(bad ? 1 : 0);
}
void main();
