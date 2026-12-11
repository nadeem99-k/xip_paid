import { NextResponse } from 'next/server';
import { supabase as adminDb } from "@/lib/supabase";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req) {
    try {
        const body = await req.json();
        const name = String(body?.name ?? '').trim();
        const email = String(body?.email ?? '').trim();
        const message = String(body?.message ?? body?.subject ?? '').trim();

        if (!name || !email || !message) {
            return NextResponse.json(
                { success: false, error: "Please fill in your name, email address, and message." },
                { status: 400 }
            );
        }

        if (!EMAIL_REGEX.test(email)) {
            return NextResponse.json(
                { success: false, error: "Please enter a valid email address." },
                { status: 400 }
            );
        }

        const { error } = await adminDb
            .from("support_tickets")
            .insert([
                {
                    name: name.slice(0, 120),
                    email: email.slice(0, 180),
                    message: message.slice(0, 4000),
                    status: 'pending'
                }
            ]);

        if (error) throw error;

        return NextResponse.json({
            success: true,
            message: "Message sent! Our support team will reply to you soon."
        });
    } catch (error) {
        console.error("Support ticket error:", error);
        return NextResponse.json(
            { success: false, error: "Unable to send your message right now. Please email support@xippro.ai." },
            { status: 500 }
        );
    }
}
