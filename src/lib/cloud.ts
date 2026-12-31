"use client";

import { useSyncExternalStore } from "react";
import type { Provider, Session, SupabaseClient } from "@supabase/supabase-js";
import { cleanBook } from "./backup";
import { type Head, isDirty, type Link, type Local, Refused, type Remote, syncBook, syncSaves } from "./cloudsync";
import { readDerby } from "./derbyscore";
import { deleteGames, getSnapshot, importAll, onDelete, readCodex, subscribe } from "./storage";
import { CLOUD, CLOUD_KEY, CLOUD_URL, NAVER } from "./host";
import { ask } from "./toss";

/* ------------------------------------------------------------------ */
/* 로그인과 보관함 — Supabase를 부르는 단일 소스                          */
/* ------------------------------------------------------------------ */

/**
 * 화면이 Supabase를 바로 부른다. **우리 서버는 없다** — 정적 번들이라 웹 호스팅을 옮기거나
 * 앱으로 감싸도 그대로 돈다. 누가 무엇을 볼 수 있는지는 DB가 막는다 (`supabase/migrations`).
 *
 * 로그인은 **안 해도 된다.** 기기 저장이 먼저고 보관함은 사본이다. 끊겨도 게임은 모른다.
 * 맞추는 규칙은 `cloudsync.ts`에 있다. 켜는 순서는 `docs/CLOUD.md`.
 */

/**
 * 둘 다 표준 로그인(OIDC)으로 등록해 **회원번호만** 받는다. Supabase에 들어 있는 카카오 연결은
 * 이메일을 늘 함께 달라고 해서, 비즈 앱이 아니면 KOE205로 막힌다.
 */
export const LOGINS = [
  { id: "kakao", provider: "custom:kakao", name: "카카오" },
  { id: "naver", provider: "custom:naver", name: "네이버" },
] as const;
export type LoginId = (typeof LOGINS)[number]["id"];
/** 화면에 내놓는 것만 */
export const OPEN_LOGINS = LOGINS.filter((l) => NAVER || l.id !== "naver");

/** 로그인하고 돌아오는 자리. 앱으로 감싸면 여기만 앱 주소로 바꾼다 */
const BACK_PATH = "/more/";
const backUrl = () => `${location.origin}${BACK_PATH}`;

const AUTH_KEY = "slb:auth";
const LINK_KEY = "slb:cloud";
/** 손을 멈추고 이만큼 지나면 올린다. 계속 누르고 있어도 `MOST`마다는 올린다 */
const IDLE = 15_000, MOST = 90_000;

export interface CloudState {
  /** 누구로 들어와 있는가. 아직 모르면 undefined */
  who: string | null | undefined;
  /** 이 기기에서 지난번에 로그인한 곳 */
  last: string | null;
  busy: boolean;
  /** 마지막으로 맞춘 때 */
  at: number | null;
  /** 잘못된 것 · 알릴 것 */
  error: string | null;
  news: string | null;
}
const START: CloudState = { who: undefined, last: null, busy: false, at: null, error: null, news: null };
let state = START;
const ears = new Set<() => void>();
const set = (p: Partial<CloudState>) => { state = { ...state, ...p }; for (const f of ears) f(); };
export const useCloud = (): CloudState => useSyncExternalStore(
  (f) => { ears.add(f); return () => { ears.delete(f); }; }, () => state, () => START);

// ── 연결. 로그인하지 않은 사람에게는 받지도 않는다
let made: Promise<SupabaseClient> | null = null;
const db = (): Promise<SupabaseClient> => {
  if (process.env.NEXT_PUBLIC_TOSS === "1") return Promise.reject(new Error("토스에서는 쓰지 않는다"));
  made ??= import("@supabase/supabase-js").then(({ createClient }) => createClient(CLOUD_URL, CLOUD_KEY, {
    auth: { flowType: "pkce", detectSessionInUrl: true, storageKey: AUTH_KEY },
  })).catch((e) => { made = null; throw e; });
  return made;
};

