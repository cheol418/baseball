/** 가이드와 처리방침 — 읽는 글의 틀. 서버에서 그려 두므로 자바스크립트 없이도 글이 다 보인다 */

import Link from "next/link";
import type { ReactNode } from "react";
import { HomeNav } from "@/components/homenav";
import { AppBar } from "@/components/ui";
import { GUIDES, guideHref } from "@/lib/guide";

export function Doc({ title, back, children }: { title: string; back: string; children: ReactNode }) {
  return (
    <main className="screen">
      <AppBar title={title} back={back} />
      <article className="flex flex-1 flex-col gap-6 px-4 py-5">{children}</article>
      <HomeNav current="more" />
    </main>
  );
}

/** 가이드 한 장 — 여는 글과 앞뒤 장 */
export function Guide({ slug, lead, children }: { slug: string; lead: ReactNode; children: ReactNode }) {
  const at = GUIDES.findIndex((g) => g.slug === slug);
  const prev = GUIDES[at - 1], next = GUIDES[at + 1];
  return (
    <Doc title={GUIDES[at].title} back="/guide/">
      <p className="text-[14px] font-bold leading-relaxed">{lead}</p>
      {children}
      <nav aria-label="가이드 이동" className="grid grid-cols-2 gap-2 text-[12.5px]">
        {prev ? <Link href={guideHref(prev.slug)} className="btn btn-ghost px-2 py-3">← {prev.title}</Link> : <span />}
        {next
          ? <Link href={guideHref(next.slug)} className="btn btn-primary px-2 py-3">{next.title} →</Link>
          : <Link href="/create/" className="btn btn-primary px-2 py-3">선수 만들러 가기</Link>}
      </nav>
    </Doc>
  );
}

export function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5 text-[13px] leading-relaxed text-[var(--ink-2)]">
      <h2 className="text-[17px] font-extrabold tracking-tight text-[var(--ink)]">{title}</h2>
      {children}
    </section>
  );
}

/** 이름과 설명을 줄줄이 */
export function Rows({ items }: { items: { name: string; desc: ReactNode; note?: string }[] }) {
  return (
    <dl className="card divide-y divide-[var(--line)] px-4">
      {items.map((x) => (
        <div key={x.name} className="py-2.5">
          <dt className="flex items-baseline justify-between gap-3">
            <span className="text-[13px] font-extrabold text-[var(--ink)]">{x.name}</span>
            {x.note && <span className="shrink-0 text-[11px] font-bold text-[var(--ink-3)]">{x.note}</span>}
          </dt>
          <dd className="mt-0.5 text-[12.5px]">{x.desc}</dd>
        </div>
      ))}
    </dl>
  );
}
