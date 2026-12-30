/**
 * 화면을 어디에 올렸는가. 빌드할 때 환경 변수로 정한다. 비어 있으면 지금처럼 Vercel이다.
 * 처리방침과 방문 통계가 이 값을 따라 바뀐다. 옮기는 순서는 `docs/HOSTING.md`.
 */
export const ON_CLOUDFLARE = process.env.NEXT_PUBLIC_HOST === "cloudflare";

/** Cloudflare Web Analytics의 사이트 토큰. 비면 방문자를 세지 않는다. 공개되는 값이다 */
export const BEACON = process.env.NEXT_PUBLIC_CF_BEACON ?? "";

/**
 * 이사한 새 주소. **옛 주소의 빌드에만** 넣는다.
 * 기록은 주소마다 따로 저장되므로 말없이 넘겨 버리면 키우던 선수가 전부 사라진 것처럼 보인다.
 */
export const MOVED_TO = process.env.NEXT_PUBLIC_TOSS === "1" ? "" : process.env.NEXT_PUBLIC_MOVED_TO ?? "";

/**
 * 로그인과 보관함(Supabase)의 주소와 열쇠. 둘 다 있어야 켜진다 (`docs/CLOUD.md`).
 *
 * `cloud.ts`에 두지 않는다. 그쪽은 `"use client"`라 빌드할 때 그리는 화면(처리방침)이 가져가면
 * 값이 아니라 껍데기를 받아 **꺼 놓아도 늘 켜진 것으로 읽힌다** (실제로 겪음).
 *
 * 토스 번들에는 넣지 않는다. `SITE`처럼 그 자리에서 직접 읽어야 번들에서 빠진다.
 */
export const CLOUD_URL = process.env.NEXT_PUBLIC_TOSS === "1" ? "" : process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
/** 공개 열쇠(publishable)다. **비밀 열쇠(secret · service_role)는 절대 넣지 않는다** — 화면에 그대로 실린다 */
export const CLOUD_KEY = process.env.NEXT_PUBLIC_TOSS === "1" ? "" : process.env.NEXT_PUBLIC_SUPABASE_KEY ?? "";
export const CLOUD = !!CLOUD_URL && !!CLOUD_KEY;
/** 네이버는 검수를 통과해야 아무나 로그인할 수 있다. 그때 `1`로 켠다. 끄면 단추도 처리방침의 문구도 카카오만 남는다 */
export const NAVER = process.env.NEXT_PUBLIC_NAVER_LOGIN === "1";
