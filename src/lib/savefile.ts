import { browser } from "./browser";
import { IN_TOSS, tossSave } from "./toss";

/**
 * 파일을 남기는 길은 여기 하나다 (백업 · 은퇴 성적표).
 *
 * **웹의 내려받기는 됐는지 알려 주지 않는다.** 앱 안의 브라우저에서는 눌러도 아무 일이 없는데 "저장했습니다"라고
 * 적었다 (실제로 겪음). 그 말을 믿고 선수를 지우면 되돌릴 수 없으므로, 아는 만큼만 말한다.
 */
export type Saved =
  /** 남은 것을 안다 (토스 · 공유 시트에서 고른 것) */
  | "saved"
  /** 내려받기를 시작시켰다. 끝은 모른다 */
  | "started"
  /** 앱 안의 브라우저라 안 남았을 수 있다 */
  | "unsure"
  | "cancelled" | "failed";

/** 내려받기가 믿을 만하지 않은 곳에서는 공유 시트를 먼저 연다 — 거기에 "파일에 저장"과 "이미지 저장"이 있다 */
export async function saveFile(blob: Blob, name: string): Promise<Saved> {
  if (IN_TOSS) return await tossSave(blob, name) ? "saved" : "failed";
  const { app, ios } = browser();
  if (app || ios) {
    const r = await shareFile(blob, name);
    if (r !== "failed") return r;
  }
  try {
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = name;
    a.click();
    // 바로 놓으면 사파리가 읽기 전에 사라진다
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return app ? "unsure" : "started";
  } catch { return "failed"; }
}

/** 공유 시트에 파일을 넘긴다. 못 여는 곳이면 `failed` */
export async function shareFile(blob: Blob, name: string, more: ShareData = {}): Promise<Saved> {
  const file = new File([blob], name, { type: blob.type });
  try {
    if (!navigator.canShare?.({ files: [file] })) return "failed";
    await navigator.share({ files: [file], ...more });
    return "saved";
  } catch (e) {
    return e instanceof Error && e.name === "AbortError" ? "cancelled" : "failed";
  }
}
