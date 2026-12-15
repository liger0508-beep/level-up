"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { Trophy, Settings, MapPin, Calendar, Medal, List, Search, SlidersHorizontal, X } from "lucide-react";
import { Tournament, getStoredTournaments, TournamentCategory } from "@/lib/tournament-sync";
import { TournamentResult, getTournamentResults } from "@/lib/tournament-results-sync";
import Link from "next/link";
import { subMonths } from "date-fns";
import { cn, getKstDateStr } from "@/lib/utils";

interface AthleteSummary {
    name: string;
    finalStrokes: number | null;
    finalRelative: number | null;
    finalRank: number | null;
    isCutoff: boolean;
    rounds: {
        roundNum: number;
        score: string | null;
        relative: number | null;
        rank: number | null;
        isCutoff: boolean;
    }[];
}

interface TournamentWithResults extends Tournament {
    athleteSummaries: AthleteSummary[];
}

const CATEGORY_COLORS: Record<TournamentCategory, { dot: string; bg: string; text: string; border: string }> = {
    KGA: { dot: "bg-red-500", bg: "bg-red-50", text: "text-red-600", border: "border-l-red-500" },
    KPGA: { dot: "bg-blue-500", bg: "bg-blue-50", text: "text-blue-600", border: "border-l-blue-500" },
    KLPGA: { dot: "bg-purple-500", bg: "bg-purple-50", text: "text-purple-600", border: "border-l-purple-500" },
    대학연맹: { dot: "bg-emerald-500", bg: "bg-emerald-50", text: "text-emerald-600", border: "border-l-emerald-500" },
    중고연맹: { dot: "bg-orange-500", bg: "bg-orange-50", text: "text-orange-600", border: "border-l-orange-500" },
    기타: { dot: "bg-teal-500", bg: "bg-teal-50", text: "text-teal-600", border: "border-l-teal-500" },
};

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

