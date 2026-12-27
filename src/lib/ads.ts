/**
 * 보상형 광고 — 광고를 부르는 단일 소스. 화면은 `useRewardedAd`(components/rewardad)만 쓴다.
 *
 * 빌드할 때 `NEXT_PUBLIC_ADS`가 정한다.
 * - 없음: 광고 없음. **웹(Vercel)은 이 상태다** — 광고 자리는 예전처럼 공짜로 돈다
 * - `mock`: 가짜 광고. 토스 앱 없이 흐름을 본다 (`npm run dev:ads`)
 * - `toss`: 앱인토스 (`npm run build:toss`)
 */
export type AdMode = "off" | "mock" | "toss";
const env = process.env.NEXT_PUBLIC_ADS;
export const AD_MODE: AdMode = env === "toss" || env === "mock" ? env : "off";

/**
 * 광고 자리마다 콘솔에서 받은 광고 그룹 ID.
 * 비어 있으면 토스가 주는 **테스트 ID**로 돈다 — 개발 중에 진짜 ID를 쓰면 정책 위반이다.
 */
const TEST_ID = "ait-ad-test-rewarded-id";
export const AD_SLOTS = {
  /** 선수 생성 4단계 — 후보 다시 뽑기 */
  reroll: process.env.NEXT_PUBLIC_AD_REROLL || TEST_ID,
} as const;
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

/** 미리 받는다. 돌려주는 함수를 부르면 기다리기를 그만둔다 */
export function loadAd(slot: AdSlot, onReady: () => void, onFail: (why: AdFail) => void): () => void {
  let live = true, off = () => {};
  let late: ReturnType<typeof setTimeout> | undefined;
  const stop = () => { live = false; clearTimeout(late); off(); };
  const settle = (fn: () => void) => { if (!live) return; stop(); fn(); };
  if (AD_MODE === "mock") {
    const t = setTimeout(() => settle(onReady), 600);
    off = () => clearTimeout(t);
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
