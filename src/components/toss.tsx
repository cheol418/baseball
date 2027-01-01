"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { hasUnsaved } from "@/lib/storage";
import { ask, closeToss, goBack, IN_TOSS, onQuestion, pushBack, questionNow, startToss } from "@/lib/toss";

/**
 * 떠 있는 동안 안드로이드 뒤로가기가 이것을 부른다. 닫을 수 없는 자리에서는 `null`을 준다.
 * 아무도 안 받으면 홈으로, 홈에서는 끝낼지 묻는다 (`TossRoot`). 웹에서는 아무 일도 하지 않는다.
 */
export function useBack(fn: (() => void) | null | undefined) {
  const now = useRef(fn);
  useEffect(() => { now.current = fn; });
  const on = IN_TOSS && !!fn;
  useEffect(() => (on ? pushBack(() => now.current?.()) : undefined), [on]);
}

/** 앱 뿌리에 한 번. 되묻는 창은 웹에서도 쓴다 */
export function TossRoot() {
  return <>{IN_TOSS && <Root />}<Asking /></>;
}

function Root() {
  const path = usePathname();
  const router = useRouter();
  const back = useRef(() => {});
  useEffect(() => {
    back.current = () => {
      if (goBack()) return;
      if (path !== "/") { router.push("/"); return; }
      void ask(hasUnsaved()
        ? "게임을 끝낼까요? 저장 공간이 모자라 저장하지 못한 진행은 사라집니다."
        : "게임을 끝낼까요? 지금까지의 기록은 저장되어 있습니다.", "끝내기").then((yes) => { if (yes) void closeToss(); });
    };
  });
  useEffect(() => startToss(() => back.current()), []);
  return null;
}

function Asking() {
  const q = useSyncExternalStore(onQuestion, questionNow, () => null);
  useBack(q ? () => q.answer(false) : null);
  useEffect(() => {
    if (!q) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") q.answer(false); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [q]);
  if (!q) return null;
  return (
    <div className="fit fixed inset-0 z-[90] flex items-center justify-center bg-black/55 px-5 backdrop-blur-[2px]" onClick={() => q.answer(false)}>
      <div role="alertdialog" aria-modal="true" aria-label={q.text} onClick={(e) => e.stopPropagation()}
        className="pop w-full max-w-[360px] rounded-2xl bg-[var(--surface)] p-5 shadow-2xl">
        <p className="text-[15px] font-extrabold leading-relaxed">{q.text}</p>
        <div className="mt-4 flex gap-2">
          <button type="button" autoFocus onClick={() => q.answer(false)} className="btn btn-ghost flex-1 py-3 text-[14px]">취소</button>
          <button type="button" onClick={() => q.answer(true)} className="btn btn-primary flex-1 py-3 text-[14px]">{q.ok}</button>
        </div>
      </div>
    </div>
  );
}
