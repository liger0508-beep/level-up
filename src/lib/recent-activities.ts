import {
  BookOpen,
  Calendar,
  Dumbbell,
  Flag,
  LineChart,
  MessageSquare,
  Trophy,
} from "lucide-react";

export type ActivityKind =
  | "analysis"
  | "feedback"
  | "lesson"
  | "training"
  | "challenge"
  | "schedule"
  | "consultation"
  | "score";

export interface ActivityItem {
  id: string;
  kind: ActivityKind;
  kindLabel: string;
  title: string;
  body?: string;
  categoryLabel?: string;
  athleteId: string;
  athleteName: string;
  actorName: string;
  dateLabel: string;
  sortTime: number;
  href: string;
}

export const ACTIVITY_KIND_META: Record<
  ActivityKind,
  { label: string; icon: typeof BookOpen; iconBg: string; iconColor: string }
> = {
  analysis: {
    label: "분석",
    icon: LineChart,
    iconBg: "bg-orange-50 dark:bg-orange-950/30",
    iconColor: "text-orange-500",
  },
  feedback: {
    label: "피드백",
    icon: MessageSquare,
    iconBg: "bg-indigo-50 dark:bg-indigo-950/30",
    iconColor: "text-indigo-500",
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

const SCHEDULE_EVENT_LABELS: Record<string, string> = {
  analysis: "분석",
  lesson: "레슨",
  training: "훈련",
  consultation: "상담",
  other: "기타",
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

function extractAnalysisOverviewPreview(rawContent: string): string {
  if (!rawContent) return "";
  let text = String(rawContent);
  const memoIdx = text.indexOf("[메모]");
  if (memoIdx !== -1) text = text.slice(0, memoIdx).trim();

  const coachIdx = text.indexOf("[분석 내용 - 코치]");
  if (coachIdx !== -1) {
    let coachText = text.slice(coachIdx + "[분석 내용 - 코치]".length).trim();
    const stopMarkers = ["[분석 내용 - 트레이너]", "[트레이너 내용]", "[교정 후]"];
    let cutIdx = coachText.length;
    for (const marker of stopMarkers) {
      const idx = coachText.indexOf(marker);
      if (idx !== -1 && idx < cutIdx) cutIdx = idx;
    }
    coachText = coachText.slice(0, cutIdx).trim();
    const bracketIdx = coachText.indexOf("[");
    if (bracketIdx > 0) coachText = coachText.slice(0, bracketIdx).trim();
    coachText = coachText.replace(/^[^\n,]*코치님[,:\s]*/, "").trim();
    const coreEndMatch = coachText.match(/핵심입니다\.?/);
    if (coreEndMatch && coreEndMatch.index !== undefined) {
      coachText = coachText.slice(0, coreEndMatch.index + coreEndMatch[0].length).trim();
    }
    if (coachText) return coachText;
  }

  let playerText = text;
  if (coachIdx !== -1) playerText = playerText.slice(0, coachIdx).trim();
  const trainerIdx = playerText.indexOf("[분석 내용 - 트레이너]");
  if (trainerIdx !== -1) playerText = playerText.slice(0, trainerIdx).trim();
  const afterIdx = playerText.indexOf("[교정 후]");
  if (afterIdx !== -1) playerText = playerText.slice(0, afterIdx).trim();

  const playerMarker = "[분석 내용 - 선수]";
  const playerIdx = playerText.indexOf(playerMarker);
  if (playerIdx !== -1) {
    playerText = playerText.slice(playerIdx + playerMarker.length).trim();
  } else if (playerText.indexOf("[목표 설정]") !== -1) {
    return "";
  }

  const paragraphs = playerText
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paragraphs.length === 0) return "";

  const firstParagraph = paragraphs[0];
  const isGreeting =
    /정리해줄게/.test(firstParagraph) ||
    /^[가-힣A-Za-z0-9_]+[아야],\s/.test(firstParagraph);
  if (isGreeting && paragraphs.length > 1) {
    return paragraphs[1];
  }
  if (isGreeting) {
    const lines = playerText.split("\n").map((l) => l.trim()).filter(Boolean);
    return lines.slice(1).join("\n").trim();
  }
  return firstParagraph;
}

export async function fetchRecentActivitiesForAthletes(
  supabase: any,
  {
    targetAthleteIds,
    athletesMap,
    canLoadFeedback = false,
    limitPerTable = 10,
  }: {
    targetAthleteIds: string[];
    athletesMap: Record<string, { id: string; name: string }>;
    canLoadFeedback?: boolean;
    limitPerTable?: number;
  }
): Promise<ActivityItem[]> {
  if (targetAthleteIds.length === 0) return [];

  const [
    { data: recordsData },
    { data: challengesData },
    { data: schedulesData },
    { data: consultationsData },
    { data: scorecardsData },
    feedbackRes,
  ] = await Promise.all([
    supabase
      .from("records")
      .select(
        "id, user_id, type, category, title, content, created_at, inserted_at, coach:users!records_coach_id_fkey(name)"
      )
      .in("user_id", targetAthleteIds)
      .in("type", ["analysis", "lesson", "training"])
      .order("created_at", { ascending: false })
      .limit(limitPerTable),
    supabase
      .from("test_sessions")
      .select(
        "id, user_id, category, title, total_score, created_at, coach:users!test_sessions_coach_id_fkey(name)"
      )
      .in("user_id", targetAthleteIds)
      .order("created_at", { ascending: false })
      .limit(limitPerTable),
    supabase
      .from("schedules")
      .select(
        "id, user_id, title, event_type, start_time, created_at, creator:users!schedules_creator_id_fkey(name)"
      )
      .in("user_id", targetAthleteIds)
      .order("created_at", { ascending: false })
      .limit(limitPerTable),
    supabase
      .from("consultations")
      .select("id, user_id, date, title, coach_name, created_at")
      .in("user_id", targetAthleteIds)
      .order("created_at", { ascending: false })
      .limit(limitPerTable),
    supabase
      .from("scorecards")
      .select("id, athlete_id, round_date, course_name, total_score, created_at")
      .in("athlete_id", targetAthleteIds)
      .order("created_at", { ascending: false })
      .limit(limitPerTable),
    canLoadFeedback
      ? supabase
          .from("lesson_feedback_comments")
          .select("id, athlete_id, analysis_id, author_name, content, created_at")
          .in("athlete_id", targetAthleteIds)
          .order("created_at", { ascending: false })
          .limit(limitPerTable)
      : Promise.resolve({ data: [] as any[] }),
  ]);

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
      : cleanTitle || ACTIVITY_KIND_META[kind].label;

    const body =
      kind === "analysis"
        ? extractAnalysisOverviewPreview(r.content || "") || displayTitle
        : displayTitle;

    items.push({
      id: `rec-${r.id}`,
      kind,
      kindLabel: kind === "analysis" ? "분석 내용" : ACTIVITY_KIND_META[kind].label,
      title: displayTitle,
      body,
      categoryLabel: categoryLabel || undefined,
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
      kindLabel: ACTIVITY_KIND_META.challenge.label,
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
    const titleStr = String(s.title || "");
    const cleanTitle = stripAthleteName(titleStr, athlete.name).replace(/^\[(.*?)\]$/, "$1");
    const resolvedType = titleStr.startsWith("[분석]")
      ? "analysis"
      : titleStr.startsWith("[상담]")
        ? "consultation"
        : titleStr.startsWith("기타") || titleStr.startsWith("[기타]")
          ? "other"
          : s.event_type;
    const typeLabel = SCHEDULE_EVENT_LABELS[resolvedType] || cleanTitle || "예약";
    items.push({
      id: `sch-${s.id}`,
      kind: "schedule",
      kindLabel: ACTIVITY_KIND_META.schedule.label,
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
      kindLabel: ACTIVITY_KIND_META.consultation.label,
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
      kindLabel: ACTIVITY_KIND_META.score.label,
      title: `${sc.course_name || "라운드"}${sc.total_score ? ` (${sc.total_score}타)` : ""}`,
      athleteId: athlete.id,
      athleteName: athlete.name,
      actorName: athlete.name,
      dateLabel: formatShortDate(sc.round_date || sc.created_at),
      sortTime: ts,
      href: `/scores/${sc.id}`,
    });
  });

  ((feedbackRes as any)?.data || []).forEach((fb: any) => {
    const athlete = athletesMap[fb.athlete_id];
    if (!athlete || !fb.content?.trim()) return;
    const ts = new Date(fb.created_at).getTime() || 0;
    items.push({
      id: `fb-${fb.id}`,
      kind: "feedback",
      kindLabel: ACTIVITY_KIND_META.feedback.label,
      title: fb.content,
      body: fb.content,
      athleteId: athlete.id,
      athleteName: athlete.name,
      actorName: fb.author_name || "-",
      dateLabel: formatShortDate(fb.created_at),
      sortTime: ts,
      href: fb.analysis_id ? `/analysis/${fb.analysis_id}` : "/coach-athletes",
    });
  });

  items.sort((a, b) => b.sortTime - a.sortTime);
  return items;
}