// ── 어디까지 맞췄는가
const NO_LINK: Link = { user: "", base: {}, gone: [] };
/** 저장소가 가득 차 못 적었을 때 들고 있는 것 */
let held: Link | null = null;
function readLink(): Link {
  if (held) return held;
  try {
    const v = JSON.parse(localStorage.getItem(LINK_KEY) ?? "null") as Partial<Link> | null;
    return { user: String(v?.user ?? ""), base: { ...v?.base }, gone: Array.isArray(v?.gone) ? [...v.gone] : [], by: v?.by, left: v?.left === true };
  } catch { return { ...NO_LINK, base: {}, gone: [] }; }
}
function writeLink(l: Link) {
  try { localStorage.setItem(LINK_KEY, JSON.stringify(l)); held = null; } catch { held = l; }
}
const note = (change: (l: Link) => void) => { const l = readLink(); change(l); writeLink(l); };

/** 우리가 지우는 중 — 보관함에 또 지우라고 하지 않는다 */
let ours = false;
const local: Local = {
  games: getSnapshot,
  apply: (d) => importAll(d, "replace") !== null,
  remove: (ids) => { ours = true; try { deleteGames(ids); } finally { ours = false; } },
  book: () => ({ codex: readCodex(), derby: readDerby() }),
  link: readLink,
  note,
};

/**
 * 다른 기기에서 계정을 지웠다. 이 기기의 로그인은 한동안(최대 한 시간) 살아 있어 읽기는 빈손으로 되고,
 * 쓰기만 "그런 회원이 없다"(23503)로 막힌다. 연결 문제로 읽으면 영영 안 될 일을 "다음에 다시 올립니다"라고 한다.
 */
class NoAccount extends Error {}

const remoteOf = (c: SupabaseClient): Remote => {
  const ok = <T,>(r: { data: T; error: { message: string; code?: string } | null }): T => {
    if (!r.error) return r.data;
    if (r.error.code === "23503") throw new NoAccount(r.error.message);
    throw /TOO_MANY|TOO_BIG|BAD_SAVE/.test(r.error.message) ? new Refused(r.error.message) : new Error(r.error.message);
  };
  return {
    heads: async () => (ok(await c.from("saves").select("id, saved_at, gone")) ?? [])
      .map((r): Head => ({ id: String(r.id), savedAt: Number(r.saved_at), gone: !!r.gone })),
    read: async (ids) => (ok(await c.from("saves").select("data").in("id", ids).eq("gone", false)) ?? []).map((r) => r.data),
    write: async (g, base) => !!ok(await c.rpc("put_save", { p_id: g.id, p_data: g, p_saved_at: g.savedAt ?? g.createdAt, p_base: base })),
    drop: async (id, base) => !!ok(await c.rpc("drop_save", { p_id: id, p_base: base })),
    readBook: async () => { const r = ok(await c.from("books").select("codex, derby").maybeSingle()); return r ? cleanBook(r) : null; },
    writeBook: async (b) => { ok(await c.rpc("put_book", { p_codex: b.codex, p_derby: b.derby })); },
  };
};

// ── 맞추기
/** 중계가 도는 동안에는 받지 않는다. 화면이 알려 준다 */
let watching = () => false;
export const setWatching = (f: () => boolean) => { watching = f; };

let running: Promise<void> | null = null;
/** 지금 맞춘다. 이미 도는 중이면 그것을 기다린다 */
export function syncNow(): Promise<void> {
  if (!state.who) return Promise.resolve();
  running ??= round().finally(() => { running = null; });
  return running;
}

async function round() {
  clearTimeout(timer); timer = undefined; since = 0;
  set({ busy: true, error: null });
  try {
    const remote = remoteOf(await db());
    const work = async () => {
      let twins = 0, refused = 0, full = false;
      // 도는 사이에 또 바뀌면 다시 돈다. 계속 바뀌는 중이면 다음 차례에 맡긴다
      for (let i = 0; i < 3; i++) {
        const r = await syncSaves(remote, local, !watching());
        twins += r.twins; refused = r.refused; full = r.full;
        if (!r.again) break;
      }
      const booked = await syncBook(remote, local);
      return { twins, refused, full: full || !booked };
    };
    // 창을 두 개 열어 두면 둘이 같은 선수를 동시에 맞춘다
    const r = await (navigator.locks ? navigator.locks.request("slb:cloud", work) : work());
    if (r.refused) set({ error: `보관함이 가득 차 ${r.refused}명은 올리지 못했습니다. 안 하는 선수를 지워 주세요.` });
    else if (r.full) set({ error: "이 기기에 자리가 모자라 보관함의 선수를 다 받지 못했습니다. 안 하는 선수를 지워 주세요." });
    if (r.twins) set({ news: `두 기기에서 따로 진행한 선수가 ${r.twins}명 있어 둘 다 남겼습니다. 선수단에서 하나를 골라 주세요.` });
    set({ at: Date.now() });
  } catch (e) {
    if (e instanceof NoAccount) await forget();
    else set({ error: AWAY });
  }
  set({ busy: false });
}

