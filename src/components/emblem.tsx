"use client";

import { teamById } from "@/lib/teams";

/**
 * 구단 엠블럼.
 *
 * 실제 구단 로고도, 그 구단의 마스코트 얼굴도 쓰지 않는다 — 구단명이 이미
 * 모델을 떠올리게 하므로 그림은 **그 상징의 다른 조각**(별자리·발바닥·책·굴)을 그린다.
 *
 * 모두 같은 방패 틀 위에 실루엣만 갈아 끼우는 구조다 —
 * 한 화면에 여러 팀이 나와도 한 리그처럼 보인다.
 */

/** 마크 실루엣 — 24×24 좌표계에 그린다. 뚫린 자리는 방패 색(BG)으로 칠한다 */
const BG = "var(--mark-bg)";
const MARK: Record<string, React.ReactNode> = {
  // 제미니스 — 나란한 두 줄기 별과 그 사이를 잇는 선
  SEO: (
    <g>
      <path d="M8.4 5.2L7.6 11l-1 6.6M15.6 5.2l.8 5.8 1 6.6M7.6 11h8.8" fill="none" stroke="currentColor" strokeWidth="1" />
      <path d="M8.4 2.2l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9zM15.6 2.2l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" />
      <circle cx="7.6" cy="11" r="1.5" />
      <circle cx="16.4" cy="11" r="1.5" />
      <circle cx="6.6" cy="17.6" r="1.7" />
      <circle cx="17.4" cy="17.6" r="1.7" />
    </g>
  ),
  // 그리즐스 — 큰 볼록살 하나, 발가락 넷과 발톱
  JAM: (
    <g>
      <path d="M12 11c3.4 0 6 2.4 6 5 0 2.1-1.7 3.2-3.4 3.2-1 0-1.7-.4-2.6-.4s-1.6.4-2.6.4C7.7 19.2 6 18.1 6 16c0-2.6 2.6-5 6-5z" />
      <ellipse cx="5.4" cy="10.6" rx="1.6" ry="2.1" />
      <ellipse cx="9.6" cy="7.6" rx="1.7" ry="2.3" />
      <ellipse cx="14.4" cy="7.6" rx="1.7" ry="2.3" />
      <ellipse cx="18.6" cy="10.6" rx="1.6" ry="2.1" />
      <path d="M4.7 7.9l.4-2 .8 2zM9 4.7l.6-2.2.6 2.2zM13.8 4.7l.6-2.2.6 2.2zM18.1 7.9l.8-2 .4 2z" />
    </g>
  ),
  // 히로익스 — 펼친 책 위로 떠오른 별
  KHO: (
    <g>
      <path d="M12 2l1.7 3.5 3.9.5-2.8 2.7.7 3.8L12 10.7l-3.5 1.8.7-3.8L6.4 6l3.9-.5z" />
      <path d="M11.4 19.6c-1.8-1.3-4.2-1.8-7-1.6v-5.2c2.8-.2 5.2.4 7 1.7zM12.6 19.6c1.8-1.3 4.2-1.8 7-1.6v-5.2c-2.8-.2-5.2.4-7 1.7z" />
    </g>
  ),
  // 랜드폴스 — 물살을 가르는 상륙정
  INC: (
    <g>
      <path d="M9.6 4h1.3v4H9.6zM10.9 4l4.3 1.5-4.3 1.5z" />
      <path d="M7.4 8h7v2.9h-7z" />
      <path d="M4 11.4h16l-2.6 4.4H6z" />
      <path d="M3.8 18.2c1.4-1.2 2.7-1.2 4.1 0s2.7 1.2 4.1 0 2.7-1.2 4.1 0 2.7 1.2 4.1 0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </g>
  ),
  // 매지션스 — 뾰족탑 셋과 별
  SUW: (
    <g>
      <path d="M12 6.2l2.7 4.3V19H9.3v-8.5z" />
      <path d="M6.4 9.6l2 3.2V19h-4v-6.2zM17.6 9.6l2 3.2V19h-4v-6.2z" />
      <path d="M12 1.2l.7 1.5 1.6.2-1.2 1.1.3 1.6-1.4-.8-1.4.8.3-1.6-1.2-1.1 1.6-.2z" />
      <path d="M10.8 19v-3a1.2 1.2 0 0 1 2.4 0v3z" fill={BG} />
      <circle cx="12" cy="11.8" r=".9" fill={BG} />
    </g>
  ),
  // 파이어윙스 — 날개 편 독수리 셋이 이룬 편대
  DAJ: (
    <g>
      <path d="M12 3.4l1 2.2 8-2.2-4.8 5.6-2.3-.3-.6 2.8 1.5 2h-5.6l1.5-2-.6-2.8-2.3.3L3 3.4l8 2.2z" />
      <path d="M12 3.4l1 2.2 8-2.2-4.8 5.6-2.3-.3-.6 2.8 1.5 2h-5.6l1.5-2-.6-2.8-2.3.3L3 3.4l8 2.2z" transform="translate(1.2 10.2) scale(.5)" />
      <path d="M12 3.4l1 2.2 8-2.2-4.8 5.6-2.3-.3-.6 2.8 1.5 2h-5.6l1.5-2-.6-2.8-2.3.3L3 3.4l8 2.2z" transform="translate(10.8 10.2) scale(.5)" />
    </g>
  ),
  // 라이언하츠 — 갈기를 세우고 입을 크게 벌린 사자
  DAG: (
    <g>
      <path d="M12 1.6l2.3 2.2 3.1-.9.8 3.1 3.1.9-.9 3.1 2.2 2.3-2.2 2.3.9 3.1-3.1.9-.8 3.1-3.1-.9L12 22.8l-2.3-2-3.1.9-.8-3.1-3.1-.9.9-3.1-2.2-2.3 2.2-2.3-.9-3.1 3.1-.9.8-3.1 3.1.9z" />
      <circle cx="12" cy="12.2" r="6.6" fill={BG} />
      <path d="M7.2 7.9l3.9 1.9-.6 1.3-3.7-1.2zM16.8 7.9l-3.9 1.9.6 1.3 3.7-1.2zM10.6 11.2h2.8L12 12.8z" />
      <path d="M8 13.2h8c0 3-1.7 5-4 5s-4-2-4-5z" />
      <path d="M9.7 14.3h4.6c-.2 1.6-1.1 2.7-2.3 2.7s-2.1-1.1-2.3-2.7z" fill={BG} />
    </g>
  ),
  // 타이탄스 — 성벽 너머로 상체를 내민 거인
  BUS: (
    <g>
      <circle cx="12" cy="5.3" r="3" />
      <path d="M4.8 13.6c0-3 2.8-4.8 7.2-4.8s7.2 1.8 7.2 4.8z" />
      <path d="M4 14.6h2.4v1.5h2V14.6h2.4v1.5h2.4V14.6h2.4v1.5h2V14.6H20V19.4H4z" />
    </g>
  ),
  // 타이곤스 — 바위굴에서 얼굴을 내민 호랑이
  GWJ: (
    <g>
      <path d="M2.6 20.4l1.4-8.8 3.8-6.4L12.6 3l5.4 3 2.6 6.4.8 8z" />
      <path d="M4.8 20.4c0-7 2.6-11.4 7.2-11.4s7.2 4.4 7.2 11.4z" fill={BG} />
      <path d="M7.2 10.8l2.7 1.4h4.2l2.7-1.4-.2 3.2c.5.8.7 1.6.7 2.5 0 2.6-2.3 4.3-5.3 4.3s-5.3-1.7-5.3-4.3c0-.9.2-1.7.7-2.5z" />
      <path d="M11.3 12.2h1.4L12 14.6zM9.4 12.2h1l-.3 1.5zM13.6 12.2h1l-.7 1.5zM6.8 16.3l2 .4-2 .6zM17.2 16.3l-2 .4 2 .6z" fill={BG} />
      <circle cx="10" cy="15.5" r=".8" fill={BG} />
      <circle cx="14" cy="15.5" r=".8" fill={BG} />
      <path d="M10.9 17.5h2.2L12 18.9z" fill={BG} />
    </g>
  ),
  // 티렉스 — 이빨을 드러낸 티라노의 옆얼굴
  CHW: (
    <g transform="translate(2 .8) scale(.84)">
      <path d="M2.4 20.6c.3-5 .9-9.3 3.2-12.4C7.4 5.7 10 4.3 13 4.3c1.3 0 2.1.5 2.8 1.2 2.7.2 5.7 1.3 6 3.9.1 1.3-.2 2.3-.8 3.2l-1.2-.2-.7 1.7-1.3-1.8-.9 1.9-1.3-2-1 1.8-1.7-1.8c-.6 1.4-.3 2.7.8 3.7l1.3-1.3.8 1.7 1.3-1.3.9 1.6 1.4-1.1c.3 1.9-.8 3.1-2.7 3.2-2.2.2-4.2-.1-5.6-.9-.7 1-.9 1.8-.9 2.8z" />
      <path d="M12.2 7.3l3 1.1c-.4.9-1.2 1.2-1.9 1-.8-.2-1.2-1-1.1-2.1z" fill={BG} />
      <circle cx="19.7" cy="8.7" r=".6" fill={BG} />
    </g>
  ),
};

