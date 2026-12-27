"use client";

import { useEffect, useState } from "react";
import { Art } from "@/components/art";
import { sfx } from "@/lib/sound";

/**
 * 도입 연출.
 *
 * 「새로운 인생 시작」을 누르면 곧바로 입력 폼이 나오던 자리에,
 * **왜 이 인생을 사는지**를 먼저 보여준다. 세 줄이면 충분하다.
 * 두 번째부터는 성가시므로 언제든 건너뛸 수 있게 둔다.
 */
const LINES = [
  "9회말 2아웃. 모두가 자리에서 일어나던 순간,",
  "파울 타구에 맞아 눈을 떠보니 고3 야구선수였다.",
  "여기서부터 다시 시작한다면, 어디까지 갈 수 있을까.",
];

/** 한 글자에 걸리는 시간 */
const CHAR_MS = 42;
/** 줄과 줄 사이 */
const LINE_GAP = 420;

export function Intro({ onDone }: { onDone: () => void }) {
  /*
   * **쌓지 않고 센다.**
   *
   * 예전엔 `setShown(v => [...v, line])`로 줄을 밀어 넣었는데, 개발 모드의
   * StrictMode가 effect를 두 번 돌리면서 같은 줄이 두 번 쌓였다 — 줄 글자를
   * key로 쓰고 있어 React duplicate-key 경고가 91건 났고, 화면에는 **첫 줄이
   * 다 끝난 뒤 한 번 더 타이핑됐다** (실제로 겪음).
   * 몇 줄까지 왔는지만 두면 두 번 돌아도 같은 자리를 가리킨다.
   */
  const [done, setDone] = useState(0);
  const [typing, setTyping] = useState("");
  const shown = LINES.slice(0, done);

  useEffect(() => {
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const run = async () => {
      for (let n = 0; n < LINES.length; n++) {
        const line = LINES[n];
        // 눈을 감게 만든 그 파울 타구
        if (n === 1 && !cancelled) sfx("crack");
        for (let i = 1; i <= line.length; i++) {
          if (cancelled) return;
          setTyping(line.slice(0, i));
          await new Promise<void>((r) => timers.push(setTimeout(r, CHAR_MS)));
        }
        if (cancelled) return;
        setDone(n + 1);
        setTyping("");
        await new Promise<void>((r) => timers.push(setTimeout(r, LINE_GAP)));
      }
      if (!cancelled) {
        await new Promise<void>((r) => timers.push(setTimeout(r, 900)));
        if (!cancelled) onDone();
      }
    };
    void run();
    return () => { cancelled = true; timers.forEach(clearTimeout); };
  }, [onDone]);

  return (
    <button
      onClick={onDone}
      aria-label="건너뛰기"
      className="fixed inset-0 z-50 flex w-full flex-col justify-center text-center"
      style={{ background: "linear-gradient(165deg, #0a1a2e, #06182c 55%, #030d18)" }}
    >
      {/* 첫 줄은 불 켜진 구장, 눈을 뜨는 순간 고교 운동장으로 바뀐다 */}
      <span aria-hidden className="absolute inset-0 mx-auto block max-w-[460px]">
        <Art name="bg-night" y={0.4} eager style={{ position: "absolute", inset: 0, opacity: done < 2 ? 0.75 : 0, transition: "opacity 1.1s" }} />
        <Art name="bg-school" y={0.4} eager style={{ position: "absolute", inset: 0, opacity: done < 2 ? 0 : 0.7, transition: "opacity 1.1s" }} />
        <span className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(3,13,24,.35), rgba(3,13,24,.82) 45%, rgba(3,13,24,.9))" }} />
      </span>
      {/* 여백은 이 칸 안에 둔다 — 바깥에 두면 넓은 화면에서 사라져 글이 구장 그림 왼쪽 끝에 붙는다 (실제로 겪음) */}
      <div className="relative mx-auto w-full max-w-[460px] px-7">
        <div className="text-[10px] font-black uppercase tracking-[0.3em] text-white/35">
          Bottom of the 9th · 2 Outs
        </div>
        <div className="mt-5 min-h-[168px] space-y-2.5">
          {shown.map((l, i) => (
            <p key={i} className="rise text-[17px] font-bold leading-relaxed text-white/90">{l}</p>
          ))}
          {typing && (
            <p className="text-[17px] font-bold leading-relaxed text-white/90">
              {typing}
              {/* 아직 안 찍힌 글자도 자리는 차지한다 — 안 그러면 가운데 맞춘 줄이 찍힐 때마다 흔들린다 */}
              <span className="relative"><span className="absolute left-0.5 top-[3px] h-[17px] w-[2px] animate-pulse bg-white/80" /></span>
              <span className="opacity-0">{LINES[done]?.slice(typing.length)}</span>
            </p>
          )}
        </div>
        <div className="mt-8 text-[11px] font-bold text-white/40">화면을 누르면 건너뜁니다</div>
      </div>
    </button>
  );
}
