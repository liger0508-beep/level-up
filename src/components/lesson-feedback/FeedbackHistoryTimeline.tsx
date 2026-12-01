"use client";

import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  MessageSquarePlus,
  FileText,
  ChevronRight,
  Play,
  X,
  Trash2,
  ClipboardCheck,
  MessageSquare,
} from "lucide-react";
import {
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

const PART_LABELS: Record<string, string> = {
  shot: "샷",
  approach: "어프로치",
  putt: "퍼팅",
};

function formatInstructionPreview(raw: string): string {
  const trimmed = raw.trim();
  const bracketIdx = trimmed.indexOf("[");
  const cut = bracketIdx > 0 ? trimmed.slice(0, bracketIdx) : trimmed;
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
  onDeleted,
}: FeedbackHistoryTimelineProps) {
  const router = useRouter();
  const [previewMedia, setPreviewMedia] = useState<FeedbackMediaItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const commentsByAnalysis = useMemo(() => {
    const map = new Map<string, LessonFeedbackComment[]>();
    comments.forEach((c) => {
      const key = c.analysis_id || "__general__";
      const arr = map.get(key) || [];
      arr.push(c);
      map.set(key, arr);
    });
    return map;
  }, [comments]);

  // Show analyses that have coach/trainer instructions OR have linked comments
  const visibleAnalyses = useMemo(() => {
    return analyses.filter(
      (a) =>
        a.coachContent.trim().length > 0 ||
        a.trainerContent.trim().length > 0 ||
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

  function renderCommentCard(c: LessonFeedbackComment) {
    const canDelete = Boolean(isDirector || (currentUserId && c.author_id === currentUserId));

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
            {canDelete && (
              <button
                type="button"
                disabled={deletingId === c.id}
                onClick={() => handleDelete(c.id)}
                className="text-zinc-400 hover:text-red-500 transition-colors cursor-pointer disabled:opacity-40"
                aria-label="피드백 삭제"
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>

        {c.content && (
          <p className="text-sm text-zinc-700 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap break-words">
            {c.content}
          </p>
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
      {/* 상단 작성 버튼 */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => onOpenComposer(visibleAnalyses[0]?.id || null)}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-sm font-bold bg-brand-navy text-white hover:opacity-90 transition-opacity shadow-sm cursor-pointer shrink-0"
        >
          <MessageSquarePlus size={15} />
          피드백 작성
        </button>
      </div>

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
                    className="w-full flex items-center justify-between gap-2 text-sm font-bold text-zinc-900 dark:text-zinc-50 hover:text-brand-navy cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <FileText size={15} className="text-sky-500" />
                      <span>
                        {formatKstShortDate(analysis.createdAt)}
                        {analysis.category
                          ? ` · ${PART_LABELS[analysis.category.toLowerCase()] || analysis.category.toUpperCase()}`
                          : ""}
                      </span>
                    </span>
                    <ChevronRight size={15} className="text-zinc-400 shrink-0" />
                  </button>
                </div>

                {/* 코치 / 트레이너 내용 요약 */}
                <div className="space-y-5 pl-2 border-l-2 border-sky-200 dark:border-sky-800/60">
                  {analysis.coachContent.trim() && (
                    <div className="text-sm text-zinc-700 dark:text-zinc-300 space-y-0.5">
                      <p className="font-bold text-blue-600 dark:text-blue-400">
                        [코치 내용]
                      </p>
                      <p className="line-clamp-2 whitespace-pre-line">
                        {formatInstructionPreview(analysis.coachContent)}
                      </p>
                    </div>
                  )}
                  {analysis.trainerContent.trim() && (
                    <div className="text-sm text-zinc-700 dark:text-zinc-300 space-y-0.5">
                      <p className="font-bold text-emerald-600 dark:text-emerald-400">
                        [트레이너 내용]
                      </p>
                      <p className="line-clamp-2 whitespace-pre-line">
                        {formatInstructionPreview(analysis.trainerContent)}
                      </p>
                    </div>
                  )}
                </div>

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