let timer: ReturnType<typeof setTimeout> | undefined;
let since = 0;
/** 바뀐 것이 있으면 조금 있다가 올린다 */
function soon() {
  if (!state.who || running || !isDirty(readLink(), getSnapshot())) return;
  since ||= Date.now();
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), Math.max(0, Math.min(IDLE, since + MOST - Date.now())));
}

// ── 들어오고 나가기
const nameOf = (s: Session) => LOGINS.find((l) => l.provider === s.user.app_metadata.provider)?.name ?? "소셜";

/** 도는 동안 두 번 부르지 않는다 — 로그인 직후에는 소식이 겹쳐 온다 */
let adopting = "";
const LOST = "로그인이 풀렸습니다. 선수는 이 기기에 그대로 있습니다. 다시 로그인하면 이어서 보관합니다.";
const GONE = "이 계정은 지워져 로그아웃했습니다. 선수는 이 기기에 그대로 있습니다. 다시 로그인하면 새 보관함에 올립니다.";
const AWAY = "보관함에 연결하지 못했습니다. 기록은 이 기기에 그대로 있고, 다음에 다시 올립니다.";
async function adopt(s: Session | null) {
  if (!s) {
    // 내가 나간 것이 아니면 알린다 — 말없이 비회원이 되면 보관되는 줄 알고 계속한다
    const lost = !!state.who && !leaving;
    adopting = ""; clearTimeout(timer);
    set({ who: null, at: null, last: readLink().by ?? null, ...(lost && { error: LOST }) });
    return;
  }
  if (adopting === s.user.id) return;
  adopting = s.user.id;
  const l = readLink();
  if (l.user !== s.user.id) {
    // 여럿이 쓰는 PC — 앞사람의 선수가 말없이 뒷사람 계정으로 들어가면 안 된다
    const n = getSnapshot().length;
    if (l.user && n && !await ask(`이 기기에는 다른 계정이나 지운 계정으로 쓰던 선수 ${n}명이 있습니다. 지금 로그인한 계정에 함께 보관할까요? 취소하면 로그아웃합니다.`, "함께 보관")) {
      await leave();
      return;
    }
    writeLink({ user: s.user.id, base: {}, gone: [] });
  }
  note((k) => { k.by = nameOf(s); k.left = false; });
  set({ who: nameOf(s), error: null });
  await syncNow();
}

/** 카카오·네이버에서 돌아온 주소인가 */
const cameBack = () => {
  if (!location.pathname.startsWith(BACK_PATH.slice(0, -1))) return null;
  const q = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.slice(1));
  return q.get("error") ?? h.get("error") ? { error: q.get("error") ?? h.get("error") } : q.get("code") ? { error: null } : null;
};

let started = false;
/** 앱 뿌리에서 한 번. 로그인한 적이 없으면 아무것도 받지 않고 끝난다 */
export async function startCloud() {
  if (!CLOUD || started) return;
  started = true;
  const back = cameBack();
  let known = false;
  try { known = !!localStorage.getItem(AUTH_KEY); } catch { /* 저장소를 못 쓰면 로그인도 없다 */ }
  if (back?.error) {
    history.replaceState(history.state, "", BACK_PATH);
    set({ error: back.error === "access_denied" ? "로그인을 취소했습니다." : "로그인하지 못했습니다. 잠시 뒤에 다시 시도해 주세요." });
  }
  if (!known && !(back && !back.error)) { set({ who: null, last: readLink().by ?? null }); return; }
  await listen(!!back && !back.error);
}

