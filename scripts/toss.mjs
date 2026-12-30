/**
 * 앱인토스에 올릴 파일(.ait)을 만든다. **올리지는 않는다** — 끝에 올리는 명령을 알려준다.
 *
 *   npm run build:toss:test    테스트 광고 — 토스 앱에서 확인할 때
 *   npm run build:toss:noads   광고 없음  — 광고 자격(자연 유입 500명)을 채우기 전의 출시
 *   npm run build:toss         진짜 광고 — 출시
 *
 * 셋은 겉으로 똑같아 보여 섞이면 모르고 올린다. 진짜 ID로 시험하면 정책 위반이고,
 * 테스트 ID로 출시하면 수익이 없다. 그래서 만들기 전에 ID를, 만든 뒤에 번들 안을 본다.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import nextEnv from "@next/env";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TEST_PREFIX = "ait-ad-test-";
/** 비워 두면 그 자리 없이 나가는 광고 — 시험할 때 쓸 테스트 ID */
const OPTIONAL = { NEXT_PUBLIC_AD_BREAK: "ait-ad-test-interstitial-id" };
/** 토스가 받는 크기 (압축을 푼 기준) */
const LIMIT_MB = 100;
const MODES = { release: "진짜 광고 (출시용)", test: "테스트 광고 (확인용)", noads: "광고 없음 (출시용)" };

const stop = (...lines) => { console.error(`\n✕ ${lines.join("\n  ")}\n`); process.exit(1); };
/** `npx`로 부르면 윈도우에서는 찾지 못하고 멈춘다 (실제로 겪음) — node로 바로 연다 */
const BIN = { next: "node_modules/next/dist/bin/next", ait: "node_modules/@apps-in-toss/cli/dist/index.js" };
const run = (args, env = {}) => {
  const r = spawnSync(process.execPath, [path.join(ROOT, BIN[args[0]]), ...args.slice(1)], { cwd: ROOT, stdio: "inherit", env: { ...process.env, ...env } });
  if (r.status !== 0) stop(`\`${args.join(" ")}\`가 실패했습니다. 파일을 만들지 않았습니다.`);
};

const mode = process.argv[2] ?? "release";
if (!(mode in MODES)) stop(`모르는 방식입니다: ${mode}`, `쓸 수 있는 것: ${Object.keys(MODES).join(" · ")}`);

// ── 만들기 전에
const { default: config } = await import(pathToFileURL(path.join(ROOT, "apps-in-toss.config.mjs")).href);
const { appName, webBundleDir } = config;
if (!appName) stop("앱 이름이 비어 있습니다.", "앱인토스 콘솔에 앱을 등록하고, 그 이름을 apps-in-toss.config.mjs의 appName에 적으세요.");
if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(appName)) stop(`앱 이름은 영문 소문자·숫자·하이픈만 씁니다: ${appName}`);

// 광고 자리는 ads.ts가 단일 소스다 — 자리를 늘리면 여기서도 저절로 묻는다
const source = fs.readFileSync(path.join(ROOT, "src/lib/ads.ts"), "utf8");
const slots = [...new Set([...source.matchAll(/process\.env\.(NEXT_PUBLIC_AD_[A-Z0-9_]+)/g)].map((m) => m[1]))];
if (!slots.length) stop("src/lib/ads.ts에서 광고 자리를 찾지 못했습니다.");

nextEnv.loadEnvConfig(ROOT, false, { info() {}, error: console.error });
// NEXT_PUBLIC_TOSS는 광고와 따로다 — 광고 없이 내도 토스 단추 자리 · 뒤로가기 · 파일 저장은 토스 것이어야 한다 (lib/toss.ts)
const env = { NEXT_PUBLIC_TOSS: "1", NEXT_PUBLIC_ADS: mode === "noads" ? "off" : "toss",
  // 웹 광고의 설정이 .env.local에서 새어 들지 않게 비운다
  NEXT_PUBLIC_ADSENSE: "",
  // 로그인도 웹 것이다. 토스 안에서 카카오·네이버 로그인이 되는지 확인하지 못해 뺀다 (docs/CLOUD.md)
  NEXT_PUBLIC_SUPABASE_URL: "", NEXT_PUBLIC_SUPABASE_KEY: "", NEXT_PUBLIC_HOST: "" };
