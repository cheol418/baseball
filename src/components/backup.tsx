"use client";

import { useRef, useState } from "react";
import { backupFilename, buildBackup, IMPORT_MESSAGE, parseBackup, type BackupData, type MergeMode } from "@/lib/backup";
import { CLOUD } from "@/lib/host";
import { useDerby } from "@/lib/derbyscore";
import { exportAll, importAll, readCodex, useCodex, useGames } from "@/lib/storage";
import { useBack } from "@/components/toss";
import { browser } from "@/lib/browser";
import { type Saved, saveFile } from "@/lib/savefile";
import { IN_TOSS } from "@/lib/toss";

/** 가진 기록 전부(선수 · 도감 · 홈런 더비)를 파일로 내려받는다 — 저장이 막혔을 때의 안내도 이것을 쓴다 */
export const downloadBackup = (): Promise<Saved> =>
  saveFile(new Blob([JSON.stringify(exportAll(), null, 1)], { type: "application/json" }), backupFilename());

/** 내보낸 뒤에 할 말. 남았는지 모르면 모른다고 적는다 — 믿고 선수를 지우면 되돌릴 수 없다 */
export function backupSaid(r: Saved): { ok: boolean; text: string } | null {
  switch (r) {
    case "saved": return { ok: true, text: "파일로 내보냈습니다." };
    case "started": return { ok: true, text: "내려받기를 시작했습니다. 선수를 지우기 전에 파일이 있는지 확인해 주세요." };
    case "unsure": return { ok: false, text: `${browser().app ?? "이 앱"} 안에서는 파일이 남지 않을 수 있습니다. 파일이 안 보이면 ${CLOUD ? "로그인해서 보관해 주세요." : "선수를 지우지 마세요."}` };
    case "failed": return { ok: false, text: `파일로 내보내지 못했습니다. ${IN_TOSS ? "토스 앱을 최신 버전으로 올린 뒤 " : ""}다시 시도해 주세요.` };
    case "cancelled": return null;
  }
}

/**
 * 기록 옮기기.
 *
 * 세이브가 브라우저 안에만 있어서 다른 PC로 가면 아무것도 없었다.
 * 파일로 내보내고 들여오는 길을 낸다 — 계정 없이, 지금 당장.
 *
 * 들여올 때 **바로 덮어쓰지 않는다.** 무엇이 새로 들어오고 무엇이 바뀌는지
 * 먼저 보여주고 확인을 받는다 — 기록은 되돌릴 수 없다.
 */
