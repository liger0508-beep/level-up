'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient, createAdminClient } from '@/lib/supabase/server'

export async function login(formData: FormData) {
    const supabase = await createClient()

    const email = formData.get('email') as string
    const password = formData.get('password') as string

    const { data: authData, error } = await supabase.auth.signInWithPassword({
        email,
        password,
    })

    if (error) {
        redirect('/login?message=' + encodeURIComponent('이메일 또는 비밀번호가 올바르지 않습니다.'))
    }

    if (authData.user) {
        const adminSupabase = await createAdminClient()
        const { data: profile } = await adminSupabase
            .from('users')
            .select('role, status')
            .eq('id', authData.user.id)
            .maybeSingle()

        if (profile?.status === '퇴직') {
            await supabase.auth.signOut()
            redirect('/login?message=' + encodeURIComponent('퇴직 처리된 계정입니다. 관리자에게 문의하세요.'))
        }
        if (profile?.status === '휴직') {
            await supabase.auth.signOut()
            redirect('/login?message=' + encodeURIComponent('휴직 상태인 계정입니다. 관리자에게 문의하세요.'))
        }

        await supabase.from('login_logs').insert([{ user_id: authData.user.id }])
        // 새롭게 추가한 활동 로그 테이블에도 'login' 기록 남기기
        await supabase.from('user_activity_logs').insert([{ user_id: authData.user.id, activity_type: 'login' }])
    }

    revalidatePath('/', 'layout')
    redirect('/')
}

export async function signup(formData: FormData) {
    const supabase = await createClient()

    const email = formData.get('email') as string
    const password = formData.get('password') as string
    const name = formData.get('name') as string
    const role = formData.get('role') as string
    const phone = formData.get('phone') as string
    const branch = formData.get('branch') as string
    const athleteId = (formData.get('athlete_id') as string) || null
    const marketingAgreed = formData.get('marketing_agreed') === 'true'
    // 중복 확인 (이름 또는 전화번호 중 하나라도 같으면 차단)
    const adminSupabase = await createAdminClient()
    const { data: existingByName } = await adminSupabase
        .from('users')
        .select('id')
        .eq('name', name)
        .limit(1)
        .maybeSingle()

    if (existingByName) {
        redirect(`/signup?message=${encodeURIComponent('동일한 이름으로 가입된 계정이 이미 존재합니다. (동명이인 불가)')}`)
    }

    if (phone) {
        const numericPhone = phone.replace(/[^0-9]/g, '')
        const phoneCandidates = Array.from(new Set([phone, numericPhone].filter(Boolean)))
        const { data: existingByPhone } = await adminSupabase
            .from('users')
            .select('id')
            .in('phone', phoneCandidates)
            .limit(1)
            .maybeSingle()

        if (existingByPhone) {
            redirect(`/signup?message=${encodeURIComponent('동일한 전화번호로 가입된 계정이 이미 존재합니다.')}`)
        }
    }

    const { data: signUpData, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
            data: {
                name,
                role,
                phone,
                branch,
                is_marketing_agreed: marketingAgreed,
                ...(athleteId ? { athlete_id: athleteId } : {}),
            },
        },
    })

    if (error) {
        let errorMessage = error.message
        if (error.message.includes('User already registered')) {
            errorMessage = '이미 가입된 이메일입니다.'
        }
        redirect(`/signup?message=${encodeURIComponent(`회원가입 중 오류가 발생했습니다: ${errorMessage}`)}`)
    }

    if (role === 'parent' && athleteId && signUpData?.user?.id) {
        const { data: existingMapping } = await adminSupabase
            .from('parent_athlete_mappings')
            .select('id')
            .eq('parent_id', signUpData.user.id)
            .eq('athlete_id', athleteId)
            .limit(1)
            .maybeSingle()

        if (!existingMapping) {
            await adminSupabase
                .from('parent_athlete_mappings')
                .insert([{ parent_id: signUpData.user.id, athlete_id: athleteId }])
        }
    }

    revalidatePath('/', 'layout')
    redirect('/')
}

