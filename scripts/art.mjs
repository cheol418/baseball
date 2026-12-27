/**
 * 원본 그림 → 게임용 그림.
 *
 *   node scripts/art.mjs <원본 폴더> [출력 폴더=public/art]
 *
 * 원본은 저장소에 두지 않는다(100MB). 원본을 바꾸면 여기만 다시 돌린다.
 *
 * - 초록 배경 시트는 배경을 빼고 한 사람씩 잘라낸다.
 * - 유니폼의 청록색은 **밝기만 남긴 회색**으로 바꾸고, 그 자리를 마스크로 따로 낸다.
 *   화면에서 마스크 위에 구단색을 곱하면(multiply) 한 장으로 열 구단을 입힌다.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const [, , SRC, OUT = "public/art"] = process.argv;
if (!SRC) { console.error("원본 폴더를 넘기세요"); process.exit(1); }
if (!process.env.ONLY) fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const files = fs.readdirSync(SRC);
const find = (hash) => {
  const f = files.find((x) => x.includes(hash));
  if (!f) throw new Error(`원본 없음: ${hash}`);
  return path.join(SRC, f);
};

/** 초록 시트 — [원본 해시, 네 사람 이름] · `cut: "quarter"`는 서로 닿아 있어 4등분한다 */
const HIT = ["stance", "swing", "joy", "down"];
const PIT = ["set", "kick", "joy", "down"];
const BAT = ["ready", "load", "hit", "finish"];
const ARM = ["cock", "release", "follow"];
const as = (p, l) => l.map((x) => `${p}-${x}`);
const SHEETS = [
  ["3c86d464", as("mid-rookie", HIT)], ["d8ab4d75", as("mid-prime", HIT)], ["effb2628", as("mid-vet", HIT)],
  ["060ba875", as("slim-rookie", HIT)], ["05ffcd4a", as("slim-prime", HIT)], ["bb5e562a", as("slim-vet", HIT)],
  ["de4fa7b0", as("heavy-rookie", HIT)], ["13d3d641", as("heavy-prime", HIT)], ["c126d9ae", as("heavy-vet", HIT)],
  ["d5764c41", as("pit-rookie", PIT)], ["e9a371fc", as("pit-prime", PIT)], ["85f63834", as("pit-vet", PIT)],
  ["33c4122e", as("run", ["lead", "sprint", "slide", "fist"])],
  ["72c3b5ca", as("hr", ["follow", "toss", "trot", "arms"])],
  ["b3e7cd89", as("back", ["stance", "swing", "set", "follow"])],
  // 홈런 더비 — 포수 뒤에서 본 우타자. 네 동작이 같은 사람·같은 헬멧이다
  ["3d648320", as("bat-mid", BAT)], ["0cd7924d", as("bat-heavy", BAT)],
  // 직접 승부 — 포수 뒤에서 본 우투수. 팔 각도 넷, 다섯 동작이 같은 사람이다
  ["06c19148", ["throw-set", ...as("throw-over", ARM)]], ["8c943573", ["throw-kick", ...as("throw-tq", ARM)]],
  ["e1130877", ["throw-side-kick", ...as("throw-side", ARM)]], ["0437f675", ["throw-under-kick", ...as("throw-under", ARM)]],
  ["f835173a", as("mgr", ["stern", "warm", "analyst", "fiery"])],
  ["83032bba", as("mate", ["star", "catcher", "vet", "rookie"]), "quarter"],
  ["20474479", as("opp", ["pitcher", "batter", "catcher", "umpire"])],
  ["6f3d3191", as("civ", ["mother", "father", "agent", "reporter"])],
];

/**
 * 9:16 장면 — 셋째 칸은 유니폼이 있는 네모들(0~1). 없으면 색을 입히지 않는다.
 * 밤하늘·관중석도 청록이라 **사람이 있는 자리만** 봐야 배경까지 물들지 않는다.
 */
