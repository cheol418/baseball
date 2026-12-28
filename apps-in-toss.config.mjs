import { defineConfig } from "@apps-in-toss/web-framework/config";

/**
 * 앱인토스 설정. 업로드 파일은 `npm run build:toss*`가 만든다 (scripts/toss.mjs).
 *
 * `appName`은 **콘솔에 등록한 앱 이름과 글자까지 같아야** 올라간다 (영문 소문자·숫자·하이픈).
 * 비어 있으면 빌드가 멈춘다 — 아무 이름이나 넣어 두면 남의 앱 이름일 수 있다.
 */
export default defineConfig({
  appName: "",
  // 은퇴 성적표의 "기록 복사"
  permissions: [{ name: "clipboard", access: "write" }],
  // 게임은 더보기 · X 단추만 화면 위에 뜬다. 우리 머리가 어두우니 단추는 밝게. 그 자리는 src/app/toss.css가 비운다
  navigationBar: { withBackButton: false, withHomeButton: false, withTitle: false, transparentBackground: true, theme: "dark" },
  // 끌어 치는 게임이라 화면이 튕기거나 옆으로 넘어가면 안 된다
  webView: { bounces: false, overScrollMode: "never", pullToRefreshEnabled: false, allowsBackForwardNavigationGestures: false, allowsInlineMediaPlayback: true },
  webBundleDir: "out",
});
