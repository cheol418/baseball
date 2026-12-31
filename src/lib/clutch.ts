import { getAb, overall } from "./player";
import { clamp, RNG } from "./rng";
import { isRotationRole } from "./roles";
import { thirds } from "./sim";
import { TEAMS } from "./teams";
import type { AmateurTournament, GameState, HitterLine, PitcherLine, StatLine } from "./types";
import { clutchBonus, type ClutchTag } from "./ability";
import { foeOf, type DuelEnd } from "./duel";

/**
 * 승부처.
 *
 * 시즌이 "버튼을 누르고 지켜보는 것"만으로 끝나면 심심하다는 말을 들었다.
 * 월별 중계 자체에 끼어들려면 시뮬레이션을 중간에 멈췄다 재개해야 하는데,
 * 그건 한 반기를 한 번에 계산하는 구조를 뒤집는 일이다.
 *
 * 그래서 **반기가 시작될 때 고르고, 결과는 중계가 그 달에 닿았을 때 공개**한다.
 * 선택은 진짜로 기록을 바꾸고, 무엇이 나올지는 중계를 볼 때까지 모른다.
 */

export interface ClutchOption {
  id: string;
  label: string;
  desc: string;
  /** 이 선택이 기대는 능력치 (화면에 근거로 보여준다) */
  leans: string;
  /** 성공 확률 0~1 */
  odds: number;
  /** 실패해도 얻는 것이 있는가 */
  safe?: boolean;
  /** 이 확률에 얹힌 특수능력 (카드에 근거로 적는다) */
  perks?: { name: string; icon: string; delta: number }[];
}

export interface ClutchOutcome {
  id: string;
  /** 결과 제목 */
  title: string;
  /** 한 줄 묘사 */
  body: string;
  tone: "epic" | "good" | "neutral" | "bad";
  /**
   * 승부를 이겼는가.
   * 성공 여부를 id 목록으로 따로 관리했더니 타자의 "헛스윙 삼진"과
   * 투수의 "삼진으로 위기 탈출"이 같은 id를 써서 뒤엉켰다. 결과 자체에 적는다.
   */
  good: boolean;
  /**
   * 경기를 끝낼 수 있는 자리가 아닐 때 쓰는 말.
   * 7회 1사 만루에서 "끝내기 만루홈런"이 뜨면 장면과 결과가 따로 논다.
   */
  notWalkoff?: { title: string; body: string };
  /**
   * 팀이 그 경기를 졌을 때 쓰는 말.
   * 올스타·국대·가을야구는 **결과 카드가 바로 옆에** 붙는다 —
   * "끝내기 만루홈런" 밑에 "패배 3-7"이 찍히면 화면이 자기 말을 뒤집는다.
   * (실제로 겪음)
   */
  inLoss?: { title: string; body: string };
  /** 팀이 그 경기를 이겼을 때 쓰는 말 (내가 내주고도 팀이 이긴 경우) */
  inWin?: { title: string; body: string };
  /** 그 달 기록에 더해지는 값 */
  stat: Partial<Record<string, number>>;
  fame: number;
  trust: number;
  condition: number;
}

export interface Clutch {
  /** 어느 달의 경기인가 (H1_MONTHS / H2_MONTHS의 인덱스) */
  monthIndex: number;
  monthLabel: string;
  eyebrow: string;
  title: string;
  body: string;
  opponent: string;
  /** 여기서 터지면 경기가 끝나는 자리인가 (우리 팀의 마지막 공격) */
  walkoff?: boolean;
  /** 이 장면에 걸린 특수능력 태그 (끝내기는 walkoff에서 자동으로 붙는다) */
  tags?: readonly ClutchTag[];
  /**
   * 이 승부처가 걸린 경기의 결과.
   * 결과 카드가 붙는 무대(올스타·국대·가을야구)에서만 정해진다 —
   * 월별 중계에는 경기 결과 카드가 없으므로 undefined다.
   */
  teamWon?: boolean;
  options: ClutchOption[];
}

export interface ClutchResult {
  monthIndex: number;
  monthLabel: string;
  /** 무엇을 골랐는가 */
  optionId: string;
  optionLabel: string;
  /** 그 선택에서 나올 수 있었던 결과 전부 (뽑기 연출용) */
  pool: ClutchOutcome[];
  /** 실제로 나온 결과 */
  outcome: ClutchOutcome;
  success: boolean;
}

/* ------------------------------------------------------------------ */
/* 상황                                                               */
/* ------------------------------------------------------------------ */

/**
 * 장면 하나.
 * `walkoff`는 **여기서 터지면 경기가 끝나는 자리**라는 뜻이다 —
 * 이 표시가 있어야 결과에 "끝내기"라고 쓸 수 있다.
 */
interface Scene {
  eyebrow: string;
  title: string;
  body: string;
  walkoff?: boolean;
  /** 특수능력이 걸리는 자리 (`ability.ts`) — 만루·위기·원정·세이브·대기록 */
  tags?: readonly ClutchTag[];
  /**
   * 그 달에만 말이 되는 장면.
   * "개막전 첫 타석"이 9월에, "시즌 최종전"이 4월에, "체감 35도"가 10월에 뜨면 안 된다.
   */
  when?: "OPENER" | "SUMMER" | "FINALE";
  /**
   * 선수의 지난 일을 전제로 하는 장면.
   * 1군에 올라간 적 없는 신인에게 "강등 첫 경기 — 어제까지 1군이었습니다"가
   * 뜨면 없던 과거를 만들어낸다. (실제로 겪음)
   */
  requires?: (c: SceneContext) => boolean;
  /** 구원 투수의 자리 — 2군 선발에게 "연장 10회 마운드"가 떴다 (실제로 겪음) */
  relief?: true;
}

/** 장면이 말이 되는지 따지는 데 필요한 것들 */
export interface SceneContext {
  /** 막 1군에서 내려왔는가 — 석 달째 2군인 사람에게 "어제까지 1군"이 떴다 (실제로 겪음) */
  hasKbo: boolean;
  /** 지금 팀이 아닌 팀에서 뛰어본 적이 있는가 */
  hasFormerTeam: boolean;
  /** 부상으로 빠졌다가 막 돌아온 달인가 — 석 달 전에 다친 사람에게 "재활 마지막 날"이 떴다 */
  injured: boolean;
  /** 올해 지금까지의 승·세이브·홈런 — "20승 도전"은 그만큼 이긴 해에만 */
  w: number; sv: number; hr: number;
  /** 올해 지금까지의 경기 수 */
  g: number;
  /** 무슨 달인가 · 그 달의 기록 — "방금 담장을 넘겼습니다"는 홈런을 친 달에만 */
  month: string;
  now: { g: number; h: number; hr: number; hbp: number };
}

/** 바로 앞 달과 견준 지금의 처지 */
export interface Turn { justDown: boolean; justBack: boolean }

export function sceneContext(s: GameState, soFar?: StatLine, turn: Turn = { justDown: false, justBack: false }, month = "", mine?: StatLine): SceneContext {
  const now = (soFar ?? {}) as Partial<HitterLine & PitcherLine>, cur = (mine ?? {}) as Partial<HitterLine>;
  const pro = s.seasons.filter((r) => r.level === "KBO" || r.level === "MINOR");
  return {
    hasKbo: turn.justDown,
    hasFormerTeam: !!s.contract && pro.some((r) => r.teamId !== s.contract!.teamId),
    injured: turn.justBack,
    w: now.w ?? 0, sv: now.sv ?? 0, hr: now.hr ?? 0,
    g: now.g ?? 0, month,
    now: { g: cur.g ?? 0, h: cur.h ?? 0, hr: cur.hr ?? 0, hbp: cur.hbp ?? 0 },
  };
}

const HIT_SCENES: Scene[] = [
  { eyebrow: "9회말 2사 만루", title: "한 방이면 끝난다", body: "1점 차로 뒤진 9회말 2사 만루. 구장 전체가 일어섰습니다.", walkoff: true },
  { eyebrow: "연장 10회 1사 3루", title: "외야 뜬공이면 끝난다", body: "동점으로 맞선 연장 10회. 3루 주자가 홈을 노리고 있습니다.", walkoff: true },
  { eyebrow: "8회 2사 2·3루", title: "역전의 기회", body: "두 점 차 추격. 여기서 한 방이면 경기를 뒤집습니다." },
  { eyebrow: "개막전 첫 타석", title: "한 해의 첫 스윙", body: "만원 관중 앞에서 맞는 올 시즌 첫 타석입니다.", when: "OPENER" },
  { eyebrow: "라이벌전 9회초", title: "적지에서의 한 타석", body: "야유가 쏟아지는 원정 구장, 동점 주자가 2루에 있습니다." },
  { eyebrow: "7회 1사 만루", title: "병살만은 안 된다", body: "한 점만 나면 흐름이 넘어옵니다. 내야는 전진 수비입니다." },
  { eyebrow: "더블헤더 2차전 9회", title: "긴 하루의 끝", body: "다리가 무겁습니다. 그래도 타석은 돌아왔습니다." },
  { eyebrow: "4타수 무안타 · 9회", title: "오늘을 지우는 한 번", body: "오늘 네 번 모두 침묵했습니다. 마지막 기회입니다." },
  { eyebrow: "20경기 연속 안타 도전", title: "기록이 걸린 타석", body: "오늘 안타가 없습니다. 이번이 마지막 타석입니다.", requires: (c) => c.g >= 20 && c.now.g > 0 && c.now.h >= c.now.g * 0.95 },
  { eyebrow: "홈런 1개 차 · 시즌 최종전", title: "타이틀이 걸렸다", body: "홈런왕 경쟁자와 한 개 차이. 오늘이 마지막 경기입니다.", when: "FINALE", requires: (c) => c.hr >= 25 },
  { eyebrow: "친정팀 상대 첫 타석", title: "떠나온 자리에서", body: "한때 입던 유니폼을 상대로 섭니다. 3루 관중석이 조용합니다.", requires: (c) => c.hasFormerTeam },
  { eyebrow: "우천 중단 뒤 재개 · 8회", title: "두 시간을 기다린 타석", body: "몸이 식었습니다. 그래도 상황은 그대로 남아 있습니다." },
  { eyebrow: "빈볼 직후 타석", title: "맞고 나서 다시 선다", body: "앞 타석에서 등에 공을 맞았습니다. 더그아웃이 날이 서 있습니다.", requires: (c) => c.now.hbp > 0 },
  { eyebrow: "은사 은퇴 경기 · 9회", title: "보내드리는 한 타석", body: "오늘로 유니폼을 벗는 노장이 더그아웃에서 보고 있습니다." },
  { eyebrow: "1승 1패 뒤 3연전 마지막", title: "위닝시리즈가 걸렸다", body: "앞선 두 경기를 나눠 가졌습니다. 오늘 이긴 쪽이 웃고 돌아갑니다." },
  { eyebrow: "9회말 1사 1·2루", title: "한 점만 따라가면 동점", body: "한 점 차 9회말. 여기서 지면 오늘은 끝입니다.", walkoff: true },
  { eyebrow: "연장 12회말 2사", title: "더 이상 던질 투수가 없다", body: "양 팀 불펜이 모두 비었습니다. 이 이닝이 마지막입니다.", walkoff: true },
  { eyebrow: "3연전 싹쓸이 앞둔 9회말", title: "쓸어담을 기회", body: "두 경기를 먼저 가져왔습니다. 오늘까지면 완벽한 주말입니다.", walkoff: true },
  { eyebrow: "연장 11회말 1사 만루", title: "여기서 끝내지 못하면", body: "벤치에 남은 야수가 없습니다. 더 끌 수 없습니다.", walkoff: true },
  { eyebrow: "1점 차 9회말 선두타자", title: "출루가 먼저다", body: "내가 동점 주자가 되어야 합니다. 뒤에 4번이 있습니다." },
  { eyebrow: "6회 무사 1루", title: "흐름을 이어야 한다", body: "앞 타자가 걸어 나갔습니다. 벤치는 강공을 지시했습니다." },
  { eyebrow: "상대 에이스와 세 번째 승부", title: "오늘 두 번 당했다", body: "앞선 두 번 모두 잡혔습니다. 이제 패턴이 보이기 시작합니다." },
  { eyebrow: "무더위 속 낮경기", title: "땀이 눈에 들어온다", body: "체감 35도. 다리가 무겁습니다.", when: "SUMMER" },
  { eyebrow: "타순이 3번으로 바뀐 날", title: "새로 받은 자리", body: "감독이 타순을 바꿨습니다. 왜 그랬는지 보여줘야 합니다." },
  { eyebrow: "2사 후 연속 출루 뒤", title: "이어받은 자리", body: "두 명이 연달아 나갔습니다. 여기서 끊기면 아쉽습니다." },
  { eyebrow: "시즌 100번째 경기", title: "긴 여름의 한가운데", body: "몸도 마음도 반쯤 지쳤습니다. 순위 싸움은 지금부터입니다.", when: "SUMMER", requires: (c) => c.month === "8월" },
  { eyebrow: "올해 마지막 홈경기", title: "홈 팬 앞의 인사", body: "우리 구장에서 치르는 마지막 경기입니다. 스탠드가 가득 찼습니다.", when: "FINALE" },
  { eyebrow: "5회 2사 주자 없음", title: "혼자 만들어야 한다", body: "누구도 도와줄 수 없는 상황입니다." },
  { eyebrow: "감독 퇴장 직후", title: "어수선한 더그아웃", body: "판정에 항의하던 감독이 나갔습니다. 분위기가 날카롭습니다." },
  { eyebrow: "상대 투수 교체 직후", title: "바뀐 상대", body: "불펜이 급하게 올라왔습니다. 아직 몸이 덜 풀렸습니다." },
  { eyebrow: "홈런 친 다음 이닝", title: "한 번 더", body: "방금 담장을 넘겼습니다. 상대 벤치가 움직이기 시작합니다.", requires: (c) => c.now.hr > 0 },
  { eyebrow: "만원 관중 주말 경기", title: "가득 찬 스탠드", body: "3루 쪽까지 빈자리가 없습니다." },
];

