import { holdSound } from "./sound";
import { pushBack } from "./toss";

/**
 * 광고를 부르는 단일 소스. 보상형은 `useRewardedAd`(components/rewardad), 시즌 사이의 전면은 `adbreak.ts`가 쓴다.
 *
 * 빌드할 때 `NEXT_PUBLIC_ADS`가 정한다.
 * - 없음: 광고 없음. **웹(Vercel)은 이 상태다** — 광고 자리는 예전처럼 공짜로 돈다
 * - `mock`: 가짜 광고. 토스 앱 없이 흐름을 본다 (`npm run dev:ads`)
 * - `toss`: 앱인토스 (`npm run build:toss`)
 * - `web`: 구글 애드센스의 게임용 광고(H5 Games Ads). 승인을 받은 뒤에만 켠다 (`docs/ADS.md`)
 */
export type AdMode = "off" | "mock" | "toss" | "web";
const env = process.env.NEXT_PUBLIC_ADS;
export const AD_MODE: AdMode = env === "toss" || env === "mock" || env === "web" ? env : "off";

/** 애드센스 게시자 ID (`ca-pub-…`). 광고를 켜기 전이라도 적어 두면 사이트 확인 태그와 ads.txt가 나간다 */
export const ADSENSE = process.env.NEXT_PUBLIC_ADSENSE || "";

/**
 * 광고 자리마다 콘솔에서 받은 광고 그룹 ID.
 * 비어 있으면 토스가 주는 **테스트 ID**로 돈다 — 개발 중에 진짜 ID를 쓰면 정책 위반이다.
 */
const TEST_ID = "ait-ad-test-rewarded-id";
export const AD_SLOTS = {
  /** 선수 생성 4단계 — 후보 다시 뽑기 */
  reroll: process.env.NEXT_PUBLIC_AD_REROLL || TEST_ID,
} as const;
/**
 * 시즌 사이의 전면 광고. 보상형과 달리 **비어 있으면 자리가 없다** — 테스트 ID로 떨어지지 않는다.
 * (토스에서 볼 때의 테스트 ID는 `scripts/toss.mjs`가 넣는다)
 */
const BREAK_ID = process.env.NEXT_PUBLIC_AD_BREAK || "";
export const HAS_BREAK = AD_MODE === "mock" || AD_MODE === "web" || (AD_MODE === "toss" && !!BREAK_ID);
export type AdSlot = keyof typeof AD_SLOTS;

export interface AdShow {
  /** 끝까지 봤다 — **보상은 여기서만** 준다 */
  onReward: () => void;
  /** 닫혔다. 중간에 닫아도, 띄우지 못했어도 온다 */
  onClose: () => void;
}

/**
 * SDK는 쓸 때 부른다 — 광고 없는 웹에서는 내려받지 않고, 정적 렌더 중에 `window`를 찾다 죽지도 않는다.
 * 토스 앱 밖에서는 `isSupported()`가 거짓을 주는 게 아니라 **던진다** (주입된 상수가 없다).
 */
async function tossAds() {
  const { Ads } = await import("@apps-in-toss/web-framework");
  try {
    return Ads.loadFullScreenAd.isSupported() && Ads.showFullScreenAd.isSupported() ? Ads : null;
  } catch { return null; }
}

/** 이만큼 답이 없으면 못 받은 것으로 본다 — SDK에는 제한이 없어 "광고 준비 중…"에서 영영 멈췄다 (실제로 겪음) */
const LOAD_LIMIT = 10_000;

/**
 * 못 받은 까닭. `blocked`는 토스가 이 앱의 광고를 막아 둔 것(운영 자격 미달)이라 다시 받아도 소용없다.
 * 옛 토스 앱(5.287.0 미만)은 코드를 주지 않아 `failed`로 온다.
 */
export type AdFail = "failed" | "blocked";
const BLOCKED_CODE = 1005;
const failOf = (e: unknown): AdFail =>
  Number((e as { code?: unknown } | null | undefined)?.code) === BLOCKED_CODE ? "blocked" : "failed";

