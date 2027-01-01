"use client";

/**
 * 화면이 멈췄을 때. 없으면 Next의 영어 화면("This page couldn't load")이 뜬다 (실제로 겪음).
 * 대개 새로 배포한 사이에 옛 조각을 찾다 생기므로, 통째로 다시 여는 것이 먼저다.
 */
export function Broken() {
  return (
    <main className="px-5 py-20 text-center">
      <div className="text-[40px] leading-none">⚾</div>
      <h1 className="mt-3 text-[17px] font-black">화면을 열지 못했습니다</h1>
      <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--ink-2)]">저장된 선수는 그대로 있습니다. 다시 열면 이어서 할 수 있습니다.</p>
      <button type="button" onClick={() => location.reload()} className="btn btn-primary mt-5 w-full py-3 text-[14px]">다시 열기</button>
      {/* 여기서는 앱이 멈춰 있다. 화면만 갈아 끼우지 않고 새로 연다 */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/" className="btn btn-ghost mt-2 block w-full py-3 text-[14px]">홈으로</a>
    </main>
  );
}
