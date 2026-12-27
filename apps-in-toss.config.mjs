import { defineConfig } from "@apps-in-toss/web-framework/config";

/**
 * 앱인토스 설정. 업로드 파일은 `npm run build:toss*`가 만든다 (scripts/toss.mjs).
 *
 * `appName`은 **콘솔에 등록한 앱 이름과 글자까지 같아야** 올라간다 (영문 소문자·숫자·하이픈).
 * 비어 있으면 빌드가 멈춘다 — 아무 이름이나 넣어 두면 남의 앱 이름일 수 있다.
 */
export default defineConfig({
  appName: "",
  permissions: [],
  webBundleDir: "out",
});
