# 로그인과 선수 보관함 켜기

카카오 · 네이버로 로그인하면 선수가 DB에 보관되고 다른 기기에서 이어진다. **로그인은 선택이고, 안 해도 게임은 똑같다.**
환경 변수 둘을 넣기 전에는 화면에 아무것도 나오지 않는다. 조사는 2026년 12월 30일 기준이다.

## 켜는 순서

### 1. Supabase에서 DB를 만든다

1. [supabase.com](https://supabase.com)에 가입하고 새 프로젝트를 만든다. 지역은 **Northeast Asia (Seoul)**. 나중에 못 바꾼다.
   `Auto`로 두면 엉뚱한 곳(아일랜드)에 만들어졌다. 만든 뒤 첫 화면에서 지역을 꼭 본다
2. 왼쪽 **SQL Editor**에서 `supabase/migrations/20261230000000_saves.sql`의 내용을 통째로 붙여 넣고 실행한다. 한 번만 한다
3. **Settings > API Keys**에서 `sb_publishable_`로 시작하는 공개 열쇠를, **Connect**에서 프로젝트 주소(`https://xxxx.supabase.co`)를 적어 둔다

`sb_secret_`으로 시작하는 비밀 열쇠는 **어디에도 넣지 않는다.** 화면에 실리면 누구나 모든 기록을 보고 지울 수 있다.

### 2. 카카오와 네이버에 앱을 등록한다

돌아올 주소는 둘 다 같다: `https://xxxx.supabase.co/auth/v1/callback`

**카카오** ([developers.kakao.com](https://developers.kakao.com))

1. 앱을 만든다. 이름 · 회사명 · 카테고리가 필요하다
2. **카카오 로그인 > 사용 설정**을 ON
3. **카카오 로그인 > OpenID Connect**를 ON. 안 켜면 로그인이 실패한다
4. **앱 > 플랫폼 키 > REST API 키 > 수정**에서 카카오 로그인 리다이렉트 URI에 위 주소를 넣는다
5. 같은 화면의 **REST API 키**와 **클라이언트 시크릿**을 적어 둔다
6. 동의항목은 건드리지 않는다. 회원번호만 쓴다

**네이버** ([developers.naver.com](https://developers.naver.com))

1. 애플리케이션을 등록하고 사용 API에서 **네이버 로그인**을 고른다. 이름 · 이메일 같은 권한은 고르지 않는다
2. 환경은 PC 웹. 서비스 URL에 게임 주소, Callback URL에 위 주소를 넣는다
3. **Client ID**와 **Client Secret**을 적어 둔다
4. "개발 중"에는 등록한 아이디만 로그인된다. 다 되면 **검수를 신청한다**
5. 네이버 단추는 `NEXT_PUBLIC_NAVER_LOGIN=1`을 넣어야 나온다. 검수를 통과한 뒤에 켠다. 그전에는 카카오만 보인다

### 3. Supabase에 둘을 등록한다

**Authentication > Providers > New Provider > Auto-discovery (OIDC)**로 두 번 한다. Supabase에 들어 있는 Kakao 항목은 쓰지 않는다.
그쪽은 이메일을 늘 요구해서 비즈 앱이 아니면 막힌다.

| 칸 | 카카오 | 네이버 |
|---|---|---|
| 식별자 | `custom:kakao` | `custom:naver` |
| Issuer URL | `https://kauth.kakao.com` | `https://nid.naver.com` |
| Client ID | REST API 키 | Client ID |
| Client Secret | 클라이언트 시크릿 | Client Secret |
| 범위(scopes) | `openid` | `openid` |
| Allow users without email | **켬** | **켬** |

이메일을 받지 않으므로 마지막 칸(**Allow users without email**)을 안 켜면 가입이 안 된다. Discovery URL은 비워 둔다.

같은 화면의 **Email은 끈다.** 새 프로젝트에는 켜져 있어, 공개 열쇠만 있으면 누구나 메일 주소로 가입할 수 있다.
화면에 없는 길이고, 처리방침은 이메일을 받지 않는다고 적었다. **Allow new users to sign up**은 끄지 않는다. 카카오 가입까지 막힌다.

이어서 **Authentication > URL Configuration**에 넣는다.

- Site URL: 게임 주소
- Redirect URLs: `https://게임주소/more/`와 `http://localhost:3000/more/`

### 4. 내 PC에서 먼저 켜 본다

`.env.local`에 넣고 `npm run dev`로 연다. 이 파일은 커밋되지 않는다.

```
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_KEY=sb_publishable_...
```

볼 것: 더보기에서 카카오 · 네이버로 각각 로그인 → 다른 브라우저에서 같은 계정으로 로그인하면 선수가 내려오는지 →
로그아웃해도 선수가 남는지 → 계정 삭제 뒤 Supabase의 **Authentication > Users**에서 사라지는지.

### 5. 사이트에서 켠다

1. `src/app/privacy/page.tsx`의 `SINCE`를 켜는 날로 고치고, `CONTACT`에 문의 메일을 넣는다. 공개되므로 게임 전용 메일을 새로 만든다
2. 호스팅(Vercel이나 Cloudflare)의 환경 변수에 위 두 줄을 넣고 다시 배포한다
3. 휴대폰에서 한 번 더 본다. 카카오톡 안에서 연 화면에서도

### 6. 멈추지 않게 깨워 둔다

무료 플랜은 일주일 동안 DB를 거의 안 쓰면 멈춘다. 공식 안내는 **하루 몇 번**씩 일주일이면 충분하다고 한다. 한 주에 한 번으로는 모자랄 수 있어
`.github/workflows/db-awake.yml`이 30분마다 돌며 한 번에 세 번씩 DB를 부른다. 서버 없이 GitHub가 대신 돌린다.
GitHub 예약은 늦거나 통째로 빠진다. 두 시간마다 걸었더니 12시간 동안 일곱 번 중 **한 번만** 돌았다. 그래서 하루에 한 번만 돌아도 세 번은 부르게 했다.

1. 이 파일이 GitHub의 `main`에 올라가 있어야 한다
2. 파일 안의 `URL`과 `KEY`가 부르는 DB다. 둘 다 게임 화면에 실려 나가는 공개 값이라 그대로 적었다. **비밀 열쇠(`sb_secret_`)는 적지 않는다.**
   Supabase 프로젝트를 새로 만들거나 열쇠를 바꾸면 여기도 고친다
3. 이 파일을 고쳐 올리면 그 자리에서 한 번 돈다. **Actions > DB 깨워 두기**에서 초록색인지 본다

DB가 멈추거나 대답이 없으면 실패로 남고 GitHub가 메일을 보낸다(알림을 꺼 두지 않았다면). 공개 저장소는 **60일 동안 커밋이 없으면** GitHub가
이 예약을 끈다. 그때는 Actions에서 다시 켠다.

끄려면 두 줄을 지우고 다시 배포한다. 선수는 기기에 그대로 있다.

## 회원과 비회원 사이

| 상황 | 어떻게 되나 |
|---|---|
| 비회원으로 하다가 로그인 | 기기의 선수가 올라가고 보관함의 선수가 내려와 **합쳐진다** |
| 로그아웃 | 선수가 기기에 남고 비회원으로 이어진다. 인터넷이 끊겨 있어도 된다. 다시 로그인할 때 카카오가 계정을 새로 입력받는다 |
| 계정 삭제 | 보관함만 지우고 기기의 선수는 남는다 |
| 다른 기기에서 계정을 지움 | 다음에 올릴 때 "이 계정은 지워져 로그아웃했습니다"라고 알리고 나간다. 선수는 남고, 다시 로그인하면 전부 새로 올라간다 |
| 다른 계정으로 로그인 | 기기의 선수를 이 계정에도 올릴지 **먼저 묻는다.** 싫다고 하면 로그인하지 않는다 |
| 두 기기에서 같은 선수를 따로 키움 | **둘 다 남긴다.** 하나를 고르게 하거나 덮어쓰지 않는다 |
| 선수를 지움 | 보관함과 다른 기기에서도 지워진다 |
| 로그인이 풀림 · 서버가 꺼짐 | 게임은 그대로 돌고, 다시 이어지면 올린다 |
| 카카오와 네이버로 따로 로그인 | 보관함이 **따로다.** 지난번에 무엇으로 들어왔는지 알려 준다 |

맞추는 규칙은 `src/lib/cloudsync.ts`에 있고 `npx tsx scripts/cloud.ts`가 지킨다. 한도는 선수 60명, 선수 하나에 1MB다.

## 무료로 쓰는 동안

- **일주일 동안 쓰는 사람이 거의 없으면 멈춘다.** 위의 6번이 막아 주지만 보장은 아니다. 막아 준다고 약속하는 것은 유료 플랜뿐이다.
  멈추기 일주일쯤 전에 메일이 온다. 멈춰도 게임은 되고, 1년 안에는 대시보드에서 다시 켤 수 있다
- DB 500MB. 은퇴까지 간 선수 하나가 약 56KB라 **9,000명 안팎**의 선수가 들어간다. 한 달 전송은 5GB다
- 백업을 내려받을 수 없다. 기기에 있는 선수가 사실상의 사본이다
- 넘치거나 멈춤을 없애려면 월 25달러 플랜이다

## 나중에 앱으로 낼 때

DB와 로그인은 그대로 쓴다. 더할 것은 넷이다.

1. 로그인하고 돌아오는 주소. `cloud.ts`의 `BACK_PATH` 한 곳을 앱 주소로 바꾸고 Supabase에도 등록한다
2. 앱스토어는 다른 회사 로그인만 두는 앱에 **Apple 로그인 같은 선택지**를 함께 요구한다. 무료 플랜의 등록 칸 셋 가운데 하나가 남아 있다
3. 계정 삭제. 앱스토어는 앱 안에서, 구글 플레이는 앱 안과 **웹 주소**에서 둘 다 요구한다. 앱 안의 것은 이미 있다
4. 앱의 저장 공간은 웹과 따로다. 로그인하면 이어진다

토스 앱에는 넣지 않았다. 토스 안에서 카카오 · 네이버 로그인이 허용되는지 확인하지 못했다.

## 확인한 것과 못 한 것

- 확인: 가짜 로그인 서버로 위 표의 상황을 화면에서, DB 규칙을 임시 Postgres에서
- 확인: 진짜 Supabase(서울)와 카카오로 가입하고 선수 둘이 올라가는 것까지, 내 PC에서. 저장된 개인정보는 회원번호뿐이었다
- 확인: 로그아웃한 뒤 다시 로그인하면 카카오가 계정을 묻는 것, 실제 사이트에서 로그인, DB 깨우기의 첫 실행
- 확인(12월 31일): 로그인하지 않으면 실제 DB의 선수와 도감이 읽히지 않는 것, 휴대폰 브라우저로 알려도 카카오 로그인 화면까지 오류 없이 가는 것
- 확인(12월 31일, 흉내): 한 기기에서 계정을 지워도 다른 기기의 선수가 남는 것 (`scripts/cloud.ts`)
- 확인(12월 31일): 실제 사이트에서 **휴대폰으로 로그인해 PC의 선수가 내려오는 것**, 이메일 가입이 닫힌 것
- 확인(12월 31일, 가짜 서버): 다른 기기에서 계정을 지웠을 때의 안내와 다시 가입했을 때 전부 올라가는 것
- **못 함: 네이버, 진짜 DB에서 계정 삭제, 카카오톡 안에서 연 화면, 다른 사람의 카카오 계정**
- 네이버 화면 순서는 공식 문서를 열지 못해 검색 결과로 적었다. 이름이 조금 다를 수 있다
- 카카오가 비즈 앱이 아니어도 일반인 로그인을 열어 주는지는 문서에서 문장으로 찾지 못했다. 4번 때 **내 것이 아닌 카카오 계정**으로도 해 본다

## 근거

- Supabase: [직접 등록하는 로그인](https://supabase.com/docs/guides/auth/custom-oauth-providers) · [돌아올 주소](https://supabase.com/docs/guides/auth/redirect-urls) · [열쇠](https://supabase.com/docs/guides/getting-started/api-keys) · [지역](https://supabase.com/docs/guides/platform/regions) · [요금](https://supabase.com/pricing) · [일주일 멈춤](https://supabase.com/docs/guides/platform/free-project-pausing)
- 카카오: [로그인 설정](https://developers.kakao.com/docs/ko/kakaologin/prerequisite) · [앱 설정](https://developers.kakao.com/docs/ko/app-setting/app)
- GitHub: [예약 실행](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) · [요금](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
- Apple: [심사 지침 4.8 · 5.1.1](https://developer.apple.com/app-store/review/guidelines/) · Google: [계정 삭제](https://support.google.com/googleplay/android-developer/answer/13327111)
