import { ADSENSE } from "@/lib/ads";

export const dynamic = "force-static";

/**
 * 광고를 팔아도 되는 곳의 명단. 애드센스가 이 주소를 직접 읽는다.
 * 게시자 ID를 안 적은 빌드에는 주석 한 줄만 나간다. 끝의 값은 구글의 공용 인증 번호라 누구나 같다.
 */
export function GET() {
  return new Response(ADSENSE
    ? `google.com, ${ADSENSE.replace(/^ca-/, "")}, DIRECT, f08c47fec0942fa0\n`
    : "# 광고를 싣지 않습니다\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
}
