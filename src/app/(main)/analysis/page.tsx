"use client";

import { useState, useMemo, useRef, useEffect } from "react";
import Link from 'next/link';
import { LessonData, LessonType } from "@/components/lesson/LessonCard";
import { LessonTable } from "@/components/lesson/LessonTable";
import { LineChart, Plus, Search, Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";
import { CategoryTabs } from "@/components/ui/CategoryTabs";
import { PlayerLessonHistoryModal } from "@/components/lesson/PlayerLessonHistoryModal";
import { getTodayScheduledItems } from "@/lib/schedule-sync";
import { fetchAthletes } from "@/lib/athlete-sync";
import { fetchLessonFeedbackCounts } from "@/lib/lesson-feedback-sync";
import { createClient } from "@/lib/supabase/client";
import { cn, getKstDateStr } from "@/lib/utils";
import { format } from "date-fns";
import { PageTitle, SectionTitle } from "@/components/ui/Typography";

// ── Mock data ────────────────────────────────────────────────
const mockLessons: LessonData[] = [
    {
        id: "1",
        type: "shot",
        title: "드라이버 스윙 교정",
        playerName: "김민수",
        coachName: "박코치",
        comment:
            "오늘 드라이버 스윙에서 백스윙 시 왼쪽 팔이 과하게 접히는 문제를 집중적으로 교정했습니다. 하프스윙 드릴을 활용하여 팔의 연결감을 유지하는 연습을 진행했고, 후반부에는 눈에 띄는 개선이 있었습니다. 꾸준한 반복 연습이 필요합니다.",
        date: "2026-03-07",
    },
    {
        id: "2",
        type: "putt",
        title: "퍼팅 거리감 훈련",
        playerName: "이수진",
        coachName: "박코치",
        comment:
            "3m ~ 5m 거리의 퍼팅 거리감 훈련을 실시했습니다. 임팩트 시 손목 움직임을 최소화하는 것이 포인트이며, 반복 연습 후 거리 편차가 줄어드는 것을 확인했습니다.",
        date: "2026-03-06",
    },
    {
        id: "3",
        type: "physical",
        title: "코어 안정성 트레이닝",
        playerName: "박현우",
        coachName: "김피지컬코치",
        comment:
            "골프 스윙 시 필요한 코어 안정성을 위한 기초 트레이닝을 진행했습니다. 플랭크, 데드버그, 힙 브릿지 위주로 구성했으며 특히 회전 안정성에 집중했습니다. 주 3회 꾸준한 반복이 권장됩니다.",
        date: "2026-03-05",
    },
    {
        id: "4",
        type: "shot",
        title: "아이언 임팩트 개선",
        playerName: "정세민",
        coachName: "박코치",
        comment:
            "7번 아이언 기준으로 다운블로우 임팩트를 만들기 위한 드릴을 진행했습니다. 체중 이동 타이밍이 잡히기 시작했습니다.",
        date: "2026-03-04",
    },
    {
        id: "5",
        type: "approach",
        title: "30m 어프로치 정확도 분석",
        playerName: "김민수",
        coachName: "박코치",
        comment:
            "30m 거리에서의 랜딩 지점 제어와 런 발생 비율을 분석했습니다. 스윙 아크 크기를 일정하게 유지하는 연습이 필요합니다.",
        date: "2026-03-03",
    },
];

const mockTodaySchedule = [
    { id: "s1", playerName: "김민수", time: "14:00~15:00", type: "shot" as LessonType },
    { id: "s2", playerName: "이지원", time: "15:30~16:30", type: "approach" as LessonType },
    { id: "s4", playerName: "최민준", time: "09:30~11:00", type: "putt" as LessonType },
    { id: "s5", playerName: "정세민", time: "11:30~12:30", type: "shot" as LessonType },
];

// ── Filter categories ────────────────────────────────────────
type FilterType = "all" | LessonType;

const filterButtons: { key: FilterType; label: string }[] = [
    { key: "all", label: "ALL" },
    { key: "shot", label: "Shot" },
    { key: "approach", label: "Approach" },
    { key: "putt", label: "Putt" },
];

// mockPlayers/allPlayers shifted to component state

// ── Page component ───────────────────────────────────────────
export default function AnalysisPage() {
    const [activeFilter, setActiveFilter] = useState<FilterType>("all");
    const [todaySchedule, setTodaySchedule] = useState<any[]>([]);
    const [allAthletes, setAllAthletes] = useState<string[]>([]);
    const [isResultSearchOpen, setIsResultSearchOpen] = useState(false);
    const [resultSearchQuery, setResultSearchQuery] = useState("");
    const [displayLimit, setDisplayLimit] = useState(20);
    const [userRole, setUserRole] = useState<string | null>(null);
    const [feedbackCounts, setFeedbackCounts] = useState<Record<string, number>>({});
    const [isLoading, setIsLoading] = useState(true);
    const [viewMode, setViewMode] = useState<"list" | "content">("list");
    const [isPlayerHistoryModalOpen, setIsPlayerHistoryModalOpen] = useState(false);
    const [totalLessonCount, setTotalLessonCount] = useState(0);

    useEffect(() => {
        if (typeof window !== 'undefined') {
            const saved = sessionStorage.getItem('openPlayerLessonHistoryModal');
            if (saved === 'true') {
                setIsPlayerHistoryModalOpen(true);
            }
        }
    }, []);

    const [realLessons, setRealLessons] = useState<LessonData[]>([]);

    useEffect(() => {
        setIsLoading(true);
        const supabase = createClient();

        const fetchData = async () => {
            const [athletes, { data: { user } }] = await Promise.all([
                fetchAthletes(),
                supabase.auth.getUser()
            ]);

            setAllAthletes(athletes);

            try {
                let stored = sessionStorage.getItem("gla_analysis_filter");
                const isFromDetail = sessionStorage.getItem("gla_analysis_keep_alive") === "true";
                const navEntries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
                const isReload = navEntries.length > 0 && navEntries[0].type === 'reload';

                if (!isFromDetail && !isReload) {
                    sessionStorage.removeItem("gla_analysis_filter");
                    sessionStorage.removeItem("gla_analysis_scroll");
                    stored = null;
                } else {
                    // React Strict Mode (개발 환경)의 2번 렌더링으로 인해 바로 삭제하면 필터가 초기화되는 버그 방지
                    setTimeout(() => {
                        sessionStorage.removeItem("gla_analysis_keep_alive");
                    }, 500);
                }

                if (stored) {
                    const parsed = JSON.parse(stored);
                    if (parsed.activeFilter) setActiveFilter(parsed.activeFilter);
                    if (parsed.resultSearchQuery !== undefined) setResultSearchQuery(parsed.resultSearchQuery);
                    if (parsed.displayLimit) setDisplayLimit(parsed.displayLimit);
                    if (parsed.viewMode) setViewMode(parsed.viewMode);
                }
            } catch (e) {
                console.warn("Failed to restore lessons filter", e);
            }

            let currentRole = "athlete";
            if (user) {
                const { data: dbUser } = await supabase
                    .from("users")
                    .select("role")
                    .eq("id", user.id)
                    .maybeSingle();
                currentRole = dbUser?.role || "athlete";
                setUserRole(currentRole);
                if (["coach", "trainer", "head_coach", "admin", "headquarter", "office", "super_admin", "superadmin"].includes(currentRole)) {
                    fetchLessonFeedbackCounts()
                        .then(setFeedbackCounts)
                        .catch(() => {});
                }
            }

            // Fetch actual lessons from DB is now handled in a separate useEffect for pagination

            // Fetch today's schedule out of the new 'schedules' table
            const dateStr = getKstDateStr();

            let scheduleQuery = supabase
                .from("schedules")
                .select(`
                    id,
                    title,
                    event_type,
                    start_time,
                    end_time,
                    status,
                    users!schedules_user_id_fkey(name)
                `)
                .eq("event_type", "analysis")
                .gte("start_time", dateStr + "T00:00:00+09:00")
                .lte("start_time", dateStr + "T23:59:59+09:00")
                .order("start_time", { ascending: true });

            if (currentRole === 'athlete' && user) {
                scheduleQuery = scheduleQuery.eq("user_id", user.id);
            }

            const { data: scheduleData, error: scheduleError } = await scheduleQuery;
            if (!scheduleError && scheduleData) {
                const formattedSchedules = scheduleData.map((item: any) => {
                    const timeStr = `${new Date(item.start_time).toLocaleTimeString('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' })}~${new Date(item.end_time).toLocaleTimeString('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' })}`;

                    return {
                        id: item.id,
                        playerName: item.users?.name || "알수없음",
                        title: item.title,
                        time: timeStr,
                        type: item.event_type,
                        status: item.status || "scheduled"
                    };
                });
                setTodaySchedule(formattedSchedules);
            }

            setIsLoading(false);
        };

        fetchData();
    }, []);

    // New useEffect for Server-side Pagination
    useEffect(() => {
        if (isLoading) return; // Wait until initial setup is done

        const fetchFilteredLessons = async () => {
            const supabase = createClient();
            let query = supabase
                .from("records")
                .select(`
                    id, type, category, title, content, is_corrected, created_at, connected_lesson_id, user_id,
                    users!records_user_id_fkey(name),
                    coach:users!records_coach_id_fkey(name)
                `, { count: 'exact' })
                .eq("type", "analysis");

            const ALLOWED_CATEGORIES = ["shot", "approach", "putt"];
            if (activeFilter !== "all") {
                query = query.eq("category", activeFilter);
            } else {
                query = query.in("category", ALLOWED_CATEGORIES);
            }

            query = query.order("created_at", { ascending: false }).limit(displayLimit);

            const { data: lessonsData, error: lessonsError, count } = await query;
            if (lessonsError || !lessonsData) return;

            setTotalLessonCount(count || 0);

            const formatted: LessonData[] = lessonsData.map((item: any) => ({
                id: item.id,
                type: item.category as LessonType,
                title: item.title || "",
                playerName: item.users?.name || "Unknown",
                coachName: item.coach?.name || "Unknown",
                comment: item.content || "",
                date: item.created_at ? new Date(item.created_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' }) : "",
                is_corrected: item.is_corrected,
                created_at: item.created_at,
            }));

            setRealLessons(formatted);
        };

        fetchFilteredLessons();
    }, [activeFilter, displayLimit, isLoading]);

    const [scrollRestored, setScrollRestored] = useState(false);

    // Save filter state to sessionStorage whenever it changes
    useEffect(() => {
        // Skip saving if athletes haven't loaded yet to avoid overwriting with empty state
        if (allAthletes.length === 0) return;

        try {
            sessionStorage.setItem("gla_analysis_filter", JSON.stringify({
                activeFilter,
                resultSearchQuery,
                displayLimit,
                viewMode
            }));
        } catch (e) {
            console.warn("Failed to save analysis filter", e);
        }
    }, [activeFilter, resultSearchQuery, displayLimit, viewMode, allAthletes]);

    // Scroll Preservation logic is now handled in LessonTable's handleRowClick

    // Restore scroll after data is loaded and rendered
    useEffect(() => {
        if (!isLoading && !scrollRestored) {
            const savedScroll = sessionStorage.getItem("gla_analysis_scroll");
            if (savedScroll) {
                setTimeout(() => {
                    requestAnimationFrame(() => {
                        window.scrollTo({ top: parseInt(savedScroll, 10), behavior: 'auto' });
                    });
                }, 200);
            }
            setScrollRestored(true);
        }
    }, [isLoading, scrollRestored]);

    // Flat lessons (No Thread View)
    const groupedLessons = useMemo(() => {
        const allowedCategories = new Set(["shot", "approach", "putt"]);
        const filtered = realLessons.filter(l => {
            const typeMatch = activeFilter === "all" ? allowedCategories.has(l.type) : l.type === activeFilter;
            const q = resultSearchQuery.trim().toLowerCase();
            const searchMatch = !q || [
                l.title,
                (l.comment || "").replace(/<[^>]+>/g, " "),
                l.playerName,
                l.coachName,
            ].some((field) => (field || "").toLowerCase().includes(q));

            return typeMatch && searchMatch;
        });

        return filtered.map(l => ({ ...l, subLessons: [] })).sort((a, b) => {
            const dateA = new Date(a.created_at || a.date).getTime();
            const dateB = new Date(b.created_at || b.date).getTime();
            return dateB - dateA;
        });
    }, [realLessons, activeFilter, resultSearchQuery]);

    const displayedLessons = useMemo(() => {
        return groupedLessons.slice(0, displayLimit);
    }, [groupedLessons, displayLimit]);

    const filteredTodaySchedule = useMemo(() => {
        if (activeFilter === "all") return todaySchedule;
        return (todaySchedule as any[]).filter(item =>
            item.type === activeFilter || item.type === "lesson"
        );
    }, [todaySchedule, activeFilter]);

    return (
        <div className="p-4 sm:p-8 max-w-4xl mx-auto">
            <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2">
                    <LineChart size={24} className="text-brand-navy dark:text-brand-navy-light shrink-0" />
                    <PageTitle>Analysis</PageTitle>
                </div>
                {(userRole === 'coach' || userRole === 'admin' || userRole === 'headquarter' || userRole === 'office') && (
                    <div className="flex items-center gap-2 shrink-0">
                        <button
                            onClick={() => setIsPlayerHistoryModalOpen(true)}
                            className="bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 w-10 h-10 rounded-xl flex items-center justify-center transition-all shadow-sm active:scale-95"
                            title="선수별 분석 히스토리 검색"
                        >
                            <Search size={18} />
                        </button>
                        <Link
                            href="/analysis/create"
                            className="bg-brand-red hover:bg-brand-red-dark text-white px-5 py-2 rounded-xl text-sm font-bold transition-all shadow-sm active:scale-95 flex items-center gap-1.5"
                        >
                            <Plus size={18} />
                            작성
                        </Link>
                    </div>
                )}
            </div>

            <PlayerLessonHistoryModal
                isOpen={isPlayerHistoryModalOpen}
                onClose={() => {
                    setIsPlayerHistoryModalOpen(false);
                    sessionStorage.removeItem('openPlayerLessonHistoryModal');
                }}
                allAthletes={allAthletes}
                mode="analysis"
            />

            {/* ── Filter Buttons ── */}
            <CategoryTabs options={filterButtons} value={activeFilter} onChange={setActiveFilter} />

            {/* ── Lesson Table ── */}
            <section>
                <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-3">
                        <SectionTitle>
                            조회 결과
                        </SectionTitle>
                        <div className="flex items-center bg-white dark:bg-zinc-900 p-1 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
                            <button
                                onClick={() => setViewMode("list")}
                                className={cn(
                                    "px-4 py-1.5 rounded-lg text-xs font-bold transition-all duration-200",
                                    viewMode === "list"
                                        ? "bg-brand-navy text-white shadow-sm"
                                        : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100"
                                )}
                            >
                                리스트
                            </button>
                            <button
                                onClick={() => setViewMode("content")}
                                className={cn(
                                    "px-4 py-1.5 rounded-lg text-xs font-bold transition-all duration-200",
                                    viewMode === "content"
                                        ? "bg-brand-navy text-white shadow-sm"
                                        : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100"
                                )}
                            >
                                내용
                            </button>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => setIsResultSearchOpen((prev) => !prev)}
                        className={cn(
                            "inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all shadow-sm shrink-0",
                            isResultSearchOpen || resultSearchQuery
                                ? "bg-brand-navy border-brand-navy text-white"
                                : "bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-zinc-300"
                        )}
                    >
                        <Search size={14} />
                        검색
                    </button>
                </div>
                {(isResultSearchOpen || resultSearchQuery) && (
                    <div className="relative mb-4">
                        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                        <input
                            type="text"
                            value={resultSearchQuery}
                            onChange={(e) => setResultSearchQuery(e.target.value)}
                            placeholder="제목, 내용, 선수명, 코치명 검색..."
                            className="w-full pl-10 pr-9 py-2.5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-brand-navy/30 shadow-sm"
                        />
                        {resultSearchQuery && (
                            <button
                                type="button"
                                onClick={() => setResultSearchQuery("")}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                            >
                                <X size={15} />
                            </button>
                        )}
                    </div>
                )}
                <div className="mt-2">
                    {displayedLessons.length > 0 ? (
                        <>
                            <LessonTable
                                lessons={displayedLessons}
                                totalCount={totalLessonCount}
                                viewMode={viewMode}
                                userRole={userRole}
                                basePath="/analysis"
                                feedbackCounts={userRole && ["coach", "trainer", "head_coach", "admin", "headquarter", "office", "super_admin", "superadmin"].includes(userRole) ? feedbackCounts : undefined}
                            />
                            {totalLessonCount > displayLimit && (
                                <div className="mt-6 flex justify-center">
                                    <button
                                        onClick={() => setDisplayLimit(prev => prev + 20)}
                                        className="px-6 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-semibold text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-all active:scale-95"
                                    >
                                        더 보기 ({totalLessonCount - displayLimit > 0 ? totalLessonCount - displayLimit : 0}건 남음)
                                    </button>
                                </div>
                            )}
                        </>
                    ) : (
                        <p className="text-zinc-400 text-sm text-center py-8">
                            조건에 맞는 분석이 없습니다.
                        </p>
                    )}
                </div>
            </section >
        </div >
    );
}
