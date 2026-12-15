"use client";

import React, { useState, useMemo } from "react";
import { addMonths } from "date-fns";
import { MapPin, Users, Calendar, Search, SlidersHorizontal, X } from "lucide-react";
import { cn, getKstDateStr } from "@/lib/utils";
import { Tournament, TournamentCategory } from "@/lib/tournament-sync";

interface TournamentCalendarProps {
    tournaments: Tournament[];
}

const CATEGORY_COLORS: Record<TournamentCategory, { dot: string; bg: string; text: string; border: string }> = {
    KGA: { dot: "bg-red-500", bg: "bg-red-50", text: "text-red-600", border: "border-l-red-500" },
    KPGA: { dot: "bg-blue-500", bg: "bg-blue-50", text: "text-blue-600", border: "border-l-blue-500" },
    KLPGA: { dot: "bg-purple-500", bg: "bg-purple-50", text: "text-purple-600", border: "border-l-purple-500" },
    대학연맹: { dot: "bg-emerald-500", bg: "bg-emerald-50", text: "text-emerald-600", border: "border-l-emerald-500" },
    중고연맹: { dot: "bg-orange-500", bg: "bg-orange-50", text: "text-orange-600", border: "border-l-orange-500" },
    기타: { dot: "bg-teal-500", bg: "bg-teal-50", text: "text-teal-600", border: "border-l-teal-500" },
};

// Helper: parse "MM-DD" or "MM-DD ~ MM-DD" + year into full "YYYY-MM-DD" strings
function getTournamentDateRange(t: Tournament): { start: string; end: string } {
    const year = t.year ?? new Date().getFullYear();
    const parts = t.date.split("~").map(s => s.trim());
    const startMD = parts[0];
    const endMD = parts[1] ?? startMD;

    const toFullDate = (md: string) => {
        if (/^\d{4}-/.test(md)) return md.slice(0, 10);
        return `${year}-${md}`;
    };

    return { start: toFullDate(startMD), end: toFullDate(endMD) };
}

