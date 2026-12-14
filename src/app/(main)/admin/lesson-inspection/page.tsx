"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  ClipboardCheck,
  MessageSquare,
  Search,
  CheckCheck,
  Reply,
  ExternalLink,
  Play,
  X,
  UserCheck,
  Bell,
  FileText,
  ChevronRight,
  ChevronLeft,
  MessageSquarePlus,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { SectionMediaCarousel } from "@/components/regular-feedback/SectionMediaCarousel";
import {
  RegularFeedbackTemplate,
  RegularFeedbackResponse,
  DEFAULT_REGULAR_FEEDBACK_TEMPLATE,
  getDefaultYearMonthAndRound,
  makePeriodKey,
  formatPeriodLabel,
} from "@/lib/regular-feedback";
import { cn, getKstDateStr } from "@/lib/utils";
import {
  fetchLessonInspectionOverview,
  markLessonFeedbacksRead,
  FEEDBACK_ROLE_META,
  FeedbackAuthorRole,
  FeedbackMediaItem,
  LessonFeedbackComment,
  LessonInspectionOverviewRow,
} from "@/lib/lesson-feedback-sync";
import FeedbackComposerModal from "@/components/lesson-feedback/FeedbackComposerModal";
import {
  PART_META,
  formatInstructionPreview,
} from "@/components/lesson-feedback/FeedbackHistoryTimeline";
import { CleanDropdown } from "@/components/ui/CleanDropdown";

function formatKstDateTime(raw?: string | null): string {
  if (!raw) return "-";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw).slice(0, 16);
  const kst = new Date(d.toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
  const mm = String(kst.getMonth() + 1).padStart(2, "0");
  const dd = String(kst.getDate()).padStart(2, "0");
  const hh = String(kst.getHours()).padStart(2, "0");
  const min = String(kst.getMinutes()).padStart(2, "0");
  return `${mm}.${dd} ${hh}:${min}`;
}

function formatKstShortDate(raw?: string | null): string {
  if (!raw) return "-";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw).slice(0, 10);
  const kst = new Date(d.toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
  const yy = String(kst.getFullYear()).slice(-2);
  const mm = String(kst.getMonth() + 1).padStart(2, "0");
  const dd = String(kst.getDate()).padStart(2, "0");
  return `${yy}.${mm}.${dd}`;
}

