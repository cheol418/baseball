import { type BackupData, mergeCodex } from "./backup";
import type { Codex } from "./codex";
import { type DerbyRecord, mergeDerby } from "./derbyscore";
import { migrateSave } from "./migrate";
import type { GameState } from "./types";

/* ------------------------------------------------------------------ */
/* 기기와 보관함을 맞추는 규칙                                           */
/* ------------------------------------------------------------------ */

/**
 * 서버도 브라우저도 모르는 순수 규칙이다. 둘 다 바깥에서 넣어 준다 (`cloud.ts` · `scripts/cloud.ts`).
 *
 * **시각만 보고 늦은 쪽을 남기지 않는다.** 폰에서 다섯 시즌을 치르고 PC를 켜 한 번만 눌러도
 * PC의 저장 시각이 더 늦어, 폰의 다섯 시즌이 사라진다. 그래서 마지막으로 맞춘 판(`base`)을
 * 기억해 두고 **어느 쪽이 그 뒤로 바뀌었는지**를 본다. 양쪽 다 바뀌었으면 둘 다 남긴다.
 */

/** 보관함에 있는 선수 하나의 머리 — 내용은 무거워서 바뀐 것만 따로 받는다 */
export interface Head { id: string; savedAt: number; gone: boolean }
export interface Book { codex: Codex; derby: DerbyRecord[] }

export interface Remote {
  heads(): Promise<Head[]>;
  read(ids: string[]): Promise<unknown[]>;
  /** 내가 알던 판 위에만 쓴다. 그새 다른 기기가 올렸으면 거짓 */
  write(g: GameState, base: number | null): Promise<boolean>;
  /** 다른 기기에서 더 진행했으면 지우지 않고 거짓 */
  drop(id: string, base: number): Promise<boolean>;
  readBook(): Promise<Book | null>;
  writeBook(b: Book): Promise<void>;
}

/** 이 기기가 어느 계정과 어디까지 맞췄는가 */
export interface Link {
  user: string; base: Record<string, number>; gone: string[];
  /** 카카오인가 네이버인가 — 다음에 같은 곳으로 들어오게 알려 준다. 둘은 보관함이 따로다 */
  by?: string;
  /** 스스로 로그아웃한 기기 — 다음 로그인 때 계정을 다시 입력받는다 */
  left?: boolean;
}

export interface Local {
  games(): GameState[];
  /** 자리가 모자라면 아무것도 안 바꾸고 거짓 */
  apply(d: BackupData): boolean;
  remove(ids: string[]): void;
  book(): Book;
  link(): Link;
  /** 맞춘 만큼 바로바로 적는다 — 도중에 끊겨도 처음부터 다시 하지 않는다 */
  note(change: (l: Link) => void): void;
}

export interface SyncResult {
  up: number; down: number;
  /** 두 기기에서 따로 진행해 둘 다 남긴 선수 */
  twins: number;
  /** 기기에 자리가 없어 못 받았다 */
  full: boolean;
  /** 보관함이 가득 차 못 올린 선수 */
  refused: number;
  /** 도는 사이에 바뀐 것이 있다 — 한 번 더 */
  again: boolean;
}

export const stampOf = (g: GameState) => g.savedAt ?? g.createdAt;
const NO_BOOK: Book = { codex: { ids: [], careers: [] }, derby: [] };
/** 한 번에 받는 수. 하나가 170KB쯤이다 */
const CHUNK = 4;

/** 따로 진행한 판의 새 이름. 어느 기기가 만들어도 같아야 여러 벌로 불어나지 않는다 */
export const twinId = (id: string, savedAt: number) => `${id}-t${savedAt.toString(36)}`;

/** 올릴 것이 있는가 — 서버에 묻지 않고 안다 */
export function isDirty(l: Link, games: GameState[]): boolean {
  return l.gone.length > 0 || games.some((g) => l.base[g.id] !== stampOf(g));
}

/**
 * 한 바퀴 맞춘다.
 * `pull`이 거짓이면 올리기만 한다 — 중계가 도는 중에 선수를 갈아 끼우면 화면과 기록이 어긋난다.
 */
