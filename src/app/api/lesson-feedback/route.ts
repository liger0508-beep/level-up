import { NextResponse } from "next/server";
import { createClient as createServerClient } from "@/lib/supabase/server";
import {
  getSupabaseAdmin,
  sendPushNotification,
  triggerPushRules,
} from "@/lib/push-notification";
import { fetchEffectiveMonthlyAssignments } from "@/lib/assignment-sync";
import { getKstDateStr } from "@/lib/utils";

const DIRECTOR_ROLES = new Set([
  "admin",
  "head_coach",
  "headquarter",
  "super_admin",
  "superadmin",
]);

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

function isMissingTableError(error: any): boolean {
  const msg = String(error?.message || "");
  return (
    error?.code === "42P01" ||
    error?.code === "PGRST205" ||
    msg.includes("lesson_feedback_comments")
  );
}

async function getCurrentStaffUser() {
  const supabase = await createServerClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return { error: NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 }) };
  }

  const supabaseAdmin = getSupabaseAdmin();
  const { data: userRow } = await supabaseAdmin
    .from("users")
    .select("id, name, role")
    .eq("id", user.id)
    .maybeSingle();

  if (!userRow || !STAFF_ROLES.has(userRow.role)) {
    return { error: NextResponse.json({ error: "접근 권한이 없습니다." }, { status: 403 }) };
  }

  return { userRow, supabaseAdmin };
}

