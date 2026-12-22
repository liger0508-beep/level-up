"use client";

import React, { useState, useMemo, useEffect } from "react";
import { format } from "date-fns";
import { X, Calendar, Edit2, Trash2 } from "lucide-react";
import { cn, getKstDateStr } from "@/lib/utils";
import type { ScheduleEvent } from "./ScheduleCalendar";
import { DatePickerInput } from "@/components/ui/DatePickerInput";
import { AthleteSearch } from "@/components/ui/AthleteSearch";
import { createClient } from "@/lib/supabase/client";
import { updateEvent, deleteEvent } from "@/lib/schedule-sync";

interface ScheduleEventDialogProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (event: Omit<ScheduleEvent, "id">) => void;
    onDelete?: (id: string) => void;
    editEvent?: ScheduleEvent;
    initialDate?: Date;
    initialCoachName?: string;
    initialParticipants?: string[];
    currentCoachName?: string;
    currentRole?: "coach" | "athlete";
    currentUserName?: string;
    currentUserBranch?: string;
}

const EVENT_TYPES: { value: ScheduleEvent["type"]; label: string; color: string }[] = [
    { value: "analysis", label: "분석", color: "bg-orange-500" },
    { value: "lesson", label: "레슨", color: "bg-blue-500" },
    { value: "consultation", label: "상담", color: "bg-amber-500" },
    { value: "other", label: "기타", color: "bg-zinc-400" },
];

const ATHLETE_TIME_SLOTS = [
    { key: "09:00", label: "9시", start: "09:00", end: "10:00" },
    { key: "10:00", label: "10시", start: "10:00", end: "11:00" },
    { key: "11:00", label: "11시", start: "11:00", end: "12:00" },
    { key: "14:00", label: "14시", start: "14:00", end: "15:00" },
    { key: "15:00", label: "15시", start: "15:00", end: "16:00" },
    { key: "16:00", label: "16시", start: "16:00", end: "17:00" },
    { key: "17:00", label: "17시", start: "17:00", end: "18:00" },
];

const COACH_TIME_SLOTS = [
    { key: "08:00", label: "8시", start: "08:00", end: "09:00" },
    { key: "09:00", label: "9시", start: "09:00", end: "10:00" },
    { key: "10:00", label: "10시", start: "10:00", end: "11:00" },
    { key: "11:00", label: "11시", start: "11:00", end: "12:00" },
    { key: "13:00", label: "13시", start: "13:00", end: "14:00" },
    { key: "14:00", label: "14시", start: "14:00", end: "15:00" },
    { key: "15:00", label: "15시", start: "15:00", end: "16:00" },
    { key: "16:00", label: "16시", start: "16:00", end: "17:00" },
    { key: "17:00", label: "17시", start: "17:00", end: "18:00" },
    { key: "18:00", label: "18시", start: "18:00", end: "19:00" },
    { key: "19:00", label: "19시", start: "19:00", end: "20:00" },
    { key: "20:00", label: "20시", start: "20:00", end: "21:00" },
];

// Auto-generate title based on event type and participants
function autoTitle(type: ScheduleEvent["type"], participants: string[]): string {
    const typeLabel = EVENT_TYPES.find((t) => t.value === type)?.label || "예약";
    const namePart = participants.length > 0 ? (participants.length === 1 ? participants[0] : `${participants[0]} 외 ${participants.length - 1}명`) : "";
    if (type === "analysis") return namePart ? `[분석] ${namePart}` : "[분석]";
    if (type === "consultation") return namePart ? `[상담] ${namePart}` : "[상담]";
    if (type === "lesson") return namePart ? `${namePart} 레슨` : "레슨";
    return namePart ? `${namePart} 기타` : "기타";
}

