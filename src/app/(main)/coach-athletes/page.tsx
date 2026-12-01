"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  UserCheck,
  LineChart,
  BookOpen,
  Dumbbell,
  Trophy,
  Calendar,
  MessageSquare,
  Flag,
  LayoutDashboard,
  List,
  Search,
  X,
} from "lucide-react";
import { cn, getKstDateStr } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { fetchEffectiveMonthlyAssignments } from "@/lib/assignment-sync";
import AthleteDashboard from "@/components/coach-athletes/AthleteDashboard";

type ActivityKind =
  | "analysis"
  | "lesson"
  | "training"
  | "challenge"
  | "schedule"
  | "consultation"
  | "score";

interface CoachItem {
  id: string;
  name: string;
  branch?: string;
}

interface AthleteItem {
  id: string;
  name: string;
  branch?: string;
}

interface ActivityItem {
  id: string;
  kind: ActivityKind;
  kindLabel: string;
  title: string;
  athleteId: string;
  athleteName: string;
  actorName: string;
  dateLabel: string;
  sortTime: number;
  href: string;
}

const KIND_META: Record<
  ActivityKind,
  { label: string; icon: typeof BookOpen; iconBg: string; iconColor: string }
> = {
  analysis: {
    label: "분석",
    icon: LineChart,
    iconBg: "bg-orange-50 dark:bg-orange-950/30",
    iconColor: "text-orange-500",
  },
  lesson: {
    label: "레슨",
    icon: BookOpen,
    iconBg: "bg-emerald-50 dark:bg-emerald-950/30",
    iconColor: "text-emerald-500",
  },
  training: {
    label: "훈련",
    icon: Dumbbell,
    iconBg: "bg-indigo-50 dark:bg-indigo-950/30",
    iconColor: "text-indigo-500",
  },
  challenge: {
    label: "챌린지",
    icon: Trophy,
    iconBg: "bg-amber-50 dark:bg-amber-950/30",
    iconColor: "text-amber-500",
  },
  schedule: {
    label: "스케쥴예약",
    icon: Calendar,
    iconBg: "bg-sky-50 dark:bg-sky-950/30",
    iconColor: "text-sky-500",
  },
  consultation: {
    label: "상담",
    icon: MessageSquare,
    iconBg: "bg-purple-50 dark:bg-purple-950/30",
    iconColor: "text-purple-500",
  },
  score: {
    label: "스코어",
    icon: Flag,
    iconBg: "bg-rose-50 dark:bg-rose-950/30",
    iconColor: "text-rose-500",
  },
};

function formatShortDate(raw?: string | null): string {
  if (!raw) return "-";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw).slice(0, 10);
  const kst = new Date(d.toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
  const mm = String(kst.getMonth() + 1).padStart(2, "0");
  const dd = String(kst.getDate()).padStart(2, "0");
  return `${mm}.${dd}`;
}

function formatScheduleDateTime(raw?: string | null): string {
  if (!raw) return "-";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw).slice(0, 16);
  const kst = new Date(d.toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
  const mm = String(kst.getMonth() + 1).padStart(2, "0");
  const dd = String(kst.getDate()).padStart(2, "0");
  const hh = String(kst.getHours()).padStart(2, "0");
  const min = String(kst.getMinutes()).padStart(2, "0");
  return `${mm}/${dd} ${hh}:${min}`;
}

const SCHEDULE_EVENT_LABELS: Record<string, string> = {
  analysis: "분석",
  lesson: "레슨",
  training: "훈련",
  consultation: "상담",
  other: "기타",
};

function stripAthleteName(rawTitle: string | null | undefined, athleteName: string): string {
  if (!rawTitle) return "";
  let text = rawTitle;
  if (athleteName) {
    text = text.split(athleteName).join("");
  }
  return text
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s·\-/|]+|[\s·\-/|]+$/g, "")
    .trim();
}

