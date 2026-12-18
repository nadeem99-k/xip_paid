import { NextResponse } from 'next/server';
import { supabase as adminDb } from "@/lib/supabase";
import { getAuthenticatedUser } from "@/lib/auth-helpers";

export async function GET() {
    try {
        const user = await getAuthenticatedUser();
        if (!user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const { data: referrals, error } = await adminDb
            .from("users")
            .select("email, created_at, package")
            .eq("referred_by", user.id)
            .order("created_at", { ascending: false })
            .limit(50);

        if (error) throw error;

        // Mask emails for privacy (e.g., u***@gmail.com)
        const maskedReferrals = (referrals || []).map(r => ({
            email: (r.email || 'user@hidden').replace(/(.{1})(.*)(@.*)/, "$1***$3"),
            timestamp: r.created_at,
            status: r.package === 'banned' ? 'blocked' : 'verified'
        }));

        const verifiedCount = maskedReferrals.filter(r => r.status === 'verified').length;

        return NextResponse.json({
            success: true,
            referrals: maskedReferrals,
            referralCount: Math.max(user.referral_count || 0, maskedReferrals.length),
            rewardedCount: Math.max(user.referral_rewarded_count || 0, verifiedCount)
        });
    } catch (error) {
        console.error("User referrals fetch error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
