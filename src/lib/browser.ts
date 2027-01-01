/**
 * 어떤 브라우저에서 열었는가 — 앱 안의 브라우저(스레드 · 카카오톡 …)와 아이폰에서만 다른 것.
 *
 * 앱 안의 브라우저는 앱마다 다르다. 확인창이 안 뜨고, 내려받기가 말없이 사라지고, 저장소가 사파리와 따로다.
 * 여기서는 **이름만 알아낸다.** 되는지 안 되는지는 해 보고 정한다 (`savefile.ts`).
 */
export interface Browser {
  /** 앱 안의 브라우저면 그 앱의 이름. 모르는 앱은 "이 앱" */
  app: string | null;
  /** 아이폰 · 아이패드 — 한동안 안 들어오면 저장한 것을 지운다 */
  ios: boolean;
}

const APPS: readonly (readonly [RegExp, string])[] = [
  [/Barcelona/, "스레드"], [/Instagram/, "인스타그램"], [/KAKAOTALK/i, "카카오톡"], [/NAVER\(/i, "네이버 앱"],
  [/FBAN|FBAV|FB_IAB/, "페이스북"], [/\bLine\//i, "라인"], [/DaumApps/i, "다음 앱"], [/everytimeApp/i, "에브리타임"],
];

/** `standalone`은 홈 화면에 꺼내 둔 것 — 사파리와 따로 세므로 저절로 지워지지 않는다 */
export function readBrowser(ua: string, touch = 0, standalone = false): Browser {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1);
  const named = APPS.find(([re]) => re.test(ua))?.[1];
  // 이름을 모르는 앱 — 아이폰은 "Safari/"가 빠지고, 안드로이드는 "; wv"가 붙는다
  const nameless = ios ? !/Safari\//.test(ua) && !standalone : /; wv\)/.test(ua);
  return { app: named ?? (nameless ? "이 앱" : null), ios: ios && !standalone };
}

const NOWHERE: Browser = { app: null, ios: false };
let known: Browser | null = null;
export function browser(): Browser {
  if (typeof navigator === "undefined") return NOWHERE;
  return known ??= readBrowser(navigator.userAgent, navigator.maxTouchPoints, (navigator as { standalone?: boolean }).standalone === true);
}
