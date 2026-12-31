/**
 * 말과 판정 — 화면이 한 말이 **엔진이 실제로 한 일**과 맞는가.
 *
 * "지난 시즌 부상"이 8월에 뜬 뒤 게임 전체를 뒤져 찾은 것들이다. 계약서에는 "25세이브"라
 * 적고 정산은 "120이닝"으로 하고, 조별리그를 전승하고 떨어지고, 2군 기록까지 더해
 * 통산 500탈삼진을 축하했다. 전부 0이어야 한다.
 *
 *   npx tsx scripts/storycheck.ts [개수] [시작 번호]
 */
import { careerTotals, newGame } from "../src/lib/career";
import { formNote, judgeMonthForm } from "../src/lib/form";
import { MILITARY_DEADLINE, SANGMU_MAX_TRIES } from "../src/lib/national";
import { rollCandidate } from "../src/lib/player";
import { RNG } from "../src/lib/rng";
import { isRotationRole } from "../src/lib/roles";
import { isHitterLine, MAJOR_TITLES, mergeLines } from "../src/lib/sim";
import { rowOf } from "../src/lib/standings";
import { TEAMS } from "../src/lib/teams";
import type { GameState, HitterLine, PitcherLine, Position } from "../src/lib/types";
import { anyDuel, autoPlay } from "./autoplay";

const N = Number(process.argv[2] ?? 120), FROM = Number(process.argv[3] ?? 0);
const WHO: ["HITTER" | "PITCHER", Position, string][] = [
  ["HITTER", "1B", "slugger"], ["PITCHER", "SP", "power_p"], ["HITTER", "CF", "speedster"], ["PITCHER", "CP", "strikeout_p"],
  ["PITCHER", "RP", "rubber_p"], ["HITTER", "SS", "defense"], ["HITTER", "C", "gap"], ["PITCHER", "SP", "control_p"],
];
const bad = new Map<string, { n: number; ex: string }>();
const seen: Record<string, number> = {};
const count = (k: string) => { seen[k] = (seen[k] ?? 0) + 1; };
const hit = (k: string, ex: string) => { const b = bad.get(k); if (b) b.n++; else bad.set(k, { n: 1, ex }); };

