import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createClient as createServerClient } from "@/lib/supabase/server";
import {
    DEFAULT_REGULAR_FEEDBACK_TEMPLATE,
    RegularFeedbackTemplate,
} from "@/lib/regular-feedback";

export const dynamic = "force-dynamic";

const adminSupabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const BUCKET = "records";
const FILE_PATH = "settings/regular_feedback_template.json";
const CACHE_KEY = "__regularFeedbackTemplateCache";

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

async function loadTemplate(): Promise<RegularFeedbackTemplate> {
    const cached = (globalThis as any)[CACHE_KEY] as { data: RegularFeedbackTemplate; ts: number } | undefined;
    if (cached && Date.now() - cached.ts < 10000) {
        return cached.data;
    }

    try {
        const { data: signed } = await adminSupabase.storage
            .from(BUCKET)
            .createSignedUrl(FILE_PATH, 60);

        if (signed?.signedUrl) {
            const res = await fetch(`${signed.signedUrl}&t=${Date.now()}`, { cache: "no-store" });
            if (res.ok) {
                const text = await res.text();
                const parsed = JSON.parse(text);
                if (parsed?.sections?.length) {
                    (globalThis as any)[CACHE_KEY] = { data: parsed, ts: Date.now() };
                    return parsed;
                }
            }
        }
    } catch {
        // ignore and fallback
    }

    try {
        const { data } = await adminSupabase.storage.from(BUCKET).download(FILE_PATH);
        if (data) {
            const parsed = JSON.parse(await data.text());
            if (parsed?.sections?.length) {
                (globalThis as any)[CACHE_KEY] = { data: parsed, ts: Date.now() };
                return parsed;
            }
        }
    } catch {
        // ignore
    }

    return DEFAULT_REGULAR_FEEDBACK_TEMPLATE;
}

async function saveTemplate(template: RegularFeedbackTemplate): Promise<boolean> {
    try {
        (globalThis as any)[CACHE_KEY] = { data: template, ts: Date.now() };
        const { error } = await adminSupabase.storage
            .from(BUCKET)
            .upload(FILE_PATH, JSON.stringify(template, null, 2), {
                contentType: "application/json",
                cacheControl: "0",
                upsert: true,
            });
        return !error;
    } catch {
        return false;
    }
}

export async function GET() {
    try {
        const caller = await getCallerProfile();
        if (!caller || caller.role === "athlete" || caller.role === "parent") {
            return NextResponse.json({ error: "접근 권한이 없습니다." }, { status: 403 });
        }

        const template = await loadTemplate();
        return NextResponse.json({ template });
    } catch (err: any) {
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}

export async function PUT(request: Request) {
    try {
        const caller = await getCallerProfile();
        const canEditTemplate =
            caller &&
            (caller.role === "admin" ||
                caller.role === "super_admin" ||
                caller.role === "superadmin" ||
                caller.role === "headquarter" ||
                caller.name === "슈퍼관리자");

        if (!canEditTemplate) {
            return NextResponse.json({ error: "슈퍼관리자 또는 총괄만 설문지를 수정할 수 있습니다." }, { status: 403 });
        }

        const body = await request.json();
        if (!body?.sections || !Array.isArray(body.sections)) {
            return NextResponse.json({ error: "잘못된 설문지 형식입니다." }, { status: 400 });
        }

        const updated: RegularFeedbackTemplate = {
            sections: body.sections,
            updatedAt: new Date().toISOString(),
            updatedBy: caller.name || "슈퍼관리자",
        };

        const ok = await saveTemplate(updated);
        if (!ok) {
            return NextResponse.json({ error: "설문지 저장에 실패했습니다." }, { status: 500 });
        }

        return NextResponse.json({ success: true, template: updated });
    } catch (err: any) {
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
