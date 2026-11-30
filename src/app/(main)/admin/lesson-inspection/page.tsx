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
} from "lucide-react";
import { cn } from "@/lib/utils";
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
  const mm = String(kst.getMonth() + 1).padStart(2, "0");
  const dd = String(kst.getDate()).padStart(2, "0");
  return `${mm}.${dd}`;
}

export default function LessonInspectionPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [comments, setComments] = useState<LessonFeedbackComment[]>([]);
  const [overview, setOverview] = useState<LessonInspectionOverviewRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const [activeTab, setActiveTab] = useState<"feed" | "periodic">("feed");
  const [branchFilter, setBranchFilter] = useState<string>("all");
  const [roleFilter, setRoleFilter] = useState<"all" | FeedbackAuthorRole>("all");
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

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

  const branches = useMemo(() => {
    const set = new Set<string>();
    overview.forEach((o) => {
      if (o.athlete_branch) set.add(o.athlete_branch);
    });
    return Array.from(set).sort();
  }, [overview]);

  const filteredComments = useMemo(() => {
    return comments.filter((c) => {
      if (branchFilter !== "all" && c.athlete_branch !== branchFilter) return false;
      if (roleFilter !== "all" && c.author_role !== roleFilter) return false;
      if (onlyUnread && (c.is_read_by_director || c.author_role === "director")) return false;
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
  }, [comments, branchFilter, roleFilter, onlyUnread, searchQuery]);

  const filteredOverview = useMemo(() => {
    return overview.filter((row) => {
      if (branchFilter !== "all" && row.athlete_branch !== branchFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const match =
          row.athlete_name.toLowerCase().includes(q) ||
          row.coach_names.some((n) => n.toLowerCase().includes(q));
        if (!match) return false;
      }
      return true;
    });
  }, [overview, branchFilter, searchQuery]);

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

  async function handleMarkOneRead(id: string) {
    await markLessonFeedbacksRead([id]);
    setComments((prev) =>
      prev.map((c) => (c.id === id ? { ...c, is_read_by_director: true } : c))
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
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
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ClipboardCheck
              size={24}
              className="text-brand-navy dark:text-brand-navy-light shrink-0"
            />
            <div>
              <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50 tracking-tight">
                레슨 점검 현황
              </h1>
              <p className="text-sm text-zinc-500 mt-0.5">
                코치 · 트레이너 진행 코멘트 및 2주 정기 점검 현황을 한눈에 확인합니다.
              </p>
            </div>
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-bold bg-brand-navy text-white hover:opacity-90 transition-opacity cursor-pointer self-start sm:self-auto"
            >
              <CheckCheck size={15} />
              안 읽은 코멘트 모두 읽음 ({unreadCount})
            </button>
          )}
        </div>

        {needsMigration && (
          <div className="rounded-3xl border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800/50 p-4 text-sm text-amber-800 dark:text-amber-300">
            DB 테이블 설정(`setup_lesson_feedback.sql`)을 Supabase SQL Editor에서 실행하면 피드백 저장 및 푸시 알림 연동이 활성화됩니다.
          </div>
        )}

        {/* KPI Summary */}
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-4 shadow-sm">
            <p className="text-sm font-semibold text-zinc-500">안 읽은 코멘트</p>
            <p className="text-2xl font-black text-brand-navy dark:text-brand-navy-light mt-1">
              {unreadCount}
              <span className="text-sm font-semibold text-zinc-400 ml-1">건</span>
            </p>
          </div>
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-4 shadow-sm">
            <p className="text-sm font-semibold text-zinc-500">전체 피드백</p>
            <p className="text-2xl font-black text-zinc-900 dark:text-zinc-50 mt-1">
              {comments.length}
              <span className="text-sm font-semibold text-zinc-400 ml-1">건</span>
            </p>
          </div>
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-4 shadow-sm">
            <p className="text-sm font-semibold text-zinc-500">활성 선수</p>
            <p className="text-2xl font-black text-zinc-900 dark:text-zinc-50 mt-1">
              {overview.length}
              <span className="text-sm font-semibold text-zinc-400 ml-1">명</span>
            </p>
          </div>
        </div>

        {/* Tabs & Filters */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 bg-zinc-100 dark:bg-zinc-800/80 p-1 rounded-full w-fit">
            <button
              type="button"
              onClick={() => setActiveTab("feed")}
              className={cn(
                "px-4 py-1.5 rounded-full text-sm font-bold transition-all cursor-pointer",
                activeTab === "feed"
                  ? "bg-white dark:bg-zinc-900 text-brand-navy dark:text-white shadow-sm"
                  : "text-zinc-500 dark:text-zinc-400"
              )}
            >
              최신 피드백 피드
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("periodic")}
              className={cn(
                "px-4 py-1.5 rounded-full text-sm font-bold transition-all cursor-pointer",
                activeTab === "periodic"
                  ? "bg-white dark:bg-zinc-900 text-brand-navy dark:text-white shadow-sm"
                  : "text-zinc-500 dark:text-zinc-400"
              )}
            >
              2주 정기 점검 현황
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="선수 이름, 코치 이름, 내용 검색..."
                className="w-full pl-9 pr-4 py-2 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
              />
            </div>

            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="px-4 py-2 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm font-semibold text-zinc-700 dark:text-zinc-200"
            >
              <option value="all">전체 지점</option>
              {branches.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>

            {activeTab === "feed" && (
              <>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as any)}
                  className="px-4 py-2 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm font-semibold text-zinc-700 dark:text-zinc-200"
                >
                  <option value="all">전체 역할</option>
                  <option value="coach">레슨코치</option>
                  <option value="trainer">트레이너</option>
                  <option value="director">감독</option>
                </select>

                <button
                  type="button"
                  onClick={() => setOnlyUnread((v) => !v)}
                  className={cn(
                    "px-4 py-2 rounded-full text-sm font-semibold border transition-all cursor-pointer shrink-0",
                    onlyUnread
                      ? "bg-brand-navy text-white border-brand-navy"
                      : "bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800"
                  )}
                >
                  안 읽은 글만
                </button>
              </>
            )}
          </div>
        </div>

        {/* Tab 1: Feed */}
        {activeTab === "feed" ? (
          filteredComments.length > 0 ? (
            <div className="space-y-3">
              {filteredComments.map((c) => {
                const meta = FEEDBACK_ROLE_META[c.author_role] || FEEDBACK_ROLE_META.coach;
                const isUnread = !c.is_read_by_director && c.author_role !== "director";
                return (
                  <div
                    key={c.id}
                    className={cn(
                      "bg-white dark:bg-zinc-900 border rounded-3xl p-4 sm:p-5 shadow-sm space-y-3 transition-all",
                      isUnread
                        ? "border-brand-navy/40 ring-1 ring-brand-navy/10"
                        : "border-zinc-200 dark:border-zinc-800"
                    )}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        {isUnread && (
                          <span className="w-2 h-2 rounded-full bg-brand-navy shrink-0" />
                        )}
                        <span className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                          {c.athlete_name}
                        </span>
                        {c.athlete_branch && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-500">
                            {c.athlete_branch}
                          </span>
                        )}
                        <span className="text-sm text-zinc-400">·</span>
                        <span className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                          {c.author_name}
                        </span>
                        <span
                          className={cn(
                            "px-2 py-0.5 rounded-full text-xs font-semibold border",
                            meta.badgeClass
                          )}
                        >
                          {meta.label}
                        </span>
                        {c.analysis_date && (
                          <span className="text-xs text-sky-600 dark:text-sky-400 font-medium">
                            ({formatKstShortDate(c.analysis_date)} 분석 연결)
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-zinc-400 shrink-0">
                        {formatKstDateTime(c.created_at)}
                      </span>
                    </div>

                    {c.content && (
                      <p className="text-sm text-zinc-700 dark:text-zinc-200 leading-relaxed whitespace-pre-line">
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

                    <div className="flex items-center justify-end gap-2 pt-1">
                      {isUnread && (
                        <button
                          type="button"
                          onClick={() => handleMarkOneRead(c.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 cursor-pointer"
                        >
                          <CheckCheck size={13} />
                          읽음
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setReplyTarget({
                            athleteId: c.athlete_id,
                            athleteName: c.athlete_name || "선수",
                            analysisId: c.analysis_id,
                          })
                        }
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-bold bg-brand-navy/10 text-brand-navy dark:bg-brand-navy/30 dark:text-brand-navy-light hover:opacity-80 cursor-pointer"
                      >
                        <Reply size={13} />
                        감독 코멘트 달기
                      </button>
                      {c.analysis_id && (
                        <button
                          type="button"
                          onClick={() => router.push(`/analysis/${c.analysis_id}`)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 cursor-pointer"
                        >
                          분석 보기
                          <ExternalLink size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl py-16 text-center text-sm text-zinc-400">
              표시할 코멘트가 없습니다.
            </div>
          )
        ) : (
          /* Tab 2: 2주 정기 점검 현황 */
          <div className="space-y-4">
            <div className="rounded-3xl border border-sky-200 dark:border-sky-800/50 bg-sky-50/70 dark:bg-sky-950/30 p-4 flex items-start gap-2.5 text-sm text-sky-800 dark:text-sky-300">
              <Bell size={16} className="mt-0.5 shrink-0" />
              <span>
                2주 정기 점검 자동 발송 및 객관식 질문지 양식은 추후 전달주시는 양식에 맞춰 자동 생성/푸시 발송이 연동될 예정입니다. 현재는 선수별 최근 분석일과 코치·트레이너 피드백 현황을 확인할 수 있습니다.
              </span>
            </div>

            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-100 dark:border-zinc-800 text-xs font-bold text-zinc-500 bg-zinc-50/70 dark:bg-zinc-800/40">
                      <th className="py-3.5 px-4">선수</th>
                      <th className="py-3.5 px-4">담당 코치</th>
                      <th className="py-3.5 px-4">최근 분석일</th>
                      <th className="py-3.5 px-4">최근 진행 코멘트</th>
                      <th className="py-3.5 px-4 text-right">관리</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-sm">
                    {filteredOverview.map((row) => (
                      <tr
                        key={row.athlete_id}
                        className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30 transition-colors"
                      >
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="font-bold text-zinc-900 dark:text-zinc-50">
                            {row.athlete_name}
                          </div>
                          {row.athlete_branch && (
                            <div className="text-xs text-zinc-400">{row.athlete_branch}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                          {row.coach_names.length > 0 ? row.coach_names.join(", ") : "-"}
                        </td>
                        <td className="py-3.5 px-4 text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                          {row.latest_analysis_date
                            ? formatKstShortDate(row.latest_analysis_date)
                            : "-"}
                        </td>
                        <td className="py-3.5 px-4 max-w-xs">
                          {row.latest_comment ? (
                            <div className="space-y-0.5">
                              <p className="truncate text-zinc-800 dark:text-zinc-200">
                                {row.latest_comment.content || "(사진/영상 첨부)"}
                              </p>
                              <p className="text-xs text-zinc-400">
                                {row.latest_comment.author_name} ·{" "}
                                {formatKstDateTime(row.latest_comment.created_at)}
                              </p>
                            </div>
                          ) : (
                            <span className="text-zinc-400">-</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              setReplyTarget({
                                athleteId: row.athlete_id,
                                athleteName: row.athlete_name,
                                analysisId: row.latest_analysis_id,
                              })
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold bg-brand-navy/10 text-brand-navy dark:bg-brand-navy/30 dark:text-brand-navy-light hover:opacity-80 cursor-pointer"
                          >
                            <MessageSquare size={12} />
                            코멘트 작성
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>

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
