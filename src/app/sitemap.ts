import type { MetadataRoute } from "next";
import { SITE } from "@/lib/card";
import { GUIDES, guideHref } from "@/lib/guide";

export const dynamic = "force-static";

/** 누가 열어도 같은 것이 보이는 화면만 적는다 — 선수단·전당은 처음 온 사람에게 비어 있다. 토스에서는 주소가 없어 빈다 */
export default function sitemap(): MetadataRoute.Sitemap {
  if (!SITE) return [];
  return ["/", "/guide/", ...GUIDES.map((g) => guideHref(g.slug)), "/create/", "/derby/", "/codex/", "/privacy/"]
    .map((path) => ({ url: SITE + path }));
}
