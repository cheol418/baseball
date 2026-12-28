/**
 * 토스 앱 안에서만 다른 것 — SDK를 부르는 단일 소스 (광고만 `ads.ts`가 따로 부른다).
 *
 * `scripts/toss.mjs`가 빌드할 때 `NEXT_PUBLIC_TOSS=1`을 준다. **웹(Vercel)에는 없으므로 여기 있는 것은 전부 잠들어 있다.**
 * SDK는 쓸 때 부르고 늘 받아 준다 — 토스 앱 밖에서는 거짓을 주는 게 아니라 던진다.
 */
export const IN_TOSS = process.env.NEXT_PUBLIC_TOSS === "1";

const sdk = () => import("@apps-in-toss/web-framework");
/** 되면 하고, 안 되면 게임을 막지 않는다 */
const quietly = async (fn: () => unknown) => { try { await fn(); } catch { /* 토스 앱 밖이거나 옛 버전 */ } };

/** 상태바·홈 막대에 가리는 만큼을 CSS로 넘긴다 (`toss.css`가 쓴다) */
function place(inset: { top?: number; bottom?: number } | undefined) {
  const css = document.documentElement.style;
  if (typeof inset?.top === "number") css.setProperty("--sat", `${inset.top}px`);
  if (typeof inset?.bottom === "number") css.setProperty("--sab", `${inset.bottom}px`);
}

/** 앱 뿌리에서 한 번. 돌려주는 함수를 부르면 듣기를 그만둔다 */
export function startToss(onBack: () => void): () => void {
  let live = true;
  const offs: (() => void)[] = [];
  void quietly(async () => {
    const { SafeArea, Screen, User, graniteEvent } = await sdk();
    if (!live) return;
    void quietly(() => place(SafeArea.get()));
    void quietly(() => { offs.push(SafeArea.subscribe({ onEvent: place })); });
    void quietly(() => { offs.push(graniteEvent.addEventListener("backEvent", { onEvent: onBack })); });
    // 홈런 더비는 화면을 끌며 친다 — 왼쪽 끝에서 끌기 시작하면 앱이 닫힐 수 있다
    void quietly(() => Screen.setIosSwipeBack({ isEnabled: false }));
    // 토스 점검표의 "사용자 식별자 값을 확인하여 저장". 이 기기에만 두고 밖으로 보내지 않는다
    void quietly(async () => { localStorage.setItem("slb:toss-user", (await User.getAnonymousKey()).hash); });
  });
  return () => { live = false; for (const off of offs) off(); };
}

export const closeToss = () => quietly(async () => { await (await sdk()).Screen.close(); });

/** 웹뷰에서는 `<a download>`를 믿을 수 없어 토스가 파일을 남기게 한다. 못 했으면 거짓 */
export async function tossSave(blob: Blob, fileName: string): Promise<boolean> {
  try {
    const url = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = () => rej(r.error);
      r.readAsDataURL(blob);
    });
    const { File } = await sdk();
    await File.saveBase64({ data: url.slice(url.indexOf(",") + 1), fileName, mimeType: blob.type });
    return true;
  } catch { return false; }
}

export async function tossCopy(text: string): Promise<boolean> {
  try { await (await sdk()).Clipboard.setText(text); return true; } catch { return false; }
}

// ── 뒤로가기 — 나중에 뜬 것부터 닫는다
const backs: (() => void)[] = [];
export function pushBack(fn: () => void): () => void {
  backs.push(fn);
  return () => { const i = backs.lastIndexOf(fn); if (i >= 0) backs.splice(i, 1); };
}
/** 닫을 것이 있으면 닫고 참 */
export function goBack(): boolean {
  const top = backs.at(-1);
  top?.();
  return !!top;
}

// ── 되묻기 — 웹은 브라우저 확인창 그대로. 웹뷰의 확인창은 앱마다 다르게 떠서(안 뜨기도 한다) 우리가 그린다
export interface Question { text: string; ok: string; answer: (yes: boolean) => void }
let question: Question | null = null;
const ears = new Set<() => void>();
const tell = (q: Question | null) => { question = q; for (const f of ears) f(); };
export const questionNow = () => question;
export const onQuestion = (f: () => void) => { ears.add(f); return () => { ears.delete(f); }; };

export function ask(text: string, ok: string): Promise<boolean> {
  if (!IN_TOSS) return Promise.resolve(window.confirm(text));
  question?.answer(false);
  return new Promise((res) => tell({ text, ok, answer: (yes) => { tell(null); res(yes); } }));
}
