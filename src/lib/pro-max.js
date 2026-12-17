import { supabase as adminDb } from '@/lib/supabase';
import { isProMaxPackageName, PRO_MAX_24H_LIMIT } from '@/lib/pricing';

const SUBSCRIPTIONS_KEY = 'pro_max_subscriptions';
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

async function getSubscriptionsMap() {
    const { data } = await adminDb
        .from('system_settings')
        .select('value')
        .eq('key', SUBSCRIPTIONS_KEY)
        .maybeSingle();

    return data?.value && typeof data.value === 'object' ? { ...data.value } : {};
}

async function saveSubscriptionsMap(map) {
    await adminDb
        .from('system_settings')
        .upsert(
            {
                key: SUBSCRIPTIONS_KEY,
                value: map,
                updated_at: new Date().toISOString(),
            },
            { onConflict: 'key' }
        );
}

/**
 * Activates a 30-day Pro Max unlimited subscription for a user.
 */
export async function activateUserProMax(userId, paymentId = null, durationDays = 30) {
    if (!userId) return null;

    const nowMs = Date.now();
    const map = await getSubscriptionsMap();
    const existing = map[userId];
    const existingEndMs = existing?.expiresAt ? Date.parse(existing.expiresAt) : 0;
    const baseMs = Number.isFinite(existingEndMs) && existingEndMs > nowMs ? existingEndMs : nowMs;
    const expiresAt = new Date(baseMs + durationDays * 24 * 60 * 60 * 1000).toISOString();

    map[userId] = {
        startedAt: existing?.startedAt || new Date(nowMs).toISOString(),
        expiresAt,
        paymentId: paymentId || existing?.paymentId || null,
        updatedAt: new Date(nowMs).toISOString(),
    };

    await adminDb
        .from('users')
        .update({ package: 'Pro Max' })
        .eq('id', userId);

    await saveSubscriptionsMap(map);

    return { startedAt: map[userId].startedAt, expiresAt };
}

/**
 * Checks whether a user currently has an active Pro Max 1-month subscription.
 * Automatically resets expired subscriptions back to 'free'.
 */
export async function getUserProMaxStatus(user) {
    if (!user?.id || !isProMaxPackageName(user.package)) {
        return { active: false, expired: false, expiresAt: null };
    }

    const map = await getSubscriptionsMap();
    let entry = map[user.id];

    // Fallback: derive expiry from latest approved Pro Max payment if registry entry isn't present
    if (!entry?.expiresAt) {
        const { data: latestPayment } = await adminDb
            .from('payments')
            .select('id, created_at, timestamp, package')
            .eq('user_id', user.id)
            .eq('status', 'approved')
            .order('created_at', { ascending: false })
            .limit(10);

        const proMaxPay = (latestPayment || []).find((p) => isProMaxPackageName(p.package));
        if (proMaxPay) {
            const startMs = Date.parse(proMaxPay.created_at || proMaxPay.timestamp || '');
            if (Number.isFinite(startMs)) {
                entry = {
                    startedAt: new Date(startMs).toISOString(),
                    expiresAt: new Date(startMs + THIRTY_DAYS_MS).toISOString(),
                    paymentId: proMaxPay.id,
                };
                map[user.id] = entry;
                await saveSubscriptionsMap(map).catch(() => {});
            }
        }
    }

    if (entry?.expiresAt) {
        const expMs = Date.parse(entry.expiresAt);
        if (Number.isFinite(expMs) && Date.now() > expMs) {
            await adminDb
                .from('users')
                .update({ package: 'free' })
                .eq('id', user.id);

            delete map[user.id];
            await saveSubscriptionsMap(map).catch(() => {});

            return { active: false, expired: true, expiresAt: entry.expiresAt };
        }
        return { active: true, expired: false, expiresAt: entry.expiresAt };
    }

    // Manual admin override without payment record: keep active until changed
    return { active: true, expired: false, expiresAt: null };
}

/**
 * Enforces the silent 20-images-per-24-hours fair-use cap for Pro Max users
 * to protect upstream API rate limits.
 */
export async function checkProMax24hLimit(userId) {
    if (!userId) return { allowed: false, count: 0, limit: PRO_MAX_24H_LIMIT };

    const sinceIso = new Date(Date.now() - TWENTY_FOUR_HOURS_MS).toISOString();
    const { count, error } = await adminDb
        .from('generations')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .gte('created_at', sinceIso);

    if (error) {
        console.warn('[ProMax] Failed to check 24h generation count:', error.message);
        return { allowed: true, count: 0, limit: PRO_MAX_24H_LIMIT };
    }

    const used = count || 0;
    return {
        allowed: used < PRO_MAX_24H_LIMIT,
        count: used,
        limit: PRO_MAX_24H_LIMIT,
    };
}
