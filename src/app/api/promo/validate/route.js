import { NextResponse } from "next/server";
import { supabase as adminDb } from "@/lib/supabase";

// GET /api/promo/validate?code=SAVE30
// Public endpoint — validates if a promo code is active
export async function GET(req) {
    try {
        const { searchParams } = new URL(req.url);
        const checkMode = searchParams.get("check");

        // GET /api/promo/validate?check=active
        // Returns whether at least one active, non-expired, non-maxed promo code exists
        if (checkMode === "active") {
            const { data: promos, error: listErr } = await adminDb
                .from("promo_codes")
                .select("is_active, usage_count, max_uses, expires_at")
                .eq("is_active", true);

            if (listErr || !Array.isArray(promos)) {
                return NextResponse.json({ hasActivePromo: false });
            }

            const now = Date.now();
            const hasActivePromo = promos.some((p) => {
                if (!p.is_active) return false;
                if (p.max_uses !== null && p.max_uses !== undefined && (p.usage_count || 0) >= p.max_uses) return false;
                if (p.expires_at && Date.parse(p.expires_at) <= now) return false;
                return true;
            });

            return NextResponse.json({ hasActivePromo });
        }

        const code = searchParams.get("code");

        if (!code) {
            return NextResponse.json({ valid: false, error: "No code provided" }, { status: 400 });
        }

        const { data, error } = await adminDb
            .from("promo_codes")
            .select("id, code, discount_percent, is_active, usage_count, max_uses, expires_at")
            .eq("code", code.trim().toUpperCase())
            .single();

        if (error || !data) {
            return NextResponse.json({ valid: false, error: "Invalid promo code" });
        }

        if (!data.is_active) {
            return NextResponse.json({ valid: false, error: "This promo code is no longer active" });
        }

        // Check usage limit
        if (data.max_uses !== null && data.usage_count >= data.max_uses) {
            return NextResponse.json({ valid: false, error: "This promo code has reached its usage limit" });
        }

        // Check expiration
        if (data.expires_at) {
            const now = new Date();
            const expiration = new Date(data.expires_at);
            if (now > expiration) {
                return NextResponse.json({ valid: false, error: "This promo code has expired" });
            }
        }

        return NextResponse.json({
            valid: true,
            code: data.code,
            discount_percent: data.discount_percent,
            message: `🎉 ${data.discount_percent}% discount applied!`
        });

    } catch (error) {
        console.error("Promo validate error:", error);
        return NextResponse.json({ valid: false, error: "Server error" }, { status: 500 });
    }
}