export function BackupPanel() {
  const { games, hydrated } = useGames();
  const codex = useCodex(), derby = useDerby();
  // 선수를 다 지웠어도 도감이 남아 있으면 옮길 것이 있다
  const empty = !games.length && !codex.ids.length && !codex.careers.length && !derby.length;
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<BackupData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [mode, setMode] = useState<MergeMode>("newer");

  useBack(pending ? () => setPending(null) : null);

  const download = async () => {
    const said = backupSaid(await downloadBackup());
    setDone(said?.ok ? said.text : null);
    setError(said && !said.ok ? said.text : null);
  };

  const onPick = async (file: File | undefined) => {
    setError(null); setDone(null);
    if (!file) return;
    const r = parseBackup(await file.text());
    if (!r.ok) { setError(IMPORT_MESSAGE[r.error]); return; }
    setPending(r);
  };

  // 확인 화면에 쓸 미리보기 — 실제로 합치기 전에 무엇이 바뀌는지 센다
  const preview = pending && (() => {
    const mine = new Map(games.map((g) => [g.id, g]));
    let add = 0, replace = 0, keep = 0;
    for (const g of pending.games) {
      const cur = mine.get(g.id);
      if (!cur) { add++; continue; }
      if (mode === "both") { add++; continue; }
      if (mode === "keep") { keep++; continue; }
      const newer = (g.savedAt ?? g.createdAt) > (cur.savedAt ?? cur.createdAt);
      if (mode === "replace" || newer) replace++; else keep++;
    }
    return { add, replace, keep };
  })();

  const confirm = () => {
    if (!pending) return;
    const before = readCodex().ids.length;
    const p = importAll(pending, mode);
    setPending(null);
    if (!p) { setError("저장 공간이 모자라 가져오지 못했습니다. 안 하는 선수를 지운 뒤 다시 시도하세요."); return; }
    const cells = readCodex().ids.length - before;
    setDone(`가져왔습니다 — ${[
      pending.games.length > 0 && `새로 ${p.added.length}명 · 교체 ${p.updated.length}명 · 유지 ${p.kept.length}명`,
      cells > 0 && `도감 ${cells}칸 추가`,
      pending.derby.length > 0 && "홈런 더비 순위 합침",
    ].filter(Boolean).join(" · ") || "도감에 새로 채울 칸이 없었습니다"}.`);
  };

  return (
    <>
      <div className="card flex flex-col gap-2.5 px-4 py-4">
        <p className="text-[11.5px] leading-relaxed text-[var(--ink-3)]">
          {IN_TOSS
            ? <>기록은 이 기기에만 저장됩니다. 선수와 도감, 홈런 더비 기록을 파일로 내보내 두면 <b>기기를 바꿔도 이어서</b> 할 수 있습니다.</>
            : <>{CLOUD ? "로그인하지 않아도 기록을 옮길 수 있습니다." : "기록은 이 브라우저에만 저장됩니다."} 선수와 도감, 홈런 더비 기록을 파일로 내보내 두면 <b>다른 PC나 브라우저에서 이어서</b> 할 수 있습니다.</>}
        </p>
        <div className="flex gap-2">
          <button onClick={download} disabled={!hydrated || empty}
            className="btn btn-primary flex-1 py-2.5 text-[13px] disabled:opacity-40">
            ⬇ 내보내기{hydrated && games.length > 0 ? ` (${games.length}명)` : ""}
          </button>
          <button onClick={() => fileRef.current?.click()} disabled={!hydrated}
            className="btn btn-ghost flex-1 py-2.5 text-[13px] disabled:opacity-40">
            ⬆ 가져오기
          </button>
        </div>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden"
          onChange={(e) => { void onPick(e.target.files?.[0]); e.target.value = ""; }} />
        {error && <p className="text-[11.5px] font-bold text-[var(--danger)]">⚠ {error}</p>}
        {done && <p className="text-[11.5px] font-bold text-[var(--brand-2)]">{done}</p>}
      </div>

      {/* 덮어쓰기 전에 무엇이 바뀌는지 먼저 보여준다 */}
      {pending && preview && (
        <div className="fit fixed inset-0 z-[60] flex items-end justify-center bg-black/55 p-4 sm:items-center"
          onClick={() => setPending(null)}>
          <div className="w-full max-w-[420px] rounded-2xl bg-[var(--surface)] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}>
            <div className="eyebrow">Import</div>
            <h3 className="mt-0.5 text-[17px] font-black">{pending.games.length ? `${pending.games.length}명을 가져옵니다` : "도감과 더비 기록을 가져옵니다"}</h3>

            {pending.games.length > 0 && (<>
            <div className="mt-3 flex flex-col gap-1.5">
              {([
                ["newer", "최신만 남기기", "같은 선수는 저장 시각이 늦은 쪽을 씁니다 (권장)"],
                ["both", "둘 다 남기기", "같은 선수를 복사본으로 따로 추가합니다"],
                ["replace", "파일 쪽으로 덮어쓰기", "지금 진행 상황이 사라질 수 있습니다"],
                ["keep", "지금 것 지키기", "새로운 선수만 추가합니다"],
              ] as const).map(([id, label, desc]) => (
                <button key={id} onClick={() => setMode(id)}
                  className={`card px-3.5 py-2.5 text-left transition ${
                    mode === id ? "!border-[var(--brand)] ring-2 ring-[var(--brand)]/20" : ""}`}>
                  <div className="text-[12.5px] font-extrabold">{label}</div>
                  <div className="mt-0.5 text-[11px] text-[var(--ink-3)]">{desc}</div>
                </button>
              ))}
            </div>

            <div className="tabular mt-3 rounded-lg bg-[var(--surface-2)] px-3 py-2.5 text-[12px]">
              새로 추가 <b>{preview.add}명</b> · 교체 <b style={{ color: preview.replace ? "var(--danger)" : undefined }}>{preview.replace}명</b> · 그대로 <b>{preview.keep}명</b>
            </div>
            </>)}
            {(pending.codex.ids.length > 0 || pending.derby.length > 0) && (
              <p className="mt-2 text-[11.5px] leading-relaxed text-[var(--ink-3)]">
                도감은 빈칸만 더 채우고, 홈런 더비는 높은 점수 다섯 개를 남깁니다.
              </p>
            )}

            <div className="mt-3 flex gap-2">
              <button onClick={() => setPending(null)} className="btn btn-ghost flex-1 py-2.5 text-[13px]">취소</button>
              <button onClick={confirm} className="btn btn-primary flex-1 py-2.5 text-[13px]">가져오기</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export { buildBackup };
