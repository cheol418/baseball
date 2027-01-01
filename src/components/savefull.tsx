"use client";

import { useEffect, useMemo, useState } from "react";
import { backupSaid, downloadBackup } from "@/components/backup";
import { PHASE_LABEL } from "@/lib/phases";
import { askCleanup, deleteGames, isUnsaved, useCodex, useGames, useSaveTrouble } from "@/lib/storage";
import { ask } from "@/lib/toss";

/**
 * 저장 공간이 가득 찼을 때.
 *
 * 게임은 멈추지 않는다 — 못 쓴 것은 `storage.ts`가 들고 있다. 여기서는 그 사실을
 * 알리고 자리를 비울 길을 낸다. 말없이 넘어가면 창을 닫는 순간 사라진 줄도 모른다.
 */

/** 중계가 도는 동안에는 안내를 미룬다 — 덮으면 경기를 못 보고 지나간다 */
let holding = 0;
const HOLD = "slb:save-hold";
/** 보관함도 이때는 선수를 갈아 끼우지 않는다 */
export const isHolding = () => holding > 0;
export function useHoldSaveAsk(on: boolean) {
  useEffect(() => {
    if (!on) return;
    holding++; window.dispatchEvent(new Event(HOLD));
    return () => { holding--; window.dispatchEvent(new Event(HOLD)); };
  }, [on]);
}

/** 머리줄에 붙는 표시 — 안내를 닫은 뒤에도 저장이 안 되고 있음을 말하고, 누르면 다시 연다 */
export function SaveChip() {
  const { stuck } = useSaveTrouble();
  if (!stuck) return null;
  return (
    <button type="button" onClick={() => askCleanup(true)}
      className="shrink-0 whitespace-nowrap rounded-full bg-[var(--danger)] px-2.5 py-1.5 text-[11px] font-black text-white">
      ⚠ 저장 안 됨
    </button>
  );
}

/** 앱 뿌리에 한 번 */
export function SaveGuard() {
  const { stuck, ask } = useSaveTrouble();
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const on = () => setHeld(holding > 0);
    window.addEventListener(HOLD, on);
    return () => window.removeEventListener(HOLD, on);
  }, []);
  useEffect(() => {
    if (!stuck) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [stuck]);
  const [saved, setSaved] = useState(false);

  if (saved) {
    return (
      <Sheet>
        <div className="eyebrow">Storage</div>
        <h3 className="mt-0.5 text-[17px] font-black">저장했습니다</h3>
        <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--ink-2)]">자리가 생겨 지금까지의 진행을 모두 저장했습니다.</p>
        <button onClick={() => setSaved(false)} className="btn btn-primary mt-4 w-full py-3 text-[13px]">이어서 하기</button>
      </Sheet>
    );
  }
  return ask && !held ? <Cleanup onSaved={() => setSaved(true)} /> : null;
}

function Sheet({ children }: { children: React.ReactNode }) {
  return (
    <div role="dialog" aria-modal="true" aria-label="저장 공간"
      className="fit fixed inset-0 z-[70] flex items-center justify-center bg-black/55 px-5 backdrop-blur-[2px]">
      <div className="pop flex max-h-[92dvh] w-full max-w-[420px] flex-col rounded-2xl bg-[var(--surface)] p-5 shadow-2xl">
        {children}
      </div>
    </div>
  );
}

