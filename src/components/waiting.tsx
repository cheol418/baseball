/**
 * 화면이 뜨기를 기다리는 자리. 아무것도 안 두니 통신이 끊기면 **빈 화면에서 끝났다** (실제로 겪음).
 *
 * 미리 그려 둔 HTML에 들어가므로 스크립트가 하나도 안 와도 보인다. 그래서 다시 여는 것도 단추가 아니라
 * 링크다 — 빈 `href`는 지금 주소를 그대로 다시 연다.
 */
export function Waiting({ dark }: { dark?: boolean }) {
  return (
    <div role="status" className={`waiting px-6 text-center text-[13px] ${dark ? "pb-6 text-white/80" : "py-24 text-[var(--ink-3)]"}`}>
      불러오는 중…
      <div className="waiting-late mt-3">
        <p className="text-[12.5px] leading-relaxed">연결이 느리거나 끊긴 것 같습니다.<br />저장된 선수는 그대로 있습니다.</p>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="" className="btn btn-primary mt-3 inline-block px-6 py-3 text-[13.5px]">다시 열기</a>
      </div>
    </div>
  );
}
