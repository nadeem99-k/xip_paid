import { NextResponse } from 'next/server';
import { supabase as adminDb } from '@/lib/supabase';
import { getAuthenticatedUser } from '@/lib/auth-helpers';

const ALLOWED_PERMISSIONS = new Set(['granted', 'denied', 'default', 'unsupported']);

export async function POST(req) {
  try {
    const user = await getAuthenticatedUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const pwaInstalled = Boolean(body?.pwa_installed);
    const rawPermission = String(body?.notification_permission || 'default').toLowerCase();
    const notificationPermission = ALLOWED_PERMISSIONS.has(rawPermission) ? rawPermission : 'default';
    const standalone = Boolean(body?.standalone);
    const userAgent = req.headers.get('user-agent') || null;
    const nowIso = new Date().toISOString();

    // 1. Store/merge in system_settings ('pwa_user_registry') so it works out of the box
    const { data: existingRow } = await adminDb
      .from('system_settings')
      .select('value')
      .eq('key', 'pwa_user_registry')
      .maybeSingle();

    const registry =
      existingRow?.value && typeof existingRow.value === 'object' && !Array.isArray(existingRow.value)
        ? { ...existingRow.value }
        : {};

    const prevEntry = registry[user.id] || {};
    const finalInstalled = Boolean(prevEntry.pwa_installed || pwaInstalled || standalone);

    registry[user.id] = {
      pwa_installed: finalInstalled,
      pwa_installed_at: prevEntry.pwa_installed_at || (finalInstalled ? nowIso : null),
      notification_permission:
        notificationPermission === 'granted'
          ? 'granted'
          : prevEntry.notification_permission === 'granted' && notificationPermission === 'default'
            ? 'granted'
            : notificationPermission,
      standalone: Boolean(prevEntry.standalone || standalone),
      user_agent: userAgent || prevEntry.user_agent || null,
      updated_at: nowIso,
    };

    const { error: settingsErr } = await adminDb
      .from('system_settings')
      .upsert(
        {
          key: 'pwa_user_registry',
          value: registry,
          updated_at: nowIso,
        },
        { onConflict: 'key' }
      );

    if (settingsErr) {
      console.warn('[PWA Status] system_settings upsert warning:', settingsErr.message);
    }

    // 2. Best-effort mirror to users table if optional columns exist
    try {
      const userUpdate = {
        pwa_installed: finalInstalled,
        notification_permission: registry[user.id].notification_permission,
        push_updated_at: nowIso,
      };
      if (registry[user.id].pwa_installed_at) {
        userUpdate.pwa_installed_at = registry[user.id].pwa_installed_at;
      }
      await adminDb.from('users').update(userUpdate).eq('id', user.id);
    } catch {
      // Optional columns may not exist yet; system_settings handles persistence
    }

    return NextResponse.json({
      success: true,
      status: registry[user.id],
    });
  } catch (error) {
    console.error('[PWA Status POST] Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
