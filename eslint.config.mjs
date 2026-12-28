import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // 다른 브랜치의 작업 폴더 — 그 안의 빌드 결과물까지 읽어 오류 1,322개가 떴다
    ".claude/worktrees/**",
  ]),
]);

export default eslintConfig;
