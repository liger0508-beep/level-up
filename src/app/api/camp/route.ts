import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const SHEET_CSV_URL =
    "https://docs.google.com/spreadsheets/d/1GWHzYXj5AtD7CtfmvuKC_DWj7wcN8dX87Zak80ExcY4/export?format=csv&gid=1133296704";
const ROOM_SHEET_CSV_URL =
    "https://docs.google.com/spreadsheets/d/1GWHzYXj5AtD7CtfmvuKC_DWj7wcN8dX87Zak80ExcY4/gviz/tq?tqx=out:csv&sheet=%EC%88%99%EC%86%8C";

function getSupabaseAdmin() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return null;
    return createClient(url, key);
}

function parseCsvRows(csvText: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = "";
    let inQuotes = false;
    for (let i = 0; i < csvText.length; i++) {
        const ch = csvText[i];
        const next = csvText[i + 1];
        if (inQuotes) {
            if (ch === '"' && next === '"') {
                cell += '"';
                i++;
            } else if (ch === '"') {
                inQuotes = false;
            } else {
                cell += ch;
            }
        } else {
            if (ch === '"') {
                inQuotes = true;
            } else if (ch === ",") {
                row.push(cell.trim());
                cell = "";
            } else if (ch === "\n" || ch === "\r") {
                if (ch === "\r" && next === "\n") i++;
                row.push(cell.trim());
                if (row.some((v) => v !== "")) rows.push(row);
                row = [];
                cell = "";
            } else {
                cell += ch;
            }
        }
    }
    if (cell.length > 0 || row.length > 0) {
        row.push(cell.trim());
        if (row.some((v) => v !== "")) rows.push(row);
    }
    return rows;
}