const FULL = [[0, 0, 1, 1]];
/**
 * 원본은 아래쪽 구석(높이의 88~93%)에 생성 도구의 ✦ 표시가 찍혀 나온다. 그 위에서 자른다.
 * AI로 만든 그림이라는 말은 화면(더보기)에 적어 둔다 — 표시를 자르는 대신 거기서 반드시 밝힌다.
 */
const FOOT = 0.88;
/** 상반신 시트에서 ✦가 옷 위에 찍힌 사람 — 그 위에서 자른다 (시트 높이의 비율) */
const HEM = { "mgr-fiery": 0.825, "civ-reporter": 0.825 };
/** ✦가 발 옆 허공에 찍혀 자를 수 없는 사람 — 네모(0~1) 안의 반투명 조각만 배경과 함께 지운다 */
const STRAY = { "bat-mid-finish": [.62, .78, .84, .93], "bat-heavy-finish": [.62, .78, .84, .93] };
const SCENES = [
  ["b78cd1ed", "face-heavy-rookie", [[.38, .21, .67, .34], [.15, .38, .9, 1]]], ["7c577df4", "face-slim-rookie", FULL], ["aa45f3a5", "face-mid-rookie", FULL],
  ["79e12244", "face-heavy-prime", [[.05, .35, .97, .9]]],
  ["cb07e913", "face-slim-prime", [[.15, .15, .88, 1]], 178, 1, [[.69, .3, .8, .355], [.81, .42, 1, .6]]],
  ["92e90155", "face-mid-prime", [[.1, .16, .9, 1]], 178, 1, [[0, .28, .2, .42]]],
  ["717c074c", "bye-heavy", FULL, 120], ["aedfce22", "bye-slim", FULL], ["ad9ff8fe", "bye-mid", FULL],
  ["a4872cfe", "face-pit-rookie", FULL], ["3fa92769", "face-pit-prime", [[.15, .16, .93, 1]]],
  ["22bbdcc5", "bye-pit", [[.15, .3, .92, 1]]],
  ["8526bc68", "cut-hit", [[.06, .06, 1, 1]], 178, 1, [[.8, 0, 1, .3]]],
  ["9297ff88", "cut-pitch", [[.1, .15, .9, 1]]],
  ["e3209130", "scene-champion", [[.25, .2, .87, .5], [0, .51, 1, 1]]],
  ["08d2ae42", "scene-interview", [[.36, .16, .65, .34], [.05, .345, .97, .88]]],
  ["1c84bce0", "scene-alone", [[.14, .32, .87, .77], [.38, .7, .66, .95]]],
  ["3f52b636", "scene-draft"], ["409f3950", "scene-contract"], ["7d0eae7c", "scene-injury"],
  ["adc33539", "scene-award", null, 0, .7], ["e451b3ab", "scene-army"], ["a814c502", "scene-winter"],
  ["7c833879", "bg-night"], ["8e7cb303", "bg-day"], ["8669827a", "bg-minor"], ["741d94bb", "bg-school"],
  // 큰 체구 — `sceneOf`가 거포에게 준다
  ["14e31251", "scene-army-heavy"],
  ["22790ee2", "scene-interview-heavy", [[.38, .264, .62, .387], [.02, .4, .98, .75]]],
  ["2a7c9a77", "scene-injury-heavy"],
  ["2e071777", "scene-draft-heavy"],
  ["344ee3ed", "scene-contract-heavy"],
  ["769a96e6", "scene-champion-heavy", [[.1, .229, .93, .55], [0, .52, 1, 1]]],
  ["838e6371", "cut-hit-heavy", [[0, 0.114, 1, 0.88]]],
  ["8bb932c2", "scene-award-heavy"],
  ["db4eacf4", "scene-alone-heavy", [[0.1, 0.37, 0.92, 0.739], [0.4, 0.722, 0.64, 0.88]]],
  ["fd4ecf5c", "scene-winter-heavy"],
  ["ab372e2e", "bg-studio"], ["f37ea851", "bg-apartment"], ["8faf3075", "bg-penthouse"],
  ["6009916d", "bg-locker"], ["f97f02dc", "bg-gym"], ["eca673d5", "bg-snow"],
];

