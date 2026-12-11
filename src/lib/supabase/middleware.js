import { createServerClient } from '@supabase/ssr'
import { NextResponse } from 'next/server'
import { fetchWithRetry } from './fetchWithRetry'

const ALLOWED_ORIGIN = 'https://xippaid.cv'

function applyApiCorsHeaders(response) {
    response.headers.set('Access-Control-Allow-Origin', ALLOWED_ORIGIN)
    response.headers.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS')
    response.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
    response.headers.set('Vary', 'Origin')
    return response
}

export async function updateSession(request) {
    const pathname = request.nextUrl.pathname

    if (pathname.startsWith('/api/') && request.method === 'OPTIONS') {
        return applyApiCorsHeaders(new NextResponse(null, { status: 204 }))
    }

    let supabaseResponse = NextResponse.next({
        request,
    })

    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        {
            global: {
                fetch: fetchWithRetry,
            },
            cookies: {
                getAll() {
                    return request.cookies.getAll()
                },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value }) =>
                        request.cookies.set(name, value)
                    )
                    supabaseResponse = NextResponse.next({
                        request,
                    })
                    cookiesToSet.forEach(({ name, value, options }) =>
                        supabaseResponse.cookies.set(name, value, options)
                    )
                },
            },
        }
    )

    const {
        data: { user },
    } = await supabase.auth.getUser()

    const isPublicApi =
        pathname.startsWith('/api/telegram/webhook') ||
        pathname.startsWith('/api/cron/') ||
        pathname === '/api/promo/validate' ||
        pathname === '/api/settings' ||
        pathname === '/api/support' ||
        pathname.startsWith('/api/public/')

    // Protect routes that require authentication
    if (
        !user &&
        !isPublicApi &&
        (pathname.startsWith('/dashboard') ||
            pathname.startsWith('/admin') ||
            pathname.startsWith('/api/'))
    ) {
        if (pathname.startsWith('/api/')) {
            return applyApiCorsHeaders(
                NextResponse.json(
                    { error: 'Authentication required' },
                    { status: 401 }
                )
            )
        }

        const url = request.nextUrl.clone()
        url.pathname = '/login'
        return NextResponse.redirect(url)
    }

    if (pathname.startsWith('/api/')) {
        applyApiCorsHeaders(supabaseResponse)
    }

    return supabaseResponse
}
