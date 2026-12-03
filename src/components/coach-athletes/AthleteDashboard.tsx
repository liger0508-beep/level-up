"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  MapPin,
  CalendarCheck,
  BookOpen,
  Trophy,
  Target,
  User,
  UserCheck,
  Dumbbell,
  Flag,
  Calendar,
  MessageSquare,
  MessageSquarePlus,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Clock,
  BarChart3,
  FileText,
  Activity,
  X,
} from "lucide-react";
import { cn, getKstDateStr } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { getStoredTournaments, Tournament } from "@/lib/tournament-sync";
import { calculateScorecardAnalysis, HoleAnalysis } from "@/lib/score-calculations";
import { fetchPlansByAthlete, getPlainText as getPlanPlainText } from "@/lib/plan-sync";
import { fetchJournalsByAthlete } from "@/lib/journal-sync";
import ReferenceDataModal from "@/components/lesson/ReferenceDataModal";
import FeedbackHistoryTimeline from "@/components/lesson-feedback/FeedbackHistoryTimeline";
import FeedbackComposerModal from "@/components/lesson-feedback/FeedbackComposerModal";
import {
  fetchLessonFeedbacks,
  markLessonFeedbacksRead,
  LessonFeedbackComment,
} from "@/lib/lesson-feedback-sync";

export interface DashboardAthlete {
  id: string;
  name: string;
  branch?: string;
}

interface ParsedAnalysis {
  id: string;
  category: string;
  categoryLabel: string;
  createdAt: string;
  dateLabel: string;
  coachName: string;
  goalContent: string;
  playerContent: string;
  coachContent: string;
  trainerContent: string;
}

interface TrainingPartSummary {
  key: "shot" | "shortgame" | "putt" | "physical";
  label: string;
  analysisId: string | null;
  dateLabel: string;
  itemsText: string;
  isDefault?: boolean;
}

const DEFAULT_TRAINING_PRESCRIPTIONS: Record<
  "shot" | "shortgame" | "putt" | "physical",
  { summary: string; title: string; fullText: string }
> = {
  shot: {
    summary:
      "1. 셋업의 안정감\n① 밸런스 셋업\n② 얼라인먼트 스틱 + 배치\n\n2. 루틴\n① 타깃 바꿔가며 루틴 수행",
    title: "샷 훈련법 처방 (기본 훈련)",
    fullText: `1. 셋업의 안정감
매 샷 같은 셋업을 만들 수 있어야 스윙이 안정됩니다. 밸런스를 먼저 잡고, 얼라인먼트 스틱으로 볼 위치와 정렬을 눈으로 확인하게 해주세요.

• 밸런스 셋업: 체중을 좌우 5:5, 발바닥 중앙에 두고 어드레스한 뒤 코치가 가볍게 밀어 흔들림이 없는지 확인합니다.

• 얼라인먼트 스틱 + 배치: 타깃 라인과 평행한 스틱과 볼 위치에 수직 스틱을 + 모양으로 놓고, 클럽별 볼 위치와 발·골반·어깨 정렬을 확인합니다.

2. 루틴
같은 타깃에 반복해서 치지 않고, 매 샷 타깃을 바꿔가며 루틴을 처음부터 수행하게 해주세요. 앞에서 익힌 셋업 루틴 안에서 자연스럽게 반복되는 것이 목표입니다.

• 타깃 바꿔가며 루틴 수행
매 샷 타깃을 바꾸고, 타깃 확인 → 중간 목표 설정 → 연습 스윙 → 셋업·정렬 → 스윙 → 피니시 유지 순서를 매번 같게 수행합니다.`,
  },
  shortgame: {
    summary: "① 셋업의 안정감\n② 상황별 훈련",
    title: "숏게임 훈련법 처방 (기본 훈련)",
    fullText: `숏게임 훈련은 셋업의 안정감, 상황별 대응 두 가지를 중점으로 지도해 주세요. 다양한 기술보다 기본 셋업을 먼저 자리 잡은 뒤 상황별 훈련으로 넓혀가는 것이 목표입니다.

1. 셋업의 안정감
숏게임은 셋업이 컨택과 거리감을 대부분 결정합니다. 매 샷 같은 셋업을 만들 수 있도록 밸런스와 볼 위치·정렬을 먼저 잡아주세요.

2. 상황별 훈련
앞에서 익힌 셋업을 실제 라운드에서 자주 만나는 상황에 맞춰 샷을 선택하고 대응하는 것이 목표입니다. 러프, 타이트 라이, 오르막·내리막 경사에서 볼 위치와 체중을 조정해 라이별 대응 능력을 향상시켜 주세요.`,
  },
  putt: {
    summary: "1. 방향성\n① 셋업 정렬\n② 게이트 드릴\n③ 숏퍼트 클락 드릴",
    title: "퍼팅 훈련법 처방 (기본 훈련)",
    fullText: `퍼팅 훈련은 방향을 중점으로 먼저 지도해 주세요. 원하는 방향으로 볼을 보내는 기초를 잡는 것이 목표입니다.

셋업과 정렬을 먼저 잡고, 짧은 거리에서 출발 방향을 확인해 주세요.

• 셋업·정렬: 얼라인먼트 스틱을 + 모양으로 놓고, 볼 위치(왼눈 아래)와 퍼터 페이스·어깨 라인이 타깃 라인에 맞는지 확인합니다.

• 게이트 드릴: 볼 앞 약 30cm에 퍼터 헤드보다 약간 넓게 티 2개를 꽂고, 볼이 게이트 사이로 출발하는지 확인합니다.

• 숏퍼트 클락 드릴: 홀 주변 시계 방향으로 1m·1.5m 볼을 놓고, 한 바퀴씩 연속으로 성공시킵니다.

코칭 포인트: 스트로크 중 머리와 하체가 움직이지 않는지, 볼이 출발한 뒤에도 바로 고개를 들지 않는지 확인해 주세요.`,
  },
  physical: {
    summary:
      "1. 몸풀기\n① 정확한 동작 지도\n② 동작별 이유 설명\n\n2. 헬스 기구 사용법\n① 기구별 사용법\n② 정확한 자세",
    title: "트레이닝 훈련법 처방 (기본 훈련)",
    fullText: `선수가 동작을 정확히 이해하고 혼자서도 바르게 할 수 있게 되는 것이 목표입니다.

1. 아침 몸풀기
몸풀기는 동작 하나하나를 정확하게 지도해 주세요. 동작의 순서와 방법만 알려주는 것이 아니라, 각 동작이 어느 부위를 풀어주고 골프 스윙에 어떤 도움이 되는지 함께 설명해 주시기 바랍니다.

• 정확한 동작 지도: 시작 자세, 움직이는 방향과 범위, 호흡을 하나씩 시범을 보이며 알려주고, 선수가 직접 해볼 때 틀린 부분을 바로 잡아줍니다.

• 도움이 되는 이유 설명: 동작마다 어느 부위가 풀리는지, 그것이 셋업·회전·균형 등 스윙의 어떤 부분에 도움이 되는지 설명해 선수가 목적을 이해하고 움직이게 합니다.

• 코칭 포인트: 선수가 이유를 알고 하면 혼자 할 때도 대충 하지 않습니다. 몸풀기가 습관이 될 수 있도록 처음에 정확하게 잡아주세요.

2. 헬스 기구 사용법과 정확한 자세
기구마다 사용법과 정확한 자세를 처음부터 제대로 익히게 해주세요. 잘못된 세팅과 자세는 운동 효과를 떨어뜨리고 부상으로 이어질 수 있습니다.

• 기구별 사용법: 시트 높이, 패드 위치, 손잡이와 발 위치 등 기구 세팅을 선수 체격에 맞춰 알려주고, 무게 설정과 안전하게 시작하고 마무리하는 방법을 지도합니다.

• 정확한 자세: 동작 중 유지해야 할 자세와 움직이는 범위, 속도를 알려주고, 반동이나 잘못된 자세가 나오면 바로 교정합니다.

• 코칭 포인트: 처음에는 가벼운 무게로 자세를 먼저 익히게 하고, 선수가 혼자서도 세팅부터 자세까지 정확히 할 수 있는지 확인해 주세요.`,
  },
};

interface ScorecardWithAnalysis {
  id: string;
  round_date: string;
  course_name: string;
  total_score: number | null;
  holes: HoleAnalysis[];
}

