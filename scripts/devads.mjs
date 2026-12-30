/**
 * 광고가 켜진 개발 서버.
 *   npm run dev:ads        가짜 광고 — 언제 뜨고 무엇을 주는지 본다
 *   npm run dev:ads:web    구글의 테스트 광고 — 스크립트가 정말 붙는지 본다
 * `이름=값 next dev`는 윈도우의 npm에서 돌지 않아 여기서 넘긴다.
 */
import { spawn } from "node:child_process";

const web = process.argv[2] === "web";
const env = web
  ? { NEXT_PUBLIC_ADS: "web", NEXT_PUBLIC_ADSENSE: process.env.NEXT_PUBLIC_ADSENSE || "ca-pub-1234567890123456", NEXT_PUBLIC_ADSENSE_TEST: "1" }
  : { NEXT_PUBLIC_ADS: "mock" };
spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev"], { stdio: "inherit", env: { ...process.env, ...env } })
  .on("exit", (code) => process.exit(code ?? 0));
