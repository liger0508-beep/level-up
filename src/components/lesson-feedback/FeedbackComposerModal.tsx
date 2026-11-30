"use client";

import { useState, useEffect, useRef } from "react";
import { X, Paperclip, Image as ImageIcon, Video, Send, Loader2, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { uploadFile } from "@/lib/storage-sync";
import {
  createLessonFeedback,
  FeedbackAuthorRole,
  FeedbackMediaItem,
  FEEDBACK_ROLE_META,
  LessonFeedbackComment,
} from "@/lib/lesson-feedback-sync";

export interface AnalysisOption {
  id: string;
  label: string;
}

interface FeedbackComposerModalProps {
  open: boolean;
  onClose: () => void;
  athleteId: string;
  athleteName: string;
  defaultRole?: FeedbackAuthorRole;
  defaultAnalysisId?: string | null;
  analysisOptions?: AnalysisOption[];
  onCreated?: (comment: LessonFeedbackComment) => void;
}

export default function FeedbackComposerModal({
  open,
  onClose,
  athleteId,
  athleteName,
  defaultRole = "coach",
  defaultAnalysisId = null,
  analysisOptions = [],
  onCreated,
}: FeedbackComposerModalProps) {
  const [authorRole, setAuthorRole] = useState<FeedbackAuthorRole>(defaultRole);
  const [analysisId, setAnalysisId] = useState<string>(defaultAnalysisId || "");
  const [content, setContent] = useState("");
  const [media, setMedia] = useState<FeedbackMediaItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setAuthorRole(defaultRole);
      setAnalysisId(defaultAnalysisId || analysisOptions[0]?.id || "");
      setContent("");
      setMedia([]);
      setErrorMsg("");
    }
  }, [open, defaultRole, defaultAnalysisId, analysisOptions]);

  if (!open) return null;

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setUploading(true);
    setErrorMsg("");
    try {
      const uploaded: FeedbackMediaItem[] = [];
      for (const file of files) {
        const isVideo = file.type.startsWith("video/") || /\.(mp4|mov|webm|m4v)$/i.test(file.name);
        const url = await uploadFile(file, "records", "lesson-feedback");
        uploaded.push({
          url,
          type: isVideo ? "video" : "image",
          name: file.name,
        });
      }
      setMedia((prev) => [...prev, ...uploaded]);
    } catch (err: any) {
      setErrorMsg(err?.message || "파일 업로드 중 오류가 발생했습니다.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!content.trim() && media.length === 0) {
      setErrorMsg("코멘트 내용 또는 사진/영상을 추가해 주세요.");
      return;
    }

    setSubmitting(true);
    setErrorMsg("");
    try {
      const { comment } = await createLessonFeedback({
        athlete_id: athleteId,
        analysis_id: analysisId || null,
        author_role: authorRole,
        feedback_type: "comment",
        content: content.trim(),
        media,
      });
      onCreated?.(comment);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || "저장에 실패했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-100 dark:border-zinc-800">
          <div>
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
              진행 코멘트 작성
            </h3>
            <p className="text-sm text-zinc-500 mt-0.5">{athleteName} 선수</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-zinc-400 hover:text-zinc-600 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* 작성자 구분 */}
          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
              작성 구분
            </label>
            <div className="flex items-center gap-2 flex-wrap">
              {(["coach", "trainer", "director"] as FeedbackAuthorRole[]).map((role) => {
                const active = authorRole === role;
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => setAuthorRole(role)}
                    className={cn(
                      "px-3.5 py-1.5 rounded-full text-sm font-semibold border transition-all cursor-pointer",
                      active
                        ? "bg-brand-navy text-white border-brand-navy shadow-sm"
                        : "bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50"
                    )}
                  >
                    {FEEDBACK_ROLE_META[role].label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 연결할 분석 지시 선택 */}
          {analysisOptions.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                연결할 분석 지시
              </label>
              <select
                value={analysisId}
                onChange={(e) => setAnalysisId(e.target.value)}
                className="w-full rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-3.5 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-brand-navy/30"
              >
                <option value="">일반 코멘트 (특정 분석 미연결)</option>
                {analysisOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* 코멘트 내용 */}
          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
              코멘트 내용
            </label>
            <textarea
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="훈련 진행 상황, 특이사항, 지시/피드백 내용을 입력하세요..."
              className="w-full rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-3.5 py-3 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-brand-navy/30 resize-none"
            />
          </div>

          {/* 사진 / 영상 첨부 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                사진 · 영상 첨부
              </span>
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors cursor-pointer disabled:opacity-50"
              >
                {uploading ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Paperclip size={14} />
                )}
                {uploading ? "업로드 중..." : "파일 선택"}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*"
                multiple
                onChange={handleFileSelect}
                className="hidden"
              />
            </div>

            {media.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {media.map((item, idx) => (
                  <div
                    key={`${item.url}-${idx}`}
                    className="relative w-20 h-20 rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 group"
                  >
                    {item.type === "video" ? (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-zinc-900 text-white">
                        <Video size={20} />
                        <span className="text-[11px] mt-1">영상</span>
                      </div>
                    ) : (
                      <img
                        src={item.url}
                        alt={item.name || "첨부 이미지"}
                        className="w-full h-full object-cover"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => setMedia((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-red-600 cursor-pointer"
                      aria-label="첨부 삭제"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {errorMsg && (
            <p className="text-sm font-medium text-red-500">{errorMsg}</p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full text-sm font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={submitting || uploading}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-sm font-bold bg-brand-navy text-white hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Send size={15} />
              )}
              {submitting ? "저장 중..." : "등록하기"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