function formatShortDate(raw?: string | null): string {
  if (!raw) return "-";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw).slice(0, 10);
  const kst = new Date(d.toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
  const mm = String(kst.getMonth() + 1).padStart(2, "0");
  const dd = String(kst.getDate()).padStart(2, "0");
  return `${mm}.${dd}`;
}

const WEEKDAYS_KO = ["일", "월", "화", "수", "목", "금", "토"];

function formatDateTimeKst(raw?: string | null): string {
  if (!raw) return "-";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw).slice(0, 16);
  const kst = new Date(d.toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
  const month = kst.getMonth() + 1;
  const day = kst.getDate();
  const weekday = WEEKDAYS_KO[kst.getDay()];
  const hh = String(kst.getHours()).padStart(2, "0");
  const min = String(kst.getMinutes()).padStart(2, "0");
  return `${month}월 ${day}일(${weekday}) ${hh}:${min}`;
}

function getRelativeDayLabel(rawDate?: string | null, todayKst?: string): string {
  if (!rawDate || !todayKst) return "-";
  const d = new Date(rawDate);
  if (Number.isNaN(d.getTime())) return "-";
  const kstStr = d.toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });
  const t1 = new Date(`${kstStr}T00:00:00Z`).getTime();
  const t2 = new Date(`${todayKst}T00:00:00Z`).getTime();
  const diffDays = Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
  const short = formatShortDate(rawDate);
  if (diffDays <= 0) return `오늘 (${short})`;
  if (diffDays === 1) return `어제 (${short})`;
  return `${diffDays}일 전 (${short})`;
}

function calcDDay(targetDateStr: string, todayKst: string): { label: string; diff: number } {
  const t1 = new Date(`${todayKst}T00:00:00Z`).getTime();
  const t2 = new Date(`${targetDateStr}T00:00:00Z`).getTime();
  const diff = Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
  if (diff === 0) return { label: "D-Day", diff: 0 };
  if (diff > 0) return { label: `D-${diff}`, diff };
  return { label: `D+${Math.abs(diff)}`, diff };
}

function parseAnalysisRecord(r: any): ParsedAnalysis {
  let rawContent = String(r.content || "");
  const memoIdx = rawContent.indexOf("[메모]");
  if (memoIdx !== -1) rawContent = rawContent.substring(0, memoIdx).trim();

  let trainerContent = "";
  const trainerIdx = rawContent.indexOf("[분석 내용 - 트레이너]");
  if (trainerIdx !== -1) {
    trainerContent = rawContent.substring(trainerIdx + "[분석 내용 - 트레이너]".length).trim();
    rawContent = rawContent.substring(0, trainerIdx).trim();
  }

  let coachContent = "";
  const coachIdx = rawContent.indexOf("[분석 내용 - 코치]");
  if (coachIdx !== -1) {
    coachContent = rawContent.substring(coachIdx + "[분석 내용 - 코치]".length).trim();
    rawContent = rawContent.substring(0, coachIdx).trim();
  }

  let goalContent = "";
  let playerContent = rawContent;
  const goalIdx = playerContent.indexOf("[목표 설정]");
  if (goalIdx !== -1) {
    const playerIdx = playerContent.indexOf("[분석 내용 - 선수]");
    if (playerIdx !== -1) {
      goalContent = playerContent.substring(goalIdx + "[목표 설정]".length, playerIdx).trim();
      playerContent = playerContent.substring(playerIdx + "[분석 내용 - 선수]".length).trim();
    } else {
      goalContent = playerContent.substring(goalIdx + "[목표 설정]".length).trim();
      playerContent = "";
    }
  } else {
    const playerIdx = playerContent.indexOf("[분석 내용 - 선수]");
    if (playerIdx !== -1) {
      playerContent = playerContent.substring(playerIdx + "[분석 내용 - 선수]".length).trim();
    }
  }

  const afterIdx = playerContent.indexOf("[교정 후]");
  if (afterIdx !== -1) {
    playerContent = playerContent.substring(0, afterIdx).trim();
  }

  const cat = String(r.category || "").toLowerCase();
  const categoryLabel =
    cat === "shot"
      ? "Shot"
      : cat === "approach"
        ? "Approach"
        : cat === "putt" || cat === "putting"
          ? "Putt"
          : r.category
            ? String(r.category).toUpperCase()
            : "전체";

  return {
    id: r.id,
    category: cat,
    categoryLabel,
    createdAt: r.created_at,
    dateLabel: formatShortDate(r.created_at),
    coachName: r.coach?.name || "-",
    goalContent,
    playerContent,
    coachContent,
    trainerContent,
  };
}

function extractBracketSection(text: string, marker: string): string {
  if (!text) return "";
  const idx = text.indexOf(marker);
  if (idx === -1) return "";
  let sub = text.substring(idx + marker.length);
  const nextBracket = sub.search(/\n\s*\[[^\]]+\]/);
  if (nextBracket !== -1) {
    sub = sub.substring(0, nextBracket);
  }
  return sub.trim();
}

function stripDurationParens(text: string): string {
  return text.replace(/\s*\(\s*\d+\s*분\s*\)/g, "").replace(/[ \t]{2,}/g, " ").trim();
}

function extractNumberedItems(sectionText: string): string {
  if (!sectionText) return "";
  const lines = sectionText
    .split("\n")
    .map((l) => stripDurationParens(l))
    .filter(Boolean);
  const numbered = lines.filter((l) => /^(?:\d+[.)]|[①-⑳])\s*/.test(l));
  return (numbered.length > 0 ? numbered : lines).join("\n");
}