// ── 웹 (구글 Ad Placement API) — https://developers.google.com/ad-placement/apis
interface GoogleBreak {
  type: "reward" | "next"; name: string;
  beforeAd?: () => void; afterAd?: () => void;
  beforeReward?: (show: () => void) => void;
  adViewed?: () => void; adDismissed?: () => void;
  /** 광고가 없었어도 **늘 마지막에** 온다 */
  adBreakDone?: (info: { breakStatus: string }) => void;
}
let google: Promise<(o: object) => void> | null = null;
/** 미리받기까지 끝난 구글. 전면 광고는 이것이 있을 때만 부른다 — 기다렸다 띄우면 경기 도중에 뜬다 */
let googleNow: ((o: object) => void) | null = null;
/** 스크립트는 처음 쓸 때 한 번 받는다. 광고 차단기가 막으면 던진다 — 다음에 다시 해 볼 수 있게 비운다 */
function googleAds() {
  return google ??= new Promise<(o: object) => void>((res, rej) => {
    if (!ADSENSE) { rej(new Error("no client")); return; }
    const w = window as unknown as { adsbygoogle?: object[] };
    const push = (o: object) => { (w.adsbygoogle ??= []).push(o); };
    const tag = document.createElement("script");
    tag.async = true;
    tag.crossOrigin = "anonymous";
    tag.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE}`;
    // 확인용 가짜 광고. 진짜 광고를 직접 눌러 보면 계정이 막힌다
    if (process.env.NEXT_PUBLIC_ADSENSE_TEST === "1") tag.dataset.adbreakTest = "on";
    // 준비됐다는 답 전에 광고를 청하면 곧바로 "없음"이 온다 (실제로 겪음)
    tag.onload = () => push({ preloadAdBreaks: "on", onReady: () => { googleNow = push; res(push); } });
    tag.onerror = () => { google = null; tag.remove(); rej(new Error("blocked")); };
    document.head.append(tag);
  });
}
const googleBreak = async (o: GoogleBreak) => { (await googleAds())(o); };

/** 받아 둔 보상형 하나 — 구글은 광고를 받을 때 띄우는 함수와 답을 함께 건다 */
interface Held { show: () => void; on: AdShow | null }
let held: Held | null = null;
/** 앞 광고를 막 닫은 참이거나 아직 준비 중이면 거절이 온다. 광고가 없는 것과 달라 잠깐 뒤에 다시 청한다 (실제로 겪음) */
const NOT_YET = new Set(["other", "notReady"]);
function loadWebAd(slot: AdSlot, live: () => boolean, onReady: () => void, onFail: () => void, left = 4) {
  held = null;
  const mine: { ad: Held | null } = { ad: null };
  googleBreak({
    type: "reward", name: slot,
    beforeReward: (show) => { mine.ad = held = { show, on: null }; onReady(); },
    adViewed: () => mine.ad?.on?.onReward(),
    // 문서에는 없어도 된다고 적혀 있지만 빼면 통째로 거절한다 (실제로 겪음). 닫힌 뒤의 일은 adBreakDone이 한다
    adDismissed: () => {},
    adBreakDone: ({ breakStatus }) => {
      if (mine.ad) mine.ad.on?.onClose();
      else if (left > 0 && NOT_YET.has(breakStatus)) {
        setTimeout(() => { if (live()) loadWebAd(slot, live, onReady, onFail, left - 1); }, 1500);
      } else onFail();
    },
  }).catch(onFail);
}
/** 받아 둔 광고를 띄운다 (web). 누른 그 자리에서 불러야 한다 — 기다렸다 부르면 구글이 막는다 */
export function showWebAd(on: AdShow) {
  const ad = held;
  held = null;
  if (!ad) { on.onClose(); return; }
  ad.on = on;
  ad.show();
}

/** 미리 받는다. 돌려주는 함수를 부르면 기다리기를 그만둔다 */
export function loadAd(slot: AdSlot, onReady: () => void, onFail: (why: AdFail) => void): () => void {
  let live = true, off = () => {};
  let late: ReturnType<typeof setTimeout> | undefined;
  const stop = () => { live = false; clearTimeout(late); off(); };
  const settle = (fn: () => void) => { if (!live) return; stop(); fn(); };
  if (AD_MODE === "mock") {
    const t = setTimeout(() => settle(onReady), 600);
    off = () => clearTimeout(t);
  } else if (AD_MODE === "web") {
    late = setTimeout(() => settle(() => onFail("failed")), LOAD_LIMIT);
    loadWebAd(slot, () => live, () => settle(onReady), () => settle(() => onFail("failed")));
  } else if (AD_MODE === "toss") {
    late = setTimeout(() => settle(() => onFail("failed")), LOAD_LIMIT);
    void tossAds().then((ads) => {
      if (!live) return;
      if (!ads) { settle(() => onFail("failed")); return; }
      off = ads.loadFullScreenAd({
        options: { adGroupId: AD_SLOTS[slot] },
        onEvent: (e) => { if (e.type === "loaded") settle(onReady); },
        onError: (e) => settle(() => onFail(failOf(e))),
      });
    }).catch((e) => settle(() => onFail(failOf(e))));
  }
  return stop;
}

/** 받아 둔 광고를 띄운다 (toss) */
export function showTossAd(slot: AdSlot, { onReward, onClose }: AdShow) {
  let paid = false, closed = false, off = () => {};
  const close = () => { if (closed) return; closed = true; off(); onClose(); };
  void tossAds().then((ads) => {
    if (!ads) { close(); return; }
    off = ads.showFullScreenAd({
      options: { adGroupId: AD_SLOTS[slot] },
      onEvent: (e) => {
        if (e.type === "userEarnedReward" && !paid) { paid = true; onReward(); }
        if (e.type === "dismissed" || e.type === "failedToShow") close();
      },
      onError: close,
    });
  }).catch(close);
}

// ── 시즌 사이의 전면 광고
let breakReady = false, breakLoading = false;

/** 토스는 미리 받아 둔 것만 띄울 수 있다. 못 받으면 조용히 넘어간다 — 다음 자리에서 다시 받는다 */
export function loadBreak() {
  if (AD_MODE === "web") { googleAds().catch(() => {}); return; }
  if (AD_MODE !== "toss" || !HAS_BREAK || breakReady || breakLoading) return;
  breakLoading = true;
  const settle = (ok: boolean) => { breakLoading = false; breakReady = ok; };
  void tossAds().then((ads) => {
    if (!ads) { settle(false); return; }
    let off = () => {};
    off = ads.loadFullScreenAd({
      options: { adGroupId: BREAK_ID },
      onEvent: (e) => { if (e.type === "loaded") { off(); settle(true); } },
      onError: () => { settle(false); },
    });
  }).catch(() => settle(false));
}

/** 광고가 떠 있는 동안만 소리와 뒤로가기를 붙든다. 놓는 함수는 몇 번 불러도 된다 */
function holdGame() {
  holdSound(true);
  const back = pushBack(() => {});
  let done = false;
  const free = () => {
    if (done) return;
    done = true;
    document.removeEventListener("pointerdown", free, true);
    holdSound(false);
    back();
  };
  // 닫혔다는 소식이 안 오는 토스 앱이 있다(5.255.0 · 광고를 눌러 나간 경우). 우리 화면이 눌렸으면 광고는 없는 것이다
  document.addEventListener("pointerdown", free, true);
  return free;
}

/**
 * 전면 광고를 띄운다. **게임은 기다리지 않는다** — 화면을 먼저 넘기고 그 위에 뜬다.
 * 광고가 없거나 실패해도 아무 일도 일어나지 않는다. `onShown`은 정말 떴을 때만 온다.
 */
export function showBreak(name: string, onShown: () => void) {
  let free = () => {};
  const shown = () => { free = holdGame(); onShown(); };
  if (AD_MODE === "mock") { shown(); mockBreak(() => free()); return; }
  if (AD_MODE === "web") {
    googleNow?.({ type: "next", name, beforeAd: shown, afterAd: () => free() } satisfies GoogleBreak);
    return;
  }
  if (AD_MODE !== "toss" || !breakReady) return;
  breakReady = false;
  void tossAds().then((ads) => {
    if (!ads) return;
    let up = false, off = () => {};
    const end = () => { off(); free(); loadBreak(); };
    off = ads.showFullScreenAd({
      options: { adGroupId: BREAK_ID },
      onEvent: (e) => {
        if (e.type === "show" && !up) { up = true; shown(); }
        if (e.type === "dismissed" || e.type === "failedToShow") end();
      },
      onError: end,
    });
  }).catch(() => free());
}

/** 가짜 전면 광고 (`npm run dev:ads`) */
function mockBreak(onClose: () => void) {
  const el = document.createElement("button");
  el.type = "button";
  el.textContent = "테스트 전면 광고 — 눌러서 닫기";
  el.style.cssText = "position:fixed;inset:0;z-index:95;background:#000;color:#fff;font-size:16px;font-weight:800";
  el.onclick = () => { el.remove(); onClose(); };
  document.body.append(el);
}