const PIT_SCENES_SP: Scene[] = [
  { eyebrow: "7회 무사 1·2루", title: "여기서 끊어야 한다", body: "1점 차 리드. 투구수 95개, 불펜은 아직 몸을 풀고 있습니다." },
  { eyebrow: "8회 2사 만루", title: "한 타자만 더", body: "완봉이 눈앞입니다. 상대는 이번 시즌 타율 3할의 4번 타자." },
  { eyebrow: "노히트 진행 중 · 8회", title: "아무도 말을 걸지 않는다", body: "더그아웃이 조용합니다. 8회를 무사히 넘기면 역사가 됩니다." },
  { eyebrow: "개막전 선발", title: "한 해의 첫 공", body: "만원 관중 앞에서 던지는 올 시즌 첫 이닝입니다.", when: "OPENER" },
  { eyebrow: "1회 무사 만루", title: "시작부터 흔들린다", body: "아직 아웃 카운트가 하나도 없습니다. 여기서 무너지면 조기 강판입니다." },
  { eyebrow: "투구수 118개 · 9회", title: "내 손으로 끝낸다", body: "감독이 마운드를 보고 있습니다. 아웃 하나면 완투입니다." },
  { eyebrow: "20승 도전 등판", title: "한 해의 마지막 등판", body: "20승이 걸린 시즌 마지막 등판입니다. 다음은 없습니다.", when: "FINALE", requires: (c) => c.w >= 17 && c.w <= 20 },
  { eyebrow: "상대 에이스와 맞대결", title: "0의 행진", body: "7회까지 양 팀 무득점. 한 점이면 갈립니다." },
  { eyebrow: "부상 복귀 첫 등판", title: "다시 마운드 위에서", body: "재활을 마치고 다시 마운드에 섰습니다. 첫 타자를 상대합니다.", requires: (c) => c.injured },
  { eyebrow: "친정팀 상대 선발", title: "떠나온 자리에서", body: "한때 함께 뛰던 타자들이 타석에 들어섭니다.", requires: (c) => c.hasFormerTeam },
  { eyebrow: "3연패 끊기 등판", title: "흐름을 바꿔야 한다", body: "팀이 세 경기를 내리 졌습니다. 오늘은 길게 끌어줘야 합니다." },
  { eyebrow: "만원 관중 · 라이벌전", title: "야유 속의 한 구", body: "원정 구장이 가득 찼습니다. 주자는 득점권에 있습니다." },
  { eyebrow: "퍼펙트 진행 중 · 6회", title: "아직 아무도 내보내지 않았다", body: "열일곱 명을 연달아 잡았습니다. 손끝이 떨립니다." },
  { eyebrow: "1회 선두타자 출루", title: "시작이 꼬였다", body: "첫 타자를 내보냈습니다. 여기서 흔들리면 길어집니다." },
  { eyebrow: "6회 2사 주자 없음", title: "한 이닝만 더", body: "투구수 88개. 감독이 불펜 쪽을 봅니다." },
  { eyebrow: "상대 4번과 세 번째 대결", title: "오늘 두 번 맞았다", body: "앞선 두 번 모두 안타를 내줬습니다." },
  { eyebrow: "무더위 속 낮경기 등판", title: "유니폼이 젖었다", body: "체감 35도. 손에 땀이 말랐다 젖었다 합니다.", when: "SUMMER" },
  { eyebrow: "5회 1사 1·3루", title: "한 점은 줘도 된다", body: "병살이면 한 점을 내주고 이닝이 끝납니다." },
  { eyebrow: "타선이 10점을 낸 날", title: "편하게 던져도 된다", body: "점수는 넉넉합니다. 이닝만 먹어주면 됩니다." },
  { eyebrow: "가랑비 내리는 마운드", title: "공이 미끄럽다", body: "비가 그치지 않습니다. 심판은 경기를 이어가기로 했습니다." },
  { eyebrow: "구위가 떨어진 7회", title: "감으로 던진다", body: "구속이 3킬로 떨어졌습니다. 남은 건 경험뿐입니다." },
  { eyebrow: "0의 행진 · 연장 직전", title: "여기까지 왔다", body: "양 팀 다 점수가 없습니다. 이번 이닝이 마지막입니다." },
];

const MINOR_SCENES: Scene[] = [
  { eyebrow: "퓨처스 9회말 2사", title: "1군이 보고 있다", body: "스카우트와 코칭스태프가 관중석에 앉아 있습니다. 여기서 보여줘야 합니다.", walkoff: true },
  { eyebrow: "콜업을 앞둔 한 경기", title: "마지막 시험대", body: "이 경기 결과로 1군 등록이 갈릴 수 있습니다." },
  { eyebrow: "재활 경기 마지막 날", title: "몸은 다 만들었다", body: "오늘을 무사히 넘겨야 1군 이야기를 꺼낼 수 있습니다.", requires: (c) => c.injured },
  { eyebrow: "관중 200명 앞에서", title: "아무도 보지 않아도", body: "빈 스탠드입니다. 그래도 기록은 남습니다." },
  { eyebrow: "강등 첫 경기", title: "내려온 자리에서", body: "어제까지 1군이었습니다. 다시 올라가려면 여기서 시작해야 합니다.", requires: (c) => c.hasKbo },
  { eyebrow: "퓨처스 올스타 출전", title: "2군의 간판", body: "이 무대에서 잘하면 1군 코칭스태프의 눈에 듭니다.", when: "SUMMER", requires: (c) => c.month === "7월" },
  { eyebrow: "퓨처스 9회말 동점", title: "끝내면 집에 간다", body: "긴 원정의 마지막 경기입니다.", walkoff: true },
  { eyebrow: "1군에서 내려온 선수와 같은 타순", title: "나란히 선 자리", body: "어제까지 1군에 있던 선수가 앞에 섭니다." },
  { eyebrow: "퓨처스 시즌 마지막 경기", title: "올해 마지막 기회", body: "이 경기가 끝나면 마무리캠프 명단이 나옵니다.", when: "FINALE" },
  { eyebrow: "비 오는 평일 낮경기", title: "우산 든 관중 서른 명", body: "그래도 기록원은 자리를 지키고 있습니다." },
  { eyebrow: "상무 팀과의 경기", title: "군복을 입은 옛 동료", body: "같이 뛰던 선수가 상대 유니폼을 입고 있습니다." },
  { eyebrow: "2군 감독이 지켜보는 자리", title: "보고서에 적힌다", body: "코치가 뒤에서 수첩을 들고 있습니다." },
];

const HS_SCENES: Scene[] = [
  { eyebrow: "전국대회 8강 9회말", title: "고교 시절의 한 타석", body: "스탠드에 프로 스카우트들이 앉아 있습니다. 이 한 번이 드래프트를 바꿉니다." },
  { eyebrow: "결승 연장 승부", title: "3학년의 마지막 여름", body: "지면 여기서 끝입니다. 더 이상 다음이 없습니다." },
  { eyebrow: "전국대회 1회전", title: "첫 경기부터 강팀", body: "여기서 지면 첫 대회가 한 경기로 끝납니다." },
  { eyebrow: "부모님이 보러 온 날", title: "스탠드의 두 사람", body: "처음으로 경기장에 오셨습니다. 3루 쪽 스탠드에 앉아 계십니다." },
  { eyebrow: "라이벌 학교와 맞대결", title: "3년을 벼른 한 번", body: "중학교 때부터 져 온 상대입니다. 마지막 기회입니다." },
  { eyebrow: "동점으로 맞선 9회말 2사", title: "마지막 공격", body: "여기서 지면 우리 여름이 끝납니다.", walkoff: true },
  { eyebrow: "지역 라이벌 정기전", title: "학교의 자존심", body: "전교생이 스탠드를 채웠습니다." },
  { eyebrow: "8강이 걸린 경기", title: "여기서 지면 집에 간다", body: "한 번만 더 이기면 전국 8강입니다." },
  { eyebrow: "폭염 경보 속 결승", title: "쓰러지지만 않으면 된다", body: "체감 38도. 물을 들이켜고 다시 들어섭니다." },
  { eyebrow: "3학년 마지막 홈경기", title: "3년을 보낸 운동장", body: "이 그라운드를 밟는 건 오늘이 마지막입니다." },
];

const COLLEGE_SCENES: Scene[] = [
  { eyebrow: "대학 전국대회 준결승", title: "다시 증명할 차례", body: "고교 때 받지 못한 평가를 뒤집을 기회입니다." },
  { eyebrow: "프로 스카우트 앞에서", title: "보고 있는 눈이 많다", body: "이 경기 하나로 지명 순위가 달라집니다." },
  { eyebrow: "4학년 마지막 대회", title: "이번이 아니면 없다", body: "여기서 못 보여주면 지명을 못 받을 수도 있습니다." },
  { eyebrow: "고교 동기의 소식을 들은 날", title: "먼저 프로로 간 친구", body: "같이 뛰던 동기는 먼저 프로에 갔습니다. 여기서 따라잡아야 합니다." },
  { eyebrow: "전국대회 개막전", title: "긴 시즌의 첫 경기", body: "지난해 우승팀과 맞붙습니다." },
  { eyebrow: "준결승 9회말 2사", title: "마지막 공격", body: "지면 4강에서 끝납니다.", walkoff: true },
  { eyebrow: "지명 앞둔 마지막 대회", title: "이름을 남겨야 한다", body: "이 대회 성적이 보고서의 마지막 줄이 됩니다." },
  { eyebrow: "대학 리그 라이벌전", title: "매년 지는 상대", body: "3년 동안 한 번도 이겨보지 못했습니다." },
  { eyebrow: "사흘 밀린 경기", title: "기다리다 지쳤다", body: "비 때문에 사흘을 숙소에서 보냈습니다. 감이 걱정입니다." },
  { eyebrow: "대학 대표팀 선발전", title: "태극마크가 걸렸다", body: "여기서 잘하면 대학 대표로 뽑힙니다." },
];

const PIT_SCENES_RP: Scene[] = [
  { eyebrow: "9회 1점 차 등판", title: "세이브 상황", body: "선두 타자가 출루하면 동점 주자가 나갑니다." },
  { eyebrow: "8회 무사 만루 승계", title: "불을 꺼야 한다", body: "앞선 투수가 만들어 놓은 위기. 실점 없이 막으면 팀이 이깁니다." },
  { eyebrow: "연장 11회 등판", title: "지면 끝난다", body: "양 팀 불펜이 모두 소진됐습니다. 이 이닝을 막아야 합니다." },
  { eyebrow: "3일 연투 · 9회", title: "팔이 무겁다", body: "사흘 연속 등판입니다. 그래도 문을 닫을 사람은 나뿐입니다." },
  { eyebrow: "블론 다음 날 등판", title: "어제를 지운다", body: "어제 다 잡은 경기를 날렸습니다. 같은 상황이 또 왔습니다." },
  { eyebrow: "40세이브 도전", title: "기록이 걸린 9회", body: "시즌 막바지, 40세이브가 눈앞입니다.", when: "FINALE", requires: (c) => c.sv >= 36 && c.sv <= 41 },
  { eyebrow: "동점 9회말 무사 2루", title: "끝내기를 막아라", body: "한 점도 줄 수 없습니다. 내야는 전진합니다." },
  { eyebrow: "4점 차 9회 등판", title: "세이브가 아닌 이닝", body: "기록은 안 붙지만, 오늘 불펜이 바닥났습니다." },
  { eyebrow: "7회 1사 1·2루 승계", title: "남이 만든 불", body: "앞 투수가 주자를 두고 내려갔습니다." },
  { eyebrow: "동점 8회 등판", title: "내주면 끝이다", body: "여기서 무너지면 그대로 역전당합니다." },
  { eyebrow: "이틀 쉬고 9회", title: "팔이 가볍다", body: "오랜만에 충분히 쉬었습니다." },
  { eyebrow: "2점 차 9회 2사 1·2루", title: "마지막 한 명", body: "동점 주자까지 나가 있습니다. 하나만 더 잡으면 끝납니다." },
  { eyebrow: "선발 조기 강판 직후", title: "길게 먹어야 한다", body: "2회에 불이 났습니다. 오래 버텨줘야 합니다." },
  { eyebrow: "라이벌전 8회 등판", title: "야유 속에서", body: "원정 관중이 일어나 소리를 지릅니다." },
  { eyebrow: "마무리가 쉬는 날", title: "오늘은 내가 뒷문", body: "마무리가 연투로 쉽니다. 벤치가 9회를 맡겼습니다." },
  { eyebrow: "1사 만루 구원 등판", title: "아웃 카운트는 둘", body: "실점 없이 막으면 오늘의 주인공이 됩니다." },
  { eyebrow: "더블헤더 2차전 8회", title: "긴 하루의 끝", body: "오늘만 두 번째 경기입니다. 몸이 무겁습니다." },
  { eyebrow: "우천 중단 뒤 재개 · 9회", title: "두 시간을 기다렸다", body: "몸이 식었습니다. 다시 풀 시간은 없습니다." },
];

/* ------------------------------------------------------------------ */
/* 선택지                                                             */
/* ------------------------------------------------------------------ */

const ab = (s: GameState, k: string) => getAb(s.player.abilities, k as never);

/* ------------------------------------------------------------------ */
/* 선택지의 말투                                                       */
/* ------------------------------------------------------------------ */
/**
 * **축은 넷, 말은 장면마다 다르다.**
 *
 * 예전에는 타자 선택지가 평생 세 개였고 `label`·`desc`가 하드코딩이라
 * 고교 지역예선과 프로 7월의 버튼이 **글자까지 같았다** (실제로 겪음).
 * 장면을 178종 만들어 두고 정작 고르는 행위는 한 종류였다.
 *
 * 그래서 **확률식(= 밸런스)은 축에 두고, 말만 장면에 맞춰 갈아 끼운다.**
 * 같은 `swing`이라도 만루에서는 "한 방으로 끝낸다", 큰 무대에서는
 * "여기서 보여준다"가 된다. 기록·확률은 하나도 안 움직인다.
 *
 * 고르는 열쇠는 **장면 글자의 해시**다 — 난수를 쓰면 호출 순서가 바뀌어
 * 같은 시드가 다른 커리어가 된다(`determinism.ts`). 해시면 한 장면은
 * 언제나 같은 말을 입어, 장면과 선택지가 한 벌로 읽힌다.
 */
interface Framing { label: string; desc: string; leans?: string }

/** 장면이 어떤 상황인가 — 우선순위대로 하나만 고른다 */
type Mood = "만루" | "끝내기" | "세이브" | "무대" | "위기" | "기본";

function moodOf(tags: readonly ClutchTag[]): Mood {
  if (tags.includes("만루")) return "만루";
  if (tags.includes("끝내기")) return "끝내기";
  if (tags.includes("세이브")) return "세이브";
  if (tags.includes("무대")) return "무대";
  if (tags.includes("위기")) return "위기";
  return "기본";
}

/** 장면 글자 → 안정적인 수 (난수를 쓰지 않는다) */
function textHash(t: string): number {
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0);
}

/**
 * 축마다 **해시를 따로 돌린다.**
 *
 * `textHash(key) + salt * k`처럼 한 해시에 상수만 더하면 네 축의 결과가
 * 통째로 묶여, 변형을 4·4·4·3개 써 두고도 실제 조합은 열두 가지뿐이 된다
 * (실측 묶음 15종). 문자열에 salt를 섞어야 축끼리 독립적으로 흩어진다.
 */
const pickFraming = (list: Framing[], key: string, salt: number): Framing =>
  list[textHash(`${salt}#${key}`) % list.length];