async function enrichComments(supabaseAdmin: ReturnType<typeof getSupabaseAdmin>, rows: any[]) {
  if (!rows || rows.length === 0) return [];

  const userIds = Array.from(
    new Set(
      rows.flatMap((r) => [r.author_id, r.athlete_id]).filter(Boolean)
    )
  );
  const analysisIds = Array.from(
    new Set(rows.map((r) => r.analysis_id).filter(Boolean))
  );

  const [{ data: usersData }, { data: recordsData }] = await Promise.all([
    userIds.length > 0
      ? supabaseAdmin.from("users").select("id, name, branch").in("id", userIds)
      : Promise.resolve({ data: [] as any[] }),
    analysisIds.length > 0
      ? supabaseAdmin
          .from("records")
          .select("id, title, category, content, created_at")
          .in("id", analysisIds)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  const userMap = new Map<string, { name: string; branch?: string }>();
  (usersData || []).forEach((u: any) => userMap.set(u.id, { name: u.name, branch: u.branch }));

  const extractCoachContent = (raw?: string | null): string | null => {
    if (!raw) return null;
    let text = raw;
    const memoIdx = text.indexOf("[메모]");
    if (memoIdx !== -1) text = text.substring(0, memoIdx);
    const coachIdx = text.indexOf("[분석 내용 - 코치]");
    if (coachIdx === -1) return null;
    let afterCoach = text.substring(coachIdx + "[분석 내용 - 코치]".length);
    for (const marker of ["[분석 내용 - 트레이너]", "[트레이너 내용]", "[교정 후]"]) {
      const idx = afterCoach.indexOf(marker);
      if (idx !== -1) afterCoach = afterCoach.substring(0, idx);
    }
    const trimmed = afterCoach.trim();
    return trimmed || null;
  };

  const recordMap = new Map<
    string,
    { title?: string; category?: string; coach_content?: string | null; created_at?: string }
  >();
  (recordsData || []).forEach((rec: any) =>
    recordMap.set(rec.id, {
      title: rec.title,
      category: rec.category,
      coach_content: extractCoachContent(rec.content),
      created_at: rec.created_at,
    })
  );

  return rows.map((r) => {
    const author = userMap.get(r.author_id);
    const athlete = userMap.get(r.athlete_id);
    const rec = r.analysis_id ? recordMap.get(r.analysis_id) : undefined;
    return {
      id: r.id,
      athlete_id: r.athlete_id,
      analysis_id: r.analysis_id || null,
      author_id: r.author_id,
      author_name: author?.name || "코치",
      author_role: r.author_role || "coach",
      feedback_type: r.feedback_type || "comment",
      content: r.content || "",
      media: Array.isArray(r.media) ? r.media : [],
      periodic_answers: r.periodic_answers || null,
      is_read_by_director: Boolean(r.is_read_by_director),
      created_at: r.created_at,
      athlete_name: athlete?.name || "선수",
      athlete_branch: athlete?.branch || "",
      analysis_date: rec?.created_at || null,
      analysis_title: rec?.title || null,
      analysis_category: rec?.category || null,
      analysis_coach_content: rec?.coach_content || null,
    };
  });
}

export async function GET(request: Request) {
  try {
    const auth = await getCurrentStaffUser();
    if ("error" in auth) return auth.error;
    const { supabaseAdmin } = auth;

    const { searchParams } = new URL(request.url);
    const mode = searchParams.get("mode");
    const athleteId = searchParams.get("athleteId");
    const analysisId = searchParams.get("analysisId");

    if (mode === "counts") {
      const { data: rows, error: countErr } = await supabaseAdmin
        .from("lesson_feedback_comments")
        .select("analysis_id")
        .not("analysis_id", "is", null);

      if (countErr) {
        if (isMissingTableError(countErr)) {
          return NextResponse.json({ counts: {}, needsMigration: true });
        }
        throw countErr;
      }

      const counts: Record<string, number> = {};
      (rows || []).forEach((r: any) => {
        if (!r.analysis_id) return;
        counts[r.analysis_id] = (counts[r.analysis_id] || 0) + 1;
      });
      return NextResponse.json({ counts, needsMigration: false });
    }

    if (mode === "overview") {
      const currentMonth = getKstDateStr().slice(0, 7);
      const [
        { data: commentsRaw, error: commentsErr },
        { data: athletesData },
        { rows: assignData },
        { data: analysesData },
        { data: coachesData },
      ] = await Promise.all([
        supabaseAdmin
          .from("lesson_feedback_comments")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(200),
        supabaseAdmin
          .from("users")
          .select("id, name, branch")
          .eq("role", "athlete")
          .eq("status", "등록")
          .order("name"),
        fetchEffectiveMonthlyAssignments(supabaseAdmin, currentMonth),
        supabaseAdmin
          .from("records")
          .select("id, user_id, created_at")
          .eq("type", "analysis")
          .order("created_at", { ascending: false })
          .limit(500),
        supabaseAdmin
          .from("users")
          .select("id, name")
          .in("role", ["coach", "head_coach"]),
      ]);

      if (commentsErr) {
        if (isMissingTableError(commentsErr)) {
          return NextResponse.json({
            comments: [],
            overview: [],
            unreadCount: 0,
            needsMigration: true,
          });
        }
        throw commentsErr;
      }

      const enrichedComments = await enrichComments(supabaseAdmin, commentsRaw || []);
      const coachNameMap = new Map<string, string>();
      (coachesData || []).forEach((c: any) => coachNameMap.set(c.id, c.name));

      const athleteCoachesMap = new Map<string, string[]>();
      (assignData || []).forEach((a: any) => {
        if (!a.athlete_id || !a.coach_id) return;
        const cName = coachNameMap.get(a.coach_id);
        if (!cName) return;
        const arr = athleteCoachesMap.get(a.athlete_id) || [];
        if (!arr.includes(cName)) arr.push(cName);
        athleteCoachesMap.set(a.athlete_id, arr);
      });

      const latestAnalysisMap = new Map<string, { id: string; created_at: string }>();
      (analysesData || []).forEach((rec: any) => {
        if (!rec.user_id || latestAnalysisMap.has(rec.user_id)) return;
        latestAnalysisMap.set(rec.user_id, { id: rec.id, created_at: rec.created_at });
      });

      const commentsByAthlete = new Map<string, typeof enrichedComments>();
      enrichedComments.forEach((c) => {
        const arr = commentsByAthlete.get(c.athlete_id) || [];
        arr.push(c);
        commentsByAthlete.set(c.athlete_id, arr);
      });

      const overview = (athletesData || []).map((ath: any) => {
        const list = commentsByAthlete.get(ath.id) || [];
        const latestAnalysis = latestAnalysisMap.get(ath.id);
        return {
          athlete_id: ath.id,
          athlete_name: ath.name,
          athlete_branch: ath.branch || "",
          coach_names: athleteCoachesMap.get(ath.id) || [],
          latest_analysis_id: latestAnalysis?.id || null,
          latest_analysis_date: latestAnalysis?.created_at || null,
          latest_comment: list[0] || null,
          latest_periodic_coach:
            list.find((c) => c.feedback_type === "periodic_check" && c.author_role === "coach") ||
            null,
          latest_periodic_trainer:
            list.find((c) => c.feedback_type === "periodic_check" && c.author_role === "trainer") ||
            null,
          unread_count: list.filter((c) => !c.is_read_by_director && c.author_role !== "director")
            .length,
        };
      });

      const unreadCount = enrichedComments.filter(
        (c) => !c.is_read_by_director && c.author_role !== "director"
      ).length;

      return NextResponse.json({
        comments: enrichedComments,
        overview,
        unreadCount,
        needsMigration: false,
      });
    }

    let query = supabaseAdmin
      .from("lesson_feedback_comments")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(150);

    if (athleteId) query = query.eq("athlete_id", athleteId);
    if (analysisId) query = query.eq("analysis_id", analysisId);

    const { data, error } = await query;
    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json({ comments: [], needsMigration: true });
      }
      throw error;
    }

    const comments = await enrichComments(supabaseAdmin, data || []);
    return NextResponse.json({ comments, needsMigration: false });
  } catch (error: any) {
    console.error("GET /api/lesson-feedback error:", error);
    return NextResponse.json(
      { error: error?.message || "피드백 조회 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await getCurrentStaffUser();
    if ("error" in auth) return auth.error;
    const { userRow, supabaseAdmin } = auth;

    const body = await request.json();
    const {
      athlete_id,
      analysis_id = null,
      author_role = "coach",
      feedback_type = "comment",
      content = "",
      media = [],
      periodic_answers = null,
    } = body;

    if (!athlete_id) {
      return NextResponse.json({ error: "athlete_id가 필요합니다." }, { status: 400 });
    }
    const cleanContent = String(content || "").trim();
    const cleanMedia = Array.isArray(media) ? media : [];
    if (!cleanContent && cleanMedia.length === 0 && !periodic_answers) {
      return NextResponse.json(
        { error: "피드백 내용 또는 사진/영상 첨부가 필요합니다." },
        { status: 400 }
      );
    }

    const validRole: "coach" | "trainer" | "director" =
      DIRECTOR_ROLES.has(userRow.role) || (userRow.name || "").includes("성시우")
        ? "director"
        : userRow.role === "trainer"
        ? "trainer"
        : "coach";

    const isDirectorAuthor = validRole === "director";

    const { data: inserted, error: insertError } = await supabaseAdmin
      .from("lesson_feedback_comments")
      .insert({
        athlete_id,
        analysis_id: analysis_id || null,
        author_id: userRow.id,
        author_role: validRole,
        feedback_type: feedback_type === "periodic_check" ? "periodic_check" : "comment",
        content: cleanContent,
        media: cleanMedia,
        periodic_answers,
        is_read_by_director: isDirectorAuthor,
      })
      .select("*")
      .single();

    if (insertError) {
      if (isMissingTableError(insertError)) {
        return NextResponse.json(
          { error: "DB 테이블(lesson_feedback_comments)이 아직 생성되지 않았습니다." },
          { status: 503 }
        );
      }
      throw insertError;
    }

    const [enriched] = await enrichComments(supabaseAdmin, [inserted]);

    // 푸시 알림 발송 (실패해도 코멘트 저장은 성공 처리)
    try {
      const athleteName = enriched?.athlete_name || "선수";
      const authorName = userRow.name || "코치";
      const previewText =
        cleanContent.slice(0, 60) ||
        (cleanMedia.length > 0 ? "사진/영상 자료를 첨부했습니다." : "정기 점검이 등록되었습니다.");

      if (!isDirectorAuthor) {
        // 코치/트레이너 작성 → 감독/관리자에게 푸시
        const { data: directors } = await supabaseAdmin
          .from("users")
          .select("id")
          .or("role.in.(admin,head_coach,headquarter,super_admin,superadmin),name.ilike.%성시우%");

        const targetIds = Array.from(
          new Set((directors || []).map((d: any) => d.id).filter((id: string) => id && id !== userRow.id))
        );

        const roleLabel = validRole === "trainer" ? "트레이너" : "레슨코치";
        await sendPushNotification({
          userIds: targetIds,
          title: `[레슨 피드백] ${athleteName} 선수 (${roleLabel})`,
          body: `${authorName}: ${previewText}`,
          url: "/admin/lesson-inspection",
        });

        await triggerPushRules({
          eventType: "lesson_feedback",
          relatedUserIds: targetIds,
          variables: {
            athleteName,
            authorName,
            content: previewText,
          },
          url: "/admin/lesson-inspection",
        });
      } else {
        // 감독 작성 → 해당 선수 담당 코치에게 푸시
        const currentMonth = getKstDateStr().slice(0, 7);
        const { rows: effectiveRows } = await fetchEffectiveMonthlyAssignments(
          supabaseAdmin,
          currentMonth
        );

        const targetIds = Array.from(
          new Set(
            (effectiveRows || [])
              .filter((a: any) => a.athlete_id === athlete_id)
              .map((a: any) => a.coach_id)
              .filter((id: string) => id && id !== userRow.id)
          )
        );

        await sendPushNotification({
          userIds: targetIds,
          title: `[감독 피드백] ${athleteName} 선수`,
          body: `${authorName}: ${previewText}`,
          url: "/coach-athletes",
        });

        await triggerPushRules({
          eventType: "director_feedback",
          relatedUserIds: targetIds,
          variables: {
            athleteName,
            authorName,
            content: previewText,
          },
          url: "/coach-athletes",
        });
      }
    } catch (pushErr) {
      console.error("Lesson feedback push error:", pushErr);
    }

    return NextResponse.json({ comment: enriched });
  } catch (error: any) {
    console.error("POST /api/lesson-feedback error:", error);
    return NextResponse.json(
      { error: error?.message || "코멘트 저장 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await getCurrentStaffUser();
    if ("error" in auth) return auth.error;
    const { userRow, supabaseAdmin } = auth;

    const body = await request.json();
    const { action, ids, id, content } = body;

    if (action === "mark_read" && Array.isArray(ids) && ids.length > 0) {
      const { error } = await supabaseAdmin
        .from("lesson_feedback_comments")
        .update({ is_read_by_director: true })
        .in("id", ids);

      if (error && !isMissingTableError(error)) throw error;
      return NextResponse.json({ success: true });
    }

    if (action === "update_content" && id) {
      const trimmed = typeof content === "string" ? content.trim() : "";
      if (!trimmed) {
        return NextResponse.json(
          { error: "피드백 내용을 입력해주세요." },
          { status: 400 }
        );
      }

      const { data: target } = await supabaseAdmin
        .from("lesson_feedback_comments")
        .select("id, author_id")
        .eq("id", id)
        .maybeSingle();

      if (!target) {
        return NextResponse.json(
          { error: "피드백을 찾을 수 없습니다." },
          { status: 404 }
        );
      }

      const isSuperAdmin =
        userRow.role === "super_admin" ||
        userRow.role === "superadmin" ||
        userRow.name === "슈퍼관리자";

      if (target.author_id !== userRow.id && !isSuperAdmin) {
        return NextResponse.json(
          { error: "수정 권한이 없습니다." },
          { status: 403 }
        );
      }

      const { data: updated, error } = await supabaseAdmin
        .from("lesson_feedback_comments")
        .update({ content: trimmed })
        .eq("id", id)
        .select("*")
        .single();

      if (error) throw error;
      return NextResponse.json({ comment: updated });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("PATCH /api/lesson-feedback error:", error);
    return NextResponse.json(
      { error: error?.message || "상태 업데이트 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await getCurrentStaffUser();
    if ("error" in auth) return auth.error;
    const { userRow, supabaseAdmin } = auth;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "id가 필요합니다." }, { status: 400 });
    }

    const { data: target } = await supabaseAdmin
      .from("lesson_feedback_comments")
      .select("id, author_id")
      .eq("id", id)
      .maybeSingle();

    if (!target) {
      return NextResponse.json({ error: "피드백을 찾을 수 없습니다." }, { status: 404 });
    }

    if (target.author_id !== userRow.id && !DIRECTOR_ROLES.has(userRow.role)) {
      return NextResponse.json({ error: "삭제 권한이 없습니다." }, { status: 403 });
    }

    const { error } = await supabaseAdmin
      .from("lesson_feedback_comments")
      .delete()
      .eq("id", id);

    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("DELETE /api/lesson-feedback error:", error);
    return NextResponse.json(
      { error: error?.message || "코멘트 삭제 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
