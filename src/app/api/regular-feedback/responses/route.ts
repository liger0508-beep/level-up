import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { RegularFeedbackResponse } from "@/lib/regular-feedback";

export const dynamic = "force-dynamic";

const adminSupabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const BUCKET = "records";

function getFilePath(periodKey: string) {
    const safeKey = periodKey.replace(/[^a-zA-Z0-9_-]/g, "");
    return `settings/regular_feedback_responses_${safeKey}.json`;
}

function getCacheKey(periodKey: string) {
    return `__regularFeedbackResp_${periodKey}`;
}

async function getCallerProfile() {
    const serverSupabase = await createServerClient();
    const { data: { user } } = await serverSupabase.auth.getUser();
    if (!user) return null;
    const { data: profile } = await adminSupabase
        .from("users")
        .select("id, name, role")
        .eq("id", user.id)
        .maybeSingle();
    return profile;
}

async function loadResponses(periodKey: string): Promise<RegularFeedbackResponse[]> {
    const cacheKey = getCacheKey(periodKey);
    const cached = (globalThis as any)[cacheKey] as { data: RegularFeedbackResponse[]; ts: number } | undefined;
    if (cached && Date.now() - cached.ts < 10000) {
        return [...cached.data];
    }

    const filePath = getFilePath(periodKey);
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

async function saveResponses(periodKey: string, responses: RegularFeedbackResponse[]): Promise<boolean> {
    try {
        (globalThis as any)[getCacheKey(periodKey)] = { data: responses, ts: Date.now() };
        const { error } = await adminSupabase.storage
            .from(BUCKET)
            .upload(getFilePath(periodKey), JSON.stringify(responses, null, 2), {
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
        const caller = await getCallerProfile();
        if (!caller || caller.role === "athlete" || caller.role === "parent") {
            return NextResponse.json({ error: "접근 권한이 없습니다." }, { status: 403 });
        }

        const { searchParams } = new URL(request.url);
        const periodKey = searchParams.get("periodKey");
        if (!periodKey) {
            return NextResponse.json({ error: "periodKey가 필요합니다." }, { status: 400 });
        }

        const isAdminOrHQ =
            caller.role === "admin" ||
            caller.role === "super_admin" ||
            caller.role === "superadmin" ||
            caller.role === "headquarter" ||
            caller.name === "슈퍼관리자";

        const all = await loadResponses(periodKey);
        const filtered = isAdminOrHQ ? all : all.filter((r) => r.coachId === caller.id);

        return NextResponse.json({ responses: filtered });
    } catch (err: any) {
        return NextResponse.json({ error: err.message, responses: [] }, { status: 500 });
    }
}

export async function POST(request: Request) {
    try {
        const caller = await getCallerProfile();
        if (!caller || caller.role === "athlete" || caller.role === "parent") {
            return NextResponse.json({ error: "접근 권한이 없습니다." }, { status: 403 });
        }

        const body = await request.json();
        const { periodKey, yearMonth, round, coachId, coachName, coachType, athleteId, athleteName, answers, sectionAttachments } = body;

        if (!periodKey || !yearMonth || !round || !coachId || !athleteId || !athleteName || !answers) {
            return NextResponse.json({ error: "필수 항목이 누락되었습니다." }, { status: 400 });
        }

        const existing = await loadResponses(periodKey);
        const recordId = `${periodKey}_${coachId}_${athleteId}`;
        const now = new Date().toISOString();
        const idx = existing.findIndex((r) => r.id === recordId);

        const nextRecord: RegularFeedbackResponse = {
            id: recordId,
            periodKey,
            yearMonth,
            round: round === 2 ? 2 : 1,
            coachId,
            coachName: coachName || caller.name || "",
            coachType: coachType === "trainer" ? "trainer" : "coach",
            athleteId,
            athleteName,
            answers,
            sectionAttachments: sectionAttachments && typeof sectionAttachments === "object" ? sectionAttachments : undefined,
            createdAt: idx >= 0 ? existing[idx].createdAt : now,
            updatedAt: now,
        };

        if (idx >= 0) {
            existing[idx] = nextRecord;
        } else {
            existing.unshift(nextRecord);
        }

        const ok = await saveResponses(periodKey, existing);
        if (!ok) {
            return NextResponse.json({ error: "저장에 실패했습니다." }, { status: 500 });
        }

        return NextResponse.json({ success: true, response: nextRecord });
    } catch (err: any) {
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}

export async function DELETE(request: Request) {
    try {
        const caller = await getCallerProfile();
        if (!caller || caller.role === "athlete" || caller.role === "parent") {
            return NextResponse.json({ error: "접근 권한이 없습니다." }, { status: 403 });
        }

        const { periodKey, id } = await request.json();
        if (!periodKey || !id) {
            return NextResponse.json({ error: "periodKey와 id가 필요합니다." }, { status: 400 });
        }

        const isAdmin =
            caller.role === "admin" ||
            caller.role === "super_admin" ||
            caller.role === "superadmin" ||
            caller.name === "슈퍼관리자";

        const existing = await loadResponses(periodKey);
        const target = existing.find((r) => r.id === id);
        if (!target) {
            return NextResponse.json({ success: true });
        }
        if (!isAdmin && target.coachId !== caller.id) {
            return NextResponse.json({ error: "본인이 작성한 피드백만 삭제할 수 있습니다." }, { status: 403 });
        }

        const filtered = existing.filter((r) => r.id !== id);
        const ok = await saveResponses(periodKey, filtered);
        if (!ok) {
            return NextResponse.json({ error: "삭제에 실패했습니다." }, { status: 500 });
        }

        return NextResponse.json({ success: true });
    } catch (err: any) {
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
