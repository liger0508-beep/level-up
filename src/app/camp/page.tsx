"use client";

import React, { useEffect, useRef, useState } from "react";
import {
    Calendar,
    CheckCircle2,
    Home,
    PenTool,
    Plane,
    RefreshCw,
    Search,
    User,
    X,
} from "lucide-react";

interface Participant {
    name: string;
    phone: string;
    role: string;
    branch: string;
    gender: string;
    coach: string;
    checkIn: string;
    checkOut: string;
    flightType: string;
    depAirport: string;
    depFlight: string;
    depTime: string;
    arrTime: string;
    room: string;
    signed?: string;
}

interface RoomMember {
    room: string;
    name: string;
    checkIn: string;
    checkOut: string;
}

function formatDateFull(dateStr: string) {
    if (!dateStr) return "-";
    const parts = dateStr.split("-");
    if (parts.length !== 3) return dateStr;
    return `${parts[0]}. ${parts[1]}. ${parts[2]}`;
}

function getDayName(dateStr: string) {
    if (!dateStr) return "-";
    const d = new Date(dateStr + "T00:00:00");
    if (isNaN(d.getTime())) return "-";
    return ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"][d.getDay()];
}

function calcDays(startStr: string, endStr: string) {
    if (!startStr || !endStr) return null;
    const s = new Date(startStr + "T00:00:00");
    const e = new Date(endStr + "T00:00:00");
    if (isNaN(s.getTime()) || isNaN(e.getTime())) return null;
    return Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
}

function SignaturePad({
    label,
    onSignedChange,
}: {
    label: string;
    onSignedChange: (signed: boolean) => void;
}) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const drawingRef = useRef(false);

    const initCanvas = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        const width = Math.max(rect.width, 260);
        const height = Math.max(rect.height, 96);
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.scale(dpr, dpr);
        ctx.lineWidth = 2.2;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#0f172a";
        onSignedChange(false);
    };

    useEffect(() => {
        const timer = setTimeout(initCanvas, 60);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const getPos = (e: React.MouseEvent | React.TouchEvent) => {
        const canvas = canvasRef.current;
        if (!canvas) return { x: 0, y: 0 };
        const r = canvas.getBoundingClientRect();
        if ("touches" in e && e.touches.length > 0) {
            return { x: e.touches[0].clientX - r.left, y: e.touches[0].clientY - r.top };
        }
        const me = e as React.MouseEvent;
        return { x: me.clientX - r.left, y: me.clientY - r.top };
    };

    const startDraw = (e: React.MouseEvent | React.TouchEvent) => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d");
        if (!ctx) return;
        drawingRef.current = true;
        const pos = getPos(e);
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y);
        onSignedChange(true);
    };

    const moveDraw = (e: React.MouseEvent | React.TouchEvent) => {
        if (!drawingRef.current) return;
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d");
        if (!ctx) return;
        const pos = getPos(e);
        ctx.lineTo(pos.x, pos.y);
        ctx.stroke();
    };

    const endDraw = () => {
        drawingRef.current = false;
    };

    const clear = () => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d");
        if (!canvas || !ctx) return;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.restore();
        onSignedChange(false);
    };

    return (
        <div>
            <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-bold text-slate-500">{label}</span>
                <button
                    type="button"
                    onClick={clear}
                    className="text-[11px] font-bold text-slate-500 hover:text-red-600 cursor-pointer"
                >
                    지우기
                </button>
            </div>
            <canvas
                ref={canvasRef}
                onMouseDown={startDraw}
                onMouseMove={moveDraw}
                onMouseUp={endDraw}
                onMouseLeave={endDraw}
                onTouchStart={startDraw}
                onTouchMove={moveDraw}
                onTouchEnd={endDraw}
                className="w-full h-24 bg-white border border-dashed border-slate-300 rounded-xl touch-none cursor-crosshair"
            />
        </div>
    );
}