/** 타자 — 네 축 × 상황별 말투 */
const HIT_SAY: Record<string, Partial<Record<Mood, Framing[]>>> = {
  swing: {
    만루: [
      { label: "한 방으로 끝낸다", desc: "밀어내기도 적시타도 필요 없다. 담장 너머 하나면 모든 게 끝난다." },
      { label: "초구부터 돌린다", desc: "투수는 스트라이크를 넣어야 한다. 그 한 개를 노린다." },
    ],
    끝내기: [
      { label: "지금 끝낸다", desc: "연장은 없다. 가장 좋은 공 하나에 모든 걸 건다." },
      { label: "담장을 본다", desc: "안타로는 모자랄지 모른다. 넘겨버리면 생각할 것도 없다." },
    ],
    무대: [
      { label: "여기서 보여준다", desc: "이런 무대에서 기억되는 건 큰 타구 하나다. 작게 가지 않는다." },
      { label: "크게 간다", desc: "지켜보는 눈이 많다. 평범한 안타로는 아무도 기억하지 않는다." },
      { label: "한 방을 노린다", desc: "오늘 같은 날은 안타 세 개보다 홈런 하나가 오래 남는다." },
      { label: "제일 좋은 공을 친다", desc: "이런 자리에 또 설 수 있을지 모른다. 아끼지 않는다." },
    ],
    위기: [
      { label: "선제공격한다", desc: "기다릴수록 불리해진다. 첫 스트라이크를 그대로 때린다." },
      { label: "큰 것을 노린다", desc: "한 점씩 쌓을 상황이 아니다. 한 번에 뒤집는다." },
      { label: "길게 때린다", desc: "주자를 한 번에 불러들이려면 외야를 넘겨야 한다." },
      { label: "방망이를 돌린다", desc: "생각을 줄이고 팔로만 간다. 맞으면 상황이 통째로 바뀐다." },
    ],
    기본: [
      { label: "초구부터 노린다", desc: "가장 좋은 공 하나를 노려 크게 휘두른다. 맞으면 크지만, 빗나가면 허무하게 끝난다." },
      { label: "풀스윙한다", desc: "타이밍만 맞으면 넘어간다. 맞히는 건 그다음 문제다." },
      { label: "실투를 노린다", desc: "한가운데로 몰리는 공은 반드시 하나 온다. 그것만 노린다." },
      { label: "세게 간다", desc: "힘껏 돌린다. 맞으면 크고, 빗나가면 그걸로 끝이다." },
    ],
  },
  contact: {
    만루: [
      { label: "희생플라이를 만든다", desc: "외야로만 보내면 한 점이 들어온다. 욕심내지 않는다." },
      { label: "밀어서 보낸다", desc: "당기지 않고 그대로 민다. 빈 곳으로 떨어지면 두 점이다." },
    ],
    끝내기: [
      { label: "한 점만 만든다", desc: "넘길 필요 없다. 외야로 보내면 주자가 들어온다." },
      { label: "갖다 맞힌다", desc: "결승점은 담장 너머에만 있는 게 아니다. 떨어지기만 하면 된다." },
    ],
    무대: [
      { label: "내 스윙을 한다", desc: "무대가 커도 하던 대로 한다. 정확히 맞히는 것이 가장 안전하다." },
      { label: "짧게 끊어 친다", desc: "힘을 빼고 맞히는 데 집중한다. 큰 무대일수록 기본이 통한다." },
      { label: "빈 곳으로 민다", desc: "수비 위치를 보고 비어 있는 쪽으로 보낸다. 요란할 필요 없다." },
      { label: "가운데로 친다", desc: "당기지도 밀지도 않는다. 가장 넓은 곳으로 보낸다." },
    ],
    위기: [
      { label: "주자를 불러들인다", desc: "크게 노리지 않고 정확히 맞힌다. 떨어지기만 하면 주자가 홈을 밟는다." },
      { label: "진루타를 만든다", desc: "내가 죽더라도 주자를 한 베이스 보낸다. 팀이 먼저다." },
      { label: "빈 곳에 떨군다", desc: "수비 사이로만 보내면 된다. 멀리 갈 필요가 없다." },
      { label: "툭 갖다 맞힌다", desc: "크게 돌리지 않는다. 배트에 맞히기만 하면 뭔가 일어난다." },
    ],
    기본: [
      { label: "맞혀서 내보낸다", desc: "크게 노리지 않고 정확히 맞힌다. 극적이진 않아도 주자를 불러들일 수 있다." },
      { label: "정확히 맞힌다", desc: "힘보다 타이밍이다. 깨끗하게 맞으면 안타가 된다." },
      { label: "밀어 친다", desc: "당기지 않고 그대로 민다. 반대쪽이 비어 있다." },
      { label: "짧게 잡는다", desc: "배트를 짧게 쥐고 콘택트에만 집중한다." },
    ],
  },
  patient: {
    만루: [
      { label: "볼을 골라낸다", desc: "투수는 쫓긴다. 손만 대지 않으면 밀어내기로 한 점이 들어온다." },
      { label: "존만 본다", desc: "존에 들어온 공만 친다. 그 전에 네 개가 빠지면 그것도 한 점이다." },
    ],
    끝내기: [
      { label: "기다린다", desc: "투수가 먼저 흔들린다. 손대지 않는 것도 승부다." },
      { label: "손대지 않는다", desc: "유인구를 참으면 주자가 하나 더 쌓인다. 다음 타자가 끝낸다." },
    ],
    무대: [
      { label: "침착하게 본다", desc: "분위기에 휩쓸리지 않는다. 공을 끝까지 보고 판단한다." },
      { label: "급하지 않다", desc: "큰 무대일수록 서두른 쪽이 진다. 공을 많이 본다." },
      { label: "상대를 흔든다", desc: "공을 길게 끌어 상대 투수의 체력을 깎는다. 내 몫이 아니어도 된다." },
      { label: "존만 친다", desc: "들뜬 쪽이 먼저 손을 댄다. 존을 벗어난 공은 보내 준다." },
    ],
    위기: [
      { label: "끝까지 골라낸다", desc: "승부를 피하는 공에 손대지 않는다. 화려하진 않지만 다음 타자에게 기회를 넘긴다." },
      { label: "출루부터 한다", desc: "내가 해결하지 않아도 된다. 나가 있는 것만으로 압박이 된다." },
      { label: "볼카운트를 잡는다", desc: "유리한 카운트를 만들면 투수가 던질 공이 줄어든다." },
      { label: "참는다", desc: "지금 흔들리는 쪽은 저쪽이다. 손대지 않는 것으로 이긴다." },
    ],
    기본: [
      { label: "공을 많이 본다", desc: "투수의 공을 끌어내 다음 타석까지 생각한다. 당장은 심심하다." },
      { label: "끝까지 골라낸다", desc: "승부를 피하는 공에 손대지 않는다. 화려하진 않지만 다음 타자에게 기회를 넘긴다." },
      { label: "존을 좁게 본다", desc: "칠 수 있는 공만 친다. 애매한 건 전부 버린다." },
      { label: "기다려 본다", desc: "서두르지 않는다. 좋은 공은 결국 한 번 온다." },
    ],
  },
  read: {
    만루: [
      { label: "변화구를 노린다", desc: "쫓기는 투수는 결국 떨어뜨린다. 그 하나만 기다렸다 친다." },
    ],
    끝내기: [
      { label: "결정구를 읽는다", desc: "이 투수가 마지막에 뭘 던지는지 안다. 그것만 노린다." },
    ],
    무대: [
      { label: "배터리를 읽는다", desc: "포수의 사인부터 되짚는다. 맞히면 무대가 내 것이 된다." },
      { label: "승부구를 기다린다", desc: "이 투수가 큰 경기에서 무엇을 던지는지 안다. 그것만 기다린다." },
      { label: "한 구종만 본다", desc: "다른 공은 다 버린다. 하나만 제대로 맞히면 된다." },
    ],
    위기: [
      { label: "노림수를 건다", desc: "구종 하나를 정해 두고 그것만 기다린다. 오면 크고, 안 오면 아무것도 못 한다." },
      { label: "패턴을 읽는다", desc: "여기서 이 배터리가 뭘 던질지 안다. 거기에 전부 건다." },
      { label: "직구만 노린다", desc: "변화구는 아예 버린다. 빠른 공 하나만 기다린다." },
    ],
    기본: [
      { label: "구종을 찍는다", desc: "올 공을 하나 정해 두고 기다린다. 맞으면 크고, 틀리면 손도 못 댄다." },
      { label: "타이밍을 맞춰 둔다", desc: "미리 하나를 정해 두고 그 타이밍으로만 친다." },
      { label: "노림수를 건다", desc: "구종 하나를 정해 두고 그것만 기다린다. 오면 크고, 안 오면 아무것도 못 한다." },
    ],
  },
};

/** 투수 — 네 축 × 상황별 말투 */
const PIT_SAY: Record<string, Partial<Record<Mood, Framing[]>>> = {
  power: {
    만루: [
      { label: "힘으로 누른다", desc: "도망갈 곳이 없다. 볼넷도 실점이라면 가장 좋은 공으로 간다." },
      { label: "삼진을 잡으러 간다", desc: "공을 맞히게 두면 한 점이다. 방망이에 닿지 않게 한다." },
    ],
    세이브: [
      { label: "가장 빠른 공으로", desc: "마지막 아웃은 직구로 잡는다. 흔들릴 이유가 없다." },
      { label: "정면승부한다", desc: "피하지 않는다. 뒷문을 지키는 투수가 피하면 다음에도 피하게 된다." },
    ],
    무대: [
      { label: "여기서 보여준다", desc: "이런 자리에서 기억되는 건 공 하나다. 가장 좋은 걸 던진다." },
      { label: "가진 걸 다 쓴다", desc: "아낄 때가 아니다. 지금 제일 좋은 공을 던진다." },
      { label: "피하지 않는다", desc: "이런 무대에서 도망간 투수는 그걸로 기억된다." },
    ],
    위기: [
      { label: "윽박지른다", desc: "가장 빠른 공으로 밀어붙인다. 삼진으로 끝내면 최고지만, 맞으면 크게 맞는다." },
      { label: "높은 공으로 간다", desc: "존 위쪽 빠른 공은 알고도 못 친다. 헛스윙을 끌어낸다." },
      { label: "피하지 않는다", desc: "주자가 쌓여도 도망가지 않는다. 가장 좋은 공으로 정면에서 붙는다." },
    ],
    기본: [
      { label: "정면승부한다", desc: "가장 빠른 공으로 윽박지른다. 삼진으로 끝내면 최고지만, 맞으면 크게 맞는다." },
      { label: "힘으로 간다", desc: "잔재주 없이 구위로 누른다. 통하면 간단히 끝난다." },
      { label: "구위로 누른다", desc: "코스를 신경 쓰지 않는다. 공이 좋으면 못 친다." },
    ],
  },
  corner: {
    만루: [
      { label: "존 끝을 찌른다", desc: "볼넷은 곧 실점이다. 그래도 가운데로는 못 던진다." },
    ],
    세이브: [
      { label: "바깥쪽만 쓴다", desc: "정타만 피하면 끝난다. 구석으로만 던진다." },
      { label: "코너를 노린다", desc: "스트라이크존 구석만 찌른다. 볼넷 위험을 안고 가지만 정타를 내주지 않는다." },
    ],
    무대: [
      { label: "제구로 간다", desc: "큰 무대에서 흔들리는 건 힘으로 던지려 할 때다. 구석만 본다." },
      { label: "존을 넓게 쓴다", desc: "안팎을 번갈아 쓴다. 한곳만 보면 읽힌다." },
      { label: "바깥쪽으로만", desc: "몸쪽은 버린다. 맞아도 멀리 못 가는 곳으로만 던진다." },
    ],
    위기: [
      { label: "코너를 노린다", desc: "스트라이크존 구석만 찌른다. 볼넷 위험을 안고 가지만 정타를 내주지 않는다." },
      { label: "맞혀도 되는 곳에", desc: "가운데만 피하면 큰 것은 안 맞는다. 바깥으로 흘린다." },
      { label: "몸쪽을 찌른다", desc: "붙여서 던진다. 방망이가 부러지든 빗맞든 정타는 아니다." },
    ],
    기본: [
      { label: "코너를 노린다", desc: "스트라이크존 구석만 찌른다. 볼넷 위험을 안고 가지만 정타를 내주지 않는다." },
      { label: "구석으로 던진다", desc: "한가운데는 없다. 존 모서리만 쓴다." },
      { label: "낮게 붙인다", desc: "무릎 높이 바깥쪽. 쳐도 멀리 가지 않는 자리다." },
    ],
  },
  ground: {
    만루: [
      { label: "병살을 유도한다", desc: "낮게 떨어뜨려 땅볼을 만든다. 한 번에 두 개를 잡으면 이닝이 끝난다." },
    ],
    세이브: [
      { label: "땅볼로 끝낸다", desc: "삼진까지는 필요 없다. 굴러가게만 하면 경기가 끝난다." },
    ],
    무대: [
      { label: "수비를 믿는다", desc: "혼자 잡으려 하지 않는다. 뒤에 아홉이 있다." },
      { label: "굴려서 잡는다", desc: "삼진은 멋있지만 공이 많이 든다. 땅볼 하나면 똑같다." },
      { label: "공 개수를 아낀다", desc: "삼진 욕심을 버린다. 초구부터 맞혀 잡는다." },
    ],
    위기: [
      { label: "병살을 유도한다", desc: "낮게 떨어뜨려 땅볼을 만든다. 한 번에 두 개를 잡을 수도, 한 점을 내줄 수도 있다." },
      { label: "낮게만 던진다", desc: "뜨면 넘어간다. 무릎 아래로만 던진다." },
      { label: "땅볼을 만든다", desc: "떨어지는 공으로 방망이 위쪽을 때리게 한다. 굴러가면 수비가 잡는다." },
    ],
    기본: [
      { label: "맞혀 잡는다", desc: "공 개수를 아낀다. 방망이에 맞히되 뜨지 않게 한다." },
      { label: "병살을 유도한다", desc: "낮게 떨어뜨려 땅볼을 만든다. 한 번에 두 개를 잡을 수도, 한 점을 내줄 수도 있다." },
      { label: "짧게 끝낸다", desc: "삼진을 노리지 않는다. 초구부터 맞혀 세 개를 잡는다." },
    ],
  },
  tempo: {
    만루: [
      { label: "타이밍을 뺏는다", desc: "노리고 들어온 타자에게 느린 공을 준다. 통하면 방망이가 먼저 나온다." },
    ],
    세이브: [
      { label: "완급으로 속인다", desc: "직구를 기다리는 타자에게 한 템포 늦은 공을 던진다." },
    ],
    무대: [
      { label: "배짱으로 간다", desc: "구위로 눌리지 않는 타자다. 생각을 비틀어 잡는다." },
      { label: "속도를 섞는다", desc: "같은 폼에서 다른 속도가 나온다. 큰 무대일수록 잘 통한다." },
      { label: "생각을 비튼다", desc: "여기서 이 공을 던질 리 없다고 여길 때 그 공을 던진다." },
    ],
    위기: [
      { label: "완급을 준다", desc: "빠른 공과 느린 공의 간격을 벌린다. 읽히면 그대로 맞는다." },
      { label: "타이밍을 흐트러뜨린다", desc: "같은 폼에서 느린 공을 던진다. 방망이가 먼저 나오면 끝난다." },
      { label: "한 템포 늦춘다", desc: "기다리는 타자에게 더 기다리게 한다. 조급해진 쪽이 진다." },
    ],
    기본: [
      { label: "완급으로 속인다", desc: "빠른 공과 느린 공의 간격을 벌려 타이밍을 흐트러뜨린다. 읽히면 그대로 맞는다." },
      { label: "속도를 섞는다", desc: "구속 차이로 승부한다. 공 하나하나가 다르게 보이게 한다." },
      { label: "생각하게 만든다", desc: "무엇이 올지 모르게 한다. 망설이면 방망이가 늦는다." },
    ],
  },
};

