"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import { PageTitle, SectionTitle } from "@/components/ui/Typography";
import { cn } from "@/lib/utils";
import {
    ClipboardCheck,
    CheckCircle2,
    Circle,
    ChevronLeft,
    ChevronRight,
    Settings2,
    Plus,
    Trash2,
    Save,
    RotateCcw,
    Users,
    Eye,
    Search,
    Loader2,
    ArrowUp,
    ArrowDown,
    Paperclip,
    Edit2,
} from "lucide-react";
import { uploadFiles } from "@/lib/storage-sync";
import { SectionMediaCarousel } from "@/components/regular-feedback/SectionMediaCarousel";
import {
    RegularFeedbackTemplate,
    RegularFeedbackSection,
    RegularFeedbackQuestion,
    RegularFeedbackResponse,
    RegularFeedbackAnswer,
    RegularFeedbackMediaItem,
    QuestionType,
    DEFAULT_REGULAR_FEEDBACK_TEMPLATE,
    cleanStaffName,
    isTrainerName,
    getDefaultYearMonthAndRound,
    makePeriodKey,
    formatPeriodLabel,
    formatFeedbackQuestionText,
} from "@/lib/regular-feedback";

interface AthleteUser {
    id: string;
    name: string;
    branch?: string;
}

export default function RegularFeedbackPage() {
    const defaultPeriod = useMemo(() => getDefaultYearMonthAndRound(), []);
    const [yearMonth, setYearMonth] = useState(defaultPeriod.yearMonth);
    const [round, setRound] = useState<1 | 2>(defaultPeriod.round);

    const [loading, setLoading] = useState(true);
    const [userId, setUserId] = useState("");
    const [userName, setUserName] = useState("");
    const [userRole, setUserRole] = useState("");
    const [assignedNames, setAssignedNames] = useState<string[]>([]);
    const [allAthletes, setAllAthletes] = useState<AthleteUser[]>([]);

    const [template, setTemplate] = useState<RegularFeedbackTemplate>(DEFAULT_REGULAR_FEEDBACK_TEMPLATE);
    const [draftTemplate, setDraftTemplate] = useState<RegularFeedbackTemplate>(DEFAULT_REGULAR_FEEDBACK_TEMPLATE);
    const [responses, setResponses] = useState<RegularFeedbackResponse[]>([]);
    const [loadingResponses, setLoadingResponses] = useState(false);

    const [activeTab, setActiveTab] = useState<"write" | "overview" | "settings">("write");
    const [selectedAthlete, setSelectedAthlete] = useState<AthleteUser | null>(null);
    const [extraAthleteSearch, setExtraAthleteSearch] = useState("");
    const [answers, setAnswers] = useState<Record<string, RegularFeedbackAnswer>>({});
    const [sectionAttachments, setSectionAttachments] = useState<Record<string, RegularFeedbackMediaItem[]>>({});
    const [uploadingSectionId, setUploadingSectionId] = useState<string | null>(null);
    const [editingResponseMeta, setEditingResponseMeta] = useState<{
        coachId: string;
        coachName: string;
        coachType: "trainer" | "coach";
        athleteId: string;
    } | null>(null);
    const [saving, setSaving] = useState(false);
    const [savingTemplate, setSavingTemplate] = useState(false);

    // Overview filters
    const [overviewCoachFilter, setOverviewCoachFilter] = useState("all");
    const [overviewSearch, setOverviewSearch] = useState("");
    const [expandedResponseId, setExpandedResponseId] = useState<string | null>(null);

    const periodKey = useMemo(() => makePeriodKey(yearMonth, round), [yearMonth, round]);
    const periodLabel = useMemo(() => formatPeriodLabel(yearMonth, round), [yearMonth, round]);

    const isSuperAdmin =
        userRole === "admin" ||
        userRole === "super_admin" ||
        userRole === "superadmin" ||
        userName === "슈퍼관리자";
    const isHQ = userRole === "headquarter";
    const isRestricted = userRole === "athlete" || userRole === "parent";
    const userIsTrainer = isTrainerName(userName);

    // Initial load: user, athletes, template
    useEffect(() => {
        let mounted = true;
        const init = async () => {
            setLoading(true);
            try {
                const supabase = createClient();
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) {
                    if (mounted) setLoading(false);
                    return;
                }

                const [{ data: profile }, { data: athletesData }] = await Promise.all([
                    supabase
                        .from("users")
                        .select("id, name, role, assigned_athletes")
                        .eq("id", user.id)
                        .maybeSingle(),
                    supabase
                        .from("users")
                        .select("id, name, branch, status")
                        .eq("role", "athlete")
                        .order("name", { ascending: true }),
                ]);

                if (!mounted) return;

                if (profile) {
                    setUserId(profile.id);
                    setUserName(profile.name || "");
                    setUserRole(profile.role || "");
                    const parsedAssigned = (profile.assigned_athletes || "")
                        .split(",")
                        .map((s: string) => s.trim())
                        .filter(Boolean);
                    setAssignedNames(parsedAssigned);

                    const adminCheck =
                        profile.role === "admin" ||
                        profile.role === "super_admin" ||
                        profile.role === "superadmin" ||
                        profile.name === "슈퍼관리자";
                    if (adminCheck) {
                        setActiveTab("overview");
                    }
                }

                if (athletesData) {
                    const active = athletesData
                        .filter((a: any) => a.status !== "휴직" && a.status !== "퇴직")
                        .map((a: any) => ({ id: a.id, name: a.name, branch: a.branch }));
                    setAllAthletes(active);
                }

                const tRes = await fetch("/api/regular-feedback/template", { cache: "no-store" });
                if (tRes.ok) {
                    const tJson = await tRes.json();
                    if (tJson?.template?.sections && mounted) {
                        setTemplate(tJson.template);
                        setDraftTemplate(tJson.template);
                    }
                }
            } catch (err) {
                console.error("Failed to initialize regular feedback:", err);
            } finally {
                if (mounted) setLoading(false);
            }
        };
        init();
        return () => {
            mounted = false;
        };
    }, []);

    // Load responses whenever periodKey changes
    useEffect(() => {
        if (!userRole || isRestricted) return;
        let mounted = true;
        const load = async () => {
            setLoadingResponses(true);
            try {
                const res = await fetch(`/api/regular-feedback/responses?periodKey=${encodeURIComponent(periodKey)}`, {
                    cache: "no-store",
                });
                if (res.ok) {
                    const json = await res.json();
                    if (mounted) {
                        setResponses(Array.isArray(json.responses) ? json.responses : []);
                    }
                }
            } catch (err) {
                console.error("Failed to load responses:", err);
            } finally {
                if (mounted) setLoadingResponses(false);
            }
        };
        load();
        return () => {
            mounted = false;
        };
    }, [periodKey, userRole, isRestricted]);

    // Assigned athletes list resolved to AthleteUser (super-admin falls back to all active athletes)
    const assignedAthletes = useMemo(() => {
        if (assignedNames.length === 0) {
            return isSuperAdmin ? allAthletes : [];
        }
        const map = new Map(allAthletes.map((a) => [a.name, a]));
        return assignedNames
            .map((name) => map.get(name))
            .filter((a): a is AthleteUser => Boolean(a));
    }, [assignedNames, allAthletes, isSuperAdmin]);

    // Auto-select first assigned athlete if none selected
    useEffect(() => {
        if (!selectedAthlete && assignedAthletes.length > 0) {
            setSelectedAthlete(assignedAthletes[0]);
        }
    }, [assignedAthletes, selectedAthlete]);

    // Sync answers & attachments when selectedAthlete, editingResponseMeta, or responses change
    useEffect(() => {
        if (!selectedAthlete || !userId) {
            setAnswers({});
            setSectionAttachments({});
            return;
        }
        const targetCoachId =
            editingResponseMeta && editingResponseMeta.athleteId === selectedAthlete.id
                ? editingResponseMeta.coachId
                : userId;
        const existing = responses.find(
            (r) => r.coachId === targetCoachId && r.athleteId === selectedAthlete.id
        );
        setAnswers(existing?.answers ? JSON.parse(JSON.stringify(existing.answers)) : {});
        setSectionAttachments(
            existing?.sectionAttachments ? JSON.parse(JSON.stringify(existing.sectionAttachments)) : {}
        );
    }, [selectedAthlete, responses, userId, editingResponseMeta]);

    // Visible sections for writing based on role (or editing target's coachType)
    const visibleWriteSections = useMemo(() => {
        return template.sections.filter((sec) => {
            if (editingResponseMeta) {
                if (editingResponseMeta.coachType === "trainer") {
                    return sec.audience === "trainer" || sec.audience === "common";
                }
                return sec.audience === "coach" || sec.audience === "common";
            }
            if (isSuperAdmin) return true;
            if (userIsTrainer) return sec.audience === "trainer" || sec.audience === "common";
            return sec.audience === "coach" || sec.audience === "common";
        });
    }, [template.sections, isSuperAdmin, userIsTrainer, editingResponseMeta]);

    const myResponseByAthleteId = useMemo(() => {
        const map = new Map<string, RegularFeedbackResponse>();
        responses.forEach((r) => {
            if (r.coachId === userId) {
                map.set(r.athleteId, r);
            }
        });
        return map;
    }, [responses, userId]);

    const shiftMonth = (delta: number) => {
        const [yStr, mStr] = yearMonth.split("-");
        const d = new Date(parseInt(yStr, 10), parseInt(mStr, 10) - 1 + delta, 1);
        const ny = d.getFullYear();
        const nm = String(d.getMonth() + 1).padStart(2, "0");
        setYearMonth(`${ny}-${nm}`);
    };

    const handleSectionFileUpload = async (sectionId: string, fileList: FileList | null) => {
        if (!fileList || fileList.length === 0) return;
        const files = Array.from(fileList);
        setUploadingSectionId(sectionId);
        try {
            const urls = await uploadFiles(files, "records", `regular-feedback/${periodKey}`);
            const newItems: RegularFeedbackMediaItem[] = urls.map((url, idx) => {
                const file = files[idx];
                const mime = file?.type || "";
                const name = file?.name || "첨부파일";
                const lower = name.toLowerCase();
                let type: RegularFeedbackMediaItem["type"] = "file";
                if (mime.startsWith("video/") || /\.(mp4|mov|webm|m4v|avi)$/i.test(lower)) {
                    type = "video";
                } else if (mime === "application/pdf" || lower.endsWith(".pdf")) {
                    type = "pdf";
                } else if (mime.startsWith("image/") || /\.(jpg|jpeg|png|gif|webp|heic|heif)$/i.test(lower)) {
                    type = "image";
                }
                return { url, type, name };
            });

            setSectionAttachments((prev) => ({
                ...prev,
                [sectionId]: [...(prev[sectionId] || []), ...newItems],
            }));
        } catch (err) {
            console.error("Failed to upload section attachments:", err);
            alert("파일 업로드 중 오류가 발생했습니다.");
        } finally {
            setUploadingSectionId(null);
        }
    };

    const handleSaveResponse = async () => {
        if (!selectedAthlete || !userId) {
            alert("작성할 선수를 선택해주세요.");
            return;
        }

        setSaving(true);
        try {
            const isEditingOther = Boolean(
                editingResponseMeta && editingResponseMeta.athleteId === selectedAthlete.id
            );
            const targetCoachId = isEditingOther ? editingResponseMeta!.coachId : userId;
            const targetCoachName = isEditingOther
                ? editingResponseMeta!.coachName
                : (cleanStaffName(userName) || userName);
            const targetCoachType = isEditingOther
                ? editingResponseMeta!.coachType
                : (userIsTrainer ? "trainer" : "coach");

            const res = await fetch("/api/regular-feedback/responses", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    periodKey,
                    yearMonth,
                    round,
                    coachId: targetCoachId,
                    coachName: targetCoachName,
                    coachType: targetCoachType,
                    athleteId: selectedAthlete.id,
                    athleteName: selectedAthlete.name,
                    answers,
                    sectionAttachments,
                }),
            });
            const json = await res.json();
            if (!res.ok) {
                alert(json.error || "저장에 실패했습니다.");
                return;
            }
            if (json.response) {
                setResponses((prev) => {
                    const idx = prev.findIndex((r) => r.id === json.response.id);
                    if (idx >= 0) {
                        const copy = [...prev];
                        copy[idx] = json.response;
                        return copy;
                    }
                    return [json.response, ...prev];
                });
            }
            alert(`${selectedAthlete.name} 선수의 ${periodLabel} 정기 피드백이 저장되었습니다.`);
            if (editingResponseMeta) {
                setEditingResponseMeta(null);
                setActiveTab("overview");
            }
        } catch (err) {
            console.error("Save response error:", err);
            alert("저장 중 오류가 발생했습니다.");
        } finally {
            setSaving(false);
        }
    };

    const handleSaveTemplate = async () => {
        setSavingTemplate(true);
        try {
            const res = await fetch("/api/regular-feedback/template", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ sections: draftTemplate.sections }),
            });
            const json = await res.json();
            if (!res.ok) {
                alert(json.error || "설문지 저장에 실패했습니다.");
                return;
            }
            if (json.template) {
                setTemplate(json.template);
                setDraftTemplate(json.template);
            }
            alert("정기 피드백 설문지가 저장되었습니다.");
        } catch (err) {
            console.error("Save template error:", err);
            alert("설문지 저장 중 오류가 발생했습니다.");
        } finally {
            setSavingTemplate(false);
        }
    };

    const handleDeleteResponse = async (respId: string) => {
        if (!window.confirm("이 정기 피드백 응답을 삭제하시겠습니까?")) return;
        try {
            const res = await fetch("/api/regular-feedback/responses", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ periodKey, id: respId }),
            });
            if (!res.ok) {
                alert("삭제에 실패했습니다.");
                return;
            }
            setResponses((prev) => prev.filter((r) => r.id !== respId));
        } catch (err) {
            console.error("Delete response error:", err);
        }
    };

    // Template editor helpers
    const updateSectionField = (secIdx: number, patch: Partial<RegularFeedbackSection>) => {
        setDraftTemplate((prev) => {
            const sections = [...prev.sections];
            sections[secIdx] = { ...sections[secIdx], ...patch };
            return { ...prev, sections };
        });
    };

    const updateQuestionField = (
        secIdx: number,
        qIdx: number,
        patch: Partial<RegularFeedbackQuestion>
    ) => {
        setDraftTemplate((prev) => {
            const sections = [...prev.sections];
            const questions = [...sections[secIdx].questions];
            questions[qIdx] = { ...questions[qIdx], ...patch };
            sections[secIdx] = { ...sections[secIdx], questions };
            return { ...prev, sections };
        });
    };

    const addQuestion = (secIdx: number) => {
        setDraftTemplate((prev) => {
            const sections = [...prev.sections];
            const newQ: RegularFeedbackQuestion = {
                id: `q-${Date.now()}`,
                title: "새 질문 제목",
                prompt: "질문 내용을 입력하세요.",
                type: "rating_and_text",
                textHint: "의견을 적어주세요.",
            };
            sections[secIdx] = {
                ...sections[secIdx],
                questions: [...sections[secIdx].questions, newQ],
            };
            return { ...prev, sections };
        });
    };

    const removeQuestion = (secIdx: number, qIdx: number) => {
        if (!window.confirm("이 질문을 삭제하시겠습니까?")) return;
        setDraftTemplate((prev) => {
            const sections = [...prev.sections];
            const questions = sections[secIdx].questions.filter((_, i) => i !== qIdx);
            sections[secIdx] = { ...sections[secIdx], questions };
            return { ...prev, sections };
        });
    };

    const moveQuestion = (secIdx: number, qIdx: number, dir: -1 | 1) => {
        setDraftTemplate((prev) => {
            const sections = [...prev.sections];
            const questions = [...sections[secIdx].questions];
            const targetIdx = qIdx + dir;
            if (targetIdx < 0 || targetIdx >= questions.length) return prev;
            const [item] = questions.splice(qIdx, 1);
            questions.splice(targetIdx, 0, item);
            sections[secIdx] = { ...sections[secIdx], questions };
            return { ...prev, sections };
        });
    };

    // Overview filtering
    const overviewCoaches = useMemo(() => {
        const names = new Set<string>();
        responses.forEach((r) => {
            if (r.coachName) names.add(r.coachName);
        });
        return Array.from(names).sort();
    }, [responses]);

    const filteredOverviewResponses = useMemo(() => {
        return responses.filter((r) => {
            if (overviewCoachFilter !== "all" && r.coachName !== overviewCoachFilter) return false;
            if (overviewSearch.trim()) {
                const q = overviewSearch.trim().toLowerCase();
                if (
                    !r.athleteName.toLowerCase().includes(q) &&
                    !r.coachName.toLowerCase().includes(q)
                ) {
                    return false;
                }
            }
            return true;
        });
    }, [responses, overviewCoachFilter, overviewSearch]);

    const questionLookup = useMemo(() => {
        const map = new Map<string, { sectionTitle: string; question: RegularFeedbackQuestion }>();
        template.sections.forEach((sec) => {
            sec.questions.forEach((q) => {
                map.set(q.id, { sectionTitle: sec.title, question: q });
            });
        });
        return map;
    }, [template]);

    const displayedAthletes = useMemo(() => {
        const q = extraAthleteSearch.trim().toLowerCase();
        if (!q) return assignedAthletes;
        return assignedAthletes.filter((a) => a.name.toLowerCase().includes(q));
    }, [assignedAthletes, extraAthleteSearch]);

    const extraSearchResults = useMemo(() => {
        if (isSuperAdmin || !extraAthleteSearch.trim()) return [];
        const q = extraAthleteSearch.trim().toLowerCase();
        const assignedSet = new Set(assignedAthletes.map((a) => a.id));
        return allAthletes
            .filter((a) => !assignedSet.has(a.id) && a.name.toLowerCase().includes(q))
            .slice(0, 8);
    }, [isSuperAdmin, extraAthleteSearch, allAthletes, assignedAthletes]);

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-[#F8F9FC] dark:bg-zinc-950">
                <Loader2 className="w-7 h-7 animate-spin text-brand-navy" />
            </div>
        );
    }

    if (isRestricted) {
        return (
            <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 text-center">
                <p className="text-base font-bold text-zinc-700 dark:text-zinc-200">
                    접근 권한이 없습니다.
                </p>
                <p className="text-xs text-zinc-400 mt-1">
                    정기 피드백은 코치 및 관리자 전용 메뉴입니다.
                </p>
            </div>
        );
    }

    const completedCount = assignedAthletes.filter((a) => myResponseByAthleteId.has(a.id)).length;

    return (
        <div className="min-h-screen bg-[#F8F9FC] dark:bg-zinc-950 pb-24">
            <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 space-y-6">
                {/* Header & Period Bar */}
                <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/70 dark:border-zinc-800 p-5 sm:p-6 shadow-sm space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-2xl bg-brand-navy/10 dark:bg-brand-navy/30 flex items-center justify-center text-brand-navy dark:text-brand-navy-light shrink-0">
                                <ClipboardCheck size={20} />
                            </div>
                            <div>
                                <PageTitle>정기 피드백</PageTitle>
                                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                                    월 2회(1차·2차) 담당 선수별 설문 및 레슨 피드백을 기록합니다.
                                </p>
                            </div>
                        </div>

                        {/* Month & Round Controls */}
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="flex items-center gap-1 bg-zinc-100 dark:bg-zinc-800 rounded-xl p-1 border border-zinc-200/70 dark:border-zinc-700">
                                <button
                                    type="button"
                                    onClick={() => shiftMonth(-1)}
                                    className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 transition-colors cursor-pointer"
                                    aria-label="이전 달"
                                >
                                    <ChevronLeft size={16} />
                                </button>
                                <input
                                    type="month"
                                    value={yearMonth}
                                    onChange={(e) => e.target.value && setYearMonth(e.target.value)}
                                    className="bg-transparent text-xs sm:text-sm font-bold text-zinc-800 dark:text-zinc-100 px-1.5 focus:outline-none cursor-pointer"
                                />
                                <button
                                    type="button"
                                    onClick={() => shiftMonth(1)}
                                    className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 transition-colors cursor-pointer"
                                    aria-label="다음 달"
                                >
                                    <ChevronRight size={16} />
                                </button>
                            </div>

                            <div className="inline-flex items-center p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200/70 dark:border-zinc-700">
                                {([1, 2] as const).map((r) => (
                                    <button
                                        key={r}
                                        type="button"
                                        onClick={() => setRound(r)}
                                        className={cn(
                                            "px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                                            round === r
                                                ? "bg-brand-navy text-white shadow-sm"
                                                : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                                        )}
                                    >
                                        {r}차
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* Navigation Tabs (Admin / HQ / Coach) */}
                    {(isSuperAdmin || isHQ) && (
                        <div className="flex items-center gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-800 overflow-x-auto">
                            <button
                                type="button"
                                onClick={() => setActiveTab("overview")}
                                className={cn(
                                    "flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer",
                                    activeTab === "overview"
                                        ? "bg-brand-navy text-white shadow-sm"
                                        : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70"
                                )}
                            >
                                <Eye size={14} />
                                제출 현황 ({responses.length}건)
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab("write")}
                                className={cn(
                                    "flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer",
                                    activeTab === "write"
                                        ? "bg-brand-navy text-white shadow-sm"
                                        : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70"
                                )}
                            >
                                <ClipboardCheck size={14} />
                                피드백 작성
                            </button>
                            {(isSuperAdmin || isHQ) && (
                                <button
                                    type="button"
                                    onClick={() => setActiveTab("settings")}
                                    className={cn(
                                        "flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer",
                                        activeTab === "settings"
                                            ? "bg-brand-navy text-white shadow-sm"
                                            : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70"
                                    )}
                                >
                                    <Settings2 size={14} />
                                    질문지 설정
                                </button>
                            )}
                        </div>
                    )}
                </div>

                {/* TAB 1: WRITE FEEDBACK */}
                {activeTab === "write" && (
                    <div className="space-y-6">
                        {/* Assigned Athletes Selector */}
                        <section className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/70 dark:border-zinc-800 p-5 sm:p-6 shadow-sm space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <Users size={18} className="text-brand-navy dark:text-brand-navy-light" />
                                    <SectionTitle>
                                        {isSuperAdmin && assignedNames.length === 0 ? "전체 선수 선택" : "담당 선수 선택"} ({periodLabel})
                                    </SectionTitle>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                                        {userIsTrainer ? "트레이너 양식" : isSuperAdmin ? "전체 양식" : "코치 양식"}
                                    </span>
                                    {assignedAthletes.length > 0 && (
                                        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-800/50">
                                            {completedCount} / {assignedAthletes.length}명 완료
                                        </span>
                                    )}
                                </div>
                            </div>

                            {displayedAthletes.length > 0 ? (
                                <div
                                    className="flex items-center gap-2 overflow-x-auto pb-1.5 pt-0.5 scrollbar-hide scroll-smooth [&::-webkit-scrollbar]:hidden"
                                    style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
                                    onWheel={(e) => {
                                        if (e.deltaY !== 0) {
                                            e.currentTarget.scrollLeft += e.deltaY;
                                        }
                                    }}
                                >
                                    {displayedAthletes.map((athlete) => {
                                        const isDone = myResponseByAthleteId.has(athlete.id);
                                        const isSelected = selectedAthlete?.id === athlete.id;
                                        return (
                                            <button
                                                key={athlete.id}
                                                type="button"
                                                onClick={() => setSelectedAthlete(athlete)}
                                                className={cn(
                                                    "shrink-0 whitespace-nowrap flex items-center gap-2 px-3.5 py-2 rounded-2xl text-xs sm:text-sm font-bold border transition-all cursor-pointer",
                                                    isSelected
                                                        ? "bg-brand-navy text-white border-brand-navy shadow-sm scale-[1.02]"
                                                        : isDone
                                                        ? "bg-emerald-50/70 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60 hover:border-emerald-400"
                                                        : "bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400"
                                                )}
                                            >
                                                {isDone ? (
                                                    <CheckCircle2
                                                        size={14}
                                                        className={isSelected ? "text-emerald-300" : "text-emerald-500"}
                                                    />
                                                ) : (
                                                    <Circle
                                                        size={14}
                                                        className={isSelected ? "text-white/60" : "text-zinc-300"}
                                                    />
                                                )}
                                                <span>{athlete.name}</span>
                                                <span
                                                    className={cn(
                                                        "text-[10px] font-semibold px-1.5 py-0.5 rounded-md",
                                                        isSelected
                                                            ? "bg-white/15 text-white"
                                                            : isDone
                                                            ? "bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300"
                                                            : "bg-zinc-100 dark:bg-zinc-700 text-zinc-500 dark:text-zinc-400"
                                                    )}
                                                >
                                                    {isDone ? "완료" : "미작성"}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            ) : (
                                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                                    {extraAthleteSearch.trim()
                                        ? "검색된 선수가 없습니다."
                                        : "배정된 담당 선수가 없습니다."}
                                </p>
                            )}

                            {/* Athlete Search */}
                            <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800">
                                <div className="relative w-full">
                                    <Search size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" />
                                    <input
                                        type="text"
                                        value={extraAthleteSearch}
                                        onChange={(e) => setExtraAthleteSearch(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                                                e.preventDefault();
                                                const match = displayedAthletes[0] || extraSearchResults[0];
                                                if (match) {
                                                    setSelectedAthlete(match);
                                                }
                                            }
                                        }}
                                        placeholder={isSuperAdmin ? "선수 이름으로 검색..." : "선수 이름으로 검색..."}
                                        className="w-full pl-12 pr-6 py-4 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-base font-medium focus:outline-none focus:ring-2 focus:ring-brand-navy/40 shadow-sm transition-all placeholder:text-zinc-400"
                                    />
                                </div>
                                {extraSearchResults.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5 mt-2">
                                        {extraSearchResults.map((a) => (
                                            <button
                                                key={a.id}
                                                type="button"
                                                onClick={() => {
                                                    setSelectedAthlete(a);
                                                    setExtraAthleteSearch("");
                                                }}
                                                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 hover:bg-brand-navy hover:text-white text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer"
                                            >
                                                + {a.name}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </section>

                        {/* Selected Athlete Survey Form */}
                        {selectedAthlete ? (
                            <div className="space-y-5">
                                {editingResponseMeta && editingResponseMeta.athleteId === selectedAthlete.id && (
                                    <div className="flex items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-xs font-bold text-amber-800 dark:text-amber-300">
                                        <span>
                                            제출 내역 수정 중: {editingResponseMeta.coachName} ({editingResponseMeta.coachType === "trainer" ? "트레이너" : "코치"}) · {selectedAthlete.name} 선수
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setEditingResponseMeta(null);
                                                setActiveTab("overview");
                                            }}
                                            className="px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-800 border border-amber-200 dark:border-amber-700 hover:bg-amber-100 transition-colors cursor-pointer"
                                        >
                                            수정 취소
                                        </button>
                                    </div>
                                )}
                                <div className="flex items-center justify-between px-1">
                                    <div className="flex items-center gap-2">
                                        <span className="text-base sm:text-lg font-black text-zinc-900 dark:text-zinc-50">
                                            {selectedAthlete.name} 선수
                                        </span>
                                        <span className="text-xs font-bold text-brand-navy dark:text-brand-navy-light bg-brand-navy/10 dark:bg-brand-navy/25 px-2.5 py-1 rounded-full">
                                            {periodLabel}
                                        </span>
                                        {myResponseByAthleteId.has(selectedAthlete.id) && (
                                            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-full">
                                                저장됨 (수정 가능)
                                            </span>
                                        )}
                                    </div>
                                    {loadingResponses && <Loader2 size={16} className="animate-spin text-zinc-400" />}
                                </div>

                                {visibleWriteSections.map((section) => (
                                    <section
                                        key={section.id}
                                        className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/70 dark:border-zinc-800 p-5 sm:p-6 shadow-sm space-y-5"
                                    >
                                        <div className="pb-3 border-b border-zinc-100 dark:border-zinc-800">
                                            <h3 className="text-base font-black text-zinc-900 dark:text-zinc-50">
                                                {section.title}
                                            </h3>
                                        </div>

                                        <div className="space-y-6">
                                            {section.questions.map((q, qIdx) => {
                                                const ans = answers[q.id] || {};
                                                const hasRating = q.type === "rating_and_text" || q.type === "rating";
                                                const hasText = q.type === "rating_and_text" || q.type === "text";

                                                return (
                                                    <div key={q.id} className="space-y-3">
                                                        <div>
                                                            <p className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100">
                                                                {qIdx + 1}. {q.title}
                                                            </p>
                                                            <p className="flex items-start gap-1.5 text-sm text-zinc-600 dark:text-zinc-300 mt-1 whitespace-pre-line leading-relaxed">
                                                                <span className="text-brand-navy/80 dark:text-brand-navy-light/80 shrink-0 leading-relaxed">⚀</span>
                                                                <span>{formatFeedbackQuestionText(q.prompt, selectedAthlete.name)}</span>
                                                            </p>
                                                        </div>

                                                        {hasRating && (
                                                            <div className="inline-flex flex-col gap-1.5 w-fit">
                                                                <div className="flex items-center gap-2">
                                                                    {[1, 2, 3, 4, 5].map((num) => {
                                                                        const selected = ans.rating === num;
                                                                        return (
                                                                            <button
                                                                                key={num}
                                                                                type="button"
                                                                                onClick={() =>
                                                                                    setAnswers((prev) => ({
                                                                                        ...prev,
                                                                                        [q.id]: {
                                                                                            ...prev[q.id],
                                                                                            rating: selected ? undefined : num,
                                                                                        },
                                                                                    }))
                                                                                }
                                                                                className={cn(
                                                                                    "w-11 h-10 rounded-xl text-sm font-black border transition-all cursor-pointer",
                                                                                    selected
                                                                                        ? "bg-brand-navy text-white border-brand-navy shadow-sm scale-105"
                                                                                        : "bg-zinc-50 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400"
                                                                                )}
                                                                            >
                                                                                {num}
                                                                            </button>
                                                                        );
                                                                    })}
                                                                </div>
                                                                {section.scaleLabel && (() => {
                                                                    const parts = section.scaleLabel.split("/").map((p) =>
                                                                        p.replace(/^\s*[15]\s*[:.]\s*/, "").replace(/^전혀\s*/, "").trim()
                                                                    );
                                                                    if (parts.length >= 2 && parts[0] && parts[1]) {
                                                                        return (
                                                                            <div className="flex items-center justify-between gap-1.5 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                                                                                <span className="shrink-0">{parts[0]}</span>
                                                                                <div className="flex-1 flex items-center text-zinc-300 dark:text-zinc-600 min-w-[20px]">
                                                                                    <span className="text-[10px] leading-none">‹</span>
                                                                                    <div className="flex-1 h-px bg-zinc-300 dark:bg-zinc-600" />
                                                                                    <span className="text-[10px] leading-none">›</span>
                                                                                </div>
                                                                                <span className="shrink-0">{parts[1]}</span>
                                                                            </div>
                                                                        );
                                                                    }
                                                                    return (
                                                                        <p className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500 text-right">
                                                                            ({section.scaleLabel})
                                                                        </p>
                                                                    );
                                                                })()}
                                                            </div>
                                                        )}

                                                        {hasText && (
                                                            <div className="space-y-2">
                                                                {q.type === "rating_and_text" && q.textHint && (
                                                                    <p className="flex items-start gap-1.5 text-sm text-zinc-600 dark:text-zinc-300 whitespace-pre-line leading-relaxed">
                                                                        <span className="text-brand-navy/80 dark:text-brand-navy-light/80 shrink-0 leading-relaxed">⚀</span>
                                                                        <span>{formatFeedbackQuestionText(q.textHint, selectedAthlete.name)}</span>
                                                                    </p>
                                                                )}
                                                                <textarea
                                                                    rows={3}
                                                                    value={ans.text || ""}
                                                                    onChange={(e) =>
                                                                        setAnswers((prev) => ({
                                                                            ...prev,
                                                                            [q.id]: {
                                                                                ...prev[q.id],
                                                                                text: e.target.value,
                                                                            },
                                                                        }))
                                                                    }
                                                                    placeholder="최대한 상세히 작성해 주세요."
                                                                    className="w-full px-3.5 py-2.5 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-800/70 text-sm text-zinc-800 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-brand-navy/30 resize-y"
                                                                />
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>

                                        {/* Section Attachments (Write Mode) */}
                                        <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 space-y-3">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-xs font-bold text-zinc-500 dark:text-zinc-400">
                                                    첨부파일 (이미지 · 영상 · PDF)
                                                </span>
                                                <label className={cn(
                                                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer",
                                                    uploadingSectionId === section.id
                                                        ? "bg-zinc-100 text-zinc-400 border-zinc-200 cursor-wait"
                                                        : "bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700 hover:border-brand-navy hover:text-brand-navy"
                                                )}>
                                                    {uploadingSectionId === section.id ? (
                                                        <Loader2 size={13} className="animate-spin" />
                                                    ) : (
                                                        <Paperclip size={13} />
                                                    )}
                                                    <span>{uploadingSectionId === section.id ? "업로드 중..." : "파일 첨부"}</span>
                                                    <input
                                                        type="file"
                                                        multiple
                                                        accept="image/*,video/*,.pdf"
                                                        disabled={uploadingSectionId === section.id}
                                                        className="hidden"
                                                        onChange={(e) => {
                                                            handleSectionFileUpload(section.id, e.target.files);
                                                            e.target.value = "";
                                                        }}
                                                    />
                                                </label>
                                            </div>

                                            {(sectionAttachments[section.id]?.length || 0) > 0 && (
                                                <SectionMediaCarousel
                                                    items={sectionAttachments[section.id] || []}
                                                    onRemove={(idx) =>
                                                        setSectionAttachments((prev) => ({
                                                            ...prev,
                                                            [section.id]: (prev[section.id] || []).filter((_, i) => i !== idx),
                                                        }))
                                                    }
                                                />
                                            )}
                                        </div>
                                    </section>
                                ))}

                                <div className="flex justify-end">
                                    <button
                                        type="button"
                                        disabled={saving}
                                        onClick={handleSaveResponse}
                                        className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-brand-navy hover:bg-brand-navy/90 text-white text-sm font-bold shadow-md transition-all cursor-pointer disabled:opacity-50"
                                    >
                                        {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                                        {myResponseByAthleteId.has(selectedAthlete.id) ? "수정 저장" : "피드백 저장"}
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/70 dark:border-zinc-800 p-10 text-center text-sm text-zinc-400">
                                위에서 작성할 선수를 선택해주세요.
                            </div>
                        )}
                    </div>
                )}

                {/* TAB 2: OVERVIEW (ADMIN / HQ) */}
                {activeTab === "overview" && (isSuperAdmin || isHQ) && (
                    <div className="space-y-4">
                        <div className="relative w-full">
                            <Search size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" />
                            <input
                                type="text"
                                value={overviewSearch}
                                onChange={(e) => setOverviewSearch(e.target.value)}
                                placeholder="선수 또는 코치 이름으로 검색..."
                                className="w-full pl-12 pr-6 py-4 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-base font-medium focus:outline-none focus:ring-2 focus:ring-brand-navy/40 shadow-sm transition-all placeholder:text-zinc-400"
                            />
                        </div>

                        {loadingResponses ? (
                            <div className="py-12 flex justify-center">
                                <Loader2 className="w-6 h-6 animate-spin text-brand-navy" />
                            </div>
                        ) : filteredOverviewResponses.length === 0 ? (
                            <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/70 dark:border-zinc-800 p-12 text-center text-sm text-zinc-400">
                                {periodLabel}에 등록된 정기 피드백이 없습니다.
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {filteredOverviewResponses.map((resp) => {
                                    const isExpanded = expandedResponseId === resp.id;
                                    const respSections = template.sections.filter((sec) => {
                                        if (resp.coachType === "trainer") {
                                            return sec.audience === "trainer" || sec.audience === "common";
                                        }
                                        return sec.audience === "coach" || sec.audience === "common";
                                    });
                                    return (
                                        <div
                                            key={resp.id}
                                            className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/70 dark:border-zinc-800 shadow-sm overflow-hidden"
                                        >
                                            <div
                                                onClick={() => setExpandedResponseId(isExpanded ? null : resp.id)}
                                                className="p-4 sm:p-5 flex items-center justify-between gap-3 cursor-pointer hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40 transition-colors"
                                            >
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="text-sm sm:text-base font-black text-zinc-900 dark:text-zinc-50">
                                                        {resp.athleteName}
                                                    </span>
                                                    <span
                                                        className={cn(
                                                            "text-[11px] font-bold px-2 py-0.5 rounded-full",
                                                            resp.coachType === "trainer"
                                                                ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
                                                                : "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                                                        )}
                                                    >
                                                        {resp.coachName} ({resp.coachType === "trainer" ? "트레이너" : "코치"})
                                                    </span>
                                                    <span className="text-[11px] text-zinc-400">
                                                        {new Date(resp.updatedAt).toLocaleDateString("ko-KR")}
                                                    </span>
                                                </div>
                                                <div className="flex items-center gap-2 shrink-0">
                                                    <span className="text-xs font-bold text-brand-navy dark:text-brand-navy-light">
                                                        {isExpanded ? "접기" : "내용 보기"}
                                                    </span>
                                                </div>
                                            </div>

                                            {isExpanded && (
                                                <div className="px-4 sm:px-6 pb-6 pt-3 border-t border-zinc-100 dark:border-zinc-800 space-y-5">
                                                    {isSuperAdmin && (
                                                        <div className="flex items-center justify-end gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setSelectedAthlete({
                                                                        id: resp.athleteId,
                                                                        name: resp.athleteName,
                                                                    });
                                                                    setEditingResponseMeta({
                                                                        coachId: resp.coachId,
                                                                        coachName: resp.coachName,
                                                                        coachType: resp.coachType,
                                                                        athleteId: resp.athleteId,
                                                                    });
                                                                    setActiveTab("write");
                                                                }}
                                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-brand-navy hover:text-white transition-colors cursor-pointer"
                                                            >
                                                                <Edit2 size={13} />
                                                                수정
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDeleteResponse(resp.id)}
                                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors cursor-pointer"
                                                            >
                                                                <Trash2 size={13} />
                                                                삭제
                                                            </button>
                                                        </div>
                                                    )}
                                                    {respSections.map((sec) => (
                                                        <div key={sec.id} className="space-y-3">
                                                            <h4 className="text-xs font-black text-zinc-500 uppercase tracking-wide">
                                                                {sec.title}
                                                            </h4>
                                                            <div className="space-y-3">
                                                                {sec.questions.map((q, qIdx) => {
                                                                    const a = resp.answers?.[q.id];
                                                                    return (
                                                                        <div
                                                                            key={q.id}
                                                                            className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800 space-y-1.5"
                                                                        >
                                                                            <div className="flex items-center justify-between gap-2">
                                                                                <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                                                                                    {qIdx + 1}. {q.title}
                                                                                </p>
                                                                                {typeof a?.rating === "number" && (
                                                                                    <span className="text-xs font-black px-2.5 py-0.5 rounded-full bg-brand-navy text-white">
                                                                                        {a.rating}점
                                                                                    </span>
                                                                                )}
                                                                            </div>
                                                                            {a?.text ? (
                                                                                <p className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 whitespace-pre-line leading-relaxed">
                                                                                    {a.text}
                                                                                </p>
                                                                            ) : (
                                                                                typeof a?.rating !== "number" && (
                                                                                    <p className="text-xs text-zinc-400">미입력</p>
                                                                                )
                                                                            )}
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>
                                                            {(resp.sectionAttachments?.[sec.id]?.length || 0) > 0 && (
                                                                <div className="pt-2">
                                                                    <SectionMediaCarousel items={resp.sectionAttachments?.[sec.id] || []} />
                                                                </div>
                                                            )}
                                                        </div>
                                                    ))}
                                                    {/* Render any answers from removed/renamed questions if present */}
                                                    {Object.entries(resp.answers || {})
                                                        .filter(([qId]) => !questionLookup.has(qId))
                                                        .map(([qId, a]) => (
                                                            <div key={qId} className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 text-xs">
                                                                <span className="font-bold text-zinc-500">(이전 질문)</span>{" "}
                                                                {typeof a.rating === "number" && `[${a.rating}점] `}
                                                                {a.text || ""}
                                                            </div>
                                                        ))}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}

                {/* TAB 3: TEMPLATE SETTINGS (SUPER ADMIN & HQ) */}
                {activeTab === "settings" && (isSuperAdmin || isHQ) && (
                    <div className="space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/70 dark:border-zinc-800 p-4 sm:p-5 shadow-sm">
                            <p className="text-xs sm:text-sm font-semibold text-zinc-600 dark:text-zinc-300">
                                질문지 섹션별로 객관식(1~5점)·주관식 질문을 설정할 수 있습니다.
                            </p>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (window.confirm("설문지를 기본 초안으로 되돌리시겠습니까? (저장 버튼을 눌러야 반영됩니다)")) {
                                            setDraftTemplate(JSON.parse(JSON.stringify(DEFAULT_REGULAR_FEEDBACK_TEMPLATE)));
                                        }
                                    }}
                                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                                >
                                    <RotateCcw size={14} />
                                    초안 복원
                                </button>
                                <button
                                    type="button"
                                    disabled={savingTemplate}
                                    onClick={handleSaveTemplate}
                                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-brand-navy text-white hover:bg-brand-navy/90 shadow-sm cursor-pointer disabled:opacity-50"
                                >
                                    {savingTemplate ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                                    설문지 저장
                                </button>
                            </div>
                        </div>

                        {draftTemplate.sections.map((sec, secIdx) => (
                            <section
                                key={sec.id}
                                className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/70 dark:border-zinc-800 p-5 sm:p-6 shadow-sm space-y-4"
                            >
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-4 border-b border-zinc-100 dark:border-zinc-800">
                                    <div>
                                        <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                                            질문지 섹션 제목 (대상: {sec.audience === "coach" ? "일반 코치" : sec.audience === "trainer" ? "트레이너 3명" : "공통"})
                                        </label>
                                        <input
                                            type="text"
                                            value={sec.title}
                                            onChange={(e) => updateSectionField(secIdx, { title: e.target.value })}
                                            className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm font-bold text-zinc-900 dark:text-zinc-100"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                                            점수 척도 안내 문구
                                        </label>
                                        <input
                                            type="text"
                                            value={sec.scaleLabel || ""}
                                            onChange={(e) => updateSectionField(secIdx, { scaleLabel: e.target.value })}
                                            placeholder="예: 1: 전혀 적합하지 않음 / 5: 매우 적합"
                                            className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm text-zinc-800 dark:text-zinc-100"
                                        />
                                    </div>
                                </div>

                                <div className="space-y-3">
                                    {sec.questions.map((q, qIdx) => (
                                        <div
                                            key={q.id}
                                            className="p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-700/80 bg-zinc-50/60 dark:bg-zinc-800/40 space-y-3"
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-xs font-black text-brand-navy dark:text-brand-navy-light">
                                                    질문 {qIdx + 1}
                                                </span>
                                                <div className="flex items-center gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => moveQuestion(secIdx, qIdx, -1)}
                                                        disabled={qIdx === 0}
                                                        className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 disabled:opacity-30 cursor-pointer"
                                                    >
                                                        <ArrowUp size={14} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => moveQuestion(secIdx, qIdx, 1)}
                                                        disabled={qIdx === sec.questions.length - 1}
                                                        className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 disabled:opacity-30 cursor-pointer"
                                                    >
                                                        <ArrowDown size={14} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => removeQuestion(secIdx, qIdx)}
                                                        className="p-1 rounded-lg text-zinc-400 hover:text-red-500 cursor-pointer"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                                <div className="sm:col-span-2">
                                                    <label className="block text-[11px] font-semibold text-zinc-400 mb-1">질문 소제목</label>
                                                    <input
                                                        type="text"
                                                        value={q.title}
                                                        onChange={(e) => updateQuestionField(secIdx, qIdx, { title: e.target.value })}
                                                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs sm:text-sm font-bold"
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-[11px] font-semibold text-zinc-400 mb-1">응답 형식</label>
                                                    <select
                                                        value={q.type}
                                                        onChange={(e) =>
                                                            updateQuestionField(secIdx, qIdx, { type: e.target.value as QuestionType })
                                                        }
                                                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-bold"
                                                    >
                                                        <option value="rating_and_text">객관식(1~5) + 주관식</option>
                                                        <option value="rating">객관식(1~5)만</option>
                                                        <option value="text">주관식만</option>
                                                    </select>
                                                </div>
                                            </div>

                                            <div>
                                                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                                                    {q.type === "text" ? "주관식 질문 내용" : "객관식 질문 내용"}
                                                </label>
                                                <textarea
                                                    rows={2}
                                                    value={q.prompt}
                                                    onChange={(e) => updateQuestionField(secIdx, qIdx, { prompt: e.target.value })}
                                                    className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs sm:text-sm"
                                                />
                                            </div>

                                            {q.type === "rating_and_text" && (
                                                <div>
                                                    <label className="block text-[11px] font-semibold text-zinc-400 mb-1">주관식 질문 내용</label>
                                                    <textarea
                                                        rows={2}
                                                        value={q.textHint || ""}
                                                        onChange={(e) => updateQuestionField(secIdx, qIdx, { textHint: e.target.value })}
                                                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs sm:text-sm"
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>

                                <button
                                    type="button"
                                    onClick={() => addQuestion(secIdx)}
                                    className="w-full py-2.5 rounded-2xl border-2 border-dashed border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-500 hover:border-brand-navy hover:text-brand-navy transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                                >
                                    <Plus size={14} />
                                    이 섹션에 질문 추가
                                </button>
                            </section>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
