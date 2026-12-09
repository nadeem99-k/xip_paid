import { NextResponse } from 'next/server';
import { runDailyPushIfDue } from '@/lib/daily-push';

export async function GET(req) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
      const authHeader = req.headers.get('authorization');
      if (authHeader !== `Bearer ${cronSecret}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
    }

    const result = await runDailyPushIfDue({ force: false, bypassTimeCheck: true });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error('[Cron Daily Push] Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