/** 주자와 아웃 — 카드·승부 화면·버튼·결과가 전부 이 하나를 본다 */
export interface Situation { /** 1루 · 2루 · 3루 */ on: readonly [boolean, boolean, boolean]; outs: 0 | 1 | 2 }

/**
 * 장면이 말하는 **주자와 아웃**. 말하지 않으면 장면마다 하나로 정해 둔다.
 *
 * 승부처 셋 중 둘은 주자를 말하지 않는데 결과만 "병살타 유도", "주자가 홈을 밟았습니다"라고
 * 해서, 보이지 않던 주자가 결과에서 튀어나왔다 (실제로 겪음). 정하는 열쇠는 장면의 글자다 —
 * 난수를 쓰면 같은 시드가 다른 커리어가 되고, 세이브에 따로 적지 않아도 늘 같은 그림이 나온다.
 */
export function situationOf(sc: { eyebrow: string; title: string; body: string }): Situation {
  const t = `${sc.eyebrow} ${sc.title} ${sc.body}`, h = textHash(`주자#${sc.eyebrow}${sc.title}`);
  const on = (...b: number[]) => [b.includes(1), b.includes(2), b.includes(3)] as const;
  const two = t.match(/([12])·([23])루/), one = t.match(/(?:무사|[12]사) ([123])루|주자가 ([123])루에/);
  // "선두 타자가 출루하면 동점 주자가 나갑니다"는 아직 아무도 없다는 말이다
  const empty = /주자 없음|9회말 선두타자|퍼펙트|노히트|첫 타자를 상대|첫 타석|첫 등판|첫 이닝|출루하면/.test(t);
  const bases = t.includes("만루") ? on(1, 2, 3)
    : two ? on(+two[1], +two[2])
      : one ? on(+(one[1] ?? one[2]))
        : empty ? on()
          : t.includes("선두타자 출루") ? on(1)
            : t.includes("득점권") ? on(2)
              : /연속 출루/.test(t) || h % 3 ? on(1, 2) : on(2);
  const said = t.match(/([12])사/);
  const outs = said ? +said[1]
    : /무사 (?:[123]|만루)|선두 ?타자|첫 타자|첫 이닝/.test(t) ? 0
      : /퍼펙트|아웃 하나면/.test(t) ? 2
        : (h >>> 4) % 3 ? 1 : 0;
  return { on: bases, outs: outs as 0 | 1 | 2 };
}

/** "1사 1·2루" — 그림 옆에 붙는 말 */
export function situationText({ on, outs }: Situation): string {
  const at = on.flatMap((x, i) => (x ? [i + 1] : []));
  return `${outs ? `${outs}사` : "무사"} ${at.length === 3 ? "만루" : at.length ? `${at.join("·")}루` : "주자 없음"}`;
}

/**
 * 버튼과 결과가 따지는 꼴로 옮긴 것.
 * 이걸 안 보면 "주자 없음"에서 병살을 노리고, 만루가 아닌데
 * 밀어내기 볼넷으로 이긴다. (실제로 겪음)
 */
interface Bases { loaded: boolean; empty: boolean; twoOut: boolean; first: boolean; third: boolean; overtime: boolean; /** 주자 수 */ n: number; /** 안타 하나에 들어올 수 있는 주자 */ near: number }
function basesOf(sc: { eyebrow: string; title: string; body: string }): Bases {
  const { on: [a, b, c], outs } = situationOf(sc), n = +a + +b + +c;
  return { loaded: n === 3, empty: !n, twoOut: outs === 2, first: a, third: c, n, near: +b + +c, overtime: /연장/.test(`${sc.eyebrow} ${sc.title} ${sc.body}`) };
}
const sayFits = (f: Framing, b: Bases): boolean => {
  const t = `${f.label} ${f.desc}`;
  if (!b.twoOut && /마지막 아웃|경기가 끝난다/.test(t)) return false;
  if (b.overtime && /연장은 없다/.test(t)) return false;
  if (b.empty && /주자|병살|밀어내기|한 점을 내줄|한 점만|결승점/.test(t)) return false;
  if (!b.first && /병살/.test(t)) return false;
  if (!b.third && /희생플라이|외야로 보내면/.test(t)) return false;
  if (b.twoOut && /병살|희생플라이|진루타|두 개를|세 개를|외야로 보내면/.test(t)) return false;
  return true;
};

function say(
  bases: Bases,
  table: Record<string, Partial<Record<Mood, Framing[]>>>,
  axis: string, mood: Mood, key: string, salt: number, fallback: Framing,
): Framing {
  const base = table[axis]?.["기본"] ?? [];
  const fit = (table[axis]?.[mood] ?? base).filter((x) => sayFits(x, bases));
  const list = fit.length ? fit : base.filter((x) => sayFits(x, bases));
  return list.length ? pickFraming(list, key, salt) : fallback;
}

/**
 * 확률의 식 — **축마다 한 줄.** 능력치와 몫을 고칠 때는 여기만 고친다.
 *
 *   기본 + Σ (능력치 − 상대의 수준) ÷ 55 × 몫 + (컨디션 − 0.7) × 몸
 *
 * 상대의 수준은 직접 승부와 같은 `foeOf`를 쓴다. 1군 평균(70.5)으로만 재던 때는
 * 고교생이 고교 투수를 만나도 1군 투수를 만난 셈이라, 약한 상대 앞의 승부처가
 * 1군보다 어려웠다 — 넷의 평균이 고교 23% ↔ 1군 39% (실제로 겪음).
 */
interface Axis { base: number; by: readonly (readonly [string, number])[]; cond: number; lo: number; hi: number }
const AXES: Record<string, Axis> = {
  swing: { base: 0.20, by: [["power", 0.30], ["mental", 0.10]], cond: 0.15, lo: 0.08, hi: 0.55 },
  contact: { base: 0.36, by: [["contact", 0.30]], cond: 0.12, lo: 0.18, hi: 0.72 },
  patient: { base: 0.46, by: [["eye", 0.30]], cond: 0, lo: 0.28, hi: 0.78 },
  /*
   * 네 번째 축 — **읽기.**
   * 셋이 파워·컨택·선구라 멘탈이 쓰이는 자리가 없었다. 성공률은 크게 치는 쪽과
   * 맞히는 쪽 사이에 두고, 터질 때는 크게 터지게 둔다(`read` 풀).
   */
  read: { base: 0.28, by: [["mental", 0.22], ["eye", 0.16]], cond: 0.10, lo: 0.12, hi: 0.64 },
  power: { base: 0.24, by: [["velocity", 0.30], ["mental", 0.10]], cond: 0.15, lo: 0.10, hi: 0.60 },
  corner: { base: 0.38, by: [["control", 0.30]], cond: 0.12, lo: 0.18, hi: 0.74 },
  ground: { base: 0.42, by: [["movement", 0.28]], cond: 0, lo: 0.24, hi: 0.76 },
  /* 네 번째 축 — **완급.** 변화구와 멘탈로 던지는 자리가 없었다 */
  tempo: { base: 0.30, by: [["breaking", 0.22], ["mental", 0.16]], cond: 0.10, lo: 0.14, hi: 0.66 },
};

function oddsOf(s: GameState, id: string, foe: number): number {
  const a = AXES[id];
  const mine = a.by.reduce((sum, [k, w]) => sum + ((ab(s, k) - foe) / 55) * w, 0);
  return clamp(a.base + mine + (s.player.condition / 100 - 0.7) * a.cond, a.lo, a.hi);
}

function hitterOptions(s: GameState, key: string, tags: readonly ClutchTag[], bases: Bases, foe: number): ClutchOption[] {
  const mood = moodOf(tags);
  const f = (axis: string, salt: number, fb: Framing) => say(bases, HIT_SAY, axis, mood, key, salt, fb);

  const a = f("swing", 1, { label: "초구부터 노린다", desc: "가장 좋은 공 하나를 노려 크게 휘두른다." });
  const b = f("contact", 2, { label: "맞혀서 내보낸다", desc: "크게 노리지 않고 정확히 맞힌다." });
  const c = f("patient", 3, { label: "끝까지 골라낸다", desc: "승부를 피하는 공에 손대지 않는다." });
  const d = f("read", 4, { label: "노림수를 건다", desc: "구종 하나를 정해 두고 그것만 기다린다." });

  return [
    { id: "swing", label: a.label, desc: a.desc, leans: a.leans ?? "파워 · 멘탈", odds: oddsOf(s, "swing", foe) },
    { id: "contact", label: b.label, desc: b.desc, leans: b.leans ?? "컨택", odds: oddsOf(s, "contact", foe) },
    { id: "patient", label: c.label, desc: c.desc, leans: c.leans ?? "선구", safe: true, odds: oddsOf(s, "patient", foe) },
    { id: "read", label: d.label, desc: d.desc, leans: d.leans ?? "멘탈 · 선구", odds: oddsOf(s, "read", foe) },
  ];
}

function pitcherOptions(s: GameState, key: string, tags: readonly ClutchTag[], bases: Bases, foe: number): ClutchOption[] {
  const mood = moodOf(tags);
  const f = (axis: string, salt: number, fb: Framing) => say(bases, PIT_SAY, axis, mood, key, salt, fb);

  const a = f("power", 1, { label: "정면승부한다", desc: "가장 빠른 공으로 윽박지른다." });
  const b = f("corner", 2, { label: "코너를 노린다", desc: "스트라이크존 구석만 찌른다." });
  const c = f("ground", 3, { label: "병살을 유도한다", desc: "낮게 떨어뜨려 땅볼을 만든다." });
  const d = f("tempo", 4, { label: "완급으로 속인다", desc: "빠른 공과 느린 공의 간격을 벌린다." });

  return [
    { id: "power", label: a.label, desc: a.desc, leans: a.leans ?? "구속 · 멘탈", odds: oddsOf(s, "power", foe) },
    { id: "corner", label: b.label, desc: b.desc, leans: b.leans ?? "제구", odds: oddsOf(s, "corner", foe) },
    { id: "ground", label: c.label, desc: c.desc, leans: c.leans ?? "무브먼트", safe: true, odds: oddsOf(s, "ground", foe) },
    { id: "tempo", label: d.label, desc: d.desc, leans: d.leans ?? "변화구 · 멘탈", odds: oddsOf(s, "tempo", foe) },
  ];
}

/* ------------------------------------------------------------------ */
/* 결과 — 선택마다 나올 수 있는 것들                                    */
/* ------------------------------------------------------------------ */

const HIT_POOL: Record<string, ClutchOutcome[]> = {
  swing: [
    { id: "walkoff", good: true, title: "끝내기 만루홈런", body: "받아친 타구가 담장을 넘어갔습니다. 더그아웃이 쏟아져 나옵니다.", tone: "epic",
      notWalkoff: { title: "만루홈런", body: "받아친 타구가 그대로 담장을 넘어갔습니다. 주자 셋이 모두 홈을 밟았습니다." },
      inLoss: { title: "만루홈런", body: "넉 점짜리 한 방으로 따라붙었습니다. 팀은 끝내 고개를 숙였지만, 이 타구는 남습니다." },
      stat: { hr: 1, rbi: 4, h: 1, r: 1 }, fame: 14, trust: 8, condition: 10 },
    { id: "hr", good: true, title: "역전 홈런", body: "가운데 담장을 넘겼습니다. 경기가 뒤집혔습니다.", tone: "epic",
      inLoss: { title: "추격의 홈런", body: "가운데 담장을 넘겼습니다. 바짝 따라붙었지만 거기서 멈췄습니다." },
      stat: { hr: 1, rbi: 2, h: 1, r: 1 }, fame: 10, trust: 6, condition: 8 },
    { id: "swing_k", good: false, title: "헛스윙 삼진", body: "크게 돌린 방망이가 허공을 갈랐습니다.", tone: "bad",
      stat: { so: 1 }, fame: -2, trust: -4, condition: -8 },
    { id: "swing_fly", good: false, title: "큼직한 뜬공", body: "잘 맞았지만 담장 앞에서 잡혔습니다.", tone: "bad",
      stat: {}, fame: 0, trust: -1, condition: -4 },
  ],
  contact: [
    { id: "clutch2", good: true, title: "싹쓸이 2루타", body: "우중간을 가르는 타구, 주자가 모두 들어왔습니다.", tone: "epic",
      inLoss: { title: "싹쓸이 2루타", body: "우중간을 가르는 타구로 세 점을 따라붙었습니다. 그래도 모자랐습니다." },
      stat: { b2: 1, h: 1, rbi: 3 }, fame: 8, trust: 7, condition: 8 },
    { id: "single", good: true, title: "결승 적시타", body: "중전 안타로 주자를 불러들였습니다.", tone: "good",
      inLoss: { title: "동점 적시타", body: "중전 안타로 주자를 불러들여 균형을 맞췄습니다." },
      stat: { h: 1, rbi: 2 }, fame: 5, trust: 5, condition: 6 },
    { id: "gidp", good: false, title: "병살타", body: "잘 맞은 타구가 유격수 정면으로 향했습니다.", tone: "bad",
      stat: {}, fame: -2, trust: -4, condition: -7 },
    { id: "contact_out", good: false, title: "빗맞은 내야 땅볼", body: "배트 끝에 맞아 힘없이 굴러갔습니다.", tone: "bad",
      stat: {}, fame: -1, trust: -2, condition: -3 },
  ],
  patient: [
    { id: "bb_win", good: true, title: "밀어내기 볼넷", body: "끝까지 골라 결승점을 밀어냈습니다. 화려하진 않지만 이겼습니다.", tone: "good",
      inLoss: { title: "밀어내기 볼넷", body: "끝까지 골라 한 점을 밀어냈습니다. 화려하진 않지만 할 일은 했습니다." },
      stat: { bb: 1, rbi: 1 }, fame: 5, trust: 6, condition: 5 },
    { id: "bb", good: true, title: "볼넷 출루", body: "승부를 피하는 공에 손대지 않았습니다. 다음 타자에게 넘깁니다.", tone: "neutral",
      stat: { bb: 1 }, fame: 2, trust: 3, condition: 2 },
    { id: "look", good: false, title: "루킹 삼진", body: "마지막 공이 존을 스쳤습니다. 심판의 손이 올라갔습니다.", tone: "bad",
      stat: { so: 1 }, fame: -3, trust: -4, condition: -6 },
    { id: "patient_out", good: false, title: "파울 끝에 범타", body: "끈질기게 버텼지만 결국 잡혔습니다.", tone: "bad",
      stat: {}, fame: 0, trust: -1, condition: -3 },
  ],
  /*
   * 읽기 — 맞으면 크고 빗나가면 아무것도 못 한다.
   * 크게 치는 쪽(swing)보다 성공률이 높고, 성공했을 때의 값은 그 사이다.
   */
  read: [
    { id: "read_hit", good: true, title: "노린 공을 받아쳤다", body: "기다리던 변화구가 들어왔습니다. 그대로 담장을 넘겼습니다.", tone: "epic",
      notWalkoff: { title: "노림수 적중 · 홈런", body: "기다리던 변화구가 한가운데로 들어왔습니다. 놓치지 않았습니다." },
      inLoss: { title: "노림수 적중 · 홈런", body: "기다리던 공을 놓치지 않았습니다. 팀은 졌지만 읽은 것은 맞았습니다." },
      stat: { hr: 1, rbi: 2, h: 1, r: 1 }, fame: 11, trust: 7, condition: 9 },
    { id: "read_2b", good: true, title: "읽고 친 2루타", body: "구종을 미리 알고 있었다는 듯 우중간을 갈랐습니다.", tone: "good",
      inLoss: { title: "읽고 친 2루타", body: "구종을 미리 알고 있었다는 듯 우중간을 갈랐습니다. 거기까지였습니다." },
      stat: { b2: 1, h: 1, rbi: 2 }, fame: 7, trust: 6, condition: 7 },
    { id: "read_miss", good: false, title: "끝내 오지 않았다", body: "노리던 공은 한 번도 들어오지 않았습니다. 선 채로 삼진.", tone: "bad",
      stat: { so: 1 }, fame: -3, trust: -4, condition: -7 },
    { id: "read_late", good: false, title: "읽었지만 늦었다", body: "맞다고 생각한 순간 방망이가 따라가지 못했습니다.", tone: "bad",
      stat: {}, fame: -1, trust: -2, condition: -4 },
  ],
};