let heard = false;
async function listen(fresh = false) {
  if (heard) return;
  heard = true;
  try {
    const c = await db();
    // 콜백 안에서 바로 supabase를 부르면 자물쇠가 엉켜 멈춘다 — 한 박자 뒤에 한다
    c.auth.onAuthStateChange((_, s) => { setTimeout(() => void adopt(s), 0); });
    const { data } = await c.auth.getSession();
    if (fresh && !data.session) {
      history.replaceState(history.state, "", BACK_PATH);
      set({ who: null, error: "로그인하지 못했습니다. 로그인을 시작한 브라우저에서 다시 시도해 주세요." });
    } else if (!data.session) {
      // 로그인해 둔 기기인데 못 들어갔다. 열쇠가 남아 있으면 인터넷 문제라 저절로 다시 붙는다
      set({ who: null, error: localStorage.getItem(AUTH_KEY) ? AWAY : LOST });
    }
  } catch {
    heard = false;
    set({ who: null, error: AWAY });
    return;
  }
  subscribe(soon);
  onDelete((ids) => { if (!ours && state.who) note((l) => { l.gone.push(...ids.filter((id) => l.base[id] !== undefined && !l.gone.includes(id))); }); });
  document.addEventListener("visibilitychange", () => {
    // 폰은 화면을 끄면 언제 다시 켜질지 모른다 — 나갈 때 올리고, 돌아오면 다른 기기의 진행을 받는다
    if (document.hidden ? isDirty(readLink(), getSnapshot()) : Date.now() - (state.at ?? 0) > MOST) void syncNow();
  });
}

export async function login(id: LoginId) {
  set({ busy: true, error: null, news: null });
  try {
    const c = await db();
    const provider = LOGINS.find((l) => l.id === id)!.provider as Provider;
    const { error } = await c.auth.signInWithOAuth({ provider, options: {
      redirectTo: backUrl(),
      // 카카오 계정에는 로그인이 남아 있어, 그냥 두면 로그아웃한 뒤에도 단추만 눌러 들어온다. 로그아웃한 기기에서는 계정을 다시 입력받는다
      ...(id === "kakao" && readLink().left && { queryParams: { prompt: "login" } }),
    } });
    if (error) throw error;
    // 여기서 화면이 넘어간다. 뒤로 돌아왔을 때 단추가 잠겨 있지 않게 푼다
    setTimeout(() => set({ busy: false }), 4000);
  } catch {
    set({ busy: false, error: "로그인 화면을 열지 못했습니다. 인터넷 연결을 확인해 주세요." });
  }
}

let leaving = false;
/** 이 기기에서만 나간다. 선수는 기기에 그대로 남아 비회원으로 이어 한다 */
async function leave() {
  leaving = true;
  try {
    const { error } = await (await db()).auth.signOut({ scope: "local" });
    // 인터넷이 끊겨 있으면 로그인을 남겨 둔다 — 여럿이 쓰는 PC에서는 나갔다고 믿고 자리를 뜬다
    if (error) localStorage.removeItem(AUTH_KEY);
    adopting = "";
    note((k) => { k.left = true; });
    set({ who: null, at: null, news: null, last: readLink().by ?? null });
    // 나갔다는 소식이 한 박자 늦게 온다
    await new Promise((r) => setTimeout(r, 50));
  } finally { leaving = false; }
}

/** 없어진 계정을 이 기기에서도 잊는다. 맞춘 자리를 비워야 다시 가입했을 때 전부 새로 올린다 */
async function forget() {
  writeLink({ user: "", base: {}, gone: [] });
  await leave();
  set({ error: GONE });
}

export async function logout() {
  // 올리지 못한 진행이 있으면 마지막으로 올려 본다
  if (isDirty(readLink(), getSnapshot())) await syncNow();
  set({ busy: true, error: null });
  // 카카오의 "계정과 함께 로그아웃"은 묻는 화면이 떠서 뺐다 — 낯설어 고장으로 읽혔다 (실제로 겪음). 대신 `login`이 다시 입력받는다
  try { await leave(); } catch { set({ error: "로그아웃하지 못했습니다. 다시 시도해 주세요." }); }
  set({ busy: false });
}

/** 탈퇴 — 회원번호와 보관함을 지운다. 기기의 선수는 남는다 */
export async function deleteAccount() {
  await running;
  set({ busy: true, error: null });
  try {
    const { error } = await (await db()).rpc("delete_me");
    if (error) throw error;
    writeLink({ user: "", base: {}, gone: [] });
    await leave();
    set({ news: "계정과 보관함을 지웠습니다. 선수는 이 기기에 남아 있습니다." });
  } catch { set({ error: "계정을 지우지 못했습니다. 다시 시도해 주세요." }); }
  set({ busy: false });
}
