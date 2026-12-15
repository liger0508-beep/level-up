"use client";

export const dynamic = "force-dynamic";

import { useState, useEffect, useMemo, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { 
    Users, 
    Calendar, 
    UserCheck, 
    UserPlus, 
    ChevronRight, 
    ChevronDown,
    Check,
    ArrowRightLeft, 
    Clock, 
    MapPin,
    Search,
    Filter
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
    fetchEffectiveMonthlyAssignments,
    ensureMonthMaterialized,
} from "@/lib/assignment-sync";
import { isTrainerName } from "@/lib/regular-feedback";
import { format, addMonths, getDate, startOfMonth, lastDayOfMonth } from "date-fns";
import { ko } from "date-fns/locale";

// --- Types ---
interface User {
    id: string;
    name: string;
    role: string;
    branch: string;
    avatar_url?: string;
}

interface Assignment {
    id: string;
    athlete_id: string;
    coach_id: string;
    month: string;
    branch: string;
    coach?: User;
    athlete?: User;
}

function AssignDropdown({
    value,
    options,
    onChange,
}: {
    value: string;
    options: { id: string; name: string }[];
    onChange: (newValue: string) => void;
}) {
    const [open, setOpen] = useState(false);
    const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
        top: 0,
        left: 0,
        width: 112,
    });
    const btnRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);

    const selectedOption = options.find((o) => o.id === value);

    const handleToggle = () => {
        if (!open && btnRef.current) {
            const rect = btnRef.current.getBoundingClientRect();
            const menuWidth = Math.max(rect.width, 128);
            const maxLeft = typeof window !== "undefined" ? window.innerWidth - menuWidth - 12 : rect.left;
            setCoords({
                top: rect.bottom + 4,
                left: Math.max(8, Math.min(rect.left, maxLeft)),
                width: menuWidth,
            });
        }
        setOpen((prev) => !prev);
    };

    useEffect(() => {
        if (!open) return;
        const handleOutside = (e: MouseEvent | TouchEvent) => {
            const target = e.target as Node;
            if (
                btnRef.current &&
                !btnRef.current.contains(target) &&
                menuRef.current &&
                !menuRef.current.contains(target)
            ) {
                setOpen(false);
            }
        };
        const handleScroll = (e: Event) => {
            if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
            setOpen(false);
        };
        document.addEventListener("mousedown", handleOutside);
        document.addEventListener("touchstart", handleOutside);
        window.addEventListener("scroll", handleScroll, true);
        return () => {
            document.removeEventListener("mousedown", handleOutside);
            document.removeEventListener("touchstart", handleOutside);
            window.removeEventListener("scroll", handleScroll, true);
        };
    }, [open]);

    return (
        <>
            <button
                ref={btnRef}
                type="button"
                onClick={handleToggle}
                className="mx-auto flex items-center justify-between gap-1 text-xs sm:text-sm font-bold text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg px-2 py-1 focus:outline-none focus:ring-1 focus:ring-brand-navy/20 w-full max-w-[96px] sm:max-w-[120px] cursor-pointer"
            >
                <span className="flex-1 text-center truncate">
                    {selectedOption ? selectedOption.name : "미지정"}
                </span>
                <ChevronDown size={13} className={cn("text-zinc-400 shrink-0 transition-transform", open && "rotate-180")} />
            </button>

            {open && (
                <div
                    ref={menuRef}
                    style={{ top: coords.top, left: coords.left, width: coords.width }}
                    className="fixed z-50 max-h-60 overflow-y-auto rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-xl py-1"
                >
                    <button
                        type="button"
                        onClick={() => {
                            onChange("");
                            setOpen(false);
                        }}
                        className={cn(
                            "w-full flex items-center justify-between px-3 py-2 text-xs sm:text-sm text-left hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors",
                            value === "" ? "font-bold text-brand-navy dark:text-brand-navy-light bg-zinc-50/70 dark:bg-zinc-800/50" : "font-medium text-zinc-600 dark:text-zinc-300"
                        )}
                    >
                        <span>미지정</span>
                        {value === "" && <Check size={13} />}
                    </button>
                    {options.map((opt) => (
                        <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                                onChange(opt.id);
                                setOpen(false);
                            }}
                            className={cn(
                                "w-full flex items-center justify-between px-3 py-2 text-xs sm:text-sm text-left hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors",
                                value === opt.id ? "font-bold text-brand-navy dark:text-brand-navy-light bg-zinc-50/70 dark:bg-zinc-800/50" : "font-medium text-zinc-700 dark:text-zinc-200"
                            )}
                        >
                            <span className="truncate">{opt.name}</span>
                            {value === opt.id && <Check size={13} className="shrink-0" />}
                        </button>
                    ))}
                </div>
            )}
        </>
    );
}

