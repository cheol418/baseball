"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useBack } from "@/components/toss";
import { AD_MODE, loadAd, showTossAd, showWebAd, type AdFail, type AdSlot } from "@/lib/ads";
import { restBreaks } from "@/lib/adbreak";
import { holdSound } from "@/lib/sound";

type State = "loading" | "ready" | "showing" | AdFail;

/**
 * 보상형 광고 한 자리.
 *
 * `on`이 켜지면 미리 받는다 — 누른 뒤에 받으면 그만큼 멈춘 것처럼 보인다.
 * 한 번 띄우면 다시 받아야 하므로 닫힐 때 다음 것을 건다.
 * 못 받으면 `failed`에서 멈춘다. 화면은 그렇다고 말하고 `retry`를 단추로 내준다.
 * `blocked`는 토스가 막은 것이라 단추를 치운다 — 다시 시도해도 늘 같은 답이다.
 * `view`는 화면 최상위에 그린다 (가짜 광고가 뜨는 자리. 토스에서는 비어 있다).
 */
export function useRewardedAd(slot: AdSlot, on: boolean): {
  state: State; show: (onReward: () => void) => void; retry: () => void; view: ReactNode;
} {
  const [state, setState] = useState<State>("loading");
  const [round, setRound] = useState(0);
  const [mock, setMock] = useState<{ onReward: () => void } | null>(null);

  useEffect(() => {
    if (!on || AD_MODE === "off") return;
    return loadAd(slot, () => setState("ready"), setState);
  }, [slot, on, round]);

  const retry = useCallback(() => {
    setState("loading");
    setRound((r) => r + 1);
  }, []);

  const close = useCallback(() => {
    holdSound(false);
    setMock(null);
    retry();
  }, [retry]);

  // 광고가 떠 있는 동안의 뒤로가기는 광고의 것이다 — 뒤에서 화면이 넘어가지 않게 받아 두기만 한다
  useBack(state === "showing" ? () => {} : null);

  const show = useCallback((give: () => void) => {
    if (state !== "ready") return;
    const onReward = () => { restBreaks(); give(); };
    setState("showing");
    holdSound(true);
    if (AD_MODE === "mock") setMock({ onReward });
    else if (AD_MODE === "web") showWebAd({ onReward, onClose: close });
    else showTossAd(slot, { onReward, onClose: close });
  }, [slot, state, close]);

  return { state, show, retry, view: mock && <MockAd onReward={mock.onReward} onClose={close} /> };
}

/** 가짜 광고 — 끝까지 보면 보상, 중간에 닫으면 없음. 개발할 때만 뜬다 */
function MockAd({ onReward, onClose }: { onReward: () => void; onClose: () => void }) {
  const [left, setLeft] = useState(3);
  const paid = useRef(false);
  useEffect(() => {
    if (left <= 0) {
      if (!paid.current) { paid.current = true; onReward(); }
      return;
    }
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left, onReward]);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="테스트 광고"
      className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-4 bg-black px-6 text-center text-white">
      <div className="text-[12px] font-bold opacity-60">테스트 광고</div>
      <div className="text-[18px] font-black">{left > 0 ? `${left}초 뒤에 보상을 받습니다` : "보상을 받았습니다"}</div>
      <button type="button" onClick={onClose} className="btn btn-ghost px-5 py-2.5 text-[13px]">
        {left > 0 ? "보상 없이 닫기" : "닫기"}
      </button>
    </div>, document.body);
}
