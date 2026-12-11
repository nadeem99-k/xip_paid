import { supabase as adminDb } from '@/lib/supabase';
import { sendPushToAudience } from '@/lib/push';

export const DEFAULT_DAILY_PUSH_CONFIG = {
  enabled: true,
  audience: 'all', // 'all' | 'paid' | 'app_installed'
  title: '✨ XIP AI Daily Reminder',
  body: 'Aaj ka 1 Free Coin claim karna na bhulein! Studio open karein aur AI photos banayein.',
  url: '/dashboard',
  hour_pkt: 10,
};

let lastCheckTimestampMs = 0;
let inFlightPromise = null;
const CHECK_THROTTLE_MS = 5 * 60 * 1000;

export function getTodayPktInfo(now = new Date()) {
  const pktMs = now.getTime() + 5 * 60 * 60 * 1000;
  const pktDate = new Date(pktMs);
  const year = pktDate.getUTCFullYear();
  const month = String(pktDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(pktDate.getUTCDate()).padStart(2, '0');
  return {
    dateStr: `${year}-${month}-${day}`,
    hourPkt: pktDate.getUTCHours(),
  };
}

export async function runDailyPushIfDue({ force = false, bypassTimeCheck = false } = {}) {
  if (!force && Date.now() - lastCheckTimestampMs < CHECK_THROTTLE_MS) {
    return { skipped: true, reason: 'throttled' };
  }

  if (inFlightPromise) {
    return inFlightPromise;
  }

  inFlightPromise = (async () => {
    lastCheckTimestampMs = Date.now();
    try {
      const { data: rows, error } = await adminDb
        .from('system_settings')
        .select('key, value')
        .in('key', ['daily_push_config', 'daily_push_last_sent']);

      if (error) {
        return { skipped: true, reason: error.message };
      }

      const map = {};
      (rows || []).forEach((r) => {
        map[r.key] = r.value;
      });

      const config = {
        ...DEFAULT_DAILY_PUSH_CONFIG,
        ...(map.daily_push_config || {}),
      };

      if (!force && !config.enabled) {
        return { skipped: true, reason: 'disabled' };
      }

      const { dateStr, hourPkt } = getTodayPktInfo();
      const targetHour = Number.isFinite(Number(config.hour_pkt)) ? Number(config.hour_pkt) : 10;

      if (!force && !bypassTimeCheck && hourPkt < targetHour) {
        return { skipped: true, reason: 'before_scheduled_hour', hourPkt, targetHour };
      }

      const lastSent = map.daily_push_last_sent;
      if (!force && lastSent?.date === dateStr) {
        return { skipped: true, reason: 'already_sent_today', date: dateStr };
      }

      // Claim today's slot before sending to prevent duplicate sends across concurrent requests
      await adminDb.from('system_settings').upsert(
        {
          key: 'daily_push_last_sent',
          value: {
            date: dateStr,
            status: 'sending',
            startedAt: new Date().toISOString(),
          },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      );

      const targetAudience = config.audience || 'all';
      const result = await sendPushToAudience(targetAudience, {
        title: config.title || DEFAULT_DAILY_PUSH_CONFIG.title,
        body: config.body || DEFAULT_DAILY_PUSH_CONFIG.body,
        url: config.url || '/dashboard',
        tag: `daily-reminder-${dateStr}`,
      });

      await adminDb.from('system_settings').upsert(
        {
          key: 'daily_push_last_sent',
          value: {
            date: dateStr,
            audience: targetAudience,
            status: 'sent',
            sent: result.sent || 0,
            total: result.total || 0,
            failed: result.failed || 0,
            sentAt: new Date().toISOString(),
          },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      );

      return { skipped: false, date: dateStr, ...result };
    } catch (err) {
      console.error('[DailyPush] Error:', err);
      return { skipped: true, error: err.message };
    } finally {
      inFlightPromise = null;
    }
  })();

  return inFlightPromise;
}
