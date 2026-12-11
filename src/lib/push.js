import { setVapidDetails, sendNotification } from 'web-push';
import { supabase as adminDb } from '@/lib/supabase';

let vapidConfigured = false;

export function getVapidPublicKey() {
  return process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY || '';
}

function ensureVapidConfigured() {
  if (vapidConfigured) return true;

  const publicKey = getVapidPublicKey();
  const privateKey = process.env.VAPID_PRIVATE_KEY || '';
  const subject = process.env.VAPID_SUBJECT || 'mailto:support@xippro.ai';

  if (!publicKey || !privateKey) {
    console.warn('[Push] VAPID keys not configured; skipping web push.');
    return false;
  }

  setVapidDetails(subject, publicKey, privateKey);
  vapidConfigured = true;
  return true;
}

async function dispatchPushBatch(subscriptions, payload) {
  if (!subscriptions || subscriptions.length === 0) {
    return { total: 0, sent: 0, failed: 0, cleaned: 0 };
  }

  const message = JSON.stringify({
    title: payload.title || 'XIP AI Update',
    body: payload.body || '',
    icon: payload.icon || '/icons/icon-192x192.png',
    badge: payload.badge || '/icons/icon-192x192.png',
    url: payload.url || '/dashboard',
    tag: payload.tag || 'xip-notification',
  });

  const expiredIds = [];
  let sent = 0;
  let failed = 0;
  const CHUNK_SIZE = 50;

  for (let i = 0; i < subscriptions.length; i += CHUNK_SIZE) {
    const chunk = subscriptions.slice(i, i + CHUNK_SIZE);
    await Promise.allSettled(
      chunk.map(async (sub) => {
        try {
          await sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.p256dh,
                auth: sub.auth,
              },
            },
            message
          );
          sent += 1;
        } catch (err) {
          failed += 1;
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            expiredIds.push(sub.id);
          } else {
            console.warn('[Push] Delivery failed for endpoint:', err?.statusCode || err?.message);
          }
        }
      })
    );
  }

  if (expiredIds.length > 0) {
    await adminDb.from('push_subscriptions').delete().in('id', expiredIds);
  }

  return { total: subscriptions.length, sent, failed, cleaned: expiredIds.length };
}

export async function sendPushToUser(userId, payload) {
  if (!userId) return { sent: 0, failed: 0, skipped: true };
  if (!ensureVapidConfigured()) return { sent: 0, failed: 0, skipped: true };

  try {
    const { data: subscriptions, error } = await adminDb
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('user_id', userId);

    if (error) {
      console.warn('[Push] Could not load push_subscriptions:', error.message);
      return { sent: 0, failed: 0, skipped: true, error: error.message };
    }

    return await dispatchPushBatch(subscriptions, payload);
  } catch (err) {
    console.error('[Push] Unexpected sendPushToUser error:', err);
    return { sent: 0, failed: 0, error: err.message };
  }
}

export async function sendPushToAll(payload) {
  if (!ensureVapidConfigured()) return { total: 0, sent: 0, failed: 0, skipped: true };

  try {
    const { data: subscriptions, error } = await adminDb
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth');

    if (error) {
      console.warn('[Push] Could not load push_subscriptions:', error.message);
      return { total: 0, sent: 0, failed: 0, skipped: true, error: error.message };
    }

    return await dispatchPushBatch(subscriptions, payload);
  } catch (err) {
    console.error('[Push] Unexpected sendPushToAll error:', err);
    return { total: 0, sent: 0, failed: 0, error: err.message };
  }
}

async function getAudienceUserIds(audience) {
  if (audience === 'paid') {
    const { data, error } = await adminDb
      .from('payments')
      .select('user_id')
      .eq('status', 'approved');
    if (error || !data) return [];
    return [...new Set(data.map((r) => r.user_id).filter(Boolean))];
  }

  if (audience === 'app_installed') {
    const { data } = await adminDb
      .from('system_settings')
      .select('value')
      .eq('key', 'pwa_user_registry')
      .maybeSingle();
    const registry = data?.value && typeof data.value === 'object' ? data.value : {};
    return Object.entries(registry)
      .filter(([, entry]) => Boolean(entry?.pwa_installed || entry?.standalone))
      .map(([uid]) => uid);
  }

  return null;
}

export async function sendPushToAudience(audience, payload) {
  if (!audience || audience === 'all') {
    return sendPushToAll(payload);
  }
  if (!ensureVapidConfigured()) return { total: 0, sent: 0, failed: 0, skipped: true };

  try {
    const targetUserIds = await getAudienceUserIds(audience);
    if (!targetUserIds || targetUserIds.length === 0) {
      return { total: 0, sent: 0, failed: 0, cleaned: 0, emptyAudience: true };
    }

    const { data: subscriptions, error } = await adminDb
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .in('user_id', targetUserIds);

    if (error) {
      console.warn('[Push] Could not load push_subscriptions for audience:', error.message);
      return { total: 0, sent: 0, failed: 0, skipped: true, error: error.message };
    }

    return await dispatchPushBatch(subscriptions, payload);
  } catch (err) {
    console.error('[Push] Unexpected sendPushToAudience error:', err);
    return { total: 0, sent: 0, failed: 0, error: err.message };
  }
}

export async function getPushSubscriptionStats() {
  try {
    const [subsRes, paidRes, regRes] = await Promise.all([
      adminDb.from('push_subscriptions').select('user_id'),
      adminDb.from('payments').select('user_id').eq('status', 'approved'),
      adminDb.from('system_settings').select('value').eq('key', 'pwa_user_registry').maybeSingle(),
    ]);

    if (subsRes.error) {
      return {
        totalDevices: 0,
        uniqueUsers: 0,
        paidPushUsers: 0,
        appInstalledPushUsers: 0,
        appInstalledUsers: 0,
        tableMissing: subsRes.error.code === 'PGRST205',
      };
    }

    const subs = subsRes.data || [];
    const subscribedUserIds = new Set(subs.map((row) => row.user_id).filter(Boolean));
    const paidUserIds = new Set((paidRes.data || []).map((row) => row.user_id).filter(Boolean));
    const registry = regRes?.data?.value && typeof regRes.data.value === 'object' ? regRes.data.value : {};
    const appInstalledUserIds = new Set(
      Object.entries(registry)
        .filter(([, entry]) => Boolean(entry?.pwa_installed || entry?.standalone))
        .map(([uid]) => uid)
    );

    const paidPushUsers = [...subscribedUserIds].filter((id) => paidUserIds.has(id)).length;
    const appInstalledPushUsers = [...subscribedUserIds].filter((id) => appInstalledUserIds.has(id)).length;

    return {
      totalDevices: subs.length,
      uniqueUsers: subscribedUserIds.size,
      paidPushUsers,
      appInstalledPushUsers,
      appInstalledUsers: appInstalledUserIds.size,
      tableMissing: false,
    };
  } catch {
    return {
      totalDevices: 0,
      uniqueUsers: 0,
      paidPushUsers: 0,
      appInstalledPushUsers: 0,
      appInstalledUsers: 0,
      tableMissing: false,
    };
  }
}
