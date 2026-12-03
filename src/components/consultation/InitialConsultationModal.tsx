"use client";

import React, { useEffect, useState } from "react";
import { X, ChevronDown, Save, MessageSquare, CheckCircle2, Calendar } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
    CONSULTATION_CATEGORY_LABELS,
    CONSULTATION_TEMPLATES,
    ConsultationStructuredData,
    encodeConsultationContent,
    parseConsultationData,
} from "@/lib/consultation-templates";
import { saveConsultation, updateConsultation } from "@/lib/consultation-sync";
import { fetchServerKstNow } from "@/lib/lesson-sync";
import { cn, getKstDateStr } from "@/lib/utils";

type ModalConsultationCategory = "initial" | "regular";

interface InitialConsultationModalProps {
    isOpen: boolean;
    onClose: () => void;
    athleteName: string;
    coachName: string;
}

export function InitialConsultationModal({
    isOpen,
    onClose,
    athleteName,
    coachName,
}: InitialConsultationModalProps) {
    const [selectedCategory, setSelectedCategory] = useState<ModalConsultationCategory>("initial");
    const [targetMonth, setTargetMonth] = useState<string>(() => getKstDateStr().slice(0, 7));

    const template = CONSULTATION_TEMPLATES[selectedCategory];
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [existingId, setExistingId] = useState<string | null>(null);
    const [existingDate, setExistingDate] = useState<string | null>(null);
    const [answers, setAnswers] = useState<Record<string, string>>({});
    const [generalNote, setGeneralNote] = useState("");
    const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
    const [expandAll, setExpandAll] = useState(false);

    useEffect(() => {
        if (!isOpen || !athleteName) return;

        let cancelled = false;
        async function loadExisting() {
            setLoading(true);
            try {
                const supabase = createClient();
                const { data } = await supabase
                    .from("consultations")
                    .select("*")
                    .eq("athlete_name", athleteName)
                    .order("date", { ascending: false })
                    .order("created_at", { ascending: false })
                    .limit(40);

                if (cancelled) return;

                const matched = (data || []).find((row: any) => {
                    const parsed = parseConsultationData(row.content || "");
                    const rowCat = row.category || row.structured_data?.category || parsed.structured?.category;
                    if (rowCat !== selectedCategory) return false;
                    if (selectedCategory === "regular") {
                        const rowMonth =
                            row.target_month ||
                            row.structured_data?.targetMonth ||
                            parsed.structured?.targetMonth ||
                            (row.date ? String(row.date).slice(0, 7) : "");
                        return rowMonth === targetMonth;
                    }
                    return true;
                });

                if (matched) {
                    const parsed = parseConsultationData(matched.content || "");
                    const structured: ConsultationStructuredData | null =
                        matched.structured_data || parsed.structured || null;
                    const nextAnswers = structured?.answers || {};
                    const nextNote = structured?.generalNote || "";
                    setExistingId(matched.id);
                    setExistingDate(matched.date || null);
                    setAnswers(nextAnswers);
                    setGeneralNote(nextNote);

                    const secOpen: Record<string, boolean> = {};
                    template.sections.forEach((sec, idx) => {
                        const hasAns = sec.questions.some((q) => (nextAnswers[q.id] || "").trim().length > 0);
                        secOpen[sec.id] = idx === 0 || hasAns;
                    });
                    setOpenSections(secOpen);
                    setExpandAll(false);
                } else {
                    setExistingId(null);
                    setExistingDate(null);
                    setAnswers({});
                    setGeneralNote("");

                    const secOpen: Record<string, boolean> = {};
                    template.sections.forEach((sec, idx) => {
                        secOpen[sec.id] = idx === 0;
                    });
                    setOpenSections(secOpen);
                    setExpandAll(false);
                }
            } catch (err) {
                console.error("Failed to load consultation:", err);
            } finally {
                if (!cancelled) setLoading(false);
            }
        }

        loadExisting();
        return () => {
            cancelled = true;
        };
    }, [isOpen, athleteName, selectedCategory, targetMonth, template.sections]);

    if (!isOpen) return null;

    const handleToggleExpandAll = () => {
        const target = !expandAll;
        setExpandAll(target);
        const next: Record<string, boolean> = {};
        template.sections.forEach((sec) => {
            next[sec.id] = target;
        });
        setOpenSections(next);
    };

    const handleSave = async () => {
        const hasAnyAnswer = Object.values(answers).some((v) => v.trim().length > 0);
        const hasNote = generalNote.trim().length > 0;
        if (!hasAnyAnswer && !hasNote) {
            alert("최소 1개 이상의 문항 또는 추가 메모를 입력해 주세요.");
            return;
        }

        setSaving(true);
        try {
            const { kstDate } = await fetchServerKstNow();
            const structuredPayload: ConsultationStructuredData = {
                version: 1,
                category: selectedCategory,
                targetMonth: selectedCategory === "regular" ? targetMonth : undefined,
                answers,
                generalNote: generalNote.trim() || undefined,
            };
            const encodedContent = encodeConsultationContent(structuredPayload, generalNote);
            const label = CONSULTATION_CATEGORY_LABELS[selectedCategory];

            if (existingId) {
                await updateConsultation(existingId, {
                    athleteName,
                    coachName: coachName || "관리자",
                    author: coachName || "관리자",
                    content: encodedContent,
                    category: selectedCategory,
                    targetMonth: structuredPayload.targetMonth,
                    structuredData: structuredPayload,
                    date: existingDate || kstDate,
                    title: `${athleteName} ${label}`,
                });
                alert(`${label}이 수정되었습니다.`);
            } else {
                await saveConsultation({
                    athleteName,
                    coachName: coachName || "관리자",
                    author: coachName || "관리자",
                    content: encodedContent,
                    category: selectedCategory,
                    targetMonth: structuredPayload.targetMonth,
                    structuredData: structuredPayload,
                    date: kstDate,
                    type: "all",
                    title: `${athleteName} ${label}`,
                });
                alert(`${label}이 등록되었습니다.`);
            }
            onClose();
        } catch (err) {
            console.error("Failed to save consultation:", err);
            alert("상담 저장에 실패했습니다.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
            onClick={onClose}
        >
            <div
                className="bg-white dark:bg-zinc-900 rounded-2xl shadow-xl w-full max-w-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden flex flex-col max-h-[88vh]"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 space-y-3 bg-zinc-50 dark:bg-zinc-900/60 shrink-0">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                            <MessageSquare size={18} className="text-brand-navy dark:text-brand-navy-light shrink-0" />
                            <h3 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-50 truncate">
                                {athleteName} · {CONSULTATION_CATEGORY_LABELS[selectedCategory]}
                            </h3>
                            {existingId && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60 shrink-0">
                                    <CheckCircle2 size={11} />
                                    작성됨
                                </span>
                            )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                            <button
                                type="button"
                                onClick={handleToggleExpandAll}
                                className="text-xs font-semibold text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200 px-2 py-1 rounded-lg hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition-colors"
                            >
                                {expandAll ? "모두 접기" : "모두 펼치기"}
                            </button>
                            <button
                                type="button"
                                onClick={onClose}
                                className="p-1.5 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 transition-colors"
                            >
                                <X size={18} />
                            </button>
                        </div>
                    </div>

                    {/* 초기 상담 / 정기 상담 선택 + 대상 월 */}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="inline-flex items-center rounded-xl bg-zinc-200/70 dark:bg-zinc-800 p-0.5 border border-zinc-200 dark:border-zinc-700">
                            {(
                                [
                                    { key: "initial", label: "초기 상담" },
                                    { key: "regular", label: "정기 상담" },
                                ] as const
                            ).map((tab) => {
                                const active = selectedCategory === tab.key;
                                return (
                                    <button
                                        key={tab.key}
                                        type="button"
                                        onClick={() => setSelectedCategory(tab.key)}
                                        className={cn(
                                            "px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer",
                                            active
                                                ? "bg-brand-navy text-white shadow-sm"
                                                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
                                        )}
                                    >
                                        {tab.label}
                                    </button>
                                );
                            })}
                        </div>

                        {selectedCategory === "regular" && (
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs sm:text-sm">
                                <Calendar size={14} className="text-zinc-400 shrink-0" />
                                <input
                                    type="month"
                                    value={targetMonth}
                                    onChange={(e) => setTargetMonth(e.target.value)}
                                    className="bg-transparent text-zinc-800 dark:text-zinc-100 font-semibold focus:outline-none"
                                />
                            </div>
                        )}
                    </div>
                </div>

                {/* Body */}
                <div className="p-4 sm:p-5 overflow-y-auto space-y-3 flex-1">
                    {loading ? (
                        <div className="py-14 flex items-center justify-center">
                            <div className="w-7 h-7 border-2 border-brand-navy border-t-transparent rounded-full animate-spin" />
                        </div>
                    ) : (
                        <>
                            {template.sections.map((sec) => {
                                const isOpenSec = Boolean(openSections[sec.id]);
                                const answeredCount = sec.questions.filter(
                                    (q) => (answers[q.id] || "").trim().length > 0
                                ).length;
                                return (
                                    <div
                                        key={sec.id}
                                        className="border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden bg-white dark:bg-zinc-900"
                                    >
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setOpenSections((prev) => ({ ...prev, [sec.id]: !prev[sec.id] }))
                                            }
                                            className="w-full px-4 py-3 flex items-center justify-between gap-2 bg-zinc-50/80 dark:bg-zinc-800/50 hover:bg-zinc-100/80 dark:hover:bg-zinc-800 transition-colors text-left"
                                        >
                                            <div className="flex items-center gap-2 min-w-0">
                                                <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                                                    {sec.title}
                                                </span>
                                                <span className="text-xs font-semibold text-zinc-400 shrink-0">
                                                    {answeredCount}/{sec.questions.length}
                                                </span>
                                            </div>
                                            <ChevronDown
                                                size={16}
                                                className={cn(
                                                    "text-zinc-400 transition-transform shrink-0",
                                                    isOpenSec && "rotate-180"
                                                )}
                                            />
                                        </button>

                                        {isOpenSec && (
                                            <div className="p-4 space-y-4">
                                                {sec.questions.map((q) => (
                                                    <div key={q.id} className="space-y-1.5">
                                                        <label className="block text-xs sm:text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                                                            {q.number ? `${q.number}. ` : ""}
                                                            {q.question}
                                                        </label>
                                                        <textarea
                                                            rows={q.rows || 2}
                                                            value={answers[q.id] || ""}
                                                            onChange={(e) =>
                                                                setAnswers((prev) => ({
                                                                    ...prev,
                                                                    [q.id]: e.target.value,
                                                                }))
                                                            }
                                                            placeholder={q.placeholder || "내용을 입력해 주세요."}
                                                            className="w-full p-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-transparent dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-brand-navy/30 resize-y"
                                                        />
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}

                            {/* 추가 메모 */}
                            <div className="border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 space-y-2 bg-white dark:bg-zinc-900">
                                <label className="block text-xs sm:text-sm font-bold text-zinc-700 dark:text-zinc-300">
                                    종합 / 추가 메모
                                </label>
                                <textarea
                                    rows={3}
                                    value={generalNote}
                                    onChange={(e) => setGeneralNote(e.target.value)}
                                    placeholder="추가로 기록할 상담 내용을 입력해 주세요."
                                    className="w-full p-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-transparent dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-brand-navy/30 resize-y"
                                />
                            </div>
                        </>
                    )}
                </div>

                {/* Footer */}
                <div className="px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end gap-2 bg-zinc-50 dark:bg-zinc-900/60 shrink-0">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={saving}
                        className="px-4 py-2 rounded-xl text-sm font-semibold text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors"
                    >
                        취소
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={saving || loading}
                        className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-sm font-bold bg-brand-navy text-white hover:opacity-90 transition-opacity disabled:opacity-50"
                    >
                        <Save size={15} />
                        {saving
                            ? "저장 중..."
                            : existingId
                                ? "수정 저장"
                                : `${CONSULTATION_CATEGORY_LABELS[selectedCategory]} 저장`}
                    </button>
                </div>
            </div>
        </div>
    );
}
