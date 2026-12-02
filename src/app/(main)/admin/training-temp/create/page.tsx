"use client";

export const dynamic = "force-dynamic";

import React, { useState, useMemo, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, Calendar, Upload, Search, X, Layers, Image as ImageIcon, Map, Plus, Play, Square, FileText, Minus } from "lucide-react";
import { LinkedJournalCard } from "@/components/training-plan/LinkedJournalCard";
import { JournalHistoryModal } from "@/components/training-plan/JournalHistoryModal";

import { fetchJournalsByAthlete, Journal } from "@/lib/journal-sync";
import { CategoryTabs } from "@/components/ui/CategoryTabs";
import { FileUploadButton } from "@/components/ui/FileUploadButton";
import { TrainingType } from "@/components/training/TrainingCard";
import { cn } from "@/lib/utils";
import { DatePickerInput } from "@/components/ui/DatePickerInput";
import { AthleteSearch } from "@/components/ui/AthleteSearch";
import { TopicPickerSheet } from "@/components/ui/TopicPickerSheet";
import { ScorecardSelectionModal } from "@/components/training/ScorecardSelectionModal";
import { SwingKeyPreviewModal } from "@/components/training/SwingKeyPreviewModal";
import { fetchTrainingTemplates, TrainingTemplate } from "@/lib/training-template-sync";
import { saveTrainingRecord, fetchRecentTrainingsByPlayer, TrainingRecord } from "@/lib/training-sync";
import { createClient } from "@/lib/supabase/client";
import { formatLocalDate } from "@/lib/utils";

import { PageTitle, SectionTitle, LabelText } from "@/components/ui/Typography";

// Mock Data for demonstration
const mockPlayers = ["이수진", "최민준", "김지윤", "박도윤", "김민수", "이지원", "박현우", "정세민"];

const partOptions: { key: string; label: string }[] = [
    { key: "shot", label: "Shot" },
    { key: "pitch", label: "Pitch" },
    { key: "bunker", label: "Bunker" },
    { key: "approach", label: "Approach" },
    { key: "putt", label: "Putt" },
    { key: "physical", label: "Physical" },
    { key: "etc", label: "Etc" },
];

const trainingTypeOptions = [
    { key: "basic", label: "기본기" },
    { key: "prep", label: "예습" },
    { key: "review", label: "복습" },
    { key: "lesson_review", label: "스윙키" },
];

