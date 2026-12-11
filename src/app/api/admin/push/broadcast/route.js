import { NextResponse } from 'next/server';
import { supabase as adminDb } from '@/lib/supabase';
import { getAuthenticatedUser } from '@/lib/auth-helpers';
import { getPushSubscriptionStats, sendPushToAudience, sendPushToUser } from '@/lib/push';
import { runDailyPushIfDue } from '@/lib/daily-push';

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

    const bodyJson = await req.json();
    const { title, body, url, userId, userEmail, targetMode, runDailyNow } = bodyJson;

    // Trigger configured daily auto-notification immediately
    if (runDailyNow) {
      const result = await runDailyPushIfDue({ force: true, bypassTimeCheck: true });
      if (result.skipped) {
        return NextResponse.json(
          {
            success: false,
            error: result.error || result.reason || 'Push notifications are not configured.',
          },
          { status: 400 }
        );
      }
      return NextResponse.json({
        success: true,
        message: `Auto-notification sent to ${result.sent || 0} device(s) out of ${result.total || 0}.`,
        ...result,
      });
    }

    if (!title?.trim() || !body?.trim()) {
      return NextResponse.json(
        { error: 'Notification title and message are required.' },
        { status: 400 }
      );
    }

    const safeUrl = typeof url === 'string' && url.startsWith('/') ? url : '/dashboard';

    // Targeted notification to a specific user (by userId or userEmail)
    if (userId || userEmail?.trim()) {
      let targetId = userId || null;
      let targetLabel = userEmail?.trim() || userId;

      if (!targetId && userEmail?.trim()) {
        const { data: targetUser, error: userErr } = await adminDb
          .from('users')
          .select('id, email')
          .ilike('email', userEmail.trim())
          .maybeSingle();

        if (userErr || !targetUser) {
          return NextResponse.json(
            { success: false, error: `User "${userEmail.trim()}" not found.` },
            { status: 404 }
          );
        }
        targetId = targetUser.id;
        targetLabel = targetUser.email;
      }

      const result = await sendPushToUser(targetId, {
        title: title.trim(),
        body: body.trim(),
        url: safeUrl,
        tag: `admin-direct-${targetId}-${Date.now()}`,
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

      if (!result.total) {
        return NextResponse.json(
          {
            success: false,
            error: `${targetLabel} has not enabled mobile push notifications yet.`,
          },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        message: `Sent to ${result.sent} device(s) for ${targetLabel}.`,
        ...result,
      });
    }

    // Audience broadcast: 'all' | 'paid' | 'app_installed'
    const audience = ['paid', 'app_installed'].includes(targetMode) ? targetMode : 'all';
    const result = await sendPushToAudience(audience, {
      title: title.trim(),
      body: body.trim(),
      url: safeUrl,
      tag: `admin-broadcast-${audience}-${Date.now()}`,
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

    const audienceLabel =
      audience === 'paid'
        ? 'paid users'
        : audience === 'app_installed'
          ? 'app-installed users'
          : 'subscribed users';

    if (result.emptyAudience || result.total === 0) {
      return NextResponse.json(
        {
          success: false,
          error: `No ${audienceLabel} with active push notifications found yet.`,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Sent to ${result.sent} device(s) out of ${result.total} (${audienceLabel}).`,
      ...result,
    });
  } catch (error) {
    console.error('[Admin Push Broadcast POST] Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
