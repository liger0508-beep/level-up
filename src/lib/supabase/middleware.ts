import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function updateSession(request: NextRequest) {
    let supabaseResponse = NextResponse.next({
        request,
    })

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-key';

    const supabase = createServerClient(
        url,
        key,
        {
            cookies: {
                getAll() {
                    return request.cookies.getAll()
                },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value, options }) => {
                        request.cookies.set({ name, value, ...options })
                    })
                    supabaseResponse = NextResponse.next({
                        request,
                    })
                    cookiesToSet.forEach(({ name, value, options }) => {
                        supabaseResponse.cookies.set({ name, value, ...options })
                    })
                },
            },
        }
    )

    let user = null;
    let shouldClearAuthCookies = false;

    try {
        const {
            data,
            error,
        } = await supabase.auth.getUser();
        user = data?.user ?? null;
        if (error && (error.code === 'refresh_token_not_found' || error.message?.includes('Refresh Token'))) {
            shouldClearAuthCookies = true;
        }
    } catch (err: any) {
        if (err?.code === 'refresh_token_not_found' || err?.message?.includes('Refresh Token')) {
            shouldClearAuthCookies = true;
        }
    }

    const clearSbCookies = (res: NextResponse) => {
        if (!shouldClearAuthCookies) return res;
        request.cookies.getAll().forEach(({ name }) => {
            if (name.startsWith('sb-')) {
                res.cookies.delete(name);
            }
        });
        return res;
    };

    // Route Protection
    if (!user && 
        !request.nextUrl.pathname.startsWith('/login') && 
        !request.nextUrl.pathname.startsWith('/signup') && 
        !request.nextUrl.pathname.startsWith('/find-id') && 
        !request.nextUrl.pathname.startsWith('/forgot-password') && 
        !request.nextUrl.pathname.startsWith('/auth') && 
        !request.nextUrl.pathname.startsWith('/api/auth') && 
        !request.nextUrl.pathname.startsWith('/public') && 
        !request.nextUrl.pathname.startsWith('/privacy') && 
        !request.nextUrl.pathname.startsWith('/terms') && 
        !request.nextUrl.pathname.startsWith('/delete-account') &&
        !request.nextUrl.pathname.startsWith('/kiosk') && 
        !request.nextUrl.pathname.startsWith('/api/kiosk') && 
        !request.nextUrl.pathname.startsWith('/api/public-report') && 
        !request.nextUrl.pathname.startsWith('/api/admin/check-sg') && 
        !request.nextUrl.pathname.startsWith('/api/schedules') && 
        !request.nextUrl.pathname.startsWith('/api/schedule-manage') && 
        !request.nextUrl.pathname.startsWith('/api/debug-records')) {
        const url = request.nextUrl.clone()
        url.pathname = '/login'
        return clearSbCookies(NextResponse.redirect(url))
    }

    if (user && (request.nextUrl.pathname.startsWith('/login') || request.nextUrl.pathname.startsWith('/signup'))) {
        const url = request.nextUrl.clone()
        url.pathname = '/'
        return NextResponse.redirect(url)
    }

    return clearSbCookies(supabaseResponse)
}