const PIT_POOL: Record<string, ClutchOutcome[]> = {
  power: [
    { id: "k3", good: true, title: "3구 삼진", body: "몸쪽 높은 직구. 방망이가 나오지 못했습니다.", tone: "epic",
      stat: { so: 1 }, fame: 12, trust: 8, condition: 9 },
    { id: "pw_k", good: true, title: "삼진으로 위기 탈출", body: "결국 헛스윙을 끌어냈습니다.", tone: "good",
      stat: { so: 1 }, fame: 7, trust: 6, condition: 7 },
    { id: "hr_allow", good: false, title: "역전 피홈런", body: "가운데로 몰린 공이 그대로 넘어갔습니다.", tone: "bad",
      inWin: { title: "석 점 피홈런", body: "가운데로 몰린 공이 그대로 넘어갔습니다. 타선이 뒤에서 지워줬습니다." },
      stat: { hrAllowed: 1, er: 3, h: 1 }, fame: -4, trust: -7, condition: -10 },
    { id: "pw_hit", good: false, title: "적시타 허용", body: "빠른 공에 타이밍이 맞았습니다.", tone: "bad",
      stat: { h: 1, er: 1 }, fame: -1, trust: -4, condition: -6 },
  ],
  corner: [
    { id: "kk", good: true, title: "연속 삼진", body: "구석만 찔러 두 타자를 연달아 돌려세웠습니다.", tone: "epic",
      stat: { so: 2 }, fame: 8, trust: 8, condition: 8 },
    { id: "fly_out", good: true, title: "얕은 뜬공 처리", body: "배트 끝에 맞은 타구가 내야를 넘지 못했습니다.", tone: "good",
      stat: {}, fame: 4, trust: 5, condition: 5 },
    { id: "bb_allow", good: false, title: "밀어내기 볼넷", body: "끝내 존에 넣지 못했습니다. 한 점을 내줍니다.", tone: "bad",
      stat: { bb: 1, er: 1 }, fame: -3, trust: -5, condition: -7 },
    { id: "corner_hit", good: false, title: "구석을 노리다 맞았다", body: "가운데로 몰린 공을 놓치지 않았습니다.", tone: "bad",
      stat: { h: 1, er: 1 }, fame: -1, trust: -3, condition: -4 },
  ],
  ground: [
    { id: "dp", good: true, title: "병살타 유도", body: "낮게 떨어진 공, 유격수-2루-1루로 이어졌습니다.", tone: "epic",
      stat: {}, fame: 7, trust: 8, condition: 8 },
    { id: "ground_out", good: true, title: "땅볼로 한 점", body: "아웃은 잡았지만 3루 주자가 홈을 밟았습니다.", tone: "neutral",
      stat: { er: 1 }, fame: 2, trust: 2, condition: 1 },
    { id: "through", good: false, title: "내야 안타", body: "빗맞은 타구가 하필 빈 곳으로 굴러갔습니다.", tone: "bad",
      stat: { h: 1, er: 1 }, fame: -2, trust: -4, condition: -6 },
    { id: "ground_bb", good: false, title: "유인구가 빠졌다", body: "낮게만 던지다 볼넷을 내줬습니다.", tone: "bad",
      stat: { bb: 1 }, fame: -1, trust: -3, condition: -4 },
  ],
  /* 완급 — 구위가 아니라 생각으로 잡는다 */
  tempo: [
    { id: "tempo_k", good: true, title: "타이밍을 완전히 뺏었다", body: "직구를 기다리던 방망이가 한참 먼저 돌았습니다.", tone: "epic",
      stat: { so: 1 }, fame: 10, trust: 8, condition: 9 },
    { id: "tempo_fly", good: true, title: "빗맞은 뜬공", body: "타이밍이 맞지 않은 타구가 내야 위로 힘없이 떴습니다.", tone: "good",
      stat: {}, fame: 5, trust: 5, condition: 6 },
    { id: "tempo_read", good: false, title: "느린 공을 기다리고 있었다", body: "노림수가 읽혔습니다. 한가운데 변화구를 그대로 받아쳤습니다.", tone: "bad",
      inWin: { title: "적시타 허용", body: "노림수가 읽혀 한 점을 내줬습니다. 타선이 뒤에서 지워줬습니다." },
      stat: { h: 1, er: 2 }, fame: -3, trust: -6, condition: -9 },
    { id: "tempo_bb", good: false, title: "공이 떠서 볼넷", body: "힘을 빼려다 손에서 빠졌습니다.", tone: "bad",
      stat: { bb: 1 }, fame: -1, trust: -3, condition: -5 },
  ],
};

/* ------------------------------------------------------------------ */

/** 큰 무대의 승부처 — 무대마다 장면이 다르다 */
const STAGE_SCENES: Record<string, Scene[]> = {
  AS: [
    { eyebrow: "올스타전 8회", title: "별들 사이에서", body: "만원 관중과 전국 중계. 이 한 타석이 하이라이트에 남습니다." },
    { eyebrow: "올스타전 9회초 2사", title: "마지막 순간", body: "승부가 팽팽합니다. 오늘의 MVP가 여기서 갈립니다." },
    { eyebrow: "홈런 더비 다음 날", title: "손바닥이 얼얼하다", body: "어제 스무 번을 넘게 휘둘렀습니다. 그래도 타석은 돌아옵니다." },
    { eyebrow: "올스타전 첫 타석", title: "이름을 불러주는 곳", body: "전광판에 내 이름이 크게 떴습니다. 스탠드가 들썩입니다." },
    { eyebrow: "올스타전 대타", title: "이름이 불렸다", body: "감독이 갑자기 호명했습니다. 준비할 시간이 없었습니다." },
    { eyebrow: "팬 투표 1위", title: "뽑아준 사람들 앞에서", body: "최다 득표로 선발 출전합니다." },
    { eyebrow: "올스타전 중반", title: "축제의 한복판", body: "카메라가 계속 돌아갑니다. 관중은 홈런을 기다립니다." },
  ],
  INTL: [
    { eyebrow: "국제대회 결승 8회", title: "태극마크의 무게", body: "온 나라가 지켜보고 있습니다. 여기서 물러설 수 없습니다." },
    { eyebrow: "숙적과의 맞대결", title: "질 수 없는 경기", body: "상대는 늘 우리를 괴롭혀 온 팀입니다." },
    { eyebrow: "조별리그 최종전 6회", title: "이겨야 올라간다", body: "득실차까지 계산이 서 있습니다. 한 점이 아쉽습니다." },
    { eyebrow: "원정 관중 4만 명", title: "야유를 등지고", body: "우리 편은 3루 쪽 한 귀퉁이뿐입니다." },
    { eyebrow: "시차 적응 실패", title: "몸이 아직 한국에 있다", body: "새벽 세 시에 눈이 떠졌습니다. 그래도 경기는 열립니다." },
    { eyebrow: "메이저리거가 즐비한 상대", title: "TV에서 보던 이름들", body: "상대 라인업에 낯익은 이름이 줄지어 있습니다." },
    { eyebrow: "낯선 구장, 낯선 흙", title: "모든 게 조금씩 다르다", body: "발밑의 흙마저 익숙하지 않습니다." },
  ],
  PS: [
    { eyebrow: "한국시리즈 7차전 8회", title: "가을의 주인공", body: "이 한 타석으로 시리즈의 흐름이 정해집니다." },
    { eyebrow: "가을야구 연장 10회초", title: "끝내지 못하면 끝난다", body: "더그아웃의 모두가 일어서 있습니다." },
    { eyebrow: "벼랑 끝 · 2패 뒤 3차전", title: "지면 겨울이다", body: "여기서 지면 올해 가을은 여기서 끝납니다." },
    { eyebrow: "가을야구 첫 타석", title: "10월의 공기", body: "정규시즌과 관중 소리가 다릅니다. 숨이 가쁩니다." },
    { eyebrow: "가을야구 홈경기", title: "우리 구장, 우리 관중", body: "경기 시작 두 시간 전부터 스탠드가 찼습니다." },
    { eyebrow: "길어진 시리즈", title: "양 팀 모두 지쳤다", body: "여러 경기를 치렀습니다. 남은 건 버티는 힘입니다." },
    { eyebrow: "10월의 추운 밤", title: "손이 곱는다", body: "기온이 5도까지 떨어졌습니다." },
  ],
};


/**
 * 투수용 장면.
 *
 * 무대 장면(고교·대학·2군·올스타·국대·가을)을 타자와 투수가 함께 쓰면,
 * 투수에게 "고교 시절의 **한 타석**"이 뜨고 선택지는 "병살을 유도한다"가
 * 된다 — 장면과 선택이 따로 논다. (실제로 겪음)
 * 같은 무대라도 서 있는 자리가 다르므로 문장을 따로 쓴다.
 */
const HS_SCENES_P: Scene[] = [
  { eyebrow: "전국대회 8강 9회말", title: "고교 시절의 마지막 한 구", body: "스탠드에 프로 스카우트들이 앉아 있습니다. 이 한 구가 드래프트를 바꿉니다." },
  { eyebrow: "결승 연장 마운드", title: "3학년의 마지막 여름", body: "지면 여기서 끝입니다. 더 이상 다음이 없습니다." },
  { eyebrow: "전국대회 1회전 선발", title: "첫 경기부터 강팀", body: "여기서 무너지면 첫 대회가 한 경기로 끝납니다." },
  { eyebrow: "부모님이 보러 온 날", title: "스탠드의 두 사람", body: "처음으로 경기장에 오셨습니다. 3루 쪽 스탠드에 앉아 계십니다." },
  { eyebrow: "라이벌 학교 4번 타자", title: "3년을 벼른 승부", body: "중학교 때부터 이 타자에게 당해 왔습니다. 마지막 기회입니다." },
  { eyebrow: "지역 라이벌 정기전 선발", title: "학교의 자존심", body: "전교생이 스탠드를 채웠습니다." },
  { eyebrow: "8강이 걸린 마운드", title: "여기서 지면 집에 간다", body: "한 번만 더 이기면 전국 8강입니다." },
  { eyebrow: "폭염 경보 속 결승", title: "쓰러지지만 않으면 된다", body: "체감 38도. 유니폼이 소금으로 하얗습니다." },
  { eyebrow: "이틀 연속 완투 뒤 등판", title: "고교 야구의 여름", body: "어깨가 무겁습니다. 대신 나갈 사람이 없습니다." },
  { eyebrow: "3학년 마지막 홈경기 선발", title: "3년을 보낸 운동장", body: "이 마운드에 서는 건 오늘이 마지막입니다." },
];

const COLLEGE_SCENES_P: Scene[] = [
  { eyebrow: "대학 전국대회 준결승", title: "다시 증명할 차례", body: "고교 때 받지 못한 평가를 뒤집을 기회입니다." },
  { eyebrow: "프로 스카우트 앞에서", title: "스피드건이 켜져 있다", body: "이 한 구의 구속으로 지명 순위가 달라집니다." },
  { eyebrow: "4학년 마지막 대회", title: "이번이 아니면 없다", body: "여기서 못 보여주면 지명을 못 받을 수도 있습니다." },
  { eyebrow: "고교 동기의 소식을 들은 날", title: "먼저 프로로 간 친구", body: "같이 뛰던 동기는 먼저 프로에 갔습니다. 여기서 따라잡아야 합니다." },
  { eyebrow: "전국대회 개막 선발", title: "긴 시즌의 첫 마운드", body: "지난해 우승팀과 맞붙습니다." },
  { eyebrow: "지명 앞둔 마지막 등판", title: "이름을 남겨야 한다", body: "이 대회 성적이 보고서의 마지막 줄이 됩니다." },
  { eyebrow: "대학 리그 라이벌전 선발", title: "매년 지는 상대", body: "3년 동안 한 번도 이겨보지 못했습니다." },
  { eyebrow: "사흘 밀린 경기", title: "기다리다 지쳤다", body: "비 때문에 사흘을 숙소에서 보냈습니다. 감이 걱정입니다." },
  { eyebrow: "대학 대표팀 선발전 마운드", title: "태극마크가 걸렸다", body: "여기서 잘하면 대학 대표로 뽑힙니다." },
  { eyebrow: "연투 뒤 준결승 등판", title: "팔이 남아 있지 않다", body: "사흘 전에도 던졌습니다. 그래도 나가야 합니다." },
];

const MINOR_SCENES_P: Scene[] = [
  { eyebrow: "퓨처스 9회 1점 차", title: "1군이 보고 있다", body: "스카우트와 코칭스태프가 관중석에 앉아 있습니다. 여기서 보여줘야 합니다.", relief: true },
  { eyebrow: "콜업을 앞둔 등판", title: "마지막 시험대", body: "이 등판 결과로 1군 등록이 갈릴 수 있습니다." },
  { eyebrow: "재활 등판 마지막 날", title: "팔은 다 만들었다", body: "오늘을 무사히 넘겨야 1군 이야기를 꺼낼 수 있습니다.", requires: (c) => c.injured },
  { eyebrow: "관중 200명 앞에서", title: "아무도 보지 않아도", body: "빈 스탠드입니다. 그래도 기록은 남습니다." },
  { eyebrow: "강등 첫 등판", title: "내려온 자리에서", body: "어제까지 1군이었습니다. 다시 올라가려면 여기서 시작해야 합니다.", requires: (c) => c.hasKbo },
  { eyebrow: "퓨처스 올스타 등판", title: "2군의 별들", body: "이 무대에서 잘하면 1군 코칭스태프의 눈에 듭니다.", when: "SUMMER", requires: (c) => c.month === "7월" },
  { eyebrow: "퓨처스 연장 10회 마운드", title: "끊어야 집에 간다", body: "긴 원정의 마지막 경기입니다.", relief: true },
  { eyebrow: "1군에서 내려온 투수와 같은 불펜", title: "나란히 앉은 자리", body: "어제까지 1군에 있던 투수가 옆에 앉아 있습니다.", relief: true },
  { eyebrow: "퓨처스 시즌 마지막 등판", title: "올해 마지막 기회", body: "이 경기가 끝나면 마무리캠프 명단이 나옵니다.", when: "FINALE" },
  { eyebrow: "비 오는 평일 낮경기", title: "우산 든 관중 서른 명", body: "그래도 기록원은 자리를 지키고 있습니다." },
  { eyebrow: "상무 팀 상대 등판", title: "군복을 입은 옛 동료", body: "같이 뛰던 선수가 상대 타순에 있습니다." },
  { eyebrow: "2군 투수코치 앞에서", title: "보고서에 적힌다", body: "코치가 뒤에서 수첩을 들고 있습니다." },
];

