/**
 * 시즌 총평의 팬 반응과 결산 인터뷰가 **그해에 뛴 자리와 양**을 말하는가.
 * 2군에서 165이닝을 던진 선발에게 "이닝이 적어 평가하기 이르다"가 붙던 자리다.
 */
import { RNG } from "../src/lib/rng";
import { rollCandidate } from "../src/lib/player";
import { newGame } from "../src/lib/career";
import { fanFeed, seasonHeadline } from "../src/lib/flavor";
import { isHitterLine } from "../src/lib/sim";
import { mediaContext, pickInterview } from "../src/lib/media";
import { autoPlay } from "./autoplay";

const bad = new Map<string, number>();
const n: Record<string, number> = {};
const asked: Record<string, number> = {};
let thin = 0, back = 0;
for (let i = 0; i < 80; i++) {
  const pit = i % 2 === 1;
  const p = rollCandidate({
    name: "표본", number: 1, kind: pit ? "PITCHER" : "HITTER", position: pit ? (["SP", "RP", "CP"] as const)[(i >> 1) % 3] : "CF",
    bats: "R", throws: "R", styleId: pit ? "power_p" : "toolsy", armSlot: pit ? "OVER" : undefined,
  }, new RNG(900 + i * 7));
  /** 소식·통보의 조사와 숫자, 전역한 해의 없던 기록 */
  const say = (t: string) => {
    if (/\([가를과으]\)/.test(t)) bad.set(`조사 표시가 그대로: ${t.slice(0, 50)}`, 1);
    if (/(제미니스|그리즐스|히로익스|랜드폴스|매지션스|파이어윙스|라이언하츠|타이탄스|타이곤스|티렉스)(이 |은 |을 |과 )/.test(t)) bad.set(`받침 없는 말에 틀린 조사: ${t.slice(0, 50)}`, 1);
    if (/\d\.\d{4,}/.test(t)) bad.set(`긴 소수: ${t.slice(0, 50)}`, 1);
  };
  const end = autoPlay(newGame(p, ["BUS", "INC", "SUW"][i % 3], i * 31), {
    military: i % 3 ? "SANGMU" : "ACTIVE", college: i % 4 === 0,
    onStep: (g) => {
      for (const m of g.monthLines ?? []) {
        const x = m.line as { g: number; ops?: number; era?: number };
        if (m.move && x.g === 0) bad.set("한 경기도 안 뛴 달의 엔트리 이동", 1);
        if (m.move?.type === "DOWN" && m.potm) bad.set("이달의 선수가 2군으로", 1);
      }
      for (const n of g.notices ?? []) { say(n.title); say(n.body); for (const c of n.change ?? []) { say(c.from); say(c.to); } }
      for (const l of g.logs.slice(0, 6)) { say(l.title); say(l.body); }
    },
  });
  for (const it of end.intlResults) for (const gm of it.games) {
    const q = gm.line as { w?: number; l?: number; sv?: number };
    if ((q.w ?? 0) + (q.sv ?? 0) > (gm.won ? 1 : 0) || (q.l ?? 0) > (gm.won ? 0 : 1)) bad.set(`국제대회 ${gm.won ? "승" : "패"} 경기에 ${q.w}승 ${q.l}패 ${q.sv}세이브`, 1);
  }
  const years = end.seasons.map((r) => r.year);
  if (new Set(years).size !== years.length) bad.set("같은 해 시즌이 둘", 1);
  end.seasons.forEach((rec, si) => {
    // 그해까지만 겪은 상태로 되돌려 질문을 뽑는다
    if (rec.level === "KBO" || rec.level === "MINOR") {
      const past = { ...end, seasons: end.seasons.slice(0, si + 1) };
      const kbo = past.seasons.filter((r) => r.level === "KBO").length;
      const q = pickInterview(mediaContext(past, rec));
      asked[q.id] = (asked[q.id] ?? 0) + 1;
      if (/첫 1군|1군에서 보낸 첫/.test(q.question) && !(rec.level === "KBO" && kbo === 1)) bad.set(`첫 1군 시즌이 아닌데 물음 [${rec.level} · 1군 ${kbo}시즌]`, 1);
      if (/아직 1군/.test(q.question) && kbo > 0) bad.set("1군을 밟아봤는데 못 밟았다고 함", 1);
    }
    n[rec.level] = (n[rec.level] ?? 0) + 1;
    const l = rec.line;
    const backFromArmy = end.seasons[si - 1]?.level === "ARMY" && rec.half?.g === 0;
    if (backFromArmy) {
      back++;
      if (rec.goal) bad.set("전역한 해에 채울 수 없는 목표", 1);
      if (/나눠 보냈/.test(rec.note ?? "") && !rec.byLevel) bad.set("전역한 해에 없던 2군 기록", 1);
    }
    /** 승·패·세이브는 팀이 이기고 진 경기 수를 넘지 못한다 */
    const dec = (what: string, x: unknown, win: number, loss: number) => {
      const q = x as { w?: number; l?: number; sv?: number };
      if ((q.w ?? 0) + (q.sv ?? 0) > win || (q.l ?? 0) > loss) bad.set(`${what}: ${win}승 ${loss}패에 ${q.w}승 ${q.l}패 ${q.sv}세이브`, 1);
    };
    for (const t of rec.tournaments ?? []) dec("아마추어 대회", t.line, t.rounds.filter((r) => r.won).length, t.rounds.filter((r) => !r.won).length);
    for (const r of rec.ps?.rounds ?? []) { const m = r.score.match(/(\d+)승 (\d+)패/); if (m) dec("가을야구", r.line, +m[1], +m[2]); }
    if (rec.allStarGame) dec("올스타전", rec.allStarGame.line, rec.allStarGame.won ? 1 : 0, rec.allStarGame.won ? 0 : 1);
    // 캠프에서 다쳐 쉰 해는 note에 이름이 없다 — 쉰 경기로 본다
    const hurt = !!rec.note?.includes("결장") || (rec.hurt?.beforeGames ?? 0) > 0;
    if (!hurt && /부상/.test(seasonHeadline(rec))) bad.set("다치지 않은 해에 부상 총평", 1);
    const few = isHitterLine(l) ? l.pa < 200 : l.ip < 40;
    for (let k = 0; k < 4; k++) {
      const feed = fanFeed(rec, i * 100 + rec.year + k);
      if (feed.length < 2) thin++;
      for (const t of feed) {
        const why = /적어/.test(t) && !few ? "충분히 뛰었는데 적다고 함"
          : /로테이션|풀타임|1군에서 제대로/.test(t) && rec.level !== "KBO" ? "1군 밖에 1군의 말"
            : /부상/.test(t) && !hurt ? "다치지 않았는데 부상"
              : /리그 최고|다른 레벨|지분이 크다/.test(t) && l.war < 1.5 ? "활약하지 않은 해의 극찬"
                : null;
        if (why) bad.set(`${why} [${rec.level}] ${t}`, (bad.get(`${why} [${rec.level}] ${t}`) ?? 0) + 1);
      }
    }
  });
}
console.log(`■ 전역해서 돌아온 해 ${back}건`);
console.log("■ 인터뷰", JSON.stringify(asked));
console.log("■ 시즌", JSON.stringify(n), `· 두 줄도 안 되는 총평 ${thin}건`);
console.log(`■ 자리·양과 어긋난 팬 반응 ${bad.size}종 (0이어야 한다)`);
for (const [k, v] of bad) console.log(`  ${v}회 ${k}`);
process.exitCode = bad.size || thin ? 1 : 0;
