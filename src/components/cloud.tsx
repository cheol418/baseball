"use client";

/** 로그인과 보관함의 화면. 규칙은 `lib/cloud.ts`에 있다 */

import Link from "next/link";
import { useEffect, useState } from "react";
import { isHolding } from "@/components/savefull";
import { Section } from "@/components/ui";
import { deleteAccount, login, type LoginId, logout, OPEN_LOGINS, setWatching, startCloud, syncNow, useCloud } from "@/lib/cloud";
import { type Browser, browser } from "@/lib/browser";
import { CLOUD } from "@/lib/host";
import { ask } from "@/lib/toss";

/** 앱 뿌리에 한 번 */
export function CloudRoot() {
  useEffect(() => { setWatching(isHolding); void startCloud(); }, []);
  return null;
}

/** 두 회사가 정한 색이다. 바꾸지 않는다 */
const LOOK: Record<LoginId, { bg: string; ink: string; mark: React.ReactNode }> = {
  kakao: { bg: "#FEE500", ink: "#191919", mark: <path fill="currentColor" d="M12 4C7 4 3 7.200 3 11.100c0 2.500 1.700 4.700 4.200 6l-.9 3.300c-.1.300.3.600.5.400l3.900-2.600c.4 0 .9.100 1.300.100 5 0 9-3.200 9-7.200S17 4 12 4z" /> },
  naver: { bg: "#03C75A", ink: "#FFFFFF", mark: <path fill="currentColor" d="M5 5h5l4.200 6.200V5H19v14h-5l-4.200-6.200V19H5z" /> },
};

const timeOf = (at: number) => new Date(at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });

/** 더보기의 로그인 칸. 켜지 않은 빌드와 토스에서는 통째로 없다 */
export function AccountPanel() {
  const { who, last, busy, at, error, news } = useCloud();
  const [agreed, setAgreed] = useState(false);
  if (!CLOUD) return null;

  const quit = async () => {
    if (await ask("계정과 보관함의 기록을 모두 지울까요? 되돌릴 수 없습니다. 이 기기에 있는 선수는 남습니다.", "계정 삭제")) await deleteAccount();
  };

  return (
    <Section eyebrow="Account" title="선수 보관함">
      <div className="card flex flex-col gap-2.5 px-4 py-4">
        {who === undefined ? (
          <p className="text-[12.5px] text-[var(--ink-3)]">확인하는 중…</p>
        ) : who ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13.5px] font-extrabold">{who}로 로그인했습니다</span>
              <span className="shrink-0 text-[11px] text-[var(--ink-3)]">{busy ? "맞추는 중…" : at ? `${timeOf(at)} 보관` : ""}</span>
            </div>
            <p className="text-[11.5px] leading-relaxed text-[var(--ink-3)]">
              선수와 도감, 홈런 더비 기록을 자동으로 보관합니다. 다른 기기에서 같은 계정으로 로그인하면 이어서 할 수 있습니다. 여기서 선수를 지우면 보관함에서도 지워지고, 로그아웃해도 선수는 이 기기에 남습니다.
            </p>
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => void syncNow()} className="btn btn-primary flex-1 py-2.5 text-[13px] disabled:opacity-40">지금 맞추기</button>
              <button type="button" disabled={busy} onClick={() => void logout()} className="btn btn-ghost flex-1 py-2.5 text-[13px] disabled:opacity-40">로그아웃</button>
            </div>
            <button type="button" disabled={busy} onClick={() => void quit()}
              className="self-center px-3 py-1.5 text-[11.5px] font-bold text-[var(--ink-3)] underline underline-offset-2">계정 삭제</button>
          </>
        ) : (
          <>
            <p className="text-[12.5px] leading-relaxed text-[var(--ink-2)]">
              로그인하면 선수를 보관해 두고 <b>다른 기기에서 이어서</b> 할 수 있습니다. 로그인하지 않아도 게임은 그대로 할 수 있습니다.
            </p>
            {riskText(browser()) && <p className="text-[12px] font-bold leading-relaxed text-[var(--danger)]">{riskText(browser())}</p>}
            <p className="text-[11.5px] leading-relaxed text-[var(--ink-3)]">
              {last ? <>지난번에는 <b>{last}</b>로 로그인했습니다. </> : "지금 이 기기에 있는 선수도 함께 보관합니다. "}{OPEN_LOGINS.length > 1 && "카카오와 네이버는 보관함이 따로이니 늘 같은 곳으로 로그인해 주세요."}
            </p>
            <label className="flex items-start gap-2.5 py-1 text-[12px] leading-relaxed text-[var(--ink-2)]">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-[3px] h-4 w-4 shrink-0 accent-[var(--brand)]" />
              <span>만 14세 이상이며, 회원번호와 게임 기록을 보관하는 데 동의합니다. (<Link href="/privacy/" className="font-bold underline underline-offset-2">자세히</Link>)</span>
            </label>
            {OPEN_LOGINS.map((l) => (
              <button key={l.id} type="button" disabled={!agreed || busy} onClick={() => void login(l.id)}
                className="flex w-full items-center justify-center gap-2 rounded-xl py-3 text-[14px] font-bold disabled:opacity-40"
                style={{ background: LOOK[l.id].bg, color: LOOK[l.id].ink }}>
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>{LOOK[l.id].mark}</svg>
                {l.name} 로그인
              </button>
            ))}
          </>
        )}
        {error && <p role="alert" className="text-[11.5px] font-bold text-[var(--danger)]">⚠ {error}</p>}
        {news && <p role="status" className="text-[11.5px] font-bold text-[var(--brand-2)]">{news}</p>}
      </div>
    </Section>
  );
}

