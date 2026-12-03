"use client";

import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  MessageSquarePlus,
  FileText,
  ChevronRight,
  Play,
  X,
  Edit2,
  Trash2,
  ClipboardCheck,
  MessageSquare,
} from "lucide-react";
import {
  updateLessonFeedback,
  deleteLessonFeedback,
  FeedbackAuthorRole,
  FeedbackMediaItem,
  LessonFeedbackComment,
} from "@/lib/lesson-feedback-sync";

export interface HistoryAnalysisSummary {
  id: string;
  category?: string;
  createdAt: string;
  coachContent: string;
  trainerContent: string;
}

export const PART_META: Record<string, { label: string; badgeClass: string }> = {
  shot: {
    label: "샷",
    badgeClass:
      "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60",
  },
  approach: {
    label: "어프로치",
    badgeClass:
      "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60",
  },
  putt: {
    label: "퍼팅",
    badgeClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60",
  },
};

export function formatInstructionPreview(raw: string, stripCoachGreeting = false): string {
  const trimmed = raw.trim();
  const bracketIdx = trimmed.indexOf("[");
  let cut = bracketIdx > 0 ? trimmed.slice(0, bracketIdx) : trimmed;
  if (stripCoachGreeting) {
    cut = cut.replace(/^[^\n,]*코치님[,:\s]*/, "");
    const coreEndMatch = cut.match(/핵심입니다\.?/);
    if (coreEndMatch && coreEndMatch.index !== undefined) {
      cut = cut.slice(0, coreEndMatch.index + coreEndMatch[0].length);
    }
  }
  return cut.trim();
}

interface FeedbackHistoryTimelineProps {
  athleteId: string;
  athleteName: string;
  analyses: HistoryAnalysisSummary[];
  comments: LessonFeedbackComment[];
  needsMigration?: boolean;
  currentUserId?: string | null;
  isDirector?: boolean;
  onOpenComposer: (analysisId?: string | null) => void;
  onUpdated?: (updated: LessonFeedbackComment) => void;
  onDeleted?: (id: string) => void;
}

type RoleFilter = "all" | FeedbackAuthorRole | "periodic_check";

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

