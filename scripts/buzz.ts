/**
 * 기사·댓글 검수 — **댓글이 그달 기록과 어긋나지 않는가.**
 *
 * 무홈런인 달에 "넘어가는 순간 소리부터 다름"이 달리면 그 자리에서
 * 몰입이 깨진다. 풀이 커질수록 이런 조합은 반드시 생기므로, 자동 플레이로
 * 커리어를 끝까지 돌려 **모든 달의 기사와 댓글을 그달 기록과 대조**한다.
 *
 * ## 검사는 풀과 독립이다
 *
 * `buzz.ts`의 `when`을 그대로 다시 부르면 아무것도 못 잡는다 — 통과한 것만
 * 모아놓고 통과했는지 묻는 꼴이다. 그래서 여기 규칙은 **댓글 글자**를 읽는다.
 * "홈런"이라는 말이 들어 있으면 그달 홈런이 1개 이상이어야 한다, 식이다.
 * `when`을 잘못 적으면 여기서 걸린다.
 *
 * 보는 것
 *   ① 기록 ↔ 댓글 모순 (0건이어야 한다)
 *   ② 레벨 누수 — 2군 말이 1군에, 1군 말이 2군에 (0건)
 *   ③ 타자/투수 누수 (0건)
 *   ④ 빈칸 — null·undefined·NaN이 문구에 박히는가 (0건)
 *   ⑤ 다양성 — 커리어당 서로 다른 댓글 수, 가장 흔한 댓글의 비중
 *   ⑦ 연속한 두 달의 댓글이 글자까지 같은 비율 (5% 이하)
 *   ⑥ 죽은 댓글 — 한 번도 안 뜨는 항목 (조건이 너무 빡빡하다는 뜻)
 */
import { RNG } from "../src/lib/rng";
import { rollCandidate } from "../src/lib/player";
import { newGame } from "../src/lib/career";
import { mergeLines } from "../src/lib/sim";
import { ALL_SAY, buzzOf, factsOf, type BuzzCtx, type Facts } from "../src/lib/buzz";
import { autoPlay } from "./autoplay";
import type { GameState, StatLine } from "../src/lib/types";

const ARCH = [
  ["HITTER", "CF", "toolsy"], ["HITTER", "1B", "slugger"],
  ["HITTER", "C", "contact"], ["HITTER", "SS", "speedster"],
  ["HITTER", "DH", "slugger"], ["HITTER", "2B", "contact"],
  ["PITCHER", "SP", "power_p"], ["PITCHER", "SP", "control_p"],
  ["PITCHER", "CP", "strikeout_p"], ["PITCHER", "RP", "ground_p"],
] as const;
const N = 90;

/* ------------------------------------------------------------------ */
/* 글자를 읽는 규칙 — 풀과 독립                                          */
/* ------------------------------------------------------------------ */

type Rule = { what: string; hit: RegExp; ok: (f: Facts) => boolean; except?: RegExp };

const RULES: Rule[] = [
  /*
   * `0홈런`은 **기록을 그대로 적은 것**이지 홈런 이야기가 아니다.
   * 빼지 않으면 사실을 적은 기사 제목이 전부 모순으로 잡힌다 (실제로 겪음: 386건).
   */
  { what: "홈런 이야기", hit: /홈런|넘어가는|넘겼|넘기는|담장을/, except: /0홈런|장타가 한 개도/, ok: (f) => f.hr >= 1 || !f.hitter },
  { what: "도루 이야기", hit: /도루|2루는 간/, ok: (f) => f.sb + f.cs >= 1 },
  { what: "세이브 이야기", hit: /세이브|9회에 나오면|뒷문/, ok: (f) => f.sv >= 1 },
  { what: "홀드·필승조 이야기", hit: /홀드|필승조/, ok: (f) => f.hld >= 1 },
  { what: "선발 이야기", hit: /선발이 길게|이닝을 먹어주|타순 한 바퀴|5회만 되면|선발 예고/, ok: (f) => f.starter },
  { what: "결장 이야기", hit: /이름이 없|경기를 못 뛰면|복귀 소식|제대로 낫고|빈자리가 보인|타순에 구멍/, ok: (f) => f.games === 0 },
  { what: "탈삼진 이야기", hit: /삼진 잡는/, ok: (f) => !f.hitter && f.k9 > 0 },
  { what: "볼넷 이야기", hit: /볼넷만 줄이/, ok: (f) => !f.hitter && f.bb9 > 0 },
  { what: "헛스윙 이야기", hit: /헛스윙이 너무/, ok: (f) => f.hitter && f.so >= 1 },
  { what: "피홈런 이야기", hit: /솔로가 아니라 투런/, ok: (f) => !f.hitter && f.hrAllowed >= 1 },
  // 뛰지 않은 달에 활약을 말하면 안 된다
  { what: "안 뛴 달의 활약", hit: /타격감 미쳤|구위 진짜 좋|손도 못 대겠/, ok: (f) => f.played },
];