/**
 * 크레스트 한 개.
 * `size`는 픽셀. 색은 구단 색을 그대로 쓴다.
 */
export function Emblem({ teamId, size = 28, className = "" }: {
  teamId: string; size?: number; className?: string;
}) {
  const t = teamById(teamId);
  const mark = MARK[t.id] ?? MARK.SEO;
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center ${className}`}
      style={{ width: size, height: size }}
      aria-label={`${t.name} 엠블럼`}
      title={t.name}
    >
      <svg viewBox="0 0 24 28" width={size} height={size} role="img">
        {/* 방패 — 모든 구단이 같은 틀을 쓴다 */}
        <path
          d="M12 .8l10.4 3.1v10.5c0 6.2-4.2 10.8-10.4 12.8C5.8 25.2 1.6 20.6 1.6 14.4V3.9z"
          fill={t.color}
        />
        <path
          d="M12 2.6l8.7 2.6v9.2c0 5.2-3.5 9.1-8.7 10.9-5.2-1.8-8.7-5.7-8.7-10.9V5.2z"
          fill="none"
          stroke={t.accent}
          strokeWidth="0.9"
          opacity="0.75"
        />
        <g
          transform="translate(1.7,3.1) scale(.86)"
          fill={t.accent}
          style={{ color: t.accent, "--mark-bg": t.color } as React.CSSProperties}
        >{mark}</g>
      </svg>
    </span>
  );
}

/** 엠블럼 + 구단명 한 줄 */
export function TeamTag({ teamId, size = 20, className = "", short = false }: {
  teamId: string; size?: number; className?: string; short?: boolean;
}) {
  const t = teamById(teamId);
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <Emblem teamId={teamId} size={size} />
      <span className="font-extrabold">{short ? t.short : t.name}</span>
    </span>
  );
}
