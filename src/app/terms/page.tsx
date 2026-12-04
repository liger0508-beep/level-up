import React from "react";

export default function TermsOfServicePage() {
  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 py-12 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-10 shadow-sm space-y-6">
        <div className="border-b border-zinc-100 dark:border-zinc-800 pb-4">
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">
            Level-Up 서비스 이용약관
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            시행일자: 2026년 11월 1일 · 운영사: GLA Golf Academy
          </p>
        </div>

        <section className="space-y-2 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
          <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
            제1조 (목적)
          </h2>
          <p>
            본 약관은 Level-Up(이하 &quot;서비스&quot;)이 제공하는 골프 아카데미 레슨·스윙 분석·훈련 계획·스코어 관리·스케쥴 예약·출석 및 상담 서비스의 이용 조건과 절차, 회원과 운영사 간의 권리·의무 및 책임사항을 규정함을 목적으로 합니다.
          </p>
        </section>

        <section className="space-y-2 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
          <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
            제2조 (회원가입 및 계정 관리)
          </h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>회원은 본인의 정확한 정보를 입력하여 가입해야 하며, 타인의 정보를 도용해서는 안 됩니다.</li>
            <li>계정 아이디 및 비밀번호 관리 책임은 회원 본인에게 있으며, 제3자에게 양도하거나 공유할 수 없습니다.</li>
            <li>회원은 언제든지 앱 및 웹 메뉴 내 &quot;회원탈퇴&quot; 기능을 통해 이용계약을 해지할 수 있습니다.</li>
          </ul>
        </section>

        <section className="space-y-2 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
          <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
            제3조 (서비스의 제공 및 변경)
          </h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>서비스는 레슨 일지, 스윙 분석 자료, 훈련 챌린지, 스코어 및 통계, 스케쥴 예약, 출석 QR, 상담 기록 등의 기능을 제공합니다.</li>
            <li>운영사는 서비스 품질 향상 및 운영상 필요에 따라 서비스 내용을 변경하거나 점검을 위해 일시 중단할 수 있습니다.</li>
          </ul>
        </section>

        <section className="space-y-2 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
          <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
            제4조 (회원의 의무 및 금지행위)
          </h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>서비스 내 제공되는 레슨 자료, 영상, 분석 리포트를 운영사 또는 작성자의 사전 동의 없이 무단 복제·배포·상업적으로 이용할 수 없습니다.</li>
            <li>서비스의 정상적인 운영을 방해하거나 타인의 권리를 침해하는 행위를 금지합니다.</li>
          </ul>
        </section>

        <section className="space-y-2 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
          <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
            제5조 (개인정보 보호)
          </h2>
          <p>
            운영사는 관련 법령에 따라 회원의 개인정보를 보호하며, 구체적인 내용은 개인정보 처리방침(https://gla-coach.vercel.app/privacy)에 따릅니다.
          </p>
        </section>

        <section className="space-y-2 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed pt-2 border-t border-zinc-100 dark:border-zinc-800">
          <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
            제6조 (문의 및 고객지원)
          </h2>
          <p>
            서비스 이용과 관련한 문의사항은 소속 지점 관리자 또는 고객지원 창구로 연락해 주시기 바랍니다.
          </p>
          <p className="font-medium text-zinc-900 dark:text-zinc-100">
            운영사: Level-Up (GLA Golf Academy)
          </p>
        </section>
      </div>
    </div>
  );
}
