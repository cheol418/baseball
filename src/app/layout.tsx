import type { Metadata, Viewport } from "next";
import { Black_Han_Sans, Oswald } from "next/font/google";
import { SaveGuard } from "@/components/savefull";
import { SoundRoot } from "@/components/sound";
import { Visits } from "@/components/visits";
import { TossRoot } from "@/components/toss";
import { IN_TOSS } from "@/lib/toss";
import "./globals.css";
import "./toss.css";

/**
 * 숫자 전용 서체.
 *
 * 전광판과 유니폼 등번호는 좁고 각진 글자를 쓴다. 본문은 그대로 두고
 * **숫자만** 갈아 끼우면 기록 화면이 단번에 야구장처럼 읽힌다.
 * 한글 글리프가 없으므로 반드시 본문 서체를 뒤에 깔아둔다.
 */
const scoreboard = Oswald({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-scoreboard",
  display: "swap",
});

/** 타이틀 로고와 메뉴 단추. 한글은 조각으로 나뉘어 오므로 미리 받지 않는다 */
const logo = Black_Han_Sans({ weight: "400", subsets: ["latin"], variable: "--font-logo", display: "block", preload: false });

export const metadata: Metadata = {
  title: "야구는 9회말 2아웃부터 — 야구선수 커리어 시뮬레이션",
  description: "고교 3학년부터 드래프트, 프로 시즌, FA, 은퇴까지. 9회말 2아웃에서도 커리어는 뒤집힙니다.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#0e2a4d",
  // 토스에서는 상태바 밑까지 그리고(toss.css), 손가락으로 벌려 키우지 않는다
  ...(IN_TOSS && { viewportFit: "cover" as const, userScalable: false }),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" data-toss={IN_TOSS ? "" : undefined} className={`${scoreboard.variable} ${logo.variable}`}>
      <body>
        <SoundRoot />
        <div className="app-shell">{children}</div>
        <SaveGuard />
        <TossRoot />
        <Visits />
      </body>
    </html>
  );
}
