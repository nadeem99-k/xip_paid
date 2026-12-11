import { NextResponse } from 'next/server';
import { supabase as adminDb } from "@/lib/supabase";
import { getAuthenticatedUser } from "@/lib/auth-helpers";

export async function GET() {
    try {
        const user = await getAuthenticatedUser();
        if (!user || user.role !== 'admin') {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        let { data: users, error } = await adminDb
            .from("users")
            .select("id, email, package, coins, role, created_at, ip_address")
            .order("created_at", { ascending: false });

        if (error) {
            console.warn("Retrying fetch without ip_address column:", error.message);
            const { data: retryUsers, error: retryError } = await adminDb
                .from("users")
                .select("id, email, package, coins, role, created_at")
                .order("created_at", { ascending: false });

            if (retryError) throw retryError;
            users = retryUsers;
        }

        // Resolve any @placeholder.local emails from Supabase Auth
        const placeholders = (users || []).filter(
            (u) => !u.email || u.email.endsWith('@placeholder.local')
        );
        if (placeholders.length > 0) {
            await Promise.all(
                placeholders.map(async (u) => {
                    const { data: authData } = await adminDb.auth.admin.getUserById(u.id);
                    const realEmail = authData?.user?.email;
                    if (!realEmail) return;
                    u.email = realEmail;
                    await adminDb.from("users").update({ email: realEmail }).eq("id", u.id);
                })
            );
        }

        // Fetch approved payments, push subscriptions, and PWA registry in parallel
        const [paymentsRes, pushRes, registryRes] = await Promise.all([
            adminDb
                .from("payments")
                .select("user_id, amount, package, timestamp")
                .eq("status", "approved"),
            adminDb
                .from("push_subscriptions")
                .select("user_id, user_agent, created_at, updated_at"),
            adminDb
                .from("system_settings")
                .select("value")
                .eq("key", "pwa_user_registry")
                .maybeSingle(),
        ]);

        const paidByUser = new Map();
        if (!paymentsRes.error && Array.isArray(paymentsRes.data)) {
            for (const p of paymentsRes.data) {
                if (!p.user_id) continue;
                const prev = paidByUser.get(p.user_id) || {
                    paid_count: 0,
                    total_paid_amount: 0,
                    last_paid_at: null,
                    last_paid_package: null,
                };
                prev.paid_count += 1;
                prev.total_paid_amount += Number(p.amount || 0);
                if (!prev.last_paid_at || (p.timestamp && new Date(p.timestamp) > new Date(prev.last_paid_at))) {
                    prev.last_paid_at = p.timestamp || prev.last_paid_at;
                    prev.last_paid_package = p.package || prev.last_paid_package;
                }
                paidByUser.set(p.user_id, prev);
            }
        }

        const pushByUser = new Map();
        if (!pushRes.error && Array.isArray(pushRes.data)) {
            for (const s of pushRes.data) {
                if (!s.user_id) continue;
                const prev = pushByUser.get(s.user_id) || {
                    push_devices_count: 0,
                    push_subscribed_at: null,
                    device_info: null,
                };
                prev.push_devices_count += 1;
                const subTime = s.updated_at || s.created_at;
                if (!prev.push_subscribed_at || (subTime && new Date(subTime) > new Date(prev.push_subscribed_at))) {
                    prev.push_subscribed_at = subTime || prev.push_subscribed_at;
                    prev.device_info = s.user_agent || prev.device_info;
                }
                pushByUser.set(s.user_id, prev);
            }
        }

        const pwaRegistry =
            registryRes?.data?.value && typeof registryRes.data.value === 'object'
                ? registryRes.data.value
                : {};

        const enrichedUsers = (users || []).map((u) => {
            const paidInfo = paidByUser.get(u.id);
            const pushInfo = pushByUser.get(u.id);
            const reg = pwaRegistry[u.id] || {};

            const pushDevicesCount = pushInfo?.push_devices_count || 0;
            const pwaInstalled = Boolean(reg.pwa_installed || reg.standalone);
            const pushAllowed = pushDevicesCount > 0 || reg.notification_permission === 'granted';

            return {
                ...u,
                is_paid: Boolean(paidInfo && paidInfo.paid_count > 0),
                paid_count: paidInfo?.paid_count || 0,
                total_paid_amount: paidInfo?.total_paid_amount || 0,
                last_paid_at: paidInfo?.last_paid_at || null,
                last_paid_package: paidInfo?.last_paid_package || null,
                push_allowed: pushAllowed,
                push_devices_count: pushDevicesCount,
                push_subscribed_at: pushInfo?.push_subscribed_at || reg.updated_at || null,
                pwa_installed: pwaInstalled,
                pwa_installed_at: reg.pwa_installed_at || null,
                notification_permission:
                    pushDevicesCount > 0
                        ? 'granted'
                        : reg.notification_permission || 'default',
                device_info: pushInfo?.device_info || reg.user_agent || null,
            };
        });

        const summary = {
            totalUsers: enrichedUsers.length,
            paidUsersCount: enrichedUsers.filter((u) => u.is_paid).length,
            pushAllowedCount: enrichedUsers.filter((u) => u.push_allowed).length,
            pwaInstalledCount: enrichedUsers.filter((u) => u.pwa_installed).length,
            appOrPushCount: enrichedUsers.filter((u) => u.pwa_installed || u.push_allowed).length,
        };

        return NextResponse.json({ success: true, users: enrichedUsers, summary });
    } catch (error) {
        console.error("Admin users fetch error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
