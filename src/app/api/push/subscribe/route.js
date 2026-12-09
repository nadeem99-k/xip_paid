import { NextResponse } from 'next/server';
import { supabase as adminDb } from '@/lib/supabase';
import { getAuthenticatedUser } from '@/lib/auth-helpers';
import { getVapidPublicKey } from '@/lib/push';

export async function GET() {
  try {
    const publicKey = getVapidPublicKey();
    const user = await getAuthenticatedUser();

    let subscribed = false;
    if (user?.id) {
      const { count, error } = await adminDb
        .from('push_subscriptions')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id);

      if (!error && (count || 0) > 0) {
        subscribed = true;
      }
    }

    return NextResponse.json({
      configured: Boolean(publicKey),
      publicKey: publicKey || null,
      subscribed,
    });
  } catch (error) {
    console.error('[Push Subscribe GET] Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const user = await getAuthenticatedUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const sub = body?.subscription;

    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
      return NextResponse.json({ error: 'Invalid push subscription payload' }, { status: 400 });
    }

    const userAgent = req.headers.get('user-agent') || null;

    const { error } = await adminDb
      .from('push_subscriptions')
      .upsert(
        {
          user_id: user.id,
          endpoint: sub.endpoint,
          p256dh: sub.keys.p256dh,
          auth: sub.keys.auth,
          user_agent: userAgent,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'endpoint' }
      );

    if (error) {
      console.error('[Push Subscribe POST] DB error:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[Push Subscribe POST] Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(req) {
  try {
    const user = await getAuthenticatedUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const endpoint = body?.endpoint;

    if (!endpoint) {
      return NextResponse.json({ error: 'Missing endpoint' }, { status: 400 });
    }

    const { error } = await adminDb
      .from('push_subscriptions')
      .delete()
      .eq('user_id', user.id)
      .eq('endpoint', endpoint);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[Push Subscribe DELETE] Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
