import type { Metadata } from "next";
import { Block, Doc } from "@/components/guide";
import { AD_MODE } from "@/lib/ads";
import { BEACON, CLOUD, NAVER, ON_CLOUDFLARE } from "@/lib/host";

export const metadata: Metadata = {
  title: "개인정보처리방침 — 야구는 9회말 2아웃부터",
  description: "야구는 9회말 2아웃부터가 다루는 정보와 저장 위치, 삭제 방법을 안내합니다.",
};

/**
 * 문의를 받을 메일. **비어 있으면 문의 칸이 통째로 안 나온다** — 없는 주소를 적느니 안 적는다.
 * 공개되는 주소이므로 회사·개인 메일을 넣지 않는다. 광고 심사를 넣기 전에 채운다.
 */
const CONTACT = "";

/** 광고를 켠 빌드에서는 방침도 함께 바뀐다 — 켜는 날 `SINCE`를 그날로 고친다 */
const ADS_ON = AD_MODE === "web";

/** 내용을 고치면 날짜도 고친다 */
const SINCE = "2026년 12월 30일";

const link = "font-bold text-[var(--brand-2)] underline underline-offset-2";

export default function PrivacyPage() {
  return (
    <Doc title="개인정보처리방침" back="/more/">
      <p className="text-[14px] font-bold leading-relaxed">
        {CLOUD
          ? `로그인하지 않아도 할 수 있는 게임입니다. 로그인하면 ${NAVER ? "카카오나 네이버" : "카카오"}의 회원번호와 게임 기록만 보관하며, 이름, 연락처, 이메일은 받지 않습니다.`
          : "회원가입이 없는 게임입니다. 운영자는 이름, 연락처, 이메일 같은 개인정보를 받지 않으며, 게임 기록은 쓰시는 브라우저에만 저장됩니다."}
      </p>

      <Block title="브라우저에 저장하는 것">
        <p>게임을 이어서 하실 수 있도록 아래 정보를 브라우저의 저장 공간(localStorage, sessionStorage)에 둡니다. {CLOUD ? "로그인하지 않으면 밖으로 보내지 않습니다." : "운영자의 서버로 보내지 않습니다."}</p>
        <ul className="card list-disc space-y-1 py-3 pl-8 pr-4 text-[12.5px]">
          <li>만든 선수의 이름과 학교, 능력치, 시즌 기록, 저장한 시각</li>
          <li>도감에서 채운 칸, 홈런 더비 기록, 진행 중인 승부</li>
          <li>소리 크기 같은 설정과 안내를 본 여부</li>
          {CLOUD && <li>로그인했다면 로그인 상태를 유지하는 값</li>}
        </ul>
        <p>선수 이름에는 실명이나 연락처를 적지 않으시길 권합니다. 성적표 이미지나 백업 파일을 남에게 보내면 선수 이름도 함께 전달됩니다.</p>
      </Block>

      {CLOUD && (
        <Block title="로그인하면 보관하는 것">
          <p>로그인은 선택입니다. 로그인하면 다른 기기에서 이어서 하실 수 있도록 아래 정보를 보관합니다.</p>
          <ul className="card list-disc space-y-1 py-3 pl-8 pr-4 text-[12.5px]">
            <li>항목: {NAVER ? "카카오나 네이버가" : "카카오가"} 이 게임에 주는 회원번호, 가입하고 로그인한 시각, 접속 IP 주소와 브라우저 종류, 선수와 도감, 홈런 더비 기록</li>
            <li>목적: 본인 확인과 기록 보관, 기기 사이의 이어 하기</li>
            <li>기간: 계정을 삭제할 때까지. 삭제하면 바로 지우며, 백업에 남은 사본은 백업 주기가 지나면 사라집니다.</li>
          </ul>
          <p>이름, 이메일, 전화번호, 프로필 사진은 요청하지 않습니다. 동의하지 않으셔도 로그인 없이 게임을 하실 수 있습니다. 만 14세 미만은 로그인할 수 없습니다.</p>
          <p>보관은 Supabase, Inc.에 맡기며 데이터베이스는 대한민국(서울)에 있습니다. <a className={link} href="https://supabase.com/privacy" target="_blank" rel="noreferrer">Supabase 개인정보처리방침</a></p>
          <p>보관한 정보를 보거나 지우려면 더보기의 선수 보관함에서 로그인한 뒤 <b>계정 삭제</b>를 누르세요. {NAVER ? "카카오와 네이버 쪽의 연결은 각 서비스" : "카카오 쪽의 연결은 카카오계정"}의 연결된 서비스 관리에서 끊을 수 있습니다.</p>
        </Block>
      )}

      <Block title="지우는 방법">
        <p>선수단 화면에서 선수를 한 명씩 삭제할 수 있습니다. 전부 지우려면 브라우저 설정에서 이 사이트의 데이터를 삭제하시면 됩니다. 지운 기록은 운영자도 되살릴 수 없으니, 필요하면 더보기의 기록 옮기기에서 먼저 내보내 두세요.</p>
      </Block>

      {ON_CLOUDFLARE ? (
        <>
          <Block title="접속할 때 처리되는 정보">
            <p>이 사이트는 미국 Cloudflare, Inc.의 서버로 제공됩니다. 화면을 보내고 공격을 막는 과정에서 IP 주소, 브라우저 종류, 접속 시각, 요청한 주소가 Cloudflare의 시스템에서 처리될 수 있습니다. 운영자는 이 정보로 이용자가 누구인지 알아내려 하지 않습니다.</p>
            <p><a className={link} href="https://www.cloudflare.com/privacypolicy/" target="_blank" rel="noreferrer">Cloudflare 개인정보처리방침</a></p>
          </Block>

          {BEACON && (
            <Block title="방문 통계">
              <p>몇 분이 오시고 어떤 화면을 보시는지 알기 위해 Cloudflare Web Analytics를 씁니다. 본 화면의 주소, 들어오기 전에 있던 사이트, 국가, 기기와 브라우저 종류, 화면이 뜨는 데 걸린 시간을 모으며, 운영자는 합계만 봅니다. 선수 이름과 게임 기록은 보내지 않습니다.</p>
              <p><a className={link} href="https://developers.cloudflare.com/web-analytics/about/" target="_blank" rel="noreferrer">Cloudflare Web Analytics가 정보를 다루는 방식</a></p>
            </Block>
          )}
        </>
      ) : (
        <>
          <Block title="접속할 때 처리되는 정보">
            <p>이 사이트는 미국 Vercel Inc.의 서버로 제공됩니다. 화면을 보내고 공격을 막는 과정에서 IP 주소, 브라우저 종류, 접속 시각, 요청한 주소가 Vercel의 시스템에서 처리될 수 있습니다. 운영자는 이 정보로 이용자가 누구인지 알아내려 하지 않습니다.</p>
            <p><a className={link} href="https://vercel.com/legal/privacy-policy" target="_blank" rel="noreferrer">Vercel 개인정보처리방침</a></p>
          </Block>

          <Block title="방문 통계">
            <p>몇 분이 오시고 어떤 화면을 보시는지 알기 위해 Vercel Web Analytics를 씁니다. 아래 정보를 모으며, 운영자는 합계만 봅니다.</p>
            <ul className="card list-disc space-y-1 py-3 pl-8 pr-4 text-[12.5px]">
              <li>본 화면의 주소와 시각, 들어오기 전에 있던 사이트</li>
              <li>국가와 도시 같은 대략적인 지역</li>
              <li>기기 종류, 운영체제, 브라우저</li>
            </ul>
            <p>제3자 쿠키를 쓰지 않고, 방문자를 구분하는 값은 24시간이 지나면 버려집니다. 선수 이름과 게임 기록은 보내지 않습니다.</p>
            <p><a className={link} href="https://vercel.com/docs/analytics/privacy-policy" target="_blank" rel="noreferrer">Vercel Web Analytics가 정보를 다루는 방식</a></p>
          </Block>
        </>
      )}

      <Block title="쿠키와 광고">
        {ADS_ON ? (
          <p>운영비를 마련하려고 Google 애드센스 광고를 싣습니다. 운영자가 직접 만드는 쿠키는 없습니다.</p>
        ) : (
          <>
            <p>지금은 광고가 없고, 운영자가 쿠키를 만들지 않습니다.</p>
            <p>앞으로 운영비를 마련하려고 Google 애드센스 광고를 실을 수 있습니다. 광고를 시작하면 이렇게 달라집니다.</p>
          </>
        )}
        <ul className="card list-disc space-y-1 py-3 pl-8 pr-4 text-[12.5px]">
          <li>Google을 비롯한 광고 사업자가 쿠키를 사용해, 이 사이트나 다른 사이트를 방문한 기록을 바탕으로 광고를 보여줄 수 있습니다.</li>
          <li><a className={link} href="https://adssettings.google.com" target="_blank" rel="noreferrer">Google 광고 설정</a>에서 맞춤 광고를 끌 수 있습니다.</li>
          <li><a className={link} href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noreferrer">Google이 파트너 사이트의 정보를 쓰는 방식</a>에서 자세한 내용을 볼 수 있습니다.</li>
        </ul>
        {!ADS_ON && <p>광고를 시작할 때 이 방침을 먼저 고치고 시행일을 바꿔 적겠습니다.</p>}
      </Block>

      <Block title="제3자 제공과 어린이">
        <p>운영자는 이용자의 이름이나 연락처를 모으지 않으며, {CLOUD ? "보관한 기록과 방문 통계를" : "방문 통계를"} 팔거나 다른 곳에 넘기지 않습니다. 만 14세 미만 어린이에게도 개인정보를 요구하지 않습니다.</p>
      </Block>

      {CONTACT && (
        <Block title="문의">
          <p>개인정보에 관한 문의는 <a className={link} href={`mailto:${CONTACT}`}>{CONTACT}</a>로 보내 주세요.</p>
        </Block>
      )}

      <p className="text-[12px] text-[var(--ink-3)]">시행일 {SINCE}</p>
    </Doc>
  );
}