const STAGE_SCENES_P: Record<string, Scene[]> = {
  AS: [
    { eyebrow: "올스타전 8회 등판", title: "별들 사이에서", body: "만원 관중과 전국 중계. 이 한 이닝이 하이라이트에 남습니다." },
    { eyebrow: "올스타전 6회 등판", title: "마운드 위의 축제", body: "타자도 나도 웃고 있습니다. 그래도 승부는 승부입니다." },
    { eyebrow: "상대 홈런왕과 맞대결", title: "피하지 않는다", body: "관중이 원하는 그림입니다. 도망가면 야유가 쏟아집니다." },
    { eyebrow: "올스타전 첫 등판", title: "이름을 불러주는 곳", body: "전광판에 구속이 그대로 뜹니다. 스탠드가 들썩입니다." },
    { eyebrow: "올스타전 갑작스런 호출", title: "이름이 불렸다", body: "불펜 전화가 울렸습니다. 준비할 시간이 없었습니다." },
    { eyebrow: "팬 투표 1위", title: "뽑아준 사람들 앞에서", body: "최다 득표로 마운드에 오릅니다." },
    { eyebrow: "올스타전 중반", title: "축제의 한복판", body: "카메라가 계속 돌아갑니다. 관중은 홈런을 기다립니다." },
  ],
  INTL: [
    { eyebrow: "국제대회 결승 8회", title: "태극마크의 무게", body: "온 나라가 지켜보고 있습니다. 여기서 물러설 수 없습니다." },
    { eyebrow: "숙적의 4번 타자", title: "질 수 없는 승부", body: "상대는 늘 우리를 괴롭혀 온 타자입니다." },
    { eyebrow: "조별리그 최종전 6회", title: "이겨야 올라간다", body: "득실차까지 계산이 서 있습니다. 한 점도 아깝습니다." },
    { eyebrow: "원정 관중 4만 명", title: "야유를 등지고", body: "우리 편은 3루 쪽 한 귀퉁이뿐입니다." },
    { eyebrow: "시차 적응 실패", title: "몸이 아직 한국에 있다", body: "새벽 세 시에 눈이 떠졌습니다. 그래도 경기는 열립니다." },
    { eyebrow: "메이저리거가 즐비한 타선", title: "TV에서 보던 이름들", body: "상대 라인업에 낯익은 이름이 줄지어 있습니다." },
    { eyebrow: "국제 공인구", title: "손에 감기지 않는다", body: "공인구가 다릅니다. 실밥이 낯섭니다." },
  ],
  PS: [
    { eyebrow: "한국시리즈 7차전 8회 마운드", title: "가을의 주인공", body: "이 한 구로 시리즈의 흐름이 정해집니다." },
    { eyebrow: "가을야구 연장 10회초", title: "막지 못하면 끝난다", body: "더그아웃의 모두가 일어서 있습니다." },
    { eyebrow: "벼랑 끝 · 2패 뒤 3차전", title: "지면 겨울이다", body: "여기서 지면 올해 가을은 여기서 끝납니다." },
    { eyebrow: "가을야구 첫 등판", title: "10월의 공기", body: "정규시즌과 관중 소리가 다릅니다. 손끝이 차갑습니다." },
    { eyebrow: "가을야구 홈경기 등판", title: "우리 구장, 우리 관중", body: "경기 시작 두 시간 전부터 스탠드가 찼습니다." },
    { eyebrow: "길어진 시리즈", title: "양 팀 모두 지쳤다", body: "여러 경기를 치렀습니다. 남은 건 버티는 힘입니다." },
    { eyebrow: "10월의 추운 밤", title: "손끝이 곱는다", body: "기온이 5도까지 떨어졌습니다." },
  ],
};



/**
 * 특수능력 보정을 **선택지에 미리 얹는다.**
 *
 * 화면에 뜨는 확률과 실제로 굴리는 확률은 같은 값이어야 한다(기존 원칙).
 * 그래서 카드에 그릴 때 더하는 게 아니라 여기서 한 번에 얹고,
 * 무엇이 얹혔는지(`perks`)도 같이 들려 보내 카드가 근거를 그대로 적게 한다.
 */
function withPerks(s: GameState, opts: ClutchOption[], tags: readonly ClutchTag[]): ClutchOption[] {
  if (!s.perks?.length) return opts;
  return opts.map((o) => {
    const { bonus, from } = clutchBonus(s.perks, tags, o.id);
    if (!bonus) return o;
    return {
      ...o,
      odds: clamp(o.odds + bonus, 0.03, 0.95),
      perks: from.map((a) => ({ name: a.name, icon: a.icon, delta: bonus })),
    };
  });
}

/**
 * 장면에 태그를 붙인다.
 *
 * 장면마다 손으로 적어도 되지만 178종이라 빠뜨리기 쉽다 — 문구에서 뽑되,
 * **명시한 `tags`가 있으면 그게 우선**이다. `끝내기`는 `walkoff`에서 온다.
 */
function sceneTags(sc: Scene): ClutchTag[] {
  if (sc.tags) return [...sc.tags, ...(sc.walkoff ? (["끝내기"] as ClutchTag[]) : [])];
  const t = `${sc.eyebrow} ${sc.title} ${sc.body}`.replace("세이브가 아닌", "");
  const out: ClutchTag[] = [];
  if (t.includes("만루")) out.push("만루");
  if (sc.walkoff) out.push("끝내기");
  if (/원정|야유|적지/.test(t)) out.push("원정");
  if (/만루|[1-3]루|주자|위기|승계/.test(t)) out.push("위기");
  if (/세이브|뒷문|1점 차 9회|9회 1점/.test(t)) out.push("세이브");
  if (/노히트|완봉|완투|퍼펙트/.test(t)) out.push("대기록");
  return out;
}

/**
 * 고교·대학 장면이 **그해 어느 대회 어느 경기의 일인가**.
 *
 * 승부처가 대회를 다 치른 뒤에 뜨면서 "전국대회 1회전"이나 "결승 연장"을 말해,
 * 우승까지 본 다음에 1회전을 치르거나 못 간 결승에 섰다. (실제로 겪음)
 * 그해에 없던 경기면 null — 그 장면은 고르지 않는다.
 */
export function amateurSlot(
  sc: { eyebrow: string; title: string; body: string }, tours: readonly AmateurTournament[],
): { at: number; won?: boolean } | null {
  const t = `${sc.eyebrow} ${sc.title} ${sc.body}`;
  if (!tours.length) return { at: 0 };
  const end = tours.length - 1;
  const lastOf = (i: number) => ({ at: i, won: tours[i].rounds[tours[i].rounds.length - 1]?.won });
  const find = (name: string, from = 0) => {
    for (let i = from; i < tours.length; i++) {
      const rd = tours[i].rounds.find((x) => x.name === name);
      if (rd) return { at: i, won: rd.won };
    }
    return null;
  };
  if (/마지막 홈경기/.test(t)) return { at: tours.length };
  if (/준결승|4강에서/.test(t)) return find("4강");
  if (/결승/.test(t)) {
    const from = /마지막 여름/.test(t) ? end : /폭염/.test(t) ? tours.findIndex((x) => x.month >= 7) : 0;
    return from < 0 ? null : find("결승", from);
  }
  if (/8강이 걸린/.test(t)) return find("16강");
  if (/전국대회 8강/.test(t)) return find("8강");
  if (/1회전|개막/.test(t)) return { at: 0, won: tours[0].rounds[0]?.won };
  if (/우리 여름이|마지막 대회|마지막 등판/.test(t)) return lastOf(end);
  return { at: 0 };
}

/** 그 무대에서 실제로 벌어진 일 — 장면이 이걸 넘어서 말하면 안 된다 */
export interface StageFacts {
  /** 인지도 — 이름 없는 선수가 "최다 득표"를 하지 않는다 */
  fame?: number;
  /** 가을야구 시리즈 이름 / 국제대회 라운드 이름 */
  round?: string;
  /** 그 시리즈의 경기 수 · 진 경기 수 · 몇 번째 시리즈인가 */
  games?: number; losses?: number; nth?: number;
  /** 조별리그의 마지막 경기인가 */
  lastGroup?: boolean;
  opponent?: string;
  /** 가을야구 — 그 장면의 경기와 회가 이 시리즈에 있을 수 있는가 (`psgame.ts`) */
  fits?: (scene: string) => boolean;
}

/**
 * 0승 4패로 끝난 한국시리즈에 "7차전"이, 한 경기로 끝난 와일드카드에
 * "2패 뒤 3차전"이 떴다. (실제로 겪음)
 */
function stageFits(sc: Scene, f: StageFacts): boolean {
  const t = `${sc.eyebrow} ${sc.title}`;
  if (f.fits && !f.fits(t)) return false;
  if (/팬 투표 1위/.test(t)) return (f.fame ?? 0) >= 60;
  if (/7차전/.test(t)) return f.round === "한국시리즈" && f.games === 7;
  if (/2패 뒤 3차전/.test(t)) return (f.round === "준플레이오프" || f.round === "플레이오프") && (f.losses ?? 0) >= 2;
  if (/길어진 시리즈/.test(t)) return (f.games ?? 0) >= 5;
  if (/가을야구 첫/.test(t)) return f.nth === 1;
  if (/국제대회 결승/.test(t)) return f.round === "결승";
  if (/조별리그 최종전/.test(t)) return !!f.lastGroup;
  if (/숙적/.test(t)) return f.opponent === "일본" || f.opponent === "대만";
  if (/메이저리거가/.test(t)) return /미국|도미니카|베네수엘라|멕시코|푸에르토리코|네덜란드|쿠바/.test(f.opponent ?? "");
  return true;
}

/**
 * 큰 무대에 걸리는 승부처.
 * 리그 경기보다 인지도가 크게 움직인다 — 보는 눈이 다르다.
 */
export function rollStageClutch(
  stage: "AS" | "INTL" | "PS" | "HS" | "COLLEGE", s: GameState, rng: RNG, label: string,
  /** 이 승부처가 걸린 경기의 결과 — 결과 카드가 바로 옆에 붙는 무대에서만 넘긴다 */
  teamWon?: boolean,
  /** 그 경기의 상대 — 경기 카드와 다른 나라를 말하면 안 된다 */
  opponent = "",
  /** 고교·대학만 — 그해 치른 대회. 없던 경기의 장면을 걸러낸다 */
  tours: readonly AmateurTournament[] = [],
  facts: StageFacts = {},
): Clutch {
  const hitter = s.player.kind === "HITTER";
  const amateur = stage === "HS" || stage === "COLLEGE";
  // 대학 첫해에 "4학년 마지막 대회"가 뜨지 않게 한다
  const freshman = stage === "COLLEGE" && !s.seasons.some((r) => r.level === "COLLEGE");
  const pool =
    stage === "HS" ? (hitter ? HS_SCENES : HS_SCENES_P)
      : stage === "COLLEGE" ? (hitter ? COLLEGE_SCENES : COLLEGE_SCENES_P)
        : (hitter ? STAGE_SCENES : STAGE_SCENES_P)[stage];
  const scene = rng.pick(!amateur ? pool.filter((sc) => stageFits(sc, { opponent, fame: s.player.fame, ...facts })) : pool.filter((sc) =>
    amateurSlot(sc, tours) && !(freshman && /4학년|지명 앞둔|3년 동안/.test(`${sc.eyebrow}${sc.body}`))));
  if (amateur) teamWon = amateurSlot(scene, tours)?.won;
  return {
    monthIndex: -1,
    monthLabel: label,
    eyebrow: scene.eyebrow,
    title: scene.title,
    body: scene.body,
    opponent,
    // 무대 장면은 경기를 끝내는 자리가 아니다 — 승패는 옆 카드가 말한다
    walkoff: false,
    // 큰 무대는 그 자체가 태그다 — 올스타·국대·가을야구
    tags: ["무대" as ClutchTag, ...sceneTags(scene).filter((t) => t !== "끝내기")],
    teamWon,
    options: (() => {
      const tg: ClutchTag[] = ["무대" as ClutchTag, ...sceneTags(scene).filter((t) => t !== "끝내기")];
      const key = `${scene.eyebrow}${scene.title}`;
      return withPerks(s, (hitter ? hitterOptions : pitcherOptions)(s, key, tg, basesOf(scene), stage === "HS" || stage === "COLLEGE" ? foeOf("AM", stage) : foeOf(stage)), tg);
    })(),
  };
}

/**
 * 이번 반기의 승부처.
 * 2군에도 건다 — 콜업이 걸린 경기는 1군 못지않게 무겁다.
 * 다만 무대가 작아 인지도는 덜 움직인다(applyStageScale 참고).
 */
/** 그 달에 이 장면을 써도 되는가 */
function sceneFits(sc: Scene, ctx: SceneContext, when: "OPENER" | "SUMMER" | "FINALE" | null): boolean {
  if (sc.when && sc.when !== when) return false;
  return !sc.requires || sc.requires(ctx);
}

/**
 * 그 자리에 맞는 장면 하나 — 1군인가 2군인가, 선발인가 불펜인가,
 * 개막인가 최종전인가, 그리고 **그 선수가 실제로 겪은 일인가**.
 * 조건을 다 만족하는 장면이 하나도 없으면 조건 없는 장면 중에서 고른다.
 */
function pickScene(
  hitter: boolean, level: "KBO" | "MINOR", role: string, rng: RNG,
  ctx: SceneContext, when: "OPENER" | "SUMMER" | "FINALE" | null,
): Scene {
  const whole = level === "MINOR"
    ? (hitter ? MINOR_SCENES : MINOR_SCENES_P)
    : hitter
      ? HIT_SCENES
      : isRotationRole(role) ? PIT_SCENES_SP : PIT_SCENES_RP;
  // 마무리는 9회 언저리에만 나온다 — 7회 승계나 2회 조기 강판 뒤는 남의 일이다
  const pool = role !== "마무리" ? whole.filter((sc) => !sc.relief || !isRotationRole(role))
    : whole.filter((sc) => !/7회|조기 강판|마무리가 쉬는/.test(`${sc.eyebrow}${sc.title}`));
  const fit = pool.filter((sc) => sceneFits(sc, ctx, when));
  return rng.pick(fit.length ? fit : pool.filter((sc) => !sc.when && !sc.requires));
}