// 비우면 ads.ts가 테스트 ID를 쓴다. 빈 값도 넘겨야 .env.local에 적힌 진짜 ID가 새어 들지 않는다
for (const k of slots) env[k] = mode === "release" ? (process.env[k] ?? "").trim() : mode === "test" ? OPTIONAL[k] ?? "" : "";
if (mode === "release") {
  const empty = slots.filter((k) => !env[k] && !(k in OPTIONAL));
  if (empty.length) stop(`진짜 광고 ID가 없습니다: ${empty.join(", ")}`, "콘솔에서 받은 광고 그룹 ID를 .env.local에 적으세요.", "아직 광고를 못 연다면 npm run build:toss:noads로 만드세요.");
  for (const k of slots) if (!env[k]) console.log(`! ${k}가 비어 있어 이 광고 자리는 빠집니다.`);
  const fake = slots.filter((k) => env[k].startsWith(TEST_PREFIX));
  if (fake.length) stop(`테스트 ID로는 출시할 수 없습니다: ${fake.join(", ")}`, "확인용은 npm run build:toss:test로 만드세요.");
}

const git = (...a) => spawnSync("git", a, { cwd: ROOT, encoding: "utf8" }).stdout?.trim() ?? "";
const dirty = git("status", "--porcelain");
console.log(`\n■ ${appName} · ${MODES[mode]}`);

// ── 만든다
const out = path.join(ROOT, webBundleDir);
run(["next", "build"], env);

// ── 만든 뒤에 번들 안을 본다
const files = fs.readdirSync(out, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name));
const js = files.filter((f) => f.endsWith(".js")).map((f) => fs.readFileSync(f, "utf8"));
const has = (s) => js.some((t) => t.includes(s));
if (mode === "release") {
  const lost = slots.filter((k) => env[k] && !has(env[k]));
  if (lost.length) stop(`번들에 진짜 광고 ID가 없습니다: ${lost.join(", ")}`);
  if (has(TEST_PREFIX)) stop("번들에 테스트 광고 ID가 남아 있습니다.");
}
if (mode === "test" && !has(TEST_PREFIX)) stop("번들에 테스트 광고 ID가 없습니다.");
if (mode === "test") {
  const lost = Object.values(OPTIONAL).filter((id) => !has(id));
  if (lost.length) stop(`번들에 테스트 광고 ID가 없습니다: ${lost.join(", ")}`);
}
// 빌드가 값을 못 박지 못했으면 광고가 꺼진 채 나간다
if (js.some((t) => /env\.NEXT_PUBLIC_ADS\b/.test(t))) stop("광고 설정이 번들에 들어가지 않았습니다 (NEXT_PUBLIC_ADS).");
const mb = files.reduce((n, f) => n + fs.statSync(f).size, 0) / 1024 / 1024;
if (mb > LIMIT_MB) stop(`번들이 ${mb.toFixed(1)}MB입니다. 토스는 ${LIMIT_MB}MB까지 받습니다.`);

// 웹용 HTML에도 `data-toss`라는 글자는 들어 있다 (값이 비어 있을 뿐) — 태그에 붙었는지를 본다
if (!files.some((f) => f.endsWith("index.html") && /<html[^>]*data-toss/.test(fs.readFileSync(f, "utf8")))) stop("토스용 화면으로 만들어지지 않았습니다 (NEXT_PUBLIC_TOSS).");

// ── 싼다. 이름에 방식을 적어 따로 둔다 — `ait deploy`는 루트에서 처음 본 .ait를 올려 버린다
const made = path.join(ROOT, `${appName}.ait`);
fs.rmSync(made, { force: true });
run(["ait", "build"]);
if (!fs.existsSync(made)) stop(`${path.basename(made)}가 만들어지지 않았습니다.`);
const rel = path.join("toss", `${appName}-${mode}.ait`);
fs.mkdirSync(path.join(ROOT, "toss"), { recursive: true });
fs.renameSync(made, path.join(ROOT, rel));

console.log(`\n✓ ${rel} — ${MODES[mode]} · 풀면 ${mb.toFixed(1)}MB · 커밋 ${git("rev-parse", "--short", "HEAD") || "없음"}`);
if (dirty) console.log(`! 커밋하지 않은 변경이 들어 있습니다:\n${dirty.split("\n").map((l) => `    ${l.trim()}`).join("\n")}`);
console.log(`\n올리려면 (API 키는 처음 한 번 \`npx ait token add\`로 넣습니다)\n  npx ait deploy --location ${rel}\n`);