/** 힌트 댓글은 능력치와 맞아야 한다 */
const HINT_RULES: { id: string; ok: (f: Facts) => boolean }[] = [
  { id: "hint_power", ok: (f) => f.power <= 70 },
  { id: "hint_eye", ok: (f) => f.eye <= 62 },
  { id: "hint_contact", ok: (f) => f.contact <= 62 },
  { id: "hint_def", ok: (f) => f.defense <= 62 },
  { id: "hint_speed", ok: (f) => f.speed <= 58 },
  { id: "hint_brk", ok: (f) => f.breaking <= 70 },
  { id: "hint_ctrl", ok: (f) => f.control <= 62 },
  { id: "hint_sta", ok: (f) => f.stamina <= 62 },
  { id: "hint_velo", ok: (f) => f.velocity <= 62 },
  { id: "hint_mov", ok: (f) => f.movement <= 62 },
  { id: "hint_oldeye", ok: (f) => f.age >= 34 },
  { id: "hint_oldctrl", ok: (f) => f.age >= 34 },
];

const textById = new Map<string, string>();
for (const s of [...ALL_SAY.HIT_SAY, ...ALL_SAY.PIT_SAY, ...ALL_SAY.MINOR_SAY]) textById.set(s.id, s.text);
for (const list of Object.values(ALL_SAY.TEAM_SAY)) for (const s of list) textById.set(s.id, s.text);
const idByText = new Map([...textById].map(([id, t]) => [t, id]));

const MINOR_TEXT = new Set(ALL_SAY.MINOR_SAY.map((s) => s.text));
/** 결장한 달처럼 타자·투수가 **일부러 같이 쓰는 말**은 누수가 아니다 */
const hitAll = new Set(ALL_SAY.HIT_SAY.map((s) => s.text));
const pitAll = new Set(ALL_SAY.PIT_SAY.map((s) => s.text));
const HIT_TEXT = new Set([...hitAll].filter((t) => !pitAll.has(t)));
const PIT_TEXT = new Set([...pitAll].filter((t) => !hitAll.has(t)));

/* ------------------------------------------------------------------ */

type Bad = { what: string; text: string; detail: string };
const bad: Bad[] = [];
const push = (what: string, text: string, detail: string) => {
  if (bad.length < 4000) bad.push({ what, text, detail });
};

const pairs = { KBO: 0, MINOR: 0 };
/** 한 시즌 안에서 이미 본 묶음을 또 본 비율 — 전체 평균은 얇은 칸을 가린다 */
const again = new Map<string, { n: number; dup: number }>();
const staleBy = new Map<string, number>();
const same = { KBO: 0, MINOR: 0 };
let cards = 0;
let withComments = 0;
let commentCount = 0;
let hintCount = 0;
let aggroCount = 0;
const seenText = new Map<string, number>();
const seenHeadline = new Map<string, number>();
const perCareerUnique: number[] = [];

const BLANK = /undefined|null|NaN|\[object|, \)|\(\)|\s{2,}/;

function describe(f: Facts): string {
  return f.hitter
    ? `PA ${f.pa} H ${f.h} HR ${f.hr} RBI ${f.rbi} SB ${f.sb} AVG ${f.avg.toFixed(3)}`
    : `IP ${f.ip.toFixed(1)} W ${f.w} SV ${f.sv} HLD ${f.hld} ERA ${f.era.toFixed(2)}`;
}

