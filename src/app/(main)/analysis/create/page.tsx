"use client";

export const dynamic = "force-dynamic";

import React, { useState, useMemo, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BookOpen, Calendar, CheckCircle2, ChevronLeft, ChevronRight, Edit2, Flag, Image as ImageIcon, MapPin, Search, Trash2, Upload, Video, X, FileText, User, UserCheck, Trophy, Circle, CornerDownRight, Plus, Check, ChevronDown, ChevronUp, Paperclip, Sparkles, RotateCcw, LineChart, Target, MessageSquare } from "lucide-react";
import { CategoryTabs } from "@/components/ui/CategoryTabs";
import { FileUploadButton } from "@/components/ui/FileUploadButton";
import { PageTitle, SectionTitle, LabelText, BodyText, Caption } from "@/components/ui/Typography";
import { LessonType } from "@/components/lesson/LessonCard";
import { cn } from "@/lib/utils";
import { DatePickerInput } from "@/components/ui/DatePickerInput";
import { TopicPickerSheet } from "@/components/ui/TopicPickerSheet";
import { AthleteSearch } from "@/components/ui/AthleteSearch";
import { createClient } from "@/lib/supabase/client";
import { LessonTemplate, fetchLessonTemplates } from "@/lib/lesson-template-sync";
import { fetchRecentLessonsByPlayer, fetchAllLessonsByPlayer, saveLessonRecord, fetchServerKstNow, LessonRecord } from "@/lib/lesson-sync";
import { LessonHistoryModal } from "@/components/lesson/LessonHistoryModal";
import { LinkedLessonCard } from "@/components/training-plan/LinkedLessonCard";
import ReferenceDataModal from "@/components/lesson/ReferenceDataModal";
import { uploadFiles } from "@/lib/storage-sync";
import { formatLocalDate, getKstDateStr } from "@/lib/utils";
import { fetchEffectiveMonthlyAssignments } from "@/lib/assignment-sync";
import { getStoredTournaments } from "@/lib/tournament-sync";
import { CustomVideoPlayer } from "@/components/ui/CustomVideoPlayer";
import { VoiceInputButton } from "@/components/ui/VoiceInputButton";
import { ScheduleEventDialog } from "@/components/schedule/ScheduleEventDialog";
import { saveEvent } from "@/lib/schedule-sync";
import { fetchLessonFeedbacks, LessonFeedbackComment } from "@/lib/lesson-feedback-sync";
import { InitialConsultationModal } from "@/components/consultation/InitialConsultationModal";

const ALL_SLOTS = [
    "07:00", "07:30", "08:00", "08:30", "09:00", "09:30",
    "10:00", "10:30", "11:00", "11:30", "12:00", "12:30",
    "13:00", "13:30", "14:00", "14:30", "15:00", "15:30",
    "16:00", "16:30", "17:00", "17:30", "18:00", "18:30",
];
const AM_SLOTS = ALL_SLOTS.filter((s) => parseInt(s) < 13);
const PM_SLOTS = ALL_SLOTS.filter((s) => parseInt(s) >= 13);

function slotLabel(slot: string) {
    const h = parseInt(slot.split(":")[0]);
    const m = slot.split(":")[1];
    return `${h > 12 ? h - 12 : h}:${m}`;
}

function SectionPartToggle({
    value,
    onChange,
    filledParts,
}: {
    value: string;
    onChange: (part: string) => void;
    filledParts?: Record<string, boolean>;
}) {
    const items = [
        { key: "shot", label: "샷" },
        { key: "approach", label: "어프로치" },
        { key: "putt", label: "퍼팅" },
    ];
    return (
        <div
            role="group"
            aria-label="파트 선택"
            className="inline-flex items-center rounded-xl bg-zinc-100 dark:bg-zinc-800 p-0.5 border border-zinc-200/80 dark:border-zinc-700/80 shrink-0"
        >
            {items.map((item) => {
                const active = value === item.key;
                const hasContent = Boolean(filledParts?.[item.key]);
                return (
                    <button
                        key={item.key}
                        type="button"
                        onClick={() => onChange(item.key)}
                        className={cn(
                            "inline-flex items-center gap-1 px-1.5 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold transition-all whitespace-nowrap cursor-pointer",
                            active
                                ? "bg-brand-navy text-white shadow-sm"
                                : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                        )}
                    >
                        <span>{item.label}</span>
                        {hasContent && (
                            <span
                                className={cn(
                                    "w-1.5 h-1.5 rounded-full shrink-0",
                                    active ? "bg-emerald-300" : "bg-brand-navy dark:bg-emerald-400"
                                )}
                            />
                        )}
                    </button>
                );
            })}
        </div>
    );
}

function extractGoalFromContent(content: string): string {
    if (!content) return "";
    const goalIndex = content.indexOf("[목표 설정]");
    if (goalIndex === -1) return "";
    let afterGoal = content.substring(goalIndex + "[목표 설정]".length);
    const nextMarkerRegex = /\n\s*\[(분석 내용 - 선수|분석 내용 - 코치|분석 내용 - 트레이너|메모|교정 후)\]/;
    const match = afterGoal.match(nextMarkerRegex);
    if (match && match.index !== undefined) {
        afterGoal = afterGoal.substring(0, match.index);
    }
    return afterGoal.trim();
}

function stripMemoFromContent(content: string): string {
    if (!content) return "";
    const memoIndex = content.indexOf("[메모]");
    return (memoIndex !== -1 ? content.substring(0, memoIndex) : content).trim();
}

function extractPlayerAnalysisFromContent(content: string): string {
    let text = stripMemoFromContent(content);
    if (!text) return "";
    const trainerIdx = text.indexOf("[분석 내용 - 트레이너]");
    if (trainerIdx !== -1) {
        text = text.substring(0, trainerIdx).trim();
    }
    const coachIdx = text.indexOf("[분석 내용 - 코치]");
    if (coachIdx !== -1) {
        text = text.substring(0, coachIdx).trim();
    }
    const goalIndex = text.indexOf("[목표 설정]");
    const playerIdx = text.indexOf("[분석 내용 - 선수]");
    if (goalIndex !== -1) {
        return playerIdx !== -1
            ? text.substring(playerIdx + "[분석 내용 - 선수]".length).trim()
            : "";
    }
    return playerIdx !== -1
        ? text.substring(playerIdx + "[분석 내용 - 선수]".length).trim()
        : text.trim();
}

function extractCoachAnalysisFromContent(content: string): string {
    let text = stripMemoFromContent(content);
    if (!text) return "";
    const coachIdx = text.indexOf("[분석 내용 - 코치]");
    if (coachIdx === -1) return "";
    let afterCoach = text.substring(coachIdx + "[분석 내용 - 코치]".length);
    const stopMarkers = ["[분석 내용 - 트레이너]", "[트레이너 내용]", "[교정 후]"];
    let cutIdx = afterCoach.length;
    for (const marker of stopMarkers) {
        const idx = afterCoach.indexOf(marker);
        if (idx !== -1 && idx < cutIdx) {
            cutIdx = idx;
        }
    }
    return afterCoach.substring(0, cutIdx).trim();
}

function extractTrainerAnalysisFromContent(content: string): string {
    let text = stripMemoFromContent(content);
    if (!text) return "";
    const markers = ["[분석 내용 - 트레이너]", "[트레이너 내용]"];
    let trainerIdx = -1;
    let matchedMarker = "";
    for (const m of markers) {
        const idx = text.indexOf(m);
        if (idx !== -1 && (trainerIdx === -1 || idx < trainerIdx)) {
            trainerIdx = idx;
            matchedMarker = m;
        }
    }
    if (trainerIdx === -1) return "";
    let afterTrainer = text.substring(trainerIdx + matchedMarker.length);
    const afterIdx = afterTrainer.indexOf("[교정 후]");
    if (afterIdx !== -1) {
        afterTrainer = afterTrainer.substring(0, afterIdx);
    }
    return afterTrainer.trim();
}

function extractAnalysisBodyFromContent(content: string): string {
    if (!content) return "";
    let text = stripMemoFromContent(content);
    const goalIndex = text.indexOf("[목표 설정]");
    if (goalIndex !== -1) {
        const playerIdx = text.indexOf("[분석 내용 - 선수]");
        const coachIdx = text.indexOf("[분석 내용 - 코치]");
        if (playerIdx !== -1) {
            text = text.substring(playerIdx + "[분석 내용 - 선수]".length).trim();
        } else if (coachIdx !== -1) {
            text = text.substring(coachIdx).trim();
        } else {
            text = "";
        }
    } else {
        const playerIdx = text.indexOf("[분석 내용 - 선수]");
        if (playerIdx !== -1) {
            text = text.substring(playerIdx + "[분석 내용 - 선수]".length).trim();
        }
    }
    return text.trim();
}

function extractMemoFromContent(content: string): string {
    if (!content) return "";
    const memoIndex = content.indexOf("[메모]");
    if (memoIndex === -1) return "";
    return content.substring(memoIndex + "[메모]".length).trim();
}

// Mock Data for demonstration
const mockPlayers = ["이수진", "최민준", "김지윤", "박도윤"];

const mockRecentLessons: { id: string; date: string; type: LessonType; title: string }[] = [
    { id: "1", date: "2026-03-05", type: "shot", title: "[기본기] 드라이버 슬라이스 교정" },
    { id: "2", date: "2026-03-02", type: "physical", title: "[예습] 어깨 가동성 훈련" },
    { id: "3", date: "2026-02-28", type: "approach", title: "[복습] 30m 어프로치" },
    { id: "4", date: "2026-02-20", type: "field", title: "[기본기] 실전 코스 매니지먼트" },
];

const partOptions: { key: string; label: string }[] = [
    { key: "shot", label: "Shot" },
    { key: "approach", label: "Approach" },
    { key: "putt", label: "Putt" },
];

const analysisModalPartOptions: { key: string; label: string }[] = [
    { key: "all", label: "ALL" },
    { key: "shot", label: "Shot" },
    { key: "approach", label: "Approach" },
    { key: "putt", label: "Putt" },
];