/** 계약서의 글을 여기서 따로 읽는다 — 엔진의 판정을 되묻지 않는다 */
function termSays(term: string, l: HitterLine & PitcherLine, awards: string[]): boolean {
  const title = awards.some((a) => MAJOR_TITLES.includes(a) && a !== "골든글러브");
  const num = (re: RegExp) => Number(term.match(re)?.[1] ?? NaN);
  const checks: boolean[] = [];
  const at = (re: RegExp, v: number) => { const n = num(re); if (!Number.isNaN(n)) checks.push(v >= n); };
  at(/(\d+)타석/, l.pa); at(/WAR ([\d.]+)/, l.war); at(/(\d+)경기/, l.g); at(/OPS ([\d.]+)/, l.ops);
  at(/(\d+)홈런/, l.hr); at(/(\d+)안타/, l.h); at(/(\d+)이닝/, l.ip); at(/(\d+)승 /, l.w);
  if (/세이브\(또는/.test(term)) checks.push(l.sv >= num(/(\d+)세이브/) || l.hld >= num(/(\d+)홀드/));
  else at(/시즌 (\d+)홀드/, l.hld);
  if (/평균자책점/.test(term)) checks.push(l.era <= num(/평균자책점 ([\d.]+)/));
  if (/규정이닝/.test(term)) checks.push(l.ip >= 144);
  if (/규정타석/.test(term)) checks.push(l.pa >= 400);
  if (/골든글러브/.test(term)) checks.push(awards.includes("골든글러브"));
  if (/타이틀/.test(term)) checks.push(title);
  return checks.length > 0 && checks.every(Boolean);
}

for (let i = FROM; i < FROM + N; i++) {
  const [kind, position, styleId] = WHO[i % WHO.length];
  const p = rollCandidate({ name: "표본", number: 7, kind, position, bats: "R", throws: "R", styleId }, new RNG(41000 + i * 7));
  const said = new Set<string>(), once = new Set<string>();
  let prev: GameState | null = null;
  const onStep = (g: GameState) => {
    const tag = `#${i} ${g.year}(${g.player.age}세 ${g.player.position})`;
    const was = prev;
    prev = g;
    const rec = g.seasons[g.seasons.length - 1];
    const closed = !!was && g.seasons.length > was.seasons.length && (rec.level === "KBO" || rec.level === "MINOR");

    for (const l of g.logs.slice(0, 40)) {
      const key = `${l.year}|${l.title}|${l.body}`;
      if (said.has(key)) continue;
      said.add(key);
      if (l.title.startsWith("계약 옵션") && was?.contract) {
        count("옵션 정산");
        const term = was.contract.incentiveTerm;
        const line = (rec.byLevel?.KBO ?? rec.line) as HitterLine & PitcherLine;
        if (!term) hit("계약서에 없는 옵션을 정산", `${tag} ${l.body}`);
        else {
          if (termSays(term, line, rec.awards) !== (l.title === "계약 옵션 달성"))
            hit("계약서의 조건과 정산이 다름", `${tag} ${term} → ${l.title}`);
          if (!l.body.includes(term.split(" 달성")[0].split(" 시 ")[0].slice(0, 6))) hit("정산 문구가 다른 조건을 말함", `${tag} ${term} → ${l.body}`);
        }
      }
      const again = /내년에 다시 지원할 수 있습니다/.test(l.body);
      if (l.title === "상무 불합격") {
        count("상무 불합격");
        const can = (g.sangmuTries ?? 0) < SANGMU_MAX_TRIES && g.player.age + 1 < MILITARY_DEADLINE;
        if (again !== can) hit("내년 상무 지원을 잘못 안내", `${tag} ${l.body}`);
      }
      const perk = l.title.startsWith("특수능력 획득") ? l.body.match(/\(([^()]*)\)$/)?.[1] : null;
      if (perk && MAJOR_TITLES.includes(perk) && closed && !rec.awards.includes(perk) && rec.level === "KBO") hit("작년 타이틀을 올해 축하", `${tag} ${l.title} (${perk})`);
      if (l.title === "컨디션 난조" && /부진/.test(l.body) && rec.line.war >= 2) hit("잘한 해의 부진", `${tag} WAR ${rec.line.war}`);
      if (/기량 저하가 뚜렷해져/.test(l.body) && rec.level === "KBO" && rec.line.war >= 2) hit("잘한 해의 기량 저하 방출", `${tag} WAR ${rec.line.war}`);
    }
    for (const n of g.notices ?? []) {
      if (once.has(n.id)) continue;
      once.add(n.id);
      if (/1군에 합류합니다/.test(n.body)) { count("전역해 1군"); if (g.seasonLevel !== "KBO") hit("2군으로 전역했는데 1군 합류", tag); }
    }
    if (closed && rec.level === "KBO") {
      count("1군 시즌");
      const t = careerTotals(g.seasons, kind, "KBO") as unknown as Record<string, number>;
      const b = careerTotals(g.seasons.slice(0, -1), kind, "KBO") as unknown as Record<string, number>;
      const KEY: Record<string, string> = { 안타: "h", 홈런: "hr", 타점: "rbi", 도루: "sb", 승: "w", 탈삼진: "so", 세이브: "sv", 홀드: "hld", 이닝: "ip" };
      for (const m of rec.milestones ?? []) {
        count("이정표");
        const [, num, what] = m.match(/^통산 ([\d,]+)(.+) 달성$/)!, n = Number(num.replace(",", ""));
        if (t[KEY[what]] < n || b[KEY[what]] >= n) hit("통산 기록과 어긋난 이정표", `${tag} ${m} — 표 ${b[KEY[what]]} → ${t[KEY[what]]}`);
      }
      if (rec.awards.includes("올스타") && g.futuresStar) hit("퓨처스 올스타를 올스타로 셈", tag);
      if (rec.feats?.includes("사이클링 히트") && (rec.line as HitterLine).b3 < 1) hit("3루타 없는 사이클링 히트", tag);
    }
    if (g.pendingTrade && !once.has(`t${g.year}`)) {
      once.add(`t${g.year}`); count("트레이드 제안");
      const r = g.standings ? rowOf(g.standings, g.pendingTrade.teamId) : undefined;
      if (/우승/.test(g.pendingTrade.note) && r && r.rank > 5) hit("6위 아래 팀의 우승 도전", `${tag} ${r.rank}위`);
    }
    if (g.phase === "SPRING_CAMP" && g.rivals?.length && !once.has(`r${g.year}`)) {
      once.add(`r${g.year}`); count("동기 나이");
      const off = g.rivals.find((r) => !r.retiredYear && r.player.age !== g.player.age);
      if (off) hit("같은 해에 입단한 동기와 나이가 벌어짐", `${tag} ${off.name} ${off.player.age}세`);
    }
    if (g.phase === "HALF_REVIEW") for (const [k, m] of (g.monthLines ?? []).entries()) {
      const key = `m${g.year}${m.label}`;
      if (once.has(key) || (m.clutchSituation && !m.clutch)) continue;
      once.add(key); count("월 카드");
      const note = formNote(m.line, judgeMonthForm(m.line, m.level), g.seed + k, isRotationRole(m.role), m.level, { potm: m.potm, prevGames: g.monthLines![k - 1]?.line.g });
      if (!note) hit("빈 한 줄평", `${tag} ${m.label}`);
      if (m.potm && /유력/.test(note)) hit("이미 받은 상이 유력하다", `${tag} ${m.label}`);
      if (!isHitterLine(m.line) && /제구가 흔들|스트라이크를 넣지/.test(note) && m.line.bb * 9 < m.line.ip * 2) hit("볼넷 없는 달의 제구 난조", `${tag} ${m.label} ${m.line.bb}볼넷`);
    }
  };
  const g = autoPlay(newGame(p, TEAMS[i % 10].id, 61000 + i * 13), {
    onStep, clutchPick: i % 4, college: i % 3 === 0, military: i % 2 ? "ACTIVE" : "SANGMU",
    transferChance: i % 5 ? 0.1 : 0.5, duel: i % 2 ? anyDuel(i) : undefined,
  });
  for (const t of g.intlResults) {
    count("국제대회");
    const of = (s: string) => t.games.filter((x) => x.stage === s);
    const all = (s: string, won: boolean) => of(s).length > 0 && of(s).every((x) => x.won === won);
    const ex = `#${i} ${t.year} ${t.tournamentName} ${t.rank}위`;
    if (t.rank >= 5 && all("GROUP", true)) hit("조별 전승인데 탈락", ex);
    if (t.rank <= 4 && of("GROUP").length > 1 && all("GROUP", false)) hit("조별 전패인데 진출", ex);
    if (t.rank <= 2 && all("SUPER", false)) hit("슈퍼라운드 전패인데 결승", ex);
    const sum = mergeLines(t.games.filter((x) => x.line).map((x) => x.line!));
    if (t.games.some((x) => x.line) && sum.g !== t.line.g) hit("국제대회 합계와 경기 수가 다름", `${ex} ${sum.g} ↔ ${t.line.g}`);
  }
}
console.log(`■ 커리어 ${N}개 · ${Object.entries(seen).map(([k, n]) => `${k} ${n}`).join(" · ")}`);
console.log(`■ 말과 판정이 어긋난 곳 ${bad.size}종 (0이어야 한다)`);
for (const [k, v] of bad) console.log(`  ${k}  ${v.n}건 — 예: ${v.ex}`);
process.exitCode = bad.size ? 1 : 0;
