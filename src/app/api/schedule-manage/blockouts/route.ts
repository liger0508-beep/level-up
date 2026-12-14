import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const BUCKET = 'records';
const FILE_PATH = 'settings/coach_blockouts.json';

export interface CoachBlockout {
    id: string;
    coachId: string;
    coachName: string;
    type: 'recurring' | 'specific_date';
    dayOfWeek?: number; // 0=Sun, 1=Mon, ..., 6=Sat
    date?: string; // YYYY-MM-DD
    allDay: boolean;
    slots?: string[]; // e.g. ["09:00", "10:00"]
    reason: string;
    createdAt: string;
    createdBy?: string;
}

const CACHE_KEY = '__coachBlockoutsCache';

function getCachedBlockouts(): CoachBlockout[] | null {
    const entry = (globalThis as any)[CACHE_KEY] as { data: CoachBlockout[]; ts: number } | undefined;
    if (entry && Date.now() - entry.ts < 10000) {
        return entry.data;
    }
    return null;
}

function setCachedBlockouts(blockouts: CoachBlockout[]) {
    (globalThis as any)[CACHE_KEY] = { data: blockouts, ts: Date.now() };
}

async function loadBlockouts(): Promise<CoachBlockout[]> {
    const cached = getCachedBlockouts();
    if (cached) return [...cached];

    try {
        const { data: signed } = await supabase.storage
            .from(BUCKET)
            .createSignedUrl(FILE_PATH, 60);

        if (signed?.signedUrl) {
            const res = await fetch(`${signed.signedUrl}&t=${Date.now()}`, { cache: 'no-store' });
            if (res.ok) {
                const text = await res.text();
                const parsed = JSON.parse(text || '[]');
                setCachedBlockouts(parsed);
                return parsed;
            }
        }

        const { data, error } = await supabase.storage
            .from(BUCKET)
            .download(FILE_PATH);

        if (error || !data) return [];
        const text = await data.text();
        const parsed = JSON.parse(text || '[]');
        setCachedBlockouts(parsed);
        return parsed;
    } catch (e) {
        return [];
    }
}

async function saveBlockouts(blockouts: CoachBlockout[]): Promise<boolean> {
    try {
        setCachedBlockouts(blockouts);
        const { error } = await supabase.storage
            .from(BUCKET)
            .upload(FILE_PATH, JSON.stringify(blockouts, null, 2), {
                contentType: 'application/json',
                cacheControl: '0',
                upsert: true
            });
        return !error;
    } catch (e) {
        return false;
    }
}

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url);
        const coachName = searchParams.get('coachName');
        const coachId = searchParams.get('coachId');
        const date = searchParams.get('date');

        let blockouts = await loadBlockouts();

        if (coachName) {
            const clean = coachName.replace(/ (감독|코치|프로)$/, '').trim();
            blockouts = blockouts.filter(b => b.coachName === coachName || b.coachName === clean);
        }

        if (coachId) {
            blockouts = blockouts.filter(b => b.coachId === coachId);
        }

        if (date) {
            const [y, m, d] = date.split('-').map(Number);
            const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
            blockouts = blockouts.filter(b => {
                if (b.type === 'recurring') {
                    return b.dayOfWeek === dayOfWeek;
                }
                return b.date === date;
            });
        }

        return NextResponse.json({ blockouts });
    } catch (err: any) {
        return NextResponse.json({ error: err.message, blockouts: [] }, { status: 500 });
    }
}