const mockRecentScore = {
    id: "s1",
    date: "2026-03-04",
    course: "레이크힐스 CC",
    score: 82,
    teeShot: "Fairway 60%",
    iron: "GIR 45%",
    pitch: "Scrambling 30%",
    aroundGreen: "Sand Save 50%",
    putting: "32 Putts",
    challengeFocus: "백스윙 템포 유지",
    strongPoint: "드라이버 비거리 안정적",
};

const dummyImages = [
    "https://images.unsplash.com/photo-1587394625514-6d9b3a3250b7?auto=format&fit=crop&q=80&w=200&h=200",
    "https://images.unsplash.com/photo-1593111774640-36fbb0143891?auto=format&fit=crop&q=80&w=200&h=200",
    "https://images.unsplash.com/photo-1586227740560-8cf2732c1531?auto=format&fit=crop&q=80&w=200&h=200",
    "https://images.unsplash.com/photo-1535136104956-f1b21abdbf1f?auto=format&fit=crop&q=80&w=200&h=200",
];

// (Supabase used for templates)

export default function CreateAnalysisPage() {
    return (
        <Suspense fallback={<div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 flex items-center justify-center text-zinc-400">페이지 로딩 중...</div>}>
            <CreateAnalysisContent />
        </Suspense>
    );
}

function CreateAnalysisContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const DRAFT_KEY = "analysis_create_draft";

    const [searchQuery, setSearchQuery] = useState("");
    const [selectedPlayers, setSelectedPlayers] = useState<string[]>([]);
    const [isPlayerDropdownOpen, setIsPlayerDropdownOpen] = useState(false);
    const [currentCoachName, setCurrentCoachName] = useState("코치");
    const [currentUserRole, setCurrentUserRole] = useState<string | null>(null);
    const [isAborting, setIsAborting] = useState(false);
    const [isLoaded, setIsLoaded] = useState(false);
    const [currentCoachId, setCurrentCoachId] = useState<string | null>(null);
    const [isTimeModified, setIsTimeModified] = useState(false);

    const [lessonDate, setLessonDate] = useState(() => formatLocalDate());

    // ── Consolidate Mount Logic (Draft + Params) ──────────────────
    useEffect(() => {
        // Check if we need to reopen history modal
        if (sessionStorage.getItem('openAnalysisHistoryModal') === 'true') {
            setAnalysisHistorySection("player");
            sessionStorage.removeItem('openAnalysisHistoryModal');
        }


        // Load Draft from SessionStorage
        const draft = sessionStorage.getItem(DRAFT_KEY);
        if (draft) {
            try {
                const data = JSON.parse(draft);
                if (data.selectedPlayers) setSelectedPlayers(data.selectedPlayers);
                const restoredPart = (data.selectedPart as LessonType) || "shot";
                if (data.selectedPart) setSelectedPart(restoredPart);
                if (data.isTimeModified === true) {
                    if (data.lessonDate) setLessonDate(data.lessonDate);
                    if (data.startSlot) setStartSlot(data.startSlot);
                    if (data.endSlot) setEndSlot(data.endSlot);
                    if (data.period) setPeriod(data.period);
                    setIsTimeModified(true);
                }
                if (data.goalContent) setGoalContent(data.goalContent);
                if (data.partDrafts && typeof data.partDrafts === "object") {
                    setPartDrafts((prev) => ({
                        shot: { ...prev.shot, ...(data.partDrafts.shot || {}) },
                        approach: { ...prev.approach, ...(data.partDrafts.approach || {}) },
                        putt: { ...prev.putt, ...(data.partDrafts.putt || {}) },
                    }));
                } else if (data.lessonContent || data.coachContent || data.trainerContent || data.memoContent) {
                    setPartDrafts((prev) => ({
                        ...prev,
                        [restoredPart]: {
                            lessonContent: data.lessonContent || "",
                            coachContent: data.coachContent || "",
                            trainerContent: data.trainerContent || "",
                            memoContent: data.memoContent || "",
                        },
                    }));
                }
            } catch (e) {
                console.error("Failed to load lesson draft:", e);
            }
        }

        // 3. Overwrite with Search Params (Highest Priority)
        const playerParam = searchParams.get("player");
        const typeParam = searchParams.get("type");
        const startParam = searchParams.get("start");
        const endParam = searchParams.get("end");
        const dateParam = searchParams.get("date");

        if (playerParam) setSelectedPlayers([playerParam]);
        if (typeParam) setSelectedPart(typeParam as LessonType);
        if (dateParam) {
            setLessonDate(dateParam);
            setIsTimeModified(true);
        } else {
            let hasModifiedDraftDate = false;
            try {
                if (draft) {
                    const parsed = JSON.parse(draft);
                    hasModifiedDraftDate = parsed?.isTimeModified === true && Boolean(parsed?.lessonDate);
                }
            } catch {}
            if (!hasModifiedDraftDate) {
                fetchServerKstNow().then(({ kstDate }) => setLessonDate(kstDate));
            }
        }

        if (startParam && ALL_SLOTS.includes(startParam)) {
            setStartSlot(startParam);
            const hour = parseInt(startParam.split(":")[0]);
            setPeriod(hour >= 13 ? "pm" : "am");
            setIsTimeModified(true);
        }
        if (endParam && ALL_SLOTS.includes(endParam)) {
            setEndSlot(endParam);
            setIsTimeModified(true);
        }

        // 3. RBAC & Coach Info
        const supabase = createClient();
        supabase.auth.getUser().then(async ({ data: { user } }: { data: { user: any } }) => {
            if (user) {
                const { data: dbUser } = await supabase
                    .from("users")
                    .select("name, role")
                    .eq("id", user.id)
                    .maybeSingle();

                if (dbUser?.name) {
                    setCurrentCoachName(dbUser.name);
                } else if (user.user_metadata?.name) {
                    setCurrentCoachName(user.user_metadata.name);
                }

                if (dbUser && !['coach', 'admin', 'headquarter', 'super_admin', 'superadmin'].includes(dbUser.role)) {
                    alert("분석 작성 권한이 없습니다.");
                    router.push("/analysis");
                }
            } else {
                router.push("/login");
            }
        });

        setIsLoaded(true);
    }, [searchParams, router]);

    const [startSlot, setStartSlot] = useState<string | null>(() => {
        const now = new Date();
        const h = now.getHours().toString().padStart(2, '0');
        const m = now.getMinutes().toString().padStart(2, '0');
        return `${h}:${m}`;
    });
    const [endSlot, setEndSlot] = useState<string | null>(() => {
        const now = new Date();
        const future = new Date(now.getTime() + 60 * 60000); // 1 hour later
        const h = future.getHours().toString().padStart(2, '0');
        const m = future.getMinutes().toString().padStart(2, '0');
        return `${h}:${m}`;
    });
    const [period, setPeriod] = useState<"am" | "pm">(() => {
        const now = new Date();
        const future = new Date(now.getTime() + 30 * 60000);
        return future.getHours() >= 13 ? "pm" : "am";
    });

    const slots = period === "am" ? AM_SLOTS : PM_SLOTS;

    const handleSlotClick = (slot: string) => {
        setIsTimeModified(true);
        if (!startSlot || (startSlot && endSlot)) {
            setStartSlot(slot);
            setEndSlot(null);
        } else {
            const si = ALL_SLOTS.indexOf(startSlot);
            const ei = ALL_SLOTS.indexOf(slot);
            if (ei >= si) {
                setEndSlot(slot);
            } else {
                setEndSlot(startSlot);
                setStartSlot(slot);
            }
        }
    };

    const isInRange = (slot: string) => {
        if (!startSlot) return false;
        const si = ALL_SLOTS.indexOf(startSlot);
        const ci = ALL_SLOTS.indexOf(slot);
        if (!endSlot) return slot === startSlot;
        const ei = ALL_SLOTS.indexOf(endSlot);
        return ci >= si && ci <= ei;
    };

    const timeLabel = useMemo(() => {
        if (!startSlot) return "시간을 선택하세요";
        if (!endSlot) return `${slotLabel(startSlot)} ~ (종료 시간 선택)`;
        return `${slotLabel(startSlot)} ~ ${slotLabel(endSlot)}`;
    }, [startSlot, endSlot]);

    const [selectedPart, setSelectedPart] = useState<string>("shot");
    const [goalContent, setGoalContent] = useState("");
    const [partDrafts, setPartDrafts] = useState<
        Record<string, { lessonContent: string; coachContent: string; trainerContent: string; memoContent: string }>
    >({
        shot: { lessonContent: "", coachContent: "", trainerContent: "", memoContent: "" },
        approach: { lessonContent: "", coachContent: "", trainerContent: "", memoContent: "" },
        putt: { lessonContent: "", coachContent: "", trainerContent: "", memoContent: "" },
    });

    const currentPartDraft = partDrafts[selectedPart] || {
        lessonContent: "",
        coachContent: "",
        trainerContent: "",
        memoContent: "",
    };
    const lessonContent = currentPartDraft.lessonContent;
    const coachContent = currentPartDraft.coachContent;
    const trainerContent = currentPartDraft.trainerContent;
    const memoContent = currentPartDraft.memoContent;

    const updatePartField = (
        field: "lessonContent" | "coachContent" | "trainerContent" | "memoContent",
        value: string | ((prev: string) => string)
    ) => {
        setPartDrafts((prev) => {
            const current = prev[selectedPart] || {
                lessonContent: "",
                coachContent: "",
                trainerContent: "",
                memoContent: "",
            };
            const nextVal = typeof value === "function" ? value(current[field]) : value;
            return {
                ...prev,
                [selectedPart]: {
                    ...current,
                    [field]: nextVal,
                },
            };
        });
    };

    const setLessonContent = (v: string | ((prev: string) => string)) => updatePartField("lessonContent", v);
    const setCoachContent = (v: string | ((prev: string) => string)) => updatePartField("coachContent", v);
    const setTrainerContent = (v: string | ((prev: string) => string)) => updatePartField("trainerContent", v);
    const setMemoContent = (v: string | ((prev: string) => string)) => updatePartField("memoContent", v);

    const [goalAiLoadingMode, setGoalAiLoadingMode] = useState<"summarize" | "expand" | null>(null);
    const [aiLoadingMode, setAiLoadingMode] = useState<"summarize" | "expand" | null>(null);
    const [coachAiLoadingMode, setCoachAiLoadingMode] = useState<"summarize" | "expand" | null>(null);
    const [trainerAiLoadingMode, setTrainerAiLoadingMode] = useState<"summarize" | "expand" | null>(null);

    const [prevGoalContent, setPrevGoalContent] = useState<string | null>(null);
    const [prevLessonContent, setPrevLessonContent] = useState<string | null>(null);
    const [prevCoachContent, setPrevCoachContent] = useState<string | null>(null);
    const [prevTrainerContent, setPrevTrainerContent] = useState<string | null>(null);

    const handleGoalAiHelper = async (mode: "summarize" | "expand") => {
        if (!goalContent.trim()) {
            alert("먼저 목표 설정 내용을 간단히 입력해 주세요.");
            return;
        }
        setGoalAiLoadingMode(mode);
        try {
            const res = await fetch("/api/ai/lesson-helper", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    content: goalContent,
                    mode,
                    category: selectedPart,
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "AI 처리 실패");

            setPrevGoalContent(goalContent);
            setGoalContent(data.result);
        } catch (err: any) {
            alert(err?.message || "AI 처리 중 오류가 발생했습니다.");
        } finally {
            setGoalAiLoadingMode(null);
        }
    };

    const handleAiHelper = async (mode: "summarize" | "expand") => {
        if (!lessonContent.trim()) {
            alert("먼저 분석 내용을 간단히 입력해 주세요.");
            return;
        }
        setAiLoadingMode(mode);
        try {
            const res = await fetch("/api/ai/lesson-helper", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    content: lessonContent,
                    mode,
                    category: selectedPart,
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "AI 처리 실패");

            setPrevLessonContent(lessonContent);
            setLessonContent(data.result);
        } catch (err: any) {
            alert(err?.message || "AI 처리 중 오류가 발생했습니다.");
        } finally {
            setAiLoadingMode(null);
        }
    };

    const handleCoachAiHelper = async (mode: "summarize" | "expand") => {
        if (!coachContent.trim()) {
            alert("먼저 코치 분석 내용을 간단히 입력해 주세요.");
            return;
        }
        setCoachAiLoadingMode(mode);
        try {
            const res = await fetch("/api/ai/lesson-helper", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    content: coachContent,
                    mode,
                    category: selectedPart,
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "AI 처리 실패");

            setPrevCoachContent(coachContent);
            setCoachContent(data.result);
        } catch (err: any) {
            alert(err?.message || "AI 처리 중 오류가 발생했습니다.");
        } finally {
            setCoachAiLoadingMode(null);
        }
    };

    const handleTrainerAiHelper = async (mode: "summarize" | "expand") => {
        if (!trainerContent.trim()) {
            alert("먼저 트레이너 분석 내용을 간단히 입력해 주세요.");
            return;
        }
        setTrainerAiLoadingMode(mode);
        try {
            const res = await fetch("/api/ai/lesson-helper", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    content: trainerContent,
                    mode,
                    category: selectedPart,
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "AI 처리 실패");

            setPrevTrainerContent(trainerContent);
            setTrainerContent(data.result);
        } catch (err: any) {
            alert(err?.message || "AI 처리 중 오류가 발생했습니다.");
        } finally {
            setTrainerAiLoadingMode(null);
        }
    };
    const [dbTemplates, setDbTemplates] = useState<LessonTemplate[]>([]);
    const [isTemplateDropdownOpen, setIsTemplateDropdownOpen] = useState(false);
    const templateDropdownRef = useRef<HTMLDivElement>(null);

    // Modals & History State
    const [isGoalHistoryModalOpen, setIsGoalHistoryModalOpen] = useState(false);
    const [analysisHistorySection, setAnalysisHistorySection] = useState<"player" | "coach" | "trainer" | null>(null);
    const [athleteFeedbacks, setAthleteFeedbacks] = useState<LessonFeedbackComment[]>([]);
    const [isFeedbackExpanded, setIsFeedbackExpanded] = useState(false);
    const [isMemoHistoryModalOpen, setIsMemoHistoryModalOpen] = useState(false);
    const [isReferenceModalOpen, setIsReferenceModalOpen] = useState(false);
    const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
    const [bookedScheduleInfo, setBookedScheduleInfo] = useState<string | null>(null);
    const [isInitialConsultModalOpen, setIsInitialConsultModalOpen] = useState(false);

    const [analysisHistorySelectedPart, setAnalysisHistorySelectedPart] = useState<string>("all");
    const [analysisHistorySearchQuery, setAnalysisHistorySearchQuery] = useState("");
    const [analysisHistoryDisplayLimit, setAnalysisHistoryDisplayLimit] = useState(10);

    const [attachedFiles, setAttachedFiles] = useState<File[]>([]);
    const [isUploading, setIsUploading] = useState(false);

    // After (교정후) files
    const [afterAttachedFiles, setAfterAttachedFiles] = useState<File[]>([]);
    const afterFileInputRef = useRef<HTMLInputElement>(null);

    const [connectedLessonId, setConnectedLessonId] = useState<string | null>(null);

    // Recent & All Records (Analysis)
    const [recentAnalyses, setRecentAnalyses] = useState<LessonRecord[]>([]);
    const [allAnalyses, setAllAnalyses] = useState<LessonRecord[]>([]);

    const analysisGoals = useMemo(() => {
        return allAnalyses
            .map(a => ({
                id: a.id,
                category: a.category,
                created_at: a.created_at,
                coachName: a.coachName,
                goal: extractGoalFromContent(a.content),
            }))
            .filter(item => item.goal.length > 0);
    }, [allAnalyses]);
    const latestGoal = analysisGoals[0] || null;

    const analysisBodies = useMemo(() => {
        return allAnalyses
            .map(a => ({
                ...a,
                content: extractAnalysisBodyFromContent(a.content),
            }))
            .filter(item => item.content.length > 0);
    }, [allAnalyses]);

    const playerAnalysisBodies = useMemo(() => {
        return allAnalyses
            .map(a => ({
                ...a,
                content: extractPlayerAnalysisFromContent(a.content),
            }))
            .filter(item => item.content.length > 0);
    }, [allAnalyses]);

    const coachAnalysisBodies = useMemo(() => {
        return allAnalyses
            .map(a => ({
                ...a,
                content: extractCoachAnalysisFromContent(a.content),
            }))
            .filter(item => item.content.length > 0);
    }, [allAnalyses]);

    const trainerAnalysisBodies = useMemo(() => {
        return allAnalyses
            .map(a => ({
                ...a,
                content: extractTrainerAnalysisFromContent(a.content),
            }))
            .filter(item => item.content.length > 0);
    }, [allAnalyses]);

    const feedbackRecords = useMemo(() => {
        const analysisMap = new Map(allAnalyses.map((a) => [a.id, a]));
        return athleteFeedbacks
            .filter((fb) => fb.analysis_id && analysisMap.has(fb.analysis_id) && fb.content?.trim())
            .map((fb) => {
                const linked = analysisMap.get(fb.analysis_id!)!;
                return {
                    ...linked,
                    _uniqueKey: fb.id,
                    id: fb.analysis_id!,
                    coachName: fb.author_name || "-",
                    content: fb.content,
                    created_at: fb.created_at,
                    date: fb.created_at ? fb.created_at.slice(0, 10) : linked.date,
                } as LessonRecord;
            });
    }, [athleteFeedbacks, allAnalyses]);

    const analysisMemos = useMemo(() => {
        return allAnalyses
            .filter(a => currentCoachId && (a.coachId === currentCoachId || currentUserRole === "super_admin"))
            .map(a => ({
                id: a.id,
                category: a.category,
                created_at: a.created_at,
                coachName: a.coachName,
                memo: extractMemoFromContent(a.content),
            }))
            .filter(item => item.memo.length > 0);
    }, [allAnalyses, currentCoachId, currentUserRole]);
    const latestMemo = analysisMemos[0] || null;

    // No Goal Editing State Needed

    const isFormValid = useMemo(() => {
        return selectedPlayers.length > 0 && !!selectedPart;
    }, [selectedPlayers, selectedPart]);

    // ── Draft Persistence ──────────────────────────────────────────

    // Save Draft
    useEffect(() => {
        if (!isLoaded || isAborting) return;

        const draft = {
            selectedPlayers,
            selectedPart,
            lessonDate,
            startSlot,
            endSlot,
            period,
            isTimeModified,
            goalContent,
            partDrafts,
        };
        sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    }, [selectedPlayers, selectedPart, lessonDate, startSlot, endSlot, period, isTimeModified, goalContent, partDrafts, isAborting]);

    useEffect(() => {
        fetchLessonTemplates().then(data => setDbTemplates([...data].reverse()));
    }, []);

    useEffect(() => {
        const fetchUser = async () => {
            const supabase = createClient();
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                setCurrentCoachId(user.id);
                const { data: dbUser } = await supabase.from("users").select("name, role").eq("id", user.id).maybeSingle();
                if (dbUser?.name) setCurrentCoachName(dbUser.name);
                if (dbUser?.role) setCurrentUserRole(dbUser.role);
            }
        };
        fetchUser();
    }, []);

    const lastSelectedPlayer = selectedPlayers[selectedPlayers.length - 1];

    const [playerSummary, setPlayerSummary] = useState<{
        coachName: string | null;
        prevTournament: { name: string; date: string; resultText: string } | null;
        nextTournament: { name: string; date: string } | null;
    } | null>(null);

    useEffect(() => {
        if (!lastSelectedPlayer) {
            setPlayerSummary(null);
            setAthleteFeedbacks([]);
            return;
        }
        let cancelled = false;
        async function loadPlayerSummary() {
            try {
                const supabase = createClient();
                const todayStr = getKstDateStr();
                const currentMonth = todayStr.slice(0, 7);

                const [{ data: athleteRow }, { rows: assignRows }, tournaments, { data: resultRows }] =
                    await Promise.all([
                        supabase
                            .from("users")
                            .select("id")
                            .eq("role", "athlete")
                            .eq("name", lastSelectedPlayer)
                            .maybeSingle(),
                        fetchEffectiveMonthlyAssignments(supabase, currentMonth, true),
                        getStoredTournaments(),
                        supabase
                            .from("tournament_results")
                            .select("tournament_id, cumulative_score, rank, round_date")
                            .eq("athlete_name", lastSelectedPlayer)
                            .order("round_date", { ascending: false }),
                    ]);

                if (cancelled) return;

                const matchedAssign = athleteRow?.id
                    ? assignRows.find((r: any) => r.athlete_id === athleteRow.id)
                    : null;
                const coachName = matchedAssign?.coach?.name || null;

                const playerTournaments = tournaments
                    .filter((t) => !t.players || t.players.length === 0 || t.players.includes(lastSelectedPlayer))
                    .map((t) => {
                        const startPart = (t.date || "").split("~")[0].trim();
                        const fullStart = `${t.year}-${startPart}`;
                        return { ...t, fullStart };
                    })
                    .sort((a, b) => a.fullStart.localeCompare(b.fullStart));

                const nextT = playerTournaments.find((t) => t.fullStart >= todayStr) || null;
                const pastTournaments = playerTournaments.filter((t) => t.fullStart < todayStr);
                const prevT = pastTournaments.length > 0 ? pastTournaments[pastTournaments.length - 1] : null;

                let prevResultText = "";
                if (prevT && resultRows) {
                    const matchedRes = resultRows.find((r: any) => r.tournament_id === prevT.id);
                    if (matchedRes) {
                        const parts: string[] = [];
                        if (matchedRes.cumulative_score !== null && matchedRes.cumulative_score !== undefined) {
                            parts.push(`${matchedRes.cumulative_score > 0 ? "+" : ""}${matchedRes.cumulative_score}`);
                        }
                        if (matchedRes.rank) parts.push(`${matchedRes.rank}위`);
                        prevResultText = parts.join(" · ");
                    }
                }

                setPlayerSummary({
                    coachName,
                    prevTournament: prevT
                        ? { name: prevT.name, date: `${prevT.year}.${prevT.date}`, resultText: prevResultText }
                        : null,
                    nextTournament: nextT
                        ? { name: nextT.name, date: `${nextT.year}.${nextT.date}` }
                        : null,
                });

                if (athleteRow?.id) {
                    fetchLessonFeedbacks({ athleteId: athleteRow.id })
                        .then((res) => {
                            if (!cancelled) setAthleteFeedbacks(res.comments || []);
                        })
                        .catch(() => {
                            if (!cancelled) setAthleteFeedbacks([]);
                        });
                } else {
                    setAthleteFeedbacks([]);
                }
            } catch (err) {
                console.error("Failed to load player summary:", err);
            }
        }
        loadPlayerSummary();
        return () => {
            cancelled = true;
        };
    }, [lastSelectedPlayer]);

    useEffect(() => {
        if (lastSelectedPlayer) {
            fetchRecentLessonsByPlayer(lastSelectedPlayer, selectedPart === "all" ? undefined : selectedPart, "analysis").then((analyses) => {
                setRecentAnalyses(analyses);
            });
        } else {
            setRecentAnalyses([]);
        }
    }, [lastSelectedPlayer, selectedPart]);

    // 히스토리 모달용 분석 기록
    useEffect(() => {
        if (lastSelectedPlayer) {
            fetchAllLessonsByPlayer(lastSelectedPlayer, undefined, Math.max(analysisHistoryDisplayLimit, 30), "analysis").then(setAllAnalyses);
        } else {
            setAllAnalyses([]);
        }
    }, [lastSelectedPlayer, analysisHistoryDisplayLimit]);




    // Filter players based on search query
    const visiblePlayers = useMemo(() => {
        return mockPlayers.filter((p) => p.includes(searchQuery));
    }, [searchQuery]);

    const handlePlayerAdd = (p: string) => {
        // 새 선수 선택 시 임시 저장된 탭 초기화
        sessionStorage.removeItem('journalHistoryTab');
        setAnalysisHistorySelectedPart("all");

        if (!selectedPlayers.includes(p)) {
            setSelectedPlayers(prev => [...prev, p]);
        }
        setSearchQuery("");
        setIsPlayerDropdownOpen(false);
    };

    const handlePlayerRemove = (p: string) => {
        // 선수 목록에서 제거될 때도 (필요하다면) 초기화
        sessionStorage.removeItem('journalHistoryTab');
        setAnalysisHistorySelectedPart("all");

        setSelectedPlayers(prev => prev.filter(n => n !== p));
    };


    const handleResumeNavigate = (url: string) => {
        sessionStorage.setItem("resume_lesson_create", "true");
        router.push(url);
    };

    const handleAbort = () => {
        setIsAborting(true);
        sessionStorage.removeItem(DRAFT_KEY);
        router.back();
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files) {
            const newFiles = Array.from(e.target.files);
            setAttachedFiles(prev => [...prev, ...newFiles]);
        }
    };

    const removeFile = (index: number) => {
        setAttachedFiles(prev => prev.filter((_, i) => i !== index));
    };

    const handleAfterFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files) {
            const newFiles = Array.from(e.target.files);
            setAfterAttachedFiles(prev => [...prev, ...newFiles]);
        }
    };

    const removeAfterFile = (index: number) => {
        setAfterAttachedFiles(prev => prev.filter((_, i) => i !== index));
    };

    const [partMaterialFiles, setPartMaterialFiles] = useState<Record<string, File[]>>({
        shot: [],
        approach: [],
        putt: [],
    });
    const materialFiles = partMaterialFiles[selectedPart] || [];
    const materialFileInputRef = useRef<HTMLInputElement>(null);

    const filledParts = useMemo(() => {
        const filled: Record<string, boolean> = {};
        for (const key of ["shot", "approach", "putt"]) {
            const d = partDrafts[key];
            const files = partMaterialFiles[key] || [];
            filled[key] = Boolean(
                d?.lessonContent.trim() ||
                d?.coachContent.trim() ||
                d?.trainerContent.trim() ||
                d?.memoContent.trim() ||
                files.length > 0
            );
        }
        return filled;
    }, [partDrafts, partMaterialFiles]);

    const handleMaterialFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files) {
            const newFiles = Array.from(e.target.files);
            setPartMaterialFiles((prev) => ({
                ...prev,
                [selectedPart]: [...(prev[selectedPart] || []), ...newFiles],
            }));
        }
    };

    const removeMaterialFile = (index: number) => {
        setPartMaterialFiles((prev) => ({
            ...prev,
            [selectedPart]: (prev[selectedPart] || []).filter((_, i) => i !== index),
        }));
    };



    const handleSubmit = async (e?: React.FormEvent, redirectToTraining: boolean = false) => {
        if (e) e.preventDefault();

        if (selectedPlayers.length === 0) {
            alert("선수를 선택해주세요.");
            return;
        }

        if (!selectedPart) {
            alert("레슨 파트를 선택해주세요.");
            return;
        }

        try {
            setIsUploading(true);

            // Upload shared before/after files
            const uploadedUrls = attachedFiles.length > 0 ? await uploadFiles(attachedFiles, 'records') : [];
            const afterUploadedUrls = afterAttachedFiles.length > 0 ? await uploadFiles(afterAttachedFiles, 'records') : [];

            const { kstDate, kstTime } = await fetchServerKstNow();

            const finalDate = isTimeModified ? lessonDate : kstDate;
            const finalStartTime = isTimeModified ? (startSlot || kstTime) : kstTime;
            const finalEndTime = isTimeModified ? (endSlot || kstTime) : kstTime;

            const partOrder = ["shot", "approach", "putt"];
            const activeParts = partOrder.filter((part) => {
                const d = partDrafts[part];
                const files = partMaterialFiles[part] || [];
                return Boolean(
                    d?.lessonContent.trim() ||
                    d?.coachContent.trim() ||
                    d?.trainerContent.trim() ||
                    d?.memoContent.trim() ||
                    files.length > 0
                );
            });
            if (activeParts.length === 0) {
                activeParts.push(selectedPart);
            }

            for (const part of activeParts) {
                const filesForPart = partMaterialFiles[part] || [];
                const materialUploadedUrls = filesForPart.length > 0 ? await uploadFiles(filesForPart, 'records') : [];

                const partMedia = [
                    ...uploadedUrls,
                    ...afterUploadedUrls.map(url => `after:${url}`),
                    ...materialUploadedUrls.map(url => `material:${url}`)
                ];

                const d = partDrafts[part] || { lessonContent: "", coachContent: "", trainerContent: "", memoContent: "" };
                let finalContent = "";
                if (goalContent.trim()) {
                    finalContent += `[목표 설정]\n${goalContent.trim()}\n\n[분석 내용 - 선수]\n`;
                }
                finalContent += d.lessonContent.trim();
                if (d.coachContent.trim()) {
                    finalContent += `\n\n[분석 내용 - 코치]\n${d.coachContent.trim()}`;
                }
                if (d.trainerContent.trim()) {
                    finalContent += `\n\n[분석 내용 - 트레이너]\n${d.trainerContent.trim()}`;
                }
                if (d.memoContent.trim()) {
                    finalContent += `\n\n[메모]\n${d.memoContent.trim()}`;
                }
                finalContent = finalContent.trim();

                for (const player of selectedPlayers) {
                    const derivedTitle = player;

                    await saveLessonRecord({
                        playerName: player,
                        coachName: currentCoachName,
                        category: part as LessonType,
                        title: derivedTitle,
                        content: finalContent,
                        media_urls: partMedia,
                        date: finalDate,
                        startTime: finalStartTime,
                        endTime: finalEndTime,
                        type: "analysis"
                    });
                }
            }

            // Clear Draft on success
            sessionStorage.removeItem(DRAFT_KEY);

            if (redirectToTraining) {
                const lastPlayer = selectedPlayers[selectedPlayers.length - 1];
                router.push(`/training/create?player=${lastPlayer}&type=${selectedPart}&date=${lessonDate}&start=${startSlot}`);
            } else {
                alert(
                    activeParts.length > 1
                        ? `${selectedPlayers.length}명의 분석(${activeParts.length}개 파트)이 등록되었습니다.`
                        : `${selectedPlayers.length}명의 분석이 등록되었습니다.`
                );
                router.push("/analysis");
            }
        } catch (err: any) {
            console.error("Analysis registration detailed error:", err);
            const errorMsg = err.message || "권한이 없거나 데이터베이스 오류가 발생했습니다.";
            alert(`분석 등록 실패: ${errorMsg}\n상세: ${err.details || "없음"}`);
        } finally {
            setIsUploading(false);
        }
    };

    return (
        <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 px-4 sm:px-8 py-6">
            <div className="max-w-3xl mx-auto">

                {/* ── Header ── */}
                <div className="flex items-center gap-3 mb-8">
                    <button
                        onClick={handleAbort}
                        className="p-2 -ml-2 rounded-full hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-900 dark:text-zinc-50 transition-colors"
                    >
                        <ChevronLeft size={24} />
                    </button>
                    <div className="flex items-center gap-2">
                        <LineChart size={24} className="text-brand-navy dark:text-brand-navy-light shrink-0" />
                        <PageTitle>분석 작성</PageTitle>
                    </div>
                </div>

                <form onSubmit={handleSubmit} className="space-y-8">

                    {/* ── 1. Basic Info ── */}
                    <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 rounded-2xl shadow-sm space-y-5">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                            {/* 1. Player Selection (Search/Autocomplete) */}
                            <div className="space-y-4 md:col-span-2">
                                <LabelText>
                                    선수 선택 <span className="text-brand-red">*</span>
                                </LabelText>
                                <AthleteSearch
                                    multi={true}
                                    selectedNames={selectedPlayers}
                                    onSelect={handlePlayerAdd}
                                    onRemove={handlePlayerRemove}
                                    placeholder="선수 이름을 검색하여 추가하세요..."
                                />
                            </div>

                            {/* 2. Part Selection */}
                            <div className="space-y-2 md:col-span-2">
                                <LabelText>
                                    파트 선택 <span className="text-brand-red">*</span>
                                </LabelText>
                                <CategoryTabs options={partOptions.filter(opt => opt.key !== 'all')} value={selectedPart} onChange={setSelectedPart} />
                            </div>



                            {/* 4. Date Selection */}
                            <div className="space-y-2">
                                <LabelText>
                                    분석 일자 <span className="text-brand-red">*</span>
                                </LabelText>
                                <div className="relative">
                                    <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={18} />
                                    <DatePickerInput
                                        value={lessonDate}
                                        onChange={(e) => { setLessonDate(e.target.value); setIsTimeModified(true); }}
                                        required
                                        className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-transparent dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-brand-navy/40 transition-all text-center"
                                    />
                                </div>
                            </div>


                        </div>
                    </section>

                    {/* ── 2. History & Reference (Conditional) ── */}
                    {selectedPlayers.length > 0 && selectedPart && (
                        <div className="space-y-6">
                            {/* 0. 선수 담임코치 & 대회 정보 */}
                            <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 rounded-2xl shadow-sm space-y-3">
                                <div className="flex items-center justify-between">
                                    <SectionTitle>
                                        <UserCheck size={18} className="text-brand-navy dark:text-brand-navy-light" /> {lastSelectedPlayer} 선수 정보
                                    </SectionTitle>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div className="rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/70 dark:border-zinc-700/60 px-4 py-3">
                                        <span className="text-[11px] font-semibold text-zinc-400 block">담임 코치</span>
                                        <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mt-0.5 block">
                                            {playerSummary?.coachName || "미지정"}
                                        </span>
                                    </div>
                                    <div className="rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/70 dark:border-zinc-700/60 px-4 py-3">
                                        <span className="text-[11px] font-semibold text-zinc-400 block">지난 대회</span>
                                        {playerSummary?.prevTournament ? (
                                            <div className="mt-0.5 space-y-0.5">
                                                <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                                                    {playerSummary.prevTournament.name}
                                                </p>
                                                <p className="text-xs text-zinc-500">
                                                    {playerSummary.prevTournament.date}
                                                    {playerSummary.prevTournament.resultText ? ` · ${playerSummary.prevTournament.resultText}` : ""}
                                                </p>
                                            </div>
                                        ) : (
                                            <span className="text-xs text-zinc-400 mt-1 block">없음</span>
                                        )}
                                    </div>
                                    <div className="rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/70 dark:border-zinc-700/60 px-4 py-3">
                                        <span className="text-[11px] font-semibold text-zinc-400 block">다음 대회</span>
                                        {playerSummary?.nextTournament ? (
                                            <div className="mt-0.5 space-y-0.5">
                                                <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                                                    {playerSummary.nextTournament.name}
                                                </p>
                                                <p className="text-xs text-zinc-500">
                                                    {playerSummary.nextTournament.date}
                                                </p>
                                            </div>
                                        ) : (
                                            <span className="text-xs text-zinc-400 mt-1 block">없음</span>
                                        )}
                                    </div>
                                </div>
                            </section>

                            {/* 1. 최근 목표 설정 */}
                            {latestGoal && (
                            <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 rounded-2xl shadow-sm">
                                <div className="flex items-center justify-between mb-2">
                                    <SectionTitle>
                                        <Flag size={18} className="text-amber-500" /> 최근 목표 설정
                                    </SectionTitle>
                                </div>
                                <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 rounded-2xl flex flex-col relative transition-all hover:border-brand-navy/30">
                                    <div className="flex items-center justify-between mb-2">
                                        <div className="flex items-center gap-2">
                                            <span className="text-xs font-black px-2 py-0.5 rounded-md bg-brand-navy/10 text-brand-navy dark:bg-brand-navy/20 dark:text-brand-navy-light uppercase">
                                                {latestGoal.category}
                                            </span>
                                            {latestGoal.coachName && (
                                                <span className="text-xs font-medium text-zinc-500">{latestGoal.coachName}</span>
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex-1 min-h-0 flex flex-col">
                                        <div className="text-sm text-zinc-900 dark:text-zinc-100 mt-2 mb-2 whitespace-pre-wrap break-words">
                                            {latestGoal.goal}
                                        </div>
                                        <div className="text-[10px] text-zinc-400 mt-2">
                                            {latestGoal.created_at ? new Date(latestGoal.created_at).toLocaleDateString() : ""}
                                        </div>
                                    </div>

                                    {analysisGoals.length > 0 && (
                                        <div className="mt-3 pt-3 border-t border-zinc-100 dark:border-zinc-800 flex justify-between items-center">
                                            <div />
                                            <button
                                                type="button"
                                                onClick={() => setIsGoalHistoryModalOpen(true)}
                                                className="flex items-center gap-1 text-[11px] font-bold text-zinc-500 hover:text-brand-navy transition-colors"
                                            >
                                                <FileText size={12} />
                                                더보기 (이전 목표 보기)
                                                <ChevronRight size={12} />
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </section>
                            )}

                            {/* 2-1. 최근 분석 내용 - 선수 */}
                            {(() => {
                                const matchedPlayerAnalysis = selectedPart === "all"
                                    ? (playerAnalysisBodies[0] || null)
                                    : (playerAnalysisBodies.find(l => l.category?.toLowerCase() === selectedPart.toLowerCase()) || null);
                                if (!matchedPlayerAnalysis) return null;
                                return (
                                    <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 rounded-2xl shadow-sm">
                                        <div className="flex items-center justify-between mb-2">
                                            <SectionTitle>
                                                <FileText size={18} className="text-brand-navy dark:text-brand-navy-light" /> 최근 분석 내용 - 선수
                                            </SectionTitle>
                                        </div>
                                        <LinkedLessonCard
                                            part={selectedPart}
                                            lesson={matchedPlayerAnalysis}
                                            onMoreClick={() => setAnalysisHistorySection("player")}
                                            moreText="더보기 (다른 분석 찾기)"
                                            emptyText="선택된 선수 분석 내용이 없습니다."
                                            readOnly={false}
                                        />
                                    </section>
                                );
                            })()}

                            {/* 2-2. 최근 분석 내용 - 코치 */}
                            {(() => {
                                const matchedCoachAnalysis = selectedPart === "all"
                                    ? (coachAnalysisBodies[0] || null)
                                    : (coachAnalysisBodies.find(l => l.category?.toLowerCase() === selectedPart.toLowerCase()) || null);
                                if (!matchedCoachAnalysis) return null;
                                return (
                                    <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 rounded-2xl shadow-sm">
                                        <div className="flex items-center justify-between mb-2">
                                            <SectionTitle>
                                                <FileText size={18} className="text-brand-navy dark:text-brand-navy-light" /> 최근 분석 내용 - 코치
                                            </SectionTitle>
                                        </div>
                                        <LinkedLessonCard
                                            part={selectedPart}
                                            lesson={matchedCoachAnalysis}
                                            onMoreClick={() => setAnalysisHistorySection("coach")}
                                            moreText="더보기 (다른 분석 찾기)"
                                            emptyText="선택된 코치 분석 내용이 없습니다."
                                            readOnly={false}
                                        />
                                    </section>
                                );
                            })()}

                            {/* 2-3. 최근 분석 내용 - 트레이너 */}
                            {(() => {
                                const matchedTrainerAnalysis = selectedPart === "all"
                                    ? (trainerAnalysisBodies[0] || null)
                                    : (trainerAnalysisBodies.find(l => l.category?.toLowerCase() === selectedPart.toLowerCase()) || null);
                                if (!matchedTrainerAnalysis) return null;
                                return (
                                    <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 rounded-2xl shadow-sm">
                                        <div className="flex items-center justify-between mb-2">
                                            <SectionTitle>
                                                <FileText size={18} className="text-emerald-600 dark:text-emerald-400" /> 최근 분석 내용 - 트레이너
                                            </SectionTitle>
                                        </div>
                                        <LinkedLessonCard
                                            part={selectedPart}
                                            lesson={matchedTrainerAnalysis}
                                            onMoreClick={() => setAnalysisHistorySection("trainer")}
                                            moreText="더보기 (다른 분석 찾기)"
                                            emptyText="선택된 트레이너 분석 내용이 없습니다."
                                            readOnly={false}
                                        />
                                    </section>
                                );
                            })()}

                            {/* 3. 메모 (작성자 본인 비공개) */}
                            {currentUserRole !== "athlete" && currentUserRole !== "parent" && latestMemo && (
                                <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 rounded-2xl shadow-sm">
                                    <div className="flex items-center justify-between mb-2">
                                        <SectionTitle>
                                            <MessageSquare size={18} className="text-zinc-500" /> 메모
                                        </SectionTitle>
                                    </div>
                                    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 rounded-2xl flex flex-col relative transition-all hover:border-brand-navy/30">
                                        <div className="flex items-center justify-between mb-2">
                                            <div className="flex items-center gap-2">
                                                <span className="text-xs font-black px-2 py-0.5 rounded-md bg-brand-navy/10 text-brand-navy dark:bg-brand-navy/20 dark:text-brand-navy-light uppercase">
                                                    {latestMemo.category}
                                                </span>
                                                {latestMemo.coachName && (
                                                    <span className="text-xs font-medium text-zinc-500">{latestMemo.coachName}</span>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex-1 min-h-0 flex flex-col">
                                            <div className="text-sm text-zinc-900 dark:text-zinc-100 mt-2 mb-2 whitespace-pre-wrap break-words">
                                                {latestMemo.memo}
                                            </div>
                                            <div className="text-[10px] text-zinc-400 mt-2">
                                                {latestMemo.created_at ? new Date(latestMemo.created_at).toLocaleDateString() : ""}
                                            </div>
                                        </div>

                                        {analysisMemos.length > 0 && (
                                            <div className="mt-3 pt-3 border-t border-zinc-100 dark:border-zinc-800 flex justify-between items-center">
                                                <div />
                                                <button
                                                    type="button"
                                                    onClick={() => setIsMemoHistoryModalOpen(true)}
                                                    className="flex items-center gap-1 text-[11px] font-bold text-zinc-500 hover:text-brand-navy transition-colors"
                                                >
                                                    <FileText size={12} />
                                                    더보기 (이전 메모 보기)
                                                    <ChevronRight size={12} />
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                </section>
                            )}

                            {/* 2-4. 최근 피드백 (파트별 분석에 연결된 피드백 + 아코디언 더보기) */}
                            {currentUserRole !== "athlete" && currentUserRole !== "parent" && (() => {
                                const partFeedbacks = selectedPart === "all"
                                    ? feedbackRecords
                                    : feedbackRecords.filter(f => f.category?.toLowerCase() === selectedPart.toLowerCase());
                                if (partFeedbacks.length === 0) return null;
                                const visibleFeedbacks = isFeedbackExpanded ? partFeedbacks : partFeedbacks.slice(0, 1);
                                return (
                                    <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 rounded-2xl shadow-sm space-y-3">
                                        <div className="flex items-center justify-between">
                                            <SectionTitle className="flex items-center gap-2">
                                                <MessageSquare size={18} className="text-indigo-500" />
                                                <span>최근 피드백</span>
                                                <span className="w-5 h-5 rounded-full bg-brand-navy text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                                                    {partFeedbacks.length}
                                                </span>
                                            </SectionTitle>
                                        </div>
                                        <div className="space-y-2.5">
                                            {visibleFeedbacks.map((fb, idx) => (
                                                <div
                                                    key={(fb as any)._uniqueKey || `${fb.id}-${idx}`}
                                                    onClick={() => router.push(`/analysis/${fb.id}`)}
                                                    className="bg-zinc-50/70 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800 p-4 rounded-2xl flex flex-col relative transition-all hover:border-brand-navy/30 cursor-pointer"
                                                >
                                                    <div className="flex items-center justify-between mb-2">
                                                        <div className="flex items-center gap-2">
                                                            <span className="text-xs font-black px-2 py-0.5 rounded-md bg-brand-navy/10 text-brand-navy dark:bg-brand-navy/20 dark:text-brand-navy-light uppercase">
                                                                {fb.category}
                                                            </span>
                                                            {fb.coachName && (
                                                                <span className="text-xs font-medium text-zinc-500">{fb.coachName}</span>
                                                            )}
                                                        </div>
                                                        <span className="text-[11px] text-zinc-400">
                                                            {fb.created_at ? new Date(fb.created_at).toLocaleDateString("ko-KR") : ""}
                                                        </span>
                                                    </div>
                                                    <div className="text-sm text-zinc-900 dark:text-zinc-100 whitespace-pre-wrap break-words leading-relaxed">
                                                        {fb.content}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                        {partFeedbacks.length > 1 && (
                                            <button
                                                type="button"
                                                onClick={() => setIsFeedbackExpanded((prev) => !prev)}
                                                className="w-full py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 flex items-center justify-center gap-1 transition-colors cursor-pointer"
                                            >
                                                {isFeedbackExpanded ? (
                                                    <>
                                                        접기 <ChevronUp size={14} />
                                                    </>
                                                ) : (
                                                    <>
                                                        더보기 ({partFeedbacks.length - 1}개 더) <ChevronDown size={14} />
                                                    </>
                                                )}
                                            </button>
                                        )}
                                    </section>
                                );
                            })()}

                            {/* Reference Data Box */}
                            <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 rounded-2xl shadow-sm">
                                <div className="flex items-center justify-between">
                                    <SectionTitle>
                                        <BookOpen size={18} className="text-brand-navy dark:text-brand-navy-light" /> 최근 라운드 정보
                                    </SectionTitle>
                                    <button
                                        type="button"
                                        onClick={() => setIsReferenceModalOpen(true)}
                                        className="px-4 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 shadow-sm text-sm font-semibold text-zinc-700 dark:text-zinc-300 text-center hover:bg-zinc-50 dark:hover:bg-zinc-700 transition-colors"
                                    >
                                        확인하기
                                    </button>
                                </div>
                            </section>
                        </div>
                    )}

                    {/* ── 새 분석 내용 작성 구분선 ── */}
                    <div className="relative py-4">
                        <div className="absolute inset-0 flex items-center" aria-hidden="true">
                            <div className="w-full border-t-2 border-dashed border-brand-navy/25 dark:border-brand-navy-light/25" />
                        </div>
                        <div className="relative flex justify-center">
                            <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-brand-navy text-white text-xs font-bold shadow-sm">
                                <Sparkles size={13} />
                                새 분석 내용 작성 시작
                            </span>
                        </div>
                    </div>

                    {/* ── 목표 설정 ── */}
                    <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-6 rounded-2xl shadow-sm space-y-4">
                        <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                            <SectionTitle className="text-[15px] sm:text-lg whitespace-nowrap">
                                <Flag size={18} className="text-amber-500 shrink-0" /> 목표 설정
                            </SectionTitle>
                            <button
                                type="button"
                                onClick={() => {
                                    if (selectedPlayers.length === 0) {
                                        alert("먼저 선수를 선택해 주세요.");
                                        return;
                                    }
                                    setIsInitialConsultModalOpen(true);
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-700 text-xs sm:text-sm font-semibold text-zinc-700 dark:text-zinc-200 shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                                <MessageSquare size={14} className="text-brand-navy dark:text-brand-navy-light shrink-0" />
                                상담 작성
                            </button>
                        </div>
                        <div className="flex flex-col gap-3">
                            <textarea
                                rows={4}
                                value={goalContent}
                                onChange={(e) => setGoalContent(e.target.value)}
                                placeholder="목표 설정을 간략하게 적은 후, 하단 AI 버튼을 누르면 전문적이고 조리 있게 정리해 드립니다."
                                className="w-full p-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-transparent dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-brand-navy/40 transition-all resize-y"
                            />
                            <div className="flex items-center justify-between gap-2 pt-1">
                                <div className="flex items-center gap-1.5 shrink-0">
                                    <VoiceInputButton
                                        disabled={goalAiLoadingMode !== null}
                                        onTranscript={(spoken) =>
                                            setGoalContent((prev) => (prev ? `${prev} ${spoken}` : spoken))
                                        }
                                    />
                                    {prevGoalContent !== null && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setGoalContent(prevGoalContent);
                                                setPrevGoalContent(null);
                                            }}
                                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
                                        >
                                            <RotateCcw size={13} className="shrink-0" />
                                            <span>되돌리기</span>
                                        </button>
                                    )}
                                </div>
                                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                                    <button
                                        type="button"
                                        disabled={goalAiLoadingMode !== null}
                                        onClick={() => handleGoalAiHelper("summarize")}
                                        className="flex items-center gap-1 px-3 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border border-indigo-200 dark:border-indigo-700/60 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-all shadow-sm disabled:opacity-50 whitespace-nowrap shrink-0"
                                    >
                                        {goalAiLoadingMode === "summarize" ? (
                                            <div className="w-3.5 h-3.5 border-2 border-indigo-400/40 border-t-indigo-600 rounded-full animate-spin shrink-0" />
                                        ) : (
                                            <Sparkles size={14} className="shrink-0" />
                                        )}
                                        <span>AI 다듬기</span>
                                    </button>
                                    <button
                                        type="button"
                                        disabled={goalAiLoadingMode !== null}
                                        onClick={() => handleGoalAiHelper("expand")}
                                        className="flex items-center gap-1 px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 shadow-sm hover:shadow transition-all disabled:opacity-50 whitespace-nowrap shrink-0"
                                    >
                                        {goalAiLoadingMode === "expand" ? (
                                            <div className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin shrink-0" />
                                        ) : (
                                            <Sparkles size={14} className="shrink-0" />
                                        )}
                                        <span>AI 보완</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* ── 분석자료 ── */}
                    <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-6 rounded-2xl shadow-sm space-y-6">
                        <div className="flex items-center justify-between gap-1.5 sm:gap-2 mb-6">
                            <SectionTitle className="text-[15px] sm:text-lg whitespace-nowrap">
                                <FileText size={18} className="text-zinc-500 shrink-0" /> 분석자료
                            </SectionTitle>
                            <SectionPartToggle value={selectedPart} onChange={setSelectedPart} filledParts={filledParts} />
                        </div>

                        <div className="space-y-2">
                            <div className="flex flex-col gap-3">
                                {materialFiles.length > 0 && (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full">
                                        {materialFiles.map((file, idx) => {
                                            const url = URL.createObjectURL(file);
                                            const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
                                            const isVideo = file.type.startsWith('video/');
                                            const isImage = file.type.startsWith('image/');

                                            return (
                                                <div key={`material-${idx}`} className="relative group rounded-xl overflow-hidden border-2 border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 w-full aspect-video flex items-center justify-center">
                                                    {isVideo ? (
                                                        <CustomVideoPlayer src={url} className="w-full h-full bg-black" hideCustomControls />
                                                    ) : isImage ? (
                                                        <img src={url} alt="분석자료" className="w-full h-full object-contain bg-black" />
                                                    ) : (
                                                        <div className="flex flex-col items-center justify-center text-zinc-500 p-4">
                                                            <FileText size={48} className="mb-2 opacity-50 text-brand-navy" />
                                                            <span className="text-sm font-medium text-center truncate w-full px-4">{file.name}</span>
                                                            <span className="text-[11px] opacity-70">{isPdf ? 'PDF 문서' : '문서 파일'}</span>
                                                        </div>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() => removeMaterialFile(idx)}
                                                        className="absolute top-2 right-2 p-2 bg-black/60 hover:bg-red-500 text-white rounded-lg transition-colors opacity-100 z-20"
                                                    >
                                                        <X size={16} />
                                                    </button>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                                <div className="flex items-center gap-4">
                                    <button
                                        type="button"
                                        onClick={() => materialFileInputRef.current?.click()}
                                        className="flex items-center gap-2 px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
                                    >
                                        <Upload size={16} className="text-zinc-500" /> 파일 추가
                                    </button>
                                    <input
                                        type="file"
                                        ref={materialFileInputRef}
                                        multiple
                                        className="hidden"
                                        onChange={handleMaterialFileChange}
                                        accept="*/*"
                                    />
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* ── 분석 내용 - 선수 ── */}
                    <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-6 rounded-2xl shadow-sm space-y-4">
                        <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                            <SectionTitle className="text-[15px] sm:text-lg whitespace-nowrap">
                                <FileText size={18} className="text-emerald-500 shrink-0" /> 분석 내용 - 선수
                            </SectionTitle>
                            <SectionPartToggle value={selectedPart} onChange={setSelectedPart} filledParts={filledParts} />
                        </div>
                        <div className="flex flex-col gap-3">
                            <textarea
                                rows={6}
                                value={lessonContent}
                                onChange={(e) => setLessonContent(e.target.value)}
                                placeholder="분석 내용을 간략하게 적은 후, 하단 AI 버튼을 누르면 전문적이고 조리 있게 정리해 드립니다."
                                className="w-full p-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-transparent dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-brand-navy/40 transition-all resize-y"
                            />
                            <div className="flex items-center justify-between gap-2 pt-1">
                                <div className="flex items-center gap-1.5 shrink-0">
                                    <VoiceInputButton
                                        disabled={aiLoadingMode !== null}
                                        onTranscript={(spoken) =>
                                            setLessonContent((prev) => (prev ? `${prev} ${spoken}` : spoken))
                                        }
                                    />
                                    {prevLessonContent !== null && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setLessonContent(prevLessonContent);
                                                setPrevLessonContent(null);
                                            }}
                                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
                                        >
                                            <RotateCcw size={13} className="shrink-0" />
                                            <span>되돌리기</span>
                                        </button>
                                    )}
                                </div>
                                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                                    <button
                                        type="button"
                                        disabled={aiLoadingMode !== null}
                                        onClick={() => handleAiHelper("summarize")}
                                        className="flex items-center gap-1 px-3 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border border-indigo-200 dark:border-indigo-700/60 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-all shadow-sm disabled:opacity-50 whitespace-nowrap shrink-0"
                                    >
                                        {aiLoadingMode === "summarize" ? (
                                            <div className="w-3.5 h-3.5 border-2 border-indigo-400/40 border-t-indigo-600 rounded-full animate-spin shrink-0" />
                                        ) : (
                                            <Sparkles size={14} className="shrink-0" />
                                        )}
                                        <span>AI 다듬기</span>
                                    </button>
                                    <button
                                        type="button"
                                        disabled={aiLoadingMode !== null}
                                        onClick={() => handleAiHelper("expand")}
                                        className="flex items-center gap-1 px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 shadow-sm hover:shadow transition-all disabled:opacity-50 whitespace-nowrap shrink-0"
                                    >
                                        {aiLoadingMode === "expand" ? (
                                            <div className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin shrink-0" />
                                        ) : (
                                            <Sparkles size={14} className="shrink-0" />
                                        )}
                                        <span>AI 보완</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* ── 분석 내용 - 코치 ── */}
                    <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-6 rounded-2xl shadow-sm space-y-4">
                        <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                            <SectionTitle className="text-[15px] sm:text-lg whitespace-nowrap">
                                <FileText size={18} className="text-blue-500 shrink-0" /> 분석 내용 - 코치
                            </SectionTitle>
                            <SectionPartToggle value={selectedPart} onChange={setSelectedPart} filledParts={filledParts} />
                        </div>
                        <div className="flex flex-col gap-3">
                            <textarea
                                rows={6}
                                value={coachContent}
                                onChange={(e) => setCoachContent(e.target.value)}
                                placeholder="코치 분석 내용을 간략하게 적은 후, 하단 AI 버튼을 누르면 전문적이고 조리 있게 정리해 드립니다."
                                className="w-full p-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-transparent dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-brand-navy/40 transition-all resize-y"
                            />
                            <div className="flex items-center justify-between gap-2 pt-1">
                                <div className="flex items-center gap-1.5 shrink-0">
                                    <VoiceInputButton
                                        disabled={coachAiLoadingMode !== null}
                                        onTranscript={(spoken) =>
                                            setCoachContent((prev) => (prev ? `${prev} ${spoken}` : spoken))
                                        }
                                    />
                                    {prevCoachContent !== null && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setCoachContent(prevCoachContent);
                                                setPrevCoachContent(null);
                                            }}
                                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
                                        >
                                            <RotateCcw size={13} className="shrink-0" />
                                            <span>되돌리기</span>
                                        </button>
                                    )}
                                </div>
                                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                                    <button
                                        type="button"
                                        disabled={coachAiLoadingMode !== null}
                                        onClick={() => handleCoachAiHelper("summarize")}
                                        className="flex items-center gap-1 px-3 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border border-indigo-200 dark:border-indigo-700/60 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-all shadow-sm disabled:opacity-50 whitespace-nowrap shrink-0"
                                    >
                                        {coachAiLoadingMode === "summarize" ? (
                                            <div className="w-3.5 h-3.5 border-2 border-indigo-400/40 border-t-indigo-600 rounded-full animate-spin shrink-0" />
                                        ) : (
                                            <Sparkles size={14} className="shrink-0" />
                                        )}
                                        <span>AI 다듬기</span>
                                    </button>
                                    <button
                                        type="button"
                                        disabled={coachAiLoadingMode !== null}
                                        onClick={() => handleCoachAiHelper("expand")}
                                        className="flex items-center gap-1 px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 shadow-sm hover:shadow transition-all disabled:opacity-50 whitespace-nowrap shrink-0"
                                    >
                                        {coachAiLoadingMode === "expand" ? (
                                            <div className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin shrink-0" />
                                        ) : (
                                            <Sparkles size={14} className="shrink-0" />
                                        )}
                                        <span>AI 보완</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* ── 분석 내용 - 트레이너 ── */}
                    <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-6 rounded-2xl shadow-sm space-y-4">
                        <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                            <SectionTitle className="text-[15px] sm:text-lg whitespace-nowrap">
                                <FileText size={18} className="text-emerald-500 shrink-0" /> 분석 내용 - 트레이너
                            </SectionTitle>
                            <SectionPartToggle value={selectedPart} onChange={setSelectedPart} filledParts={filledParts} />
                        </div>
                        <div className="flex flex-col gap-3">
                            <textarea
                                rows={6}
                                value={trainerContent}
                                onChange={(e) => setTrainerContent(e.target.value)}
                                placeholder="트레이너 분석 내용을 간략하게 적은 후, 하단 AI 버튼을 누르면 전문적이고 조리 있게 정리해 드립니다."
                                className="w-full p-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-transparent dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-brand-navy/40 transition-all resize-y"
                            />
                            <div className="flex items-center justify-between gap-2 pt-1">
                                <div className="flex items-center gap-1.5 shrink-0">
                                    <VoiceInputButton
                                        disabled={trainerAiLoadingMode !== null}
                                        onTranscript={(spoken) =>
                                            setTrainerContent((prev) => (prev ? `${prev} ${spoken}` : spoken))
                                        }
                                    />
                                    {prevTrainerContent !== null && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setTrainerContent(prevTrainerContent);
                                                setPrevTrainerContent(null);
                                            }}
                                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
                                        >
                                            <RotateCcw size={13} className="shrink-0" />
                                            <span>되돌리기</span>
                                        </button>
                                    )}
                                </div>
                                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                                    <button
                                        type="button"
                                        disabled={trainerAiLoadingMode !== null}
                                        onClick={() => handleTrainerAiHelper("summarize")}
                                        className="flex items-center gap-1 px-3 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border border-indigo-200 dark:border-indigo-700/60 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-all shadow-sm disabled:opacity-50 whitespace-nowrap shrink-0"
                                    >
                                        {trainerAiLoadingMode === "summarize" ? (
                                            <div className="w-3.5 h-3.5 border-2 border-indigo-400/40 border-t-indigo-600 rounded-full animate-spin shrink-0" />
                                        ) : (
                                            <Sparkles size={14} className="shrink-0" />
                                        )}
                                        <span>AI 다듬기</span>
                                    </button>
                                    <button
                                        type="button"
                                        disabled={trainerAiLoadingMode !== null}
                                        onClick={() => handleTrainerAiHelper("expand")}
                                        className="flex items-center gap-1 px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 shadow-sm hover:shadow transition-all disabled:opacity-50 whitespace-nowrap shrink-0"
                                    >
                                        {trainerAiLoadingMode === "expand" ? (
                                            <div className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin shrink-0" />
                                        ) : (
                                            <Sparkles size={14} className="shrink-0" />
                                        )}
                                        <span>AI 보완</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    </section>
                    {/* ── 메모 (작성자 본인만 열람 가능) ── */}
                    {currentUserRole !== "athlete" && currentUserRole !== "parent" && (
                        <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-6 rounded-2xl shadow-sm space-y-4">
                            <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                                <SectionTitle className="text-[15px] sm:text-lg whitespace-nowrap">
                                    <MessageSquare size={18} className="text-zinc-500 shrink-0" /> 메모
                                </SectionTitle>
                                <SectionPartToggle value={selectedPart} onChange={setSelectedPart} filledParts={filledParts} />
                            </div>
                            <div className="flex flex-col gap-3">
                                <textarea
                                    rows={4}
                                    value={memoContent}
                                    onChange={(e) => setMemoContent(e.target.value)}
                                    placeholder="작성자 본인만 볼 수 있는 비공개 메모입니다. (다른 코치·선수·학부모 비공개)"
                                    className="w-full p-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-transparent dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-brand-navy/40 transition-all resize-y"
                                />
                            </div>
                        </section>
                    )}

                    {/* ── 스케쥴 예약 ── */}
                    <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 rounded-2xl shadow-sm">
                        <div className="flex items-center justify-between">
                            <SectionTitle>
                                <Calendar size={18} className="text-brand-navy dark:text-brand-navy-light" /> 스케쥴 예약
                            </SectionTitle>
                            <button
                                type="button"
                                onClick={() => {
                                    if (selectedPlayers.length === 0) {
                                        alert("먼저 선수를 선택해 주세요.");
                                        return;
                                    }
                                    setIsScheduleModalOpen(true);
                                }}
                                className="px-4 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 shadow-sm text-sm font-semibold text-zinc-700 dark:text-zinc-300 text-center hover:bg-zinc-50 dark:hover:bg-zinc-700 transition-colors"
                            >
                                예약하기
                            </button>
                        </div>
                        {bookedScheduleInfo && (
                            <div className="mt-3 pt-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                                <CheckCircle2 size={14} />
                                <span>예약 완료: {bookedScheduleInfo}</span>
                            </div>
                        )}
                    </section>

                    {/* ── 4. Footers / Actions ── */}
                    <div className="flex flex-row items-center justify-between sm:justify-end gap-1.5 sm:gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-800 w-full">
                        <button
                            type="button"
                            onClick={handleAbort}
                            disabled={isUploading}
                            className="px-3 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                            취소
                        </button>
                        <div className="flex flex-row items-center gap-1.5 sm:gap-3 shrink-0">
                            <button
                                type="submit"
                                disabled={isUploading || !isFormValid}
                                className="bg-brand-red hover:bg-brand-red-dark disabled:bg-zinc-200 dark:disabled:bg-zinc-800 disabled:text-zinc-400 text-white px-3 sm:px-6 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors shadow-sm flex items-center gap-1.5 whitespace-nowrap shrink-0"
                            >
                                {isUploading ? (
                                    <>
                                        <div className="w-3.5 h-3.5 sm:w-4 sm:h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                                        등록중
                                    </>
                                ) : (
                                    "분석등록"
                                )}
                            </button>

                        </div>
                    </div>

                </form>
            </div>

            {/* Goal History Modal */}
            {isGoalHistoryModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => setIsGoalHistoryModalOpen(false)}>
                    <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-xl w-full max-w-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden flex flex-col max-h-[85vh]" onClick={(e) => e.stopPropagation()}>
                        <div className="p-5 border-b border-zinc-200 dark:border-zinc-800 flex justify-between items-center bg-zinc-50 dark:bg-zinc-900/50 shrink-0">
                            <div className="flex items-center gap-3">
                                <button type="button" onClick={() => setIsGoalHistoryModalOpen(false)} className="p-1.5 text-zinc-400 hover:text-zinc-900 bg-white dark:bg-zinc-800 rounded-lg border border-zinc-200 dark:border-zinc-700 transition-colors">
                                    <ChevronLeft size={20} />
                                </button>
                                <SectionTitle>
                                    <Flag size={18} className="text-amber-500" /> 최근 목표 설정 찾아보기
                                </SectionTitle>
                            </div>
                            <button type="button" onClick={() => setIsGoalHistoryModalOpen(false)} className="p-1.5 text-zinc-400 hover:text-zinc-600 rounded-lg">
                                <X size={20} />
                            </button>
                        </div>
                        <div className="p-4 sm:p-5 space-y-3 overflow-y-auto flex-1 bg-zinc-50/50 dark:bg-zinc-900/30">
                            {analysisGoals.map((item) => (
                                <div
                                    key={item.id}
                                    onClick={() => router.push(`/analysis/${item.id}`)}
                                    className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 hover:border-amber-400/70 rounded-2xl p-4 sm:p-5 shadow-sm transition-all cursor-pointer space-y-2"
                                >
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 uppercase px-2 py-0.5 bg-amber-500/10 rounded-md">
                                                {item.category}
                                            </span>
                                            {item.coachName && (
                                                <span className="text-xs font-medium text-zinc-500">
                                                    {item.coachName}
                                                </span>
                                            )}
                                        </div>
                                        <span className="text-xs text-zinc-400 font-medium">
                                            {item.created_at ? new Date(item.created_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' }).slice(2).replace(/-/g, '.') : ""}
                                        </span>
                                    </div>
                                    <p className="text-sm text-zinc-800 dark:text-zinc-200 whitespace-pre-line leading-relaxed">
                                        {item.goal}
                                    </p>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* Memo History Modal */}
            {isMemoHistoryModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => setIsMemoHistoryModalOpen(false)}>
                    <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-xl w-full max-w-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden flex flex-col max-h-[85vh]" onClick={(e) => e.stopPropagation()}>
                        <div className="p-5 border-b border-zinc-200 dark:border-zinc-800 flex justify-between items-center bg-zinc-50 dark:bg-zinc-900/50 shrink-0">
                            <div className="flex items-center gap-3">
                                <button type="button" onClick={() => setIsMemoHistoryModalOpen(false)} className="p-1.5 text-zinc-400 hover:text-zinc-900 bg-white dark:bg-zinc-800 rounded-lg border border-zinc-200 dark:border-zinc-700 transition-colors">
                                    <ChevronLeft size={20} />
                                </button>
                                <SectionTitle>
                                    <MessageSquare size={18} className="text-zinc-500" /> 이전 메모 찾아보기
                                </SectionTitle>
                            </div>
                            <button type="button" onClick={() => setIsMemoHistoryModalOpen(false)} className="p-1.5 text-zinc-400 hover:text-zinc-600 rounded-lg">
                                <X size={20} />
                            </button>
                        </div>
                        <div className="p-4 sm:p-5 space-y-3 overflow-y-auto flex-1 bg-zinc-50/50 dark:bg-zinc-900/30">
                            {analysisMemos.map((item) => (
                                <div
                                    key={item.id}
                                    onClick={() => router.push(`/analysis/${item.id}`)}
                                    className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 hover:border-brand-navy/50 rounded-2xl p-4 sm:p-5 shadow-sm transition-all cursor-pointer space-y-2"
                                >
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            <span className="text-[11px] font-bold text-brand-navy dark:text-brand-navy-light uppercase px-2 py-0.5 bg-brand-navy/10 rounded-md">
                                                {item.category}
                                            </span>
                                            {item.coachName && (
                                                <span className="text-xs font-medium text-zinc-500">
                                                    {item.coachName}
                                                </span>
                                            )}
                                        </div>
                                        <span className="text-xs text-zinc-400 font-medium">
                                            {item.created_at ? new Date(item.created_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' }).slice(2).replace(/-/g, '.') : ""}
                                        </span>
                                    </div>
                                    <p className="text-sm text-zinc-800 dark:text-zinc-200 whitespace-pre-line leading-relaxed">
                                        {item.memo}
                                    </p>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* Analysis History Modal */}
            <LessonHistoryModal
                isOpen={analysisHistorySection !== null}
                onClose={() => setAnalysisHistorySection(null)}
                allLessons={
                    analysisHistorySection === "coach"
                        ? coachAnalysisBodies
                        : analysisHistorySection === "trainer"
                            ? trainerAnalysisBodies
                            : playerAnalysisBodies
                }
                historySelectedPart={analysisHistorySelectedPart}
                setHistorySelectedPart={setAnalysisHistorySelectedPart}
                historySearchQuery={analysisHistorySearchQuery}
                setHistorySearchQuery={setAnalysisHistorySearchQuery}
                historyDisplayLimit={analysisHistoryDisplayLimit}
                setHistoryDisplayLimit={setAnalysisHistoryDisplayLimit}
                connectedLessonId={null}
                setConnectedLessonId={() => {}}
                partOptions={analysisModalPartOptions}
                readOnly={true}
                title={
                    analysisHistorySection === "coach"
                        ? "최근 분석 내용 - 코치 찾아보기"
                        : analysisHistorySection === "trainer"
                            ? "최근 분석 내용 - 트레이너 찾아보기"
                            : "최근 분석 내용 - 선수 찾아보기"
                }
                itemType="analysis"
                singleSectionOnly={true}
            />

            <ReferenceDataModal
                isOpen={isReferenceModalOpen}
                onClose={() => setIsReferenceModalOpen(false)}
                playerName={lastSelectedPlayer || ""}
            />

            <ScheduleEventDialog
                isOpen={isScheduleModalOpen}
                onClose={() => setIsScheduleModalOpen(false)}
                onSave={async (newEvent) => {
                    const savedId = await saveEvent({
                        ...newEvent,
                        id: crypto.randomUUID(),
                    });
                    if (savedId) {
                        const dateStr = formatLocalDate(newEvent.start);
                        const startStr = `${newEvent.start.getHours().toString().padStart(2, '0')}:${newEvent.start.getMinutes().toString().padStart(2, '0')}`;
                        const endStr = `${newEvent.end.getHours().toString().padStart(2, '0')}:${newEvent.end.getMinutes().toString().padStart(2, '0')}`;
                        setBookedScheduleInfo(`${dateStr} ${startStr}~${endStr} (${newEvent.participantName || selectedPlayers.join(", ")})`);
                        alert("다음 분석 일정이 예약되었습니다.");
                    } else {
                        alert("일정 예약에 실패했습니다.");
                    }
                    setIsScheduleModalOpen(false);
                }}
                initialCoachName={currentCoachName}
                initialParticipants={selectedPlayers}
                currentCoachName={currentCoachName}
                currentRole="coach"
                currentUserName={currentCoachName}
            />

            <InitialConsultationModal
                isOpen={isInitialConsultModalOpen}
                onClose={() => setIsInitialConsultModalOpen(false)}
                athleteName={selectedPlayers[selectedPlayers.length - 1] || ""}
                coachName={currentCoachName}
            />
        </div>
    );
}