export function TournamentCalendar({ tournaments }: TournamentCalendarProps) {
    const [categoryFilter, setCategoryFilter] = useState<TournamentCategory | "all">("all");
    const [searchQuery, setSearchQuery] = useState("");
    const [isSearchOpen, setIsSearchOpen] = useState(false);
    const [showAll, setShowAll] = useState(false);
    const [hasMounted, setHasMounted] = useState(false);

    React.useEffect(() => { setHasMounted(true); }, []);

    const { filteredTournaments, totalCategoryCount } = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        const now = new Date();
        const todayStr = getKstDateStr(now);
        const oneMonthLaterStr = getKstDateStr(addMonths(now, 1));

        const categoryMatched = tournaments.filter(
            (t) => categoryFilter === "all" || t.category === categoryFilter
        );

        const filtered = categoryMatched.filter(t => {
            if (q) {
                return (
                    (t.name || "").toLowerCase().includes(q) ||
                    (t.venue || "").toLowerCase().includes(q) ||
                    t.players.some((p) => p.toLowerCase().includes(q))
                );
            }
            if (!showAll) {
                const { start, end } = getTournamentDateRange(t);
                if (end < todayStr || start > oneMonthLaterStr) return false;
            }
            return true;
        }).sort((a, b) => {
            const aStart = getTournamentDateRange(a).start;
            const bStart = getTournamentDateRange(b).start;
            return bStart.localeCompare(aStart);
        });

        return { filteredTournaments: filtered, totalCategoryCount: categoryMatched.length };
    }, [tournaments, categoryFilter, searchQuery, showAll]);

    const CATEGORIES: TournamentCategory[] = ["KGA", "KPGA", "KLPGA", "대학연맹", "중고연맹", "기타"];

    if (!hasMounted) {
        return <div className="min-h-[400px] flex items-center justify-center text-zinc-400">로딩 중...</div>;
    }

    return (
        <div className="flex flex-col gap-5">
            {/* Top Row: Category + Preset Buttons */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
                {/* Category Filter */}
                <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto scrollbar-hide pb-1">
                    <button
                        onClick={() => setCategoryFilter("all")}
                        className={cn("px-4 py-2 text-sm rounded-full font-semibold border transition-all duration-200 whitespace-nowrap shrink-0",
                            categoryFilter === "all"
                                ? "bg-brand-navy text-white border-brand-navy shadow-md"
                                : "bg-transparent text-zinc-600 border-zinc-200 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700"
                        )}>전체</button>
                    {CATEGORIES.map((cat) => (
                        <button key={cat}
                            onClick={() => setCategoryFilter(cat)}
                            className={cn("px-4 py-2 text-sm rounded-full font-semibold border transition-all duration-200 whitespace-nowrap shrink-0",
                                categoryFilter === cat
                                    ? "bg-brand-navy text-white border-brand-navy shadow-md"
                                    : "bg-transparent text-zinc-600 border-zinc-200 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700"
                            )}>{cat}</button>
                    ))}
                </div>
            </div>

            {/* Results Header */}
            <div className="flex items-center justify-between gap-2 px-1">
                <span className="font-bold text-base text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
                    <SlidersHorizontal size={16} className="text-brand-navy" />
                    조회 결과 ({filteredTournaments.length}건)
                </span>
                <button
                    type="button"
                    onClick={() => setIsSearchOpen((prev) => !prev)}
                    className={cn(
                        "inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all shadow-sm shrink-0 cursor-pointer",
                        isSearchOpen || searchQuery
                            ? "bg-brand-navy border-brand-navy text-white"
                            : "bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-zinc-300"
                    )}
                >
                    <Search size={14} />
                    검색
                </button>
            </div>

            {(isSearchOpen || searchQuery) && (
                <div className="relative">
                    <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="대회명, 장소, 선수명 검색..."
                        className="w-full pl-10 pr-9 py-2.5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-brand-navy/30 shadow-sm"
                    />
                    {searchQuery && (
                        <button
                            type="button"
                            onClick={() => setSearchQuery("")}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                        >
                            <X size={15} />
                        </button>
                    )}
                </div>
            )}

            {/* Results List */}
            <div className="flex flex-col gap-3 pb-10">
                {filteredTournaments.length === 0 ? (
                    <div className="py-16 bg-white dark:bg-zinc-900 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 text-center shadow-sm">
                        <Calendar size={36} className="mx-auto mb-3 text-zinc-300 dark:text-zinc-700" />
                        <p className="text-zinc-400 text-sm font-medium">조회된 대회가 없습니다.</p>
                        <p className="text-zinc-300 dark:text-zinc-600 text-xs mt-1">기간 또는 필터를 변경해보세요.</p>
                    </div>
                ) : (
                    filteredTournaments.map((t) => {
                        const colors = CATEGORY_COLORS[t.category];
                        return (
                            <div
                                key={t.id}
                                className={cn(
                                    "bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 border-l-4 shadow-sm hover:shadow-md transition-all p-4 active:scale-[0.98]",
                                    colors.border
                                )}
                            >
                                <div className="flex flex-col gap-2.5">
                                    {/* Line 1: Category + Name */}
                                    <div className="flex items-center gap-2">
                                        <span className={cn("text-[10px] font-bold px-2.5 py-1 rounded-full uppercase shrink-0", colors.bg, colors.text)}>
                                            {t.category}
                                        </span>
                                        <h3 className="font-bold text-sm sm:text-base text-zinc-900 dark:text-zinc-50 line-clamp-1">{t.name}</h3>
                                    </div>

                                    {/* Line 2: Date */}
                                    <div className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400 font-medium">
                                        <Calendar size={13} className="shrink-0 text-zinc-400" />
                                        <span>{t.date.replace(/^\d{4}-/, "").replace(/ ~ \d{4}-/, " ~ ")}</span>
                                    </div>

                                    {/* Line 3: Venue */}
                                    <div className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400 font-medium">
                                        <MapPin size={13} className="shrink-0 text-zinc-400" />
                                        <span>{t.venue || "장소 미지정"}</span>
                                    </div>

                                    {/* Line 4: Players */}
                                    <div className="flex items-center gap-2 bg-zinc-50 dark:bg-zinc-800/50 px-3 py-2.5 rounded-xl border border-zinc-100 dark:border-zinc-800 mt-1">
                                        <Users size={14} className="shrink-0 text-zinc-400" />
                                        <span className="text-xs text-zinc-600 dark:text-zinc-400 font-medium leading-relaxed">
                                            {t.players.length > 0 ? t.players.join(", ") : "선수 지정안됨"}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        );
                    })
                )}

                {!showAll && !searchQuery.trim() && totalCategoryCount > filteredTournaments.length && (
                    <div className="mt-3 flex justify-center">
                        <button
                            type="button"
                            onClick={() => setShowAll(true)}
                            className="px-6 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-semibold text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-all active:scale-95 shadow-sm"
                        >
                            더 보기 ({totalCategoryCount - filteredTournaments.length}건)
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
