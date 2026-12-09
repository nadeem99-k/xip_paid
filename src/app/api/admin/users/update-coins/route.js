import { NextResponse } from 'next/server';
import { supabase as adminDb } from "@/lib/supabase";
import { getAuthenticatedUser } from "@/lib/auth-helpers";
import { sendPushToUser } from "@/lib/push";

export async function POST(req) {
    try {
        const user = await getAuthenticatedUser();
        if (!user || user.role !== 'admin') {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const { userId, coinAmount } = await req.json();

        if (!userId || typeof coinAmount !== 'number') {
            return NextResponse.json({ error: "User ID and coin amount are required" }, { status: 400 });
        }

        // Fetch current coins
        const { data: targetUser, error: fetchError } = await adminDb
            .from("users")
            .select("coins")
            .eq("id", userId)
            .single();

        if (fetchError) throw fetchError;

        const newBalance = (targetUser.coins || 0) + coinAmount;

        const { error: updateError } = await adminDb
            .from("users")
            .update({ coins: newBalance })
            .eq("id", userId);

        if (updateError) throw updateError;

        if (coinAmount > 0) {
            await sendPushToUser(userId, {
                title: "🪙 Coins Added!",
                body: `${coinAmount} coins were added to your XIP AI account. New balance: ${newBalance} coins.`,
                url: "/dashboard",
                tag: `coins-${userId}`,
            });
        }

        return NextResponse.json({
            success: true,
            message: `Updated coins. New balance: ${newBalance}`,
            newBalance
        });
    } catch (error) {
        console.error("Admin coin update error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