export default function TournamentResultsViewPage() {
    const [tournamentsData, setTournamentsData] = useState<TournamentWithResults[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [hasMounted, setHasMounted] = useState(false);

    const [categoryFilter, setCategoryFilter] = useState<TournamentCategory | "all">("all");
    const [searchQuery, setSearchQuery] = useState("");
    const [isSearchOpen, setIsSearchOpen] = useState(false);
    const [showAll, setShowAll] = useState(false);

    useEffect(() => {
        setHasMounted(true);
        
        try {
            const stored = sessionStorage.getItem("gla_tournament_results_filter");
            if (stored) {
                const parsed = JSON.parse(stored);
                if (parsed.categoryFilter) setCategoryFilter(parsed.categoryFilter);
                if (parsed.searchQuery !== undefined) setSearchQuery(parsed.searchQuery);
            }
        } catch (e) {
            console.warn("Failed to restore tournament results filter", e);
        }

        const fetchData = async () => {
            setIsLoading(true);
            try {
                const storedTournaments = await getStoredTournaments();
                const processedTournaments: TournamentWithResults[] = [];

                for (const t of storedTournaments) {
                    const results = await getTournamentResults(t.id);
                    if (results.length === 0) continue; // Skip tournaments with no results

                    // Group by athlete
                    const athleteMap = new Map<string, TournamentResult[]>();
                    for (const r of results) {
                        if (!athleteMap.has(r.athlete_name)) {
                            athleteMap.set(r.athlete_name, []);
                        }
                        athleteMap.get(r.athlete_name)!.push(r);
                    }

                    const athleteSummaries: AthleteSummary[] = [];

                    for (const [name, rounds] of athleteMap.entries()) {
                        rounds.sort((a, b) => a.round_number - b.round_number);
                        
                        let cumulativeRel = 0;
                        let lastRank: number | null = null;
                        let isCutoff = false;
                        
                        const processedRounds = rounds.map((r, i) => {
                            const isRoundCutoff = r.daily_score?.toUpperCase() === 'C';
                            let rel: number | null = null;
                            
                            if (isRoundCutoff) {
                                isCutoff = true;
                            } else if (r.daily_score !== null && !isCutoff) {
                                const numericScore = parseInt(r.daily_score);
                                if (!isNaN(numericScore)) {
                                    rel = numericScore;
                                    cumulativeRel += numericScore;
                                    lastRank = r.daily_rank;
                                }
                            }
                            
                            return {
                                roundNum: r.round_number,
                                score: r.daily_score,
                                relative: rel,
                                rank: r.daily_rank,
                                isCutoff: isRoundCutoff
                            };
                        });
                        
                        // Find last valid round for final summary
                        const lastValidRound = [...processedRounds].reverse().find(r => r.score !== null && !r.isCutoff);
                        const finalStrokes = lastValidRound ? (cumulativeRel + (lastValidRound.roundNum * 72)) : null;

                        athleteSummaries.push({
                            name,
                            finalStrokes: isCutoff ? null : finalStrokes,
                            finalRelative: isCutoff ? null : cumulativeRel,
                            finalRank: lastRank,
                            isCutoff,
                            rounds: processedRounds
                        });
                    }

                    if (athleteSummaries.length > 0) {
                        processedTournaments.push({
                            ...t,
                            athleteSummaries
                        });
                    }
                }
                
                // Sort by full date (YYYY-MM-DD) descending so most recent appears first
                processedTournaments.sort((a, b) =>
                    getTournamentDateRange(b).start.localeCompare(getTournamentDateRange(a).start)
                );
                setTournamentsData(processedTournaments);
            } catch (err) {
                console.error("Failed to load results:", err);
            } finally {
                setIsLoading(false);
            }
        };

        fetchData();
    }, []);

    useEffect(() => {
        if (!hasMounted) return;
        try {
            sessionStorage.setItem("gla_tournament_results_filter", JSON.stringify({
                categoryFilter,
                searchQuery,
            }));
        } catch (e) {
            console.warn("Failed to save tournament results filter", e);
        }
    }, [categoryFilter, searchQuery, hasMounted]);

    const { filteredTournaments, totalCategoryCount } = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        const now = new Date();
        const todayStr = getKstDateStr(now);
        const oneMonthAgoStr = getKstDateStr(subMonths(now, 1));

        const categoryMatched = tournamentsData.filter(
            (t) => categoryFilter === "all" || t.category === categoryFilter
        );

        const filtered = categoryMatched.filter(t => {
            if (q) {
                return (
                    (t.name || "").toLowerCase().includes(q) ||
                    (t.venue || "").toLowerCase().includes(q) ||
                    t.athleteSummaries.some((a) => a.name.toLowerCase().includes(q))
                );
            }
            if (!showAll) {
                const { start, end } = getTournamentDateRange(t);
                if (end < oneMonthAgoStr || start > todayStr) return false;
            }
            return true;
        });

        return { filteredTournaments: filtered, totalCategoryCount: categoryMatched.length };
    }, [tournamentsData, categoryFilter, searchQuery, showAll]);

    const CATEGORIES: TournamentCategory[] = ["KGA", "KPGA", "KLPGA", "대학연맹", "중고연맹", "기타"];

    if (!hasMounted) return null;

    return (
        <div className="p-4 sm:p-8 max-w-5xl mx-auto min-h-screen animate-in fade-in duration-500">
            {/* Header section with refined aesthetics matching Tournament Schedule */}
            <div className="flex items-start justify-between gap-4 mb-8">
                <div className="space-y-1">
                    <div className="flex items-center gap-2.5 mb-1">
                        <div className="w-10 h-10 rounded-xl bg-brand-navy flex items-center justify-center text-white shadow-lg shadow-brand-navy/20 transition-transform hover:scale-105 shrink-0">
                            <Trophy size={24} />
                        </div>
                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                            대회 결과
                        </h1>
                    </div>
                    <p className="text-zinc-500 dark:text-zinc-400 text-xs sm:text-sm font-medium pl-12">
                        선수들의 대회 성적을 한눈에 확인하세요.
                    </p>
                </div>

                <Link
                    href="/admin/tournament-results"
                    className="flex items-center gap-2 px-3 py-2 sm:px-4 sm:py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs sm:text-sm font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 transition-all shadow-sm active:scale-95 shrink-0"
                >
                    <Settings size={18} />
                    <span className="hidden xs:inline">대회 성적 등록</span>
                    <span className="xs:hidden">등록</span>
                </Link>
            </div>

            {/* Filters Section */}
            <div className="flex flex-col gap-5 mb-8">
                {/* Top Row: Category */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto scrollbar-hide pb-1">
                        <button
                            onClick={() => setCategoryFilter("all")}
                            className={cn("px-4 py-2 text-sm rounded-full font-semibold border transition-all duration-200 whitespace-nowrap shrink-0",
                                categoryFilter === "all"
                                    ? "bg-brand-navy text-white border-brand-navy shadow-md"
                                    : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700"
                            )}>전체</button>
                        {CATEGORIES.map((cat) => (
                            <button key={cat}
                                onClick={() => setCategoryFilter(cat)}
                                className={cn("px-4 py-2 text-sm rounded-full font-semibold border transition-all duration-200 whitespace-nowrap shrink-0",
                                    categoryFilter === cat
                                        ? "bg-brand-navy text-white border-brand-navy shadow-md"
                                        : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700"
                                )}>{cat}</button>
                        ))}
                    </div>
                </div>
            </div>

            {isLoading ? (
                <div className="flex justify-center items-center py-20">
                    <div className="w-8 h-8 border-4 border-brand-navy/20 border-t-brand-navy rounded-full animate-spin"></div>
                </div>
            ) : (
                <div className="space-y-6">
                    <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-sm font-bold text-zinc-700 dark:text-zinc-300">
                                <SlidersHorizontal size={16} className="text-brand-navy" />
                                조회 결과 ({filteredTournaments.length}건)
                            </div>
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
                    </div>

                    {filteredTournaments.length === 0 ? (
                        <div className="py-16 bg-white dark:bg-zinc-900 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 text-center shadow-sm">
                            <Calendar size={36} className="mx-auto mb-3 text-zinc-300 dark:text-zinc-700" />
                            <p className="text-zinc-400 text-sm font-medium">조회된 대회가 없습니다.</p>
                            <p className="text-zinc-300 dark:text-zinc-600 text-xs mt-1">검색어 또는 카테고리를 변경해보세요.</p>
                        </div>
                    ) : (
                        <div className="space-y-6">
                            {filteredTournaments.map(t => (
                                <TournamentResultCard key={t.id} tournament={t} />
                            ))}
                        </div>
                    )}

                    {!showAll && !searchQuery.trim() && totalCategoryCount > filteredTournaments.length && (
                        <div className="mt-4 flex justify-center">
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
            )}
        </div>
    );
}

function TournamentResultCard({ tournament }: { tournament: TournamentWithResults }) {
    const [currentIndex, setCurrentIndex] = useState(0);
    const scrollRef = useRef<HTMLDivElement>(null);

    const formatRelScore = (score: number | null) => {
        if (score === null) return "";
        if (score === 0) return "E";
        return score > 0 ? `+${score}` : `${score}`;
    };

    const handleScroll = () => {
        if (!scrollRef.current) return;
        const scrollLeft = scrollRef.current.scrollLeft;
        const width = scrollRef.current.clientWidth;
        const newIndex = Math.round(scrollLeft / width);
        if (newIndex !== currentIndex) {
            setCurrentIndex(newIndex);
        }
    };

    const scrollTo = (index: number) => {
        if (!scrollRef.current) return;
        const width = scrollRef.current.clientWidth;
        scrollRef.current.scrollTo({ left: width * index, behavior: 'smooth' });
    };

    const colors = CATEGORY_COLORS[tournament.category];

    return (
        <div className={cn("bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 border-l-4 rounded-2xl shadow-sm overflow-hidden flex flex-col", colors.border)}>
            {/* Card Header (Tournament Info) */}
            <div className="p-4 sm:p-5 border-b border-zinc-100 dark:border-zinc-800/50 flex items-center justify-between">
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    <span className={cn("text-[10px] font-bold px-2.5 py-1 rounded-full uppercase shrink-0", colors.bg, colors.text)}>
                        {tournament.category}
                    </span>
                    <h3 className="font-bold text-sm sm:text-base text-zinc-900 dark:text-zinc-100">
                        {tournament.name}
                    </h3>
                    <div className="flex items-center gap-1.5 text-xs text-zinc-500 ml-1 sm:ml-2">
                        <Calendar size={12} />
                        <span>{tournament.date}</span>
                    </div>
                    {tournament.venue && (
                        <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                            <MapPin size={12} />
                            <span>{tournament.venue}</span>
                        </div>
                    )}
                </div>
                
                {/* Mobile pagination indicator */}
                <div className="md:hidden text-xs font-medium text-zinc-500 shrink-0 ml-2">
                    ({currentIndex + 1}/{tournament.athleteSummaries.length})
                </div>
            </div>

            {/* Content Area */}
            <div className="relative">
                {/* Mobile View: Horizontal Scroll Carousel */}
                <div className="md:hidden">
                    <div 
                        ref={scrollRef}
                        onScroll={handleScroll}
                        className="flex overflow-x-auto snap-x snap-mandatory scrollbar-hide pb-2"
                        style={{ scrollBehavior: 'smooth' }}
                    >
                        {tournament.athleteSummaries.map((athlete, idx) => (
                            <div key={idx} className="w-full flex-none snap-center p-4">
                                <AthleteResult athlete={athlete} />
                            </div>
                        ))}
                    </div>
                    
                    {/* Carousel Controls */}
                    {tournament.athleteSummaries.length > 1 && (
                        <div className="flex justify-center gap-2 pb-3">
                            {tournament.athleteSummaries.map((_, idx) => (
                                <button
                                    key={idx}
                                    onClick={() => scrollTo(idx)}
                                    className={cn(
                                        "w-1.5 h-1.5 rounded-full transition-all",
                                        idx === currentIndex ? "bg-brand-navy w-3" : "bg-zinc-300 dark:bg-zinc-700"
                                    )}
                                />
                            ))}
                        </div>
                    )}
                </div>

                {/* PC View: Vertical Stack */}
                <div className="hidden md:flex flex-col p-5 gap-6">
                    {tournament.athleteSummaries.map((athlete, idx) => (
                        <AthleteResult key={idx} athlete={athlete} />
                    ))}
                </div>
            </div>
        </div>
    );
}

function AthleteResult({ athlete }: { athlete: AthleteSummary }) {
    const formatRelScore = (score: number | null) => {
        if (score === null) return "";
        if (score === 0) return "E";
        return score > 0 ? `+${score}` : `${score}`;
    };

    const getScoreColor = (score: number | null) => {
        if (score === null || score === 0) return "text-zinc-500";
        return score < 0 ? "text-brand-red" : "text-blue-600 dark:text-blue-500";
    };

    return (
        <div className="flex flex-col w-full">
            {/* Athlete Header */}
            <div className="bg-zinc-50 dark:bg-zinc-800/50 rounded-xl px-4 py-3 flex items-center justify-between mb-3 border border-zinc-100 dark:border-zinc-800">
                <div className="flex items-center gap-3">
                    <span className="font-bold text-[15px] text-zinc-900 dark:text-zinc-100">{athlete.name}</span>
                </div>
                
                <div className="flex items-center gap-2 text-sm font-semibold">
                    <span className="text-zinc-600 dark:text-zinc-400">최종</span>
                    {athlete.isCutoff ? (
                        <span className="text-zinc-500">CUT OFF</span>
                    ) : (
                        <>
                            {athlete.finalStrokes !== null ? (
                                <span className={getScoreColor(athlete.finalRelative)}>
                                    {athlete.finalStrokes}타 <span className="text-xs">({formatRelScore(athlete.finalRelative)})</span>
                                </span>
                            ) : (
                                <span className="text-zinc-400">-</span>
                            )}
                            {athlete.finalRank && (
                                <span className="text-zinc-700 dark:text-zinc-300 ml-1">{athlete.finalRank}위</span>
                            )}
                        </>
                    )}
                </div>
            </div>

            {/* Rounds Detail */}
            <div className="px-4 space-y-2.5">
                {athlete.rounds.map((round, rIdx) => (
                    <div key={rIdx} className="flex items-center text-[13px] pl-2 border-l-2 border-zinc-200 dark:border-zinc-700">
                        <span className="w-10 font-semibold text-zinc-600 dark:text-zinc-400">{round.roundNum}R :</span>
                        <div className="flex items-center gap-1.5 flex-1">
                            {round.isCutoff ? (
                                <span className="text-zinc-400 font-medium tracking-wider">CUT OFF</span>
                            ) : round.score !== null && !isNaN(parseInt(round.score)) ? (
                                <>
                                    <span className={cn("font-medium", getScoreColor(parseInt(round.score)))}>
                                        {72 + parseInt(round.score)}타
                                    </span>
                                    <span className={cn("text-xs", getScoreColor(parseInt(round.score)))}>
                                        ({formatRelScore(parseInt(round.score))})
                                    </span>
                                    {round.rank && (
                                        <span className="text-zinc-700 dark:text-zinc-300 ml-1">, {round.rank}위</span>
                                    )}
                                </>
                            ) : (
                                <span className="text-zinc-400">-</span>
                            )}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