export default function CoachAthletesPage() {
  const router = useRouter();
  const supabase = createClient();

  const [initLoading, setInitLoading] = useState(true);
  const [feedLoading, setFeedLoading] = useState(false);

  const [coaches, setCoaches] = useState<CoachItem[]>([]);
  const [athletesMap, setAthletesMap] = useState<Record<string, AthleteItem>>({});
  const [assignments, setAssignments] = useState<{ coach_id: string; athlete_id: string }[]>([]);

  const [selectedCoachId, setSelectedCoachId] = useState<string>("");
  const [currentUserRole, setCurrentUserRole] = useState<string | null>(null);
  const [selectedAthleteId, setSelectedAthleteId] = useState<string>("");
  const [viewMode, setViewMode] = useState<"dashboard" | "activities">("dashboard");
  const [selectedKind, setSelectedKind] = useState<ActivityKind | "all">("all");
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const pendingSearchedAthleteRef = useRef<string | null>(null);

  // Initial load: current user, coaches, active athletes, assignments
  useEffect(() => {
    async function init() {
      setInitLoading(true);
      try {
        const [
          { data: authRes },
          { data: coachesData },
          { data: athletesData },
          { rows: assignData },
        ] = await Promise.all([
          supabase.auth.getUser(),
          supabase
            .from("users")
            .select("id, name, branch, status")
            .eq("role", "coach")
            .order("name"),
          supabase
            .from("users")
            .select("id, name, branch")
            .eq("role", "athlete")
            .eq("status", "등록")
            .order("name"),
          fetchEffectiveMonthlyAssignments(supabase, getKstDateStr().slice(0, 7)),
        ]);

        const aMap: Record<string, AthleteItem> = {};
        (athletesData || []).forEach((a: any) => {
          aMap[a.id] = { id: a.id, name: a.name, branch: a.branch };
        });
        setAthletesMap(aMap);

        const validAssignments = (assignData || []).filter(
          (x: any) => x.coach_id && x.athlete_id && aMap[x.athlete_id]
        );
        setAssignments(validAssignments);

        const assignedCoachIds = new Set(validAssignments.map((x: any) => x.coach_id));

        const cleanCoaches: CoachItem[] = (coachesData || []).filter(
          (c: any) =>
            c.status !== "휴직" &&
            c.status !== "퇴직" &&
            c.status !== "비활성화" &&
            c.name !== "슈퍼관리자" &&
            c.name !== "전체 관리자" &&
            c.name !== "성시우" &&
            c.name !== "성시우 감독" &&
            assignedCoachIds.has(c.id)
        );
        setCoaches(cleanCoaches);

        const uid = authRes?.user?.id;
        if (uid) {
          const { data: meData } = await supabase
            .from("users")
            .select("role")
            .eq("id", uid)
            .maybeSingle();
          setCurrentUserRole(meData?.role || null);
        }
        let restoredCoachId = "";
        let restoredAthleteId = "";
        try {
          const rawSaved = sessionStorage.getItem("coach_athletes_selection_v1");
          if (rawSaved) {
            const parsed = JSON.parse(rawSaved);
            if (parsed?.selectedCoachId && cleanCoaches.some((c) => c.id === parsed.selectedCoachId)) {
              restoredCoachId = parsed.selectedCoachId;
              const validAssign = (assignData || []).some(
                (x: any) => x.coach_id === restoredCoachId && x.athlete_id === parsed.selectedAthleteId
              );
              if (parsed?.selectedAthleteId && validAssign && aMap[parsed.selectedAthleteId]) {
                restoredAthleteId = parsed.selectedAthleteId;
              }
            }
          }
        } catch {
          // ignore storage errors
        }

        const isSelfCoach = cleanCoaches.some((c) => c.id === uid);
        if (restoredCoachId) {
          setSelectedCoachId(restoredCoachId);
          if (restoredAthleteId) {
            setSelectedAthleteId(restoredAthleteId);
          }
        } else if (isSelfCoach && uid) {
          setSelectedCoachId(uid);
        } else if (cleanCoaches.length > 0) {
          setSelectedCoachId(cleanCoaches[0].id);
        }
      } catch (err) {
        console.error("Failed to initialize coach athletes page:", err);
      } finally {
        setInitLoading(false);
      }
    }
    init();
  }, []);

  // Athletes assigned to the selected coach (only active)
  const assignedAthletes = useMemo(() => {
    if (!selectedCoachId) return [];
    const ids = assignments
      .filter((a) => a.coach_id === selectedCoachId)
      .map((a) => a.athlete_id);
    const unique = Array.from(new Set(ids));
    return unique
      .map((id) => athletesMap[id])
      .filter(Boolean)
      .sort((a, b) => a.name.localeCompare(b.name, "ko"));
  }, [selectedCoachId, assignments, athletesMap]);

  // Select the first assigned athlete when coach changes or athletes load
  useEffect(() => {
    const pendingId = pendingSearchedAthleteRef.current;
    if (pendingId) {
      if (assignedAthletes.some((a) => a.id === pendingId)) {
        pendingSearchedAthleteRef.current = null;
        setSelectedAthleteId(pendingId);
        return;
      }
      if (!selectedCoachId && athletesMap[pendingId]) {
        return;
      }
    }
    if (assignedAthletes.length > 0) {
      setSelectedAthleteId((prev) =>
        assignedAthletes.some((a) => a.id === prev) ? prev : assignedAthletes[0].id
      );
    } else {
      setSelectedAthleteId("");
    }
  }, [selectedCoachId, assignedAthletes, athletesMap]);

  // Close search popover when clicking outside
  useEffect(() => {
    if (!searchOpen) return;
    function handleOutside(e: MouseEvent) {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setSearchOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [searchOpen]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const allAthletes = Object.values(athletesMap).sort((a, b) =>
      a.name.localeCompare(b.name, "ko")
    );
    const filtered = q
      ? allAthletes.filter((a) => a.name.toLowerCase().includes(q))
      : allAthletes;
    return filtered.slice(0, 30).map((athlete) => {
      const assign = assignments.find(
        (x) => x.athlete_id === athlete.id && coaches.some((c) => c.id === x.coach_id)
      );
      const coach = assign ? coaches.find((c) => c.id === assign.coach_id) : undefined;
      return {
        athlete,
        coachId: coach?.id || "",
        coachName: coach?.name || "",
      };
    });
  }, [searchQuery, athletesMap, assignments, coaches]);

  function handleSelectSearchedAthlete(athleteId: string, coachId: string) {
    pendingSearchedAthleteRef.current = athleteId;
    setSelectedCoachId(coachId);
    setSelectedAthleteId(athleteId);
    setSearchQuery("");
    setSearchOpen(false);
  }

  // Persist selected coach and athlete across detail navigation & back
  useEffect(() => {
    if (initLoading) return;
    try {
      sessionStorage.setItem(
        "coach_athletes_selection_v1",
        JSON.stringify({ selectedCoachId, selectedAthleteId })
      );
    } catch {
      // ignore storage errors
    }
  }, [initLoading, selectedCoachId, selectedAthleteId]);

  // Default to dashboard view whenever an athlete is selected
  useEffect(() => {
    if (selectedAthleteId) {
      setViewMode("dashboard");
    }
  }, [selectedAthleteId]);

  const targetAthleteIds = useMemo(() => {
    if (selectedAthleteId) {
      return assignedAthletes.some((a) => a.id === selectedAthleteId)
        ? [selectedAthleteId]
        : [];
    }
    return [];
  }, [assignedAthletes, selectedAthleteId]);

  // Fetch all recent activities for targetAthleteIds (only when viewing activities)
  useEffect(() => {
    if (initLoading) return;
    if (selectedAthleteId && viewMode === "dashboard") {
      return;
    }
    if (targetAthleteIds.length === 0) {
      setActivities([]);
      return;
    }

    let cancelled = false;
    async function loadActivities() {
      setFeedLoading(true);
      try {
        const [
          { data: recordsData },
          { data: challengesData },
          { data: schedulesData },
          { data: consultationsData },
          { data: scorecardsData },
        ] = await Promise.all([
          supabase
            .from("records")
            .select(
              "id, user_id, type, category, title, created_at, inserted_at, coach:users!records_coach_id_fkey(name)"
            )
            .in("user_id", targetAthleteIds)
            .in("type", ["analysis", "lesson", "training"])
            .order("created_at", { ascending: false })
            .limit(60),
          supabase
            .from("test_sessions")
            .select(
              "id, user_id, category, title, total_score, created_at, coach:users!test_sessions_coach_id_fkey(name)"
            )
            .in("user_id", targetAthleteIds)
            .order("created_at", { ascending: false })
            .limit(40),
          supabase
            .from("schedules")
            .select(
              "id, user_id, title, event_type, start_time, created_at, creator:users!schedules_creator_id_fkey(name)"
            )
            .in("user_id", targetAthleteIds)
            .order("created_at", { ascending: false })
            .limit(40),
          supabase
            .from("consultations")
            .select("id, user_id, date, title, coach_name, created_at")
            .in("user_id", targetAthleteIds)
            .order("created_at", { ascending: false })
            .limit(40),
          supabase
            .from("scorecards")
            .select("id, athlete_id, round_date, course_name, total_score, created_at")
            .in("athlete_id", targetAthleteIds)
            .order("created_at", { ascending: false })
            .limit(40),
        ]);

        if (cancelled) return;

        const items: ActivityItem[] = [];

        (recordsData || []).forEach((r: any) => {
          const athlete = athletesMap[r.user_id];
          if (!athlete) return;
          const kind: ActivityKind =
            r.type === "analysis"
              ? "analysis"
              : r.type === "training"
              ? "training"
              : "lesson";
          const href =
            kind === "analysis"
              ? `/analysis/${r.id}`
              : kind === "training"
              ? `/training/${r.id}`
              : `/lessons/${r.id}`;
          const ts = new Date(r.inserted_at || r.created_at).getTime() || 0;
          const cleanTitle = stripAthleteName(r.title, athlete.name);
          const categoryLabel =
            r.category && r.category !== "all"
              ? r.category.charAt(0).toUpperCase() + r.category.slice(1)
              : "";
          const displayTitle = categoryLabel
            ? cleanTitle && cleanTitle.toLowerCase() !== categoryLabel.toLowerCase()
              ? `${categoryLabel} · ${cleanTitle}`
              : categoryLabel
            : cleanTitle || KIND_META[kind].label;

          items.push({
            id: `rec-${r.id}`,
            kind,
            kindLabel: KIND_META[kind].label,
            title: displayTitle,
            athleteId: athlete.id,
            athleteName: athlete.name,
            actorName: r.coach?.name || "-",
            dateLabel: formatShortDate(r.inserted_at || r.created_at),
            sortTime: ts,
            href,
          });
        });

        (challengesData || []).forEach((t: any) => {
          const athlete = athletesMap[t.user_id];
          if (!athlete) return;
          const ts = new Date(t.created_at).getTime() || 0;
          const cleanTitle = stripAthleteName(t.title, athlete.name);
          items.push({
            id: `chg-${t.id}`,
            kind: "challenge",
            kindLabel: KIND_META.challenge.label,
            title: cleanTitle || t.category || "챌린지",
            athleteId: athlete.id,
            athleteName: athlete.name,
            actorName: t.coach?.name || "-",
            dateLabel: formatShortDate(t.created_at),
            sortTime: ts,
            href: `/training/challenges/${t.id}`,
          });
        });

        (schedulesData || []).forEach((s: any) => {
          const athlete = athletesMap[s.user_id];
          if (!athlete) return;
          const ts = new Date(s.created_at || s.start_time).getTime() || 0;
          const cleanTitle = stripAthleteName(s.title, athlete.name).replace(/^\[(.*?)\]$/, "$1");
          const typeLabel =
            SCHEDULE_EVENT_LABELS[s.event_type] || cleanTitle || "예약";
          items.push({
            id: `sch-${s.id}`,
            kind: "schedule",
            kindLabel: KIND_META.schedule.label,
            title: `${typeLabel}-${formatScheduleDateTime(s.start_time)}`,
            athleteId: athlete.id,
            athleteName: athlete.name,
            actorName: s.creator?.name || "-",
            dateLabel: formatShortDate(s.created_at || s.start_time),
            sortTime: ts,
            href: "/schedule",
          });
        });

        (consultationsData || []).forEach((c: any) => {
          const athlete = athletesMap[c.user_id];
          if (!athlete) return;
          const ts = new Date(c.created_at || c.date).getTime() || 0;
          const cleanTitle = stripAthleteName(c.title, athlete.name);
          items.push({
            id: `con-${c.id}`,
            kind: "consultation",
            kindLabel: KIND_META.consultation.label,
            title: cleanTitle || "상담 일지",
            athleteId: athlete.id,
            athleteName: athlete.name,
            actorName: c.coach_name || "-",
            dateLabel: formatShortDate(c.date || c.created_at),
            sortTime: ts,
            href: `/consultations/${c.id}`,
          });
        });

        (scorecardsData || []).forEach((sc: any) => {
          const athlete = athletesMap[sc.athlete_id];
          if (!athlete) return;
          const ts = new Date(sc.created_at || sc.round_date).getTime() || 0;
          items.push({
            id: `sco-${sc.id}`,
            kind: "score",
            kindLabel: KIND_META.score.label,
            title: `${sc.course_name || "라운드"}${sc.total_score ? ` (${sc.total_score}타)` : ""}`,
            athleteId: athlete.id,
            athleteName: athlete.name,
            actorName: athlete.name,
            dateLabel: formatShortDate(sc.round_date || sc.created_at),
            sortTime: ts,
            href: `/scores/${sc.id}`,
          });
        });

        items.sort((a, b) => b.sortTime - a.sortTime);
        setActivities(items);
      } catch (err) {
        console.error("Failed to fetch coach athletes activities:", err);
      } finally {
        if (!cancelled) setFeedLoading(false);
      }
    }

    loadActivities();
    return () => {
      cancelled = true;
    };
  }, [initLoading, targetAthleteIds, athletesMap, selectedAthleteId, viewMode]);

  const visibleActivities = useMemo(() => {
    if (selectedKind === "all") return activities;
    return activities.filter((item) => item.kind === selectedKind);
  }, [activities, selectedKind]);

  if (initLoading) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-brand-navy border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 pb-24">
      <main className="max-w-5xl mx-auto px-4 sm:px-8 py-10 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 shrink-0">
            <UserCheck size={24} className="text-brand-navy dark:text-brand-navy-light shrink-0" />
            <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50 tracking-tight">
              Board
            </h1>
          </div>

          <div ref={searchContainerRef} className="relative flex items-center justify-end">
            {!searchOpen ? (
              <button
                type="button"
                onClick={() => {
                  setSearchOpen(true);
                  setTimeout(() => searchInputRef.current?.focus(), 0);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm font-semibold bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 shadow-sm transition-all cursor-pointer"
              >
                <Search size={14} />
                검색
              </button>
            ) : (
              <div className="flex items-center gap-1.5 bg-white dark:bg-zinc-900 border border-brand-navy/40 dark:border-brand-navy-light/40 rounded-full px-3 py-1.5 shadow-sm w-52 sm:w-64">
                <Search size={14} className="text-zinc-400 shrink-0" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setSearchOpen(false);
                      setSearchQuery("");
                    } else if (e.key === "Enter" && searchResults.length > 0) {
                      e.preventDefault();
                      const first = searchResults[0];
                      handleSelectSearchedAthlete(first.athlete.id, first.coachId);
                    }
                  }}
                  placeholder="선수명 입력"
                  className="w-full bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSearchOpen(false);
                  }}
                  className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer shrink-0"
                  aria-label="검색 닫기"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {searchOpen && searchQuery.trim().length > 0 && (
              <div className="absolute right-0 top-full mt-2 w-60 sm:w-72 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-xl z-30 max-h-72 overflow-y-auto py-1.5">
                {searchResults.length > 0 ? (
                  searchResults.map(({ athlete, coachId, coachName }) => (
                    <button
                      key={athlete.id}
                      type="button"
                      onClick={() => handleSelectSearchedAthlete(athlete.id, coachId)}
                      className="w-full px-3.5 py-2 text-left text-sm flex items-center justify-between hover:bg-zinc-50 dark:hover:bg-zinc-800/70 transition-colors cursor-pointer"
                    >
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                        {athlete.name}
                      </span>
                      {coachName && (
                        <span className="text-xs text-zinc-400">{coachName}</span>
                      )}
                    </button>
                  ))
                ) : (
                  <p className="px-3.5 py-3 text-xs text-zinc-400 text-center">
                    일치하는 선수가 없습니다.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 1. Top Coach Selection Pills (same style as Lessons part buttons) */}
        <div className="space-y-3">
          <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto scrollbar-hide pb-1">
            {coaches.map((coach) => {
              const active = selectedCoachId === coach.id;
              return (
                <button
                  key={coach.id}
                  type="button"
                  onClick={() => {
                    pendingSearchedAthleteRef.current = null;
                    setSelectedCoachId(coach.id);
                  }}
                  className={cn(
                    "whitespace-nowrap shrink-0 px-4 py-2 rounded-full text-sm font-semibold border transition-all duration-200 cursor-pointer",
                    active
                      ? "bg-brand-navy text-white border-brand-navy shadow-md"
                      : "bg-white text-zinc-600 border-zinc-200 hover:bg-brand-navy-light hover:text-brand-navy dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700 dark:hover:bg-brand-navy-dark dark:hover:text-white"
                  )}
                >
                  {coach.name}
                </button>
              );
            })}
          </div>

          {/* 2. Assigned Athletes Selection Pills */}
          <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto scrollbar-hide pb-1">
            {assignedAthletes.map((athlete) => {
              const active = selectedAthleteId === athlete.id;
              return (
                <button
                  key={athlete.id}
                  type="button"
                  onClick={() => setSelectedAthleteId(athlete.id)}
                  className={cn(
                    "shrink-0 px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-all shadow-sm active:scale-95 border cursor-pointer",
                    active
                      ? "bg-brand-navy border-brand-navy text-white"
                      : "bg-white border-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-300 hover:bg-zinc-50"
                  )}
                >
                  {athlete.name}
                </button>
              );
            })}
            {assignedAthletes.length === 0 && (
              <span className="shrink-0 text-xs text-zinc-400 px-2 py-1 whitespace-nowrap">
                배정된 활성 선수가 없습니다.
              </span>
            )}
          </div>
        </div>

        {/* 3. Dashboard Content */}
        {selectedAthleteId && athletesMap[selectedAthleteId] ? (
          <AthleteDashboard
            athlete={athletesMap[selectedAthleteId]}
            coachName={coaches.find((c) => c.id === selectedCoachId)?.name}
            userRole={currentUserRole}
          />
        ) : (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[2.5rem] py-14 text-center text-sm text-zinc-400">
          배정된 활성 선수가 없습니다.
        </div>
        )}
      </main>
    </div>
  );
}
