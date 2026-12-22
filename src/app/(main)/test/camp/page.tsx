"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Circle, RefreshCw, Search } from "lucide-react";

interface CampParticipantStatus {
    name: string;
    phone: string;
    role: string;
    branch: string;
    signed?: string;
    viewedAt?: string | null;
    signedAt?: string | null;
    isRegistered?: boolean;
}

export default function TestCampStatusPage() {
    const [list, setList] = useState<CampParticipantStatus[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState<"all" | "unviewed" | "unsigned" | "unregistered">("all");

    const fetchStatus = async () => {
        setLoading(true);
        try {
            const res = await fetch("/api/camp", { cache: "no-store" });
            if (res.ok) {
                const data = await res.json();
                setList((data.participants || []).filter((p: CampParticipantStatus) => p.role !== "코치"));
            }
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchStatus();
    }, []);

    const isViewed = (p: CampParticipantStatus) => Boolean(p.viewedAt);
    const isSigned = (p: CampParticipantStatus) =>
        Boolean(p.signedAt) ||
        (p.signed ? p.signed.includes("완료") || p.signed.toUpperCase() === "O" : false);

    const viewedCount = list.filter(isViewed).length;
    const signedCount = list.filter(isSigned).length;
    const registeredCount = list.filter((p) => Boolean(p.isRegistered)).length;

    const filtered = list.filter((p) => {
        if (search.trim() && !p.name.includes(search.trim())) return false;
        if (filter === "unviewed" && isViewed(p)) return false;
        if (filter === "unsigned" && isSigned(p)) return false;
        if (filter === "unregistered" && p.isRegistered) return false;
        return true;
    });

    const formatTime = (iso?: string | null) => {
        if (!iso) return "";
        const d = new Date(iso);
        if (isNaN(d.getTime())) return "";
        return `${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")} ${String(
            d.getHours()
        ).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    };

    return (
        <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
                <div>
                    <h1 className="text-xl font-black text-zinc-900 dark:text-zinc-100">
                        2027 동계 전지훈련 조회 / 서명 현황
                    </h1>
                    <p className="text-xs text-zinc-500 mt-0.5">
                        /camp 페이지에서 1회 이상 조회하면 조회 체크, 서약서 제출 시 서명 체크됩니다.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={fetchStatus}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 cursor-pointer shrink-0"
                >
                    <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
                    <span>새로고침</span>
                </button>
            </div>

            {/* 요약 카드 */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 border border-zinc-200/70 dark:border-zinc-800">
                    <p className="text-xs font-bold text-zinc-400">총 인원</p>
                    <p className="text-2xl font-black text-zinc-900 dark:text-zinc-100 mt-1">{list.length}명</p>
                </div>
                <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 border border-zinc-200/70 dark:border-zinc-800">
                    <p className="text-xs font-bold text-zinc-400">조회 완료</p>
                    <p className="text-2xl font-black text-blue-600 mt-1">{viewedCount}명</p>
                </div>
                <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 border border-zinc-200/70 dark:border-zinc-800">
                    <p className="text-xs font-bold text-zinc-400">서명 완료</p>
                    <p className="text-2xl font-black text-emerald-600 mt-1">{signedCount}명</p>
                </div>
                <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 border border-zinc-200/70 dark:border-zinc-800">
                    <p className="text-xs font-bold text-zinc-400">회원가입</p>
                    <p className="text-2xl font-black text-violet-600 mt-1">{registeredCount}명</p>
                </div>
            </div>

            {/* 검색 및 필터 */}
            <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                    <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="이름 검색..."
                        className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-brand-navy/30"
                    />
                </div>
                <div className="inline-flex p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200/70 dark:border-zinc-700 self-start">
                    {[
                        { key: "all", label: "전체" },
                        { key: "unviewed", label: "미조회" },
                        { key: "unsigned", label: "미서명" },
                        { key: "unregistered", label: "미가입" },
                    ].map((tab) => (
                        <button
                            key={tab.key}
                            type="button"
                            onClick={() => setFilter(tab.key as any)}
                            className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                                filter === tab.key
                                    ? "bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xs"
                                    : "text-zinc-500 hover:text-zinc-800"
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* 명단 테이블 */}
            <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/70 dark:border-zinc-800 overflow-hidden">
                <table className="w-full table-fixed border-collapse">
                    <thead>
                        <tr className="bg-zinc-50 dark:bg-zinc-800/60 border-b border-zinc-200/70 dark:border-zinc-800 text-[11px] sm:text-xs font-extrabold text-zinc-500">
                            <th className="text-left px-3 sm:px-4 py-3">이름</th>
                            <th className="text-center w-14 sm:w-24 py-3">뒷자리</th>
                            <th className="text-center w-14 sm:w-24 py-3">조회</th>
                            <th className="text-center w-14 sm:w-24 py-3">서명</th>
                            <th className="text-center w-14 sm:w-24 py-3">가입</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {loading ? (
                            <tr>
                                <td colSpan={5} className="p-8 text-center text-sm text-zinc-400">
                                    불러오는 중...
                                </td>
                            </tr>
                        ) : filtered.length === 0 ? (
                            <tr>
                                <td colSpan={5} className="p-8 text-center text-sm text-zinc-400">
                                    표시할 인원이 없습니다.
                                </td>
                            </tr>
                        ) : (
                            filtered.map((p, idx) => {
                                const viewed = isViewed(p);
                                const signed = isSigned(p);
                                return (
                                    <tr key={`${p.name}-${p.phone}-${idx}`} className="text-sm">
                                        <td className="px-3 sm:px-4 py-3 font-bold text-zinc-900 dark:text-zinc-100 truncate">
                                            {p.name}
                                        </td>
                                        <td className="py-3 text-center text-xs font-mono text-zinc-400">
                                            {p.phone || "-"}
                                        </td>
                                        <td className="py-3">
                                            <div className="flex flex-col items-center justify-center">
                                                {viewed ? (
                                                    <>
                                                        <CheckCircle2 size={18} className="text-blue-600" />
                                                        <span className="text-[10px] text-zinc-400 mt-0.5 hidden sm:block">
                                                            {formatTime(p.viewedAt)}
                                                        </span>
                                                    </>
                                                ) : (
                                                    <Circle size={18} className="text-zinc-200 dark:text-zinc-700" />
                                                )}
                                            </div>
                                        </td>
                                        <td className="py-3">
                                            <div className="flex flex-col items-center justify-center">
                                                {signed ? (
                                                    <>
                                                        <CheckCircle2 size={18} className="text-emerald-600" />
                                                        <span className="text-[10px] text-zinc-400 mt-0.5 hidden sm:block">
                                                            {p.signedAt ? formatTime(p.signedAt) : "시트완료"}
                                                        </span>
                                                    </>
                                                ) : (
                                                    <Circle size={18} className="text-zinc-200 dark:text-zinc-700" />
                                                )}
                                            </div>
                                        </td>
                                        <td className="py-3">
                                            <div className="flex items-center justify-center">
                                                {p.isRegistered ? (
                                                    <CheckCircle2 size={18} className="text-violet-600" />
                                                ) : (
                                                    <Circle size={18} className="text-zinc-200 dark:text-zinc-700" />
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
