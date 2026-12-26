/**
 * 앞 단계에서 고른 유형이 뒷 단계의 능력치에 살아 있는가.
 *
 * 유형 × 투구폼 × 후보 종류를 전부 돌려, 생성 직후의 능력치를 읽는다.
 * 대표 능력·포기한 능력은 유형 설명을 보고 여기 손으로 적는다 —
 * 엔진의 가중치를 그대로 다시 읽으면 스스로에게 묻는 꼴이다.
 */
import { RNG } from "../src/lib/rng";
import { abilityKeys, ARM_SLOTS, getAb, overall, rollCandidate, STYLES } from "../src/lib/player";
import type { AbilityKey } from "../src/lib/types";

const SAY: Record<string, { core: string[]; weak: string[] }> = {
  교타자: { core: ["contact"], weak: ["power"] },
  출루형: { core: ["eye"], weak: ["power"] },
  거포: { core: ["power"], weak: ["speed"] },
  중장거리형: { core: ["power", "contact"], weak: [] },
  호타준족: { core: ["speed"], weak: [] },
  대도: { core: ["speed"], weak: ["power"] },
  수비형: { core: ["defense"], weak: ["power"] },
  강견형: { core: ["arm"], weak: ["contact"] },
  철인형: { core: ["durability"], weak: [] },
  해결사: { core: ["mental"], weak: ["speed"] },
  파워피처: { core: ["velocity"], weak: ["control"] },
  제구형: { core: ["control"], weak: ["velocity"] },
  기교파: { core: ["breaking"], weak: ["velocity"] },
  땅볼유도형: { core: ["movement"], weak: ["velocity"] },
  이닝이터: { core: ["stamina"], weak: ["velocity"] },
  탈삼진형: { core: ["velocity", "breaking"], weak: ["control"] },
  노련형: { core: ["mental"], weak: ["velocity"] },
  고무팔: { core: ["durability"], weak: ["velocity"] },
};
let bad = 0, total = 0;
console.log("■ 고른 유형 ↔ 생성 능력치 (투구폼 4종 × 후보 3종)");
for (const st of STYLES) {
  const { core, weak } = SAY[st.name];
  let n = 0, low = 0, flip = 0, glass = 0, rank = 0, ovr = 0;
  for (const arm of st.kind === "PITCHER" ? ARM_SLOTS.map((a) => a.id) : [undefined]) {
    for (const bias of [-1, 0, 1]) for (let i = 0; i < 500; i++) {
      const p = rollCandidate({
        name: "표본", number: 1, kind: st.kind, position: st.kind === "PITCHER" ? "SP" : "CF",
        bats: "R", throws: "R", styleId: st.id, armSlot: arm, bias,
      }, new RNG(9000 + i * 17));
      const at = (k: string) => getAb(p.abilities, k as AbilityKey);
      n++; ovr += overall(p);
      for (const c of core) {
        const above = abilityKeys(p.kind).filter((k) => at(k) > at(c)).length;
        rank += (above + 1) / core.length;
        if (above + 1 > 4) low++;                 // 여덟 개 중 하위 절반
        if (weak.some((w) => at(w) > at(c))) flip++;
      }
      if (core.includes("durability") && p.trait === "glass") glass++;
    }
  }
  total += n; bad += low + flip + glass;
  console.log(`  ${st.name.padEnd(7)} 대표 능력 평균 ${(rank / n).toFixed(2)}위 · 하위 절반 ${low} · 약점이 더 높음 ${flip} · 유리몸 ${glass} · OVR ${(ovr / n).toFixed(1)}`);
}
console.log(bad ? `✗ ${total}명 중 어긋남 ${bad}건` : `✓ ${total}명 중 어긋남 0건`);
if (bad) process.exitCode = 1;