export default function LessonInspectionPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [comments, setComments] = useState<LessonFeedbackComment[]>([]);
  const [overview, setOverview] = useState<LessonInspectionOverviewRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const [branchFilter, setBranchFilter] = useState<string>("all");
  const [coachFilter, setCoachFilter] = useState<string>("all");
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [onlyToday, setOnlyToday] = useState(false);
  const [showNoFeedbackModal, setShowNoFeedbackModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // Regular vs Irregular mode
  const [feedbackMode, setFeedbackMode] = useState<"irregular" | "regular">("irregular");
  const defaultPeriod = useMemo(() => getDefaultYearMonthAndRound(), []);
  const [regYearMonth, setRegYearMonth] = useState(defaultPeriod.yearMonth);
  const [regRound, setRegRound] = useState<1 | 2>(defaultPeriod.round);
  const [regTemplate, setRegTemplate] = useState<RegularFeedbackTemplate>(DEFAULT_REGULAR_FEEDBACK_TEMPLATE);
  const [regResponses, setRegResponses] = useState<RegularFeedbackResponse[]>([]);
  const [loadingRegular, setLoadingRegular] = useState(false);
  const [onlyRegToday, setOnlyRegToday] = useState(false);
  const [showRegMissingModal, setShowRegMissingModal] = useState(false);
  const [expandedRegId, setExpandedRegId] = useState<string | null>(null);
  const [activeAthletes, setActiveAthletes] = useState<{ id: string; name: string; branch?: string; coachNames: string[] }[]>([]);

  const regPeriodKey = useMemo(() => makePeriodKey(regYearMonth, regRound), [regYearMonth, regRound]);
  const regPeriodLabel = useMemo(() => formatPeriodLabel(regYearMonth, regRound), [regYearMonth, regRound]);

  const [previewMedia, setPreviewMedia] = useState<FeedbackMediaItem | null>(null);
  const [replyTarget, setReplyTarget] = useState<{
    athleteId: string;
    athleteName: string;
    analysisId: string | null;
  } | null>(null);

  async function loadData() {
    setLoading(true);
    try {
      const res = await fetchLessonInspectionOverview();
      setComments(res.comments || []);
      setOverview(res.overview || []);
      setUnreadCount(res.unreadCount || 0);
      setNeedsMigration(Boolean(res.needsMigration));
    } catch (err) {
      console.error("Failed to load lesson inspection overview:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (feedbackMode !== "regular") return;
    let mounted = true;
    const loadRegular = async () => {
      setLoadingRegular(true);
      try {
        const supabase = createClient();
        const [tRes, rRes, athletesRes, coachesRes] = await Promise.all([
          fetch("/api/regular-feedback/template", { cache: "no-store" }).then((r) => r.json()).catch(() => null),
          fetch(`/api/regular-feedback/responses?periodKey=${encodeURIComponent(regPeriodKey)}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null),
          supabase.from("users").select("id, name, branch, status").eq("role", "athlete").order("name", { ascending: true }),
          supabase.from("users").select("name, assigned_athletes, status").in("role", ["coach", "headquarter"]),
        ]);

        if (!mounted) return;
        if (tRes?.template?.sections) setRegTemplate(tRes.template);
        setRegResponses(Array.isArray(rRes?.responses) ? rRes.responses : []);

        const coachMap = new Map<string, string[]>();
        (coachesRes.data || []).forEach((c: any) => {
          if (c.status === "휴직" || c.status === "퇴직") return;
          const names = (c.assigned_athletes || "").split(",").map((s: string) => s.trim()).filter(Boolean);
          names.forEach((an: string) => {
            const arr = coachMap.get(an) || [];
            if (c.name && !arr.includes(c.name)) arr.push(c.name);
            coachMap.set(an, arr);
          });
        });

        const athletes = (athletesRes.data || [])
          .filter((a: any) => a.status !== "휴직" && a.status !== "퇴직")
          .map((a: any) => ({
            id: a.id,
            name: a.name,
            branch: a.branch || undefined,
            coachNames: coachMap.get(a.name) || [],
          }));
        setActiveAthletes(athletes);
      } catch (err) {
        console.error("Failed to load regular feedback in inspection:", err);
      } finally {
        if (mounted) setLoadingRegular(false);
      }
    };
    loadRegular();
    return () => {
      mounted = false;
    };
  }, [feedbackMode, regPeriodKey]);

  const regTodayCount = useMemo(() => {
    const todayStr = getKstDateStr();
    return regResponses.filter((r) => {
      const target = r.updatedAt || r.createdAt;
      if (!target) return false;
      return getKstDateStr(new Date(target)) === todayStr;
    }).length;
  }, [regResponses]);

  const athleteBranchMap = useMemo(() => {
    const m = new Map<string, string>();
    activeAthletes.forEach((a) => {
      if (a.branch) m.set(a.id, a.branch);
    });
    return m;
  }, [activeAthletes]);

  const regMissingAthletes = useMemo(() => {
    const submittedIds = new Set(regResponses.map((r) => r.athleteId));
    return activeAthletes.filter((a) => !submittedIds.has(a.id));
  }, [activeAthletes, regResponses]);

  const regBranches = useMemo(() => {
    const set = new Set<string>();
    activeAthletes.forEach((a) => {
      if (a.branch) set.add(a.branch);
    });
    return Array.from(set).sort();
  }, [activeAthletes]);

  const regCoachNames = useMemo(() => {
    const set = new Set<string>();
    regResponses.forEach((r) => {
      if (r.coachName) set.add(r.coachName);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "ko"));
  }, [regResponses]);

  const filteredRegResponses = useMemo(() => {
    const todayStr = getKstDateStr();
    const q = searchQuery.trim().toLowerCase();
    return regResponses.filter((r) => {
      const br = athleteBranchMap.get(r.athleteId) || "";
      if (branchFilter !== "all" && br !== branchFilter) return false;
      if (coachFilter !== "all" && r.coachName !== coachFilter) return false;
      if (onlyRegToday) {
        const target = r.updatedAt || r.createdAt;
        if (!target || getKstDateStr(new Date(target)) !== todayStr) return false;
      }
      if (q) {
        const hay = `${r.athleteName} ${r.coachName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [regResponses, athleteBranchMap, branchFilter, coachFilter, onlyRegToday, searchQuery]);

  const shiftRegMonth = (delta: number) => {
    const [yStr, mStr] = regYearMonth.split("-");
    const d = new Date(parseInt(yStr, 10), parseInt(mStr, 10) - 1 + delta, 1);
    setRegYearMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  };

  const branches = useMemo(() => {
    const set = new Set<string>();
    overview.forEach((o) => {
      if (o.athlete_branch) set.add(o.athlete_branch);
    });
    return Array.from(set).sort();
  }, [overview]);

  const coachNames = useMemo(() => {
    const set = new Set<string>();
    overview.forEach((o) => {
      o.coach_names.forEach((n) => {
        if (n) set.add(n);
      });
    });
    comments.forEach((c) => {
      if (c.author_name) set.add(c.author_name);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "ko"));
  }, [overview, comments]);

  const todayKst = useMemo(() => getKstDateStr(), []);

  const todayCount = useMemo(() => {
    return comments.filter((c) => getKstDateStr(new Date(c.created_at)) === todayKst).length;
  }, [comments, todayKst]);

  const noFeedbackAthletes = useMemo(() => {
    const todayMs = new Date(`${todayKst}T00:00:00+09:00`).getTime();
    return overview
      .map((row) => {
        if (!row.latest_analysis_date) return null;
        const analysisDateStr = getKstDateStr(new Date(row.latest_analysis_date));
        if (analysisDateStr < "2026-12-01") return null;
        const analysisMs = new Date(`${analysisDateStr}T00:00:00+09:00`).getTime();
        const elapsedDays = Math.floor((todayMs - analysisMs) / (1000 * 60 * 60 * 24));
        if (elapsedDays < 7) return null;

        const hasCoachFeedback = comments.some(
          (c) =>
            c.athlete_id === row.athlete_id &&
            c.author_role !== "director" &&
            new Date(c.created_at).getTime() >= analysisMs
        );
        if (hasCoachFeedback) return null;
        return {
          ...row,
          elapsedDays,
        };
      })
      .filter((x): x is LessonInspectionOverviewRow & { elapsedDays: number } => Boolean(x))
      .sort((a, b) => b.elapsedDays - a.elapsedDays);
  }, [overview, comments, todayKst]);

  const filteredComments = useMemo(() => {
    return comments.filter((c) => {
      if (branchFilter !== "all" && c.athlete_branch !== branchFilter) return false;
      if (coachFilter !== "all" && c.author_name !== coachFilter) return false;
      if (onlyUnread && (c.is_read_by_director || c.author_role === "director")) return false;
      if (onlyToday && getKstDateStr(new Date(c.created_at)) !== todayKst) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const match =
          (c.athlete_name || "").toLowerCase().includes(q) ||
          (c.author_name || "").toLowerCase().includes(q) ||
          (c.content || "").toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [comments, branchFilter, coachFilter, onlyUnread, onlyToday, todayKst, searchQuery]);

  const groupedFeed = useMemo(() => {
    const allByAnalysis = new Map<string, LessonFeedbackComment[]>();
    comments.forEach((c) => {
      if (!c.analysis_id) return;
      const arr = allByAnalysis.get(c.analysis_id) || [];
      arr.push(c);
      allByAnalysis.set(c.analysis_id, arr);
    });
    allByAnalysis.forEach((arr, key) => {
      arr.sort(
        (a, b) =>
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );
      allByAnalysis.set(key, arr);
    });

    const groups: {
      key: string;
      analysisId: string | null;
      athleteId: string;
      athleteName: string;
      athleteBranch: string;
      analysisDate: string | null;
      analysisCategory: string | null;
      analysisCoachContent: string | null;
      comments: LessonFeedbackComment[];
      unreadIds: string[];
    }[] = [];
    const seenKeys = new Set<string>();

    filteredComments.forEach((c) => {
      const key = c.analysis_id ? c.analysis_id : `general:${c.id}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);

      const threadComments = c.analysis_id
        ? allByAnalysis.get(c.analysis_id) || [c]
        : [c];
      const unreadIds = threadComments
        .filter((item) => !item.is_read_by_director && item.author_role !== "director")
        .map((item) => item.id);

      groups.push({
        key,
        analysisId: c.analysis_id,
        athleteId: c.athlete_id,
        athleteName: c.athlete_name || "선수",
        athleteBranch: c.athlete_branch || "",
        analysisDate: c.analysis_date || null,
        analysisCategory: c.analysis_category || null,
        analysisCoachContent: c.analysis_coach_content || null,
        comments: threadComments,
        unreadIds,
      });
    });

    return groups;
  }, [filteredComments, comments]);

  async function handleMarkAllRead() {
    const unreadIds = comments
      .filter((c) => !c.is_read_by_director && c.author_role !== "director")
      .map((c) => c.id);
    if (unreadIds.length === 0) return;
    await markLessonFeedbacksRead(unreadIds);
    setComments((prev) =>
      prev.map((c) => (unreadIds.includes(c.id) ? { ...c, is_read_by_director: true } : c))
    );
    setUnreadCount(0);
  }

  async function handleMarkGroupRead(ids: string[]) {
    if (ids.length === 0) return;
    await markLessonFeedbacksRead(ids);
    setComments((prev) =>
      prev.map((c) => (ids.includes(c.id) ? { ...c, is_read_by_director: true } : c))
    );
    setUnreadCount((prev) => Math.max(0, prev - ids.length));
  }

  if (loading) {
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
        <div className="space-y-3">
          <div className="flex items-start sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <ClipboardCheck
                size={24}
                className="text-brand-navy dark:text-brand-navy-light shrink-0"
              />
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-bold text-zinc-900 dark:text-zinc-50 tracking-tight">
                  피드백 관리
                </h1>
                <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">
                  코치 · 트레이너 피드백 현황을 한눈에 확인합니다.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {feedbackMode === "irregular" && unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-bold bg-brand-navy text-white hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <CheckCheck size={15} />
                  안 읽은 피드백 모두 읽음 ({unreadCount})
                </button>
              )}

              <div className="inline-flex items-center p-1 rounded-full bg-zinc-200/80 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 shrink-0">
                <button
                  type="button"
                  onClick={() => setFeedbackMode("irregular")}
                  className={cn(
                    "px-3 sm:px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap",
                    feedbackMode === "irregular"
                      ? "bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 shadow-sm"
                      : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                  )}
                >
                  비정기
                </button>
                <button
                  type="button"
                  onClick={() => setFeedbackMode("regular")}
                  className={cn(
                    "px-3 sm:px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap",
                    feedbackMode === "regular"
                      ? "bg-brand-navy text-white shadow-sm"
                      : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                  )}
                >
                  정기
                </button>
              </div>
            </div>
          </div>

          {feedbackMode === "irregular" && unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="sm:hidden inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold bg-brand-navy text-white hover:opacity-90 transition-opacity cursor-pointer"
            >
              <CheckCheck size={14} />
              안 읽은 피드백 모두 읽음 ({unreadCount})
            </button>
          )}
        </div>

        {feedbackMode === "regular" ? (
          <div className="space-y-6">
            {/* Period Selector */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl px-4 py-3 shadow-sm">
              <span className="text-xs sm:text-sm font-bold text-zinc-700 dark:text-zinc-200">
                조회 회차: <strong className="text-brand-navy dark:text-brand-navy-light">{regPeriodLabel}</strong>
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 bg-zinc-100 dark:bg-zinc-800 rounded-xl p-1 border border-zinc-200/70 dark:border-zinc-700">
                  <button
                    type="button"
                    onClick={() => shiftRegMonth(-1)}
                    className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 transition-colors cursor-pointer"
                    aria-label="이전 달"
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <input
                    type="month"
                    value={regYearMonth}
                    onChange={(e) => e.target.value && setRegYearMonth(e.target.value)}
                    className="bg-transparent text-xs sm:text-sm font-bold text-zinc-800 dark:text-zinc-100 px-1 focus:outline-none cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => shiftRegMonth(1)}
                    className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 transition-colors cursor-pointer"
                    aria-label="다음 달"
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>
                <div className="inline-flex items-center p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200/70 dark:border-zinc-700">
                  {([1, 2] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRegRound(r)}
                      className={cn(
                        "px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer",
                        regRound === r
                          ? "bg-brand-navy text-white shadow-sm"
                          : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                      )}
                    >
                      {r}차
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* KPI Summary (Regular) */}
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => setOnlyRegToday(false)}
                className={cn(
                  "text-left bg-white dark:bg-zinc-900 border rounded-3xl p-3 sm:p-4 shadow-sm transition-all cursor-pointer min-w-0",
                  !onlyRegToday
                    ? "border-brand-navy ring-1 ring-brand-navy/20"
                    : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-300"
                )}
              >
                <p className="text-[11px] sm:text-sm font-semibold text-zinc-500 whitespace-nowrap tracking-tight">제출 완료</p>
                <p className="text-xl sm:text-2xl font-black text-brand-navy dark:text-brand-navy-light mt-1 text-right">
                  {regResponses.length}
                  <span className="text-xs sm:text-sm font-semibold text-zinc-400 ml-1">건</span>
                </p>
              </button>
              <button
                type="button"
                onClick={() => setOnlyRegToday((v) => !v)}
                className={cn(
                  "text-left bg-white dark:bg-zinc-900 border rounded-3xl p-3 sm:p-4 shadow-sm transition-all cursor-pointer min-w-0",
                  onlyRegToday
                    ? "border-brand-navy ring-1 ring-brand-navy/20"
                    : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-300"
                )}
              >
                <p className="text-[11px] sm:text-sm font-semibold text-zinc-500 whitespace-nowrap tracking-tight">오늘 등록 피드백</p>
                <p className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-zinc-50 mt-1 text-right">
                  {regTodayCount}
                  <span className="text-xs sm:text-sm font-semibold text-zinc-400 ml-1">건</span>
                </p>
              </button>
              <button
                type="button"
                onClick={() => setShowRegMissingModal(true)}
                className="text-left bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-brand-navy/40 rounded-3xl p-3 sm:p-4 shadow-sm transition-all cursor-pointer min-w-0"
              >
                <p className="text-[11px] sm:text-sm font-semibold text-zinc-500 whitespace-nowrap tracking-tight">미작성 선수</p>
                <p className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-zinc-50 mt-1 text-right">
                  {regMissingAthletes.length}
                  <span className="text-xs sm:text-sm font-semibold text-zinc-400 ml-1">명</span>
                </p>
              </button>
            </div>

            {/* Filters (Regular) */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <div className="relative flex-1 min-w-0">
                <Search
                  size={14}
                  className="absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 text-zinc-400"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="검색..."
                  className="w-full pl-7 sm:pl-8 pr-2.5 sm:pr-3 py-2 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
                />
              </div>

              <CleanDropdown
                value={branchFilter}
                onChange={setBranchFilter}
                options={[
                  { value: "all", label: "전체 지점" },
                  ...regBranches.map((b) => ({ value: b, label: b })),
                ]}
                buttonClassName="px-2.5 sm:px-3.5 py-2 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs sm:text-sm font-semibold text-zinc-700 dark:text-zinc-200 whitespace-nowrap"
              />

              <CleanDropdown
                value={coachFilter}
                onChange={setCoachFilter}
                options={[
                  { value: "all", label: "전체 코치" },
                  ...regCoachNames.map((name) => ({ value: name, label: name })),
                ]}
                buttonClassName="px-2.5 sm:px-3.5 py-2 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs sm:text-sm font-semibold text-zinc-700 dark:text-zinc-200 whitespace-nowrap"
              />
            </div>

            {/* Regular Feed List */}
            {loadingRegular ? (
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl py-14 text-center text-sm text-zinc-400">
                정기 피드백을 불러오는 중...
              </div>
            ) : filteredRegResponses.length > 0 ? (
              <div className="space-y-4">
                {filteredRegResponses.map((resp) => {
                  const isExpanded = expandedRegId === resp.id;
                  const br = athleteBranchMap.get(resp.athleteId);
                  const respSections = regTemplate.sections.filter((sec) => {
                    if (resp.coachType === "trainer") {
                      return sec.audience === "trainer" || sec.audience === "common";
                    }
                    return sec.audience === "coach" || sec.audience === "common";
                  });
                  return (
                    <div
                      key={resp.id}
                      className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-4 sm:p-5 shadow-sm space-y-3"
                    >
                      <div
                        onClick={() => setExpandedRegId(isExpanded ? null : resp.id)}
                        className="flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="flex items-center gap-2 flex-wrap min-w-0">
                          <span className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                            {resp.athleteName}
                          </span>
                          {br && (
                            <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-500">
                              {br}
                            </span>
                          )}
                          <span
                            className={cn(
                              "px-2 py-0.5 rounded-full text-xs font-semibold",
                              resp.coachType === "trainer"
                                ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
                                : "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                            )}
                          >
                            {resp.coachName} ({resp.coachType === "trainer" ? "트레이너" : "코치"})
                          </span>
                          <span className="text-xs text-zinc-400">
                            {formatKstShortDate(resp.updatedAt)}
                          </span>
                        </div>
                        <span className="text-xs font-bold text-brand-navy dark:text-brand-navy-light shrink-0">
                          {isExpanded ? "접기" : "내용 보기"}
                        </span>
                      </div>

                      {isExpanded && (
                        <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 space-y-5">
                          {respSections.map((sec) => (
                            <div key={sec.id} className="space-y-2.5">
                              <h4 className="text-xs font-black text-zinc-500 uppercase tracking-wide">
                                {sec.title}
                              </h4>
                              <div className="space-y-2.5">
                                {sec.questions.map((q, qIdx) => {
                                  const a = resp.answers?.[q.id];
                                  return (
                                    <div
                                      key={q.id}
                                      className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-100 dark:border-zinc-800 space-y-1.5"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                                          {qIdx + 1}. {q.title}
                                        </p>
                                        {typeof a?.rating === "number" && (
                                          <span className="text-xs font-black px-2.5 py-0.5 rounded-full bg-brand-navy text-white">
                                            {a.rating}점
                                          </span>
                                        )}
                                      </div>
                                      {a?.text ? (
                                        <p className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 whitespace-pre-line leading-relaxed">
                                          {a.text}
                                        </p>
                                      ) : (
                                        typeof a?.rating !== "number" && (
                                          <p className="text-xs text-zinc-400">미입력</p>
                                        )
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                              {(resp.sectionAttachments?.[sec.id]?.length || 0) > 0 && (
                                <div className="pt-1">
                                  <SectionMediaCarousel items={resp.sectionAttachments?.[sec.id] || []} />
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl py-16 text-center text-sm text-zinc-400">
                {regPeriodLabel}에 등록된 정기 피드백이 없습니다.
              </div>
            )}
          </div>
        ) : (
          <>

        {needsMigration && (
          <div className="rounded-3xl border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800/50 p-4 text-sm text-amber-800 dark:text-amber-300">
            DB 테이블 설정(`setup_lesson_feedback.sql`)을 Supabase SQL Editor에서 실행하면 피드백 저장 및 푸시 알림 연동이 활성화됩니다.
          </div>
        )}

        {/* KPI Summary */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => {
              setOnlyUnread((v) => !v);
              setOnlyToday(false);
            }}
            className={cn(
              "text-left bg-white dark:bg-zinc-900 border rounded-3xl p-3 sm:p-4 shadow-sm transition-all cursor-pointer min-w-0",
              onlyUnread
                ? "border-brand-navy ring-1 ring-brand-navy/20"
                : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-300"
            )}
          >
            <p className="text-[11px] sm:text-sm font-semibold text-zinc-500 whitespace-nowrap tracking-tight">안 읽은 피드백</p>
            <p className="text-xl sm:text-2xl font-black text-brand-navy dark:text-brand-navy-light mt-1 text-right">
              {unreadCount}
              <span className="text-xs sm:text-sm font-semibold text-zinc-400 ml-1">건</span>
            </p>
          </button>
          <button
            type="button"
            onClick={() => {
              setOnlyToday((v) => !v);
              setOnlyUnread(false);
            }}
            className={cn(
              "text-left bg-white dark:bg-zinc-900 border rounded-3xl p-3 sm:p-4 shadow-sm transition-all cursor-pointer min-w-0",
              onlyToday
                ? "border-brand-navy ring-1 ring-brand-navy/20"
                : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-300"
            )}
          >
            <p className="text-[11px] sm:text-sm font-semibold text-zinc-500 whitespace-nowrap tracking-tight">오늘 등록 피드백</p>
            <p className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-zinc-50 mt-1 text-right">
              {todayCount}
              <span className="text-xs sm:text-sm font-semibold text-zinc-400 ml-1">건</span>
            </p>
          </button>
          <button
            type="button"
            onClick={() => setShowNoFeedbackModal(true)}
            className="text-left bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-brand-navy/40 rounded-3xl p-3 sm:p-4 shadow-sm transition-all cursor-pointer min-w-0"
          >
            <p className="text-[11px] sm:text-sm font-semibold text-zinc-500 whitespace-nowrap tracking-tight">미피드백 선수</p>
            <p className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-zinc-50 mt-1 text-right">
              {noFeedbackAthletes.length}
              <span className="text-xs sm:text-sm font-semibold text-zinc-400 ml-1">명</span>
            </p>
          </button>
        </div>

        {/* Filters */}
        <div className="space-y-3">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                size={14}
                className="absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 text-zinc-400"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="검색..."
                className="w-full pl-7 sm:pl-8 pr-2.5 sm:pr-3 py-2 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
              />
            </div>

            <CleanDropdown
              value={branchFilter}
              onChange={setBranchFilter}
              options={[
                { value: "all", label: "전체 지점" },
                ...branches.map((b) => ({ value: b, label: b })),
              ]}
              buttonClassName="px-2.5 sm:px-3.5 py-2 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs sm:text-sm font-semibold text-zinc-700 dark:text-zinc-200 whitespace-nowrap"
            />

            <CleanDropdown
              value={coachFilter}
              onChange={setCoachFilter}
              options={[
                { value: "all", label: "전체 코치" },
                ...coachNames.map((name) => ({ value: name, label: name })),
              ]}
              buttonClassName="px-2.5 sm:px-3.5 py-2 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs sm:text-sm font-semibold text-zinc-700 dark:text-zinc-200 whitespace-nowrap"
            />

            <button
              type="button"
              onClick={() => setOnlyUnread((v) => !v)}
              className={cn(
                "px-2.5 sm:px-3.5 py-2 rounded-full text-xs sm:text-sm font-semibold border transition-all cursor-pointer shrink-0 whitespace-nowrap",
                onlyUnread
                  ? "bg-brand-navy text-white border-brand-navy"
                  : "bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800"
              )}
            >
              읽지 않음
            </button>
          </div>
        </div>

        {/* Feed */}
        {groupedFeed.length > 0 ? (
            <div className="space-y-4">
              {groupedFeed.map((group) => {
                const hasUnread = group.unreadIds.length > 0;
                const partKey = (group.analysisCategory || "").toLowerCase();
                const partMeta = PART_META[partKey];
                return (
                  <div
                    key={group.key}
                    className={cn(
                      "bg-white dark:bg-zinc-900 border rounded-3xl p-4 sm:p-5 shadow-sm space-y-3.5 transition-all",
                      hasUnread
                        ? "border-brand-navy/40 ring-1 ring-brand-navy/10"
                        : "border-zinc-200 dark:border-zinc-800"
                    )}
                  >
                    {/* 상단: 왼쪽(이름 + 지점 + 연결된 분석 날짜/파트) / 오른쪽(읽음 + 작성) */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        {hasUnread && (
                          <span className="w-2 h-2 rounded-full bg-brand-navy shrink-0" />
                        )}
                        <span className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                          {group.athleteName}
                        </span>
                        {group.athleteBranch && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-500">
                            {group.athleteBranch}
                          </span>
                        )}
                        {group.analysisId && group.analysisDate && (
                          <button
                            type="button"
                            onClick={() => router.push(`/analysis/${group.analysisId}`)}
                            className="inline-flex items-center gap-1.5 text-sm font-bold text-zinc-900 dark:text-zinc-50 hover:text-brand-navy cursor-pointer min-w-0"
                          >
                            <FileText size={14} className="text-sky-500 shrink-0" />
                            <span>{formatKstShortDate(group.analysisDate)}</span>
                            {group.analysisCategory && (
                              <span
                                className={`px-2 py-0.5 rounded-full text-xs font-semibold border shrink-0 ${
                                  partMeta?.badgeClass ||
                                  "bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700"
                                }`}
                              >
                                {partMeta?.label || group.analysisCategory.toUpperCase()}
                              </span>
                            )}
                            <ChevronRight size={14} className="text-zinc-400 shrink-0" />
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {hasUnread && (
                          <button
                            type="button"
                            onClick={() => handleMarkGroupRead(group.unreadIds)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 cursor-pointer"
                          >
                            <CheckCheck size={13} />
                            읽음
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setReplyTarget({
                              athleteId: group.athleteId,
                              athleteName: group.athleteName,
                              analysisId: group.analysisId,
                            })
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold bg-brand-navy text-white hover:opacity-90 transition-opacity shadow-sm cursor-pointer shrink-0"
                        >
                          <MessageSquarePlus size={13} />
                          작성
                        </button>
                      </div>
                    </div>

                    {/* 연결된 분석 코치 지시 요약 */}
                    {group.analysisCoachContent && (
                      <div
                        onClick={() =>
                          group.analysisId && router.push(`/analysis/${group.analysisId}`)
                        }
                        className={cn(
                          "pl-2 border-l-2 border-sky-200 dark:border-sky-800/60 text-sm text-zinc-700 dark:text-zinc-300",
                          group.analysisId && "cursor-pointer hover:opacity-80 transition-opacity"
                        )}
                      >
                        <p className="whitespace-pre-line">
                          {formatInstructionPreview(group.analysisCoachContent, true)}
                        </p>
                      </div>
                    )}

                    {/* 연결된 피드백 스레드 (오래된 순 → 최신이 아래) */}
                    <div className="space-y-2.5 pt-1">
                      {group.comments.map((c) => {
                        const isItemUnread =
                          !c.is_read_by_director && c.author_role !== "director";
                        return (
                          <div
                            key={c.id}
                            className={cn(
                              "rounded-2xl bg-zinc-50 dark:bg-zinc-800/70 border p-3.5 space-y-2",
                              isItemUnread
                                ? "border-brand-navy/35"
                                : "border-zinc-100 dark:border-zinc-800"
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {isItemUnread && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-brand-navy shrink-0" />
                                )}
                                <span className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
                                  {c.author_name}
                                </span>
                              </div>
                              <span className="text-xs text-zinc-400 shrink-0">
                                {formatKstShortDate(c.created_at)}
                              </span>
                            </div>

                            {c.content && (
                              <p
                                onClick={() =>
                                  c.analysis_id && router.push(`/analysis/${c.analysis_id}`)
                                }
                                className={cn(
                                  "text-sm text-zinc-700 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap break-words",
                                  c.analysis_id &&
                                    "cursor-pointer hover:opacity-80 transition-opacity"
                                )}
                              >
                                {c.content}
                              </p>
                            )}

                            {c.media && c.media.length > 0 && (
                              <div className="flex flex-wrap gap-2">
                                {c.media.map((m, idx) => (
                                  <button
                                    key={`${m.url}-${idx}`}
                                    type="button"
                                    onClick={() => setPreviewMedia(m)}
                                    className="relative w-20 h-20 rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-700 bg-zinc-900 cursor-pointer"
                                  >
                                    {m.type === "video" ? (
                                      <>
                                        <video
                                          src={m.url}
                                          muted
                                          playsInline
                                          preload="metadata"
                                          className="w-full h-full object-cover opacity-80"
                                        />
                                        <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                                          <div className="w-7 h-7 rounded-full bg-white/90 text-zinc-900 flex items-center justify-center">
                                            <Play size={13} className="ml-0.5" />
                                          </div>
                                        </div>
                                      </>
                                    ) : (
                                      <img
                                        src={m.url}
                                        alt={m.name || "첨부"}
                                        className="w-full h-full object-cover"
                                      />
                                    )}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl py-16 text-center text-sm text-zinc-400">
              표시할 피드백이 없습니다.
            </div>
          )}
          </>
        )}
      </main>

      {/* 정기 피드백 미작성 선수 팝업 */}
      {showRegMissingModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          onClick={() => setShowRegMissingModal(false)}
        >
          <div
            className="w-full max-w-lg max-h-[82vh] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-100 dark:border-zinc-800">
              <div>
                <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                  미작성 선수 ({regMissingAthletes.length}명)
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  {regPeriodLabel} 정기 피드백이 아직 등록되지 않은 선수 목록입니다.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRegMissingModal(false)}
                className="p-2 rounded-full text-zinc-400 hover:text-zinc-600 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-2.5">
              {regMissingAthletes.length > 0 ? (
                regMissingAthletes.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-100 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
                          {a.name}
                        </span>
                        {a.branch && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-white dark:bg-zinc-800 text-zinc-500">
                            {a.branch}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        담임: {a.coachNames.length > 0 ? a.coachNames.join(", ") : "-"}
                      </p>
                    </div>
                    <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-zinc-200/80 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 shrink-0">
                      미작성
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-center text-sm text-zinc-400 py-8">
                  모든 선수의 {regPeriodLabel} 정기 피드백이 작성되었습니다.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 미피드백 선수 팝업 */}
      {showNoFeedbackModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          onClick={() => setShowNoFeedbackModal(false)}
        >
          <div
            className="w-full max-w-lg max-h-[82vh] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-100 dark:border-zinc-800">
              <div>
                <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                  미피드백 선수 ({noFeedbackAthletes.length}명)
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  2026.12.01 이후 분석 중 7일 이상 경과했으나 코치 피드백이 없는 선수입니다.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNoFeedbackModal(false)}
                className="p-2 rounded-full text-zinc-400 hover:text-zinc-600 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-2.5">
              {noFeedbackAthletes.length > 0 ? (
                noFeedbackAthletes.map((row) => (
                  <div
                    key={row.athlete_id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-100 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
                          {row.athlete_name}
                        </span>
                        {row.athlete_branch && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-white dark:bg-zinc-800 text-zinc-500">
                            {row.athlete_branch}
                          </span>
                        )}
                        <span className="text-xs font-bold text-orange-600 dark:text-orange-400">
                          {row.elapsedDays}일 경과
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        담임: {row.coach_names.length > 0 ? row.coach_names.join(", ") : "-"} · 최근 분석{" "}
                        {row.latest_analysis_date ? formatKstShortDate(row.latest_analysis_date) : "-"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowNoFeedbackModal(false);
                        setReplyTarget({
                          athleteId: row.athlete_id,
                          athleteName: row.athlete_name,
                          analysisId: row.latest_analysis_id,
                        });
                      }}
                      className="px-3 py-1.5 rounded-full text-xs font-bold bg-brand-navy text-white hover:opacity-90 cursor-pointer shrink-0"
                    >
                      피드백 작성
                    </button>
                  </div>
                ))
              ) : (
                <p className="text-center text-sm text-zinc-400 py-10">
                  7일 이상 미피드백 선수가 없습니다.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {replyTarget && (
        <FeedbackComposerModal
          open={Boolean(replyTarget)}
          onClose={() => setReplyTarget(null)}
          athleteId={replyTarget.athleteId}
          athleteName={replyTarget.athleteName}
          defaultRole="director"
          defaultAnalysisId={replyTarget.analysisId}
          onCreated={() => {
            loadData();
          }}
        />
      )}

      {previewMedia && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setPreviewMedia(null)}
        >
          <div
            className="relative max-w-3xl w-full max-h-[85vh] flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewMedia(null)}
              className="absolute -top-10 right-0 p-2 rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
            >
              <X size={20} />
            </button>
            {previewMedia.type === "video" ? (
              <video
                src={previewMedia.url}
                controls
                autoPlay
                playsInline
                className="max-w-full max-h-[80vh] rounded-2xl bg-black"
              />
            ) : (
              <img
                src={previewMedia.url}
                alt={previewMedia.name || "확대 이미지"}
                className="max-w-full max-h-[80vh] object-contain rounded-2xl"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