export default function CreateTrainingPage() {
    return (
        <Suspense fallback={<div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 flex items-center justify-center text-zinc-400">페이지 로딩 중...</div>}>
            <CreateTrainingContent />
        </Suspense>
    );
}

function CreateTrainingContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const [searchQuery, setSearchQuery] = useState("");
    const [selectedPlayers, setSelectedPlayers] = useState<string[]>([]);
    const [isPlayerDropdownOpen, setIsPlayerDropdownOpen] = useState(false);
    const [templateSearchQuery, setTemplateSearchQuery] = useState("");
    const [isTemplateDropdownOpen, setIsTemplateDropdownOpen] = useState(false);
    const templateDropdownRef = useRef<HTMLDivElement>(null);

    const [isSaving, setIsSaving] = useState(false);

    const [showSwingKeyPreview, setShowSwingKeyPreview] = useState(false);
    const [templateSettings, setTemplateSettings] = useState<any[]>([]);
    const [dbTemplates, setDbTemplates] = useState<TrainingTemplate[]>([]);
    const [recentTrainings, setRecentTrainings] = useState<TrainingRecord[]>([]);
    const [isLoadingRecent, setIsLoadingRecent] = useState(false);
    const [currentCoachName, setCurrentCoachName] = useState("코치");

    const [trainingDate, setTrainingDate] = useState(() => formatLocalDate());
    const [trainingTime, setTrainingTime] = useState("12:00");
    const [termStart, setTermStart] = useState(() => formatLocalDate());
    const [termEnd, setTermEnd] = useState(() => {
        const endDate = new Date();
        endDate.setDate(endDate.getDate() + 6);
        return formatLocalDate(endDate);
    });
    const [selectedPart, setSelectedPart] = useState<string>("shot");
    const [selectedTrainingType, setSelectedTrainingType] = useState<string>("basic");
    const [selectedTemplates, setSelectedTemplates] = useState<string[]>([]);
    const [trainingComment, setTrainingComment] = useState("");
    const [totalCount, setTotalCount] = useState(7);
    const [isDraftLoaded, setIsDraftLoaded] = useState(false);
    const [previewCurrentComment, setPreviewCurrentComment] = useState("");

    // Swing Key (lesson_review) states
    const [lessonComments, setLessonComments] = useState<string[]>([""]);
    const [commentIntervals, setCommentIntervals] = useState<(number | "")[]>([]);
    const [goalTime, setGoalTime] = useState<number | "">("");
    const [swingKeyInterval, setSwingKeyInterval] = useState<number | "">(25);

    // Scorecard Selection Modal
    const [showScoreModal, setShowScoreModal] = useState(false);
    const [scoreModalType, setScoreModalType] = useState<"prep" | "review">("prep");

    // Journal State
    const [allJournals, setAllJournals] = useState<Journal[]>([]);
    const [selectedJournalId, setSelectedJournalId] = useState<string | null>(null);
    const [isJournalHistoryModalOpen, setIsJournalHistoryModalOpen] = useState(false);
    const selectedJournal = useMemo(() => allJournals.find(j => j.id === selectedJournalId) || null, [allJournals, selectedJournalId]);

    const DRAFT_KEY = "gla_training_draft";

    // Restore draft on mount
    useEffect(() => {
        try {
            const draft = sessionStorage.getItem(DRAFT_KEY);
            if (draft) {
                const parsed = JSON.parse(draft);
                if (parsed.selectedPlayers) setSelectedPlayers(parsed.selectedPlayers);
                if (parsed.selectedPart) setSelectedPart(parsed.selectedPart);
                if (parsed.selectedTrainingType) setSelectedTrainingType(parsed.selectedTrainingType);
                if (parsed.selectedTemplates) setSelectedTemplates(parsed.selectedTemplates);
                if (parsed.templateSettings) setTemplateSettings(parsed.templateSettings);
                if (parsed.trainingDate) setTrainingDate(parsed.trainingDate);
                if (parsed.trainingTime) setTrainingTime(parsed.trainingTime);
                if (parsed.termStart) setTermStart(parsed.termStart);
                if (parsed.termEnd) setTermEnd(parsed.termEnd);
                if (parsed.trainingComment) setTrainingComment(parsed.trainingComment);
                if (parsed.totalCount) setTotalCount(parsed.totalCount);
            }
        } catch (e) {
            console.error("Failed to load draft:", e);
        } finally {
            setIsDraftLoaded(true);
        }
    }, []);

    // Save draft on change
    useEffect(() => {
        if (!isDraftLoaded) return;
        try {
            const draft = {
                selectedPlayers,
                selectedPart,
                selectedTrainingType,
                selectedTemplates,
                templateSettings,
                trainingDate,
                trainingTime,
                termStart,
                termEnd,
                trainingComment,
                totalCount
            };
            sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
        } catch (e) {
            console.error("Failed to save draft:", e);
        }
    }, [isDraftLoaded, selectedPlayers, selectedPart, selectedTrainingType, selectedTemplates, templateSettings, trainingDate, trainingTime, termStart, termEnd, trainingComment, totalCount]);

    // Initialize state from search params
    useEffect(() => {
        if (sessionStorage.getItem('openJournalHistoryModal') === 'true') {
            setIsJournalHistoryModalOpen(true);
            sessionStorage.removeItem('openJournalHistoryModal');
        }

        const loadTemplates = async () => {
            const data = await fetchTrainingTemplates();
            setDbTemplates(data);
        };
        loadTemplates();

        const playerParam = searchParams.get("player");
        const typeParam = searchParams.get("type");
        const dateParam = searchParams.get("date");
        const startParam = searchParams.get("start");

        const hasDraft = !!sessionStorage.getItem(DRAFT_KEY);

        if (!hasDraft) {
            if (playerParam) setSelectedPlayers([playerParam]);
            if (typeParam) setSelectedPart(typeParam);
            if (dateParam) setTrainingDate(dateParam);
            if (startParam) setTrainingTime(startParam);
        }

        // Fetch current user name
        const supabase = createClient();
        supabase.auth.getUser().then(async ({ data: { user } }) => {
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

                // RBAC Check
                if (dbUser && !['coach', 'admin', 'headquarter', 'super_admin', 'superadmin'].includes(dbUser.role)) {
                    alert("훈련 작성 권한이 없습니다.");
                    router.push("/admin/training-temp");
                }
            } else {
                router.push("/login");
            }
        });
    }, [searchParams, router]);

    // Fetch recent trainings when players change
    useEffect(() => {
        const loadRecent = async () => {
            if (selectedPlayers.length === 0) {
                setRecentTrainings([]);
                setAllJournals([]);
                setSelectedJournalId(null);
                return;
            }
            setIsLoadingRecent(true);
            try {
                // Show for the most recently added player (the last one)
                const lastPlayer = selectedPlayers[selectedPlayers.length - 1];
                const data = await fetchRecentTrainingsByPlayer(lastPlayer);
                setRecentTrainings(data);

                const journals = await fetchJournalsByAthlete(lastPlayer);
                setAllJournals(journals);
                if (journals.length > 0) {
                    setSelectedJournalId(journals[0].id);
                } else {
                    setSelectedJournalId(null);
                }
            } catch (err) {
                console.error("Failed to load recent trainings:", err);
            } finally {
                setIsLoadingRecent(false);
            }
        };
        loadRecent();
    }, [selectedPlayers]);

    // Filter templates based on search query
    const visibleTemplates = useMemo(() => {
        return dbTemplates.filter((t) =>
            (t.title.toLowerCase().includes(templateSearchQuery.toLowerCase()) ||
                (t.description && t.description.toLowerCase().includes(templateSearchQuery.toLowerCase()))) &&
            !selectedTemplates.includes(t.id)
        );
    }, [templateSearchQuery, dbTemplates, selectedTemplates]);

    // Handle clicks outside for dropdowns
    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (templateDropdownRef.current && !templateDropdownRef.current.contains(event.target as Node)) {
                setIsTemplateDropdownOpen(false);
            }
        }
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const handlePlayerAdd = (p: string) => {
        if (!selectedPlayers.includes(p)) {
            setSelectedPlayers([...selectedPlayers, p]);
        }
        setSearchQuery("");
        setIsPlayerDropdownOpen(false);
    };

    const handlePlayerRemove = (p: string) => {
        setSelectedPlayers(selectedPlayers.filter(name => name !== p));
    };

    const handleTemplateAdd = (id: string) => {
        if (selectedTemplates.includes(id)) return;
        const template = dbTemplates.find(t => t.id === id);
        if (!template) return;

        setSelectedTemplates(prev => [...prev, id]);
        setTemplateSettings(prev => [...prev, {
            id: template.id,
            title: template.title,
            description: template.description || "",
            purpose: template.purpose || "",
            goal: template.goal || ""
        }]);
        setTemplateSearchQuery("");
        setIsTemplateDropdownOpen(false);
    };

    const handleTemplateRemove = (id: string) => {
        setSelectedTemplates(prev => prev.filter(v => v !== id));
        setTemplateSettings(prev => prev.filter(s => s.id !== id));
    };

    const handleTemplateToggle = (id: string) => {
        if (selectedTemplates.includes(id)) {
            handleTemplateRemove(id);
        } else {
            handleTemplateAdd(id);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        if (selectedPlayers.length === 0) {
            alert("선수를 한 명 이상 선택해주세요.");
            return;
        }

        if (!selectedPart) {
            alert("파트를 선택해주세요.");
            return;
        }

        if (selectedTrainingType === "basic" && selectedTemplates.length === 0) {
            alert("훈련 컨텐츠를 하나 이상 선택해주세요.");
            return;
        }

        if (selectedTrainingType === "lesson_review" && lessonComments.every(c => c.trim() === "")) {
            alert("코멘트를 최소 1개 이상 입력해주세요.");
            return;
        }

        if (!termStart || !termEnd) {
            alert("훈련 기간을 입력해주세요.");
            return;
        }

        setIsSaving(true);
        try {
            const typeLabel = trainingTypeOptions.find(opt => opt.key === selectedTrainingType)?.label || "";

            for (const player of selectedPlayers) {
                if (selectedTrainingType === "lesson_review") {
                    const finalTitle = typeLabel ? `[${typeLabel}] 훈련` : "훈련";
                    
                    // Filter blank comments and properly align intervals
                    const validComments: string[] = [];
                    const validIntervals: number[] = [];
                    for (let i = 0; i < lessonComments.length; i++) {
                        if (lessonComments[i].trim() !== "") {
                            validComments.push(lessonComments[i]);
                            if (validComments.length > 1) {
                                validIntervals.push((commentIntervals[i - 1] as number) || 3);
                            }
                        }
                    }

                    const { error } = await saveTrainingRecord({
                        playerName: player,
                        category: "lesson_review",
                        title: finalTitle,
                        content: trainingComment,
                        date: trainingDate,
                        startTime: trainingTime,
                        training_start: termStart,
                        training_end: termEnd,
                        total_count: (goalTime as number) || 0,
                        type: "training_temp",
                        template_settings: [{
                            type: "lesson_review",
                            comments: validComments,
                            goalType: "time",
                            goalValue: (goalTime as number) || 0,
                            trainingMethod: "voice",
                            swingKeyInterval: (swingKeyInterval as number) || 25,
                            commentIntervals: validIntervals
                        }]
                    });
                    if (error) throw new Error(error);
                } else {
                    // Get combined content from selected templates
                    const combinedContent = selectedTemplates
                        .map(id => dbTemplates.find(t => t.id === id)?.title)
                        .filter(Boolean)
                        .join(", ");
                    const finalTitle = typeLabel ? `[${typeLabel}] ${combinedContent}` : combinedContent;

                    const { error } = await saveTrainingRecord({
                        playerName: player,
                        category: selectedPart,
                        title: finalTitle || "훈련 기록",
                        content: trainingComment,
                        date: trainingDate,
                        startTime: trainingTime,
                        training_start: termStart,
                        training_end: termEnd,
                        total_count: totalCount,
                        type: "training_temp",
                        template_settings: templateSettings
                    });
                    if (error) throw new Error(error);
                }
            }

            alert(`${selectedPlayers.length}명의 훈련이 등록되었습니다.`);
            sessionStorage.removeItem(DRAFT_KEY);
            router.push("/admin/training-temp");
            router.refresh();
        } catch (error: any) {
            console.error("Failed to save training:", error);
            alert("훈련 등록에 실패했습니다: " + error.message);
        } finally {
            setIsSaving(false);
        }
    };

    const handleScorecardSelect = async (scorecardId: string, playerName: string) => {
        if (!termStart || !termEnd || !selectedPart) {
            alert("파트와 훈련 기간을 먼저 입력해주세요.");
            setShowScoreModal(false);
            return;
        }

        setIsSaving(true);
        setShowScoreModal(false);
        try {
            const typeLabel = scoreModalType === "prep" ? "예습" : "복습";
            const finalTitle = `[${typeLabel}] 스코어 분석 훈련`;

            const { error } = await saveTrainingRecord({
                playerName: playerName,
                category: scoreModalType === "prep" ? "preview" : "review",
                title: finalTitle,
                content: trainingComment,
                date: trainingDate,
                startTime: trainingTime,
                training_start: termStart,
                training_end: termEnd,
                total_count: totalCount,
                type: "training_temp",
                template_settings: [{
                    type: scoreModalType === "prep" ? "prep_scorecard" : "review_scorecard",
                    scorecardId: scorecardId
                }]
            });
            if (error) throw new Error(error);

            alert(`${playerName} 선수의 ${typeLabel} 훈련이 등록되었습니다.`);
            sessionStorage.removeItem(DRAFT_KEY);
            router.push("/admin/training-temp");
            router.refresh();
        } catch (error: any) {
            console.error("Failed to save training:", error);
            alert("훈련 등록에 실패했습니다: " + error.message);
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 px-4 sm:px-8 py-6">
            <div className="max-w-3xl mx-auto">

                {/* ── Header ── */}
                <div className="flex items-center gap-3 mb-8">
                    <button
                        onClick={() => router.back()}
                        className="p-2 -ml-2 rounded-full hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-900 dark:text-zinc-50 transition-colors"
                    >
                        <ChevronLeft size={24} />
                    </button>
                    <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                        훈련 작성
                    </h1>
                </div>

                <form onSubmit={handleSubmit} className="space-y-8">

                    {/* ── 1. Basic Info ── */}
                    <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 rounded-2xl shadow-sm space-y-5">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                            {/* 1. Multi-Player Selection */}
                            <div className="space-y-4 md:col-span-2">
                                <label className="block text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                                    선수 선택 <span className="text-brand-red">*</span>
                                </label>
                                <AthleteSearch
                                    multi={true}
                                    selectedNames={selectedPlayers}
                                    onSelect={(name: string) => handlePlayerAdd(name)}
                                    onRemove={(name: string) => handlePlayerRemove(name)}
                                    placeholder="선수 이름을 검색하여 추가하세요..."
                                />
                            </div>

                            {/* 2. Part Selection */}
                            <div className="space-y-2 md:col-span-2">
                                <label className="block text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                                    파트 선택 <span className="text-brand-red">*</span>
                                </label>
                                <div className="flex flex-nowrap overflow-x-auto gap-2 pb-2 -mb-2 scrollbar-hide">
                                    {partOptions.map((opt) => (
                                        <button
                                            key={opt.key}
                                            type="button"
                                            onClick={() => setSelectedPart(opt.key)}
                                            className={cn(
                                                "whitespace-nowrap shrink-0 px-4 py-2.5 rounded-full text-sm font-medium transition-colors border",
                                                selectedPart === opt.key
                                                    ? "bg-brand-navy text-white border-brand-navy"
                                                    : "bg-transparent dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-brand-navy/50"
                                            )}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* 3. Training Type Selection */}
                            <div className="space-y-2 md:col-span-2">
                                <div className="flex items-center justify-between">
                                    <label className="block text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                                        훈련 유형 <span className="text-brand-red">*</span>
                                    </label>
                                    <button
                                        type="button"
                                        onClick={() => router.push("/course-info")}
                                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-xs font-bold text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
                                    >
                                        <Map size={14} className="text-brand-navy" />
                                        코스 정보 확인
                                    </button>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {trainingTypeOptions.map((opt) => (
                                        <button
                                            key={opt.key}
                                            type="button"
                                            onClick={() => {
                                                if (opt.key === "prep" || opt.key === "review") {
                                                    setScoreModalType(opt.key as "prep" | "review");
                                                    setShowScoreModal(true);
                                                    setSelectedTrainingType(opt.key);
                                                } else {
                                                    setSelectedTrainingType(opt.key);
                                                }
                                            }}
                                            className={cn(
                                                "px-4 py-2.5 rounded-xl text-sm font-medium transition-all border",
                                                selectedTrainingType === opt.key
                                                    ? "bg-brand-navy text-white border-brand-navy shadow-sm"
                                                    : "bg-transparent dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-brand-navy/30"
                                            )}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* 4. Date Selection */}
                            <div className="space-y-2 md:col-span-2">
                                <label className="block text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                                    훈련 일자 <span className="text-brand-red">*</span>
                                </label>
                                <div className="relative">
                                    <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={18} />
                                    <DatePickerInput
                                        value={trainingDate}
                                        onChange={(e) => {
                                            const newDate = e.target.value;
                                            setTrainingDate(newDate);
                                            if (!sessionStorage.getItem(DRAFT_KEY)) {
                                                setTermStart(newDate);
                                                const endDate = new Date(newDate);
                                                endDate.setDate(endDate.getDate() + 6);
                                                setTermEnd(formatLocalDate(endDate));
                                            } else {
                                                // If draft exists but user manually changes date
                                                setTermStart(newDate);
                                                const endDate = new Date(newDate);
                                                endDate.setDate(endDate.getDate() + 6);
                                                setTermEnd(formatLocalDate(endDate));
                                            }
                                        }}
                                        required
                                        className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-transparent dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-brand-navy/40 transition-all text-center"
                                    />
                                </div>
                            </div>
                        </div>
                    </section>



                    {/* ── 2. Training Content & Comment ── */}
                    <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 rounded-2xl shadow-sm space-y-6">

                        {selectedTrainingType === "lesson_review" ? (
                            <div className="space-y-8 pt-2">
                                {/* Lesson Comments */}
                                <div className="space-y-3">
                                    <label className="block text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                                        코멘트 설정 (최대 5개) <span className="text-brand-red">*</span>
                                    </label>
                                    <div className="space-y-2">
                                        {lessonComments.map((comment, index) => (
                                            <React.Fragment key={index}>
                                                <div className="flex items-start gap-2">
                                                    <div className="flex-1 flex flex-col">
                                                        <textarea
                                                            rows={1}
                                                            value={comment}
                                                            onChange={(e) => {
                                                                const newComments = [...lessonComments];
                                                                newComments[index] = e.target.value;
                                                                setLessonComments(newComments);
                                                            }}
                                                            placeholder={`코멘트 ${index + 1} 입력...`}
                                                            className="w-full p-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-transparent dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-brand-navy/40 transition-all resize-y"
                                                        />
                                                        {/* Interval Input between comments */}
                                                        {index < lessonComments.length - 1 && (
                                                            <div className="flex justify-center my-3 relative">
                                                                <div className="absolute inset-0 flex items-center justify-center">
                                                                    <div className="w-[2px] h-full bg-zinc-200 dark:bg-zinc-700"></div>
                                                                </div>
                                                        <div className="relative z-10 flex items-center gap-2 bg-white dark:bg-zinc-900 px-3 py-1 rounded-full border border-zinc-200 dark:border-zinc-700 shadow-sm">
                                                            <span className="text-[11px] font-bold text-zinc-500 uppercase">코멘트 간격</span>
                                                            <div className="flex items-center gap-1">
                                                                <button 
                                                                    type="button"
                                                                    onClick={() => {
                                                                        const newIntervals = [...commentIntervals];
                                                                        const current = (newIntervals[index] as number) || 3;
                                                                        newIntervals[index] = Math.max(1, current - 1);
                                                                        setCommentIntervals(newIntervals);
                                                                    }}
                                                                    className="w-5 h-5 flex items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                                                                >
                                                                    <Minus size={12} />
                                                                </button>
                                                                <div className="flex items-center">
                                                                    <input
                                                                        type="number"
                                                                        value={commentIntervals[index] ?? 3}
                                                                        onChange={(e) => {
                                                                            const newIntervals = [...commentIntervals];
                                                                            newIntervals[index] = e.target.value === "" ? "" : Math.max(1, parseInt(e.target.value));
                                                                            setCommentIntervals(newIntervals);
                                                                        }}
                                                                        className="w-6 text-center bg-transparent text-sm font-bold text-zinc-900 dark:text-zinc-100 focus:outline-none"
                                                                        min="1"
                                                                        placeholder="3"
                                                                    />
                                                                    <span className="text-[11px] text-zinc-500">초</span>
                                                                </div>
                                                                <button 
                                                                    type="button"
                                                                    onClick={() => {
                                                                        const newIntervals = [...commentIntervals];
                                                                        const current = (newIntervals[index] as number) || 3;
                                                                        newIntervals[index] = current + 1;
                                                                        setCommentIntervals(newIntervals);
                                                                    }}
                                                                    className="w-5 h-5 flex items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                                                                >
                                                                    <Plus size={12} />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                )}
                                                    </div>
                                                    {lessonComments.length > 1 && (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                const newComments = lessonComments.filter((_, i) => i !== index);
                                                                setLessonComments(newComments);
                                                                
                                                                const newIntervals = [...commentIntervals];
                                                                if (index > 0) {
                                                                    newIntervals.splice(index - 1, 1);
                                                                } else if (newIntervals.length > 0) {
                                                                    newIntervals.splice(0, 1);
                                                                }
                                                                setCommentIntervals(newIntervals);
                                                            }}
                                                            className="p-2.5 text-zinc-400 hover:text-brand-red transition-colors bg-zinc-50 dark:bg-zinc-800/50 rounded-xl border border-zinc-200 dark:border-zinc-700 mt-1"
                                                        >
                                                            <X size={16} />
                                                        </button>
                                                    )}
                                                </div>
                                            </React.Fragment>
                                        ))}
                                        {lessonComments.length < 5 ? (
                                            <div className="flex justify-between items-center mt-2">
                                                <button
                                                    type="button"
                                                    onClick={() => setShowSwingKeyPreview(true)}
                                                    className="flex items-center gap-1.5 text-xs font-bold text-zinc-600 dark:text-zinc-400 hover:text-brand-navy transition-colors px-3 py-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700"
                                                >
                                                    <Play size={14} fill="currentColor" /> 시뮬레이션 미리듣기
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setLessonComments([...lessonComments, ""]);
                                                        setCommentIntervals([...commentIntervals, 3]);
                                                    }}
                                                    className="flex items-center gap-1 text-xs font-bold text-brand-navy hover:text-brand-navy/80 transition-colors"
                                                >
                                                    <Plus size={14} /> 코멘트 추가
                                                </button>
                                            </div>
                                        ) : (
                                            <div className="flex justify-start items-center mt-2">
                                                <button
                                                    type="button"
                                                    onClick={() => setShowSwingKeyPreview(true)}
                                                    className="flex items-center gap-1.5 text-xs font-bold text-zinc-600 dark:text-zinc-400 hover:text-brand-navy transition-colors px-3 py-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700"
                                                >
                                                    <Play size={14} fill="currentColor" /> 시뮬레이션 미리듣기
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                    <p className="text-[11px] text-zinc-400">
                                        * 입력된 코멘트는 훈련 시 순차적으로 반복 재생됩니다.
                                    </p>
                                </div>

                                {/* Goal and Interval Settings */}
                                <div className="grid grid-cols-2 gap-6">
                                    <div className="space-y-3">
                                        <label className="block text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                                            훈련 목표 (시간) <span className="text-brand-red">*</span>
                                        </label>
                                        <div className="flex flex-col gap-2">
                                            <div className="flex items-center gap-2">
                                                <input
                                                    type="number"
                                                    value={goalTime}
                                                    onChange={(e) => setGoalTime(e.target.value === "" ? "" : parseInt(e.target.value))}
                                                    className="w-full px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-transparent dark:bg-zinc-800 text-sm text-center focus:outline-none focus:ring-2 focus:ring-brand-navy/40 transition-all font-bold"
                                                />
                                                <span className="text-sm text-zinc-500 whitespace-nowrap">분</span>
                                            </div>
                                            <p className="text-[11px] text-zinc-400">
                                                * 훈련을 진행할 총 시간입니다.
                                            </p>
                                        </div>
                                    </div>

                                    <div className="space-y-3">
                                        <label className="block text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                                            스윙키 간격 <span className="text-brand-red">*</span>
                                        </label>
                                        <div className="flex flex-col gap-2">
                                            <div className="flex items-center gap-2">
                                                <input
                                                    type="number"
                                                    value={swingKeyInterval}
                                                    onChange={(e) => setSwingKeyInterval(e.target.value === "" ? "" : parseInt(e.target.value))}
                                                    className="w-full px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-transparent dark:bg-zinc-800 text-sm text-center focus:outline-none focus:ring-2 focus:ring-brand-navy/40 transition-all font-bold"
                                                    min="1"
                                                />
                                                <span className="text-sm text-zinc-500 whitespace-nowrap">초</span>
                                            </div>
                                            <p className="text-[11px] text-zinc-400">
                                                * 코멘트 자동 반복 재생 간격입니다.
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ) : selectedTrainingType === "basic" && (
                            <>
                                {/* Training Content Selection */}
                                <div className="space-y-3 relative">
                                    <div className="flex items-center justify-between mb-1">
                                        <label className="block text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                                            훈련 컨텐츠 <span className="text-brand-red">*</span>
                                        </label>
                                        <div className="flex items-center gap-2">
                                            <TopicPickerSheet
                                                items={dbTemplates.map(t => ({ id: t.id, title: t.title, imageUrl: t.mediaUrl }))}
                                                selectedValues={selectedTemplates}
                                                onToggle={handleTemplateToggle}
                                                placeholder="훈련 컨텐츠 검색..."
                                                trigger={
                                                    <button
                                                        type="button"
                                                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-navy/5 text-brand-navy dark:bg-brand-navy/20 dark:text-brand-navy-light text-xs font-bold hover:bg-brand-navy/10 transition-colors border border-brand-navy/10"
                                                    >
                                                        <Layers size={14} />
                                                        훈련 컨텐츠 선택
                                                    </button>
                                                }
                                            />
                                            <Link
                                                href="/system/training-list"
                                                className="flex items-center gap-1 text-[11px] font-bold text-zinc-400 hover:text-brand-navy transition-colors"
                                            >
                                                <ImageIcon size={12} />
                                                관리
                                            </Link>
                                        </div>
                                    </div>

                                    {selectedTemplates.length > 0 && (
                                        <div className="flex flex-wrap gap-1.5 mb-2">
                                            {selectedTemplates.map((val, index) => {
                                                const template = dbTemplates.find(t => t.id === val);
                                                return (
                                                    <span key={`${val}-${index}`} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 text-xs font-medium border border-blue-200 dark:border-blue-800">
                                                        {template?.title || val}
                                                        <button
                                                            type="button"
                                                            onClick={() => handleTemplateRemove(val)}
                                                            className="hover:text-blue-600 dark:hover:text-blue-100 transition-colors"
                                                        >
                                                            <X size={12} />
                                                        </button>
                                                    </span>
                                                );
                                            })}
                                        </div>
                                    )}

                                    <div className="relative" ref={templateDropdownRef}>
                                        <div className="relative">
                                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={16} />
                                            <input
                                                type="text"
                                                value={templateSearchQuery}
                                                onChange={(e) => {
                                                    setTemplateSearchQuery(e.target.value);
                                                    setIsTemplateDropdownOpen(e.target.value.trim().length > 0);
                                                }}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter') {
                                                        e.preventDefault();
                                                        if (visibleTemplates.length > 0) {
                                                            handleTemplateAdd(visibleTemplates[0].id);
                                                            setTemplateSearchQuery("");
                                                            setIsTemplateDropdownOpen(false);
                                                        }
                                                    }
                                                }}
                                                placeholder="훈련 컨텐츠명을 입력하여 검색하세요..."
                                                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-transparent dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-brand-navy/40 transition-all"
                                            />
                                        </div>

                                        {isTemplateDropdownOpen && templateSearchQuery.trim().length > 0 && visibleTemplates.length > 0 && (
                                            <div className="absolute z-50 w-full mt-1 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-xl overflow-hidden max-h-60 overflow-y-auto animate-in fade-in slide-in-from-top-2 duration-200">
                                                {visibleTemplates.map((template) => (
                                                    <button
                                                        key={template.id}
                                                        type="button"
                                                        onClick={() => handleTemplateAdd(template.id)}
                                                        className="w-full px-4 py-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors border-b border-zinc-100 dark:border-zinc-800 last:border-none"
                                                    >
                                                        <div className="flex-1 min-0">
                                                            <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">{template.title}</div>
                                                            <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate uppercase">{template.categoryId}</div>
                                                        </div>
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Training Period Selection */}
                                <div className="space-y-4 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                                    <label className="block text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                                        훈련 기간 {termStart && termEnd && (
                                            <span className="text-brand-navy dark:text-brand-navy-light ml-1 underline underline-offset-4 decoration-2">
                                                ({Math.ceil((new Date(termEnd).getTime() - new Date(termStart).getTime()) / (1000 * 60 * 60 * 24)) + 1}일)
                                            </span>
                                        )} <span className="text-brand-red">*</span>
                                    </label>
                                    <div className="flex items-center gap-4">
                                        <div className="flex-1 relative">
                                            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={16} />
                                            <DatePickerInput
                                                value={termStart}
                                                onChange={(e) => setTermStart(e.target.value)}
                                                placeholder="시작일"
                                                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-transparent dark:bg-zinc-800 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-brand-navy/40 transition-all text-center"
                                            />
                                        </div>
                                        <span className="text-zinc-400 text-sm">~</span>
                                        <div className="flex-1 relative">
                                            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={16} />
                                            <DatePickerInput
                                                value={termEnd}
                                                onChange={(e) => setTermEnd(e.target.value)}
                                                placeholder="종료일"
                                                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-transparent dark:bg-zinc-800 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-brand-navy/40 transition-all text-center"
                                            />
                                        </div>
                                    </div>
                                    <p className="text-[11px] text-zinc-400">
                                        * 선택 사항입니다. 특정 기간 동안 진행되는 훈련인 경우 지정해주세요.
                                    </p>
                                </div>

                                {/* Total Training Count Selection */}
                                <div className="space-y-4 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                                    <label className="block text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                                        훈련 총 횟수 <span className="text-brand-red">*</span>
                                    </label>
                                    <div className="flex items-center gap-3">
                                        <input
                                            type="number"
                                            value={totalCount}
                                            onChange={(e) => setTotalCount(parseInt(e.target.value) || 0)}
                                            className="w-24 px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-transparent dark:bg-zinc-800 text-sm text-center focus:outline-none focus:ring-2 focus:ring-brand-navy/40 transition-all text-zinc-900 dark:text-zinc-100 font-bold"
                                        />
                                        <span className="text-sm text-zinc-500">회</span>
                                    </div>
                                    <p className="text-[11px] text-zinc-400">
                                        * 훈련 진행률을 계산하는 기준이 됩니다. (기본값: 7회)
                                    </p>
                                </div>

                                {/* Selected Template Details */}
                                {templateSettings.length > 0 && (
                                    <div className="space-y-6 pt-6 border-t border-zinc-100 dark:border-zinc-800">
                                        <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                                            <Layers size={16} className="text-blue-500" />
                                            선택된 훈련 컨텐츠 상세 설정
                                        </h3>

                                        <div className="space-y-4">
                                            {templateSettings.map((setting) => (
                                                <div key={setting.id} className="bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-700 rounded-2xl p-4 space-y-4 relative overflow-hidden">
                                                    <div className="absolute top-0 left-0 w-1 h-full bg-blue-500" />
                                                    <div className="flex items-center justify-between">
                                                        <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{setting.title}</h4>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleTemplateRemove(setting.id)}
                                                            className="text-zinc-400 hover:text-brand-red transition-colors"
                                                        >
                                                            <X size={16} />
                                                        </button>
                                                    </div>

                                                    <div className="grid grid-cols-1 gap-4 text-xs">
                                                        <div className="space-y-1">
                                                            <span className="font-bold text-zinc-400 uppercase tracking-tight">훈련 방법</span>
                                                            <p className="text-zinc-700 dark:text-zinc-300 leading-relaxed bg-white dark:bg-zinc-900/50 p-3 rounded-lg border border-zinc-100 dark:border-zinc-800">
                                                                {setting.description || "설명 없음"}
                                                            </p>
                                                        </div>
                                                        <div className="space-y-1">
                                                            <span className="font-bold text-zinc-400 uppercase tracking-tight">훈련 목적</span>
                                                            <p className="text-zinc-700 dark:text-zinc-300 leading-relaxed bg-white dark:bg-zinc-900/50 p-3 rounded-lg border border-zinc-100 dark:border-zinc-800">
                                                                {setting.purpose || "목적 없음"}
                                                            </p>
                                                        </div>
                                                        <div className="space-y-2">
                                                            <label className="block font-bold text-blue-500 dark:text-blue-400 uppercase tracking-tight">
                                                                훈련 목표 (변경 가능)
                                                            </label>
                                                            <textarea
                                                                value={setting.goal}
                                                                onChange={(e) => {
                                                                    const newVal = e.target.value;
                                                                    setTemplateSettings(prev => prev.map(s => s.id === setting.id ? { ...s, goal: newVal } : s));
                                                                }}
                                                                placeholder="훈련 목표를 입력하세요..."
                                                                className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:ring-2 focus:ring-brand-navy/40 transition-all min-h-[60px] resize-none"
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </>
                        )}

                        {/* Training Comment */}
                        <div className="space-y-2">
                            <label className="block text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                                훈련 코멘트
                            </label>
                            <textarea
                                rows={4}
                                value={trainingComment}
                                onChange={(e) => setTrainingComment(e.target.value)}
                                placeholder="코치님의 코멘트를 자유롭게 입력해주세요..."
                                className="w-full p-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-transparent dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-brand-navy/40 transition-all resize-y"
                            />
                        </div>

                        {/* File Attachment */}
                        <div className="space-y-2">
                            <label className="block text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                                첨부파일
                            </label>
                            <div className="flex items-center gap-4">
                                <label className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-transparent dark:bg-zinc-800 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer transition-colors">
                                    <Upload size={16} className="text-zinc-500" />
                                    파일 선택
                                    <input type="file" className="hidden" />
                                </label>
                                <span className="text-xs text-zinc-400">선택된 파일 없음</span>
                            </div>
                        </div>
                    </section>

                    {/* ── 3. Footers / Actions ── */}
                    <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
                        <button
                            type="button"
                            onClick={() => router.back()}
                            className="px-5 py-2.5 rounded-xl text-sm font-semibold text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                        >
                            취소
                        </button>
                        <button
                            type="submit"
                            disabled={isSaving}
                            className={cn(
                                "bg-brand-red hover:bg-brand-red-dark text-white px-6 py-2.5 rounded-xl text-sm font-semibold transition-colors shadow-sm",
                                isSaving && "opacity-50 cursor-not-allowed"
                            )}
                        >
                            {isSaving ? "등록 중..." : "훈련 등록"}
                        </button>
                    </div>

                    {/* ── Journal History Modal ── */}
                    <JournalHistoryModal
                        isOpen={isJournalHistoryModalOpen}
                        onClose={() => setIsJournalHistoryModalOpen(false)}
                        allJournals={allJournals}
                        onSelectJournal={(journalId) => {
                            setSelectedJournalId(journalId);
                            setIsJournalHistoryModalOpen(false);
                        }}
                        connectedJournalId={selectedJournalId}
                    />
                </form>

                <ScorecardSelectionModal
                    isOpen={showScoreModal}
                    onClose={() => setShowScoreModal(false)}
                    players={selectedPlayers}
                    onSelect={handleScorecardSelect}
                    title={scoreModalType === "prep" ? "예습 스코어 선택" : "복습 스코어 선택"}
                />

                <SwingKeyPreviewModal
                    isOpen={showSwingKeyPreview}
                    onClose={() => setShowSwingKeyPreview(false)}
                    comments={lessonComments}
                    commentIntervals={commentIntervals}
                    swingKeyInterval={Number(swingKeyInterval) || 25}
                />
            </div>
        </div>
    );
}