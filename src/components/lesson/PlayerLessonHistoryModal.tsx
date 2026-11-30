"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { X, Search, ChevronDown, ChevronUp, Target, User, UserCheck, Activity } from "lucide-react";
import { cn } from "@/lib/utils";
import { AthleteSearch } from "@/components/ui/AthleteSearch";

// Imports for the 4 cards and modals
import { LinkedPlanCard } from "@/components/training-plan/LinkedPlanCard";
import { LinkedJournalCard } from "@/components/training-plan/LinkedJournalCard";
import { LinkedScoreCard } from "@/components/lesson/LinkedScoreCard";
import { LinkedLessonCard } from "@/components/training-plan/LinkedLessonCard";

import { PlanHistoryModal } from "@/components/training-plan/PlanHistoryModal";
import { JournalHistoryModal } from "@/components/training-plan/JournalHistoryModal";
import { LessonHistoryModal } from "@/components/lesson/LessonHistoryModal";
import ReferenceDataModal from "@/components/lesson/ReferenceDataModal";

// Data fetching functions
import { fetchPlansByAthlete, Plan } from "@/lib/plan-sync";
import { fetchJournalsByAthlete, Journal } from "@/lib/journal-sync";
import { fetchLatestScoreByPlayer, ScoreData } from "@/lib/score-sync";
import { fetchRecentLessonsByPlayer, fetchAllLessonsByPlayer, LessonRecord } from "@/lib/lesson-sync";

const partOptions = [
    { key: "all", label: "ALL" },
    { key: "shot", label: "Shot" },
    { key: "pitch", label: "Pitch" },
    { key: "bunker", label: "Bunker" },
    { key: "approach", label: "Approach" },
    { key: "putt", label: "Putt" },
    { key: "physical", label: "Physical" },
    { key: "field", label: "Field" },
    { key: "etc", label: "Etc" },
];

const analysisPartOptions = [
    { key: "all", label: "ALL" },
    { key: "shot", label: "Shot" },
    { key: "approach", label: "Approach" },
    { key: "putt", label: "Putt" },
];

const ANALYSIS_PART_TABS: { key: "shot" | "approach" | "putt"; label: string }[] = [
    { key: "shot", label: "Shot" },
    { key: "approach", label: "Approach" },
    { key: "putt", label: "Putt" },
];

function parseAnalysisSections(raw: string) {
    let text = String(raw || "");
    const memoIdx = text.indexOf("[메모]");
    if (memoIdx !== -1) text = text.substring(0, memoIdx).trim();

    let trainer = "";
    const trainerIdx = text.indexOf("[분석 내용 - 트레이너]");
    if (trainerIdx !== -1) {
        trainer = text.substring(trainerIdx + "[분석 내용 - 트레이너]".length).trim();
        text = text.substring(0, trainerIdx).trim();
    }

    let coach = "";
    const coachIdx = text.indexOf("[분석 내용 - 코치]");
    if (coachIdx !== -1) {
        coach = text.substring(coachIdx + "[분석 내용 - 코치]".length).trim();
        text = text.substring(0, coachIdx).trim();
    }

    let goal = "";
    let player = text;
    const goalIdx = player.indexOf("[목표 설정]");
    if (goalIdx !== -1) {
        const playerIdx = player.indexOf("[분석 내용 - 선수]");
        if (playerIdx !== -1) {
            goal = player.substring(goalIdx + "[목표 설정]".length, playerIdx).trim();
            player = player.substring(playerIdx + "[분석 내용 - 선수]".length).trim();
        } else {
            goal = player.substring(goalIdx + "[목표 설정]".length).trim();
            player = "";
        }
    } else {
        const playerIdx = player.indexOf("[분석 내용 - 선수]");
        if (playerIdx !== -1) {
            player = player.substring(playerIdx + "[분석 내용 - 선수]".length).trim();
        }
    }

    const afterIdx = player.indexOf("[교정 후]");
    if (afterIdx !== -1) {
        player = player.substring(0, afterIdx).trim();
    }

    return { goal, player, coach, trainer };
}

