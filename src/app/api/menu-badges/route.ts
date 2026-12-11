import { NextRequest, NextResponse } from "next/server";
import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

function getAdminSupabase() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
        throw new Error("Missing Supabase admin credentials");
    }
    return createAdminClient(url, key);
}

const STAFF_ROLES = new Set([
    "coach",
    "trainer",
    "head_coach",
    "admin",
    "headquarter",
    "office",
    "super_admin",
    "superadmin",
]);

export async function GET(request: NextRequest) {
    try {
        const supabase = await createServerSupabase();
        const {
            data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
            return NextResponse.json({ analysis: 0, feedback: 0, schedule: 0 });
        }

        const admin = getAdminSupabase();
        const { data: profile } = await admin
            .from("users")
            .select("id, role, name")
            .eq("id", user.id)
            .maybeSingle();

        const role = profile?.role || "guest";
        const isStaff = STAFF_ROLES.has(role);

        const { searchParams } = new URL(request.url);
        const analysisSeenAt = searchParams.get("analysisSeenAt");
        const scheduleSeenAt = searchParams.get("scheduleSeenAt");

        let targetAthleteIds: string[] | null = null;
        if (role === "athlete") {
            targetAthleteIds = [user.id];
        } else if (role === "parent") {
            const { data: children } = await admin
                .from("users")
                .select("id")
                .eq("parent_id", user.id);
            targetAthleteIds = (children || []).map((c: any) => c.id);
        }

        const analysisPromise = (async () => {
            if (!analysisSeenAt) return 0;
            if (targetAthleteIds && targetAthleteIds.length === 0) return 0;

            let q = admin
                .from("records")
                .select("id", { count: "exact", head: true })
                .eq("type", "analysis")
                .gt("inserted_at", analysisSeenAt);

            if (targetAthleteIds) {
                q = q.in("user_id", targetAthleteIds);
            }
            const { count, error } = await q;
            if (error) return 0;
            return count || 0;
        })();

        const feedbackPromise = (async () => {
            if (!isStaff) return 0;
            const { count, error } = await admin
                .from("lesson_feedback_comments")
                .select("id", { count: "exact", head: true })
                .eq("is_read_by_director", false)
                .neq("author_role", "director");
            if (error) return 0;
            return count || 0;
        })();

        const schedulePromise = (async () => {
            if (!scheduleSeenAt) return 0;
            if (targetAthleteIds && targetAthleteIds.length === 0) return 0;

            let q = admin
                .from("schedules")
                .select("id", { count: "exact", head: true })
                .neq("status", "cancelled")
                .gt("created_at", scheduleSeenAt);

            if (targetAthleteIds) {
                q = q.in("user_id", targetAthleteIds);
            }
            const { count, error } = await q;
            if (error) return 0;
            return count || 0;
        })();

        const [analysis, feedback, schedule] = await Promise.all([
            analysisPromise,
            feedbackPromise,
            schedulePromise,
        ]);

        return NextResponse.json(
            { analysis, feedback, schedule },
            { headers: { "Cache-Control": "no-store, max-age=0" } }
        );
    } catch (err) {
        console.error("Failed to fetch menu badges:", err);
        return NextResponse.json({ analysis: 0, feedback: 0, schedule: 0 });
    }
}
