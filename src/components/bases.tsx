import { situationText, type Situation } from "@/lib/clutch";

/** 위에서 본 내야 — 주자가 선 자리에 불이 들어온다 */
export function Diamond({ on, size = 34 }: { on: Situation["on"]; size?: number }) {
  const at = [[36, 22], [22, 8], [8, 22]] as const;
  return (
    <svg width={size} height={size * 0.78} viewBox="0 0 44 34" aria-hidden className="shrink-0">
      {at.map(([x, y], i) => (
        <rect key={i} x={x - 6.2} y={y - 6.2} width={12.4} height={12.4} rx={1.6} transform={`rotate(45 ${x} ${y})`}
          fill={on[i] ? "#ffd34d" : "rgba(4,12,24,.45)"} stroke={on[i] ? "#ffd34d" : "rgba(255,255,255,.65)"} strokeWidth={1.8} />
      ))}
    </svg>
  );
}

/** 주자와 아웃 — 그림과 말을 같이 둔다 */
export function BaseState({ at }: { at: Situation }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <Diamond on={at.on} />
      <span className="text-[13px] font-black">{situationText(at)}</span>
    </span>
  );
}