export default function CampPage() {
    const [participants, setParticipants] = useState<Participant[]>([]);
    const [rooms, setRooms] = useState<RoomMember[]>([]);
    const [syncStatus, setSyncStatus] = useState<"loading" | "ok" | "error">("loading");

    const [inputName, setInputName] = useState("");
    const [inputPhone, setInputPhone] = useState("");
    const [alertMsg, setAlertMsg] = useState<{ text: string; type: "error" | "warning" } | null>(null);
    const [selectedUser, setSelectedUser] = useState<Participant | null>(null);

    // Pledge modal state
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [pledgeStep, setPledgeStep] = useState<1 | 2>(1);
    const [agreed, setAgreed] = useState(false);
    const [ageType, setAgeType] = useState<"" | "성인" | "미성년자">("");
    const modalBodyRef = useRef<HTMLDivElement | null>(null);
    const [playerName, setPlayerName] = useState("");
    const [playerPhone, setPlayerPhone] = useState("");
    const [activeSignTarget, setActiveSignTarget] = useState<null | "player" | "guardian">(null);
    const [tempPadSigned, setTempPadSigned] = useState(false);
    const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);
    const [guardianName, setGuardianName] = useState("");
    const [guardianRel, setGuardianRel] = useState("");
    const [guardianPhone, setGuardianPhone] = useState("");
    const [playerSigned, setPlayerSigned] = useState(false);
    const [guardianSigned, setGuardianSigned] = useState(false);
    const [pledgeError, setPledgeError] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [localSignedInfo, setLocalSignedInfo] = useState<{ signedAt: string; ageType: string } | null>(null);

    useEffect(() => {
        document.title = "2027 동계 전지훈련 선수별 정보";
        fetchParticipants();
    }, []);

    const fetchParticipants = async () => {
        setSyncStatus("loading");
        try {
            const res = await fetch("/api/camp", { cache: "no-store" });
            if (!res.ok) throw new Error("Failed");
            const data = await res.json();
            setParticipants(data.participants || []);
            setRooms(data.rooms || []);
            setSyncStatus("ok");
        } catch {
            setSyncStatus("error");
        }
    };

    const getStorageKey = (u: Participant) => `gla_pledge_2027_${u.name}_${u.phone || "nophone"}`;

    const loadLocalSigned = (u: Participant) => {
        try {
            const raw = localStorage.getItem(getStorageKey(u));
            if (raw) {
                setLocalSignedInfo(JSON.parse(raw));
                return;
            }
        } catch {
            // ignore
        }
        setLocalSignedInfo(null);
    };

    const handleSearch = (e: React.FormEvent) => {
        e.preventDefault();
        setAlertMsg(null);
        const name = inputName.trim();
        const phone = inputPhone.trim();

        if (!name) {
            setAlertMsg({ text: "이름을 입력해 주세요.", type: "error" });
            return;
        }

        const found = participants.find((p) => {
            if (p.name !== name) return false;
            if (!p.phone) return true;
            return p.phone === phone;
        });

        if (!found) {
            setAlertMsg({
                text: "일치하는 참가자 정보를 찾을 수 없습니다. 이름과 연락처 뒤 4자리를 다시 확인해 주세요.",
                type: "error",
            });
            setSelectedUser(null);
            return;
        }

        setSelectedUser(found);
        loadLocalSigned(found);

        // Record view in camp_checkins
        fetch("/api/camp", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                action: "view",
                name: found.name,
                phone: found.phone,
            }),
        }).catch(() => {});
    };

    const resetSearch = () => {
        setInputName("");
        setInputPhone("");
        setAlertMsg(null);
        setSelectedUser(null);
        setLocalSignedInfo(null);
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    const openPledgeModal = () => {
        if (!selectedUser) {
            setAlertMsg({ text: "먼저 이름과 연락처 뒤 4자리로 참가자 정보를 조회해 주세요.", type: "warning" });
            return;
        }
        setPledgeError("");
        setPledgeStep(1);
        setAgeType("");
        setActiveSignTarget(null);
        setTempPadSigned(false);
        setPlayerSigned(false);
        setGuardianSigned(false);
        setPlayerName(selectedUser.name || "");
        setPlayerPhone(selectedUser.phone ? `****-${selectedUser.phone}` : "");
        setIsModalOpen(true);
    };

    const handleSubmitPledge = async () => {
        if (!selectedUser) return;
        setPledgeError("");

        if (!agreed) {
            setPledgeError("서약서 및 준수 사항 동의 체크박스에 체크해 주세요.");
            return;
        }
        if (!playerName.trim()) {
            setPledgeError("참가 선수 성명을 입력해 주세요.");
            return;
        }
        if (!playerSigned) {
            setPledgeError("참가 선수 서명란에 서명을 해주세요.");
            return;
        }
        if (ageType === "미성년자") {
            if (!guardianName.trim()) {
                setPledgeError("미성년자 선수는 법정대리인(보호자) 성명을 입력해야 합니다.");
                return;
            }
            if (!guardianSigned) {
                setPledgeError("미성년자 선수는 법정대리인(보호자) 서명이 필수입니다.");
                return;
            }
        }

        const now = new Date();
        const signedAt = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(
            now.getDate()
        ).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

        setSubmitting(true);
        try {
            await fetch("/api/camp", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "sign",
                    name: selectedUser.name,
                    phone: selectedUser.phone,
                    signedAt,
                    ageType,
                }),
            });

            const record = { playerName: playerName.trim(), ageType, guardianName: guardianName.trim(), signedAt };
            localStorage.setItem(getStorageKey(selectedUser), JSON.stringify(record));
            setLocalSignedInfo({ signedAt, ageType });
            setSelectedUser({ ...selectedUser, signed: "완료" });
            setIsModalOpen(false);
        } catch {
            setPledgeError("제출 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.");
        } finally {
            setSubmitting(false);
        }
    };

    const today = new Date();
    const todayLabel = `작성일자 : ${today.getFullYear()}년 ${today.getMonth() + 1}월 ${today.getDate()}일`;

    const isSigned =
        Boolean(localSignedInfo) ||
        (selectedUser?.signed ? selectedUser.signed.includes("완료") || selectedUser.signed.toUpperCase() === "O" : false);

    const days = selectedUser ? calcDays(selectedUser.checkIn, selectedUser.checkOut) : null;
    const hasFlight = Boolean(
        selectedUser && (selectedUser.depFlight || selectedUser.depAirport || selectedUser.depTime || selectedUser.arrTime)
    );
    const roomMembers = selectedUser?.room ? rooms.filter((r) => r.room === selectedUser.room) : [];

    return (
        <div className="min-h-screen bg-gradient-to-b from-slate-100 via-slate-50 to-slate-100 text-slate-800">
            {/* 상단 헤더 */}
            <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-slate-200/70">
                <div className="max-w-lg mx-auto px-4 h-14 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-brand-navy text-white flex items-center justify-center font-extrabold text-xs shrink-0 shadow-sm">
                            GLA
                        </div>
                        <h1 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight truncate">
                            2027 동계 전지훈련 선수별 정보
                        </h1>
                    </div>
                    <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 border ${
                            syncStatus === "ok"
                                ? "bg-emerald-50 border-emerald-200/70 text-emerald-700"
                                : syncStatus === "loading"
                                    ? "bg-slate-100 border-slate-200 text-slate-500"
                                    : "bg-amber-50 border-amber-200 text-amber-700"
                        }`}
                    >
                        <span
                            className={`w-1.5 h-1.5 rounded-full ${
                                syncStatus === "ok"
                                    ? "bg-emerald-500"
                                    : syncStatus === "loading"
                                        ? "bg-slate-400 animate-pulse"
                                        : "bg-amber-500"
                            }`}
                        />
                        {syncStatus === "ok"
                            ? `시트 연동 (${participants.length}명)`
                            : syncStatus === "loading"
                                ? "불러오는 중"
                                : "연동 확인 필요"}
                    </span>
                </div>
            </header>

            <main className="max-w-lg mx-auto px-4 py-5 space-y-4">
                {/* 검색 카드 */}
                <section className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200/70">
                    <div className="mb-4">
                        <h2 className="text-base sm:text-lg font-extrabold text-slate-900">참가자 정보 검색</h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                            이름과 연락처 뒤 4자리를 입력하면 개인별 일정을 확인할 수 있습니다.
                        </p>
                    </div>

                    <form onSubmit={handleSearch} className="space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label htmlFor="campName" className="block text-xs font-bold text-slate-700 mb-1">
                                    이름
                                </label>
                                <input
                                    id="campName"
                                    type="text"
                                    value={inputName}
                                    onChange={(e) => setInputName(e.target.value)}
                                    placeholder="예: 홍길동"
                                    className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-navy/30 focus:border-brand-navy focus:bg-white transition"
                                />
                            </div>
                            <div>
                                <div className="flex items-center justify-between gap-1 mb-1">
                                    <label htmlFor="campPhone" className="text-xs font-bold text-slate-700">
                                        연락처 뒤 4자리
                                    </label>
                                    <span className="text-[10px] text-slate-400 font-medium">미등록자 생략</span>
                                </div>
                                <input
                                    id="campPhone"
                                    type="tel"
                                    inputMode="numeric"
                                    maxLength={4}
                                    value={inputPhone}
                                    onChange={(e) => setInputPhone(e.target.value)}
                                    placeholder="예: 1234"
                                    className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-navy/30 focus:border-brand-navy focus:bg-white transition"
                                />
                            </div>
                        </div>

                        <button
                            type="submit"
                            className="w-full py-3.5 rounded-2xl bg-brand-navy hover:bg-brand-navy/90 active:scale-[0.99] text-white font-extrabold text-sm sm:text-base shadow-sm transition flex items-center justify-center gap-2 cursor-pointer"
                        >
                            <Search size={16} strokeWidth={2.5} />
                            <span>조회하기</span>
                        </button>
                    </form>

                    {alertMsg && (
                        <div
                            className={`mt-3 rounded-2xl px-3.5 py-2.5 text-xs font-bold ${
                                alertMsg.type === "warning"
                                    ? "bg-amber-50 border border-amber-200 text-amber-800"
                                    : "bg-red-50 border border-red-200 text-red-700"
                            }`}
                        >
                            {alertMsg.text}
                        </div>
                    )}
                </section>

                {/* 빈 상태 */}
                {!selectedUser ? (
                    <section className="bg-white/75 rounded-3xl p-7 border border-dashed border-slate-200 text-center space-y-2">
                        <div className="w-11 h-11 mx-auto rounded-2xl bg-brand-navy/10 text-brand-navy flex items-center justify-center">
                            <User size={20} strokeWidth={2.2} />
                        </div>
                        <p className="text-sm font-extrabold text-slate-800">이름과 연락처를 입력해 주세요</p>
                        <p className="text-xs text-slate-500">
                            개인별 훈련 일정, 항공편, 객실 및 담임코치 정보를 바로 확인할 수 있습니다.
                        </p>
                    </section>
                ) : (
                    <div className="space-y-3.5">
                        {/* 1. 프로필 & 담임코치 카드 */}
                        <article className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200/70">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-brand-navy text-white flex items-center justify-center font-extrabold text-lg sm:text-xl shrink-0 shadow-sm">
                                        {selectedUser.name.slice(0, 1)}
                                    </div>
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight truncate">
                                                {selectedUser.name}
                                            </h3>
                                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-brand-navy/10 text-brand-navy shrink-0">
                                                {selectedUser.role || "선수"}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-1.5 mt-1 text-xs text-slate-500 font-medium">
                                            <span className="text-slate-700 font-semibold">{selectedUser.branch || "GLA"}</span>
                                            <span className="text-slate-300">|</span>
                                            <span>
                                                {selectedUser.gender === "남"
                                                    ? "남성"
                                                    : selectedUser.gender === "여"
                                                        ? "여성"
                                                        : selectedUser.gender || "-"}
                                            </span>
                                            <span className="text-slate-300">|</span>
                                            <span className="text-slate-400">
                                                {selectedUser.phone ? `****-${selectedUser.phone}` : "연락처 미등록"}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={resetSearch}
                                    className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors shrink-0 cursor-pointer"
                                    title="다시 검색"
                                >
                                    <RefreshCw size={16} />
                                </button>
                            </div>

                        </article>

                        {/* 1-2. 담임코치 별도 카드 */}
                        <article className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200/70 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                                <span className="w-7 h-7 rounded-xl bg-brand-navy/10 text-brand-navy flex items-center justify-center shrink-0">
                                    <User size={16} />
                                </span>
                                <span className="text-sm sm:text-base font-extrabold text-slate-900">담임코치</span>
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap justify-end">
                                <span className="text-xs sm:text-sm font-extrabold text-slate-900 bg-slate-50 px-3 py-1 rounded-xl border border-slate-200/70">
                                    {selectedUser.coach?.trim()
                                        ? (selectedUser.coach.trim().includes("코치") ? selectedUser.coach.trim() : `${selectedUser.coach.trim()} 코치`)
                                        : selectedUser.role === "코치"
                                            ? "코칭스태프 본인"
                                            : "담당 코치진 (추후 안내)"}
                                </span>
                                <span className="text-xs font-bold text-brand-navy bg-brand-navy/10 px-2.5 py-1 rounded-xl">
                                    {selectedUser.branch || "GLA"} 지점
                                </span>
                            </div>
                        </article>

                        {/* 2. 훈련 일정 카드 */}
                        <article className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200/70">
                            <div className="flex items-center justify-between gap-2 mb-3.5">
                                <div className="flex items-center gap-2">
                                    <span className="w-7 h-7 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                                        <Calendar size={16} />
                                    </span>
                                    <h4 className="text-sm sm:text-base font-extrabold text-slate-900">훈련 일정</h4>
                                </div>
                                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-extrabold">
                                    {days ? `총 ${days}일` : "일정 미정"}
                                </span>
                            </div>

                            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100 flex items-center justify-between gap-2">
                                <div>
                                    <p className="text-[11px] font-bold text-slate-400">체크인 (입실)</p>
                                    <p className="text-sm sm:text-lg font-extrabold text-slate-900 mt-0.5">
                                        {formatDateFull(selectedUser.checkIn)}
                                    </p>
                                    <p className="text-[11px] font-bold text-emerald-600">
                                        {getDayName(selectedUser.checkIn)}
                                    </p>
                                </div>
                                <div className="text-emerald-500 font-extrabold">→</div>
                                <div className="text-right">
                                    <p className="text-[11px] font-bold text-slate-400">체크아웃 (퇴실)</p>
                                    <p className="text-sm sm:text-lg font-extrabold text-slate-900 mt-0.5">
                                        {formatDateFull(selectedUser.checkOut)}
                                    </p>
                                    <p className="text-[11px] font-bold text-slate-500">
                                        {getDayName(selectedUser.checkOut)}
                                    </p>
                                </div>
                            </div>
                        </article>

                        {/* 3. 항공편 정보 카드 */}
                        <article className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200/70">
                            <div className="flex items-center justify-between gap-2 mb-3.5">
                                <div className="flex items-center gap-2">
                                    <span className="w-7 h-7 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                                        <Plane size={16} />
                                    </span>
                                    <h4 className="text-sm sm:text-base font-extrabold text-slate-900">항공편 정보</h4>
                                </div>
                                <span className="px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-700 text-xs font-extrabold">
                                    {selectedUser.flightType || (hasFlight ? "단체 항공편" : "개별 이용")}
                                </span>
                            </div>

                            {hasFlight ? (
                                <div className="grid grid-cols-2 gap-2.5">
                                    <div className="bg-slate-50 rounded-2xl p-3 border border-slate-100">
                                        <p className="text-[11px] font-bold text-slate-400">출국 공항</p>
                                        <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                                            {selectedUser.depAirport || "-"}
                                        </p>
                                    </div>
                                    <div className="bg-slate-50 rounded-2xl p-3 border border-slate-100">
                                        <p className="text-[11px] font-bold text-slate-400">출국 편명</p>
                                        <p className="text-sm font-extrabold text-brand-navy mt-0.5">
                                            {selectedUser.depFlight || "-"}
                                        </p>
                                    </div>
                                    <div className="bg-slate-50 rounded-2xl p-3 border border-slate-100">
                                        <p className="text-[11px] font-bold text-slate-400">출국 시간</p>
                                        <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                                            {selectedUser.depTime || "-"}
                                        </p>
                                    </div>
                                    <div className="bg-slate-50 rounded-2xl p-3 border border-slate-100">
                                        <p className="text-[11px] font-bold text-slate-400">도착 시간</p>
                                        <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                                            {selectedUser.arrTime || "-"}
                                        </p>
                                    </div>
                                </div>
                            ) : (
                                <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100 text-center space-y-1">
                                    <p className="text-sm font-bold text-slate-700">개별 항공편 이용 대상자입니다</p>
                                    <p className="text-xs text-slate-500">출입국 일정을 담당 코치에게 공유해 주세요.</p>
                                </div>
                            )}
                        </article>

                        {/* 4. 객실 및 룸메이트 카드 */}
                        <article className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200/70">
                            <div className="flex items-center justify-between gap-2 mb-3.5">
                                <div className="flex items-center gap-2">
                                    <span className="w-7 h-7 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center">
                                        <Home size={16} />
                                    </span>
                                    <h4 className="text-sm sm:text-base font-extrabold text-slate-900">배정 객실 및 룸메이트</h4>
                                </div>
                                <span className="px-2.5 py-0.5 rounded-full bg-violet-50 text-violet-700 text-xs font-extrabold">
                                    {selectedUser.room || "미배정"}
                                </span>
                            </div>

                            {selectedUser.room ? (
                                <div className="space-y-2">
                                    {roomMembers.map((m, idx) => (
                                        <div
                                            key={idx}
                                            className="bg-slate-50 rounded-2xl px-3.5 py-2.5 border border-slate-100 flex items-center justify-between gap-2"
                                        >
                                            <span className="text-xs sm:text-sm font-extrabold text-slate-900">
                                                {m.name}
                                                {m.name === selectedUser.name ? " (본인)" : ""}
                                            </span>
                                            <span className="text-[11px] font-semibold text-slate-500">
                                                {formatDateFull(m.checkIn)} ~ {formatDateFull(m.checkOut)}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100 text-center space-y-1">
                                    <p className="text-sm font-bold text-slate-700">배정된 객실 정보가 없습니다</p>
                                    <p className="text-xs text-slate-500">숙소 배정 확정 후 업데이트될 예정입니다.</p>
                                </div>
                            )}
                        </article>

                        {/* 5. 서약서 서명 */}
                        <section className="pt-1 pb-2 space-y-3">
                            {isSigned && (
                                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <CheckCircle2 size={20} className="text-emerald-600 shrink-0" />
                                        <div className="min-w-0">
                                            <p className="text-xs sm:text-sm font-extrabold text-emerald-800">서약서 서명 완료</p>
                                            {localSignedInfo && (
                                                <p className="text-[11px] text-emerald-600 truncate">
                                                    서명 일시: {localSignedInfo.signedAt} ({localSignedInfo.ageType})
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={openPledgeModal}
                                        className="text-xs font-bold text-emerald-700 underline shrink-0 cursor-pointer"
                                    >
                                        내용 보기
                                    </button>
                                </div>
                            )}

                            <button
                                type="button"
                                onClick={openPledgeModal}
                                className="w-full py-4 px-5 rounded-2xl bg-brand-navy hover:bg-brand-navy/90 active:scale-[0.99] text-white font-extrabold text-sm sm:text-base shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
                            >
                                <PenTool size={18} />
                                <span>{isSigned ? "전지훈련 서약서 다시 작성하기" : "전지훈련 서약서 서명하기"}</span>
                            </button>
                        </section>
                    </div>
                )}
            </main>

            <footer className="max-w-lg mx-auto px-4 py-6 flex items-center justify-between gap-2">
                <p className="text-[11px] text-slate-400">© 2027 골프존 레드베터 아카데미 동계 전지훈련</p>
                <button
                    type="button"
                    onClick={() => setIsPrivacyOpen(true)}
                    className="text-[11px] font-bold text-slate-500 hover:text-slate-800 underline underline-offset-2 cursor-pointer shrink-0"
                >
                    개인정보 처리방침
                </button>
            </footer>

            {/* 전지훈련 참가 서약서 모달 */}
            {isModalOpen && selectedUser && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-sm">
                    <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-xl border border-slate-100 overflow-hidden">
                        {/* 모달 헤더 */}
                        <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/80 shrink-0">
                            <div className="min-w-0">
                                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                                    골프존 레드베터 아카데미 전지훈련 참가 서약서
                                </h3>
                                <p className="text-[11px] text-slate-500 truncate">
                                    아래 내용을 끝까지 확인 후 서명을 진행해 주세요.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsModalOpen(false)}
                                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 shrink-0 cursor-pointer"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        {/* 모달 본문 */}
                        <div ref={modalBodyRef} className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-5 space-y-5 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
                            {pledgeStep === 1 ? (
                                <>
                                    <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 space-y-3.5 text-[11px] sm:text-xs leading-relaxed">
                                <p className="font-semibold text-slate-800">
                                    본인(참가 선수)과 법정대리인(미성년자인 경우)은 골프존 레드베터 아카데미(이하 &quot;아카데미&quot;)가 주관하는 해외 전지훈련에 참가함에 있어, 안전하고 효율적인 훈련 환경 조성과 원활한 단체 생활을 위하여 다음 각 호의 사항을 성실히 준수할 것을 엄숙히 서약합니다.
                                </p>

                                <div className="space-y-1">
                                    <h4 className="font-extrabold text-slate-900">제1조 (전지훈련 기본 질서 및 코칭스태프 지시 이행)</h4>
                                    <p>① 참가 선수는 아카데미가 정한 일일 훈련 일정, 라운드 조 편성, 집합 시각 및 생활 수칙을 엄격히 준수하며, 감독 및 담임 코치의 정당한 훈련·생활 지도에 성실히 따른다.</p>
                                    <p>② 본 전지훈련에는 1부 투어 프로, 일반 프로 및 엘리트 선수가 함께 참가하므로, 상호 존중과 배려를 바탕으로 선후배 간 폭언·폭행·가혹행위·따돌림·성희롱·성폭력·불법촬영 등 모욕·괴롭힘 등 타인의 인권을 침해하거나 일체의 비인격적 행위를 금지한다.</p>
                                </div>

                                <div className="space-y-1">
                                    <h4 className="font-extrabold text-slate-900">제2조 (숙소 생활 및 남녀·외부인 출입 통제)</h4>
                                    <p>① 훈련 기간 중 배정된 숙소(리조트·호텔·빌라 등)는 아카데미의 승인 없이 임의로 변경할 수 없으며, 남자 숙소와 여자 숙소는 엄격히 분리 운영되어 어떠한 사유로도 이성 숙소에 출입할 수 없다. 다만 응급상황 등 불가피한 경우에는 예외로 한다.</p>
                                    <p>② 취침 시간 이후에는 타 객실 출입, 소음 유발 및 과도한 휴대폰·전자기기 사용을 자제하여 다음 날 훈련 컨디션 유지에 최선을 다하여야 한다.</p>
                                    <p>③ 훈련에 참가하지 않는 외부인(현지 지인, 타 아카데미 관계자 등)의 숙소 출입 및 숙박을 엄격히 금지한다.</p>
                                    <p>④ 리조트·숙소 내 시설물 및 비품을 고의 또는 중대한 과실로 파손·분실한 경우, 해당 선수(미성년자의 경우 법정대리인)가 현지 기준에 따라 원상복구 및 실비 변상 책임을 진다.</p>
                                </div>

                                <div className="space-y-1">
                                    <h4 className="font-extrabold text-slate-900">제3조 (학부모 동반 체류 시 준수 사항)</h4>
                                    <p>① 미성년 선수의 보호자가 개별 비용으로 전지훈련지 내 숙소를 이용하고자 할 경우, 사전에 아카데미에 동반 체류 사실을 통보하여야 한다.</p>
                                    <p>② 보호자는 훈련의 독립성과 선수의 자립심 배양을 위해 선수와 분리된 별도의 객실(숙소)을 이용하는 것을 원칙으로 하며, 아카데미의 사전 승인 없이 선수 숙소에 출입하거나 숙박할 수 없다.</p>
                                    <p>③ 보호자는 훈련장·연습그린·라운드 동행 등 공식 훈련 구역에 임의로 개입하거나 코칭스태프의 지도 방식 및 조 편성에 간섭하지 않는다.</p>
                                    <p>④ 훈련 일정 외 시간에 보호자가 미성년 선수를 동반하여 외출·외식하고자 할 경우, 반드시 사전에 담임 코치의 승인을 받아야 한다.</p>
                                </div>

                                <div className="space-y-1">
                                    <h4 className="font-extrabold text-slate-900">제4조 (식사 및 위생 관리)</h4>
                                    <p>① 전지훈련 기간 중 식사는 현지 풍토병, 배탈 및 식중독 예방을 위해 아카데미가 지정한 리조트 및 식당 이용을 원칙으로 한다. 다만 알레르기 등 건강상 특별한 사유가 있는 경우 사전에 아카데미와 협의하여 조정할 수 있다.</p>
                                    <p>② 위생 상태가 검증되지 않은 현지 길거리 음식(노점상) 및 비가열·날음식 섭취를 각별히 주의하여야 하며, 위생 관리 및 야간 생활 질서 유지를 위해 외부 배달 음식의 주문·반입 및 섭취를 제한한다.</p>
                                    <p>③ 음용수는 반드시 밀봉된 생수만을 이용하며, 수돗물 음용 및 비위생적인 얼음 섭취를 삼간다.</p>
                                    <p>④ 선수는 식품·음료·보충제·약품을 섭취하기 전, 금지약물 포함 여부를 확인하여야 하며, 출처가 불분명한 보충제·약품은 섭취하지 않는다.</p>
                                </div>

                                <div className="space-y-1">
                                    <h4 className="font-extrabold text-slate-900">제5조 (라운드·카트 및 현지 골프장 안전수칙)</h4>
                                    <p>① 전동 카트 안전 수칙:</p>
                                    <p className="pl-3">• 카트 탑승 정원(2인 1카트 원칙)을 준수하고, 이동 중 손잡이를 잡으며 신체 일부를 카트 밖으로 내밀지 않는다.</p>
                                    <p className="pl-3">• 지정된 카트 도로(Cart Path)를 이용하고 급출발·급제동·급회전을 금지하며, 미성년 선수의 전동 카트 직접 운전은 어떠한 경우에도 절대 금지한다.</p>
                                    <p>② 동남아 현지 골프장 안전 및 에티켓:</p>
                                    <p className="pl-3">• 동남아 현지 골프장 특성상 해저드, 러프, 수풀 지역에 뱀, 독충, 왕도마뱀, 야생동물 등이 출몰할 수 있으므로 해저드·연못·물가는 접근하지 않으며, 맨손이나 발로 수풀을 헤치지 않고 안전 확인 후 볼을 회수한다.</p>
                                    <p className="pl-3">• 고온 다습한 기후에 대비하여 라운드 중 수시로 수분과 전해질을 섭취하여 열사병·탈수 등 온열 질환을 예방한다. 또한 이상증상이 있는 경우, 즉시 코칭스태프에게 알려 휴식을 취한다.</p>
                                    <p className="pl-3">• 낙뢰 경보 또는 기상 악화 시 즉시 라운드를 중단하고 코칭스태프 및 클럽하우스 안내에 따라 대피한다.</p>
                                    <p className="pl-3">• 현지 캐디 및 골프장 스태프를 존중하며, 팁 지급 및 코스 이용 규정은 아카데미 안내 기준을 따른다.</p>
                                </div>

                                <div className="space-y-1">
                                    <h4 className="font-extrabold text-slate-900">제6조 (이탈 금지 및 절대 금지 행위)</h4>
                                    <p>참가 선수는 해외 체류 기간 중 다음 각 호의 행위를 절대 하여서는 안 되며, 위반 시 그 위반의 정도에 따라 경고 없이 즉시 훈련 제외 및 강제 귀국 조치(귀국 항공료 등 제반 비용 본인 부담)와 아카데미 징계위원회 회부 등의 조치를 감수한다.</p>
                                    <p className="pl-3">1. 담임 코치의 사전 승인 없는 훈련장·숙소·리조트 구역 무단 이탈 및 무단 외박</p>
                                    <p className="pl-3">2. 현지 유흥업소 출입 및 음주, 흡연(전자담배 포함), 도박, 사행성 행위, 불법 약물(도핑 금지 약물 포함) 복용·소지</p>
                                    <p className="pl-3">3. 현지 법령 및 공공질서를 위반하는 행위 (무면허 오토바이 운전, 현지인과의 시비·폭행, 절도 등)</p>
                                    <p className="pl-3">4. 상습적인 지각, 코치 지시사항에 반복적인 불응 등 훈련 분위기를 심각하게 저해하는 행위</p>
                                </div>

                                <div className="space-y-1">
                                    <h4 className="font-extrabold text-slate-900">제7조 (건강관리, 응급의료 및 여권·귀중품 관리)</h4>
                                    <p>① 참가 선수는 출국 전 본인의 지병, 알레르기, 복용 중인 약물 등 건강 특이사항을 아카데미에 사전에 정확히 고지하여야 한다.</p>
                                    <p>② 해외 체류 중 부상, 식중독, 발열 등 질병 발생 시 즉시 담임 코치에게 보고하여야 하며, 응급 상황 발생 시 아카데미가 현지 병원 이송 및 우선 치료 조치를 취하는 것에 동의한다. 아카데미는 가능한 경우 선수 또는 법정대리인에게 응급조치 내용을 알리고 필요한 후속 조치를 안내한다.</p>
                                    <p>③ 현지 의료비 및 긴급 이송 비용은 원칙적으로 본인 및 법정대리인이 부담한다.</p>
                                    <p>④ 여권, 항공권, 현금, 고가의 골프 장비 및 개인 귀중품은 본인이 철저히 관리하며(미성년자의 여권은 필요시 코칭스태프가 일괄 보관 가능), 개인 부주의로 인한 분실 및 도난에 대해서는 아카데미가 책임을 지지 않는다.</p>
                                </div>

                                <div className="space-y-1">
                                    <h4 className="font-extrabold text-slate-900">제8조 (중도 귀국 및 환불 규정)</h4>
                                    <p>① 참가 선수가 개인 사정 또는 부상으로 중도 귀국하고자 할 경우 최소 7일 전까지 담임 코치(또는 관리자)에게 통보하여야 하며, 7일 전 사전 통보 기한을 준수하지 못한 경우에는 통보일로부터 7일이 경과한 날을 기준으로 잔여 일수를 산정한다. 단, 현지에서 발생한 급성 부상·질병으로 의사의 귀국 권고 소견이 있는 경우는 예외로 한다. 기납부한 전지훈련비에서 이미 이용(경과)한 기간에 해당하는 금액과 위약금(전지훈련비의 10%)을 공제한 잔액이 있는 경우에 한하여 정산 후 반환하며, 제6조의 금지행위 위반으로 인하여 훈련 제외 및 강제 귀국 조치되는 경우에도 동일한 정산 기준을 적용한다.</p>
                                    <p>② 천재지변, 전염병, 현지 정세 불안, 항공편 결항 등 불가항력으로 전지훈련이 취소·중단·단축되는 경우에는 위약금을 부과하지 않고, 미 이용 기간에 해당하는 훈련비를 정산하여 반환한다.</p>
                                    <p>③ 제1항에 따른 환불 시 환불금은 현지 비용 정산 절차를 거쳐 귀국 확정일로부터 최장 30일 이내에 전지훈련비 결제자(보호자 또는 본인)에게 당초 결제수단에 따라 신용카드 결제 취소 또는 가상계좌 입금 계좌 환불 조치한다.</p>
                                </div>

                                <div className="space-y-1">
                                    <h4 className="font-extrabold text-slate-900">제9조 (보험 가입 및 사고 처리)</h4>
                                    <p>① 선수 및 법정대리인은 출국 전 해외여행자보험(상해, 질병, 의료 이송 보장)에 가입하도록 한다.</p>
                                    <p>② 아카데미는 사고 발생 시 제7조에 따른 응급조치와 보호자 통보한다.</p>
                                </div>
                            </div>

                            {/* 동의서 요약 박스 */}
                            <div className="border border-slate-300 rounded-2xl overflow-hidden">
                                <div className="bg-slate-200/80 px-4 py-2.5 text-center font-extrabold text-slate-900 text-xs sm:text-sm border-b border-slate-300">
                                    전지훈련 참가 서약 및 준수 사항 동의서
                                </div>
                                <div className="p-4 bg-slate-50/70 space-y-2.5 text-[11px] sm:text-xs">
                                    <p className="text-center font-semibold text-slate-800">
                                        본인(참가 선수)과 법정대리인(미성년자인 경우)은 <strong>「골프존 레드베터 아카데미 해외 전지훈련 참가 서약서」</strong>의 모든 조항을 충분히 숙지하고 이해하였으며, 전지훈련 기간 중 이를 성실히 이행할 것을 서약합니다.
                                    </p>
                                    <div className="space-y-1 text-slate-700">
                                        <p>① 훈련 일정 및 코칭스태프의 정당한 지도 준수, 타인의 인권을 침해하는 행위 금지</p>
                                        <p>② 남녀 숙소 분리, 외부인 출입 제한 및 보호자 동반 체류·외출 관련 규정 준수</p>
                                        <p>③ 지정 식사 및 위생 수칙 준수, 본인 건강 특이사항 사전 고지 및 질병·부상 발생 시 즉시 보고</p>
                                        <p>④ 현지 골프장·전동카트 안전 수칙 준수 및 현지 법령·공공질서 준수</p>
                                        <p>⑤ 무단 이탈·음주·흡연·도박·불법 약물 등 금지행위 준수 및 위반 시 훈련 제외·귀국 조치, 중도 귀국 및 환불 규정 준수</p>
                                    </div>
                                    <label className="flex items-start gap-2 pt-2 border-t border-slate-200 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={agreed}
                                            onChange={(e) => {
                                                setAgreed(e.target.checked);
                                                if (e.target.checked) setPledgeError("");
                                            }}
                                            className="mt-0.5 w-4 h-4 rounded border-slate-300 text-brand-navy focus:ring-brand-navy shrink-0"
                                        />
                                        <span className="font-bold text-slate-900">위 내용을 확인했습니다.</span>
                                    </label>
                                </div>
                            </div>
                                </>
                            ) : (
                                <>
                            {/* 1. 전지훈련 참가 정보 확인 & 선수 서명 (통합 박스) */}
                            <div className="space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                    <h4 className="font-extrabold text-slate-900 text-xs sm:text-sm">1. 전지훈련 참가 정보 확인</h4>
                                    <span className="text-[11px] font-bold text-slate-500">{todayLabel}</span>
                                </div>
                                <div className="bg-slate-50 p-3.5 sm:p-4 rounded-2xl border border-slate-200 space-y-3">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                        <div>
                                            <span className="block text-[11px] font-bold text-slate-500 mb-1">훈련 기간</span>
                                            <input
                                                type="text"
                                                readOnly
                                                value={
                                                    selectedUser.checkIn && selectedUser.checkOut
                                                        ? `${formatDateFull(selectedUser.checkIn)} ~ ${formatDateFull(selectedUser.checkOut)}`
                                                        : "세부 일정 추후 안내"
                                                }
                                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                                            />
                                        </div>
                                        <div>
                                            <span className="block text-[11px] font-bold text-slate-500 mb-1">
                                                성인 / 미성년 <span className="text-red-500">* 필수 선택</span>
                                            </span>
                                            <div className="flex items-center gap-4 h-[34px] px-1">
                                                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 cursor-pointer">
                                                    <input
                                                        type="radio"
                                                        name="campAgeType"
                                                        checked={ageType === "성인"}
                                                        onChange={() => setAgeType("성인")}
                                                        className="w-4 h-4 text-brand-navy"
                                                    />
                                                    <span>성인</span>
                                                </label>
                                                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 cursor-pointer">
                                                    <input
                                                        type="radio"
                                                        name="campAgeType"
                                                        checked={ageType === "미성년자"}
                                                        onChange={() => setAgeType("미성년자")}
                                                        className="w-4 h-4 text-brand-navy"
                                                    />
                                                    <span>미성년자</span>
                                                </label>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-200/70">
                                        <div>
                                            <label className="block text-[11px] font-bold text-slate-500 mb-1">성명</label>
                                            <input
                                                type="text"
                                                value={playerName}
                                                onChange={(e) => setPlayerName(e.target.value)}
                                                placeholder="선수 성명"
                                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-bold text-slate-500 mb-1">연락처(비상망)</label>
                                            <input
                                                type="tel"
                                                value={playerPhone}
                                                onChange={(e) => setPlayerPhone(e.target.value)}
                                                placeholder="010-0000-0000"
                                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                                            />
                                        </div>
                                    </div>

                                    <button
                                        type="button"
                                        disabled={!ageType}
                                        onClick={() => {
                                            setTempPadSigned(false);
                                            setActiveSignTarget("player");
                                        }}
                                        className={`w-full py-2.5 rounded-xl font-extrabold text-xs shadow-sm transition cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed ${
                                            playerSigned
                                                ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                                                : "bg-red-600 hover:bg-red-700 text-white"
                                        }`}
                                    >
                                        {playerSigned ? <CheckCircle2 size={14} /> : <PenTool size={14} />}
                                        <span>
                                            {!ageType
                                                ? "성인 / 미성년자를 먼저 선택해 주세요"
                                                : playerSigned
                                                    ? "서명 완료 (다시 서명)"
                                                    : "서명하기"}
                                        </span>
                                    </button>
                                </div>
                            </div>

                            {/* 미성년자 선택 시 법정대리인(보호자) */}
                            {ageType === "미성년자" && (
                                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 sm:p-4 space-y-2.5">
                                    <p className="text-xs font-extrabold text-slate-800">
                                        법정대리인 (보호자) <span className="text-red-500">* 미성년자 필수</span>
                                    </p>
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                        <div>
                                            <label className="block text-[10px] font-bold text-slate-500 mb-0.5">성명</label>
                                            <input
                                                type="text"
                                                value={guardianName}
                                                onChange={(e) => setGuardianName(e.target.value)}
                                                placeholder="보호자 성명"
                                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[10px] font-bold text-slate-500 mb-0.5">선수와의 관계</label>
                                            <input
                                                type="text"
                                                value={guardianRel}
                                                onChange={(e) => setGuardianRel(e.target.value)}
                                                placeholder="예: 부, 모"
                                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[10px] font-bold text-slate-500 mb-0.5">연락처(비상망)</label>
                                            <input
                                                type="tel"
                                                value={guardianPhone}
                                                onChange={(e) => setGuardianPhone(e.target.value)}
                                                placeholder="010-0000-0000"
                                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                                            />
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setTempPadSigned(false);
                                            setActiveSignTarget("guardian");
                                        }}
                                        className={`w-full py-2.5 rounded-xl font-extrabold text-xs shadow-sm transition cursor-pointer flex items-center justify-center gap-1.5 ${
                                            guardianSigned
                                                ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                                                : "bg-red-600 hover:bg-red-700 text-white"
                                        }`}
                                    >
                                        {guardianSigned ? <CheckCircle2 size={14} /> : <PenTool size={14} />}
                                        <span>{guardianSigned ? "서명 완료 (다시 서명)" : "서명하기"}</span>
                                    </button>
                                </div>
                            )}

                            <p className="text-center font-extrabold text-slate-800 text-xs sm:text-sm pt-1">
                                골프존 레드베터 아카데미 귀중
                            </p>
                                </>
                            )}

                            {pledgeError && (
                                <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold p-3">
                                    {pledgeError}
                                </div>
                            )}
                        </div>

                        {/* 모달 푸터 */}
                        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-100 bg-slate-50/80 flex items-center gap-2.5 shrink-0">
                            {pledgeStep === 1 ? (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => setIsModalOpen(false)}
                                        className="flex-1 py-3 rounded-xl bg-white border border-slate-200 text-slate-700 font-bold text-xs sm:text-sm hover:bg-slate-100 cursor-pointer"
                                    >
                                        닫기
                                    </button>
                                    <button
                                        type="button"
                                        disabled={!agreed}
                                        onClick={() => {
                                            if (!agreed) {
                                                setPledgeError("「위 내용을 확인했습니다」에 체크해 주세요.");
                                                return;
                                            }
                                            setPledgeError("");
                                            setPledgeStep(2);
                                            setTimeout(() => modalBodyRef.current?.scrollTo({ top: 0 }), 0);
                                        }}
                                        className="flex-[2] py-3 rounded-xl bg-brand-navy hover:bg-brand-navy/90 disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold text-xs sm:text-sm shadow-sm cursor-pointer"
                                    >
                                        동의합니다
                                    </button>
                                </>
                            ) : (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setPledgeError("");
                                            setPledgeStep(1);
                                        }}
                                        className="flex-1 py-3 rounded-xl bg-white border border-slate-200 text-slate-700 font-bold text-xs sm:text-sm hover:bg-slate-100 cursor-pointer"
                                    >
                                        이전
                                    </button>
                                    <button
                                        type="button"
                                        disabled={
                                            submitting ||
                                            !agreed ||
                                            !ageType ||
                                            !playerName.trim() ||
                                            !playerSigned ||
                                            (ageType === "미성년자" && (!guardianName.trim() || !guardianSigned))
                                        }
                                        onClick={handleSubmitPledge}
                                        className="flex-[2] py-3 rounded-xl bg-brand-navy hover:bg-brand-navy/90 disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold text-xs sm:text-sm shadow-sm cursor-pointer"
                                    >
                                        {submitting ? "제출 중..." : "제출하기"}
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* 서명 전용 팝업 모달 */}
            {activeSignTarget && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs">
                    <div className="bg-white rounded-3xl max-w-md w-full p-5 shadow-2xl border border-slate-100 space-y-4">
                        <div className="flex items-center justify-between">
                            <h3 className="text-base font-extrabold text-slate-900">
                                {activeSignTarget === "player" ? "참가 선수 서명" : "법정대리인 서명"}
                            </h3>
                            <button
                                type="button"
                                onClick={() => setActiveSignTarget(null)}
                                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <SignaturePad
                            key={activeSignTarget}
                            label="손가락 또는 마우스로 아래 영역에 서명해 주세요"
                            onSignedChange={setTempPadSigned}
                        />

                        <div className="flex items-center gap-2 pt-1">
                            <button
                                type="button"
                                onClick={() => setActiveSignTarget(null)}
                                className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm cursor-pointer"
                            >
                                취소
                            </button>
                            <button
                                type="button"
                                disabled={!tempPadSigned}
                                onClick={() => {
                                    if (activeSignTarget === "player") setPlayerSigned(true);
                                    if (activeSignTarget === "guardian") setGuardianSigned(true);
                                    setActiveSignTarget(null);
                                }}
                                className="flex-[2] py-2.5 rounded-xl bg-brand-navy hover:bg-brand-navy/90 disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold text-xs sm:text-sm shadow-sm cursor-pointer"
                            >
                                저장
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* 개인정보 처리방침 팝업 모달 */}
            {isPrivacyOpen && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm">
                    <div className="bg-white rounded-3xl max-w-lg w-full max-h-[85vh] flex flex-col shadow-xl border border-slate-100 overflow-hidden">
                        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/80 shrink-0">
                            <h3 className="text-sm sm:text-base font-extrabold text-slate-900">개인정보 처리방침</h3>
                            <button
                                type="button"
                                onClick={() => setIsPrivacyOpen(false)}
                                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
                            >
                                <X size={18} />
                            </button>
                        </div>
                        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-xs text-slate-700 leading-relaxed">
                            <p className="font-semibold text-slate-800">
                                골프존 레드베터 아카데미(이하 &quot;아카데미&quot;)는 2027 동계 전지훈련 참가자 일정 조회 및 참가 서약서 전자서명 처리를 위하여 아래와 같이 개인정보를 수집·이용합니다.
                            </p>
                            <div className="space-y-1">
                                <h4 className="font-extrabold text-slate-900">1. 수집 및 이용 항목</h4>
                                <p>• 참가자 본인 확인: 성명, 연락처 뒤 4자리</p>
                                <p>• 서약서 작성: 참가 선수 성명·비상연락처·전자서명, 법정대리인(미성년자) 성명·관계·비상연락처·전자서명</p>
                            </div>
                            <div className="space-y-1">
                                <h4 className="font-extrabold text-slate-900">2. 수집 및 이용 목적</h4>
                                <p>• 전지훈련 개인별 훈련 일정, 항공편, 객실 및 룸메이트 정보 조회</p>
                                <p>• 전지훈련 참가 서약서 동의 여부 및 서명 현황 확인, 안전·응급상황 시 비상 연락</p>
                            </div>
                            <div className="space-y-1">
                                <h4 className="font-extrabold text-slate-900">3. 보유 및 이용 기간</h4>
                                <p>• 2027 동계 전지훈련 종료 및 정산 완료 후 목적 달성 시 지체 없이 파기합니다. (단, 관련 법령에 따라 보존이 필요한 경우 해당 기간 동안 보관)</p>
                            </div>
                            <div className="space-y-1">
                                <h4 className="font-extrabold text-slate-900">4. 동의 거부 권리 및 불이익</h4>
                                <p>• 정보 주체는 개인정보 수집·이용에 대한 동의를 거부할 권리가 있으나, 필수 항목 미동의 시 전지훈련 참가 서약서 제출이 제한될 수 있습니다.</p>
                            </div>
                            <div className="space-y-1">
                                <h4 className="font-extrabold text-slate-900">5. 문의처</h4>
                                <p>• 골프존 레드베터 아카데미 전지훈련 운영팀 및 담당 코치</p>
                            </div>
                        </div>
                        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/80 shrink-0">
                            <button
                                type="button"
                                onClick={() => setIsPrivacyOpen(false)}
                                className="w-full py-2.5 rounded-xl bg-brand-navy hover:bg-brand-navy/90 text-white font-extrabold text-xs sm:text-sm cursor-pointer"
                            >
                                확인
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
