# 광고로 수익 내기

조사는 2026년 12월 30일 기준이다. 단가는 개발자들이 공개 글에 적은 값이라 **어림잡는 데만** 쓴다.

## 광고가 뜨는 자리

| 자리 | 형식 | 언제 | 코드 |
|---|---|---|---|
| 후보 다시 뽑기 | 보상형 | 무료 1회 뒤, 누른 사람에게만 | `useRewardedAd("reroll")` |
| 시즌 사이 | 전면 | 해가 바뀔 때. 프로 3시즌부터, 2시즌과 3분이 **둘 다** 지나야 | `lib/adbreak.ts` |
| 새 인생 시작 | 전면 | 은퇴 화면에서 넘어갈 때. 같은 간격을 지킨다 | `lib/adbreak.ts` |

중계 · 승부처 · 결과 화면에는 넣지 않는다. 한 커리어(17시즌)에 빠른 진행만 쓰면 0번, 섞어 쓰면 5번, 전부 직접 하면 8번이다
(`npx tsx scripts/adbreak.ts`). 간격은 `adbreak.ts`의 상수 셋으로 바꾼다.

광고가 없거나 실패하거나 늦어도 게임은 기다리지 않는다. 저장하고 화면을 넘긴 다음에 그 위에 띄운다.

### 얼마나 되나 (어림)

앱인토스 개발자 글의 단가: 보상형 약 2,300원 · 전면 약 1,600원(노출 1,000번당), 보상형을 보는 사람 5~9%.

| | 플레이어 1,000명당 |
|---|---|
| 다시 뽑기만 있을 때 | 보상형 50~90번 → **약 115~207원** |
| 시즌 사이를 더하면 (한 사람 평균 2번으로 가정) | 전면 2,000번 → **약 3,200원 추가** |

"평균 2번"은 가정이다. 몇 시즌까지 하고 나가는지는 아직 재지 않았다. 단가는 2026년 9월 말부터 떨어졌다는 글이 많다.
이 단가로 월 10만 원이면 한 달에 3만 명쯤이 필요하다 — **광고 자리보다 사람을 모으는 일이 먼저다.**

## 웹에서 켜기 (애드센스)

1. **내 도메인을 산다.** 비교한 웹게임 가운데 광고를 준비한 셋(slbcareer.com · chanstool.com · my-baseball-life.com)은 모두 자기 도메인이다.
   `*.vercel.app`이 심사에서 되는지는 구글 문서에 적혀 있지 않다. Vercel 무료 플랜은 비상업용이라 광고를 켜기 전에 옮긴다. 순서는 [HOSTING.md](HOSTING.md)
2. **문의 메일을 정한다.** `src/app/privacy/page.tsx`의 `CONTACT`. 공개되므로 회사 · 개인 메일은 넣지 않는다
3. 애드센스에 가입하고 호스팅(Cloudflare) 환경 변수에 게시자 ID를 넣는다. 이것만으로는 광고가 안 뜨고 사이트 확인 태그와 `/ads.txt`만 나간다

   ```
   NEXT_PUBLIC_ADSENSE=ca-pub-숫자
   ```

4. 사이트 승인을 받은 뒤 **H5 Games Ads**를 따로 신청한다. 신청제이고 승인이 보장되지 않는다
5. 승인되면 개인정보처리방침의 `SINCE`를 그날로 고치고 켠다

   ```
   NEXT_PUBLIC_ADS=web
   ```

애드센스 콘솔의 **자동 광고는 끈다** — 켜 두면 구글이 승부처 단추 옆에도 배너를 끼워 넣는다.
켜면 다시 뽑기가 "무료 1회 뒤 광고"로 바뀐다. 지금 웹은 제한이 없다.

## 토스에서 켜기

순서는 `docs/TOSS.md`에 있다. 전면 광고 그룹을 만들면 `.env.local`에 한 줄을 더한다. 비워 두면 그 자리만 빠진다.

```
NEXT_PUBLIC_AD_BREAK=콘솔에서 받은 전면 광고 그룹 ID
```

## 확인하기

```bash
npm run dev:ads       # 가짜 광고 — 언제 뜨고 무엇을 주는지
npm run dev:ads:web   # 구글의 테스트 광고 — 스크립트가 붙는지
```

진짜 광고를 직접 눌러 보지 않는다. 계정이 막힌다.

## 근거

- 앱인토스 단가: [보상형 · 전면](https://techchat-apps-in-toss.toss.im/t/ecpm-2-000/2841) · [시청률](https://techchat-apps-in-toss.toss.im/t/ecpm/3926) · [배너 급락](https://techchat-apps-in-toss.toss.im/t/9-30-ecpm/4899)
- 토스 규정: [인앱 광고](https://developers-apps-in-toss.toss.im/ads/intro.html)
- 구글: [H5 Games Ads 신청](https://support.google.com/adsense/answer/1705831?hl=en) · [규칙](https://support.google.com/adsense/answer/9959170?hl=en) · [API](https://developers.google.com/ad-placement/apis)
