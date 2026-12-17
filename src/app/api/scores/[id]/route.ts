import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

const adminSupabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function GET(
    _request: Request,
    context: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await context.params;
        if (!id) {
            return NextResponse.json({ error: 'Scorecard ID가 필요합니다.' }, { status: 400 });
        }

        const { data: scorecard, error } = await adminSupabase
            .from('scorecards')
            .select(`
                id, round_date, course_name, total_score, distance_unit, athlete_id, coach_id, tournament_id, entry_mode,
                athlete:users!scorecards_athlete_id_fkey(name),
                coach:users!scorecards_coach_id_fkey(name),
                holes:scorecard_holes(
                    id, hole_number, par, score, fairway_hit, gir_hit, putts,
                    shots:scorecard_shots(*)
                )
            `)
            .eq('id', id)
            .single();

        if (error || !scorecard) {
            return NextResponse.json({ error: error?.message || 'Not found' }, { status: 404 });
        }

        return NextResponse.json({ scorecard });
    } catch (err: any) {
        return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
    }
}