export function ScheduleEventDialog({
    isOpen,
    onClose,
    onSave,
    onDelete,
    editEvent,
    initialDate,
    initialCoachName,
    initialParticipants,
    currentCoachName = "",
    currentRole = "coach",
    currentUserName = "",
    currentUserBranch = ""
}: ScheduleEventDialogProps) {
    const today = initialDate || new Date();
    const [title, setTitle] = useState("");
    const [titleManuallySet, setTitleManuallySet] = useState(false);
    const [eventType, setEventType] = useState<ScheduleEvent["type"]>("analysis");
    const [otherNote, setOtherNote] = useState("");
    const [isPrivateOther, setIsPrivateOther] = useState(false);
    const [date, setDate] = useState(format(today, "yyyy-MM-dd"));
    const [startSlot, setStartSlot] = useState<string | null>(null);
    const [endSlot, setEndSlot] = useState<string | null>(null);
    const [participants, setParticipants] = useState<string[]>([]);
    const [coachName, setCoachName] = useState("성시우 감독");
    const [coaches, setCoaches] = useState<{ id: string; name: string; branch?: string; role?: string; status?: string }[]>([]);
    const [occupiedSlots, setOccupiedSlots] = useState<string[]>([]);
    const [blockedSlots, setBlockedSlots] = useState<string[]>([]);
    const [dayBlockouts, setDayBlockouts] = useState<
        { id: string; coachId?: string; coachName: string; type: "recurring" | "specific_date"; dayOfWeek?: number; date?: string; allDay: boolean; slots?: string[]; reason?: string }[]
    >([]);
    const [dialogMode, setDialogMode] = useState<"booking" | "blockout">("booking");
    const [isBlockoutBusy, setIsBlockoutBusy] = useState(false);
    const [slotRefreshKey, setSlotRefreshKey] = useState(0);
    const [authUserRole, setAuthUserRole] = useState<string>("");
    const [customSlots, setCustomSlots] = useState<typeof COACH_TIME_SLOTS | null>(null);
    const [isLoadingSlots, setIsLoadingSlots] = useState(false);
    const [isSelectingRangeEnd, setIsSelectingRangeEnd] = useState(false);
    const [useCustomTime, setUseCustomTime] = useState(false);
    const [isTimeUnset, setIsTimeUnset] = useState(false);
    const [athleteAnalysisCount, setAthleteAnalysisCount] = useState<number>(0);
    const [upcomingPlayerSchedules, setUpcomingPlayerSchedules] = useState<
        { id: string; startTime: string; endTime?: string; title: string; type?: string; coachName: string; playerName: string }[]
    >([]);
    const [loadingUpcoming, setLoadingUpcoming] = useState(false);
    const [editingUpcomingId, setEditingUpcomingId] = useState<string | null>(null);
    const [upcomingBusyId, setUpcomingBusyId] = useState<string | null>(null);

    const canUseCustomTime = currentRole !== "athlete" && currentRole !== "parent";

    useEffect(() => {
        if (!isOpen || eventType !== "analysis" || participants.length === 0) {
            setUpcomingPlayerSchedules([]);
            return;
        }
        let cancelled = false;
        async function fetchUpcoming() {
            setLoadingUpcoming(true);
            try {
                const res = await fetch(
                    `/api/schedules?upcomingForAthletes=${encodeURIComponent(participants.join(","))}`,
                    { cache: "no-store" }
                );
                if (!res.ok) {
                    if (!cancelled) setUpcomingPlayerSchedules([]);
                    return;
                }
                const json = await res.json();
                if (!cancelled) {
                    setUpcomingPlayerSchedules(Array.isArray(json.upcoming) ? json.upcoming : []);
                }
            } catch (err) {
                console.error("Failed to fetch upcoming player schedules:", err);
                if (!cancelled) setUpcomingPlayerSchedules([]);
            } finally {
                if (!cancelled) setLoadingUpcoming(false);
            }
        }
        fetchUpcoming();
        return () => {
            cancelled = true;
        };
    }, [isOpen, eventType, participants]);

    useEffect(() => {
        const fetchCoaches = async () => {
            const supabase = createClient();
            const [{ data }, { data: authData }] = await Promise.all([
                supabase
                    .from("users")
                    .select("id, name, branch, role, status")
                    .in("role", ["coach", "admin", "headquarter"])
                    .order("name", { ascending: true }),
                supabase.auth.getUser(),
            ]);
            if (authData?.user) {
                const { data: me } = await supabase
                    .from("users")
                    .select("role")
                    .eq("id", authData.user.id)
                    .maybeSingle();
                if (me?.role) setAuthUserRole(me.role);
            }
            if (data) {
                setCoaches(
                    data.filter(
                        (c: any) =>
                            c.status !== "휴직" &&
                            c.status !== "퇴직" &&
                            c.name !== "슈퍼관리자"
                    )
                );
            }
        };
        fetchCoaches();
    }, []);

    const isSuperAdmin = useMemo(() => {
        const selfClean = (currentCoachName || currentUserName || "").replace(/ (감독|코치|프로)$/, "").trim();
        const matchedSelf = coaches.find(
            (c) => (c.name || "").replace(/ (감독|코치|프로)$/, "").trim() === selfClean
        );
        return (
            currentCoachName === "슈퍼관리자" ||
            currentUserName === "슈퍼관리자" ||
            authUserRole === "admin" ||
            matchedSelf?.role === "admin"
        );
    }, [currentCoachName, currentUserName, authUserRole, coaches]);

    const availableCoaches = useMemo(() => {
        if (dialogMode === "booking" && eventType === "analysis") {
            return [{ id: "sung-siwoo", name: "성시우 감독", originalName: "성시우" }];
        }

        // For non-super-admin coaches/staff, show only themselves
        if (currentRole !== "athlete" && !isSuperAdmin) {
            const rawSelf = (initialCoachName || currentCoachName || currentUserName || "").trim();
            const cleanSelf = rawSelf.replace(/ (감독|코치|프로)$/, "").trim();
            if (cleanSelf) {
                const matched = coaches.find(
                    (c) =>
                        c.name === rawSelf ||
                        c.name === cleanSelf ||
                        c.name.replace(/ (감독|코치|프로)$/, "").trim() === cleanSelf
                );
                if (matched) {
                    return [{ id: matched.id, name: matched.name, originalName: matched.name }];
                }
                return [{ id: "self-coach", name: rawSelf, originalName: cleanSelf }];
            }
        }

        if (initialCoachName) {
            const list = coaches.map(c => ({ id: c.id, name: c.name, originalName: c.name }));
            if (!list.some(c => c.name === initialCoachName || c.originalName === initialCoachName)) {
                list.unshift({ id: "initial-coach", name: initialCoachName, originalName: initialCoachName });
            }
            return list;
        }

        // For lesson, consultation, other: exclude 슈퍼관리자 and ensure 성시우 is included
        const filtered = coaches.filter(c => c.name !== "슈퍼관리자");

        let resultList: { id: string; name: string; originalName: string }[];
        if (currentRole === "athlete" && currentUserBranch) {
            const branchCoaches = filtered.filter(c => c.branch === currentUserBranch || c.name === "성시우");
            resultList = (branchCoaches.length > 0 ? branchCoaches : filtered).map(c => ({
                id: c.id,
                name: c.name,
                originalName: c.name,
            }));
        } else {
            resultList = filtered.map(c => ({ id: c.id, name: c.name, originalName: c.name }));
        }

        if (!resultList.some(c => c.name === "성시우" || c.name === "성시우 감독" || c.originalName === "성시우")) {
            resultList.unshift({ id: "sung-siwoo", name: "성시우 감독", originalName: "성시우" });
        }

        return resultList;
    }, [dialogMode, eventType, currentRole, currentUserBranch, coaches, initialCoachName, isSuperAdmin, currentCoachName, currentUserName]);

    const resetForm = () => {
        setDialogMode("booking");
        setEditingUpcomingId(null);
        setIsTimeUnset(false);
        setTitle("");
        setTitleManuallySet(false);
        setEventType("analysis");
        setOtherNote("");
        setIsPrivateOther(false);
        setDate(format(today, "yyyy-MM-dd"));
        setStartSlot(null);
        setEndSlot(null);
        setIsSelectingRangeEnd(false);
        setCoachName(initialCoachName || "성시우 감독");
        if (initialParticipants && initialParticipants.length > 0) {
            setParticipants(initialParticipants);
        } else if (currentRole === "athlete" && currentUserName) {
            setParticipants([currentUserName]);
        } else {
            setParticipants([]);
        }
    };

    // Auto-update coach selection based on eventType and role
    useEffect(() => {
        if (initialCoachName) {
            setCoachName(initialCoachName);
            return;
        }
        if (dialogMode === "blockout") {
            if (!coachName) {
                if (currentRole === "coach" && currentCoachName && currentCoachName !== "슈퍼관리자") {
                    setCoachName(currentCoachName);
                } else if (availableCoaches.length > 0) {
                    setCoachName(availableCoaches[0].originalName || availableCoaches[0].name);
                }
            }
            return;
        }
        if (eventType === "analysis") {
            setCoachName("성시우 감독");
        } else {
            if (coachName === "성시우 감독" || coachName === "성시우" || !coachName) {
                if (currentRole === "coach" && currentCoachName && currentCoachName !== "슈퍼관리자") {
                    setCoachName(currentCoachName);
                } else if (availableCoaches.length > 0) {
                    setCoachName(availableCoaches[0].originalName || availableCoaches[0].name);
                } else {
                    setCoachName("");
                }
            }
        }
    }, [dialogMode, eventType, currentRole, currentCoachName, availableCoaches]);

    // Fetch occupied slots & coach blockouts for the selected coach on the given date
    useEffect(() => {
        if (!isOpen || !date || (!coachName && currentRole !== "athlete")) {
            setOccupiedSlots([]);
            setBlockedSlots([]);
            setDayBlockouts([]);
            return;
        }

        let isMounted = true;
        setIsLoadingSlots(true);

        const cleanCoach = coachName.replace(/ (감독|코치|프로)$/, '').trim();
        const athleteParam = currentRole === "athlete" && currentUserName ? `&athleteName=${encodeURIComponent(currentUserName)}` : "";
        const schedulePromise = fetch(`/api/schedules?coachName=${encodeURIComponent(cleanCoach)}&date=${date}&excludeId=${editEvent?.id || ""}${athleteParam}&_t=${Date.now()}`, { cache: "no-store" })
            .then((res) => res.json());
        const blockoutPromise = canUseCustomTime && cleanCoach
            ? fetch(`/api/schedule-manage/blockouts?coachName=${encodeURIComponent(cleanCoach)}&date=${date}&_t=${Date.now()}`, { cache: "no-store" })
                .then((res) => res.json())
                .catch(() => ({ blockouts: [] }))
            : Promise.resolve({ blockouts: [] });

        Promise.all([schedulePromise, blockoutPromise])
            .then(([data, bData]) => {
                if (isMounted) {
                    setOccupiedSlots(data.occupiedSlots || []);
                    setBlockedSlots(data.blockedSlots || []);
                    setDayBlockouts(Array.isArray(bData?.blockouts) ? bData.blockouts : []);
                    setCustomSlots(
                        Array.isArray(data.resolvedSlots) && data.resolvedSlots.length > 0
                            ? data.resolvedSlots
                            : null
                    );
                    if (typeof data.athleteAnalysisMonthlyCount === "number") {
                        setAthleteAnalysisCount(data.athleteAnalysisMonthlyCount);
                    }
                }
            })
            .catch((err) => {
                console.error("Failed to fetch occupied slots:", err);
                if (isMounted) {
                    setOccupiedSlots([]);
                    setBlockedSlots([]);
                    setDayBlockouts([]);
                    setCustomSlots(null);
                }
            })
            .finally(() => {
                if (isMounted) setIsLoadingSlots(false);
            });

        return () => {
            isMounted = false;
        };
    }, [isOpen, coachName, date, editEvent?.id, currentRole, currentUserName, canUseCustomTime, slotRefreshKey]);

    // If currently selected slot is occupied (athlete only), reset it
    useEffect(() => {
        if (!canUseCustomTime && startSlot && occupiedSlots.includes(startSlot)) {
            setStartSlot(null);
            setEndSlot(null);
        }
    }, [canUseCustomTime, occupiedSlots, startSlot]);

    // Effect to populate form when editEvent changes
    useEffect(() => {
        if (editEvent) {
            setTitle(editEvent.title);
            setTitleManuallySet(true);
            setEventType(editEvent.type);
            if (editEvent.type === "other") {
                const isPriv = Boolean(editEvent.title?.includes("[비공개]"));
                setIsPrivateOther(isPriv);
                const cleanTitle = (editEvent.title || "").replace(/\s*\[비공개\]\s*/g, "").trim();
                const match = cleanTitle.match(/^기타 \((.*)\)$/);
                setOtherNote(match ? match[1] : (cleanTitle === "기타" ? "" : cleanTitle));
            } else {
                setOtherNote("");
                setIsPrivateOther(false);
            }
            setDate(format(editEvent.start, "yyyy-MM-dd"));
            const s = format(editEvent.start, "HH:mm");
            const e = format(editEvent.end, "HH:mm");
            if (editEvent.type === "other" && s === "00:00" && e === "00:00") {
                setIsTimeUnset(true);
                setStartSlot(null);
                setEndSlot(null);
                setUseCustomTime(false);
            } else {
                setIsTimeUnset(false);
                setStartSlot(s);
                setEndSlot(e === s ? null : e);
                const slotsToCheck = customSlots || (currentRole === "athlete" ? ATHLETE_TIME_SLOTS : COACH_TIME_SLOTS);
                const matchesPreset = slotsToCheck.some((sl) => sl.start === s) && (!e || e === s || slotsToCheck.some((sl) => sl.end === e));
                setUseCustomTime(canUseCustomTime && !matchesPreset);
            }
            setIsSelectingRangeEnd(false);
            setParticipants(editEvent.participantName ? editEvent.participantName.split(", ") : []);
            const cName = editEvent.coachName === "성시우" ? "성시우 감독" : (editEvent.coachName || "");
            setCoachName(cName);
        } else {
            resetForm();
        }
    }, [editEvent, isOpen, initialDate, currentRole, currentUserName]);

    // Auto-title: update whenever type or participants change, unless user manually typed
    const effectiveTitle = useMemo(() => {
        if (eventType === "other") {
            const suffix = isPrivateOther ? " [비공개]" : "";
            return otherNote.trim() ? `기타 (${otherNote.trim()})${suffix}` : `기타${suffix}`;
        }
        if (titleManuallySet && title) return title;
        return autoTitle(eventType, participants);
    }, [eventType, otherNote, isPrivateOther, participants, title, titleManuallySet]);

    const handleTitleChange = (val: string) => {
        setTitle(val);
        setTitleManuallySet(val.length > 0);
    };

    const removeParticipant = (name: string) => {
        setParticipants((prev) => prev.filter((p) => p !== name));
    };

    const activeTimeSlots = customSlots || (currentRole === "athlete" ? ATHLETE_TIME_SLOTS : COACH_TIME_SLOTS);

    const cleanSelectedCoach = coachName.replace(/ (감독|코치|프로)$/, '').trim();
    const hasSpecificAllDayBlock = dayBlockouts.some((b) => b.type === "specific_date" && b.allDay);
    const hasRecurringForDay = dayBlockouts.some((b) => b.type === "recurring");
    const isAllDayBlocked =
        hasSpecificAllDayBlock ||
        hasRecurringForDay ||
        (activeTimeSlots.length > 0 && activeTimeSlots.every((s) => blockedSlots.includes(s.start)));

    const handleUnblockSingleSlot = async (slotStart: string) => {
        if (!cleanSelectedCoach || !date || isBlockoutBusy) return;
        const prevBlocked = blockedSlots;
        const prevOccupied = occupiedSlots;
        const prevDayBlockouts = dayBlockouts;
        const allSlotKeys = activeTimeSlots.map((s) => s.start);

        setBlockedSlots((prev) => prev.filter((s) => s !== slotStart));
        setOccupiedSlots((prev) => prev.filter((s) => s !== slotStart));
        setDayBlockouts((prev) =>
            prev
                .map((b) => {
                    const base = b.allDay ? allSlotKeys : (b.slots || []);
                    const nextSlots = base.filter((s) => s !== slotStart);
                    return { ...b, allDay: false, slots: nextSlots };
                })
                .filter((b) => (b.slots?.length || 0) > 0)
        );
        setIsBlockoutBusy(true);
        try {
            const res = await fetch("/api/schedule-manage/blockouts", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "unblockSlot",
                    coachName: cleanSelectedCoach,
                    date,
                    slot: slotStart,
                    allSlotKeys,
                }),
            });
            if (!res.ok) {
                setBlockedSlots(prevBlocked);
                setOccupiedSlots(prevOccupied);
                setDayBlockouts(prevDayBlockouts);
                alert("휴무 해제에 실패했습니다.");
                return;
            }
            const json = await res.json().catch(() => null);
            if (Array.isArray(json?.dayBlockouts)) {
                setDayBlockouts(json.dayBlockouts);
            }
        } catch (err) {
            setBlockedSlots(prevBlocked);
            setOccupiedSlots(prevOccupied);
            setDayBlockouts(prevDayBlockouts);
            console.error("Failed to unblock slot:", err);
            alert("휴무 해제 중 오류가 발생했습니다.");
        } finally {
            setIsBlockoutBusy(false);
        }
    };

    const handleToggleBlockoutSlot = async (slotStart: string) => {
        if (!cleanSelectedCoach || !date || isBlockoutBusy) return;
        const isBlocked = blockedSlots.includes(slotStart);
        if (isBlocked) {
            await handleUnblockSingleSlot(slotStart);
            return;
        }
        const prevBlocked = blockedSlots;
        const prevOccupied = occupiedSlots;
        const prevDayBlockouts = dayBlockouts;

        setBlockedSlots((prev) => (prev.includes(slotStart) ? prev : [...prev, slotStart]));
        setOccupiedSlots((prev) => (prev.includes(slotStart) ? prev : [...prev, slotStart]));
        setIsBlockoutBusy(true);
        try {
            const res = await fetch("/api/schedule-manage/blockouts", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    coachName: cleanSelectedCoach,
                    type: "specific_date",
                    date,
                    allDay: false,
                    slots: [slotStart],
                    reason: "일정 불가",
                    createdBy: currentUserName || currentCoachName || cleanSelectedCoach,
                }),
            });
            if (!res.ok) {
                setBlockedSlots(prevBlocked);
                setOccupiedSlots(prevOccupied);
                setDayBlockouts(prevDayBlockouts);
                alert("휴무 설정에 실패했습니다.");
                return;
            }
            const json = await res.json().catch(() => null);
            if (json?.rule) {
                setDayBlockouts((prev) => [json.rule, ...prev]);
            }
        } catch (err) {
            setBlockedSlots(prevBlocked);
            setOccupiedSlots(prevOccupied);
            setDayBlockouts(prevDayBlockouts);
            console.error("Failed to block slot:", err);
            alert("휴무 설정 중 오류가 발생했습니다.");
        } finally {
            setIsBlockoutBusy(false);
        }
    };

    const handleToggleAllDayBlockout = async () => {
        if (!cleanSelectedCoach || !date || isBlockoutBusy) return;
        const prevBlocked = blockedSlots;
        const prevOccupied = occupiedSlots;
        const prevDayBlockouts = dayBlockouts;
        const allSlotKeys = activeTimeSlots.map((s) => s.start);
        const turningOff = isAllDayBlocked;

        if (turningOff) {
            setOccupiedSlots((prev) => prev.filter((s) => !prevBlocked.includes(s)));
            setBlockedSlots([]);
            setDayBlockouts([]);
        } else {
            setBlockedSlots((prev) => Array.from(new Set([...prev, ...allSlotKeys])));
            setOccupiedSlots((prev) => Array.from(new Set([...prev, ...allSlotKeys])));
        }
        setIsBlockoutBusy(true);
        try {
            if (turningOff) {
                if (prevDayBlockouts.some((b) => b.type === "specific_date")) {
                    await fetch("/api/schedule-manage/blockouts", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            action: "clearDateSpecific",
                            coachName: cleanSelectedCoach,
                            date,
                        }),
                    });
                }
                const recurringRules = prevDayBlockouts.filter((b) => b.type === "recurring");
                for (const r of recurringRules) {
                    await fetch("/api/schedule-manage/blockouts", {
                        method: "DELETE",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ id: r.id }),
                    });
                }
            } else {
                const res = await fetch("/api/schedule-manage/blockouts", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        coachName: cleanSelectedCoach,
                        type: "specific_date",
                        date,
                        allDay: true,
                        reason: "일정 불가",
                        createdBy: currentUserName || currentCoachName || cleanSelectedCoach,
                    }),
                });
                if (!res.ok) {
                    setBlockedSlots(prevBlocked);
                    setOccupiedSlots(prevOccupied);
                    setDayBlockouts(prevDayBlockouts);
                    alert("전체 휴무 설정에 실패했습니다.");
                    return;
                }
                const json = await res.json().catch(() => null);
                if (json?.rule) {
                    setDayBlockouts((prev) => [json.rule, ...prev]);
                }
            }
        } catch (err) {
            setBlockedSlots(prevBlocked);
            setOccupiedSlots(prevOccupied);
            setDayBlockouts(prevDayBlockouts);
            console.error("Failed to toggle all-day blockout:", err);
            alert("전체 휴무 설정 중 오류가 발생했습니다.");
        } finally {
            setIsBlockoutBusy(false);
        }
    };

    const handleToggleRecurringBlockout = async () => {
        if (!cleanSelectedCoach || !date || isBlockoutBusy) return;
        const prevBlocked = blockedSlots;
        const prevOccupied = occupiedSlots;
        const prevDayBlockouts = dayBlockouts;
        const allSlotKeys = activeTimeSlots.map((s) => s.start);
        const recurringRules = prevDayBlockouts.filter((b) => b.type === "recurring");
        const turningOff = recurringRules.length > 0;

        if (turningOff) {
            const remainingSpecific = prevDayBlockouts.filter((b) => b.type !== "recurring");
            const remainingBlocked = new Set<string>();
            remainingSpecific.forEach((b) => {
                if (b.allDay) {
                    allSlotKeys.forEach((k) => remainingBlocked.add(k));
                } else if (Array.isArray(b.slots)) {
                    b.slots.forEach((k) => remainingBlocked.add(k));
                }
            });
            const nextBlockedArr = Array.from(remainingBlocked);
            setOccupiedSlots((prev) => [
                ...prev.filter((s) => !prevBlocked.includes(s)),
                ...nextBlockedArr,
            ]);
            setBlockedSlots(nextBlockedArr);
            setDayBlockouts(remainingSpecific);
        } else {
            setBlockedSlots((prev) => Array.from(new Set([...prev, ...allSlotKeys])));
            setOccupiedSlots((prev) => Array.from(new Set([...prev, ...allSlotKeys])));
        }

        setIsBlockoutBusy(true);
        try {
            if (turningOff) {
                for (const r of recurringRules) {
                    await fetch("/api/schedule-manage/blockouts", {
                        method: "DELETE",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ id: r.id }),
                    });
                }
            } else {
                const [y, m, d] = date.split("-").map(Number);
                const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
                const res = await fetch("/api/schedule-manage/blockouts", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        coachName: cleanSelectedCoach,
                        type: "recurring",
                        dayOfWeek,
                        allDay: true,
                        reason: "정기 휴무",
                        createdBy: currentUserName || currentCoachName || cleanSelectedCoach,
                    }),
                });
                if (!res.ok) {
                    setBlockedSlots(prevBlocked);
                    setOccupiedSlots(prevOccupied);
                    setDayBlockouts(prevDayBlockouts);
                    alert("반복 휴무 설정에 실패했습니다.");
                    return;
                }
                const json = await res.json().catch(() => null);
                if (json?.rule) {
                    setDayBlockouts((prev) => [json.rule, ...prev]);
                }
            }
        } catch (err) {
            setBlockedSlots(prevBlocked);
            setOccupiedSlots(prevOccupied);
            setDayBlockouts(prevDayBlockouts);
            console.error("Failed to toggle recurring blockout:", err);
            alert("반복 휴무 설정 중 오류가 발생했습니다.");
        } finally {
            setIsBlockoutBusy(false);
        }
    };

    // Time slot logic (athlete: 1 slot toggle, coach/admin: 2-click continuous range -> single card)
    const handleSlotClick = async (slot: typeof COACH_TIME_SLOTS[0]) => {
        if (dialogMode === "blockout") {
            await handleToggleBlockoutSlot(slot.start);
            return;
        }
        if (canUseCustomTime && blockedSlots.includes(slot.start)) {
            if (window.confirm("해당 시간의 휴무를 해제하시겠습니까?")) {
                await handleUnblockSingleSlot(slot.start);
            }
            return;
        }
        setIsTimeUnset(false);
        if (currentRole === "athlete") {
            if (startSlot === slot.start) {
                setStartSlot(null);
                setEndSlot(null);
            } else {
                setStartSlot(slot.start);
                setEndSlot(slot.end);
            }
            return;
        }

        // Coach / Admin: continuous range selection
        if (!startSlot || !isSelectingRangeEnd) {
            setStartSlot(slot.start);
            setEndSlot(slot.end);
            setIsSelectingRangeEnd(true);
            return;
        }

        if (startSlot === slot.start && endSlot === slot.end) {
            setStartSlot(null);
            setEndSlot(null);
            setIsSelectingRangeEnd(false);
            return;
        }

        const idxA = activeTimeSlots.findIndex((s) => s.start === startSlot);
        const idxB = activeTimeSlots.findIndex((s) => s.start === slot.start);
        if (idxA !== -1 && idxB !== -1) {
            const minIdx = Math.min(idxA, idxB);
            const maxIdx = Math.max(idxA, idxB);
            setStartSlot(activeTimeSlots[minIdx].start);
            setEndSlot(activeTimeSlots[maxIdx].end);
            setIsSelectingRangeEnd(false);
        } else {
            setStartSlot(slot.start);
            setEndSlot(slot.end);
            setIsSelectingRangeEnd(false);
        }
    };

    const timeLabel = useMemo(() => {
        if (eventType === "other" && isTimeUnset) return "시간 미설정";
        if (!startSlot) return "시간을 선택하세요";
        const effectiveEnd = endSlot || startSlot;
        const covered = activeTimeSlots.filter((s) => s.start >= startSlot && s.end <= effectiveEnd);
        if (covered.length > 1) {
            return `${startSlot} ~ ${effectiveEnd} (${covered.length}타임 연속)`;
        }
        const matched = activeTimeSlots.find((s) => s.start === startSlot);
        if (matched) return `${matched.label} (${matched.start} ~ ${matched.end})`;
        return `${startSlot} ~ ${effectiveEnd}`;
    }, [startSlot, endSlot, activeTimeSlots, eventType, isTimeUnset]);

    const isAthleteAnalysisLimitReached =
        currentRole === "athlete" && eventType === "analysis" && athleteAnalysisCount >= 2;

    const handleStartEditUpcoming = (item: {
        id: string;
        startTime: string;
        endTime?: string;
        title: string;
        type?: string;
        coachName: string;
        playerName: string;
    }) => {
        setEditingUpcomingId(item.id);
        setTitle(item.title);
        setTitleManuallySet(true);
        if (item.type && ["analysis", "lesson", "consultation", "other"].includes(item.type)) {
            setEventType(item.type as ScheduleEvent["type"]);
        }
        const startD = new Date(item.startTime);
        const kstStart = new Date(startD.toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
        const yyyy = kstStart.getFullYear();
        const mm = String(kstStart.getMonth() + 1).padStart(2, "0");
        const dd = String(kstStart.getDate()).padStart(2, "0");
        const sh = String(kstStart.getHours()).padStart(2, "0");
        const sm = String(kstStart.getMinutes()).padStart(2, "0");
        const s = `${sh}:${sm}`;
        setDate(`${yyyy}-${mm}-${dd}`);
        setStartSlot(s);

        let e = s;
        if (item.endTime) {
            const endD = new Date(item.endTime);
            const kstEnd = new Date(endD.toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
            if (!Number.isNaN(kstEnd.getTime())) {
                e = `${String(kstEnd.getHours()).padStart(2, "0")}:${String(kstEnd.getMinutes()).padStart(2, "0")}`;
            }
        }
        setEndSlot(e === s ? null : e);
        setIsSelectingRangeEnd(false);

        const slotsToCheck = customSlots || (currentRole === "athlete" ? ATHLETE_TIME_SLOTS : COACH_TIME_SLOTS);
        const matchesPreset = slotsToCheck.some((sl) => sl.start === s) && (!e || e === s || slotsToCheck.some((sl) => sl.end === e));
        setUseCustomTime(canUseCustomTime && !matchesPreset);

        const cName = item.coachName === "성시우" ? "성시우 감독" : (item.coachName && item.coachName !== "-" ? item.coachName : "");
        if (cName) setCoachName(cName);
    };

    const handleDeleteUpcoming = async (id: string) => {
        if (!window.confirm("이 예약을 삭제하시겠습니까?")) return;
        setUpcomingBusyId(id);
        try {
            const ok = await deleteEvent(id);
            if (ok) {
                setUpcomingPlayerSchedules((prev) => prev.filter((item) => item.id !== id));
                if (editingUpcomingId === id) {
                    resetForm();
                }
            } else {
                alert("예약 삭제에 실패했습니다.");
            }
        } finally {
            setUpcomingBusyId(null);
        }
    };

    const handleSave = async () => {
        const finalTitle = effectiveTitle;
        if (isAthleteAnalysisLimitReached) {
            alert("분석 예약은 한 달에 2회까지만 가능합니다.");
            return;
        }
        const isUnsetOther = eventType === "other" && isTimeUnset;
        if (!isUnsetOther && !startSlot) {
            alert("시간을 선택해주세요.");
            return;
        }
        if (!isUnsetOther && useCustomTime && (!endSlot || endSlot <= startSlot!)) {
            alert("종료 시간은 시작 시간보다 뒤여야 합니다.");
            return;
        }
        if (currentRole === "athlete" && !coachName) {
            alert("담당 코치를 선택해주세요.");
            return;
        }
        if (currentRole === "athlete" && startSlot && occupiedSlots.includes(startSlot)) {
            alert("선택하신 시간대에 코치의 기존 일정이 있어 예약할 수 없습니다.");
            return;
        }
        if (currentRole !== "athlete" && eventType !== "other" && participants.length === 0) {
            alert("참여 선수를 검색하여 선택해주세요.");
            return;
        }
        const startStr = isUnsetOther ? "00:00" : startSlot!;
        const end = isUnsetOther ? "00:00" : (endSlot || startSlot!);
        const cleanCoach = (coachName || "").replace(/ 감독$/, "").trim();
        const startObj = new Date(`${date}T${startStr}:00+09:00`);
        const endObj = new Date(`${date}T${end}:00+09:00`);

        if (editingUpcomingId) {
            setUpcomingBusyId(editingUpcomingId);
            try {
                const ok = await updateEvent({
                    id: editingUpcomingId,
                    title: finalTitle,
                    type: eventType,
                    start: startObj,
                    end: endObj,
                    participantName: participants.join(", ") || undefined,
                    coachName: cleanCoach || undefined,
                });
                if (ok) {
                    setUpcomingPlayerSchedules((prev) =>
                        prev
                            .map((item) =>
                                item.id === editingUpcomingId
                                    ? {
                                          ...item,
                                          title: finalTitle,
                                          type: eventType,
                                          startTime: startObj.toISOString(),
                                          endTime: endObj.toISOString(),
                                          coachName: cleanCoach || item.coachName,
                                      }
                                    : item
                            )
                            .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
                    );
                    alert("예약이 수정되었습니다.");
                    resetForm();
                } else {
                    alert("예약 수정에 실패했습니다.");
                }
            } finally {
                setUpcomingBusyId(null);
            }
            return;
        }

        onSave({
            title: finalTitle,
            type: eventType,
            start: startObj,
            end: endObj,
            participantName: participants.join(", ") || undefined,
            coachName: cleanCoach || undefined,
        });
        resetForm();
        onClose();
    };

    if (!isOpen) return null;

    const isAthleteEditOnly = currentRole === "athlete";
    const isUnsetOtherSelected = eventType === "other" && isTimeUnset;
    const isSlotOccupied = Boolean(!isUnsetOtherSelected && startSlot && occupiedSlots.includes(startSlot));
    const isInvalidCustomRange = Boolean(!isUnsetOtherSelected && useCustomTime && startSlot && (!endSlot || endSlot <= startSlot));
    const isSaveDisabled = Boolean(
        (isAthleteEditOnly && !editEvent) ||
        !effectiveTitle ||
        (!isUnsetOtherSelected && !startSlot) ||
        isInvalidCustomRange ||
        (currentRole === "athlete" && (!coachName || isSlotOccupied)) ||
        (currentRole !== "athlete" && eventType !== "other" && participants.length === 0)
    );

    const selfName = currentUserName || currentCoachName;
    const isSelfIncluded = Boolean(selfName && participants.includes(selfName));

    const inputCls = "w-full px-3 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-zinc-100 placeholder:text-zinc-400";

    return (
        <>
            <div className="fixed inset-0 bg-black/40 z-50 animate-in fade-in duration-300" onClick={onClose} />

            <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[calc(100%-2rem)] max-w-md max-h-[85vh] animate-in fade-in zoom-in-95 duration-200">
                <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl border border-zinc-200 dark:border-zinc-800 max-h-[85vh] flex flex-col">

                    {/* Header */}
                    <div className="flex-shrink-0 flex items-center justify-between gap-2 px-5 py-3.5 border-b border-zinc-100 dark:border-zinc-800">
                        {(editEvent || editingUpcomingId || !canUseCustomTime) ? (
                            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
                                {(editEvent || editingUpcomingId) ? (isAthleteEditOnly ? "일정 날짜·시간 변경" : "예약 수정") : "예약 등록"}
                            </h2>
                        ) : (
                            <div className="inline-flex items-center p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700">
                                <button
                                    type="button"
                                    onClick={() => setDialogMode("booking")}
                                    className={cn(
                                        "px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer",
                                        dialogMode === "booking"
                                            ? "bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 shadow-sm"
                                            : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                                    )}
                                >
                                    예약
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setDialogMode("blockout");
                                        setUseCustomTime(false);
                                    }}
                                    className={cn(
                                        "px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer",
                                        dialogMode === "blockout"
                                            ? "bg-brand-navy text-white shadow-sm"
                                            : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                                    )}
                                >
                                    휴무
                                </button>
                            </div>
                        )}
                        <div className="flex items-center gap-1.5 shrink-0">
                            {editingUpcomingId && (
                                <button
                                    type="button"
                                    onClick={resetForm}
                                    className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                                >
                                    수정 취소
                                </button>
                            )}
                            {dialogMode === "booking" && (
                                <button
                                    type="button"
                                    onClick={handleSave}
                                    disabled={isSaveDisabled || Boolean(upcomingBusyId)}
                                    title={!startSlot ? "시간을 선택해주세요" : (currentRole === "athlete" && !coachName) ? "담당 코치를 선택해주세요" : (currentRole === "athlete" && isSlotOccupied) ? "선택하신 시간대에 코치 일정이 있어 예약할 수 없습니다" : !effectiveTitle ? "선수 또는 제목을 입력해주세요" : ""}
                                    className={cn(
                                        "px-4 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-colors shadow-sm",
                                        !isSaveDisabled && !upcomingBusyId
                                            ? "bg-brand-red text-white hover:bg-brand-red-dark cursor-pointer"
                                            : "bg-zinc-200 text-zinc-400 dark:bg-zinc-800 dark:text-zinc-600 cursor-not-allowed"
                                    )}
                                >
                                    {(editEvent || editingUpcomingId) ? "수정" : "예약"}
                                </button>
                            )}
                            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer">
                                <X size={20} className="text-zinc-500" />
                            </button>
                        </div>
                    </div>

                    {/* Form (scrollable) */}
                    <div className="px-4 sm:px-5 py-3 pb-6 flex flex-col gap-3 overflow-y-auto flex-1 min-h-0">

                        {/* 1. Reservation type */}
                        {dialogMode === "booking" && (
                        <div>
                            <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-2">예약 유형</label>
                            <div className="grid grid-cols-4 gap-2">
                                {EVENT_TYPES.map((t) => (
                                    <button key={t.value} type="button" disabled={isAthleteEditOnly} onClick={() => !isAthleteEditOnly && setEventType(t.value)}
                                        className={cn(
                                            "h-[42px] flex items-center justify-center gap-1.5 px-2 rounded-xl border-2 transition-all text-xs font-semibold",
                                            eventType === t.value
                                                ? "border-brand-navy dark:border-brand-navy-light bg-brand-navy/5 dark:bg-brand-navy/20 text-brand-navy dark:text-brand-navy-light font-bold"
                                                : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400",
                                            isAthleteEditOnly ? "opacity-75 cursor-not-allowed" : "hover:border-zinc-300"
                                        )}>
                                        <span className={cn("w-2.5 h-2.5 rounded-full shrink-0", t.color)} />
                                        <span>{t.label}</span>
                                    </button>
                                ))}
                            </div>
                            {currentRole === "athlete" && eventType === "analysis" && (
                                <div
                                    className={cn(
                                        "mt-2 px-3 py-1.5 rounded-lg text-[11px] font-semibold border",
                                        isAthleteAnalysisLimitReached
                                            ? "bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800 text-red-600 dark:text-red-400"
                                            : "bg-blue-50/70 dark:bg-blue-950/20 border-blue-200/70 dark:border-blue-800/50 text-blue-700 dark:text-blue-300"
                                    )}
                                >
                                    {isAthleteAnalysisLimitReached
                                        ? `이번 달(${date.slice(0, 7)}) 분석 예약 2회를 모두 사용했습니다. (월 2회 제한)`
                                        : `이번 달(${date.slice(0, 7)}) 분석 예약: ${athleteAnalysisCount}/2회 사용`}
                                </div>
                            )}
                            {eventType === "other" && (
                                <div className="mt-2.5">
                                    <div className="flex items-center justify-between mb-1.5">
                                        <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                                            기타 내용 <span className="text-zinc-400 font-normal">(선택)</span>
                                        </label>
                                        <button
                                            type="button"
                                            disabled={isAthleteEditOnly}
                                            onClick={() => setIsPrivateOther((v) => !v)}
                                            className={cn(
                                                "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all cursor-pointer",
                                                isPrivateOther
                                                    ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900"
                                                    : "bg-white dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400",
                                                isAthleteEditOnly && "opacity-50 cursor-not-allowed"
                                            )}
                                        >
                                            <span>비공개</span>
                                        </button>
                                    </div>
                                    <input
                                        type="text"
                                        disabled={isAthleteEditOnly}
                                        value={otherNote}
                                        onChange={(e) => setOtherNote(e.target.value)}
                                        placeholder="내용을 입력하세요 (예: 외부 미팅, 장비 점검)"
                                        className={cn(inputCls, isAthleteEditOnly && "opacity-75 cursor-not-allowed bg-zinc-50 dark:bg-zinc-800")}
                                    />
                                </div>
                            )}
                        </div>
                        )}

                        {/* 2. Coach */}
                        <div>
                            <div className="flex items-center justify-between mb-2">
                                <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                                    담당 코치 <span className="text-red-500">*</span>
                                </label>
                                {dialogMode === "booking" && eventType === "analysis" ? (
                                    <span className="text-[11px] font-semibold text-orange-600 dark:text-orange-400">분석 전담 감독</span>
                                ) : currentUserBranch && currentRole === "athlete" ? (
                                    <span className="text-[11px] font-medium text-zinc-400">{currentUserBranch} 코치진</span>
                                ) : null}
                            </div>

                            {isAthleteEditOnly ? (
                                <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm font-bold text-zinc-800 dark:text-zinc-200">
                                    <span>{coachName || "미지정"}</span>
                                    <span className="text-xs font-normal text-zinc-400">(변경 불가)</span>
                                </div>
                            ) : (
                                <div
                                    className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5 scrollbar-hide scroll-smooth [&::-webkit-scrollbar]:hidden"
                                    style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
                                    onWheel={(e) => {
                                        if (e.deltaY !== 0) {
                                            e.currentTarget.scrollLeft += e.deltaY;
                                        }
                                    }}
                                >
                                    {availableCoaches.map((c) => {
                                        const isSelected = coachName === c.name || coachName === c.originalName;
                                        return (
                                            <button
                                                key={c.id}
                                                type="button"
                                                onClick={() => setCoachName(c.originalName || c.name)}
                                                className={cn(
                                                    "h-[42px] shrink-0 px-4 rounded-xl text-sm font-semibold transition-all border shadow-sm whitespace-nowrap flex items-center justify-center",
                                                    isSelected
                                                        ? "bg-brand-navy border-brand-navy text-white font-bold scale-[1.02] shadow"
                                                        : "border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:border-zinc-400 text-zinc-700 dark:text-zinc-200"
                                                )}
                                            >
                                                {c.name}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {/* 3. Participants */}
                        {dialogMode === "booking" && (
                        <div>
                            <div className="flex items-center justify-between mb-2">
                                <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                                    참여 선수 {eventType !== "other" && <span className="text-red-500">*</span>}
                                </label>
                                {currentRole !== "athlete" && selfName && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (isSelfIncluded) {
                                                removeParticipant(selfName);
                                            } else {
                                                setParticipants(prev => [...prev, selfName]);
                                            }
                                        }}
                                        className={cn(
                                            "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all border",
                                            isSelfIncluded
                                                ? "bg-brand-navy border-brand-navy text-white"
                                                : "bg-zinc-50 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-brand-navy"
                                        )}
                                    >
                                        {isSelfIncluded ? `✓ 본인 (${selfName})` : `+ 본인 (${selfName})`}
                                    </button>
                                )}
                            </div>
                            {currentRole === "athlete" ? (
                                <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm font-bold text-zinc-800 dark:text-zinc-200">
                                    <span>{currentUserName || "본인"}</span>
                                    <span className="text-xs font-normal text-zinc-400">(본인 계정)</span>
                                </div>
                            ) : (
                                <AthleteSearch
                                    selectedNames={participants}
                                    onSelect={(name) => {
                                        if (!participants.includes(name)) {
                                            setParticipants(prev => [...prev, name]);
                                        }
                                    }}
                                    onRemove={removeParticipant}
                                />
                            )}
                        </div>
                        )}

                        {/* 4. Date */}
                        <div>
                            <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1.5">날짜</label>
                            <DatePickerInput
                                value={date}
                                onChange={(e: any) => {
                                    const val = e?.target?.value ?? e;
                                    if (typeof val === "string") setDate(val);
                                }}
                                className="w-full py-2 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm font-semibold text-zinc-800 dark:text-zinc-100"
                            />
                        </div>

                        {/* 5. Time slots */}
                        <div>
                            <div className="flex items-center justify-between mb-2">
                                <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                                    {dialogMode === "blockout" ? "휴무 시간" : "시간"} <span className="text-red-500">*</span>
                                </label>
                                {dialogMode === "blockout" ? (
                                    <div className="flex items-center gap-1.5">
                                        <button
                                            type="button"
                                            disabled={isBlockoutBusy || !cleanSelectedCoach}
                                            onClick={handleToggleAllDayBlockout}
                                            className={cn(
                                                "px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer disabled:opacity-50",
                                                isAllDayBlocked
                                                    ? "bg-brand-navy text-white border-brand-navy shadow-xs"
                                                    : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                                            )}
                                        >
                                            전체 휴무
                                        </button>
                                        <button
                                            type="button"
                                            disabled={isBlockoutBusy || !cleanSelectedCoach}
                                            onClick={handleToggleRecurringBlockout}
                                            title="매주 해당 요일 전체 휴무"
                                            className={cn(
                                                "px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer disabled:opacity-50",
                                                hasRecurringForDay
                                                    ? "bg-amber-600 text-white border-amber-600 shadow-xs"
                                                    : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                                            )}
                                        >
                                            반복
                                        </button>
                                    </div>
                                ) : canUseCustomTime && (
                                    <div className="flex items-center gap-2">
                                        {!useCustomTime && (
                                            <span className="text-[11px] text-zinc-400 hidden sm:inline">
                                                {isSelectingRangeEnd
                                                    ? "종료 타임 클릭 시 연속 선택"
                                                    : "시작·종료 타임 클릭 시 연속 선택"}
                                            </span>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setUseCustomTime((prev) => {
                                                    const next = !prev;
                                                    if (next) {
                                                        const initStart = startSlot || "09:00";
                                                        if (!startSlot) setStartSlot(initStart);
                                                        if (!endSlot) {
                                                            const [hStr, mStr] = initStart.split(":");
                                                            const nextH = Math.min(23, (parseInt(hStr, 10) || 0) + 1);
                                                            setEndSlot(`${String(nextH).padStart(2, "0")}:${mStr || "00"}`);
                                                        }
                                                        setIsSelectingRangeEnd(false);
                                                    }
                                                    return next;
                                                });
                                            }}
                                            className={cn(
                                                "px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer",
                                                useCustomTime
                                                    ? "bg-brand-navy text-white border-brand-navy shadow-xs"
                                                    : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                                            )}
                                        >
                                            {useCustomTime ? "버튼 선택으로" : "직접 입력"}
                                        </button>
                                    </div>
                                )}
                            </div>

                            {dialogMode === "booking" && canUseCustomTime && useCustomTime ? (
                                (() => {
                                    const CUSTOM_HOURS = Array.from({ length: 18 }, (_, i) => String(i + 6).padStart(2, "0"));
                                    const CUSTOM_MINUTES = ["00", "15", "30", "45"];
                                    const [sHour, sMin] = (startSlot || "09:00").split(":");
                                    const [eHour, eMin] = (endSlot || "10:00").split(":");

                                    const updateStartAndDefaultEnd = (h: string, m: string) => {
                                        const nextStart = `${h}:${m}`;
                                        setStartSlot(nextStart);
                                        const nextEndH = Math.min(23, (parseInt(h, 10) || 0) + 1);
                                        setEndSlot(`${String(nextEndH).padStart(2, "0")}:${m}`);
                                    };

                                    return (
                                        <div className="space-y-3 mb-2">
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                {/* 시작 시간 */}
                                                <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-800/40 space-y-2">
                                                    <label className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                                                        시작 시간
                                                    </label>
                                                    <div className="flex items-center gap-2">
                                                        <select
                                                            value={sHour}
                                                            onChange={(e) => updateStartAndDefaultEnd(e.target.value, sMin || "00")}
                                                            className="py-1.5 px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-bold text-zinc-800 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-brand-navy/40 cursor-pointer shrink-0"
                                                        >
                                                            {CUSTOM_HOURS.map((h) => (
                                                                <option key={h} value={h}>
                                                                    {h}시
                                                                </option>
                                                            ))}
                                                        </select>
                                                        <div className="grid grid-cols-4 gap-1 flex-1">
                                                            {CUSTOM_MINUTES.map((m) => (
                                                                <button
                                                                    key={m}
                                                                    type="button"
                                                                    onClick={() => updateStartAndDefaultEnd(sHour || "09", m)}
                                                                    className={cn(
                                                                        "py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer",
                                                                        sMin === m
                                                                            ? "bg-brand-navy text-white border-brand-navy shadow-xs"
                                                                            : "bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700"
                                                                    )}
                                                                >
                                                                    {m}분
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* 종료 시간 */}
                                                <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-800/40 space-y-2">
                                                    <label className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                                                        종료 시간 (기본 +1시간)
                                                    </label>
                                                    <div className="flex items-center gap-2">
                                                        <select
                                                            value={eHour}
                                                            onChange={(e) => setEndSlot(`${e.target.value}:${eMin || "00"}`)}
                                                            className="py-1.5 px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-bold text-zinc-800 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-brand-navy/40 cursor-pointer shrink-0"
                                                        >
                                                            {CUSTOM_HOURS.map((h) => (
                                                                <option key={h} value={h}>
                                                                    {h}시
                                                                </option>
                                                            ))}
                                                        </select>
                                                        <div className="grid grid-cols-4 gap-1 flex-1">
                                                            {CUSTOM_MINUTES.map((m) => (
                                                                <button
                                                                    key={m}
                                                                    type="button"
                                                                    onClick={() => setEndSlot(`${eHour || "10"}:${m}`)}
                                                                    className={cn(
                                                                        "py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer",
                                                                        eMin === m
                                                                            ? "bg-brand-navy text-white border-brand-navy shadow-xs"
                                                                            : "bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700"
                                                                    )}
                                                                >
                                                                    {m}분
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                            {isInvalidCustomRange && (
                                                <p className="text-xs font-medium text-red-500">
                                                    종료 시간은 시작 시간보다 뒤여야 합니다.
                                                </p>
                                            )}
                                        </div>
                                    );
                                })()
                            ) : (
                                <div className={cn(
                                    "grid gap-2 mb-2",
                                    activeTimeSlots.length <= 7 ? "grid-cols-4 sm:grid-cols-7" : "grid-cols-4 sm:grid-cols-6"
                                )}>
                                    {activeTimeSlots.map((slot) => {
                                        const isBlocked = blockedSlots.includes(slot.start);
                                        const isOccupied = occupiedSlots.includes(slot.start);
                                        const isReserved = isOccupied && !isBlocked;
                                        const selected = dialogMode === "booking" && Boolean(
                                            startSlot &&
                                            (endSlot
                                                ? slot.start >= startSlot && slot.end <= endSlot
                                                : slot.start === startSlot)
                                        );
                                        const isButtonDisabled =
                                            dialogMode === "blockout"
                                                ? isReserved || isBlockoutBusy
                                                : currentRole === "athlete" && isOccupied;

                                        return (
                                            <button
                                                key={slot.key}
                                                type="button"
                                                disabled={isButtonDisabled}
                                                onClick={() => !isButtonDisabled && handleSlotClick(slot)}
                                                title={
                                                    isBlocked
                                                        ? (dialogMode === "blockout" ? "클릭하여 휴무 해제" : canUseCustomTime ? "클릭하여 휴무 해제" : "해당 시간은 코치 휴무입니다.")
                                                        : isReserved
                                                        ? "해당 시간에 코치의 일정이 이미 등록되어 있습니다."
                                                        : dialogMode === "blockout"
                                                        ? "클릭하여 휴무 설정"
                                                        : ""
                                                }
                                                className={cn(
                                                    "h-[42px] rounded-xl text-sm font-semibold transition-all text-center border shadow-sm relative flex flex-col items-center justify-center overflow-hidden",
                                                    isOccupied
                                                        ? "bg-zinc-100 dark:bg-zinc-800/60 border-zinc-200 dark:border-zinc-800 text-zinc-400 dark:text-zinc-500" +
                                                          (isButtonDisabled ? " cursor-not-allowed opacity-75" : " cursor-pointer hover:border-zinc-400 dark:hover:border-zinc-600")
                                                        : selected
                                                        ? "bg-brand-navy border-brand-navy text-white font-bold scale-[1.02] shadow"
                                                        : "border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:border-zinc-400 text-zinc-700 dark:text-zinc-200 cursor-pointer"
                                                )}
                                            >
                                                {/* Diagonal Slash Line when occupied */}
                                                {isOccupied && (
                                                    <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                                                        <svg
                                                            className="w-full h-full text-zinc-300 dark:text-zinc-600"
                                                            preserveAspectRatio="none"
                                                            viewBox="0 0 100 100"
                                                        >
                                                            <line
                                                                x1="10"
                                                                y1="90"
                                                                x2="90"
                                                                y2="10"
                                                                stroke="currentColor"
                                                                strokeWidth="2"
                                                                strokeLinecap="round"
                                                            />
                                                        </svg>
                                                    </div>
                                                )}

                                                <span className={cn("relative z-10 leading-none", isOccupied && "text-zinc-400 dark:text-zinc-500 text-xs")}>
                                                    {slot.label}
                                                </span>
                                                {isOccupied && (
                                                    <span className="relative z-10 text-[9px] font-medium text-zinc-400 dark:text-zinc-500 leading-none mt-0.5">
                                                        {isBlocked ? "(휴무)" : "(예약됨)"}
                                                    </span>
                                                )}
                                            </button>
                                        );
                                    })}
                                    {dialogMode === "booking" && eventType === "other" && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setIsTimeUnset(true);
                                                setStartSlot(null);
                                                setEndSlot(null);
                                                setIsSelectingRangeEnd(false);
                                                setUseCustomTime(false);
                                            }}
                                            className={cn(
                                                "h-[42px] col-span-2 rounded-xl text-xs sm:text-sm font-semibold transition-all text-center border shadow-sm flex items-center justify-center cursor-pointer",
                                                isTimeUnset
                                                    ? "bg-brand-navy border-brand-navy text-white font-bold scale-[1.02] shadow"
                                                    : "border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:border-zinc-400 text-zinc-700 dark:text-zinc-200"
                                            )}
                                        >
                                            시간 미설정
                                        </button>
                                    )}
                                </div>
                            )}

                            <div className="flex items-center justify-between text-xs text-zinc-400 pt-1 border-t border-zinc-100 dark:border-zinc-800">
                                {dialogMode === "blockout" ? (
                                    <span>
                                        시간을 클릭하면 즉시 휴무로 설정되거나 해제됩니다.
                                        {hasRecurringForDay && (
                                            <strong className="ml-1.5 text-amber-600 dark:text-amber-400">(매주 반복 휴무 적용 중)</strong>
                                        )}
                                    </span>
                                ) : (
                                    <span>선택: <strong className="text-zinc-700 dark:text-zinc-200">{timeLabel}</strong></span>
                                )}
                            </div>
                        </div>

                        {/* 6. Selected athlete upcoming schedules (for analysis type) */}
                        {dialogMode === "booking" && eventType === "analysis" && participants.length > 0 && (
                            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 p-3.5 space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-700 dark:text-zinc-200">
                                        <Calendar size={13} className="text-brand-navy dark:text-brand-navy-light" />
                                        오늘 이후 예약
                                    </span>
                                    <span className="text-[11px] font-semibold text-zinc-400">
                                        {loadingUpcoming ? "조회 중..." : `${upcomingPlayerSchedules.length}건`}
                                    </span>
                                </div>

                                {!loadingUpcoming && upcomingPlayerSchedules.length === 0 ? (
                                    <p className="text-xs text-zinc-400 py-1">
                                        오늘 이후 등록된 예약이 없습니다.
                                    </p>
                                ) : (
                                    <div className="space-y-1.5 max-h-36 overflow-y-auto">
                                        {upcomingPlayerSchedules.map((item) => {
                                            const startD = new Date(item.startTime);
                                            const kstStart = new Date(startD.toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
                                            const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
                                            const dateStr = Number.isNaN(kstStart.getTime())
                                                ? item.startTime.slice(0, 16)
                                                : `${kstStart.getMonth() + 1}월 ${kstStart.getDate()}일(${weekdays[kstStart.getDay()]}) ${String(kstStart.getHours()).padStart(2, "0")}:${String(kstStart.getMinutes()).padStart(2, "0")}`;
                                            let endTimeStr = "";
                                            if (item.endTime) {
                                                const endD = new Date(item.endTime);
                                                const kstEnd = new Date(endD.toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
                                                if (!Number.isNaN(kstEnd.getTime())) {
                                                    endTimeStr = ` ~ ${String(kstEnd.getHours()).padStart(2, "0")}:${String(kstEnd.getMinutes()).padStart(2, "0")}`;
                                                }
                                            }
                                            const isBeingEdited = editingUpcomingId === item.id;
                                            const isBusy = upcomingBusyId === item.id;
                                            return (
                                                <div
                                                    key={item.id}
                                                    className={cn(
                                                        "flex items-center justify-between gap-2 bg-white dark:bg-zinc-900 border rounded-xl px-3 py-2 text-xs transition-all",
                                                        isBeingEdited
                                                            ? "border-brand-navy ring-1 ring-brand-navy/30"
                                                            : "border-zinc-200/80 dark:border-zinc-700/80"
                                                    )}
                                                >
                                                    <div className="min-w-0">
                                                        <p className="font-bold text-zinc-800 dark:text-zinc-100 truncate">
                                                            {dateStr}{endTimeStr}
                                                        </p>
                                                        <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                                                            {item.title}
                                                        </p>
                                                    </div>
                                                    {canUseCustomTime && (
                                                        <div className="flex items-center gap-1 shrink-0">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleStartEditUpcoming(item)}
                                                                disabled={isBusy}
                                                                title="예약 수정"
                                                                aria-label="예약 수정"
                                                                className={cn(
                                                                    "p-1.5 rounded-lg transition-colors cursor-pointer",
                                                                    isBeingEdited
                                                                        ? "bg-brand-navy text-white"
                                                                        : "text-zinc-400 hover:text-brand-navy hover:bg-zinc-100 dark:hover:bg-zinc-800"
                                                                )}
                                                            >
                                                                <Edit2 size={13} />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDeleteUpcoming(item.id)}
                                                                disabled={isBusy}
                                                                title="예약 삭제"
                                                                aria-label="예약 삭제"
                                                                className="p-1.5 rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer disabled:opacity-40"
                                                            >
                                                                <Trash2 size={13} />
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        )}

                    </div>

                    {/* Footer (Delete only when editing) */}
                    {!isAthleteEditOnly && editEvent && onDelete && (
                        <div className="flex-shrink-0 flex items-center justify-start px-5 py-3 border-t border-zinc-100 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900 rounded-b-2xl">
                            <button
                                type="button"
                                onClick={() => {
                                    if (confirm("예약을 삭제하시겠습니까?")) {
                                        onDelete(editEvent.id);
                                        onClose();
                                    }
                                }}
                                className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors cursor-pointer"
                            >
                                삭제
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </>
    );
}
