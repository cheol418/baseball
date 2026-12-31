/**
 * 투수에게 타자의 말을, 타자에게 투수의 말을 시키지 않는가.
 *
 * 투수의 월별 카드에 "타격폼분석"이라는 닉네임이 떴고, 찾아보니 이벤트에도
 * "배트를 두 달 잡지 않았습니다"·"이제 수비로 증명해야 합니다"가 투수에게 갔다.
 * 자동 플레이만으로는 드문 이벤트를 못 밟으므로 **모든 이벤트를 직접 연다.**
 *
 * 규칙은 글자만 읽는다 — 문구를 거르는 코드의 조건을 다시 부르지 않는다.
 */
import { RNG } from "../src/lib/rng";
import { POSITION_LABEL, rollCandidate } from "../src/lib/player";
import { newGame } from "../src/lib/career";
import { CHAINS } from "../src/lib/events";
import { nicksFor } from "../src/lib/buzz";
import { fanFeed } from "../src/lib/flavor";
import { formNote, judgeMonthForm } from "../src/lib/form";
import { autoPlay } from "./autoplay";
import type { GameState, PitcherLine } from "../src/lib/types";

const HIT_ONLY = /타격|배트|방망이|휘두|스윙|타석|타구|타순|수비|공격|홈런공|밀어치기|라인업/;
const PIT_ONLY = /투구|구위|마운드|(?<!트레)이닝|로테이션|던진다|던지는|(?<!타)구속|변화구|등판|선발 자리|삼진만세|미트/;
/** 그 구분에만 열리는 이벤트 — 반대쪽으로는 열지 않는다 */
const ONLY: Record<string, string> = { NEW_PITCH: "PITCHER", ROLE_SWITCH: "PITCHER", SWING_CHANGE: "HITTER", SPEED_SHIFT: "HITTER" };
const ROLES = [
  ["PITCHER", "SP", "power_p"], ["PITCHER", "CP", "strikeout_p"], ["PITCHER", "RP", "ground_p"],
  ["HITTER", "CF", "toolsy"], ["HITTER", "SS", "defense"], ["HITTER", "DH", "slugger"], ["HITTER", "C", "contact"],
] as const;

const bad = new Map<string, number>();
const seen = { event: 0, note: 0, feed: 0, goal: 0 };
const fail = (why: string, t: string) => bad.set(`${why}: ${t}`, (bad.get(`${why}: ${t}`) ?? 0) + 1);

for (const kind of ["PITCHER", "HITTER"]) {
  const wrong = kind === "PITCHER" ? HIT_ONLY : PIT_ONLY;
  for (const n of nicksFor(kind === "HITTER")) if (wrong.test(n)) fail(`${kind} 닉네임`, n);
}

for (let i = 0; i < 84; i++) {
  const [kind, position, styleId] = ROLES[i % ROLES.length];
  const pit = kind === "PITCHER";
  const wrong = pit ? HIT_ONLY : PIT_ONLY;
  const p = rollCandidate({
    name: "검수", number: 1, kind, position, bats: "R", throws: "R", styleId, armSlot: pit ? "OVER" : undefined,
  }, new RNG(700 + i * 19));

  const end = autoPlay(newGame(p, ["DAG", "SEO", "BUS"][i % 3], i * 43), {
    college: i % 3 === 0,
    onStep: (g) => {
      (g.monthLines ?? []).forEach((m, k) => {
        const t = formNote(m.line, judgeMonthForm(m.line, m.level), g.seed + k, /선발|에이스/.test(m.role), m.level, { potm: m.potm });
        seen.note++;
        if (!t) fail("빈 한 줄평", m.level);
        if (wrong.test(t) && !(pit && /타자들이 방망이를/.test(t))) fail(`${kind} 한 줄평`, t);
        if (m.level !== "KBO" && /월간 MVP|리그를|중계 화면/.test(t)) fail("2군에 1군의 말", t);
        if (pit && /무실점/.test(t) && (m.line as PitcherLine).er > 0) fail("실점한 달의 무실점", t);
      });
      if (g.seasonGoal) {
        seen.goal++;
        if (g.player.position === "DH" && /글러브|수비만으로/.test(g.seasonGoal.desc)) fail("지명타자의 수비 목표", g.seasonGoal.desc);
      }
    },
  });

  for (const rec of end.seasons) {
    for (let k = 0; k < 3; k++) for (const t of fanFeed(rec, i * 50 + rec.year + k)) {
      seen.feed++;
      if (pit && rec.level === "KBO" && !/선발|에이스/.test(rec.role) && /로테이션|에이스|제 차례|먹어/.test(t)) fail("구원 투수에게 선발의 말", t);
      if (rec.level === "COLLEGE" && /고교/.test(t)) fail("대학생에게 고교의 말", t);
    }
  }

  /* 모든 이벤트 × 모든 선택지 — 성공과 실패 문구가 다 나오도록 여러 번 굴린다 */
  for (const c of CHAINS) {
    if (ONLY[c.key] && ONLY[c.key] !== kind) continue;
    // 포지션 전환은 옮길 자리가 있는 사람에게만 열린다 (포수·지명타자·구원은 제외)
    if (c.key === "POSITION_CHANGE" && ["C", "DH", "RP", "CP"].includes(p.position)) continue;
    if (c.key === "SPEED_SHIFT" && p.position !== "DH") continue;
    for (const choice of c.prompt({ ...end, player: p } as GameState).options.map((o) => o.id)) {
      for (let k = 0; k < 6; k++) {
        const s = structuredClone(end) as GameState;
        s.player = structuredClone(p);
        const q = c.prompt(s);
        const said = [q.title, q.body, ...q.options.flatMap((o) => [o.label, o.desc])];
        const log = (e: { title: string; body: string }) => { said.push(e.title, e.body); };
        c.apply(s, choice, new RNG(i * 100 + k), log as never);
        if (c.key === "POSITION_CHANGE" && choice === "accept" && !pit && !q.title.includes(POSITION_LABEL[s.player.position])) {
          fail("제안과 다른 자리", `${q.title} ← ${POSITION_LABEL[s.player.position]}`);
        }
        c.resolve(s, choice, new RNG(i * 100 + k + 50), log as never);
        for (const t of said) {
          seen.event++;
          if (wrong.test(t)) fail(`${kind} ${c.key}`, t);
        }
      }
    }
  }
}

console.log(`■ 이벤트 문장 ${seen.event} · 한 줄평 ${seen.note} · 팬 반응 ${seen.feed} · 목표 ${seen.goal}`);
console.log(`■ 자리와 어긋난 말 ${bad.size}종 (0이어야 한다)`);
for (const [k, v] of [...bad].sort((a, b) => b[1] - a[1])) console.log(`  ${v}회 ${k}`);
process.exitCode = bad.size ? 1 : 0;