export async function syncSaves(remote: Remote, local: Local, pull = true): Promise<SyncResult> {
  const out: SyncResult = { up: 0, down: 0, twins: 0, full: false, refused: 0, again: false };

  // 지운 것부터. 거절당하면 다른 기기에서 더 진행한 선수라 아래에서 다시 받는다
  for (const id of [...local.link().gone]) {
    const base = local.link().base[id];
    if (base !== undefined) await remote.drop(id, base);
    local.note((l) => { l.gone = l.gone.filter((x) => x !== id); delete l.base[id]; });
  }

  const heads = new Map((await remote.heads()).map((h) => [h.id, h]));
  const mine = new Map(local.games().map((g) => [g.id, g]));
  const base = { ...local.link().base };
  const pulls: { id: string; seen: number | null }[] = [];
  const twins: string[] = [];
  const removes: string[] = [];
  const pushes: { id: string; base: number | null }[] = [];

  for (const h of heads.values()) {
    const g = mine.get(h.id), known = base[h.id];
    if (h.gone) {
      // 지운 뒤에 이 기기에서 더 진행했으면 되살린다
      if (g && known === stampOf(g)) removes.push(h.id);
      else if (g) pushes.push({ id: h.id, base: null });
      continue;
    }
    if (!g) { pulls.push({ id: h.id, seen: null }); continue; }
    const at = stampOf(g);
    if (at === h.savedAt) { if (known !== at) local.note((l) => { l.base[h.id] = at; }); continue; }
    // 맞춘 적이 없는 선수(파일로 옮겨 온 것)는 견줄 판이 없다 — 가져오기와 같이 늦은 쪽을 쓴다
    if (known === undefined ? at > h.savedAt : h.savedAt === known) pushes.push({ id: h.id, base: h.savedAt });
    else if (known === undefined || at === known) pulls.push({ id: h.id, seen: at });
    else twins.push(h.id);
  }
  for (const g of mine.values()) if (!heads.has(g.id)) pushes.push({ id: g.id, base: null });

  const find = (id: string) => local.games().find((g) => g.id === id);
  const fetch = async (ids: string[]) => (await remote.read(ids))
    .map(migrateSave).filter((g): g is GameState => g !== null && ids.includes(g.id));

  if (pull) {
    // 서버를 기다리는 사이 이 기기에서 더 진행했으면 건드리지 않는다
    const safe = removes.filter((id) => { const g = find(id); return g && stampOf(g) === base[id]; });
    if (safe.length) { local.remove(safe); local.note((l) => { for (const id of safe) delete l.base[id]; }); }

    for (let i = 0; i < pulls.length && !out.full; i += CHUNK) {
      const part = pulls.slice(i, i + CHUNK);
      const got = (await fetch(part.map((p) => p.id))).filter((g) => {
        const cur = find(g.id), seen = part.find((p) => p.id === g.id)!.seen;
        const still = (cur ? stampOf(cur) : null) === seen && !local.link().gone.includes(g.id);
        if (!still) out.again = true;
        return still;
      });
      if (!got.length) continue;
      if (!local.apply({ games: got, ...NO_BOOK })) { out.full = true; break; }
      local.note((l) => { for (const g of got) l.base[g.id] = stampOf(g); });
      out.down += got.length;
    }

    // 저쪽 판을 복사본으로 **받아 놓은 뒤에만** 이쪽 판을 올린다
    for (const id of twins) {
      if (out.full) break;
      const [g] = await fetch([id]);
      if (!g) continue;
      const copy = { ...g, id: twinId(id, stampOf(g)) };
      if (!find(copy.id)) {
        if (!local.apply({ games: [copy], ...NO_BOOK })) { out.full = true; break; }
        out.twins++;
      }
      pushes.push({ id, base: stampOf(g) });
      out.again = true; // 복사본도 올린다
    }
  }

  for (const p of pushes) {
    const g = find(p.id);
    if (!g) continue;
    try {
      if (await remote.write(g, p.base)) { local.note((l) => { l.base[g.id] = stampOf(g); }); out.up++; }
      else out.again = true;
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      out.refused++;
    }
  }
  return out;
}

/** 이 선수만 못 올린다 — 나머지는 계속한다 */
export class Refused extends Error {}

const bookKey = (b: Book) => JSON.stringify([
  [...b.codex.ids].sort(),
  b.codex.careers.map((c) => `${c.id}|${c.hof}`).sort(),
  b.derby.map((d) => `${d.at}|${d.batter}|${d.score}`).sort(),
]);

/** 도감과 더비는 빼는 일이 없으므로 합치기만 한다. 기기에 못 썼으면 거짓 */
export async function syncBook(remote: Remote, local: Local): Promise<boolean> {
  const theirs = await remote.readBook() ?? NO_BOOK;
  const mine = local.book();
  const all: Book = { codex: mergeCodex(mine.codex, theirs.codex), derby: mergeDerby(mine.derby, theirs.derby) };
  if (bookKey(all) !== bookKey(theirs)) await remote.writeBook(all);
  return bookKey(all) === bookKey(mine) || local.apply({ games: [], ...all });
}