function formatShortAnalysisDate(raw?: string | null): string {
    if (!raw) return "";
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return String(raw).slice(5, 10).replace("-", ".");
    const kst = new Date(d.toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
    return `${String(kst.getMonth() + 1).padStart(2, "0")}.${String(kst.getDate()).padStart(2, "0")}`;
}

interface PlayerLessonHistoryModalProps {
    isOpen: boolean;
    onClose: () => void;
    allAthletes: string[];
    mode?: "lesson" | "analysis";
}

export function PlayerLessonHistoryModal({ isOpen, onClose, allAthletes, mode = "lesson" }: PlayerLessonHistoryModalProps) {
    const router = useRouter();
    const [searchQuery, setSearchQuery] = useState("");
    const [registeredPlayers, setRegisteredPlayers] = useState<string[]>(() => {
        if (typeof window !== 'undefined') {
            const saved = sessionStorage.getItem('playerLessonHistoryModal_registeredPlayers');
            if (saved) return JSON.parse(saved);
        }
        return [];
    });
    const [activePlayer, setActivePlayer] = useState<string | null>(() => {
        if (typeof window !== 'undefined') {
            return sessionStorage.getItem('playerLessonHistoryModal_activePlayer') || null;
        }
        return null;
    });

    // Data States
    const [recentPlan, setRecentPlan] = useState<Plan | null>(null);
    const [allPlans, setAllPlans] = useState<Plan[]>([]);
    const [recentJournal, setRecentJournal] = useState<Journal | null>(null);
    const [allJournals, setAllJournals] = useState<Journal[]>([]);
    const [recentScore, setRecentScore] = useState<ScoreData | null>(null);
    const [recentLessons, setRecentLessons] = useState<LessonRecord[]>([]);
    const [allLessons, setAllLessons] = useState<LessonRecord[]>([]);
    const [isLoading, setIsLoading] = useState(false);

    // Modal States
    const [isPlanModalOpen, setIsPlanModalOpen] = useState(false);
    const [isJournalHistoryModalOpen, setIsJournalHistoryModalOpen] = useState(false);
    const [isReferenceModalOpen, setIsReferenceModalOpen] = useState(false);
    const [isLessonHistoryModalOpen, setIsLessonHistoryModalOpen] = useState(false);

    // Filter/Search States for Modals
    const [historySelectedPart, setHistorySelectedPart] = useState("all");
    const [historySearchQuery, setHistorySearchQuery] = useState("");
    const [historyDisplayLimit, setHistoryDisplayLimit] = useState(10);
    const [selectedJournalId, setSelectedJournalId] = useState<string | null>(null);
    const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
    const [connectedLessonId, setConnectedLessonId] = useState<string | null>(null);
    const [selectedAnalysisPart, setSelectedAnalysisPart] = useState<"shot" | "approach" | "putt">("shot");
    const [expandedBoxes, setExpandedBoxes] = useState<Record<"goal" | "player" | "coach" | "trainer", boolean>>({
        goal: false,
        player: false,
        coach: false,
        trainer: false,
    });

    useEffect(() => {
        sessionStorage.setItem('playerLessonHistoryModal_registeredPlayers', JSON.stringify(registeredPlayers));
    }, [registeredPlayers]);

    useEffect(() => {
        if (activePlayer) {
            sessionStorage.setItem('playerLessonHistoryModal_activePlayer', activePlayer);
        } else {
            sessionStorage.removeItem('playerLessonHistoryModal_activePlayer');
        }
    }, [activePlayer]);

    // Fetch all 4 sets of data when activePlayer changes
    useEffect(() => {
        setExpandedBoxes({ goal: false, player: false, coach: false, trainer: false });
        if (isOpen && activePlayer) {
            setIsLoading(true);
            const loadData = async () => {
                try {
                    const recordType = mode === "analysis" ? "analysis" : "lesson";
                    const [plans, journals, score, lessons, allL] = await Promise.all([
                        fetchPlansByAthlete(activePlayer),
                        fetchJournalsByAthlete(activePlayer),
                        fetchLatestScoreByPlayer(activePlayer, undefined, mode === "analysis"),
                        fetchRecentLessonsByPlayer(activePlayer, undefined, recordType),
                        fetchAllLessonsByPlayer(activePlayer, undefined, 20, recordType)
                    ]);
                    
                    setAllPlans(plans);
                    setRecentPlan(plans.length > 0 ? plans[0] : null);
                    
                    setAllJournals(journals);
                    setRecentJournal(journals.length > 0 ? journals[0] : null);
                    
                    setRecentScore(score);
                    
                    setRecentLessons(lessons);
                    setAllLessons(allL);

                    if (mode === "analysis") {
                        const latestPartItem = (allL || []).find((a: any) =>
                            ["shot", "approach", "putt"].includes(String(a.category || "").toLowerCase())
                        );
                        const latestPart = String(latestPartItem?.category || "").toLowerCase();
                        if (latestPart === "shot" || latestPart === "approach" || latestPart === "putt") {
                            setSelectedAnalysisPart(latestPart);
                        } else {
                            setSelectedAnalysisPart("shot");
                        }
                    }
                } catch (error) {
                    console.error("Error fetching player data:", error);
                } finally {
                    setIsLoading(false);
                }
            };
            loadData();
        } else {
            // Reset state
            setRecentPlan(null);
            setAllPlans([]);
            setRecentJournal(null);
            setAllJournals([]);
            setRecentScore(null);
            setRecentLessons([]);
            setAllLessons([]);
        }
    }, [activePlayer, isOpen, mode]);

    const handleAddPlayer = (playerName: string) => {
        if (!playerName.trim()) return;
        const name = playerName.trim();
        const exactMatch = allAthletes.find(a => a.toLowerCase() === name.toLowerCase());
        const finalName = exactMatch || name;

        if (!registeredPlayers.includes(finalName)) {
            const newPlayers = [finalName, ...registeredPlayers];
            setRegisteredPlayers(newPlayers);
            setActivePlayer(finalName);
        } else {
            setActivePlayer(finalName);
        }
        setSearchQuery("");
    };

    const removePlayer = (playerName: string) => {
        const newPlayers = registeredPlayers.filter(p => p !== playerName);
        setRegisteredPlayers(newPlayers);
        if (activePlayer === playerName) {
            setActivePlayer(newPlayers.length > 0 ? newPlayers[0] : null);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-xl w-full max-w-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden flex flex-col" style={{ height: '85vh' }}>
                <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-col gap-3 bg-zinc-50 dark:bg-zinc-900/50 shrink-0">
                    <div className="flex justify-between items-center w-full gap-2">
                        <div className="flex overflow-x-auto whitespace-nowrap gap-3 pb-1 pt-1 px-1 scrollbar-hide flex-1">
                            {registeredPlayers.length === 0 ? (
                                <span className="text-[15px] font-bold text-zinc-800 dark:text-zinc-100 tracking-tight pl-1">
                                    선수 이름을 검색해 추가해주세요.
                                </span>
                            ) : (
                                registeredPlayers.map(player => (
                                    <div
                                        key={player}
                                        className={cn(
                                            "relative flex items-center justify-center px-4 py-1.5 rounded-xl text-[13px] font-bold cursor-pointer transition-colors border shrink-0",
                                            activePlayer === player
                                                ? "bg-brand-navy text-white border-brand-navy dark:border-brand-navy-light shadow-sm"
                                                : "bg-white text-zinc-600 border-zinc-200 hover:border-zinc-300 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-300"
                                        )}
                                        onClick={() => setActivePlayer(player)}
                                    >
                                        <span>{player}</span>
                                        <button
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                removePlayer(player);
                                            }}
                                            className={cn(
                                                "absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full flex items-center justify-center shadow-sm border transition-all z-10",
                                                activePlayer === player
                                                    ? "bg-white text-brand-navy border-zinc-200 hover:bg-zinc-50"
                                                    : "bg-white text-zinc-500 border-zinc-200 hover:bg-zinc-100 dark:bg-zinc-700 dark:border-zinc-600 dark:text-zinc-300"
                                            )}
                                        >
                                            <X size={10} strokeWidth={3} />
                                        </button>
                                    </div>
                                ))
                            )}
                        </div>
                        <button onClick={() => {
                            setRegisteredPlayers([]);
                            setActivePlayer(null);
                            if (typeof window !== 'undefined') {
                                sessionStorage.removeItem('playerLessonHistoryModal_registeredPlayers');
                                sessionStorage.removeItem('playerLessonHistoryModal_activePlayer');
                                sessionStorage.removeItem('openPlayerLessonHistoryModal');
                            }
                            onClose();
                        }} className="p-1.5 text-zinc-400 hover:text-zinc-900 bg-white dark:bg-zinc-800 rounded-lg border border-zinc-200 dark:border-zinc-700 shrink-0 shadow-sm">
                            <X size={20} />
                        </button>
                    </div>

                    <div className="relative w-full z-10">
                        <AthleteSearch
                            onSelect={(name) => handleAddPlayer(name)}
                            selectedNames={[]}
                            showChips={false}
                            placeholder="선수 이름 검색 후 Enter..."
                            inputClassName="bg-white dark:bg-zinc-950 rounded-xl"
                            multi={true}
                        />
                    </div>
                </div>

                <div className="p-4 space-y-5 overflow-y-auto flex-1 bg-zinc-50/50 dark:bg-zinc-900 min-h-[300px]">
                    {!activePlayer ? (
                        <div className="py-12 text-center text-zinc-500 text-sm">
                            여러명의 선수를 선택해서 최근 정보를 확인하세요
                        </div>
                    ) : isLoading ? (
                        <div className="py-12 text-center text-zinc-500 text-sm">
                            {activePlayer} 선수의 데이터를 불러오는 중...
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {/* 분석 모드일 때 최상단: 최근 분석 내용 (Shot / Approach / Putt + 4개 접이식 박스) */}
                            {mode === "analysis" && (() => {
                                const selectedAnalysis = allLessons.find(
                                    (l) => l.category?.toLowerCase() === selectedAnalysisPart
                                ) || null;
                                const parsed = selectedAnalysis
                                    ? parseAnalysisSections((selectedAnalysis as any).content || selectedAnalysis.comment || "")
                                    : null;
                                const dateLabel = selectedAnalysis ? formatShortAnalysisDate(selectedAnalysis.created_at || selectedAnalysis.date) : "";
                                const analysisBoxes: {
                                    key: "goal" | "player" | "coach" | "trainer";
                                    label: string;
                                    content: string;
                                    emptyMsg: string;
                                    icon: React.ReactNode;
                                    iconBg: string;
                                }[] = parsed
                                    ? [
                                          {
                                              key: "goal",
                                              label: "목표",
                                              content: parsed.goal,
                                              emptyMsg: "설정된 목표가 없습니다.",
                                              icon: <Target size={14} />,
                                              iconBg: "bg-orange-50 dark:bg-orange-950/40 text-orange-500",
                                          },
                                          {
                                              key: "player",
                                              label: "분석 내용 - 선수",
                                              content: parsed.player,
                                              emptyMsg: "작성된 선수 내용이 없습니다.",
                                              icon: <User size={14} />,
                                              iconBg: "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600",
                                          },
                                          {
                                              key: "coach",
                                              label: "분석 내용 - 코치",
                                              content: parsed.coach,
                                              emptyMsg: "작성된 코치 내용이 없습니다.",
                                              icon: <UserCheck size={14} />,
                                              iconBg: "bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600",
                                          },
                                          {
                                              key: "trainer",
                                              label: "분석 내용 - 트레이너",
                                              content: parsed.trainer,
                                              emptyMsg: "작성된 트레이너 내용이 없습니다.",
                                              icon: <Activity size={14} />,
                                              iconBg: "bg-amber-50 dark:bg-amber-950/40 text-amber-600",
                                          },
                                      ]
                                    : [];

                                return (
                                    <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 rounded-2xl shadow-sm space-y-3">
                                        <div className="flex items-center justify-between">
                                            <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                                                📈 최근 분석 내용
                                            </h3>
                                            <button
                                                type="button"
                                                onClick={() => setIsLessonHistoryModalOpen(true)}
                                                className="text-xs font-bold text-zinc-500 hover:text-brand-navy flex items-center gap-1 transition-colors cursor-pointer"
                                            >
                                                더보기 {'>'}
                                            </button>
                                        </div>

                                        {/* Shot / Approach / Putt 단일 선택 */}
                                        <div className="flex items-center gap-1.5">
                                            {ANALYSIS_PART_TABS.map((tab) => {
                                                const active = selectedAnalysisPart === tab.key;
                                                return (
                                                    <button
                                                        key={tab.key}
                                                        type="button"
                                                        onClick={() => {
                                                            setSelectedAnalysisPart(tab.key);
                                                            setExpandedBoxes({ goal: false, player: false, coach: false, trainer: false });
                                                        }}
                                                        className={cn(
                                                            "px-3 py-1 rounded-full text-xs font-bold border transition-colors cursor-pointer",
                                                            active
                                                                ? "bg-brand-navy text-white border-brand-navy shadow-xs"
                                                                : "bg-zinc-50 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700"
                                                        )}
                                                    >
                                                        {tab.label}
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        {selectedAnalysis ? (
                                            <div className="space-y-2">
                                                {analysisBoxes.map((box) => {
                                                    const isExpanded = expandedBoxes[box.key];
                                                    return (
                                                        <div
                                                            key={box.key}
                                                            className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 bg-zinc-50/50 dark:bg-zinc-900/50"
                                                        >
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    setExpandedBoxes((prev) => ({
                                                                        ...prev,
                                                                        [box.key]: !prev[box.key],
                                                                    }))
                                                                }
                                                                className="w-full flex items-center justify-between gap-2 cursor-pointer group"
                                                            >
                                                                <div className="flex items-center gap-2 min-w-0">
                                                                    <div className={cn("w-6 h-6 rounded-full flex items-center justify-center shrink-0", box.iconBg)}>
                                                                        {box.icon}
                                                                    </div>
                                                                    <span className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-50 truncate">
                                                                        {box.label} {dateLabel && `(${dateLabel})`}
                                                                    </span>
                                                                </div>
                                                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500 group-hover:text-brand-navy dark:text-zinc-400 shrink-0">
                                                                    {isExpanded ? (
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
                                                            {isExpanded && (
                                                                <p
                                                                    onClick={() => {
                                                                        sessionStorage.setItem('openPlayerLessonHistoryModal', 'true');
                                                                        router.push(`/analysis/${selectedAnalysis.id}`);
                                                                    }}
                                                                    className="mt-2.5 pt-2.5 border-t border-zinc-200/70 dark:border-zinc-800 text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line cursor-pointer hover:opacity-80"
                                                                >
                                                                    {box.content || box.emptyMsg}
                                                                </p>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        ) : (
                                            <div className="py-6 text-center text-xs text-zinc-400 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-xl">
                                                선택된 파트의 분석 내용이 없습니다.
                                            </div>
                                        )}
                                    </section>
                                );
                            })()}

                            {/* 1. 훈련 계획 */}
                            <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 rounded-2xl shadow-sm">
                                <div className="flex items-center justify-between mb-2">
                                    <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                                        🗓️ 훈련 계획
                                    </h3>
                                    <button
                                        type="button"
                                        onClick={() => setIsPlanModalOpen(true)}
                                        className="text-xs font-bold text-zinc-500 hover:text-brand-navy flex items-center gap-1 transition-colors"
                                    >
                                        더보기 {'>'}
                                    </button>
                                </div>
                                <div 
                                    className={cn("transition-all rounded-2xl relative", recentPlan && "cursor-pointer group hover:ring-2 hover:ring-brand-navy/30")}
                                    onClick={() => {
                                        if (recentPlan) {
                                            sessionStorage.setItem('openPlayerLessonHistoryModal', 'true');
                                            router.push(recentPlan.type === 'field' ? `/scores/field-notes/${recentPlan.id}` : `/admin/training-plan/${recentPlan.id}`);
                                        }
                                    }}
                                >
                                    <LinkedPlanCard 
                                        plan={recentPlan} 
                                        readOnly={true} 
                                    />
                                </div>
                            </section>

                            {/* 2. 훈련 일지 */}
                            <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 rounded-2xl shadow-sm">
                                <div className="flex items-center justify-between mb-2">
                                    <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                                        📝 훈련 일지
                                    </h3>
                                    <button
                                        type="button"
                                        onClick={() => setIsJournalHistoryModalOpen(true)}
                                        className="text-xs font-bold text-zinc-500 hover:text-brand-navy flex items-center gap-1 transition-colors"
                                    >
                                        더보기 {'>'}
                                    </button>
                                </div>
                                <div 
                                    className={cn("transition-all rounded-2xl relative", recentJournal && "cursor-pointer group hover:ring-2 hover:ring-brand-navy/30")}
                                    onClick={() => {
                                        if (recentJournal) {
                                            sessionStorage.setItem('openPlayerLessonHistoryModal', 'true');
                                            router.push(recentJournal.type === 'field' ? `/scores/field-notes/${recentJournal.id}` : `/admin/training-journal/${recentJournal.id}`);
                                        }
                                    }}
                                >
                                    <LinkedJournalCard 
                                        journal={recentJournal} 
                                        readOnly={true} 
                                    />
                                </div>
                            </section>

                            {/* 3. 최근 라운드 정보 */}
                            <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 rounded-2xl shadow-sm">
                                <div className="flex items-center justify-between mb-2">
                                    <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                                        ⛳ 최근 라운드 정보
                                    </h3>
                                    <button
                                        type="button"
                                        onClick={() => setIsReferenceModalOpen(true)}
                                        className="text-xs font-bold text-zinc-500 hover:text-brand-navy flex items-center gap-1 transition-colors"
                                    >
                                        더보기 {'>'}
                                    </button>
                                </div>
                                <LinkedScoreCard 
                                    recentScore={recentScore} 
                                />
                            </section>

                            {/* 4. 레슨 히스토리 (레슨 모드 전용) */}
                            {mode !== "analysis" && (
                            <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 rounded-2xl shadow-sm">
                                <div className="flex items-center justify-between mb-2">
                                    <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                                        🏌️‍♂️ 레슨 히스토리
                                    </h3>
                                    <button
                                        type="button"
                                        onClick={() => setIsLessonHistoryModalOpen(true)}
                                        className="text-xs font-bold text-zinc-500 hover:text-brand-navy flex items-center gap-1 transition-colors"
                                    >
                                        더보기 {'>'}
                                    </button>
                                </div>
                                <div 
                                    className={cn("transition-all rounded-2xl relative", recentLessons[0] && "cursor-pointer group hover:ring-2 hover:ring-brand-navy/30")}
                                    onClick={() => {
                                        if (recentLessons[0]) {
                                            sessionStorage.setItem('openPlayerLessonHistoryModal', 'true');
                                            router.push(`/lessons/${recentLessons[0].id}`);
                                        }
                                    }}
                                >
                                    <LinkedLessonCard
                                        part={"all"}
                                        lesson={recentLessons[0] || null}
                                        readOnly={true}
                                    />
                                </div>
                            </section>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* Modals */}
            <PlanHistoryModal
                isOpen={isPlanModalOpen}
                onClose={() => setIsPlanModalOpen(false)}
                allPlans={allPlans}
                readOnly={true}
                onSelectPlan={(planId) => {
                    const plan = allPlans.find(p => p.id === planId);
                    if (plan) setRecentPlan(plan);
                    setIsPlanModalOpen(false);
                }}
                connectedPlanId={recentPlan?.id}
            />

            <JournalHistoryModal
                key={activePlayer || "none"}
                isOpen={isJournalHistoryModalOpen}
                onClose={() => setIsJournalHistoryModalOpen(false)}
                allJournals={allJournals}
                readOnly={true}
                onSelectJournal={(journalId) => {
                    const journal = allJournals.find(j => j.id === journalId);
                    if (journal) setRecentJournal(journal);
                    setIsJournalHistoryModalOpen(false);
                }}
                connectedJournalId={recentJournal?.id}
            />

            <ReferenceDataModal
                isOpen={isReferenceModalOpen}
                onClose={() => setIsReferenceModalOpen(false)}
                playerName={activePlayer || ""}
            />

            <LessonHistoryModal
                isOpen={isLessonHistoryModalOpen}
                onClose={() => setIsLessonHistoryModalOpen(false)}
                allLessons={allLessons}
                historySelectedPart={historySelectedPart}
                setHistorySelectedPart={setHistorySelectedPart}
                historySearchQuery={historySearchQuery}
                setHistorySearchQuery={setHistorySearchQuery}
                historyDisplayLimit={historyDisplayLimit}
                setHistoryDisplayLimit={setHistoryDisplayLimit}
                connectedLessonId={connectedLessonId}
                setConnectedLessonId={setConnectedLessonId}
                partOptions={mode === "analysis" ? analysisPartOptions : partOptions}
                readOnly={true}
                title={mode === "analysis" ? "최근 분석 내용 찾아보기" : undefined}
                itemType={mode === "analysis" ? "analysis" : "lesson"}
            />
        </div>
    );
}