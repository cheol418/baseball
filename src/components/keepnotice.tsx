"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { riskText } from "@/components/cloud";
import { browser } from "@/lib/browser";
import { useCloud } from "@/lib/cloud";
import { CLOUD, MOVED_TO } from "@/lib/host";
import { useGames } from "@/lib/storage";
import { IN_TOSS } from "@/lib/toss";

const KEY = "slb:keep-told";
const told = () => { try { return !!localStorage.getItem(KEY); } catch { return true; } };

/**
 * 기록을 잃을 수 있는 브라우저(아이폰 · 앱 안의 브라우저)에서 **한 번만** 알린다.
 * 한 시즌이라도 치른 선수가 있고 로그인하지 않았을 때, 타이틀로 돌아온 자리에서 말한다 —
 * 시작하기도 전에 물으면 무엇을 지키라는 말인지 모른다.
 */
export function KeepRoot() {
  return IN_TOSS || MOVED_TO ? null : <Keep />;
}

function Keep() {
  const { games, hydrated } = useGames();
  const { who } = useCloud();
  const [closed, setClosed] = useState(false);
  if (usePathname() !== "/" || !hydrated || closed || (CLOUD && who !== null)) return null;
  const at = browser(), risk = riskText(at);
  if (!risk || !games.some((g) => g.seasons.length > 0) || told()) return null;

  const close = () => { try { localStorage.setItem(KEY, "1"); } catch { /* 다음에 또 알린다 */ } setClosed(true); };
  return (
    <div role="dialog" aria-modal="true" aria-label="선수 보관 안내"
      className="fit fixed inset-0 z-[65] flex items-center justify-center bg-black/55 px-5 backdrop-blur-[2px]">
      <div className="pop w-full max-w-[420px] rounded-2xl bg-[var(--surface)] p-5 text-[var(--ink)] shadow-2xl">
        <div className="eyebrow">Keep</div>
        <h3 className="mt-0.5 text-[17px] font-black">키운 선수를 보관해 두세요</h3>
        <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--ink-2)]">
          {risk} {CLOUD ? <b>로그인하면 보관함에 남아 어디서나 이어집니다.</b> : <b>더보기에서 파일로 내보내 둘 수 있습니다.</b>}
        </p>
        <Link href="/more/" onClick={close} className="btn btn-primary mt-4 block w-full py-3 text-center text-[13.5px]">{CLOUD ? "로그인해서 보관하기" : "파일로 내보내기"}</Link>
        <button type="button" onClick={close} className="mt-1 w-full py-2.5 text-[12px] font-bold text-[var(--ink-3)]">나중에 하기</button>
      </div>
    </div>
  );
}