/**
 * 장면을 **그 달의 자리에** 다시 맞춘다.
 *
 * 승부처는 반기가 시작될 때 걸어두지만, 그 사이에 콜업·말소·보직 변경이 일어난다.
 * 8월에 1군으로 올라간 선수에게 10월 승부처로 "퓨처스 올스타 선발 · 2군의 간판"이
 * 뜨면, 그 달 기록은 1군인데 장면만 2군에 남아 있는 꼴이 된다. (실제로 겪음)
 * 선발↔불펜도 같다 — 불펜으로 내려온 뒤에 "투구수 118개 · 9회"가 뜨면 안 된다.
 */
export function fitClutchScene(
  c: Clutch, s: GameState, rng: RNG, level: "KBO" | "MINOR", role: string,
  /** 시즌의 첫 달인가 마지막 달인가 — 개막전·최종전 장면은 여기서만 쓴다 */
  when: "OPENER" | "SUMMER" | "FINALE" | null = null,
  /** 올해 이 달까지의 기록 */
  soFar?: StatLine,
  turn?: Turn,
  /** 그 달의 기록 */
  thisMonth?: StatLine,
): Clutch {
  const hitter = s.player.kind === "HITTER";
  const scene = pickScene(hitter, level, role, rng, sceneContext(s, soFar, turn, c.monthLabel, thisMonth), when);
  /**
   * 장면을 갈아 끼우면 **버튼과 태그도 같이 갈아 끼운다.**
   * 글만 바꿨더니 만루가 아닌 장면에 "밀어내기" 버튼이 붙고, 특수능력 보정도
   * 옛 장면의 태그로 매겨졌다. (실제로 겪음: 태그 불일치 16%)
   */
  const tags = sceneTags(scene);
  const key = `${scene.eyebrow}${scene.title}`;
  // 걸어둔 뒤에 트레이드되면 상대가 새 소속팀일 수 있다. 난수는 더 쓰지 않는다
  const mine = TEAMS.findIndex((t) => t.id === s.contract?.teamId);
  // "친정팀 상대"면 상대는 정말로 뛰었던 팀이어야 한다 (실제로 겪음)
  const former = [...s.seasons].reverse().find((r) =>
    (r.level === "KBO" || r.level === "MINOR") && r.teamId !== s.contract?.teamId);
  const home = /친정팀/.test(scene.eyebrow) ? TEAMS.find((t) => t.id === former?.teamId)?.name : undefined;
  const opponent = home ?? (mine >= 0 && c.opponent === TEAMS[mine].name
    ? TEAMS[(mine + 1) % TEAMS.length].name : c.opponent);
  return {
    ...c,
    opponent,
    eyebrow: scene.eyebrow, title: scene.title, body: scene.body,
    walkoff: scene.walkoff ?? false,
    tags,
    options: withPerks(s, (hitter ? hitterOptions : pitcherOptions)(s, key, tags, basesOf(scene), foeOf(undefined, level)), tags),
  };
}

export function rollClutch(
  s: GameState, rng: RNG, months: readonly { key: string; label: string }[],
  /** `monthAvail`(12개월)에서 이 반기가 시작하는 자리 — 전반기 0, 후반기 5 */
  availOffset = 0,
): Clutch | null {
  if (!s.contract || (s.seasonLevel !== "KBO" && s.seasonLevel !== "MINOR")) return null;
  const hitter = s.player.kind === "HITTER";
  // 장면은 걸어둘 때 한 번 고르고, 심을 때 그 달의 자리로 다시 맞춘다(fitClutchScene)
  const scene = pickScene(hitter, s.seasonLevel, s.seasonRole ?? "", rng, sceneContext(s), null);
  /**
   * **뛰는 달에만 건다.**
   * 달을 먼저 정하고 그 달은 나중에 시뮬레이션되므로, 부상으로 통째로 비는 달을
   * 고르면 "5월 9회말 2사 만루"가 뜨고 5월 출장은 0경기로 찍힌다. (실제로 겪음)
   * 반기가 통째로 비면 이번 반기엔 승부처가 없다.
   */
  const live = months.map((_, i) => i).filter((i) => (s.monthAvail?.[availOffset + i] ?? 1) > 0);
  if (!live.length) return null;
  const mi = rng.pick(live);
  return {
    monthIndex: mi,
    monthLabel: months[mi].label,
    eyebrow: scene.eyebrow,
    title: scene.title,
    body: scene.body,
    /**
     * 상대는 **내 팀을 뺀 아홉 팀**에서 고른다.
     *
     * 목록을 손으로 적어뒀더니 부산 선수에게 "VS 부산"가 떴고
     * (실제로 겪음), 열 팀 중 넷은 평생 상대로 나오지 않았다.
     */
    opponent: rng.pick(TEAMS.filter((t) => t.id !== s.contract!.teamId).map((t) => t.name)),
    // 월별 중계에는 경기 결과 카드가 없다 — 장면이 허락하면 끝내기라고 말해도 된다
    walkoff: scene.walkoff ?? false,
    tags: sceneTags(scene),
    options: (() => {
      const tg = sceneTags(scene);
      const key = `${scene.eyebrow}${scene.title}`;
      return withPerks(s, (hitter ? hitterOptions : pitcherOptions)(s, key, tg, basesOf(scene), foeOf(undefined, s.seasonLevel)), tg);
    })(),
  };
}

/**
 * 직접 치르고 온 결말을 승부처의 결과로 옮긴다.
 *
 * 값(인지도·신뢰·컨디션)은 뽑기 풀의 같은 결과에서 그대로 가져온다 — 손으로 했다고
 * 더 쳐주지 않는다. 말은 **방금 본 것**과 어긋나지 않게 필요한 자리만 갈아 끼운다.
 */
function duelOutcome(end: DuelEnd, c: Clutch, hitter: boolean, deg: number): ClutchOutcome {
  const b = basesOf(c);
  const of = (pool: Record<string, ClutchOutcome[]>, axis: string, id: string, swap: Partial<ClutchOutcome> = {}) => {
    const fit = { ...fitOutcome(pool[axis].find((x) => x.id === id)!, c), ...swap };
    const o = { ...fit, ...tiedOutcome(fit, c) };
    return hitter ? { ...o, title: toward(o.title, deg), body: toward(o.body, deg) } : o;
  };
  // 1루가 비어 있으면 병살이 안 된다
  const double = b.first && !b.twoOut;
  if (hitter) switch (end) {
    case "big": return of(HIT_POOL, "swing", "walkoff");
    case "homer": return of(HIT_POOL, "swing", "hr");
    case "double": return of(HIT_POOL, "contact", "clutch2");
    case "single": return of(HIT_POOL, "contact", "single");
    case "walk": return b.loaded ? of(HIT_POOL, "patient", "bb_win") : of(HIT_POOL, "patient", "bb");
    case "k": return of(HIT_POOL, "swing", "swing_k");
    case "look": return of(HIT_POOL, "patient", "look");
    case "fly": return of(HIT_POOL, "swing", "swing_fly", b.third && !b.twoOut ? {} : { title: "뜬공 아웃", body: "높이 떴지만 야수의 글러브에 들어갔습니다." });
    case "ground": return double ? of(HIT_POOL, "contact", "gidp") : of(HIT_POOL, "contact", "contact_out", { title: "내야 땅볼", body: "구르는 타구가 내야를 빠져나가지 못했습니다." });
  }
  const saved = c.teamWon ? " 타선이 뒤에서 지워줬습니다." : "";
  switch (end) {
    case "k": return of(PIT_POOL, "power", "pw_k", { body: "마지막 공에 방망이가 허공을 갈랐습니다." });
    case "look": return of(PIT_POOL, "power", "k3", { title: "루킹 삼진", body: "마지막 공에 방망이가 나오지 못했습니다. 심판의 손이 올라갔습니다." });
    case "fly": return of(PIT_POOL, "corner", "fly_out", { title: "뜬공 처리", body: "빗맞은 타구가 높이 떴고, 야수가 여유 있게 잡았습니다." });
    case "ground": return double ? of(PIT_POOL, "ground", "dp", { body: "땅볼이 2루를 거쳐 1루까지 이어졌습니다." })
      : of(PIT_POOL, "corner", "fly_out", { title: "땅볼 처리", body: "힘없이 구른 타구를 내야가 깔끔하게 처리했습니다." });
    case "walk": return b.loaded ? of(PIT_POOL, "corner", "bb_allow")
      : of(PIT_POOL, "ground", "ground_bb", { title: "볼넷 허용", body: "끝내 존에 넣지 못하고 주자를 내보냈습니다." });
    case "single": return of(PIT_POOL, "power", "pw_hit", !b.near
      ? { title: "안타 뒤 실점", body: `${b.empty ? "안타로 내보낸 주자가" : "안타로 기회가 커졌고, 앞선 주자가"} 결국 홈을 밟았습니다.${saved}` }
      : { title: "적시타 허용", body: `방망이에 제대로 걸렸습니다. 주자가 홈을 밟았습니다.${saved}` });
    case "double": return of(PIT_POOL, "power", "pw_hit", {
      title: "장타 허용", body: `타구가 외야를 갈랐습니다.${b.empty ? " 이 주자가 결국 홈까지 들어왔습니다." : " 주자가 홈을 밟았습니다."}${saved}`,
    });
    default: return of(PIT_POOL, "power", "hr_allow", {
      ...(b.empty ? { title: "솔로 피홈런" } : {}), body: `제대로 맞은 공이 담장을 넘어갔습니다.${saved}`, stat: { hrAllowed: 1, er: b.n + 1, h: 1 },
    });
  }
}

/**
 * 방금 친 타구의 방향으로 말을 옮긴다 (왼쪽이 −, 도).
 * 왼쪽 폴대 옆 109m 홈런에 "가운데 담장을 넘겼습니다"가 붙었다 (실제로 겪음) — 가운데는 118m다.
 */
function toward(t: string, deg: number): string {
  const far = Math.abs(deg), left = deg < 0;
  const gap = far > 28 ? (left ? "왼쪽 선상을" : "오른쪽 선상을") : far < 6 ? "가운데를" : left ? "좌중간을" : "우중간을";
  return t
    .replace("가운데 담장", `${far > 28 ? (left ? "왼쪽" : "오른쪽") : far > 12 ? (left ? "좌중간" : "우중간") : "가운데"} 담장`)
    .replace("우중간을", gap)
    .replace("중전 안타", `${far > 15 ? (left ? "좌" : "우") : "중"}전 안타`)
    .replace("유격수 정면", `${far > 28 ? (left ? "3루수" : "1루수") : left ? "유격수" : "2루수"} 정면`);
}

/** 같은 성공이라도 능력이 높을수록 더 극적인 쪽이 나온다 */
const bigOdds = (s: GameState) => 0.30 + clamp((overall(s.player) - 74) / 30, 0, 1) * 0.35;

/** 이 선택에서 기대할 수 있는 값 — 인지도와 신뢰. 성공 확률만 보면 터졌을 때의 크기를 놓친다 */
export function worthOf(s: GameState, o: ClutchOption): number {
  const pool = (s.player.kind === "HITTER" ? HIT_POOL : PIT_POOL)[o.id] ?? [], big = bigOdds(s);
  const side = (good: boolean) => {
    const list = pool.filter((x) => x.good === good).map((x) => x.fame + x.trust);
    return list.length ? list[0] * big + list[list.length - 1] * (1 - big) : 0;
  };
  return o.odds * side(true) + (1 - o.odds) * side(false);
}

/** 고른 대로 승부한다. `hand`가 있으면 주사위 대신 직접 치른 결말을 쓴다 (`deg`는 그 타구의 방향) */
export function resolveClutch(c: Clutch, optionId: string, s: GameState, rng: RNG, hand?: DuelEnd, deg = 0): ClutchResult {
  if (hand) {
    const hitter = s.player.kind === "HITTER", outcome = duelOutcome(hand, c, hitter, deg);
    return {
      monthIndex: c.monthIndex, monthLabel: c.monthLabel,
      optionId: "duel", optionLabel: hitter ? "직접 친 타석" : "직접 던진 승부",
      pool: [outcome], outcome, success: outcome.good,
    };
  }
  const opt = c.options.find((o) => o.id === optionId) ?? c.options[0];
  const pool = (s.player.kind === "HITTER" ? HIT_POOL : PIT_POOL)[opt.id];
  const good = pool.filter((o) => o.good);
  const bad = pool.filter((o) => !o.good);
  const success = rng.chance(opt.odds);
  const side = success ? good : bad;
  const outcome = side.length === 1
    ? side[0]
    : rng.chance(bigOdds(s)) ? side[0] : side[side.length - 1];
  return {
    monthIndex: c.monthIndex, monthLabel: c.monthLabel,
    optionId: opt.id, optionLabel: opt.label,
    // 나오지 않은 결과까지 흐리게 깔아두므로(DrawReveal) 풀도 같이 맞춘다 —
    // 한쪽만 바꾸면 "끝내기 만루홈런"이 목록에만 남는다
    pool: pool.map((o) => fitOutcome(o, c)),
    outcome: fitOutcome(outcome, c),
    success,
  };
}

/**
 * 주자 수만큼 들어온다 — 화면에 주자 둘이 서 있는데 홈런이 2타점이면 안 된다.
 * 타점은 WAR에 안 들어가고, 자책은 홈런을 맞은 때만 주자를 따른다.
 */
function statOf(o: ClutchOutcome, b: Bases, lastChance = false): ClutchOutcome["stat"] {
  switch (o.id) {
    case "walkoff": case "hr": case "read_hit": return { ...o.stat, rbi: b.n + 1 };
    case "clutch2": case "read_2b": return b.empty ? { ...o.stat, rbi: 0, r: 1 } : { ...o.stat, rbi: b.n };
    case "single": return b.near ? { ...o.stat, rbi: b.near } : { ...o.stat, rbi: 0, r: 1 };
    case "bb_win": return b.loaded ? o.stat : { ...o.stat, rbi: 0, r: 1 };
    // 만루에서는 어떤 볼넷이든 한 점이다
    case "bb": return b.loaded ? { ...o.stat, rbi: 1 } : o.stat;
    case "ground_bb": case "tempo_bb": return b.loaded ? { ...o.stat, er: 1 } : o.stat;
    // 주자가 없으면 "그 뒤로도 맞아 석 점"이다
    case "hr_allow": return b.empty ? o.stat : { ...o.stat, er: b.n + 1 };
    case "tempo_read": return b.n === 1 || lastChance ? { ...o.stat, er: 1 } : o.stat;
    // 한 점이면 경기가 끝나는 자리다 — 잘 막은 결과로 점수를 줄 수는 없다
    case "ground_out": return lastChance ? { ...o.stat, er: 0 } : o.stat;
    default: return o.stat;
  }
}
const RUNS = ["", "한 점", "두 점", "석 점", "만루"];

