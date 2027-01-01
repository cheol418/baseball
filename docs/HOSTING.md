# 어디에 올릴까 · 옮기는 순서

조사는 2026년 12월 30일 기준이다.

## 결론

| 무엇 | 어디 | 비용 |
|---|---|---|
| 화면(게임) | **Cloudflare Workers** (정적 파일만) | 무료 |
| 로그인 · DB | **Supabase 무료 플랜**, 서울 | 무료 ([CLOUD.md](CLOUD.md)) |
| 주소 | 내 도메인 하나 | 해마다 도메인 값 |

- **Vercel 무료 플랜은 광고를 붙이기 전에 떠난다.** 약관이 개인 · 비상업 용도로만 쓰라고 한다. 유료는 월 20달러다
- Cloudflare 약관에서는 광고나 상업적 이용을 막는 조항을 찾지 못했다. 된다고 적은 문장도 없다.
  2027년 1월 15일에 바뀌는 약관은 읽지 못했으니 가입할 때 한 번 본다
- 정적 파일 요청은 무료이고 횟수 제한이 없다. 빌드는 한 달 3,000분, 한 번에 20분까지다
- 화면과 DB가 따로라서 한쪽만 옮길 수 있다. 앱도 같은 DB를 그대로 쓴다

Cloudflare에는 Pages도 있지만 새 프로젝트는 Workers를 쓰라고 공식 문서가 권한다. 저장소의 `wrangler.jsonc`가 그 설정이다.

## 기록은 주소를 따라가지 않는다

선수는 브라우저에 **주소마다 따로** 저장된다. 주소가 바뀌면 키우던 선수가 안 보인다. 그래서 이렇게 한다.

- 주소는 **한 번만** 바꾼다. 도메인을 먼저 사고, 임시 주소(`*.workers.dev`)는 사람들에게 알리지 않는다
- 옛 주소는 끄지 않는다. 안내 창을 띄워 로그인하거나 파일로 내보내게 한다
- 옛 주소를 새 주소로 **자동으로 넘기지 않는다.** 넘기면 기록을 챙길 길이 없어진다

## 순서

### 1. 로그인을 먼저 켠다

[CLOUD.md](CLOUD.md)대로 지금 주소에서 켠다. 이사할 때 기록을 옮기는 가장 쉬운 길이 로그인이다.
로그인 없이 이사해도 된다. 그때는 파일로 내보내는 길만 안내된다.

### 2. 도메인을 산다

주소는 **`9mal2out.com`**으로 정했다(2027년 1월 1일). 아래의 `내도메인`은 전부 이것이다.

Cloudflare에서 사면 네임서버를 바꿀 일이 없다. 대시보드의 **Register domains**에서 검색해 산다.
자동 갱신은 켜진 채로 둔다. 산 뒤에 오는 **등록자 메일 확인**을 하지 않으면 도메인이 멈춘다.
다른 곳에서 샀다면 Cloudflare에 도메인을 추가하고, 산 곳에서 네임서버를 Cloudflare가 알려 준 두 개로 바꾼다.

### 3. Cloudflare에 올린다

고친 것이 GitHub의 `main`에 올라가 있어야 한다.

1. Cloudflare 대시보드 > **Workers & Pages** > **Create application** > **GitHub** > 이 저장소
2. 이름은 `baseball`. `wrangler.jsonc`의 `name`과 다르면 빌드가 실패한다
3. **Settings > Build**에서

   | 칸 | 값 |
   |---|---|
   | Build command | `npm run build` |
   | Deploy command | `npx wrangler deploy` (기본값) |

4. **Settings > Build > Build variables and secrets**에 넣는다. 그냥 Variables가 아니라 **Build** 쪽이다

   | 이름 | 값 |
   |---|---|
   | `NEXT_PUBLIC_HOST` | `cloudflare` |
   | `NEXT_PUBLIC_SITE` | `https://내도메인` |
   | `NEXT_PUBLIC_SUPABASE_URL` | Vercel에 넣은 것과 같은 값 (로그인을 켰을 때) |
   | `NEXT_PUBLIC_SUPABASE_KEY` | 〃 |

   값을 바꾸면 다시 배포해야 반영된다. 화면을 만들 때 글자로 박히기 때문이다
5. 배포한 뒤 `baseball.<내 계정>.workers.dev`에서 게임이 도는지 본다. 사진 · 소리 · `/ads.txt` · 없는 주소(404)까지

### 4. 도메인을 붙인다

1. 그 Worker의 **Settings > Domains & Routes > Add > Custom Domain**에 도메인을 넣는다
2. Supabase의 **URL Configuration**에 `https://내도메인/more/`를 더한다 ([CLOUD.md](CLOUD.md) 3번)
3. 네이버 개발자센터의 서비스 URL도 새 주소로 바꾼다. Callback URL은 Supabase 주소라 그대로다
4. 새 주소에서 로그인해 선수가 내려오는지 본다
5. `wrangler.jsonc`에 `"workers_dev": false`를 넣어 임시 주소를 끈다. 거기서 시작하는 사람이 생기면 기록이 또 갈린다

### 5. 옛 주소에 안내를 띄운다

Vercel의 환경 변수에 둘을 더하고 다시 배포한다.

| 이름 | 값 |
|---|---|
| `NEXT_PUBLIC_MOVED_TO` | `https://내도메인` |
| `NEXT_PUBLIC_SITE` | `https://내도메인` |

첫 화면에 이사 안내가 뜬다. 옛 주소에는 광고를 켜지 않는다(Vercel 약관).
오래 둘수록 좋다. 옛 주소를 끄면 거기 남은 기록은 되살릴 수 없다.

### 6. 방문 통계 (선택)

1. Cloudflare의 **Web Analytics > Add a site**에 도메인을 넣고, **Manage site**에서 자동 설치 말고 **JS Snippet installation**을 고른다.
   자동 설치까지 켜면 두 번 센다
2. 스니펫의 `token` 값을 `NEXT_PUBLIC_CF_BEACON`에 넣고 다시 배포한다. 개인정보처리방침의 방문 통계 칸도 함께 나온다

### 7. 광고

새 주소가 자리를 잡은 뒤 [ADS.md](ADS.md)대로 켠다.

## 되돌리기

도메인을 붙이기 전이면 Vercel이 그대로 살아 있으니 할 일이 없다. 붙인 뒤에는 Vercel의 `NEXT_PUBLIC_MOVED_TO`를 비우고
다시 배포하면 옛 주소가 예전처럼 돈다. 그사이 새 주소에서 만든 선수는 로그인했거나 파일로 내보낸 사람만 가져온다.

## 확인한 것과 못 한 것

- 확인: Cloudflare용 빌드, 설정 파일 검사(`wrangler deploy --dry-run`), 이사 안내 화면
- 확인(12월 31일): Cloudflare 실행기(`wrangler dev`)로 로컬에서. 파일 468개가 전부 그대로 나오고, 없는 주소는 404,
  옛 주소(`/play/<id>`)는 새 주소로 넘어간다. 화면 열 곳과 로그인(가짜 서버)에서 오류가 없었다
- **못 함: 실제로 올려 보지 않았다.** 내 도메인 연결과 진짜 로그인은 3번의 5와 4번에서 본다

## 근거

- Vercel: [약관 4조](https://vercel.com/legal/terms)
- Cloudflare: [빌드 설정](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) · [빌드 한도](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/) · [정적 파일 요금](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) · [도메인](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) · [통계](https://developers.cloudflare.com/web-analytics/get-started/) · [Pages 대신 Workers](https://developers.cloudflare.com/pages/get-started/git-integration/)