/** 원본에는 있지만 아직 부르는 화면이 없는 것 — 번들에 싣지 않는다. 쓰게 되면 여기서 뺀다 */
const IDLE = new Set(["run-slide", "run-fist", "hr-follow", "hr-toss", "hr-arms", "back-swing", "back-follow", "bg-snow",
  "throw-side-kick", "throw-under-kick", // 다리를 드는 동작은 스리쿼터와 같이 쓴다 (언더핸드는 신발에 상표 같은 무늬가 찍혔다)
  // 겁먹은 얼굴 · 검은 모자라 전신 그림으로 바꿨다 (lib/art.ts portraitFor)
  "face-heavy-prime", "face-heavy-rookie", "face-slim-rookie"]);

const DIM = +(process.env.DIM ?? 0.79);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** 유니폼 청록색일 확률 0~1 — 밤하늘(더 파랗다)과 잔디(더 푸르다) 사이의 좁은 띠 */
function teal(r, g, b, lo) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d < 10 || mx === r) return 0;
  const hue = 60 * (mx === b ? 4 + (r - g) / d : 2 + (b - r) / d);
  const warm = lo < 170; // 노을 아래서는 청록이 회녹색으로 죽는다
  // 낮 하늘은 너무 밝고 밤하늘은 너무 어둡다
  return smooth(lo, lo + 8, hue) * (1 - smooth(210, 219, hue)) * smooth(warm ? 0.12 : 0.3, warm ? 0.22 : 0.46, d / mx)
    * smooth(26, 44, mx) * (1 - smooth(165, 200, mx));
}

/** 켜진 칸을 덩어리로 묶는다 */
function components(on, w, h) {
  const id = new Int32Array(w * h).fill(-1), list = [], st = [];
  for (let s = 0; s < w * h; s++) {
    if (!on[s] || id[s] >= 0) continue;
    const c = { n: 0, x0: w, y0: h, x1: 0, y1: 0 }, k = list.push(c) - 1;
    id[s] = k; st.push(s);
    while (st.length) {
      const p = st.pop(), x = p % w, y = (p - x) / w;
      c.n++; c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y);
      if (x > 0 && on[p - 1] && id[p - 1] < 0) { id[p - 1] = k; st.push(p - 1); }
      if (x < w - 1 && on[p + 1] && id[p + 1] < 0) { id[p + 1] = k; st.push(p + 1); }
      if (y > 0 && on[p - w] && id[p - w] < 0) { id[p - w] = k; st.push(p - w); }
      if (y < h - 1 && on[p + w] && id[p + w] < 0) { id[p + w] = k; st.push(p + w); }
    }
  }
  return { id, list };
}

const manifest = {};
const raw = (data, w, h, c) => sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), { raw: { width: w, height: h, channels: c } });