for (let i = 0; i < N; i++) {
  const rng = new RNG(5100 + i * 23);
  const [kind, pos, style] = ARCH[i % ARCH.length];
  const p = rollCandidate({
    name: "검수", number: (i % 99) + 1, kind, position: pos as never,
    bats: i % 3 ? "R" : "L", throws: i % 5 === 0 ? "L" : "R", styleId: style,
    armSlot: kind === "PITCHER" ? "OVER" : undefined,
  }, rng);

  const mine = new Set<string>();
  /**
   * 달마다 **마지막 상태로 한 번만** 센다. 같은 반기를 여러 번 훑는데,
   * 처음 본 상태에는 승부처 결과가 아직 없어 그 댓글을 못 재고,
   * 상태마다 세면 카드 수가 부풀려진다.
   */
  const cards1 = new Map<string, BuzzCtx>();

  autoPlay(newGame(p, ["SEO", "JAM", "KHO", "INC", "SUW", "DAJ", "DAG", "BUS", "GWJ", "CHW"][i % 10], i * 37), {
    clutchPick: i % 4, transferChance: 0.3, secondLife: i % 7,
    onStep: (g: GameState) => {
      const months = g.monthLines;
      if (!months || !g.contract || !g.liveHalf) return;
      const base: StatLine[] = g.liveHalf === "H2" && g.halfLine ? [g.halfLine] : [];
      months.forEach((ml, m) => {
        if (ml.level !== "KBO" && ml.level !== "MINOR") return;
        cards1.set(`${g.year}:${ml.key}`, {
          line: ml.line, cume: mergeLines([...base, ...months.slice(0, m + 1).map((x) => x.line)]),
          month: ml.label, level: ml.level, role: ml.role,
          teamId: g.contract!.teamId, teamShort: "", player: structuredClone(g.player), year: g.year,
          potm: !!ml.potm, clutchWon: ml.clutch?.success, seed: g.seed + m * 977 + g.year,
        });
      });
    },
  });

  const yearSets = new Map<string, Set<string>>();
  let prev: { year: number; set: string } | null = null;
  {
      for (const ctx of cards1.values()) {
        const f = factsOf(ctx);
        const b = buzzOf(ctx);
        /* ⑦ 바로 앞 달과 댓글 묶음이 같은가 */
        const set = b.comments.map((c) => c.text).sort().join("|");
        const yk = `${ctx.year}`;
        if (!yearSets.has(yk)) yearSets.set(yk, new Set());
        const fk = `${f.level === "KBO" ? "1군" : "2군"} ${f.hitter ? "타자" : "투수"} ${f.form}`;
        const row = again.get(fk) ?? { n: 0, dup: 0 };
        row.n++;
        if (yearSets.get(yk)!.has(set)) row.dup++;
        yearSets.get(yk)!.add(set);
        again.set(fk, row);
        if (!f.played && b.comments.some((c) => c.hint)) push("안 뛴 달의 힌트", set, describe(f));
        if (prev && prev.year === ctx.year && set) {
          const lv = f.level as "KBO" | "MINOR";
          pairs[lv]++;
          if (prev.set === set) {
            same[lv]++;
            const k = `${lv} ${f.form}`;
            staleBy.set(k, (staleBy.get(k) ?? 0) + 1);
          }
        }
        prev = { year: ctx.year, set };

        cards++;
        if (b.comments.length) withComments++;
        seenHeadline.set(b.headline, (seenHeadline.get(b.headline) ?? 0) + 1);

        /* ④ 빈칸 */
        if (BLANK.test(b.headline)) push("빈칸(기사)", b.headline, describe(f));
        if (/\d\.[3-9]\d*이닝/.test(b.headline)) push("없는 이닝 표기", b.headline, describe(f));
        if (!b.outlet) push("빈칸(매체)", "(매체 없음)", describe(f));

        /* 기사 제목도 기록을 읽는다 — 같은 잣대로 본다 */
        for (const r of RULES) {
          if (r.hit.test(b.headline) && !(r.except?.test(b.headline) ?? false) && !r.ok(f)) {
            push(`기사 ↔ ${r.what}`, b.headline, describe(f));
          }
        }

        for (const c of b.comments) {
          commentCount++;
          mine.add(c.text);
          seenText.set(c.text, (seenText.get(c.text) ?? 0) + 1);
          if (c.hint) hintCount++;
          if (c.reply) aggroCount++;

          if (BLANK.test(c.text)) push("빈칸(댓글)", c.text, describe(f));
          if (c.reply && BLANK.test(c.reply)) push("빈칸(반박)", c.reply, describe(f));
          if (!c.nick) push("빈칸(닉네임)", c.text, describe(f));

          /* ① 기록 ↔ 댓글 */
          for (const r of RULES) {
            if (r.hit.test(c.text) && !(r.except?.test(c.text) ?? false) && !r.ok(f)) {
              push(`댓글 ↔ ${r.what}`, c.text, describe(f));
            }
          }

          /* ② 레벨 누수 */
          if (f.level === "KBO" && MINOR_TEXT.has(c.text)) push("2군 말이 1군에", c.text, describe(f));
          if (f.level === "MINOR" && (hitAll.has(c.text) || pitAll.has(c.text))) {
            push("1군 말이 2군에", c.text, describe(f));
          }

          /* ③ 타자/투수 누수 */
          if (f.hitter && PIT_TEXT.has(c.text) && !MINOR_TEXT.has(c.text)) push("투수 말이 타자에게", c.text, describe(f));
          if (!f.hitter && HIT_TEXT.has(c.text) && !MINOR_TEXT.has(c.text)) push("타자 말이 투수에게", c.text, describe(f));

          /* 힌트 ↔ 능력치 */
          const id = idByText.get(c.text);
          const hr = id ? HINT_RULES.find((x) => x.id === id) : undefined;
          if (hr && !hr.ok(f)) push("힌트 ↔ 능력치", c.text, `${id} / 나이 ${f.age}`);
        }
      }
  }
  perCareerUnique.push(mine.size);
}

