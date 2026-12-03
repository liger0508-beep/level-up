export type FeedbackAuthorRole = "coach" | "trainer" | "director";
export type FeedbackType = "comment" | "periodic_check";

export interface FeedbackMediaItem {
  url: string;
  type: "image" | "video";
  name?: string;
}

export interface LessonFeedbackComment {
  id: string;
  athlete_id: string;
  analysis_id: string | null;
  author_id: string;
  author_name: string;
  author_role: FeedbackAuthorRole;
  feedback_type: FeedbackType;
  content: string;
  media: FeedbackMediaItem[];
  periodic_answers?: Record<string, unknown> | null;
  is_read_by_director: boolean;
  created_at: string;
  athlete_name?: string;
  athlete_branch?: string;
  analysis_date?: string | null;
  analysis_title?: string | null;
  analysis_category?: string | null;
  analysis_coach_content?: string | null;
}

export interface LessonInspectionOverviewRow {
  athlete_id: string;
  athlete_name: string;
  athlete_branch: string;
  coach_names: string[];
  latest_analysis_id: string | null;
  latest_analysis_date: string | null;
  latest_comment: LessonFeedbackComment | null;
  latest_periodic_coach: LessonFeedbackComment | null;
  latest_periodic_trainer: LessonFeedbackComment | null;
  unread_count: number;
}

export const FEEDBACK_ROLE_META: Record<
  FeedbackAuthorRole,
  { label: string; badgeClass: string }
> = {
  coach: {
    label: "레슨코치",
    badgeClass:
      "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60",
  },
  trainer: {
    label: "트레이너",
    badgeClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60",
  },
  director: {
    label: "감독",
    badgeClass:
      "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/60",
  },
};

export async function fetchLessonFeedbacks(params: {
  athleteId?: string;
  analysisId?: string;
}): Promise<{ comments: LessonFeedbackComment[]; needsMigration?: boolean }> {
  const qs = new URLSearchParams();
  if (params.athleteId) qs.set("athleteId", params.athleteId);
  if (params.analysisId) qs.set("analysisId", params.analysisId);
  const res = await fetch(`/api/lesson-feedback?${qs.toString()}`, {
    cache: "no-store",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "피드백을 불러오지 못했습니다.");
  }
  return res.json();
}

export async function fetchLessonFeedbackCounts(): Promise<Record<string, number>> {
  const res = await fetch("/api/lesson-feedback?mode=counts", {
    cache: "no-store",
  });
  if (!res.ok) return {};
  const data = await res.json().catch(() => ({}));
  return data?.counts || {};
}

export async function fetchLessonInspectionOverview(): Promise<{
  comments: LessonFeedbackComment[];
  overview: LessonInspectionOverviewRow[];
  unreadCount: number;
  needsMigration?: boolean;
}> {
  const res = await fetch("/api/lesson-feedback?mode=overview", {
    cache: "no-store",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "레슨 점검 현황을 불러오지 못했습니다.");
  }
  return res.json();
}

export async function createLessonFeedback(payload: {
  athlete_id: string;
  analysis_id?: string | null;
  author_role: FeedbackAuthorRole;
  feedback_type?: FeedbackType;
  content: string;
  media?: FeedbackMediaItem[];
  periodic_answers?: Record<string, unknown> | null;
}): Promise<{ comment: LessonFeedbackComment }> {
  const res = await fetch("/api/lesson-feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "피드백 저장에 실패했습니다.");
  }
  return res.json();
}

export async function markLessonFeedbacksRead(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await fetch("/api/lesson-feedback", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "mark_read", ids }),
  });
}

export async function updateLessonFeedback(
  id: string,
  content: string
): Promise<{ comment: LessonFeedbackComment }> {
  const res = await fetch("/api/lesson-feedback", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "update_content", id, content }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "피드백 수정에 실패했습니다.");
  }
  return res.json();
}

export async function deleteLessonFeedback(id: string): Promise<void> {
  const res = await fetch(`/api/lesson-feedback?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "피드백 삭제에 실패했습니다.");
  }
}