/** 청록 → 회색 + 마스크. `px`는 RGBA이고 제자리에서 바뀐다 */
function splitUniform(px, w, h, boxes, lo = 178, skip = []) {
  const m = new Float32Array(w * h), on = new Uint8Array(w * h);
  for (const [bx0, by0, bx1, by1] of boxes) for (let y = Math.floor(by0 * h); y < Math.ceil(by1 * h); y++) for (let x = Math.floor(bx0 * w); x < Math.ceil(bx1 * w); x++) {
    const p = y * w + x, o = p * 4;
    if (px[o + 3] < 8) continue;
    if (skip.some(([a, b, c, d]) => x >= a * w && x < c * w && y >= b * h && y < d * h)) continue;
    m[p] = teal(px[o], px[o + 1], px[o + 2], lo);
    on[p] = m[p] > 0.35 ? 1 : 0;
  }
  /**
   * 하늘과 유니폼은 검은 외곽선으로 갈라져 있다. 한 겹 깎아 덩어리로 나눈 뒤
   * **네모 가장자리에 닿는 덩어리는 배경**으로 보고 버린다 — 사람은 네모 안에 있다.
   * 점 같은 부스러기(관중석)도 버린다. 남은 것은 깎은 만큼 다시 불린다.
   */
  const scene = boxes !== FULL, R = scene ? 1 : 0;
  const core = new Uint8Array(w * h);
  for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) {
    const p = y * w + x;
    core[p] = on[p] && (!R || (on[p - 1] && on[p + 1] && on[p - w] && on[p + w])) ? 1 : 0;
  }
  const { id, list } = components(core, w, h);
  const min = w * h * 0.00035;
  const drop = list.map((c) => c.n < min);
  if (scene) for (const [bx0, by0, bx1, by1] of boxes) {
    const X0 = Math.floor(bx0 * w), X1 = Math.ceil(bx1 * w) - 1, Y0 = Math.floor(by0 * h), Y1 = Math.ceil(by1 * h) - 1;
    const kill = (x, y) => { const k = id[y * w + x]; if (k >= 0) drop[k] = true; };
    for (let x = X0; x <= X1; x++) for (let d = 0; d < 3; d++) kill(x, Y0 + d);
    for (let y = Y0; y <= Y1; y++) for (let d = 0; d < 3; d++) {
      // 화면 끝에 걸친 몸(아래쪽 절반)은 배경이 아니다
      if (X0 > 0 || y < h * 0.5) kill(X0 + d, y);
      if (X1 < w - 1 || y < h * 0.5) kill(X1 - d, y);
    }
  }
  // 사람 둘레에 남은 밤하늘 조각 — 작고, 유니폼보다 뚜렷하게 어둡다
  if (scene) {
    const v = list.map(() => 0);
    for (let p = 0; p < w * h; p++) if (id[p] >= 0) v[id[p]] += Math.max(px[p * 4], px[p * 4 + 1], px[p * 4 + 2]);
    const main = list.reduce((a, c, k) => (!drop[k] && (a < 0 || c.n > list[a].n) ? k : a), -1);
    if (main >= 0) list.forEach((c, k) => { if (c.n < w * h * 0.004 && v[k] / c.n < (v[main] / list[main].n) * DIM) drop[k] = true; });
    if (process.env.DEBUG) list.forEach((c, k) => { if (!drop[k]) console.log(c.n, (v[k] / c.n).toFixed(0), [c.x0 / w, c.y0 / h, c.x1 / w, c.y1 / h].map((z) => z.toFixed(2)).join(" ")); });
  }
  let keep = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) keep[p] = id[p] >= 0 && !drop[id[p]] ? 1 : 0;
  for (let i = 0; i < R + 2; i++) {
    const n = keep.slice();
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (!keep[p] && m[p] > 0 && (keep[p - 1] || keep[p + 1] || keep[p - w] || keep[p + w])) n[p] = 1;
    }
    keep = n;
  }
  const mask = new Uint8Array(w * h * 4);
  let sum = 0, cnt = 0;
  for (let p = 0; p < w * h; p++) {
    if (!keep[p]) { m[p] = 0; continue; }
    if (m[p] < 0.35) continue;
    sum += Math.max(px[p * 4], px[p * 4 + 1], px[p * 4 + 2]); cnt++;
  }
  if (cnt < w * h * 0.002) return null;
  const ref = (sum / cnt) * 1.06;
  for (let p = 0; p < w * h; p++) {
    const v = m[p], o = p * 4;
    if (v <= 0) continue;
    const g = Math.min(255, (Math.max(px[o], px[o + 1], px[o + 2]) / ref) * 205);
    for (let k = 0; k < 3; k++) px[o + k] = Math.round(px[o + k] * (1 - v) + g * v);
    mask[o] = mask[o + 1] = mask[o + 2] = 255;
    mask[o + 3] = Math.round(v * px[o + 3]);
  }
  return mask;
}