/* ------------------------------------------------------------------ */

const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const top = [...seenText.entries()].sort((a, b) => b[1] - a[1]);
const dead = [...textById.values()].filter((t) => !seenText.has(t));

console.log("기사·댓글 검수");
console.log("─".repeat(58));
console.log(`커리어 ${N} · 월 카드 ${cards} · 댓글 ${commentCount}`);
console.log(`댓글이 달린 카드      ${((withComments / Math.max(1, cards)) * 100).toFixed(1)}%`);
console.log(`카드당 댓글           ${(commentCount / Math.max(1, cards)).toFixed(2)}`);
console.log(`힌트 댓글             ${((hintCount / Math.max(1, commentCount)) * 100).toFixed(1)}%`);
console.log(`시비 댓글             ${((aggroCount / Math.max(1, commentCount)) * 100).toFixed(1)}%`);
console.log();
console.log(`커리어당 서로 다른 댓글 ${avg(perCareerUnique).toFixed(1)}개 (전체 풀 ${textById.size})`);
for (const lv of ["KBO", "MINOR"] as const) {
  console.log(`앞 달과 댓글이 똑같은 달 ${lv === "KBO" ? "1군" : "2군"} ${((same[lv] / Math.max(1, pairs[lv])) * 100).toFixed(1)}% (${same[lv]}/${pairs[lv]})`);
}
console.log(`  어디서 겹치나: ${[...staleBy].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
const worst = [...again].filter(([, r]) => r.n >= 50).map(([k, r]) => [k, r.dup / r.n, r.n] as const).sort((a, b) => b[1] - a[1]);
console.log("한 시즌 안에서 같은 묶음을 또 본 비율 (가장 얇은 칸부터)");
for (const [k, v, n] of worst.slice(0, 5)) console.log(`  ${k.padEnd(14)} ${(v * 100).toFixed(1)}% (n=${n})`);
console.log(`서로 다른 기사 제목     ${seenHeadline.size}`);
console.log(`가장 흔한 댓글          ${((top[0]?.[1] ?? 0) / Math.max(1, commentCount) * 100).toFixed(1)}% "${top[0]?.[0] ?? ""}"`);
console.log();

if (dead.length) {
  console.log(`한 번도 안 뜬 댓글 ${dead.length}종`);
  for (const d of dead.slice(0, 12)) console.log(`  · ${d}`);
  console.log();
}

const byWhat = new Map<string, Bad[]>();
for (const b of bad) {
  if (!byWhat.has(b.what)) byWhat.set(b.what, []);
  byWhat.get(b.what)!.push(b);
}
console.log(`모순 ${bad.length}건 / ${byWhat.size}종`);
for (const [what, list] of [...byWhat.entries()].sort((a, b) => b[1].length - a[1].length)) {
  console.log(`  ✗ ${what} ${list.length}건`);
  for (const x of list.slice(0, 3)) console.log(`      "${x.text}"  ← ${x.detail}`);
}
if (!bad.length) console.log("  모순 0건");

/*
 * 죽은 댓글은 실패로 보지 않는다 — 조건이 빡빡한 항목(서른넷 넘은 선구형 등)은
 * 표본을 늘려야 보인다. 모순만 실패다.
 */
const stale = (["KBO", "MINOR"] as const).some((lv) => same[lv] / Math.max(1, pairs[lv]) > 0.05) || (worst[0]?.[1] ?? 0) > 0.1;
process.exitCode = bad.length || stale ? 1 : 0;
