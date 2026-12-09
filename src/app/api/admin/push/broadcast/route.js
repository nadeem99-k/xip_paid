import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth-helpers';
import { getPushSubscriptionStats, sendPushToAll } from '@/lib/push';

export async function GET() {
  try {
    const user = await getAuthenticatedUser();
    if (!user || user.role !== 'admin') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const stats = await getPushSubscriptionStats();
    return NextResponse.json({ success: true, ...stats });
  } catch (error) {
    console.error('[Admin Push Broadcast GET] Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const user = await getAuthenticatedUser();
    if (!user || user.role !== 'admin') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const { title, body, url } = await req.json();

    if (!title?.trim() || !body?.trim()) {
      return NextResponse.json(
        { error: 'Notification title and message are required.' },
        { status: 400 }
      );
    }

    const safeUrl = typeof url === 'string' && url.startsWith('/') ? url : '/dashboard';

    const result = await sendPushToAll({
      title: title.trim(),
      body: body.trim(),
      url: safeUrl,
      tag: `admin-broadcast-${Date.now()}`,
    });

    if (result.skipped) {
      return NextResponse.json(
        {
          success: false,
          error: result.error || 'Push notifications are not configured or push_subscriptions table is missing.',
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Sent to ${result.sent} device(s) out of ${result.total}.`,
      ...result,
    });
  } catch (error) {
    console.error('[Admin Push Broadcast POST] Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