async function save(name, px, w, h, mask, q) {
  if (IDLE.has(name)) return;
  await raw(px, w, h, 4).webp({ quality: q, alphaQuality: 85, effort: 5 }).toFile(`${OUT}/${name}.webp`);
  if (mask) {
    await raw(mask, w, h, 4).resize(Math.round(w * 0.75)).webp({ quality: 20, alphaQuality: 70, effort: 5 }).toFile(`${OUT}/${name}.m.webp`);
  }
  manifest[name] = [w, h, mask ? 1 : 0];
}

/**
 * 투구 그림은 생성 도구의 ✦가 발 위에 겹쳐 찍혔다. 흰색을 일정한 농도로 얹은 것이라 덜어내면 아래 색이 돌아온다.
 * 모양은 ✦가 빈 배경에만 놓인 오버핸드 원본에서 뜬다.
 */
const STAR = { from: "06c19148", on: ["06c19148", "8c943573", "e1130877", "0437f675"], box: [1194, 604, 1244, 656] };
/** 언더핸드의 뒷발 신발에 실존 상표 같은 흰 무늬가 찍혔다 — 자른 그림의 [x0, y0, x1, y1] 안을 신발 색으로 덮는다 */
const LOGO = { "throw-under-cock": [122, 287, 137, 306], "throw-under-release": [148, 246, 159, 262], "throw-under-follow": [10, 205, 23, 223] };
let starMap;
const starOf = () => (starMap ??= sharp(find(STAR.from)).ensureAlpha().raw().toBuffer({ resolveWithObject: true }).then(({ data, info }) => {
  const [x0, y0, x1, y1] = STAR.box, m = [], base = data[(3 * info.width + 1300) * 4 + 2];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const v = (data[(y * info.width + x) * 4 + 2] - base) / (255 - base);
    if (v > 0.03) m.push([y * info.width + x, Math.min(0.31, v)]);
  }
  return m;
}));

async function sheet([hash, names, cut]) {
  const { data, info } = await sharp(find(hash)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  if (STAR.on.includes(hash)) for (const [p, a] of await starOf()) for (let k = 0; k < 3; k++) {
    data[p * 4 + k] = Math.min(255, Math.max(0, (data[p * 4 + k] - a * 255) / (1 - a)));
  }
  const G = [0, 1, 2].map((k) => { const v = []; for (let x = 0; x < w; x += 7) v.push(data[(3 * w + x) * 4 + k]); return v.sort((a, b) => a - b)[v.length >> 1]; });
  const kG = G[1] - Math.max(G[0], G[2]);
  for (let p = 0; p < w * h; p++) {
    const o = p * 4, r = data[o], g = data[o + 1], b = data[o + 2];
    // 배경과 섞인 비율을 풀어 원래 색을 되찾는다 — 그냥 지우면 초록 테두리가 남는다
    const bg = (g - Math.max(r, b)) / kG;
    let a = bg <= 0.05 ? 1 : bg >= 0.86 ? 0 : 1 - bg;
    if (a > 0 && a < 1) for (let k = 0; k < 3; k++) data[o + k] = Math.min(255, Math.max(0, (data[o + k] - (1 - a) * G[k]) / a));
    if (a < 0.12) a = 0;
    data[o + 1] = Math.min(data[o + 1], Math.max(data[o], data[o + 2]));
    data[o + 3] = Math.round(a * 255);
  }
  const on = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) on[p] = data[p * 4 + 3] > 100 ? 1 : 0;
  const { id, list } = components(on, w, h);
  const near = (p, k) => {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (id[p + dy * w + dx] === k) return true;
    return false;
  };
  const big = list.map((c, i) => ({ ...c, i })).filter((c) => c.n > w * h * 0.012).sort((a, b) => (a.x0 + a.x1) - (b.x0 + b.x1));
  if (!cut && big.length !== 4) throw new Error(`${hash}: 사람이 ${big.length}명으로 잡힘`);
  await Promise.all(names.map(async (name, i) => {
    let c = big[i];
    const q = Math.floor(w / 4);
    if (cut) c = { x0: q * i, x1: q * (i + 1) - 1, y0: Math.min(...big.map((b) => b.y0)), y1: h - 1 };
    if (HEM[name]) c.y1 = Math.min(c.y1, Math.floor(h * HEM[name]));
    const pad = HEM[name] ? 0 : 3, x0 = Math.max(0, c.x0 - pad), y0 = Math.max(0, c.y0 - pad), x1 = Math.min(w - 1, c.x1 + pad), y1 = Math.min(h - 1, c.y1 + pad);
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1, px = new Uint8Array(cw * ch * 4);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const p = (y + y0) * w + x + x0, o = (y * cw + x) * 4;
      // 옆 사람의 조각과 허공에 뜬 부스러기는 뺀다 — 몸에 붙은 반투명 테두리만 남긴다
      if (!cut && id[p] !== c.i && !near(p, c.i)) continue;
      px[o] = data[p * 4]; px[o + 1] = data[p * 4 + 1]; px[o + 2] = data[p * 4 + 2]; px[o + 3] = data[p * 4 + 3];
    }
    if (STRAY[name]) {
      const [a, b, c2, d] = STRAY[name], solid = (x, y) => px[(y * cw + x) * 4 + 3] > 215, gone = [];
      for (let y = Math.floor(b * ch); y < d * ch; y++) for (let x = Math.floor(a * cw); x < c2 * cw; x++) {
        if (!solid(x, y) && !(solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) gone.push((y * cw + x) * 4 + 3);
      }
      for (const o of gone) px[o] = 0;
    }
    if (LOGO[name]) {
      const [a, b, c2, d] = LOGO[name];
      for (let y = b; y < d; y++) for (let x = a; x < c2; x++) {
        const o = (y * cw + x) * 4;
        if (px[o + 3] > 200 && Math.max(px[o], px[o + 1], px[o + 2]) > 62) { px[o] = 45; px[o + 1] = 50; px[o + 2] = 53; }
      }
    }
    const mask = /^(opp|civ)-/.test(name) ? null : splitUniform(px, cw, ch, FULL);
    await save(name, px, cw, ch, mask, 80);
  }));
}

