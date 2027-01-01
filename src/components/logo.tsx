/**
 * 타이틀 로고.
 *
 * SVG 글자로 그린다 — 외곽선을 글자 **뒤에** 깔려면 `paint-order`가 필요한데,
 * HTML 글자에서는 웹뷰마다 다르게 그려진다.
 */
export function Logo({ className = "" }: { className?: string }) {
  const base = {
    textAnchor: "middle" as const, paintOrder: "stroke" as const, strokeLinejoin: "round" as const,
    fontFamily: 'var(--font-logo), "Apple SD Gothic Neo", sans-serif',
  };
  return (
    <svg viewBox="0 0 360 172" className={className} role="img" aria-label="야구는 9회말 2아웃부터">
      <defs>
        <linearGradient id="logo-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff3b8" /><stop offset=".48" stopColor="#ffd34d" /><stop offset="1" stopColor="#f39a1c" />
        </linearGradient>
      </defs>
      <g transform="rotate(-3 180 90)">
        {/* 배트가 지나간 자리 */}
        <path d="M22 150 Q150 124 262 130 Q160 134 30 160z" fill="var(--danger)" />
        <text x="98" y="50" fontSize="42" fill="#fff" stroke="#071528" strokeWidth="11" {...base}>야구는</text>
        <text x="180" y="112" fontSize="68" letterSpacing="-2" stroke="#071528" strokeWidth="17" fill="#071528" {...base}>9회말 2아웃</text>
        <text x="180" y="112" fontSize="68" letterSpacing="-2" stroke="#fff" strokeWidth="7" fill="url(#logo-gold)" {...base}>9회말 2아웃</text>
        <text x="296" y="152" fontSize="38" fill="#fff" stroke="#071528" strokeWidth="11" {...base}>부터</text>
        {/* 아웃 카운트 — 두 개 켜졌고 하나 남았다 */}
        <g transform="translate(190 34)">
          <rect x="-8" y="-13" width="86" height="26" rx="13" fill="#071528" stroke="#fff" strokeOpacity=".35" />
          <text x="12" y="5" fontSize="13" fontWeight="700" fill="#fff" fontFamily="var(--font-scoreboard), sans-serif" textAnchor="middle">OUT</text>
          <circle cx="35" r="6" fill="#ff4a4a" /><circle cx="50" r="6" fill="#ff4a4a" />
          <circle cx="65" r="5.5" fill="none" stroke="#fff" strokeOpacity=".55" />
        </g>
      </g>
    </svg>
  );
}
