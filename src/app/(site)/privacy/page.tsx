import type { Metadata } from "next";

import { siteConfig } from "@/config/site";
import { routes } from "@/lib/routes";

export const metadata: Metadata = {
  title: "개인정보처리방침",
  description: `${siteConfig.name} 개인정보처리방침`,
  alternates: { canonical: routes.privacy },
};

export default function PrivacyPage() {
  return (
    <div className="page-shell page-shell--detail">
      <article className="mx-auto max-w-[var(--content-width)]">
        <header className="border-b border-border pb-6">
          <h1 className="page-title">개인정보처리방침</h1>
        </header>

        <div className="prose mt-10">
          <p>
            {siteConfig.name}(이하 &ldquo;본 블로그&rdquo;)는 「개인정보
            보호법」 등 관련 법령을 준수하며, 이용자의 개인정보를 보호하기 위해
            다음과 같이 개인정보처리방침을 수립·공개합니다.
          </p>

          <h2>제1조 (개인정보의 처리 목적)</h2>
          <p>
            본 블로그는 별도의 회원가입 절차 없이 운영되며, 다음의 목적을
            위해서만 최소한의 정보를 처리합니다.
          </p>
          <ol>
            <li>
              <strong>댓글 관리</strong>: 댓글 작성·수정·삭제 시 본인 확인,
              비밀댓글 열람, 부정 이용·도배 방지 및 불법 게시물 대응
            </li>
            <li>
              <strong>서비스 제공 및 개선</strong>: 게시글 좋아요 중복 방지,
              Google Analytics를 활용한 방문 통계 분석 및 콘텐츠 품질 향상
            </li>
          </ol>

          <h2>제2조 (수집하는 개인정보의 항목)</h2>
          <ol>
            <li>
              <strong>댓글 작성 시</strong>: 닉네임, 비밀번호(단방향 암호화
              저장), 작성 내용
            </li>
            <li>
              <strong>서비스 이용 과정에서 자동 수집되는 정보</strong>: 접속 IP
              주소, 쿠키(Cookie), 방문 일시, 브라우저 및 기기 정보
            </li>
          </ol>

          <h2>제3조 (개인정보의 보유 및 파기)</h2>
          <ol>
            <li>
              댓글 정보(닉네임, 암호화 비밀번호, 작성 내용)는 작성자가 직접
              삭제하거나 운영자에 의해 삭제될 때까지 보관하며, 삭제 시 지체 없이
              파기합니다.
            </li>
            <li>
              댓글 작성 시 수집되는 접속 IP 주소는 부정 이용 및 불법 게시물
              대응을 위해 작성일로부터 <strong>6개월간</strong> 보관 후 자동
              파기하며, 해당 댓글이 삭제되는 경우 즉시 함께 파기합니다.
            </li>
            <li>
              접속 IP 주소는 화면에 공개되지 않으며 서버 내부에만 보관됩니다.
            </li>
          </ol>

          <h2>제4조 (쿠키의 운용 및 거부)</h2>
          <ol>
            <li>
              본 블로그는 좋아요 중복 방지 및 Google Analytics를 통한 방문 통계
              분석을 위해 쿠키(Cookie)를 사용합니다. 쿠키는 웹사이트를 운영하는
              서버가 이용자의 브라우저에 보내는 소량의 정보로 이용자의 기기에
              저장됩니다.
            </li>
            <li>
              이용자는 웹 브라우저 설정을 통해 쿠키 저장을 거부하거나 저장된
              쿠키를 삭제할 수 있습니다. 다만 쿠키 저장을 거부할 경우 좋아요 등
              일부 기능 이용에 제한이 있을 수 있습니다.
            </li>
          </ol>

          <h2>제5조 (개인정보의 제3자 제공)</h2>
          <p>
            본 블로그는 원칙적으로 이용자의 개인정보를 외부에 제공하지 않습니다.
            다만 법령에 근거하거나 수사 목적으로 법령에 정해진 절차와 방법에
            따라 수사기관의 요구가 있는 경우는 예외로 합니다.
          </p>

          <h2>제6조 (이용자의 권리와 행사 방법)</h2>
          <p>
            이용자는 언제든지 본인이 작성한 댓글에 대해 열람, 수정, 삭제를 직접
            진행하거나 아래 문의처를 통해 삭제를 요청할 수 있습니다.
          </p>

          <h2>제7조 (개인정보 보호책임자 및 문의처)</h2>
          <ul>
            <li>운영자: {siteConfig.author.name}</li>
            <li>
              이메일:{" "}
              <a href={`mailto:${siteConfig.socialLinks.email}`}>
                {siteConfig.socialLinks.email}
              </a>
            </li>
          </ul>

          <p className="mt-10 text-sm text-muted-foreground">
            본 개인정보처리방침은 2026년 12월 15일부터 적용됩니다.
          </p>
        </div>
      </article>
    </div>
  );
}
