import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from "@/lib/auth-helpers";
import { processPaymentDecision } from "@/lib/payment-approval";

export async function POST(req) {
    try {
        const user = await getAuthenticatedUser();
        if (!user || user.role !== 'admin') {
            return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
        }

        const { paymentId, action } = await req.json();
        const result = await processPaymentDecision(paymentId, action);

        if (!result.ok) {
            return NextResponse.json({ error: result.error }, { status: result.status || 400 });
        }

        return NextResponse.json({
            success: true,
            message: result.message,
            push: result.push,
        });
    } catch (error) {
        console.error("Approval error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