export default function FeedbackHistoryTimeline({
  athleteName,
  analyses,
  comments,
  needsMigration = false,
  currentUserId,
  isDirector = false,
  onOpenComposer,
  onUpdated,
  onDeleted,
}: FeedbackHistoryTimelineProps) {
  const router = useRouter();
  const [previewMedia, setPreviewMedia] = useState<FeedbackMediaItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [isUpdating, setIsUpdating] = useState(false);

  const commentsByAnalysis = useMemo(() => {
    const map = new Map<string, LessonFeedbackComment[]>();
    comments.forEach((c) => {
      const key = c.analysis_id || "__general__";
      const arr = map.get(key) || [];
      arr.push(c);
      map.set(key, arr);
    });
    map.forEach((arr, key) => {
      arr.sort(
        (a, b) =>
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );
      map.set(key, arr);
    });
    return map;
  }, [comments]);

  // Show analyses that have coach instructions OR have linked comments
  const visibleAnalyses = useMemo(() => {
    return analyses.filter(
      (a) =>
        a.coachContent.trim().length > 0 ||
        (commentsByAnalysis.get(a.id)?.length || 0) > 0
    );
  }, [analyses, commentsByAnalysis]);

  const generalComments = commentsByAnalysis.get("__general__") || [];

  async function handleDelete(id: string) {
    if (!window.confirm("이 피드백을 삭제하시겠습니까?")) return;
    setDeletingId(id);
    try {
      await deleteLessonFeedback(id);
      onDeleted?.(id);
    } catch (err: any) {
      alert(err?.message || "삭제에 실패했습니다.");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleSaveEdit(id: string) {
    if (!editingText.trim()) return;
    setIsUpdating(true);
    try {
      const { comment } = await updateLessonFeedback(id, editingText);
      onUpdated?.(comment);
      setEditingId(null);
      setEditingText("");
    } catch (err: any) {
      alert(err?.message || "수정에 실패했습니다.");
    } finally {
      setIsUpdating(false);
    }
  }

  function renderCommentCard(c: LessonFeedbackComment) {
    const canManage = Boolean(isDirector || (currentUserId && c.author_id === currentUserId));
    const isEditing = editingId === c.id;

    return (
      <div
        key={c.id}
        className="rounded-2xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-100 dark:border-zinc-800 p-3.5 space-y-2"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
              {c.author_name}
            </span>
            {c.feedback_type === "periodic_check" && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60">
                <ClipboardCheck size={11} />
                2주 정기점검
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-zinc-400">
              {formatKstShortDate(c.created_at)}
            </span>
            {canManage && !isEditing && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(c.id);
                    setEditingText(c.content || "");
                  }}
                  className="p-0.5 text-zinc-400 hover:text-brand-navy dark:hover:text-white transition-colors cursor-pointer"
                  aria-label="피드백 수정"
                >
                  <Edit2 size={13} />
                </button>
                <button
                  type="button"
                  disabled={deletingId === c.id}
                  onClick={() => handleDelete(c.id)}
                  className="p-0.5 text-zinc-400 hover:text-red-500 transition-colors cursor-pointer disabled:opacity-40"
                  aria-label="피드백 삭제"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            )}
          </div>
        </div>

        {isEditing ? (
          <div className="space-y-2">
            <textarea
              value={editingText}
              onChange={(e) => setEditingText(e.target.value)}
              rows={3}
              className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-brand-navy/30 resize-y"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setEditingText("");
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-zinc-700/60 cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                disabled={isUpdating || !editingText.trim()}
                onClick={() => handleSaveEdit(c.id)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-brand-navy text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {isUpdating ? "저장 중..." : "저장"}
              </button>
            </div>
          </div>
        ) : (
          c.content && (
            <p className="text-sm text-zinc-700 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap break-words">
              {c.content}
            </p>
          )
        )}

        {c.media && c.media.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {c.media.map((m, idx) => (
              <button
                key={`${m.url}-${idx}`}
                type="button"
                onClick={() => setPreviewMedia(m)}
                className="relative w-20 h-20 rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-700 bg-zinc-900 hover:opacity-90 transition-opacity cursor-pointer group"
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
                      <div className="w-7 h-7 rounded-full bg-white/90 text-zinc-900 flex items-center justify-center shadow">
                        <Play size={13} className="ml-0.5" />
                      </div>
                    </div>
                  </>
                ) : (
                  <img
                    src={m.url}
                    alt={m.name || "첨부 사진"}
                    className="w-full h-full object-cover"
                  />
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <section className="space-y-4">
      {needsMigration && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800/50 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
          DB 테이블 설정(`setup_lesson_feedback.sql`) 실행 후 피드백 작성 및 히스토리 저장이 활성화됩니다.
        </div>
      )}

      {/* 일반 피드백 (특정 분석 미연결) */}
      {generalComments.length > 0 && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-zinc-800 dark:text-zinc-100">
              <MessageSquare size={15} className="text-brand-navy dark:text-brand-navy-light" />
              일반 피드백
            </span>
            <button
              type="button"
              onClick={() => onOpenComposer(null)}
              className="text-sm font-semibold text-brand-navy dark:text-brand-navy-light hover:underline cursor-pointer"
            >
              + 추가
            </button>
          </div>
          <div className="space-y-2.5">{generalComments.map(renderCommentCard)}</div>
        </div>
      )}

      {/* 분석 지시 기준 스레드 타임라인 */}
      {visibleAnalyses.length > 0 ? (
        <div className="space-y-4">
          {visibleAnalyses.map((analysis) => {
            const linkedComments = commentsByAnalysis.get(analysis.id) || [];
            return (
              <div
                key={analysis.id}
                className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-4 sm:p-5 shadow-sm space-y-3.5"
              >
                {/* 분석 지시 헤더 */}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => router.push(`/analysis/${analysis.id}`)}
                    className="inline-flex items-center gap-1.5 text-sm font-bold text-zinc-900 dark:text-zinc-50 hover:text-brand-navy cursor-pointer min-w-0"
                  >
                    <FileText size={15} className="text-sky-500 shrink-0" />
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <span>{formatKstShortDate(analysis.createdAt)}</span>
                      {analysis.category && (() => {
                        const partKey = analysis.category.toLowerCase();
                        const partMeta = PART_META[partKey];
                        return (
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-semibold border shrink-0 ${
                              partMeta?.badgeClass ||
                              "bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700"
                            }`}
                          >
                            {partMeta?.label || analysis.category.toUpperCase()}
                          </span>
                        );
                      })()}
                    </span>
                    <ChevronRight size={15} className="text-zinc-400 shrink-0" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenComposer(analysis.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold bg-brand-navy text-white hover:opacity-90 transition-opacity shadow-sm cursor-pointer shrink-0"
                  >
                    <MessageSquarePlus size={13} />
                    작성
                  </button>
                </div>

                {/* 코치 내용 요약 */}
                {analysis.coachContent.trim() && (
                  <div className="pl-2 border-l-2 border-sky-200 dark:border-sky-800/60 text-sm text-zinc-700 dark:text-zinc-300">
                    <p className="whitespace-pre-line">
                      {formatInstructionPreview(analysis.coachContent, true)}
                    </p>
                  </div>
                )}

                {/* 연결된 댓글 히스토리 */}
                {linkedComments.length > 0 ? (
                  <div className="space-y-2.5 pt-1">
                    {linkedComments.map(renderCommentCard)}
                  </div>
                ) : (
                  <p className="text-sm text-zinc-400 pl-2">
                    아직 등록된 코치/감독 피드백이 없습니다.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      ) : generalComments.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl py-12 px-4 text-center space-y-2">
          <p className="text-sm text-zinc-400">
            {athleteName} 선수의 지시 · 피드백 히스토리가 아직 없습니다.
          </p>
          <button
            type="button"
            onClick={() => onOpenComposer(null)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold bg-brand-navy/10 text-brand-navy dark:bg-brand-navy/30 dark:text-brand-navy-light hover:opacity-80 cursor-pointer"
          >
            <MessageSquarePlus size={14} />
            첫 피드백 남기기
          </button>
        </div>
      ) : null}

      {/* 첨부 사진/영상 확대 모달 */}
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
    </section>
  );
}
