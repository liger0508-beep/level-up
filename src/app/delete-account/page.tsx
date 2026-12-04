import React from "react";
import Link from "next/link";

export default function DeleteAccountGuidePage() {
  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 py-12 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-10 shadow-sm space-y-6">
        <div className="border-b border-zinc-100 dark:border-zinc-800 pb-4">
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">
            Level-Up 계정 및 데이터 삭제 안내
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            앱 이름: Level-Up (운영사: GLA Golf Academy)
          </p>
        </div>

        <section className="space-y-2 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
          <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
            1. 앱 또는 웹에서 직접 계정 삭제하기
          </h2>
          <ol className="list-decimal pl-5 space-y-1.5">
            <li>Level-Up 앱 또는 웹(https://gla-coach.vercel.app)에 로그인합니다.</li>
            <li>좌측(또는 모바일) 메뉴를 열고 하단의 <strong>&quot;회원탈퇴&quot;</strong> 버튼을 누릅니다.</li>
            <li>안내 메시지를 확인한 뒤 탈퇴를 완료하면 계정 및 개인정보가 즉시 삭제됩니다.</li>
          </ol>
          <div className="pt-2">
            <Link
              href="/login"
              className="inline-flex items-center px-4 py-2 rounded-xl bg-brand-navy text-white text-xs sm:text-sm font-semibold hover:opacity-90 transition-opacity"
            >
              로그인하여 계정 삭제 진행하기
            </Link>
          </div>
        </section>

        <section className="space-y-2 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
          <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
            2. 삭제되는 데이터 및 보관 안내
          </h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              <strong>즉시 삭제되는 항목:</strong> 회원 계정(아이디/이메일, 이름, 비밀번호, 소속 지점, 회원 구분), 푸시 알림 토큰, 개인 프로필 정보
            </li>
            <li>
              <strong>일부 데이터 삭제 요청:</strong> 계정 삭제 없이 특정 레슨 영상·사진·기록만 삭제를 원하시는 경우 소속 지점 코치 또는 관리자에게 요청하시면 확인 후 즉시 삭제해 드립니다.
            </li>
            <li>
              <strong>보관 기간:</strong> 회원탈퇴 요청 시 지체 없이 파기하며, 관계 법령에 따라 보존이 필요한 경우를 제외하고 별도 보관하지 않습니다.
            </li>
          </ul>
        </section>

        <section className="space-y-2 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed pt-2 border-t border-zinc-100 dark:border-zinc-800">
          <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
            3. 고객 지원 및 삭제 요청 문의
          </h2>
          <p>
            직접 로그인이 어렵거나 계정/데이터 삭제에 도움이 필요한 경우, 소속 지점 관리자 또는 개인정보 처리방침 페이지를 통해 요청하실 수 있습니다.
          </p>
          <p className="font-medium text-zinc-900 dark:text-zinc-100">
            운영사: Level-Up (GLA Golf Academy)
          </p>
        </section>
      </div>
    </div>
  );
}