function Cleanup({ onSaved }: { onSaved: () => void }) {
  const { games } = useGames();
  const { blocked } = useSaveTrouble();
  const codex = useCodex();
  const [picked, setPicked] = useState<string[]>([]);
  const [short, setShort] = useState(false);
  const [said, setSaid] = useState<ReturnType<typeof backupSaid>>(null);

  // 은퇴한 선수 먼저, 그다음은 오래 손대지 않은 순서. 지금 저장을 기다리는 선수는 내놓지 않는다
  const rows = useMemo(() => {
    const named = new Set(codex.careers.map((c) => c.id));
    return games.filter((g) => !isUnsaved(g.id)).map((g) => ({
      id: g.id, name: g.player.name, retired: g.phase === "RETIRED", at: g.savedAt ?? g.createdAt,
      text: g.phase === "RETIRED"
        ? `은퇴 · ${g.year}년 · ${g.player.age}세${named.has(g.id) ? " · 도감 명부에는 남음" : ""}`
        : `${g.year}년 · ${g.player.age}세 · ${PHASE_LABEL[g.phase] ?? g.phase}`,
      kb: Math.max(1, Math.round(JSON.stringify(g).length / 1024)),
    })).sort((a, b) => Number(b.retired) - Number(a.retired) || a.at - b.at);
  }, [games, codex]);

  const chosen = picked.filter((id) => rows.some((r) => r.id === id));
  const toggle = (id: string) => setPicked((v) => v.includes(id) ? v.filter((x) => x !== id) : [...v, id]);
  const clean = async () => {
    if (!await ask(`${chosen.length}명의 기록을 삭제할까요? 되돌릴 수 없습니다.`, "삭제")) return;
    const ok = deleteGames(chosen);
    setPicked([]);
    setShort(!ok);
    if (ok) onSaved();
  };

  return (
    <Sheet>
      <div className="eyebrow">Storage</div>
      <h3 className="mt-0.5 text-[17px] font-black">{blocked ? "이 브라우저는 저장을 막고 있습니다" : "저장 공간이 가득 찼습니다"}</h3>
      <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--ink-2)]">
        게임은 계속할 수 있지만, <b className="text-[var(--danger)]">지금부터의 진행은 창을 닫으면 사라집니다.</b>{" "}
        {blocked ? "브라우저 설정에서 쿠키와 사이트 데이터 저장을 허용하거나, 다른 브라우저로 열어 주세요."
          : rows.length > 0 ? "안 하는 선수를 지우면 바로 저장됩니다." : "지울 다른 선수가 없으니 파일로 내보내 두세요."}
      </p>
      {short && <p className="mt-2 text-[12px] font-bold text-[var(--danger)]">아직 자리가 모자랍니다. 조금 더 지워 주세요.</p>}
      {said && <p role="status" className={`mt-2 text-[12px] font-bold ${said.ok ? "text-[var(--brand-2)]" : "text-[var(--danger)]"}`}>{said.text}</p>}

      {rows.length > 0 && (
        <ul className="mt-3 flex min-h-0 flex-col gap-1.5 overflow-y-auto">
          {rows.map((r) => {
            const on = chosen.includes(r.id);
            return (
              <li key={r.id}>
                <button type="button" role="checkbox" aria-checked={on} onClick={() => toggle(r.id)}
                  className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left ${
                    on ? "border-[var(--danger)] bg-[var(--surface-2)]" : "border-[var(--line)]"}`}>
                  <span aria-hidden className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border text-[12px] font-black text-white ${
                    on ? "border-[var(--danger)] bg-[var(--danger)]" : "border-[var(--ink-3)]"}`}>{on ? "✓" : ""}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-extrabold">{r.name}</span>
                    <span className="block text-[11px] text-[var(--ink-3)]">{r.text}</span>
                  </span>
                  <span className="num shrink-0 text-[12px] text-[var(--ink-3)]">{r.kb}KB</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-3 flex shrink-0 flex-col gap-2">
        {rows.length > 0 && (
          <button onClick={clean} disabled={!chosen.length} className="btn btn-primary w-full py-3 text-[13px] disabled:opacity-40">
            {chosen.length ? `${chosen.length}명 지우고 저장하기` : "지울 선수를 고르세요"}
          </button>
        )}
        <div className="flex gap-2">
          <button onClick={async () => setSaid(backupSaid(await downloadBackup()))} className="btn btn-ghost flex-1 py-2.5 text-[12.5px]">⬇ 전부 내보내기</button>
          <button onClick={() => askCleanup(false)} className="btn btn-ghost flex-1 py-2.5 text-[12.5px]">저장 없이 계속</button>
        </div>
      </div>
    </Sheet>
  );
}
