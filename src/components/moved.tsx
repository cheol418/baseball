"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { backupSaid, downloadBackup } from "@/components/backup";
import { useCloud } from "@/lib/cloud";
import { CLOUD, MOVED_TO } from "@/lib/host";
import { useGames } from "@/lib/storage";

/** 옛 주소의 첫 화면에 뜨는 이사 안내. 자동으로 넘기지 않는다 — 기록을 먼저 챙겨야 한다 */
export function MovedRoot() {
  return MOVED_TO ? <Moved /> : null;
}

function Moved() {
  const { games, hydrated } = useGames();
  const { who, at, error } = useCloud();
  const [closed, setClosed] = useState(false);
  const [said, setSaid] = useState<ReturnType<typeof backupSaid>>(null);
  if (usePathname() !== "/" || !hydrated || closed) return null;

  // 로그인만 되고 아직 못 올렸으면 보관된 것이 아니다
  const kept = !!who && !!at && !error;
  const safe = !games.length || kept;
  return (
    <div role="dialog" aria-modal="true" aria-label="주소가 바뀌었습니다"
      className="fit fixed inset-0 z-[65] flex items-center justify-center bg-black/55 px-5 backdrop-blur-[2px]">
      <div className="pop w-full max-w-[420px] rounded-2xl bg-[var(--surface)] p-5 text-[var(--ink)] shadow-2xl">
        <div className="eyebrow">Moved</div>
        <h3 className="mt-0.5 text-[17px] font-black">주소가 바뀌었습니다</h3>
        <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--ink-2)]">
          새 주소는 <b>{MOVED_TO.replace(/^https?:\/\//, "")}</b>입니다.{" "}
          {!games.length ? "앞으로는 그곳에서 만나요."
            : kept ? `${who}로 보관한 선수는 새 주소에서 같은 계정으로 로그인하면 그대로 이어집니다.`
            : `이 기기에 있는 선수 ${games.length}명은 저절로 따라가지 않습니다. 먼저 ${CLOUD ? "로그인해서 보관하거나 " : ""}파일로 내보낸 뒤, 새 주소의 더보기에서 ${CLOUD ? "로그인하거나 " : ""}가져오세요.`}
        </p>
        <div className="mt-4 flex flex-col gap-2">
          {!safe && CLOUD && <Link href="/more/" className="btn btn-primary w-full py-3 text-[13px]">로그인해서 보관하기</Link>}
          {!safe && (
            <button type="button" onClick={async () => setSaid(backupSaid(await downloadBackup()))} className={`btn w-full py-3 text-[13px] ${CLOUD ? "btn-ghost" : "btn-primary"}`}>
              파일로 내보내기
            </button>
          )}
          {said && <p role="status" className={`text-[12px] font-bold ${said.ok ? "text-[var(--brand-2)]" : "text-[var(--danger)]"}`}>{said.text}</p>}
          <a href={MOVED_TO} className={`btn w-full py-3 text-[13px] ${safe ? "btn-primary" : "btn-ghost"}`}>새 주소로 가기</a>
          <button type="button" onClick={() => setClosed(true)} className="py-2 text-[12px] font-bold text-[var(--ink-3)]">여기서 조금 더 하기</button>
        </div>
      </div>
    </div>
  );
}