/** `skip` — 상자 안에 있어도 물들이지 않을 자리 (사람 옆에 붙은 배경 조각)
 * `keep` — 왼쪽부터 이만큼만 쓴다. 시상식 원본의 트로피가 실존하는 상과 닮아 잘라냈다 */
async function scene([hash, name, box, lo, keep = 1, skip]) {
  const meta = await sharp(find(hash)).metadata();
  const height = Math.round(meta.height * FOOT);
  const { data, info } = await sharp(find(hash))
    .extract({ left: 0, top: 0, width: Math.round(meta.width * keep), height })
    .resize(Math.round(720 * keep)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  // 네모와 `skip`은 원본 높이로 잰 값이다
  const fit = (l) => l?.map(([a, b, c, d]) => [a, Math.min(1, b / FOOT), c, Math.min(1, d / FOOT)]);
  if (box && box !== FULL) box = fit(box);
  skip = fit(skip);
  const mask = box ? splitUniform(data, info.width, info.height, box, lo, skip) : null;
  await save(name, data, info.width, info.height, mask, 74);
}

const only = process.env.ONLY;
await Promise.all([
  ...SHEETS.filter((s) => !only || s[1][0].includes(only)).map(sheet),
  ...SCENES.filter((s) => !only || s[1].includes(only)).map(scene),
]);
const keys = Object.keys(manifest).sort();
if (!only) fs.writeFileSync("src/lib/artsize.ts",
  "/** `scripts/art.mjs`가 만든다 — 손으로 고치지 않는다. [가로, 세로, 구단색을 입히는가] */\n"
  + "export const ART = {\n" + keys.map((k) => `  "${k}": [${manifest[k].join(", ")}],`).join("\n") + "\n} as const;\n");
const bytes = fs.readdirSync(OUT).reduce((a, f) => a + fs.statSync(path.join(OUT, f)).size, 0);
console.log(`${keys.length}장 · ${(bytes / 1e6).toFixed(1)}MB`);
