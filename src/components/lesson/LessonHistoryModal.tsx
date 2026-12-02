"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { X, Search, CheckCircle2, Circle, CornerDownRight, ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { SectionTitle } from "@/components/ui/Typography";
import { CategoryTabs } from "@/components/ui/CategoryTabs";
import { LessonRecord } from "@/lib/lesson-sync";

export interface GroupedLesson extends LessonRecord {
    subLessons?: GroupedLesson[];
    is_core_lesson?: boolean;
}

export interface LessonHistoryModalProps {
    isOpen: boolean;
    onClose: () => void;
    allLessons: LessonRecord[];
    historySelectedPart: string;
    setHistorySelectedPart: (val: string) => void;
    historySearchQuery: string;
    setHistorySearchQuery: (val: string) => void;
    historyDisplayLimit: number;
    setHistoryDisplayLimit: React.Dispatch<React.SetStateAction<number>>;
    connectedLessonId?: string | null;
    setConnectedLessonId?: (val: string | null) => void;
    partOptions: { key: string; label: string }[];
    readOnly?: boolean;
    title?: string;
    itemType?: "lesson" | "analysis";
    singleSectionOnly?: boolean;
}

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

export function LessonHistoryModal({
    isOpen,
    onClose,
    allLessons,
    historySelectedPart,
    setHistorySelectedPart,
    historySearchQuery,
    setHistorySearchQuery,
    historyDisplayLimit,
    setHistoryDisplayLimit,
    connectedLessonId,
    setConnectedLessonId,
    partOptions,
    readOnly = false,
    title,
    itemType = "lesson",
    singleSectionOnly = false,
}: LessonHistoryModalProps) {
    const router = useRouter();
    const scrollRef = React.useRef<HTMLDivElement>(null);

    React.useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = 0;
        }
    }, [historySelectedPart]);

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
            <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-xl w-full max-w-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden flex flex-col" style={{ height: '85vh' }} onClick={(e) => e.stopPropagation()}>
                <div className="p-5 border-b border-zinc-200 dark:border-zinc-800 flex justify-start items-center gap-3 bg-zinc-50 dark:bg-zinc-900/50 shrink-0">
                    <button onClick={onClose} className="p-1.5 text-zinc-400 hover:text-zinc-900 bg-white rounded-lg border border-zinc-200 transition-colors">
                        <ChevronLeft size={20} />
                    </button>
                    <SectionTitle>
                        {title || (itemType === "analysis" ? "최근 분석 기록 찾아보기" : "최근 레슨 기록 찾아보기")}
                    </SectionTitle>
                </div>
                <div className="p-4 shrink-0 border-b border-zinc-200 dark:border-zinc-800">
                    <CategoryTabs options={partOptions} value={historySelectedPart} onChange={setHistorySelectedPart} />
                    <div className="relative w-full mt-2">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={16} />
                        <input
                            type="text"
                            placeholder={itemType === "analysis" ? "분석 내용 검색..." : "레슨 내용 검색..."}
                            value={historySearchQuery}
                            onChange={(e) => setHistorySearchQuery(e.target.value)}
                            className="w-full pl-9 pr-4 py-2 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-brand-navy/40 transition-all"
                        />
                    </div>
                </div>
                <div className="p-4 space-y-3 overflow-y-auto flex-1 bg-zinc-50/50 dark:bg-zinc-900 min-h-[300px]" ref={scrollRef}>
                    {(() => {
                        const effectivePart = historySelectedPart;

                        const filteredLessons = allLessons.filter(lesson => {
                            const typeMatch = effectivePart === "all" || lesson.category === effectivePart;
                            const searchMatch = !historySearchQuery || lesson.content.toLowerCase().includes(historySearchQuery.toLowerCase());
                            return typeMatch && searchMatch;
                        });

                        const sortedLessons = [...filteredLessons].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

                        return (
                            <>
                                {sortedLessons.map(lesson => {
                                    const basePath = itemType === "analysis" || lesson.type === "analysis" ? "analysis" : "lessons";
                                    return (
                                        <div
                                            key={(lesson as any)._uniqueKey || lesson.id}
                                            className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 hover:border-brand-navy/50 rounded-[1.25rem] overflow-hidden shadow-sm px-5 py-4 transition-all relative group cursor-pointer mb-3"
                                            onClick={() => {
                                                sessionStorage.setItem(basePath === "analysis" ? 'openAnalysisHistoryModal' : 'openLessonHistoryModal', 'true');
                                                router.push(`/${basePath}/${lesson.id}`);
                                            }}
                                        >
                                            <div className="flex items-center justify-between mb-2">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-[11px] font-bold text-brand-navy dark:text-brand-navy-light uppercase px-2 py-1 bg-brand-navy/5 dark:bg-brand-navy/20 rounded-md">
                                                        {partOptions.find(p => p.key === lesson.category)?.label || lesson.category}
                                                    </span>

                                                    {lesson.coachName && (
                                                        <span className="text-[12px] font-medium text-zinc-500">
                                                            {lesson.coachName}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-1.5">
                                                    <span className="text-[12px] text-zinc-400 font-medium">
                                                        {lesson.created_at ? new Date(lesson.created_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' }).slice(5).replace(/-/g, ".") : ""}
                                                    </span>
                                                </div>
                                            </div>
                                            {basePath === "analysis" && !singleSectionOnly ? (() => {
                                                const parsed = parseAnalysisSections(lesson.content || (lesson as any).comment || "");
                                                const sections = [
                                                    { key: "goal", label: "목표", text: parsed.goal },
                                                    { key: "player", label: "분석 내용 - 선수", text: parsed.player },
                                                    { key: "coach", label: "분석 내용 - 코치", text: parsed.coach },
                                                    { key: "trainer", label: "분석 내용 - 트레이너", text: parsed.trainer },
                                                ].filter((s) => s.text.length > 0);

                                                if (sections.length === 0) {
                                                    return (
                                                        <p className="text-[13px] text-zinc-400 italic mt-1">
                                                            작성된 분석 내용이 없습니다.
                                                        </p>
                                                    );
                                                }

                                                return (
                                                    <div className="space-y-2 mt-2">
                                                        {sections.map((sec) => (
                                                            <div
                                                                key={sec.key}
                                                                className="rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 p-3"
                                                            >
                                                                <p className="text-xs font-bold text-zinc-700 dark:text-zinc-200 mb-1.5">
                                                                    {sec.label}
                                                                </p>
                                                                <p className="text-[13px] text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap leading-relaxed">
                                                                    {sec.text}
                                                                </p>
                                                            </div>
                                                        ))}
                                                    </div>
                                                );
                                            })() : (
                                                <p className="text-[13px] text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap leading-relaxed mt-1">
                                                    {lesson.content}
                                                </p>
                                            )}
                                        </div>
                                    );
                                })}
                                {sortedLessons.length === 0 && (
                                    <div className="py-8 text-center text-zinc-500 text-sm">
                                        {itemType === "analysis" ? "검색된 분석 기록이 없습니다." : "검색된 레슨 기록이 없습니다."}
                                    </div>
                                )}
                                {allLessons.length >= historyDisplayLimit && (
                                    <div className="py-4 flex justify-center">
                                        <button
                                            type="button"
                                            onClick={() => setHistoryDisplayLimit(prev => prev + 10)}
                                            className="px-6 py-2 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 shadow-sm rounded-xl text-sm font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition-colors"
                                        >
                                            더 보기 ▼
                                        </button>
                                    </div>
                                )}
                            </>
                        );
                    })()}
                </div>
            </div>
        </div>
    );
}