/**
 * 타이틀의 왼쪽 위. 로그인이 더보기 안에만 있어 **있는 줄도 모르고 하게 됐다** (실제로 들은 말).
 * 로그인했는지 확인하는 동안은 비워 둔다 — "로그인"이 떴다가 바뀌면 풀린 줄 안다.
 */
export function LoginChip({ className = "" }: { className?: string }) {
  const { who, error } = useCloud();
  if (!CLOUD || who === undefined) return null;
  return (
    <Link href="/more/" className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] before:absolute before:-inset-1.5 font-extrabold ${className}`}
      style={who ? { background: "rgba(0,0,0,.35)", color: "#fff" } : { background: "#fff", color: "#0b1a2d" }}>
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="12" cy="8" r="4" /><path d="M4.5 20c.8-4 3.7-6 7.5-6s6.7 2 7.5 6" />
      </svg>
      {!who ? "로그인" : error ? "보관함 확인" : `${who} 보관 중`}
    </Link>
  );
}

/** 로그인하지 않으면 기록을 잃을 수 있는 까닭. 그럴 일이 없는 브라우저면 빈 글 */
export const riskText = ({ app, ios }: Browser) => [
  app && `${app} 안에서 키운 선수는 여기에만 저장되어, 다른 브라우저로 열면 보이지 않습니다.`,
  ios && "아이폰과 아이패드는 이 게임을 오래 열지 않으면 저장한 기록을 지울 수 있습니다.",
].filter(Boolean).join(" ");

/** 은퇴 성적표 아래와 스토브리그 — 다 키운 선수를 잃고 싶지 않은 때가 로그인을 권할 때다 */
export function KeepNudge({ risky }: {
  /** 기록을 잃을 수 있는 브라우저에서만 — 해마다 지나는 자리라 누구에게나 띄우면 잔소리가 된다 */
  risky?: boolean;
}) {
  const { who } = useCloud();
  if (!CLOUD || who !== null || (risky && !riskText(browser()))) return null;
  return (
    <Link href="/more/" className="card mt-3 block px-4 py-3 text-center text-[12.5px] font-bold text-[var(--ink-2)]">
      이 선수를 잃어버리지 않게 <span className="text-[var(--brand-2)] underline underline-offset-2">로그인해서 보관하기</span>
    </Link>
  );
}