/** 주자와 아웃에 맞춘 말. 맞출 것이 없으면 null. 기록은 `statOf`가 맞춘다 */
function sceneOutcome(
  o: ClutchOutcome, b: Bases, c: Clutch,
): Partial<Pick<ClutchOutcome, "title" | "body">> | null {
  const lost = c.teamWon === false;
  const won = c.teamWon === true;
  const home = b.n > 1 ? "주자들이" : "주자가";
  /*
   * 연장 초는 **동점에서** 시작한다 — 여기서 치면 앞서가는 것이지 따라붙거나 뒤집는 게 아니다.
   * "동점 적시타"가 뜬 10회초의 전광판이 6-4였다 (실제로 겪음).
   */
  if (/가을야구 연장 \d+회초/.test(c.eyebrow)) {
    const kept = lost ? " 그래도 지켜내지 못했습니다." : "";
    switch (o.id) {
      case "walkoff": return { title: "앞서가는 초대형 홈런", body: `담장을 훌쩍 넘겼습니다. 연장의 침묵이 깨졌습니다.${kept}` };
      case "hr": return { title: "앞서가는 홈런", body: `가운데 담장을 넘겼습니다. 연장의 침묵이 깨졌습니다.${kept}` };
      case "clutch2": return { title: "앞서가는 2루타", body: `우중간을 가르는 타구에 ${home} 홈을 밟았습니다.${kept}` };
      case "single": return { title: "앞서가는 적시타", body: `중전 안타로 주자를 불러들였습니다.${kept}` };
      case "hr_allow": if (lost) return { title: "뼈아픈 피홈런", body: "가운데로 몰린 공이 그대로 넘어갔습니다. 연장의 침묵이 깨졌습니다." };
    }
  }
  switch (o.id) {
    case "walkoff":
      if (b.loaded) return null;
      if (b.empty) return { title: "초대형 솔로 홈런", body: "받아친 타구가 그대로 담장을 넘어갔습니다. 혼자 힘으로 한 점을 만들었습니다." };
      if (lost) return { title: "초대형 추격 홈런", body: "담장을 훌쩍 넘겼습니다. 팀은 끝내 고개를 숙였지만, 이 타구는 남습니다." };
      return c.walkoff
        ? { title: "끝내기 홈런", body: "받아친 타구가 담장을 넘어갔습니다. 더그아웃이 쏟아져 나옵니다." }
        : { title: "승부를 가른 홈런", body: "받아친 타구가 담장을 훌쩍 넘어갔습니다. 더그아웃이 들썩입니다." };
    case "hr":
      // 끝낼 수 있는 자리의 역전 홈런은 곧 끝내기다 — 위 결과와 말만 달리한다
      if (c.walkoff) return b.loaded
        ? { title: "담장을 살짝 넘긴 끝내기 만루홈런", body: "마지막까지 뻗은 타구가 담장을 넘었습니다. 경기가 끝났습니다." }
        : { title: "담장을 살짝 넘긴 끝내기 홈런", body: "마지막까지 뻗은 타구가 담장을 넘었습니다. 경기가 끝났습니다." };
      if (b.loaded) return { title: lost ? "추격의 만루홈런" : "역전 만루홈런", body: "가운데 담장을 넘겼습니다. 주자 셋이 모두 홈을 밟았습니다." };
      if (b.empty) return { title: "솔로 홈런", body: "가운데 담장을 넘겼습니다. 혼자 한 점을 만들었습니다." };
      return null;
    case "read_hit":
      if (b.loaded) return { title: "노림수 적중 · 만루홈런", body: "기다리던 변화구를 놓치지 않았습니다. 넉 점짜리 한 방입니다." };
      if (b.empty) return { title: "노림수 적중 · 홈런", body: "기다리던 변화구가 한가운데로 들어왔습니다. 놓치지 않았습니다." };
      return null;
    case "clutch2":
      if (b.loaded) return null;
      if (b.empty) return { title: "포문을 연 2루타", body: "우중간을 갈랐습니다. 다음 타자의 안타로 홈까지 밟았습니다." };
      return { title: "적시 2루타", body: lost ? "우중간을 갈라 따라붙었습니다. 그래도 모자랐습니다." : `우중간을 가르는 타구에 ${home} 홈을 밟았습니다.` };
    case "single":
      if (!b.empty && !b.near) return { title: "기회를 키운 안타", body: "중전 안타로 주자를 3루까지 보냈습니다. 이 안타가 점수로 이어졌습니다." };
      return b.empty ? { title: "물꼬를 튼 안타", body: "중전 안타로 나갔습니다. 이 출루가 점수가 됐습니다." } : null;
    case "gidp":
      return !b.first || b.twoOut ? { title: "정면으로 간 타구", body: "잘 맞은 타구가 유격수 정면으로 향했습니다." } : null;
    case "bb_win":
      if (b.loaded) return null;
      return lost
        ? { title: "끈질긴 볼넷", body: "끝까지 골라 걸어 나갔습니다. 화려하진 않지만 할 일은 했습니다." }
        : { title: "발판이 된 볼넷", body: "끝까지 골라 걸어 나갔습니다. 이 출루가 점수로 이어졌습니다." };
    case "bb":
      return b.loaded ? { title: "골라낸 밀어내기", body: "승부를 피하는 공에 손대지 않았습니다. 그대로 한 점이 들어왔습니다." } : null;
    case "ground_bb": case "tempo_bb":
      return b.loaded ? { title: "밀어내기 볼넷", body: o.id === "ground_bb" ? "낮게만 던지다 볼넷을 내줬습니다. 한 점을 그냥 내줬습니다." : "힘을 빼려다 손에서 빠졌습니다. 한 점을 그냥 내줬습니다." } : null;
    case "swing_fly":
      // 3루 주자가 있는데 큼직한 뜬공이면 한 점이 들어와야 한다
      return b.third && !b.twoOut ? { title: "얕은 뜬공", body: "타구가 얕았습니다. 3루 주자는 움직이지 못했습니다." } : null;
    case "pw_k":
      return b.empty ? { title: "헛스윙 삼진", body: "마지막 공에 방망이가 따라 나왔습니다." } : null;
    case "hr_allow":
      return b.empty ? { title: "피홈런 뒤 흔들렸다", body: "가운데로 몰린 공이 넘어갔습니다. 그 뒤로도 맞아 석 점을 내줬습니다." }
        : won || c.eyebrow.includes("10점") ? { title: `${RUNS[b.n + 1]} 피홈런`, body: `가운데로 몰린 공이 그대로 넘어갔습니다.${won ? " 타선이 뒤에서 지워줬습니다." : ""}` } : null;
    case "pw_hit":
      return !b.near ? { title: "안타 뒤 실점", body: `빠른 공에 타이밍이 맞았습니다. ${b.empty ? "내보낸" : "앞선"} 주자가 홈을 밟았습니다.` } : null;
    case "tempo_read": {
      if (!won) return null;
      const gave = RUNS[o.stat.er ?? 1];
      return b.near ? { title: "적시타 허용", body: `노림수가 읽혀 ${gave}을 내줬습니다. 타선이 뒤에서 지워줬습니다.` }
        : { title: "안타 뒤 실점", body: `노림수가 읽혀 안타를 맞았고, 그 뒤로 ${gave}을 내줬습니다. 타선이 뒤에서 지워줬습니다.` };
    }
    case "corner_hit":
      return b.empty ? { body: "가운데로 몰린 공을 놓치지 않았습니다. 이 주자가 홈까지 들어왔습니다." } : null;
    case "through":
      return b.empty ? { body: "빗맞은 타구가 하필 빈 곳으로 굴러갔습니다. 이 주자가 홈까지 들어왔습니다." } : null;
    case "bb_allow":
      return b.loaded ? null : { title: "볼넷이 화근이 됐다", body: "끝내 존에 넣지 못했습니다. 이 볼넷이 실점으로 이어졌습니다." };
    case "kk":
      return b.twoOut ? { body: "구석을 찔러 이닝을 끝내고, 다음 이닝 첫 타자까지 돌려세웠습니다." } : null;
    case "dp":
      return !b.first || b.twoOut ? { title: "완벽한 땅볼 유도", body: "낮게 떨어진 공을 건드렸습니다. 내야가 깔끔하게 처리했습니다." } : null;
    case "ground_out":
      return b.third && !b.twoOut ? null
        : { title: "한 점으로 막았다", body: won || !lost ? "점수는 내줬지만 땅볼로 더 큰 불은 막았습니다." : "땅볼로 막아냈지만 한 점이 아팠습니다." };
    default:
      return null;
  }
}

/**
 * 장면이 점수 차를 말하면 결과도 그 차이로 말한다 — 한 점 뒤진 자리의 1타점은 결승타가 아니라 동점타이고,
 * 넉 점 앞선 자리에서 맞은 석 점은 역전이 아니다 (둘 다 실제로 겪음).
 */
function gapOutcome(o: ClutchOutcome, c: Clutch): Partial<Pick<ClutchOutcome, "title" | "body">> | null {
  const text = `${c.eyebrow} ${c.title} ${c.body}`;
  // "동점 주자가 2루에"는 한 점 차라는 말이다
  const said = text.match(/(\d+|한|두) ?점 차/)?.[1] ?? (/동점 주자가 \d루/.test(text) ? "한" : undefined);
  if (!said || c.teamWon === false) return null;
  const gap = said === "한" ? 1 : said === "두" ? 2 : +said, rbi = o.stat.rbi ?? 0, er = o.stat.er ?? 0;
  if (o.id === "single" && rbi && rbi <= gap) return rbi === gap
    ? { title: "동점 적시타", body: "중전 안타로 주자를 불러들여 균형을 맞췄습니다." }
    : { title: "추격의 적시타", body: "중전 안타로 주자를 불러들였습니다. 이제 사정권입니다." };
  if (o.id === "bb_win" && rbi === gap) return { title: "동점 밀어내기", body: "끝까지 골라 동점을 만들었습니다. 다음 타자가 이어받습니다." };
  if (o.id === "hr_allow" && er > 1 && er <= gap) return {
    title: er === gap ? "동점 피홈런" : `${RUNS[er]} 피홈런`, body: `가운데로 몰린 공이 그대로 넘어갔습니다.${er === gap ? " 승부가 원점으로 돌아갔습니다." : " 앞서던 점수가 크게 줄었습니다."}`,
  };
  return null;
}

/** 한 점만 주면 그대로 끝나는 마운드 — 상대의 9회말 */
const suddenDeath = (c: Clutch) => /동점 9회말/.test(c.eyebrow) && !c.walkoff;

/**
 * **동점에서** 준 점수는 역전이 아니라 앞서가는 점수고, 상대의 9회말이면 거기서 경기가 끝난다.
 * 동점 8회에 "역전 피홈런", 9회말 무사 2루에서 점수를 주고 "더 큰 불은 막았습니다"가 떴다 (실제로 겪음).
 */
function tiedOutcome(o: ClutchOutcome, c: Clutch): Partial<Pick<ClutchOutcome, "title" | "body">> | null {
  if (c.teamWon !== undefined || !/동점(?! 주자)|0의 행진|연장/.test(`${c.eyebrow} ${c.title}`)) return null;
  if (suddenDeath(c)) {
    if (o.id === "ground_out") return { title: "주자를 묶은 땅볼", body: "내야가 주자를 눈으로 묶고 아웃을 잡았습니다. 아직 끝나지 않았습니다." };
    if (!o.stat.er) return null;
    return o.stat.hrAllowed ? { title: "끝내기 피홈런", body: "가운데로 몰린 공이 그대로 넘어갔습니다. 경기가 거기서 끝났습니다." }
      : o.stat.h ? { title: "끝내기 안타 허용", body: "타구가 야수 사이로 빠졌고 주자가 홈을 밟았습니다. 경기가 거기서 끝났습니다." }
        : { title: "볼넷이 끝내기가 됐다", body: "끝내 존에 넣지 못했습니다. 이 볼넷이 끝내기 점수로 이어졌습니다." };
  }
  return o.id === "hr_allow" ? { title: "균형을 깬 피홈런", body: "가운데로 몰린 공이 그대로 넘어갔습니다. 팽팽하던 경기가 기울었습니다." } : null;
}

/**
 * 결과 문구를 그 자리에 맞춘다.
 *
 * 승부처의 결과는 주사위로 뽑지만, **경기의 승패는 이미 정해져 있다**.
 * 둘을 따로 두면 "끝내기 만루홈런" 바로 밑에 "패배 3-7"이 찍힌다. (실제로 겪음)
 * 승패를 맞출 때 기록(stat)은 건드리지 않는다. 주자에 따른 점수는 `statOf`가 맞춘다.
 */
function fitOutcome(raw: ClutchOutcome, c: Clutch): ClutchOutcome {
  const b = basesOf(c), o = { ...raw, stat: statOf(raw, b, suddenDeath(c)) }, seen = tiedOutcome(o, c) ?? gapOutcome(o, c) ?? sceneOutcome(o, b, c);
  if (seen) return { ...o, ...seen };
  const alt = c.teamWon === false ? o.inLoss
    : c.teamWon === true ? o.inWin
      : undefined;
  // 경기를 끝낼 수 있는 자리가 아니면 "끝내기"라고 쓰지 않는다
  const fit = alt ?? (c.walkoff ? undefined : o.notWalkoff);
  return fit ? { ...o, title: fit.title, body: fit.body } : o;
}

/** 결과를 그 달 기록에 더한다 */
export function applyClutchToLine(line: StatLine, r: ClutchResult): StatLine {
  const out = { ...line } as StatLine & Record<string, number>;
  for (const [k, v] of Object.entries(r.outcome.stat)) {
    if (typeof out[k] === "number") out[k] += v as number;
  }
  if ((line as HitterLine).pa !== undefined) {
    const h = out as unknown as HitterLine;
    // 타석·타수도 한 번 늘어난다 (볼넷은 타수에 들어가지 않는다)
    h.pa += 1;
    if (!r.outcome.stat.bb) h.ab += 1;
    h.avg = h.ab ? Math.round((h.h / h.ab) * 1000) / 1000 : 0;
    const tb = h.h + h.b2 + h.b3 * 2 + h.hr * 3;
    h.slg = h.ab ? Math.round((tb / h.ab) * 1000) / 1000 : 0;
    h.obp = h.pa ? Math.round(((h.h + h.bb + h.hbp) / h.pa) * 1000) / 1000 : 0;
    h.ops = Math.round((h.obp + h.slg) * 1000) / 1000;
  } else {
    const p = out as unknown as PitcherLine;
    p.ip = thirds(p.ip + 1 / 3);
    // 자책은 내보낸 주자 수를 넘지 못한다 — "역전 피홈런(3자책)"이 한 경기짜리
    // 줄에 얹히면 주자 없이 3점을 준 기록이 된다 (sim.ts와 같은 규칙)
    p.er = Math.min(p.er, p.h + p.bb);
    p.era = p.ip ? Math.round(((p.er * 9) / p.ip) * 100) / 100 : 0;
    p.whip = p.ip ? Math.round(((p.h + p.bb) / p.ip) * 100) / 100 : 0;
    p.k9 = p.ip ? Math.round(((p.so / p.ip) * 9) * 100) / 100 : 0;
  }
  return out;
}
