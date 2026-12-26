/**
 * 조사 — 앞말의 받침을 보고 고른다.
 *
 * "랜더스이", "새가슴이(가)", "지명타자(으)로"가 화면에 그대로 떴다.
 * 문장에는 `이(가)` · `을(를)` · `와(과)` · `은(는)` · `(으)로`로 적고, 밖으로 나가기 전에
 * 여기를 한 번 지난다. 앞말 뒤의 괄호("홍병찬(24세)")와 따옴표는 건너뛰고 읽는다.
 */
const DIGIT_TAIL: Record<string, number> = { "0": 21, "1": 8, "2": 0, "3": 16, "4": 0, "5": 0, "6": 1, "7": 8, "8": 8, "9": 0 };

/** 받침 번호 (0 = 없음, 8 = ㄹ) */
function tail(before: string): number {
  const w = before.replace(/[»"'”’\s]+$/, "").replace(/\([^()]*\)$/, "").replace(/[»"'”’\s]+$/, "");
  const ch = w[w.length - 1] ?? "";
  if (ch in DIGIT_TAIL) return DIGIT_TAIL[ch];
  const code = ch.charCodeAt(0) - 0xac00;
  return code >= 0 && code < 11172 ? code % 28 : 0;
}

export function josa(text: string): string {
  return text.replace(/이\(가\)|은\(는\)|을\(를\)|와\(과\)|\(으\)로/g, (m, at: number) => {
    const t = tail(text.slice(0, at));
    if (m === "이(가)") return t ? "이" : "가";
    if (m === "은(는)") return t ? "은" : "는";
    if (m === "을(를)") return t ? "을" : "를";
    if (m === "와(과)") return t ? "과" : "와";
    return t && t !== 8 ? "으로" : "로";
  });
}
