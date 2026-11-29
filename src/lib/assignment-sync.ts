export async function fetchEffectiveMonthlyAssignments(
  supabase: any,
  targetMonth: string,
  withRelations = false
): Promise<{ rows: any[]; isCarriedOver: boolean; sourceMonth: string | null }> {
  const selectClause = withRelations
    ? `
      *,
      coach:coach_id (id, name, branch),
      athlete:athlete_id (id, name, branch)
    `
    : "coach_id, athlete_id, month, branch";

  const { data: currentRows } = await supabase
    .from("monthly_assignments")
    .select(selectClause)
    .eq("month", targetMonth);

  if (currentRows && currentRows.length > 0) {
    return { rows: currentRows, isCarriedOver: false, sourceMonth: targetMonth };
  }

  // Fallback to the latest previous month's assignments (only carry over from 2026-11 onward)
  const { data: latestPrev } = await supabase
    .from("monthly_assignments")
    .select("month")
    .gte("month", "2026-11")
    .lt("month", targetMonth)
    .order("month", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!latestPrev?.month) {
    return { rows: [], isCarriedOver: false, sourceMonth: null };
  }

  const { data: prevRows } = await supabase
    .from("monthly_assignments")
    .select(selectClause)
    .eq("month", latestPrev.month);

  const carried = (prevRows || []).map((r: any) => ({
    ...r,
    month: targetMonth,
  }));

  return { rows: carried, isCarriedOver: true, sourceMonth: latestPrev.month };
}

export async function ensureMonthMaterialized(supabase: any, targetMonth: string) {
  const { rows, isCarriedOver } = await fetchEffectiveMonthlyAssignments(
    supabase,
    targetMonth,
    false
  );
  if (!isCarriedOver || rows.length === 0) return;

  const payload = rows
    .filter((r: any) => r.athlete_id && r.coach_id)
    .map((r: any) => ({
      athlete_id: r.athlete_id,
      coach_id: r.coach_id,
      month: targetMonth,
      branch: r.branch || "전체",
    }));

  if (payload.length > 0) {
    await supabase
      .from("monthly_assignments")
      .upsert(payload, { onConflict: "athlete_id,month" });
  }
}