export default function AthleteDashboard({
  athlete,
  coachName,
  userRole,
}: {
  athlete: DashboardAthlete;
  coachName?: string;
  userRole?: string | null;
}) {
  const router = useRouter();
  const supabase = createClient();
  const isAthleteViewer = userRole === "athlete" || userRole === "parent";
  const canViewFeedback = Boolean(
    userRole &&
    ["coach", "trainer", "head_coach", "admin", "headquarter", "office", "super_admin", "superadmin"].includes(
      userRole
    )
  );

  const [loading, setLoading] = useState(true);
  const [attendanceCount, setAttendanceCount] = useState(0);

  const [analyses, setAnalyses] = useState<ParsedAnalysis[]>([]);
  const [analysisPartFilter, setAnalysisPartFilter] = useState<"shot" | "approach" | "putt">("shot");
  const [showPlayerAnalysis, setShowPlayerAnalysis] = useState(false);
  const [showCoachAnalysis, setShowCoachAnalysis] = useState(false);
  const [showTrainerAnalysis, setShowTrainerAnalysis] = useState(false);

  const [trainingParts, setTrainingParts] = useState<TrainingPartSummary[]>([]);
  const [selectedPrescription, setSelectedPrescription] = useState<{
    title: string;
    fullText: string;
  } | null>(null);

  const [scorecards, setScorecards] = useState<ScorecardWithAnalysis[]>([]);
  const [scoreCountFilter, setScoreCountFilter] = useState<1 | 3 | 5>(3);
  const [isScoreModalOpen, setIsScoreModalOpen] = useState(false);

  const [dashboardTab, setDashboardTab] = useState<"dashboard" | "history">("dashboard");
  const [feedbackComments, setFeedbackComments] = useState<LessonFeedbackComment[]>([]);
  const [feedbackNeedsMigration, setFeedbackNeedsMigration] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [lastSeenFeedbackAt, setLastSeenFeedbackAt] = useState<string>("");
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerAnalysisId, setComposerAnalysisId] = useState<string | null>(null);

  const [nextAnalysisSchedule, setNextAnalysisSchedule] = useState<{
    startTime: string;
    creatorName: string;
    title: string;
  } | null>(null);
  const [latestAthleteConsultation, setLatestAthleteConsultation] = useState<{
    id: string;
    date: string;
    title: string;
    coachName: string;
  } | null>(null);
  const [latestParentConsultation, setLatestParentConsultation] = useState<{
    id: string;
    date: string;
    title: string;
    coachName: string;
  } | null>(null);
  const [pastTournament, setPastTournament] = useState<{
    name: string;
    date: string;
    score?: string;
    rank?: string;
  } | null>(null);
  const [nextTournament, setNextTournament] = useState<{
    name: string;
    date: string;
    dDayLabel: string;
    venue?: string;
  } | null>(null);
  const [latestLessonItem, setLatestLessonItem] = useState<{
    id: string;
    title: string;
    date: string;
    coachName: string;
  } | null>(null);
  const [latestTrainingItem, setLatestTrainingItem] = useState<{
    id: string;
    title: string;
    date: string;
    coachName: string;
  } | null>(null);
  const [latestPlanItem, setLatestPlanItem] = useState<{
    id: string;
    title: string;
    preview: string;
    date: string;
    href: string;
  } | null>(null);
  const [latestJournalItem, setLatestJournalItem] = useState<{
    id: string;
    title: string;
    preview: string;
    date: string;
    href: string;
  } | null>(null);
  const [latestChallengeItem, setLatestChallengeItem] = useState<{
    id: string;
    title: string;
    date: string;
    score?: number | null;
  } | null>(null);

  const todayKst = useMemo(() => getKstDateStr(), []);
  const currentMonth = todayKst.slice(0, 7);
  const currentMonthEnd = useMemo(() => {
    const [y, m] = currentMonth.split("-").map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    return `${currentMonth}-${String(lastDay).padStart(2, "0")}`;
  }, [currentMonth]);

  useEffect(() => {
    let cancelled = false;

    async function loadDashboard() {
      setLoading(true);
      setShowCoachAnalysis(false);
      setShowTrainerAnalysis(false);
      try {
        const [
          authRes,
          feedbackRes,
          { data: attData },
          { data: analysisData },
          { data: scorecardRows },
          { data: scheduleData },
          { data: consultationData },
          { data: tourResultData },
          allTournaments,
          { data: latestLessonRows },
          { data: latestTrainingRows },
          { data: latestChallengeRows },
          athletePlans,
          athleteJournals,
        ] = await Promise.all([
          supabase.auth.getUser(),
          canViewFeedback
            ? fetchLessonFeedbacks({ athleteId: athlete.id }).catch(() => ({
              comments: [],
              needsMigration: false,
            }))
            : Promise.resolve({ comments: [], needsMigration: false }),
          supabase
            .from("attendance")
            .select("id, date")
            .eq("athlete_id", athlete.id)
            .gte("date", `${currentMonth}-01`)
            .lte("date", currentMonthEnd),
          supabase
            .from("records")
            .select("id, category, title, content, created_at, coach:users!records_coach_id_fkey(name)")
            .eq("user_id", athlete.id)
            .eq("type", "analysis")
            .in("category", ["shot", "approach", "putt"])
            .order("created_at", { ascending: false })
            .limit(30),
          supabase
            .from("scorecards")
            .select("id, round_date, course_name, total_score, created_at")
            .eq("athlete_id", athlete.id)
            .order("round_date", { ascending: false })
            .order("created_at", { ascending: false })
            .limit(20),
          supabase
            .from("schedules")
            .select("id, title, event_type, start_time, status, creator:users!schedules_creator_id_fkey(name)")
            .eq("user_id", athlete.id)
            .gte("start_time", `${todayKst}T00:00:00+09:00`)
            .order("start_time", { ascending: true })
            .limit(20),
          supabase
            .from("consultations")
            .select("*")
            .eq("user_id", athlete.id)
            .order("date", { ascending: false })
            .order("created_at", { ascending: false })
            .limit(20),
          supabase
            .from("tournament_results")
            .select("*, tournaments(name, date, year)")
            .eq("athlete_name", athlete.name)
            .order("round_date", { ascending: false })
            .limit(10),
          getStoredTournaments(),
          supabase
            .from("records")
            .select("id, category, title, created_at, coach:users!records_coach_id_fkey(name)")
            .eq("user_id", athlete.id)
            .eq("type", "lesson")
            .order("created_at", { ascending: false })
            .limit(1),
          supabase
            .from("records")
            .select("id, category, title, created_at, coach:users!records_coach_id_fkey(name)")
            .eq("user_id", athlete.id)
            .eq("type", "training")
            .order("created_at", { ascending: false })
            .limit(1),
          supabase
            .from("test_sessions")
            .select("id, category, title, total_score, created_at")
            .eq("user_id", athlete.id)
            .order("created_at", { ascending: false })
            .limit(1),
          fetchPlansByAthlete(athlete.name).catch(() => []),
          fetchJournalsByAthlete(athlete.name).catch(() => []),
        ]);

        if (cancelled) return;

        setCurrentUserId(authRes?.data?.user?.id || null);
        setFeedbackComments(feedbackRes.comments || []);
        setFeedbackNeedsMigration(Boolean(feedbackRes.needsMigration));
        try {
          setLastSeenFeedbackAt(
            localStorage.getItem(`lesson_feedback_seen_${athlete.id}`) || ""
          );
        } catch {
          setLastSeenFeedbackAt("");
        }

        // 1. Attendance count (unique dates this month)
        const uniqueAttDates = new Set((attData || []).map((a: any) => a.date).filter(Boolean));
        setAttendanceCount(uniqueAttDates.size || (attData || []).length);

        // 2. Analyses
        const parsedAnalyses = (analysisData || []).map(parseAnalysisRecord);
        setAnalyses(parsedAnalyses);
        const latestCat = parsedAnalyses[0]?.category;
        if (latestCat === "approach") setAnalysisPartFilter("approach");
        else if (latestCat === "putt" || latestCat === "putting") setAnalysisPartFilter("putt");
        else setAnalysisPartFilter("shot");

        // 3. 훈련 현황 (분석 내용 - 코치 [훈련] 1,2... & 분석 내용 - 트레이너 [요청])
        const shotAnalysis = parsedAnalyses.find((a) => a.category === "shot");
        const shortGameAnalysis = parsedAnalyses.find((a) => a.category === "approach");
        const puttAnalysis = parsedAnalyses.find(
          (a) => a.category === "putt" || a.category === "putting"
        );
        const physicalAnalysis = parsedAnalyses.find(
          (a) => extractBracketSection(a.trainerContent, "[요청]").length > 0
        );

        const makePartSummary = (
          key: "shot" | "shortgame" | "putt" | "physical",
          label: string,
          analysis: ParsedAnalysis | undefined,
          rawText: string
        ): TrainingPartSummary => {
          const cleaned = rawText.trim();
          if (cleaned) {
            return {
              key,
              label,
              analysisId: analysis?.id || null,
              dateLabel: analysis?.dateLabel || "",
              itemsText: cleaned,
              isDefault: false,
            };
          }
          return {
            key,
            label,
            analysisId: null,
            dateLabel: "기본",
            itemsText: DEFAULT_TRAINING_PRESCRIPTIONS[key].summary,
            isDefault: true,
          };
        };

        const partSummaries: TrainingPartSummary[] = [
          makePartSummary(
            "shot",
            "샷 훈련",
            shotAnalysis,
            shotAnalysis ? extractNumberedItems(extractBracketSection(shotAnalysis.coachContent, "[훈련]")) : ""
          ),
          makePartSummary(
            "shortgame",
            "숏게임 훈련",
            shortGameAnalysis,
            shortGameAnalysis
              ? extractNumberedItems(extractBracketSection(shortGameAnalysis.coachContent, "[훈련]"))
              : ""
          ),
          makePartSummary(
            "putt",
            "퍼팅 훈련",
            puttAnalysis,
            puttAnalysis ? extractNumberedItems(extractBracketSection(puttAnalysis.coachContent, "[훈련]")) : ""
          ),
          makePartSummary(
            "physical",
            "피지컬 훈련",
            physicalAnalysis,
            physicalAnalysis
              ? stripDurationParens(extractBracketSection(physicalAnalysis.trainerContent, "[요청]"))
              : ""
          ),
        ];
        setTrainingParts(partSummaries);

        // 5. Next Analysis Schedule
        const nextSch = (scheduleData || []).find(
          (s: any) =>
            s.status !== "cancelled" &&
            (s.event_type === "analysis" || String(s.title || "").includes("[분석]"))
        );
        setNextAnalysisSchedule(
          nextSch
            ? {
              startTime: nextSch.start_time,
              creatorName: (nextSch.creator as any)?.name || "-",
              title: nextSch.title || "분석 예약",
            }
            : null
        );

        // 6. Latest Athlete & Parent Consultations
        const isParentCons = (c: any) =>
          ["parent_first", "parent_1st", "parent_2nd"].includes(String(c.category || "")) ||
          String(c.title || "").includes("학부모");

        const latestAthleteCon = (consultationData || []).find((c: any) => !isParentCons(c));
        setLatestAthleteConsultation(
          latestAthleteCon
            ? {
              id: latestAthleteCon.id,
              date: latestAthleteCon.date || latestAthleteCon.created_at,
              title: latestAthleteCon.title || "선수 상담",
              coachName: latestAthleteCon.coach_name || "-",
            }
            : null
        );

        const latestParentCon = (consultationData || []).find((c: any) => isParentCons(c));
        setLatestParentConsultation(
          latestParentCon
            ? {
              id: latestParentCon.id,
              date: latestParentCon.date || latestParentCon.created_at,
              title: latestParentCon.title || "학부모 상담",
              coachName: latestParentCon.coach_name || "-",
            }
            : null
        );

        // 7. Tournaments (Next & Past)
        const athleteTours = (allTournaments || []).filter(
          (t: Tournament) =>
            Array.isArray(t.players) &&
            t.players.some((p) => p.trim() === athlete.name.trim())
        );

        const upcoming = athleteTours
          .map((t) => {
            const startPart = (t.date || "").split("~")[0].trim();
            const fullStart = startPart ? `${t.year}-${startPart}` : "";
            return { t, fullStart };
          })
          .filter((x) => x.fullStart && x.fullStart >= todayKst)
          .sort((a, b) => a.fullStart.localeCompare(b.fullStart));

        if (upcoming.length > 0) {
          const first = upcoming[0];
          const { label } = calcDDay(first.fullStart, todayKst);
          setNextTournament({
            name: first.t.name,
            date: `${first.t.year}.${first.t.date.replace(/-/g, ".")}`,
            dDayLabel: label,
            venue: first.t.venue,
          });
        } else {
          setNextTournament(null);
        }

        const latestResult = (tourResultData || [])[0];
        if (latestResult) {
          const tName = latestResult.tournaments?.name || latestResult.notes || "대회";
          const scoreVal = latestResult.cumulative_score != null ? `${latestResult.cumulative_score}타` : "";
          const rankVal = latestResult.rank ? `${latestResult.rank}위` : "";
          setPastTournament({
            name: tName,
            date: formatShortDate(latestResult.round_date),
            score: scoreVal || undefined,
            rank: rankVal || undefined,
          });
        } else {
          const pastTours = athleteTours
            .map((t) => {
              const startPart = (t.date || "").split("~")[0].trim();
              const fullStart = startPart ? `${t.year}-${startPart}` : "";
              return { t, fullStart };
            })
            .filter((x) => x.fullStart && x.fullStart < todayKst)
            .sort((a, b) => b.fullStart.localeCompare(a.fullStart));

          if (pastTours.length > 0) {
            setPastTournament({
              name: pastTours[0].t.name,
              date: `${pastTours[0].t.year}.${pastTours[0].t.date.replace(/-/g, ".")}`,
            });
          } else {
            setPastTournament(null);
          }
        }

        // 8. Scorecards + HoleAnalysis (18-hole completed rounds only, up to 5)
        const scList = scorecardRows || [];
        const analyzedScorecards: ScorecardWithAnalysis[] = await Promise.all(
          scList.map(async (sc: any) => {
            try {
              const holes = await calculateScorecardAnalysis(sc.id);
              const uniqueHoles = holes.filter(
                (v, i, a) => a.findIndex((t) => t.holeNumber === v.holeNumber) === i
              );
              return {
                id: sc.id,
                round_date: sc.round_date,
                course_name: sc.course_name || "연습 라운드",
                total_score: sc.total_score,
                holes: uniqueHoles,
              };
            } catch {
              return {
                id: sc.id,
                round_date: sc.round_date,
                course_name: sc.course_name || "연습 라운드",
                total_score: sc.total_score,
                holes: [],
              };
            }
          })
        );

        const completed18HoleScorecards = analyzedScorecards
          .filter((sc) => sc.holes.length === 18 && sc.holes.every((h) => h.score > 0))
          .slice(0, 5);

        if (!cancelled) {
          setScorecards(completed18HoleScorecards);
        }

        // 9. Additional Activity Items (레슨 / 훈련 / 훈련 계획 / 훈련 일지 / 챌린지)
        const lRow = (latestLessonRows || [])[0];
        setLatestLessonItem(
          lRow
            ? {
              id: lRow.id,
              title: lRow.category
                ? `${String(lRow.category).toUpperCase()}${lRow.title && lRow.title !== athlete.name ? ` · ${lRow.title}` : ""}`
                : lRow.title || "레슨",
              date: formatShortDate(lRow.created_at),
              coachName: (lRow.coach as any)?.name || "-",
            }
            : null
        );

        const tRow = (latestTrainingRows || [])[0];
        setLatestTrainingItem(
          tRow
            ? {
              id: tRow.id,
              title: tRow.title || (tRow.category ? `${String(tRow.category).toUpperCase()} 훈련` : "훈련"),
              date: formatShortDate(tRow.created_at),
              coachName: (tRow.coach as any)?.name || "-",
            }
            : null
        );

        const cRow = (latestChallengeRows || [])[0];
        setLatestChallengeItem(
          cRow
            ? {
              id: cRow.id,
              title: cRow.title || cRow.category || "챌린지",
              date: formatShortDate(cRow.created_at),
              score: cRow.total_score,
            }
            : null
        );

        const pRow = (athletePlans || [])[0];
        setLatestPlanItem(
          pRow
            ? {
              id: pRow.id,
              title: pRow.title || "훈련 계획",
              preview: getPlanPlainText(pRow.content || "").replace(/\s+/g, " ").trim(),
              date: formatShortDate(pRow.date || pRow.createdAt),
              href: pRow.type === "field" ? `/scores/field-notes/${pRow.id}` : `/admin/training-plan/${pRow.id}`,
            }
            : null
        );

        const jRow = (athleteJournals || [])[0];
        setLatestJournalItem(
          jRow
            ? {
              id: jRow.id,
              title: jRow.title || "훈련 일지",
              preview: getPlanPlainText(jRow.content || "").replace(/\s+/g, " ").trim(),
              date: formatShortDate(jRow.date),
              href: jRow.type === "field" ? `/scores/field-notes/${jRow.id}` : `/admin/training-journal/${jRow.id}`,
            }
            : null
        );
      } catch (err) {
        console.error("Failed to load athlete dashboard:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadDashboard();
    return () => {
      cancelled = true;
    };
  }, [athlete.id, athlete.name, currentMonth, todayKst]);

  const activeAnalysis = useMemo(() => {
    return (
      analyses.find((a) =>
        analysisPartFilter === "putt"
          ? a.category === "putt" || a.category === "putting"
          : a.category === analysisPartFilter
      ) || null
    );
  }, [analyses, analysisPartFilter]);
  const latestGoalAnalysis = analyses.find((a) => a.goalContent.trim().length > 0) || null;

  // Score metrics for section 4
  const scoreMetrics = useMemo(() => {
    const slice = scorecards.slice(0, scoreCountFilter);
    if (slice.length === 0) return null;

    let totalScoreSum = 0;
    let totalParSum = 0;
    let roundsWithTotal = 0;

    let firHits = 0;
    let firAttempts = 0;
    let girHits = 0;
    let girAttempts = 0;
    let totalPutts = 0;
    let roundsWithHoles = 0;

    slice.forEach((sc) => {
      if (sc.holes.length > 0) {
        roundsWithHoles += 1;
        const roundScore = sc.holes.reduce((s, h) => s + (h.score || 0), 0);
        const roundPar = sc.holes.reduce((s, h) => s + (h.par || 0), 0);
        totalScoreSum += roundScore > 0 ? roundScore : sc.total_score || 0;
        totalParSum += roundPar > 0 ? roundPar : 72;
        roundsWithTotal += 1;

        sc.holes.forEach((h) => {
          if (h.summary.fairwayHit === "O") {
            firHits += 1;
            firAttempts += 1;
          } else if (h.summary.fairwayHit === "X") {
            firAttempts += 1;
          }
          if (h.summary.gir === "O") {
            girHits += 1;
          }
          girAttempts += 1;
          totalPutts += h.summary.putts || 0;
        });
      } else if (sc.total_score != null) {
        totalScoreSum += sc.total_score;
        totalParSum += 72;
        roundsWithTotal += 1;
      }
    });

    const avgScore = roundsWithTotal > 0 ? totalScoreSum / roundsWithTotal : null;
    const avgOverUnder = roundsWithTotal > 0 ? (totalScoreSum - totalParSum) / roundsWithTotal : null;
    const firPct = firAttempts > 0 ? Math.round((firHits / firAttempts) * 1000) / 10 : null;
    const girPct = girAttempts > 0 ? Math.round((girHits / girAttempts) * 1000) / 10 : null;
    const avgPutts = roundsWithHoles > 0 ? Math.round((totalPutts / roundsWithHoles) * 10) / 10 : null;

    return {
      rounds: slice,
      avgScore: avgScore !== null ? Math.round(avgScore * 10) / 10 : null,
      avgOverUnder: avgOverUnder !== null ? Math.round(avgOverUnder * 10) / 10 : null,
      firPct,
      girPct,
      avgPutts,
    };
  }, [scorecards, scoreCountFilter]);

  const newFeedbackCount = useMemo(() => {
    return feedbackComments.filter((c) => {
      if (currentUserId && c.author_id === currentUserId) return false;
      if (!lastSeenFeedbackAt) return true;
      return new Date(c.created_at).getTime() > new Date(lastSeenFeedbackAt).getTime();
    }).length;
  }, [feedbackComments, currentUserId, lastSeenFeedbackAt]);

  const handleSelectHistoryTab = () => {
    setDashboardTab("history");
    const latestTs = feedbackComments[0]?.created_at || new Date().toISOString();
    setLastSeenFeedbackAt(latestTs);
    try {
      localStorage.setItem(`lesson_feedback_seen_${athlete.id}`, latestTs);
    } catch {
      // ignore
    }
    const isDir = Boolean(
      userRole &&
      ["admin", "head_coach", "headquarter", "super_admin", "superadmin"].includes(userRole)
    );
    if (isDir) {
      const unreadIds = feedbackComments
        .filter((c) => !c.is_read_by_director && c.author_role !== "director")
        .map((c) => c.id);
      if (unreadIds.length > 0) {
        markLessonFeedbacksRead(unreadIds).catch(() => { });
        setFeedbackComments((prev) =>
          prev.map((c) => (unreadIds.includes(c.id) ? { ...c, is_read_by_director: true } : c))
        );
      }
    }
  };

  if (loading) {
    return (
      <div className="py-20 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-brand-navy border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ① 상단 상태 요약 바 */}
      <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[2rem] p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col gap-2 min-w-0">
            <div className="flex items-center justify-between sm:justify-start gap-3 flex-wrap">
              <h2 className="text-2xl sm:text-3xl font-black text-zinc-900 dark:text-zinc-50 tracking-tight">
                {athlete.name}
              </h2>
              {canViewFeedback && (
                <button
                  type="button"
                  onClick={() => {
                    setComposerAnalysisId(analyses[0]?.id || null);
                    setComposerOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-bold bg-brand-navy text-white hover:opacity-90 transition-opacity shadow-sm cursor-pointer shrink-0"
                >
                  <MessageSquarePlus size={14} />
                  피드백 작성
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-sm font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                <MapPin size={12} />
                {athlete.branch || "지점 미지정"}
              </span>
              {coachName && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-sm font-semibold bg-brand-navy/10 text-brand-navy dark:bg-brand-navy/30 dark:text-brand-navy-light">
                  담임 {coachName}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 sm:w-[340px] md:w-[400px] lg:w-[460px] shrink-0">
            <div className="bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-100 dark:border-zinc-800 rounded-2xl px-3.5 py-2.5 sm:px-5 sm:py-3">
              <div className="flex items-center justify-start gap-1.5 text-sm font-semibold text-zinc-400">
                <CalendarCheck size={14} className="text-emerald-500 shrink-0" />
                <span>이번 달 출석</span>
              </div>
              <p className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-50 mt-0.5 text-right">
                {attendanceCount}
                <span className="text-sm font-semibold text-zinc-400 ml-0.5">회</span>
              </p>
            </div>

            <div className="bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-100 dark:border-zinc-800 rounded-2xl px-3.5 py-2.5 sm:px-5 sm:py-3">
              <div className="flex items-center justify-start gap-1.5 text-sm font-semibold text-zinc-400">
                <BookOpen size={14} className="text-sky-500 shrink-0" />
                <span>최근 분석일</span>
              </div>
              <p className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50 mt-1 truncate text-right">
                {analyses[0]?.createdAt
                  ? getRelativeDayLabel(analyses[0].createdAt, todayKst)
                  : "기록 없음"}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 뷰 전환 50:50 분할 탭 (대시보드 | 피드백) - 코치/감독/오피스 전용 */}
      {canViewFeedback && (
        <div className="grid grid-cols-2 gap-1 bg-zinc-100 dark:bg-zinc-800/80 p-1 rounded-2xl">
          <button
            type="button"
            onClick={() => setDashboardTab("dashboard")}
            className={cn(
              "py-2.5 rounded-xl text-sm font-bold transition-all cursor-pointer",
              dashboardTab === "dashboard"
                ? "bg-brand-navy text-white shadow-sm"
                : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
            )}
          >
            대시보드
          </button>
          <button
            type="button"
            onClick={handleSelectHistoryTab}
            className={cn(
              "relative inline-flex items-center justify-center py-2.5 rounded-xl text-sm font-bold transition-all cursor-pointer",
              dashboardTab === "history"
                ? "bg-brand-navy text-white shadow-sm"
                : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
            )}
          >
            <span>피드백</span>
            {newFeedbackCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-white text-xs font-bold flex items-center justify-center shadow-sm">
                {newFeedbackCount}
              </span>
            )}
          </button>
        </div>
      )}

      {canViewFeedback && dashboardTab === "history" ? (
        <FeedbackHistoryTimeline
          athleteId={athlete.id}
          athleteName={athlete.name}
          analyses={analyses.map((a) => ({
            id: a.id,
            category: a.category,
            createdAt: a.createdAt,
            coachContent: a.coachContent,
            trainerContent: a.trainerContent,
          }))}
          comments={feedbackComments}
          needsMigration={feedbackNeedsMigration}
          currentUserId={currentUserId}
          isDirector={Boolean(
            userRole &&
            ["admin", "head_coach", "headquarter", "super_admin", "superadmin"].includes(
              userRole
            )
          )}
          onOpenComposer={(aId) => {
            setComposerAnalysisId(aId || null);
            setComposerOpen(true);
          }}
          onUpdated={(updated) =>
            setFeedbackComments((prev) =>
              prev.map((c) => (c.id === updated.id ? { ...c, content: updated.content } : c))
            )
          }
          onDeleted={(deletedId) =>
            setFeedbackComments((prev) => prev.filter((c) => c.id !== deletedId))
          }
        />
      ) : (
        <>
          {/* ② 목표 */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 px-1">
              <Target size={18} className="text-orange-500" />
              <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                목표
              </h3>
            </div>

            {latestGoalAnalysis ? (
              <button
                type="button"
                onClick={() => router.push(`/analysis/${latestGoalAnalysis.id}`)}
                className="w-full text-left bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[2rem] p-5 shadow-sm hover:border-brand-navy/30 hover:shadow-md transition-all group cursor-pointer"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="pl-5 pt-3 text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50 leading-relaxed whitespace-pre-line flex-1">
                    {latestGoalAnalysis.goalContent}
                  </p>
                  <ChevronRight
                    size={16}
                    className="text-zinc-400 group-hover:translate-x-0.5 transition-transform shrink-0 mt-1"
                  />
                </div>
                <div className="flex justify-end mt-3">
                  <span className="text-sm font-semibold text-zinc-400">
                    {latestGoalAnalysis.dateLabel}
                  </span>
                </div>
              </button>
            ) : (
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl py-10 text-center text-sm text-zinc-400">
                설정된 목표가 없습니다.
              </div>
            )}
          </section>
          {/* ②-2 분석 내용 */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2 min-w-0">
                <FileText size={18} className="text-emerald-500 shrink-0" />
                <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-50 whitespace-nowrap">
                  분석 내용{activeAnalysis ? ` (${activeAnalysis.dateLabel})` : ""}
                </h3>
              </div>
              <div
                role="group"
                aria-label="분석 파트 선택"
                className="inline-flex items-center rounded-xl bg-zinc-100 dark:bg-zinc-800 p-0.5 border border-zinc-200/80 dark:border-zinc-700/80 shrink-0"
              >
                {(
                  [
                    { key: "shot", label: "샷" },
                    { key: "approach", label: "어프로치" },
                    { key: "putt", label: "퍼터" },
                  ] as const
                ).map((item) => {
                  const active = analysisPartFilter === item.key;
                  const hasPart = analyses.some((a) =>
                    item.key === "putt"
                      ? a.category === "putt" || a.category === "putting"
                      : a.category === item.key
                  );
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setAnalysisPartFilter(item.key)}
                      className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                        active
                          ? "bg-brand-navy text-white shadow-sm"
                          : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                      }`}
                    >
                      <span>{item.label}</span>
                      {hasPart && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            active ? "bg-emerald-300" : "bg-brand-navy dark:bg-emerald-400"
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {activeAnalysis ? (
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[2rem] p-5 shadow-sm space-y-4">
                <div>
                  <button
                    type="button"
                    onClick={() => setShowPlayerAnalysis((prev) => !prev)}
                    className="w-full flex items-center justify-between py-1 cursor-pointer group"
                  >
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center shrink-0">
                        <User size={14} />
                      </div>
                      <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
                        선수 내용
                      </h4>
                    </div>
                    <span className="inline-flex items-center gap-1 text-sm font-semibold text-zinc-500 group-hover:text-brand-navy dark:text-zinc-400 dark:group-hover:text-white transition-colors">
                      {showPlayerAnalysis ? (
                        <>
                          접기 <ChevronUp size={14} />
                        </>
                      ) : (
                        <>
                          더보기 <ChevronDown size={14} />
                        </>
                      )}
                    </span>
                  </button>
                  {showPlayerAnalysis && (
                    <p
                      onClick={() => router.push(`/analysis/${activeAnalysis.id}`)}
                      className="mt-2.5 text-sm sm:text-base font-normal text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line cursor-pointer hover:opacity-80 transition-opacity"
                    >
                      {activeAnalysis.playerContent || "작성된 선수 내용이 없습니다."}
                    </p>
                  )}
                </div>

                {!isAthleteViewer && (
                  <div className="space-y-3 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowCoachAnalysis((prev) => !prev)}
                        className="w-full flex items-center justify-between py-1 cursor-pointer group"
                      >
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 flex items-center justify-center shrink-0">
                            <UserCheck size={14} />
                          </div>
                          <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
                            코치 내용
                          </h4>
                        </div>
                        <span className="inline-flex items-center gap-1 text-sm font-semibold text-zinc-500 group-hover:text-brand-navy dark:text-zinc-400 dark:group-hover:text-white transition-colors">
                          {showCoachAnalysis ? (
                            <>
                              접기 <ChevronUp size={14} />
                            </>
                          ) : (
                            <>
                              더보기 <ChevronDown size={14} />
                            </>
                          )}
                        </span>
                      </button>
                      {showCoachAnalysis && (
                        <p
                          onClick={() => router.push(`/analysis/${activeAnalysis.id}`)}
                          className="mt-2.5 text-sm sm:text-base font-normal text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line cursor-pointer hover:opacity-80 transition-opacity"
                        >
                          {activeAnalysis.coachContent || "작성된 코치 내용이 없습니다."}
                        </p>
                      )}
                    </div>

                    <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800">
                      <button
                        type="button"
                        onClick={() => setShowTrainerAnalysis((prev) => !prev)}
                        className="w-full flex items-center justify-between py-1 cursor-pointer group"
                      >
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-600 flex items-center justify-center shrink-0">
                            <Activity size={14} />
                          </div>
                          <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
                            트레이너 내용
                          </h4>
                        </div>
                        <span className="inline-flex items-center gap-1 text-sm font-semibold text-zinc-500 group-hover:text-brand-navy dark:text-zinc-400 dark:group-hover:text-white transition-colors">
                          {showTrainerAnalysis ? (
                            <>
                              접기 <ChevronUp size={14} />
                            </>
                          ) : (
                            <>
                              더보기 <ChevronDown size={14} />
                            </>
                          )}
                        </span>
                      </button>
                      {showTrainerAnalysis && (
                        <p
                          onClick={() => router.push(`/analysis/${activeAnalysis.id}`)}
                          className="mt-2.5 text-sm sm:text-base font-normal text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line cursor-pointer hover:opacity-80 transition-opacity"
                        >
                          {activeAnalysis.trainerContent || "작성된 트레이너 내용이 없습니다."}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl py-10 text-center text-sm text-zinc-400">
                최근 분석 기록이 없습니다.
              </div>
            )}
          </section>

          {/* ③ 훈련 현황 */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 px-1">
              <Dumbbell size={18} className="text-indigo-500" />
              <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                훈련 현황
              </h3>
            </div>

            <div className="grid grid-cols-1 gap-3">
              {trainingParts.map((part) => {
                const clickable = Boolean(part.isDefault || part.analysisId);
                return (
                  <button
                    key={part.key}
                    type="button"
                    disabled={!clickable}
                    onClick={() => {
                      if (part.isDefault) {
                        const pres = DEFAULT_TRAINING_PRESCRIPTIONS[part.key];
                        setSelectedPrescription({ title: pres.title, fullText: pres.fullText });
                      } else if (part.analysisId) {
                        const matched = analyses.find((a) => a.id === part.analysisId);
                        const content =
                          part.key === "physical"
                            ? matched?.trainerContent || part.itemsText
                            : matched?.coachContent || part.itemsText;
                        setSelectedPrescription({
                          title: `${part.label}${part.dateLabel ? ` (${part.dateLabel})` : ""}`,
                          fullText: content,
                        });
                      }
                    }}
                    className={cn(
                      "w-full text-left bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-4 shadow-sm transition-all flex flex-col justify-between gap-2.5",
                      clickable
                        ? "hover:border-brand-navy/40 hover:shadow-md cursor-pointer"
                        : "cursor-default"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
                        {part.label}
                      </span>
                      {part.dateLabel && (
                        <span
                          className={cn(
                            "text-sm font-semibold shrink-0",
                            part.isDefault
                              ? "px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400"
                              : "text-zinc-400"
                          )}
                        >
                          {part.dateLabel}
                        </span>
                      )}
                    </div>

                    <p className="pl-3 text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed whitespace-pre-line flex-1">
                      {part.itemsText}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* ④ 최근 라운드 스코어 */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <Flag size={18} className="text-rose-500" />
                <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                  최근 라운드 스코어
                </h3>
              </div>

              <div className="flex items-center gap-1">
                {([1, 3, 5] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setScoreCountFilter(cnt)}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-sm font-semibold transition-colors cursor-pointer",
                      scoreCountFilter === cnt
                        ? "bg-brand-navy text-white"
                        : "bg-white dark:bg-zinc-900 text-zinc-500 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    )}
                  >
                    {cnt}건
                  </button>
                ))}
              </div>
            </div>

            {scoreMetrics ? (
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[2rem] p-5 shadow-sm space-y-4">
                <div
                  onClick={() => setIsScoreModalOpen(true)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === "Enter" && setIsScoreModalOpen(true)}
                  className="grid grid-cols-2 sm:grid-cols-4 gap-3 cursor-pointer group"
                >
                  <div className="bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl p-3.5 border border-zinc-100 dark:border-zinc-800">
                    <p className="text-sm font-semibold text-zinc-400">평균 타수</p>
                    <div className="flex items-baseline justify-end gap-1.5 mt-1">
                      <span className="text-xl font-black text-zinc-900 dark:text-zinc-50">
                        {scoreMetrics.avgScore ?? "-"}
                      </span>
                      {scoreMetrics.avgOverUnder !== null && (
                        <span
                          className={cn(
                            "text-sm font-bold",
                            scoreMetrics.avgOverUnder <= 0 ? "text-rose-500" : "text-blue-500"
                          )}
                        >
                          ({scoreMetrics.avgOverUnder > 0 ? `+${scoreMetrics.avgOverUnder}` : scoreMetrics.avgOverUnder === 0 ? "E" : scoreMetrics.avgOverUnder})
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl p-3.5 border border-zinc-100 dark:border-zinc-800">
                    <p className="text-sm font-semibold text-zinc-400">페어웨이 안착률 (FIR)</p>
                    <p className="text-xl font-black text-zinc-900 dark:text-zinc-50 mt-1 text-right">
                      {scoreMetrics.firPct !== null ? `${scoreMetrics.firPct}%` : "-"}
                    </p>
                  </div>

                  <div className="bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl p-3.5 border border-zinc-100 dark:border-zinc-800">
                    <p className="text-sm font-semibold text-zinc-400">그린 적중률 (GIR)</p>
                    <p className="text-xl font-black text-zinc-900 dark:text-zinc-50 mt-1 text-right">
                      {scoreMetrics.girPct !== null ? `${scoreMetrics.girPct}%` : "-"}
                    </p>
                  </div>

                  <div className="bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl p-3.5 border border-zinc-100 dark:border-zinc-800">
                    <p className="text-sm font-semibold text-zinc-400">평균 퍼트수</p>
                    <p className="text-xl font-black text-zinc-900 dark:text-zinc-50 mt-1 text-right">
                      {scoreMetrics.avgPutts !== null ? `${scoreMetrics.avgPutts}개` : "-"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto scrollbar-hide min-w-0 pb-0.5">
                    {scoreMetrics.rounds.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => router.push(`/scores/${r.id}`)}
                        className="shrink-0 whitespace-nowrap px-2.5 py-1 rounded-full text-sm font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-brand-navy hover:text-white transition-colors cursor-pointer"
                      >
                        {formatShortDate(r.round_date)}
                        {r.total_score != null ? ` (${r.total_score}타)` : ""}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsScoreModalOpen(true)}
                    className="shrink-0 self-end sm:self-auto inline-flex items-center gap-1 text-sm font-bold text-brand-navy dark:text-brand-navy-light hover:underline cursor-pointer whitespace-nowrap"
                  >
                    <BarChart3 size={14} />
                    상세보기
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl py-10 text-center text-sm text-zinc-400">
                등록된 스코어카드 기록이 없습니다.
              </div>
            )}
          </section>

          {/* ⑤ 활동 내역 */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 px-1">
              <Calendar size={18} className="text-sky-500" />
              <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                활동 내역
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* 다음 분석 예약 */}
              <button
                type="button"
                onClick={() => router.push("/schedule")}
                className="sm:col-span-2 w-full min-w-0 text-left bg-white dark:bg-zinc-900 rounded-[2.5rem] border border-zinc-100 dark:border-zinc-800 py-4 px-6 shadow-sm hover:border-brand-navy/30 hover:shadow-md transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-sky-50 dark:bg-sky-950/30 text-sky-500">
                      <Clock size={16} />
                    </div>
                    <span className="text-sm font-bold text-zinc-600 dark:text-zinc-300 truncate">
                      다음 분석 예약
                    </span>
                  </div>
                  <ChevronRight size={15} className="text-zinc-400 shrink-0" />
                </div>
                {nextAnalysisSchedule ? (
                  <div className="flex gap-3 mt-3 items-end justify-between">
                    <span className="flex-1 text-[13px] sm:text-sm font-medium text-zinc-600 dark:text-zinc-300 line-clamp-2 leading-snug pl-[40px] text-left">
                      {formatDateTimeKst(nextAnalysisSchedule.startTime)}
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-zinc-500 dark:text-zinc-400 shrink-0">
                      담당: {nextAnalysisSchedule.creatorName}
                    </span>
                  </div>
                ) : (
                  <p className="pl-[40px] mt-3 text-[13px] sm:text-sm text-zinc-400">예정된 분석 예약이 없습니다.</p>
                )}
              </button>

              {/* 선수 상담 */}
              <button
                type="button"
                disabled={!latestAthleteConsultation}
                onClick={() =>
                  latestAthleteConsultation &&
                  router.push(`/consultations/${latestAthleteConsultation.id}`)
                }
                className={cn(
                  "w-full min-w-0 text-left bg-white dark:bg-zinc-900 rounded-[2.5rem] border border-zinc-100 dark:border-zinc-800 py-4 px-6 shadow-sm transition-all",
                  latestAthleteConsultation
                    ? "hover:border-brand-navy/30 hover:shadow-md cursor-pointer"
                    : "opacity-80 cursor-default"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-indigo-50 dark:bg-indigo-950/30 text-indigo-500">
                      <MessageSquare size={16} />
                    </div>
                    <span className="text-sm font-bold text-zinc-600 dark:text-zinc-300 truncate">
                      선수 상담
                    </span>
                  </div>
                  {latestAthleteConsultation && <ChevronRight size={15} className="text-zinc-400 shrink-0" />}
                </div>
                {latestAthleteConsultation ? (
                  <div className="flex gap-3 mt-3 items-end justify-between">
                    <span className="flex-1 text-[13px] sm:text-sm font-medium text-zinc-600 dark:text-zinc-300 line-clamp-2 leading-snug pl-[40px] text-left">
                      {latestAthleteConsultation.title}
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-zinc-500 dark:text-zinc-400 shrink-0">
                      {formatShortDate(latestAthleteConsultation.date)} · {latestAthleteConsultation.coachName}
                    </span>
                  </div>
                ) : (
                  <p className="pl-[40px] mt-3 text-[13px] sm:text-sm text-zinc-400">등록된 선수 상담 기록이 없습니다.</p>
                )}
              </button>

              {/* 학부모 상담 */}
              <button
                type="button"
                disabled={!latestParentConsultation}
                onClick={() =>
                  latestParentConsultation &&
                  router.push(`/consultations/${latestParentConsultation.id}`)
                }
                className={cn(
                  "w-full min-w-0 text-left bg-white dark:bg-zinc-900 rounded-[2.5rem] border border-zinc-100 dark:border-zinc-800 py-4 px-6 shadow-sm transition-all",
                  latestParentConsultation
                    ? "hover:border-brand-navy/30 hover:shadow-md cursor-pointer"
                    : "opacity-80 cursor-default"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-purple-50 dark:bg-purple-950/30 text-purple-500">
                      <MessageSquare size={16} />
                    </div>
                    <span className="text-sm font-bold text-zinc-600 dark:text-zinc-300 truncate">
                      학부모 상담
                    </span>
                  </div>
                  {latestParentConsultation && <ChevronRight size={15} className="text-zinc-400 shrink-0" />}
                </div>
                {latestParentConsultation ? (
                  <div className="flex gap-3 mt-3 items-end justify-between">
                    <span className="flex-1 text-[13px] sm:text-sm font-medium text-zinc-600 dark:text-zinc-300 line-clamp-2 leading-snug pl-[40px] text-left">
                      {latestParentConsultation.title}
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-zinc-500 dark:text-zinc-400 shrink-0">
                      {formatShortDate(latestParentConsultation.date)} · {latestParentConsultation.coachName}
                    </span>
                  </div>
                ) : (
                  <p className="pl-[40px] mt-3 text-[13px] sm:text-sm text-zinc-400">등록된 학부모 상담 기록이 없습니다.</p>
                )}
              </button>

              {/* 이전 대회 결과 */}
              <div className="w-full min-w-0 bg-white dark:bg-zinc-900 rounded-[2.5rem] border border-zinc-100 dark:border-zinc-800 py-4 px-6 shadow-sm">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-amber-50 dark:bg-amber-950/30 text-amber-500">
                    <Trophy size={16} />
                  </div>
                  <span className="text-sm font-bold text-zinc-600 dark:text-zinc-300 truncate">
                    이전 대회 결과
                  </span>
                </div>
                {pastTournament ? (
                  <div className="flex gap-3 mt-3 items-end justify-between">
                    <span className="flex-1 text-[13px] sm:text-sm font-medium text-zinc-600 dark:text-zinc-300 line-clamp-2 leading-snug pl-[40px] text-left">
                      {pastTournament.name}
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-zinc-500 dark:text-zinc-400 shrink-0">
                      {pastTournament.date}
                      {pastTournament.score || pastTournament.rank
                        ? ` · ${[pastTournament.score, pastTournament.rank].filter(Boolean).join(" / ")}`
                        : ""}
                    </span>
                  </div>
                ) : (
                  <p className="pl-[40px] mt-3 text-[13px] sm:text-sm text-zinc-400">이전 대회 기록이 없습니다.</p>
                )}
              </div>

              {/* 다음 대회 일정 */}
              <div className="w-full min-w-0 bg-white dark:bg-zinc-900 rounded-[2.5rem] border border-zinc-100 dark:border-zinc-800 py-4 px-6 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-500">
                      <Calendar size={16} />
                    </div>
                    <span className="text-sm font-bold text-zinc-600 dark:text-zinc-300 truncate">
                      다음 대회 일정
                    </span>
                  </div>
                  {nextTournament && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-brand-navy/10 text-brand-navy dark:bg-brand-navy/30 dark:text-brand-navy-light shrink-0">
                      {nextTournament.dDayLabel}
                    </span>
                  )}
                </div>
                {nextTournament ? (
                  <div className="flex gap-3 mt-3 items-end justify-between">
                    <span className="flex-1 text-[13px] sm:text-sm font-medium text-zinc-600 dark:text-zinc-300 line-clamp-2 leading-snug pl-[40px] text-left">
                      {nextTournament.name}
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-zinc-500 dark:text-zinc-400 shrink-0 truncate">
                      {nextTournament.date}
                      {nextTournament.venue ? ` · ${nextTournament.venue}` : ""}
                    </span>
                  </div>
                ) : (
                  <p className="pl-[40px] mt-3 text-[13px] sm:text-sm text-zinc-400">예정된 다음 대회가 없습니다.</p>
                )}
              </div>

              {/* 레슨 */}
              <button
                type="button"
                disabled={!latestLessonItem}
                onClick={() => latestLessonItem && router.push(`/lessons/${latestLessonItem.id}`)}
                className={cn(
                  "w-full min-w-0 text-left bg-white dark:bg-zinc-900 rounded-[2.5rem] border border-zinc-100 dark:border-zinc-800 py-4 px-6 shadow-sm transition-all",
                  latestLessonItem
                    ? "hover:border-brand-navy/30 hover:shadow-md cursor-pointer"
                    : "opacity-80 cursor-default"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-500">
                      <BookOpen size={16} />
                    </div>
                    <span className="text-sm font-bold text-zinc-600 dark:text-zinc-300 truncate">
                      레슨
                    </span>
                  </div>
                  {latestLessonItem && <ChevronRight size={15} className="text-zinc-400 shrink-0" />}
                </div>
                {latestLessonItem ? (
                  <div className="flex gap-3 mt-3 items-end justify-between">
                    <span className="flex-1 text-[13px] sm:text-sm font-medium text-zinc-600 dark:text-zinc-300 line-clamp-2 leading-snug pl-[40px] text-left">
                      {latestLessonItem.title}
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-zinc-500 dark:text-zinc-400 shrink-0">
                      {latestLessonItem.date} · {latestLessonItem.coachName}
                    </span>
                  </div>
                ) : (
                  <p className="pl-[40px] mt-3 text-[13px] sm:text-sm text-zinc-400">등록된 레슨 기록이 없습니다.</p>
                )}
              </button>

              {/* 훈련 계획 */}
              <button
                type="button"
                disabled={!latestPlanItem}
                onClick={() => latestPlanItem && router.push(latestPlanItem.href)}
                className={cn(
                  "w-full min-w-0 text-left bg-white dark:bg-zinc-900 rounded-[2.5rem] border border-zinc-100 dark:border-zinc-800 py-4 px-6 shadow-sm transition-all",
                  latestPlanItem
                    ? "hover:border-brand-navy/30 hover:shadow-md cursor-pointer"
                    : "opacity-80 cursor-default"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-sky-50 dark:bg-sky-950/30 text-sky-500">
                      <CalendarCheck size={16} />
                    </div>
                    <span className="text-sm font-bold text-zinc-600 dark:text-zinc-300 truncate">
                      훈련 계획
                    </span>
                  </div>
                  {latestPlanItem && <ChevronRight size={15} className="text-zinc-400 shrink-0" />}
                </div>
                {latestPlanItem ? (
                  <div className="flex gap-3 mt-3 items-end justify-between">
                    <span className="flex-1 text-[13px] sm:text-sm font-medium text-zinc-600 dark:text-zinc-300 line-clamp-2 leading-snug pl-[40px] text-left">
                      {latestPlanItem.preview || latestPlanItem.title}
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-zinc-500 dark:text-zinc-400 shrink-0">
                      {latestPlanItem.date}
                    </span>
                  </div>
                ) : (
                  <p className="pl-[40px] mt-3 text-[13px] sm:text-sm text-zinc-400">등록된 훈련 계획이 없습니다.</p>
                )}
              </button>

              {/* 훈련 일지 */}
              <button
                type="button"
                disabled={!latestJournalItem}
                onClick={() => latestJournalItem && router.push(latestJournalItem.href)}
                className={cn(
                  "w-full min-w-0 text-left bg-white dark:bg-zinc-900 rounded-[2.5rem] border border-zinc-100 dark:border-zinc-800 py-4 px-6 shadow-sm transition-all",
                  latestJournalItem
                    ? "hover:border-brand-navy/30 hover:shadow-md cursor-pointer"
                    : "opacity-80 cursor-default"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-orange-50 dark:bg-orange-950/30 text-orange-500">
                      <FileText size={16} />
                    </div>
                    <span className="text-sm font-bold text-zinc-600 dark:text-zinc-300 truncate">
                      훈련 일지
                    </span>
                  </div>
                  {latestJournalItem && <ChevronRight size={15} className="text-zinc-400 shrink-0" />}
                </div>
                {latestJournalItem ? (
                  <div className="flex gap-3 mt-3 items-end justify-between">
                    <span className="flex-1 text-[13px] sm:text-sm font-medium text-zinc-600 dark:text-zinc-300 line-clamp-2 leading-snug pl-[40px] text-left">
                      {latestJournalItem.preview || latestJournalItem.title}
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-zinc-500 dark:text-zinc-400 shrink-0">
                      {latestJournalItem.date}
                    </span>
                  </div>
                ) : (
                  <p className="pl-[40px] mt-3 text-[13px] sm:text-sm text-zinc-400">등록된 훈련 일지가 없습니다.</p>
                )}
              </button>

              {/* 챌린지 */}
              <button
                type="button"
                disabled={!latestChallengeItem}
                onClick={() =>
                  latestChallengeItem && router.push(`/training/challenges/${latestChallengeItem.id}`)
                }
                className={cn(
                  "w-full min-w-0 text-left bg-white dark:bg-zinc-900 rounded-[2.5rem] border border-zinc-100 dark:border-zinc-800 py-4 px-6 shadow-sm transition-all",
                  latestChallengeItem
                    ? "hover:border-brand-navy/30 hover:shadow-md cursor-pointer"
                    : "opacity-80 cursor-default"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-amber-50 dark:bg-amber-950/30 text-amber-500">
                      <Trophy size={16} />
                    </div>
                    <span className="text-sm font-bold text-zinc-600 dark:text-zinc-300 truncate">
                      챌린지
                    </span>
                  </div>
                  {latestChallengeItem && <ChevronRight size={15} className="text-zinc-400 shrink-0" />}
                </div>
                {latestChallengeItem ? (
                  <div className="flex gap-3 mt-3 items-end justify-between">
                    <span className="flex-1 text-[13px] sm:text-sm font-medium text-zinc-600 dark:text-zinc-300 line-clamp-2 leading-snug pl-[40px] text-left">
                      {latestChallengeItem.title}
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-zinc-500 dark:text-zinc-400 shrink-0">
                      {latestChallengeItem.date}
                      {latestChallengeItem.score != null ? ` · ${latestChallengeItem.score}점` : ""}
                    </span>
                  </div>
                ) : (
                  <p className="pl-[40px] mt-3 text-[13px] sm:text-sm text-zinc-400">등록된 챌린지 기록이 없습니다.</p>
                )}
              </button>
            </div>
          </section>
        </>
      )
      }

      <FeedbackComposerModal
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        athleteId={athlete.id}
        athleteName={athlete.name}
        defaultRole={
          userRole &&
            ["admin", "head_coach", "headquarter", "super_admin", "superadmin"].includes(
              userRole
            )
            ? "director"
            : "coach"
        }
        defaultAnalysisId={composerAnalysisId}
        analysisOptions={analyses.map((a) => ({
          id: a.id,
          label: `${a.dateLabel} 분석 내용 (${a.category.toUpperCase()})`,
        }))}
        onCreated={(newComment) =>
          setFeedbackComments((prev) => [newComment, ...prev])
        }
      />

      <ReferenceDataModal
        isOpen={isScoreModalOpen}
        onClose={() => setIsScoreModalOpen(false)}
        playerName={athlete.name}
      />

      {
        selectedPrescription && (
          <div
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4"
            onClick={() => setSelectedPrescription(null)}
          >
            <div
              className="w-full max-w-lg max-h-[82vh] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl shadow-xl flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-100 dark:border-zinc-800">
                <h4 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                  {selectedPrescription.title}
                </h4>
                <button
                  type="button"
                  onClick={() => setSelectedPrescription(null)}
                  className="p-1.5 rounded-full text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 dark:hover:text-zinc-200 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                  aria-label="닫기"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="p-5 overflow-y-auto">
                <p className="text-sm text-zinc-700 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap break-words">
                  {selectedPrescription.fullText}
                </p>
              </div>
            </div>
          </div>
        )
      }
    </div >
  );
}