export async function POST(request: Request) {
    try {
        const body = await request.json();
        const { coachId, coachName, type, dayOfWeek, date, allDay, slots, reason, createdBy } = body;

        if (!coachName || !type) {
            return NextResponse.json({ error: '필수 입력값이 누락되었습니다.' }, { status: 400 });
        }

        const newRule: CoachBlockout = {
            id: crypto.randomUUID(),
            coachId: coachId || '',
            coachName: coachName.trim(),
            type,
            dayOfWeek: type === 'recurring' ? (dayOfWeek ?? 1) : undefined,
            date: type === 'specific_date' ? date : undefined,
            allDay: Boolean(allDay),
            slots: allDay ? ["08:00", "09:00", "10:00", "11:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00", "19:00", "20:00"] : (slots || []),
            reason: reason || (type === 'recurring' ? '정기 휴무' : '일정 불가'),
            createdAt: new Date().toISOString(),
            createdBy: createdBy || 'admin'
        };

        const existing = await loadBlockouts();
        existing.unshift(newRule);
        const success = await saveBlockouts(existing);

        if (!success) {
            return NextResponse.json({ error: '저장에 실패했습니다.' }, { status: 500 });
        }

        return NextResponse.json({ success: true, rule: newRule });
    } catch (err: any) {
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}

export async function DELETE(request: Request) {
    try {
        const { id } = await request.json();
        if (!id) {
            return NextResponse.json({ error: 'ID가 필요합니다.' }, { status: 400 });
        }

        const existing = await loadBlockouts();
        const filtered = existing.filter(b => b.id !== id);
        const success = await saveBlockouts(filtered);

        if (!success) {
            return NextResponse.json({ error: '삭제에 실패했습니다.' }, { status: 500 });
        }

        return NextResponse.json({ success: true });
    } catch (err: any) {
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}

export async function PATCH(request: Request) {
    try {
        const body = await request.json();
        const { action, coachName, date, slot, allSlotKeys } = body;

        if (!coachName || !date) {
            return NextResponse.json({ error: 'coachName과 date가 필요합니다.' }, { status: 400 });
        }

        const cleanCoachName = coachName.replace(/ (감독|코치|프로)$/, '').trim();
        const [y, m, d] = date.split('-').map(Number);
        const targetDayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();

        const existing = await loadBlockouts();
        let updated: CoachBlockout[] = [];

        const isSameCoach = (ruleCoachName: string) =>
            (ruleCoachName || '').replace(/ (감독|코치|프로)$/, '').trim() === cleanCoachName;

        if (action === 'clearDateSpecific') {
            updated = existing.filter(b => {
                if (isSameCoach(b.coachName) && b.type === 'specific_date' && b.date === date) {
                    return false;
                }
                return true;
            });
        } else if (action === 'unblockSlot') {
            if (!slot) {
                return NextResponse.json({ error: 'slot이 필요합니다.' }, { status: 400 });
            }
            const fallbackSlots: string[] = Array.isArray(allSlotKeys) && allSlotKeys.length > 0
                ? allSlotKeys
                : ["08:00", "09:00", "10:00", "11:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00", "19:00", "20:00"];

            for (const b of existing) {
                const matchCoach = isSameCoach(b.coachName);
                const matchDate =
                    (b.type === 'specific_date' && b.date === date) ||
                    (b.type === 'recurring' && b.dayOfWeek === targetDayOfWeek);

                if (!matchCoach || !matchDate) {
                    updated.push(b);
                    continue;
                }

                const baseSlots = b.allDay
                    ? (Array.isArray(allSlotKeys) && allSlotKeys.length > 0 ? allSlotKeys : (b.slots && b.slots.length > 0 ? b.slots : fallbackSlots))
                    : (Array.isArray(b.slots) ? b.slots : []);

                const remainingSlots = baseSlots.filter(s => s !== slot);
                if (remainingSlots.length > 0) {
                    updated.push({
                        ...b,
                        allDay: false,
                        slots: remainingSlots,
                    });
                }
            }
        } else {
            return NextResponse.json({ error: '지원하지 않는 action입니다.' }, { status: 400 });
        }

        const success = await saveBlockouts(updated);
        if (!success) {
            return NextResponse.json({ error: '수정에 실패했습니다.' }, { status: 500 });
        }

        const dayBlockouts = updated.filter(b => {
            if (!isSameCoach(b.coachName)) return false;
            if (b.type === 'recurring') return b.dayOfWeek === targetDayOfWeek;
            return b.date === date;
        });

        return NextResponse.json({ success: true, dayBlockouts });
    } catch (err: any) {
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}