export default function AssignedAthletesPage() {
    const supabase = createClient();
    const [user, setUser] = useState<User | null>(null);
    const [assignments, setAssignments] = useState<Assignment[]>([]);
    const [coaches, setCoaches] = useState<User[]>([]);
    const [athletes, setAthletes] = useState<User[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [selectedMonth, setSelectedMonth] = useState(format(new Date(), "yyyy-MM"));
    const [branchFilter, setBranchFilter] = useState("all");
    const [staffFilter, setStaffFilter] = useState<"all" | "coach" | "trainer">("all");
    const [trainerAssignments, setTrainerAssignments] = useState<{ athlete_id: string; trainer_id: string; month: string; branch: string }[]>([]);
    const [searchQuery, setSearchQuery] = useState("");

    // Date logic
    const today = new Date();
    const dayOfMonth = getDate(today);
    const isSelectionPeriod = dayOfMonth >= 27 && dayOfMonth <= 31;
    const nextMonth = format(addMonths(today, 1), "yyyy-MM");
    const currentMonthLabel = format(today, "MMMM", { locale: ko });
    const nextMonthLabel = format(addMonths(today, 1), "MMMM", { locale: ko });

    useEffect(() => {
        const initialize = async () => {
            setIsLoading(true);
            try {
                // 1. Get current user
                const { data: { user: authUser } } = await supabase.auth.getUser();
                if (!authUser) return;

                const { data: profile } = await supabase
                    .from('users')
                    .select('id, name, role, branch')
                    .eq('id', authUser.id)
                    .single();
                
                setUser(profile);

                // 2. Fetch all coaches (for selection or admin view)
                const { data: coachesData } = await supabase
                    .from('users')
                    .select('id, name, role, branch, status')
                    .in('role', ['coach', 'admin', 'head_coach', 'office', 'headquarter']);
                setCoaches((coachesData || []).filter((c: any) => c.status !== '휴직' && c.status !== '퇴직'));

                // 3. Fetch all athletes (for management view)
                if (profile?.role === 'admin' || profile?.role === 'coach' || profile?.role === 'head_coach' || profile?.role === 'office' || profile?.role === 'headquarter') {
                    const { data: athletesData } = await supabase
                        .from('users')
                        .select('id, name, role, branch')
                        .eq('role', 'athlete')
                        .eq('status', '등록')
                        .order('name');
                    setAthletes(athletesData || []);
                }

                // 4. Fetch assignments
                await fetchAssignments(selectedMonth);

            } catch (err) {
                console.error("Initialization error:", err);
            } finally {
                setIsLoading(false);
            }
        };

        initialize();
    }, [selectedMonth]);

    const fetchAssignments = async (month: string) => {
        const [{ rows }, tRes] = await Promise.all([
            fetchEffectiveMonthlyAssignments(supabase, month, true),
            fetch(`/api/admin/trainer-assignments?month=${encodeURIComponent(month)}`, { cache: "no-store" })
                .then((r) => r.json())
                .catch(() => ({ assignments: [] })),
        ]);
        setAssignments(rows as any);
        setTrainerAssignments(Array.isArray(tRes?.assignments) ? tRes.assignments : []);
    };

    const handleAdminAssignTrainer = async (athlete: User, trainerId: string) => {
        if (!user || !['admin', 'head_coach', 'office', 'headquarter'].includes(user.role)) return;
        try {
            const res = await fetch('/api/admin/trainer-assignments', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    athleteId: athlete.id,
                    trainerId,
                    month: selectedMonth,
                    branch: athlete.branch || '전체',
                }),
            });
            const json = await res.json();
            if (!res.ok) {
                alert(json.error || '트레이너 지정에 실패했습니다.');
                return;
            }
            if (Array.isArray(json.assignments)) {
                setTrainerAssignments(json.assignments);
            }
        } catch (err: any) {
            alert(`트레이너 지정 실패: ${err.message}`);
        }
    };

    const handleSelectCoach = async (coachId: string) => {
        if (!user || user.role !== 'athlete') return;
        if (!isSelectionPeriod) {
            alert("지정 기간(매월 27~30일)이 아닙니다.");
            return;
        }

        const monthToAssign = nextMonth;
        const payload = {
            athlete_id: user.id,
            coach_id: coachId,
            month: monthToAssign,
            branch: user.branch || "전체"
        };

        try {
            console.log("Attempting coach selection with payload:", payload);
            
            if (!coachId) {
                const { error } = await supabase
                    .from('monthly_assignments')
                    .delete()
                    .eq('athlete_id', user.id)
                    .eq('month', monthToAssign);
                
                if (error) throw error;
            } else {
                // Re-check count before saving to prevent race conditions
                const { data: latestAssignments } = await supabase
                    .from("monthly_assignments")
                    .select("id")
                    .eq("coach_id", coachId)
                    .eq("month", monthToAssign);
                    
                if (latestAssignments && latestAssignments.length >= 7) {
                    alert("선택하신 코치님은 이미 최대 정원(7명)이 마감되었습니다. 다른 코치님을 선택해 주세요.");
                    await fetchAssignments(selectedMonth); // Refresh list
                    return;
                }

                const { error } = await supabase
                    .from('monthly_assignments')
                    .upsert(payload, { onConflict: 'athlete_id,month' });

                if (error) throw error;
            }
            alert(`${nextMonthLabel} 담임 코치가 지정되었습니다.`);
            fetchAssignments(selectedMonth);
        } catch (err: any) {
            console.error("Selection error DETAILED:", err);
            // Some error objects don't stringify well, let's pick fields manually
            const detailedError = {
                message: err.message || "Unknown error",
                details: err.details || "No details",
                hint: err.hint || "No hint",
                code: err.code || "No code",
                status: err.status || "No status"
            };
            console.error("Selection error object:", detailedError);
            alert(`코치 지정 실패: ${detailedError.message}\n상세: ${detailedError.details}`);
        }
    };

    const handleAdminAssignCoach = async (athlete: User, coachId: string) => {
        if (!user || (user.role !== 'admin' && user.role !== 'head_coach' && user.role !== 'office' && user.role !== 'headquarter')) return;
        
        try {
            // Materialize carried-over assignments before modifying this month
            await ensureMonthMaterialized(supabase, selectedMonth);

            if (!coachId) {
                // If unassigned, delete the record
                const { error } = await supabase
                    .from('monthly_assignments')
                    .delete()
                    .eq('athlete_id', athlete.id)
                    .eq('month', selectedMonth);
                
                if (error) throw error;
            } else {
                // If coach selected, upsert the record
                const { error } = await supabase
                    .from('monthly_assignments')
                    .upsert({
                        athlete_id: athlete.id,
                        coach_id: coachId,
                        month: selectedMonth,
                        branch: athlete.branch || "전체" // Fallback to avoid NOT NULL constraint
                    }, { onConflict: 'athlete_id,month' });

                if (error) throw error;
            }
            fetchAssignments(selectedMonth);
        } catch (err: any) {
            console.error("Admin assignment error FULL DETAILS:", {
                message: err.message,
                details: err.details,
                hint: err.hint,
                code: err.code,
                context: { athleteId: athlete.id, coachId, month: selectedMonth }
            });
            const errorMsg = err.message || (err.error_description) || "권한이 없거나 데이터베이스 오류가 발생했습니다.";
            alert(`코치 지정 실패: ${errorMsg}\n상세: ${err.details || "없음"}\n힌트: ${err.hint || "없음"}`);
        }
    };

    const handleMonthChange = (delta: number) => {
        const current = new Date(selectedMonth + "-01");
        const next = addMonths(current, delta);
        setSelectedMonth(format(next, "yyyy-MM"));
    };

    const filteredAthletesList = useMemo(() => {
        return athletes.filter(a => {
            const matchesBranch = branchFilter === 'all' || a.branch === branchFilter;
            const matchesSearch = !searchQuery || a.name.includes(searchQuery);
            return matchesBranch && matchesSearch;
        });
    }, [athletes, branchFilter, searchQuery]);

    const filteredAssignments = useMemo(() => {
        return assignments.filter(a => {
            const matchesBranch = branchFilter === 'all' || a.branch === branchFilter;
            const matchesSearch = !searchQuery || 
                a.athlete?.name.includes(searchQuery) || 
                a.coach?.name.includes(searchQuery);
            return matchesBranch && matchesSearch;
        });
    }, [assignments, branchFilter, searchQuery]);

    const myNextMonthCoach = useMemo(() => {
        if (user?.role !== 'athlete') return null;
        return assignments.find(a => a.athlete_id === user.id && a.month === nextMonth)?.coach;
    }, [assignments, user, nextMonth]);

    const myCurrentMonthCoach = useMemo(() => {
        if (user?.role !== 'athlete') return null;
        const currentMonth = format(new Date(), "yyyy-MM");
        return assignments.find(a => a.athlete_id === user.id && a.month === currentMonth)?.coach;
    }, [assignments, user]);

    const lessonCoaches = useMemo(
        () => coaches.filter((c) => !isTrainerName(c.name)),
        [coaches]
    );
    const trainers = useMemo(
        () => coaches.filter((c) => isTrainerName(c.name)),
        [coaches]
    );

    const coachStats = useMemo(() => {
        const stats: Record<string, { id: string; name: string; staffType: "coach" | "trainer"; count: number; branch: string; athleteNames: string[] }> = {};

        if (staffFilter === "all" || staffFilter === "coach") {
            filteredAssignments.forEach((a) => {
                if (a.coach_id && a.coach && !isTrainerName(a.coach.name)) {
                    const key = `coach_${a.coach_id}`;
                    if (!stats[key]) {
                        stats[key] = { id: key, name: a.coach.name, staffType: "coach", count: 0, branch: a.coach.branch, athleteNames: [] };
                    }
                    stats[key].count++;
                    if (a.athlete?.name) {
                        stats[key].athleteNames.push(a.athlete.name);
                    }
                }
            });
        }

        if (staffFilter === "all" || staffFilter === "trainer") {
            const athleteMap = new Map(athletes.map((a) => [a.id, a]));
            const trainerMap = new Map(trainers.map((t) => [t.id, t]));
            trainerAssignments.forEach((ta) => {
                const ath = athleteMap.get(ta.athlete_id);
                const tr = trainerMap.get(ta.trainer_id);
                if (!tr || !ath) return;
                const matchesBranch = branchFilter === "all" || ath.branch === branchFilter;
                const matchesSearch = !searchQuery || ath.name.includes(searchQuery) || tr.name.includes(searchQuery);
                if (!matchesBranch || !matchesSearch) return;

                const key = `trainer_${tr.id}`;
                if (!stats[key]) {
                    stats[key] = { id: key, name: tr.name, staffType: "trainer", count: 0, branch: tr.branch, athleteNames: [] };
                }
                stats[key].count++;
                stats[key].athleteNames.push(ath.name);
            });
        }

        return Object.values(stats).sort((a, b) => b.count - a.count);
    }, [filteredAssignments, staffFilter, athletes, trainers, trainerAssignments, branchFilter, searchQuery]);

    // Render for Athlete
    const renderAthleteView = () => {
        if (!user) return null;

        const assignment = assignments.find(a => a.athlete_id === user.id && a.month === selectedMonth);
        const assignedCoach = assignment?.coach;
        
        // Month label
        const monthDate = new Date(selectedMonth + "-01");
        const monthLabel = format(monthDate, "MMMM", { locale: ko });
        const isSelectedMonthNextMonth = selectedMonth === nextMonth;
        const canSelect = isSelectedMonthNextMonth && isSelectionPeriod;
        
        return (
            <div className="space-y-6 max-w-lg mx-auto">
                {/* Status Card */}
                <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 shadow-sm text-center">
                    <div className="inline-flex items-center gap-2 px-4 py-2 bg-zinc-100 dark:bg-zinc-800 rounded-full mb-6">
                        <Calendar size={14} className="text-zinc-500" />
                        <span className="text-sm font-black text-zinc-700 dark:text-zinc-300 uppercase tracking-tight">{monthLabel} 담임 코치</span>
                    </div>

                    <div className="flex flex-col items-center justify-center py-4">
                        {assignedCoach ? (
                            <div className="space-y-3">
                                <div className="w-12 h-12 bg-brand-navy/10 rounded-full flex items-center justify-center mx-auto">
                                    <UserCheck size={24} className="text-brand-navy dark:text-brand-navy-light" />
                                </div>
                                <div>
                                    <p className="text-xl font-black text-zinc-900 dark:text-zinc-50">{assignedCoach.name} 코치</p>
                                    <p className="text-xs font-bold text-zinc-400">{assignedCoach.branch}</p>
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-4 w-full">
                                <p className="text-sm font-black text-zinc-400">{monthLabel} 담임 코치를 지정해 주세요</p>
                                {canSelect ? (
                                    <div className="relative max-w-[200px] mx-auto">
                                        <select
                                            onChange={(e) => handleSelectCoach(e.target.value)}
                                            className="w-full bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700 px-4 py-2.5 rounded-xl text-xs font-black appearance-none text-center cursor-pointer hover:border-brand-navy transition-all shadow-sm"
                                        >
                                            <option value="">코치 선택하기</option>
                                            {coaches
                                                .filter(c => c.branch === user.branch || user.role === 'office' || user.role === 'headquarter' || c.role === 'office' || c.role === 'headquarter' || user.branch === '전체')
                                                .map(coach => {
                                                    const count = assignments.filter(a => a.coach_id === coach.id).length;
                                                    const isFull = count >= 7;
                                                    return (
                                                        <option key={coach.id} value={coach.id} disabled={isFull}>
                                                            {coach.name} 코치 ({coach.branch}) {isFull ? '(마감)' : ''}
                                                        </option>
                                                    );
                                                })
                                            }
                                        </select>
                                        <ChevronRight size={14} className="absolute right-3 top-1/2 -translate-y-1/2 rotate-90 pointer-events-none" />
                                    </div>
                                ) : (
                                    <p className="text-[11px] font-bold text-zinc-300">지정 기간에 가능합니다 (매월 27~말일)</p>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Change Button (If already assigned but still in period) */}
                    {assignedCoach && canSelect && (
                        <div className="mt-6 pt-6 border-t border-zinc-100 dark:border-zinc-800">
                            <select
                                onChange={(e) => handleSelectCoach(e.target.value)}
                                className="inline-flex items-center gap-2 px-3 py-2 bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 rounded-lg text-[11px] font-bold text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 transition-all cursor-pointer"
                            >
                                <option value="">코치 변경하기</option>
                                {coaches
                                    .filter(c => c.branch === user.branch || user.role === 'office' || user.role === 'headquarter' || c.role === 'office' || c.role === 'headquarter' || user.branch === '전체')
                                    .filter(c => c.id !== assignedCoach.id)
                                    .map(coach => {
                                        const count = assignments.filter(a => a.coach_id === coach.id).length;
                                        const isFull = count >= 7;
                                        return (
                                            <option key={coach.id} value={coach.id} disabled={isFull}>
                                                {coach.name} 코치 ({coach.branch}) {isFull ? '(마감)' : ''}
                                            </option>
                                        );
                                    })
                                }
                            </select>
                        </div>
                    )}
                </div>
            </div>
        );
    };

    // Render for Coach/Admin
    const renderManagementView = () => {
        return (
            <div className="space-y-6">
                {/* Coach Assignment Stats */}
                <div className="space-y-4 mb-8">
                    <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 px-1">
                        {staffFilter === "trainer" ? "트레이너별 담당 인원 현황" : staffFilter === "coach" ? "레슨코치별 담당 인원 현황" : "코치 · 트레이너별 담당 인원 현황"}
                    </h3>
                    <div className="flex flex-col gap-3">
                        {coachStats.length > 0 ? (
                            coachStats.map(stat => {
                                const athleteChunks: string[][] = [];
                                const chunkSize = 5;
                                for (let i = 0; i < stat.athleteNames.length; i += chunkSize) {
                                    athleteChunks.push(stat.athleteNames.slice(i, i + chunkSize));
                                }

                                return (
                                    <div key={stat.id} className="flex items-center justify-between p-5 px-8 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl shadow-sm">
                                        <div className="flex flex-col min-w-0 pr-4 flex-1">
                                            <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mb-1.5 flex items-center gap-2 flex-wrap">
                                                <span>{stat.name}</span>
                                                <span className={cn(
                                                    "text-[10px] font-bold px-2 py-0.5 rounded-full",
                                                    stat.staffType === "trainer"
                                                        ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
                                                        : "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                                                )}>
                                                    {stat.staffType === "trainer" ? "트레이너" : "레슨코치"}
                                                </span>
                                                <span className="text-xs font-medium text-zinc-400">({stat.branch})</span>
                                            </p>
                                            <div className="flex flex-col min-h-[3.75rem] justify-start gap-0.5">
                                                {athleteChunks.length > 0 ? (
                                                    athleteChunks.map((chunk, idx) => (
                                                        <p key={idx} className="text-xs text-zinc-500 dark:text-zinc-400 leading-normal">
                                                            {chunk.join(', ')}
                                                        </p>
                                                    ))
                                                ) : (
                                                    <p className="text-xs text-zinc-300 dark:text-zinc-600">담당 선수가 없습니다.</p>
                                                )}
                                            </div>
                                        </div>
                                        <div className="text-lg font-black text-zinc-900 dark:text-zinc-50 shrink-0 self-center pl-4">
                                            {stat.count}명
                                        </div>
                                    </div>
                                );
                            })
                        ) : (
                            <div className="p-8 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-center text-zinc-400 text-sm">
                                배정 내역이 없습니다.
                            </div>
                        )}
                    </div>
                </div>

                {/* Assignment Table */}
                <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-center border-collapse">
                            <thead>
                                <tr className="bg-zinc-50 dark:bg-zinc-800/50 border-b border-zinc-100 dark:border-zinc-800">
                                    <th className="px-1.5 sm:px-4 py-3.5 text-[11px] font-bold text-zinc-400 uppercase tracking-wider text-center">선수</th>
                                    {(staffFilter === "all" || staffFilter === "coach") && (
                                        <th className="px-1.5 sm:px-4 py-3.5 text-[11px] font-bold text-zinc-400 uppercase tracking-wider text-center">레슨코치</th>
                                    )}
                                    {(staffFilter === "all" || staffFilter === "trainer") && (
                                        <th className="px-1.5 sm:px-4 py-3.5 text-[11px] font-bold text-zinc-400 uppercase tracking-wider text-center">트레이너</th>
                                    )}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                                {filteredAthletesList.length > 0 ? (
                                    filteredAthletesList.map(athlete => {
                                        const assignment = assignments.find(a => a.athlete_id === athlete.id);
                                        const assignedCoach = assignment?.coach && !isTrainerName(assignment.coach.name) ? assignment.coach : null;
                                        const trainerAssign = trainerAssignments.find(t => t.athlete_id === athlete.id);
                                        const assignedTrainer = trainerAssign ? trainers.find(t => t.id === trainerAssign.trainer_id) : null;
                                        const canEditAssign = user?.role === 'admin' || user?.role === 'head_coach' || user?.role === 'office' || user?.role === 'headquarter';

                                        return (
                                            <tr key={athlete.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30 transition-colors">
                                                <td className="px-1.5 sm:px-4 py-2.5 text-center">
                                                    <span className="text-xs sm:text-sm font-black text-zinc-900 dark:text-zinc-100 whitespace-nowrap">{athlete.name}</span>
                                                </td>
                                                {(staffFilter === "all" || staffFilter === "coach") && (
                                                    <td className="px-1.5 sm:px-4 py-2.5 text-center">
                                                        {canEditAssign ? (
                                                            <AssignDropdown
                                                                value={assignedCoach?.id || ""}
                                                                options={lessonCoaches.filter(
                                                                    (c) =>
                                                                        c.branch === athlete.branch ||
                                                                        user?.role === "office" ||
                                                                        user?.role === "headquarter" ||
                                                                        c.role === "office" ||
                                                                        c.role === "headquarter"
                                                                )}
                                                                onChange={(val) => handleAdminAssignCoach(athlete, val)}
                                                            />
                                                        ) : (
                                                            <span className="text-xs sm:text-sm font-bold text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                                                                {assignedCoach ? assignedCoach.name : "미지정"}
                                                            </span>
                                                        )}
                                                    </td>
                                                )}
                                                {(staffFilter === "all" || staffFilter === "trainer") && (
                                                    <td className="px-1.5 sm:px-4 py-2.5 text-center">
                                                        {canEditAssign ? (
                                                            <AssignDropdown
                                                                value={assignedTrainer?.id || ""}
                                                                options={trainers}
                                                                onChange={(val) => handleAdminAssignTrainer(athlete, val)}
                                                            />
                                                        ) : (
                                                            <span className="text-xs sm:text-sm font-bold text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                                                                {assignedTrainer ? assignedTrainer.name : "미지정"}
                                                            </span>
                                                        )}
                                                    </td>
                                                )}
                                            </tr>
                                        );
                                    })
                                ) : (
                                    <tr>
                                        <td colSpan={staffFilter === "all" ? 3 : 2} className="px-6 py-16 text-center text-zinc-400 text-sm">
                                            선수 데이터가 없습니다.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        );
    };

    if (isLoading) {
        return <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 flex items-center justify-center">로딩 중...</div>;
    }

    return (
        <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 pb-20">
            <header className="sticky top-0 z-30 bg-zinc-50/80 dark:bg-zinc-950/80 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
                <div className="max-w-5xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-brand-navy rounded-lg text-white">
                            <UserPlus size={20} />
                        </div>
                        <h1 className="text-lg font-black text-zinc-900 dark:text-zinc-50 tracking-tight">
                            담임 선수 배정
                        </h1>
                    </div>
                </div>
            </header>

            <main className="max-w-5xl mx-auto px-4 sm:px-8 py-8">
                {/* Refactored Header Layout: Stacked for clarity on both PC & Mobile */}
                <div className="flex flex-col gap-8 mb-10">
                    {/* 1. Month Navigation Section */}
                    <div className="flex flex-col md:flex-row items-start md:items-center gap-4 bg-white dark:bg-zinc-900 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
                        <div className="flex items-center gap-3">
                            <div className="flex items-center gap-2 px-3 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl">
                                <Calendar size={18} className="text-brand-navy" />
                                <input 
                                    type="month" 
                                    value={selectedMonth}
                                    onChange={(e) => setSelectedMonth(e.target.value)}
                                    className="bg-transparent text-base font-black text-zinc-900 dark:text-zinc-100 focus:outline-none"
                                />
                            </div>
                        </div>
                        
                        <div className="flex items-center gap-2 w-full md:w-auto">
                            <button
                                onClick={() => handleMonthChange(-1)}
                                className="flex-1 md:flex-none px-5 py-2.5 rounded-xl text-xs font-bold transition-all border bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 hover:bg-zinc-50 hover:border-zinc-300"
                            >
                                이전 달
                            </button>
                            <button
                                onClick={() => setSelectedMonth(format(new Date(), "yyyy-MM"))}
                                className={cn(
                                    "flex-1 md:flex-none px-5 py-2.5 rounded-xl text-xs font-bold transition-all border",
                                    selectedMonth === format(new Date(), "yyyy-MM")
                                        ? "bg-brand-navy border-brand-navy text-white shadow-md"
                                        : "bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-500"
                                )}
                            >
                                이번 달
                            </button>
                            <button
                                onClick={() => handleMonthChange(1)}
                                className="flex-1 md:flex-none px-5 py-2.5 rounded-xl text-xs font-bold transition-all border bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 hover:bg-zinc-50 hover:border-zinc-300"
                            >
                                다음 달
                            </button>
                        </div>
                    </div>
                    
                    {/* 2. Branch Filter & Search Section (Only for Admins/Coaches) */}
                    {user?.role !== 'athlete' && (
                        <div className="flex flex-col gap-6">
                            <div className="space-y-3">
                                <div className="flex items-center gap-2 px-1">
                                    <Filter size={14} className="text-zinc-400" />
                                    <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">지점 필터</span>
                                </div>
                                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1 px-0.5">
                                    {["all", "조이마루점", "구미점"].map(b => (
                                        <button
                                            key={b}
                                            onClick={() => setBranchFilter(b)}
                                            className={cn(
                                                "shrink-0 whitespace-nowrap w-[112px] py-2.5 rounded-full text-sm font-black transition-all duration-200 border text-center",
                                                branchFilter === b
                                                    ? "bg-brand-navy text-white shadow-md border-brand-navy scale-105"
                                                    : "bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 hover:border-zinc-300"
                                            )}
                                        >
                                            {b === "all" ? "전체" : b}
                                        </button>
                                    ))}
                                </div>

                                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1 px-0.5">
                                    {([
                                        { value: "all", label: "전체" },
                                        { value: "coach", label: "레슨코치" },
                                        { value: "trainer", label: "트레이너" },
                                    ] as const).map(tab => (
                                        <button
                                            key={tab.value}
                                            type="button"
                                            onClick={() => setStaffFilter(tab.value)}
                                            className={cn(
                                                "shrink-0 whitespace-nowrap w-[112px] py-2 rounded-full text-xs sm:text-sm font-black transition-all duration-200 border text-center cursor-pointer",
                                                staffFilter === tab.value
                                                    ? "bg-brand-navy text-white shadow-md border-brand-navy scale-105"
                                                    : "bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 hover:border-zinc-300"
                                            )}
                                        >
                                            {tab.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="relative w-full">
                                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" size={20} />
                                <input 
                                    type="text"
                                    placeholder="선수 또는 코치 이름으로 검색..."
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    className="w-full pl-12 pr-6 py-4 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-base font-medium focus:outline-none focus:ring-2 focus:ring-brand-navy/40 shadow-sm transition-all placeholder:text-zinc-400"
                                />
                            </div>
                        </div>
                    )}
                </div>

                {user?.role === 'athlete' ? renderAthleteView() : renderManagementView()}
            </main>
        </div>
    );
}