function normalizeDate(val: string): string {
    if (!val) return "";
    const cleaned = val.replace(/\./g, "-").replace(/\//g, "-").replace(/\s+/g, "");
    const m = cleaned.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
    return val;
}

function normalizePhoneLast4(val: string): string {
    if (!val) return "";
    const digits = val.replace(/\D/g, "");
    return digits.length >= 4 ? digits.slice(-4) : digits;
}

function findCol(headers: string[], keywords: string[]): number {
    return headers.findIndex((h) => {
        const norm = h.replace(/\s+/g, "").toLowerCase();
        return keywords.some((k) => norm.includes(k));
    });
}

export async function GET() {
    try {
        const [res, roomRes] = await Promise.all([
            fetch(SHEET_CSV_URL, { cache: "no-store" }),
            fetch(ROOM_SHEET_CSV_URL, { cache: "no-store" }).catch(() => null),
        ]);
        if (!res.ok) {
            return NextResponse.json({ error: `Sheet fetch failed: ${res.status}` }, { status: 502 });
        }
        const csvText = await res.text();
        const rows = parseCsvRows(csvText);
        const headerIdx = rows.findIndex((r) =>
            r.some((c) => c.replace(/\s+/g, "").includes("이름") || c.replace(/\s+/g, "").includes("성명"))
        );

        if (headerIdx === -1) {
            return NextResponse.json({ participants: [], rooms: [] });
        }

        const headers = rows[headerIdx];
        const idxName = findCol(headers, ["이름", "성명", "선수명"]);
        const idxPhone = findCol(headers, ["전화", "연락처", "뒷자리", "번호"]);
        const idxRole = findCol(headers, ["구분", "역할", "직책", "소속구분"]);
        const idxBranch = findCol(headers, ["지점", "센터", "아카데미"]);
        const idxGender = findCol(headers, ["성별"]);
        const idxCoach = findCol(headers, ["담임", "코치"]);
        const idxIn = findCol(headers, ["체크인", "입실", "출국일"]);
        const idxOut = findCol(headers, ["체크아웃", "퇴실", "입국일"]);
        const idxFlightType = findCol(headers, ["항공구분", "항공여부"]);
        const idxDepAirport = findCol(headers, ["출국공항", "출발공항"]);
        const idxDepFlight = findCol(headers, ["출국편", "출발편"]);
        const idxDepTime = findCol(headers, ["출국시간", "출발시간"]);
        const idxArrTime = findCol(headers, ["도착시간", "방콕도착"]);
        const idxRoom = findCol(headers, ["객실", "호실", "방번호", "room"]);
        const idxSigned = findCol(headers, ["동의서서명", "서명"]);

        // Fetch camp_checkins & registered users from Supabase
        const supabase = getSupabaseAdmin();
        const checkinMap = new Map<string, { viewed_at: string | null; signed_at: string | null; age_type: string | null }>();
        const registeredNames = new Set<string>();
        if (supabase) {
            const [{ data: checkins }, { data: regUsers }] = await Promise.all([
                supabase.from("camp_checkins").select("name, phone, viewed_at, signed_at, age_type"),
                supabase.from("users").select("name"),
            ]);
            if (checkins) {
                for (const c of checkins) {
                    checkinMap.set(`${c.name}__${c.phone || ""}`, {
                        viewed_at: c.viewed_at,
                        signed_at: c.signed_at,
                        age_type: c.age_type,
                    });
                }
            }
            if (regUsers) {
                for (const u of regUsers) {
                    if (u.name) registeredNames.add(u.name.trim());
                }
            }
        }

        const participants: any[] = [];
        const rooms: any[] = [];

        for (let i = headerIdx + 1; i < rows.length; i++) {
            const r = rows[i];
            const name = (r[idxName] || "").trim();
            if (!name) continue;

            const phone = idxPhone !== -1 ? normalizePhoneLast4(r[idxPhone] || "") : "";
            const checkin = checkinMap.get(`${name}__${phone}`);

            const p = {
                name,
                phone,
                role: idxRole !== -1 && r[idxRole] ? r[idxRole] : "선수",
                branch: idxBranch !== -1 && r[idxBranch] ? r[idxBranch] : "GLA",
                gender: idxGender !== -1 ? r[idxGender] || "" : "",
                coach: idxCoach !== -1 ? r[idxCoach] || "" : "",
                checkIn: idxIn !== -1 ? normalizeDate(r[idxIn] || "") : "",
                checkOut: idxOut !== -1 ? normalizeDate(r[idxOut] || "") : "",
                flightType: idxFlightType !== -1 ? r[idxFlightType] || "" : "",
                depAirport: idxDepAirport !== -1 ? r[idxDepAirport] || "" : "",
                depFlight: idxDepFlight !== -1 ? r[idxDepFlight] || "" : "",
                depTime: idxDepTime !== -1 ? r[idxDepTime] || "" : "",
                arrTime: idxArrTime !== -1 ? r[idxArrTime] || "" : "",
                room: idxRoom !== -1 ? r[idxRoom] || "" : "",
                signed: idxSigned !== -1 ? (r[idxSigned] || "").trim() : "",
                viewedAt: checkin?.viewed_at || null,
                signedAt: checkin?.signed_at || null,
                ageType: checkin?.age_type || null,
                isRegistered:
                    registeredNames.has(name) ||
                    (name.length >= 2 &&
                        Array.from(registeredNames).some(
                            (regName) => regName.includes(name) || name.includes(regName)
                        )),
            };

            participants.push(p);
        }

        // Parse "숙소" tab for room & roommate info
        const normalizeShortDate = (val: string) => {
            if (!val) return "";
            const full = normalizeDate(val);
            if (/^\d{4}-\d{2}-\d{2}$/.test(full)) return full;
            const m = val.replace(/\s+/g, "").match(/^(\d{1,2})\.(\d{1,2})$/);
            if (m) return `2027-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
            return val;
        };

        const personRoomMap = new Map<string, string>();
        if (roomRes && roomRes.ok) {
            const roomCsv = await roomRes.text();
            const roomRows = parseCsvRows(roomCsv);
            const rHeaderIdx = roomRows.findIndex((r) =>
                r.some((c) => c.replace(/\s+/g, "").includes("인원1"))
            );
            if (rHeaderIdx !== -1) {
                const rHeaders = roomRows[rHeaderIdx];
                const slotCols: number[] = [];
                for (const label of ["인원1", "인원2", "인원3", "인원4"]) {
                    const idx = rHeaders.findIndex((h) => h.replace(/\s+/g, "") === label);
                    if (idx !== -1) slotCols.push(idx);
                }

                for (let i = rHeaderIdx + 1; i < roomRows.length; i++) {
                    const r = roomRows[i];
                    const rawRoomNo = (r[1] || r[0] || "").trim();
                    if (!rawRoomNo) continue;
                    const roomLabel = rawRoomNo.includes("호") ? rawRoomNo : `${rawRoomNo}호실`;

                    for (const colIdx of slotCols) {
                        const memberName = (r[colIdx] || "").trim();
                        if (!memberName) continue;
                        const cIn = normalizeShortDate((r[colIdx + 1] || "").trim());
                        const cOut = normalizeShortDate((r[colIdx + 2] || "").trim());
                        rooms.push({
                            room: roomLabel,
                            name: memberName,
                            checkIn: cIn,
                            checkOut: cOut,
                        });
                        if (!personRoomMap.has(memberName)) {
                            personRoomMap.set(memberName, roomLabel);
                        }
                    }
                }
            }
        }

        // Fallback/sync room label on participants
        for (const p of participants) {
            const fromRoomTab = personRoomMap.get(p.name);
            if (fromRoomTab) {
                p.room = fromRoomTab;
            } else if (p.room && !p.room.includes("호")) {
                p.room = `${p.room}호실`;
            }
        }

        // If "숙소" tab had no rows, fall back to participant.room
        if (rooms.length === 0) {
            for (const p of participants) {
                if (p.room) {
                    rooms.push({
                        room: p.room,
                        name: p.name,
                        checkIn: p.checkIn,
                        checkOut: p.checkOut,
                    });
                }
            }
        }

        return NextResponse.json({ participants, rooms });
    } catch (err: any) {
        return NextResponse.json({ error: err?.message || "Unknown error" }, { status: 500 });
    }
}

export async function POST(req: Request) {
    try {
        const body = await req.json();
        const { action, name, phone, ageType } = body || {};

        if (!name) {
            return NextResponse.json({ error: "이름이 필요합니다." }, { status: 400 });
        }

        const supabase = getSupabaseAdmin();
        if (supabase) {
            const nowIso = new Date().toISOString();
            const phoneKey = phone || "";

            const { data: existing } = await supabase
                .from("camp_checkins")
                .select("id, viewed_at, signed_at")
                .eq("name", name)
                .eq("phone", phoneKey)
                .maybeSingle();

            if (existing) {
                const updates: any = { updated_at: nowIso };
                if (action === "view" && !existing.viewed_at) {
                    updates.viewed_at = nowIso;
                }
                if (action === "sign") {
                    if (!existing.viewed_at) updates.viewed_at = nowIso;
                    updates.signed_at = nowIso;
                    if (ageType) updates.age_type = ageType;
                }
                await supabase.from("camp_checkins").update(updates).eq("id", existing.id);
            } else {
                await supabase.from("camp_checkins").insert({
                    name,
                    phone: phoneKey,
                    viewed_at: nowIso,
                    signed_at: action === "sign" ? nowIso : null,
                    age_type: ageType || null,
                    updated_at: nowIso,
                });
            }
        }

        return NextResponse.json({ ok: true });
    } catch (err: any) {
        return NextResponse.json({ error: err?.message || "Submit failed" }, { status: 500 });
    }
}
