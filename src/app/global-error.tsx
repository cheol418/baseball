"use client";

import { Broken } from "@/components/broken";
import "./globals.css";

/** 앱 뿌리에서 멈췄을 때. 뿌리를 통째로 갈아 끼우므로 html과 body도 여기서 그린다 */
export default function GlobalError() {
  return (
    <html lang="ko">
      <body>
        <div className="app-shell"><Broken /></div>
      </body>
    </html>
  );
}
