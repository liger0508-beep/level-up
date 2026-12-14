import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { TRAINER_NAMES, cleanStaffName } from "@/lib/regular-feedback";

export const dynamic = "force-dynamic";

const adminSupabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const BUCKET = "records";

export interface TrainerAssignmentRecord {
    athlete_id: string;
    trainer_id: string;
    month: string;
    branch: string;
}

function getFilePath(month: string) {
    const safe = month.replace(/[^0-9-]/g, "");
    return `settings/trainer_assignments_${safe}.json`;
}

function getCacheKey(month: string) {
    return `__trainerAssignments_${month}`;
}

async function loadMonthTrainerAssignments(month: string): Promise<TrainerAssignmentRecord[]> {
    const cacheKey = getCacheKey(month);
    const cached = (globalThis as any)[cacheKey] as { data: TrainerAssignmentRecord[]; ts: number } | undefined;
    if (cached && Date.now() - cached.ts < 10000) {
        return [...cached.data];
    }

    const filePath = getFilePath(month);
    try {
        const { data: signed } = await adminSupabase.storage
            .from(BUCKET)
            .createSignedUrl(filePath, 60);
        if (signed?.signedUrl) {
            const res = await fetch(`${signed.signedUrl}&t=${Date.now()}`, { cache: "no-store" });
            if (res.ok) {
                const parsed = JSON.parse((await res.text()) || "[]");
                if (Array.isArray(parsed)) {
                    (globalThis as any)[cacheKey] = { data: parsed, ts: Date.now() };
                    return parsed;
                }
            }
        }
    } catch {
        // ignore
    }

    try {
        const { data } = await adminSupabase.storage.from(BUCKET).download(filePath);
        if (data) {
            const parsed = JSON.parse((await data.text()) || "[]");
            if (Array.isArray(parsed)) {
                (globalThis as any)[cacheKey] = { data: parsed, ts: Date.now() };
                return parsed;
            }
        }
    } catch {
        // ignore
    }

    return [];
}

async function saveMonthTrainerAssignments(month: string, rows: TrainerAssignmentRecord[]): Promise<boolean> {
    try {
        (globalThis as any)[getCacheKey(month)] = { data: rows, ts: Date.now() };
        const { error } = await adminSupabase.storage
            .from(BUCKET)
            .upload(getFilePath(month), JSON.stringify(rows, null, 2), {
                contentType: "application/json",
                cacheControl: "0",
                upsert: true,
            });
        return !error;
    } catch {
        return false;
    }
}

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url);
        const month = searchParams.get("month");
        if (!month) {
            return NextResponse.json({ error: "month가 필요합니다." }, { status: 400 });
        }

        let rows = await loadMonthTrainerAssignments(month);

        // If no monthly file yet, seed from users.assigned_athletes for the 3 trainers
        if (rows.length === 0) {
            const [{ data: trainers }, { data: athletes }] = await Promise.all([
                adminSupabase
                    .from("users")
                    .select("id, name, assigned_athletes")
                    .in("role", ["coach", "headquarter"]),
                adminSupabase
                    .from("users")
                    .select("id, name, branch")
                    .eq("role", "athlete")
                    .eq("status", "등록"),
            ]);

            const athleteByName = new Map((athletes || []).map((a: any) => [a.name, a]));
            const seeded: TrainerAssignmentRecord[] = [];
            (trainers || []).forEach((t: any) => {
                if (!(TRAINER_NAMES as readonly string[]).includes(cleanStaffName(t.name))) return;
                const names = (t.assigned_athletes || "")
                    .split(",")
                    .map((s: string) => s.trim())
                    .filter(Boolean);
                names.forEach((an: string) => {
                    const ath = athleteByName.get(an);
                    if (ath && !seeded.some((s) => s.athlete_id === ath.id)) {
                        seeded.push({
                            athlete_id: ath.id,
                            trainer_id: t.id,
                            month,
                            branch: ath.branch || "전체",
                        });
                    }
                });
            });
            rows = seeded;
        }

        return NextResponse.json({ assignments: rows });
    } catch (err: any) {
        return NextResponse.json({ error: err.message, assignments: [] }, { status: 500 });
    }
}

export async function POST(request: Request) {
    try {
        const serverSupabase = await createServerClient();
        const { data: { user } } = await serverSupabase.auth.getUser();
        if (!user) {
            return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
        }

        const { data: caller } = await adminSupabase
            .from("users")
            .select("role")
            .eq("id", user.id)
            .maybeSingle();

        if (!caller || !["admin", "super_admin", "superadmin", "head_coach", "office", "headquarter"].includes(caller.role)) {
            return NextResponse.json({ error: "권한이 없습니다." }, { status: 403 });
        }

        const { athleteId, trainerId, month, branch } = await request.json();
        if (!athleteId || !month) {
            return NextResponse.json({ error: "athleteId와 month가 필요합니다." }, { status: 400 });
        }

        let current = await loadMonthTrainerAssignments(month);
        // Remove any previous trainer assignment for this athlete in this month (1 trainer per athlete)
        current = current.filter((r) => r.athlete_id !== athleteId);
        if (trainerId) {
            current.push({
                athlete_id: athleteId,
                trainer_id: trainerId,
                month,
                branch: branch || "전체",
            });
        }

        const ok = await saveMonthTrainerAssignments(month, current);
        if (!ok) {
            return NextResponse.json({ error: "저장에 실패했습니다." }, { status: 500 });
        }

        // Sync users.assigned_athletes for the 3 trainers so regular-feedback & inspection stay accurate
        const [{ data: trainers }, { data: athletes }] = await Promise.all([
            adminSupabase
                .from("users")
                .select("id, name")
                .in("role", ["coach", "headquarter"]),
            adminSupabase
                .from("users")
                .select("id, name")
                .eq("role", "athlete"),
        ]);

        const athleteNameMap = new Map((athletes || []).map((a: any) => [a.id, a.name]));
        for (const t of trainers || []) {
            if (!(TRAINER_NAMES as readonly string[]).includes(cleanStaffName(t.name))) continue;
            const assignedNames = current
                .filter((r) => r.trainer_id === t.id)
                .map((r) => athleteNameMap.get(r.athlete_id))
                .filter(Boolean);
            await adminSupabase
                .from("users")
                .update({ assigned_athletes: assignedNames.join(", ") })
                .eq("id", t.id);
        }

        return NextResponse.json({ success: true, assignments: current });
    } catch (err: any) {
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
