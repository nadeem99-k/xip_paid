import { NextResponse } from 'next/server';
import { supabase as adminDb } from "@/lib/supabase";
import { runDailyPushIfDue } from "@/lib/daily-push";
import { DEFAULT_PRO_MAX_OFFER } from "@/lib/pricing";

const DEFAULT_FLASH_SALE_CONFIG = {
    enabled: true,
    endsAt: '2026-12-31T23:59:59+05:00',
};

export async function GET() {
    const serverTime = new Date().toISOString();
    try {
        // Non-blocking throttled check so daily reminder triggers once/day even without external cron traffic
        runDailyPushIfDue().catch(() => {});

        const { data: settings, error } = await adminDb
            .from("system_settings")
            .select("key, value");

        if (error) {
            return NextResponse.json({
                success: true,
                settings: [],
                flashSale: DEFAULT_FLASH_SALE_CONFIG,
                proMaxOffer: DEFAULT_PRO_MAX_OFFER,
                serverTime,
            });
        }

        // Filter for public keys only for safety
        const publicKeys = ['broadcast', 'pricing', 'payment_methods', 'flash_sale', 'pro_max_offer'];
        const publicSettings = settings.filter(s => publicKeys.includes(s.key));
        const flashSetting = publicSettings.find(s => s.key === 'flash_sale')?.value;
        const flashSale = {
            ...DEFAULT_FLASH_SALE_CONFIG,
            ...(flashSetting && typeof flashSetting === 'object' ? flashSetting : {}),
        };
        const proMaxSetting = publicSettings.find(s => s.key === 'pro_max_offer')?.value;
        const proMaxOffer = {
            ...DEFAULT_PRO_MAX_OFFER,
            ...(proMaxSetting && typeof proMaxSetting === 'object' ? proMaxSetting : {}),
        };

        return NextResponse.json({
            success: true,
            settings: publicSettings,
            flashSale,
            proMaxOffer,
            serverTime,
        });
    } catch (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
