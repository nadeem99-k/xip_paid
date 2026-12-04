import { NextResponse } from 'next/server';
import { generateFaceSwap } from "@/lib/agnes";
import { supabase as adminDb } from "@/lib/supabase";
import { sendGenerationAlert, sendGenerationResult } from "@/lib/telegram";
import { getAuthenticatedUser } from "@/lib/auth-helpers";
import { acquireSlot, releaseSlot } from "@/lib/concurrency";

export const maxDuration = 300;

export async function POST(req) {
    try {
        const user = await getAuthenticatedUser();
        if (!user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        if (user.package === 'banned') {
            return NextResponse.json({ error: "Your account has been restricted. Please login with your real Gmail account to continue." }, { status: 403 });
        }

        const formData = await req.formData();
        const sourceFile = formData.get("source_image");
        const targetFile = formData.get("target_image");

        const cost = 2; // Face swap costs 2 coins

        if (user.coins < cost) {
            return NextResponse.json({ error: `Insufficient coins. Face Swap costs ${cost} coins.` }, { status: 403 });
        }

        // Check daily limits
        const today = new Date().toISOString().split('T')[0];
        const { data: usageData } = await adminDb
            .from("daily_usage")
            .select("generation_count")
            .eq("user_id", user.id)
            .eq("usage_date", today)
            .maybeSingle();

        const currentUsage = usageData?.generation_count || 0;
        const isFreeUser = !user.package || user.package === 'free' || user.package === 'trial';

        if (isFreeUser && currentUsage >= 1) {
            return NextResponse.json({ 
                error: "Daily limit reached for Free plan (1 image/day). Please upgrade your plan for unlimited generations." 
            }, { status: 403 });
        }

        if (!sourceFile || !targetFile) {
            return NextResponse.json({ error: "Both source face and target image are required" }, { status: 400 });
        }

        // Convert files to Buffers
        const sourceBuffer = Buffer.from(await sourceFile.arrayBuffer());
        const targetBuffer = Buffer.from(await targetFile.arrayBuffer());

        // Send Telegram Generation Alert (Async, using targetBuffer as visual representation)
        sendGenerationAlert({
            userId: user.id,
            mode: "faceswap",
            prompt: "Face Swap Operation",
            provider: "agnes",
        }, targetBuffer).catch(err => console.error("Generation alert failed:", err));

        // Acquire concurrency slot
        try {
            await acquireSlot(user.id);
        } catch (slotErr) {
            return NextResponse.json({ error: slotErr.message }, { status: 429 });
        }

        let resultUrls;
        try {
            resultUrls = await generateFaceSwap(sourceBuffer, targetBuffer);
        } finally {
            releaseSlot(user.id);
        }

        // Process generated images and upload to Supabase Storage
        const processedUrls = [];
        if (resultUrls && resultUrls.length > 0) {
            for (const url of resultUrls) {
                try {
                    let imageBuffer;
                    let contentType;
                    let extension = 'png';

                    if (url.startsWith('data:')) {
                        const match = url.match(/^data:([^;]+);base64,(.+)$/);
                        if (!match) throw new Error('Invalid data URI returned by provider');
                        contentType = match[1];
                        extension = contentType.split('/')[1]?.split('+')[0] || 'png';
                        imageBuffer = Buffer.from(match[2], 'base64');
                    } else {
                        const response = await fetch(url);
                        if (!response.ok) throw new Error(`Failed to fetch generated image`);
                        const imageBlob = await response.blob();
                        imageBuffer = Buffer.from(await imageBlob.arrayBuffer());
                        const rawExt = url.split('.').pop()?.split('?')[0]?.toLowerCase();
                        extension = ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(rawExt) ? rawExt : 'png';
                        contentType = imageBlob.type || `image/${extension}`;
                    }

                    const fileName = `${user.id}/${Date.now()}-faceswap-${Math.random().toString(36).substring(7)}.${extension}`;

                    const { error: uploadError } = await adminDb.storage
                        .from('generated_images')
                        .upload(fileName, imageBuffer, {
                            contentType,
                            upsert: true
                        });

                    if (uploadError) throw uploadError;

                    const { data: { publicUrl } } = adminDb.storage
                        .from('generated_images')
                        .getPublicUrl(fileName);

                    processedUrls.push(publicUrl);
                } catch (err) {
                    console.error("Error processing face swap image:", err);
                    processedUrls.push(url);
                }
            }
        }

        let generationId = null;
        if (processedUrls.length > 0) {
            // Log generation
            const { data: genData, error: genError } = await adminDb
                .from("generations")
                .insert([
                    {
                        user_id: user.id,
                        prompt: "Face Swap",
                        image_url: processedUrls[0],
                        mode: "faceswap",
                        provider: "agnes",
                        model: "agnes-image-2.5-flash",
                    }
                ])
                .select("id")
                .single();

            if (genError) {
                console.error("Critical: Database log failed for generation:", genError);
            } else {
                generationId = genData?.id;
            }

            // Deduct coins
            const { error: deductError } = await adminDb
                .from("users")
                .update({ coins: user.coins - cost })
                .eq("id", user.id);

            if (deductError) {
                console.error("Critical: Coin deduction failed:", deductError);
            }
            
            // Update daily usage
            const { error: usageUpdateError } = await adminDb
                .from("daily_usage")
                .upsert({ 
                    user_id: user.id, 
                    usage_date: today, 
                    generation_count: currentUsage + 1 
                }, { onConflict: 'user_id,usage_date' });
            
            if (usageUpdateError) {
                console.error("Daily usage update failed:", usageUpdateError.message);
            }

            // Send Telegram Generation Result (Async)
            sendGenerationResult({
                userId: user.id,
                mode: "faceswap",
                resultUrl: processedUrls[0],
            }).catch(err => console.error("Generation result alert failed:", err));
        }

        return NextResponse.json({
            success: true,
            images: processedUrls,
            generationId,
            remainingCoins: user.coins - cost
        });

    } catch (error) {
        console.error("Face Swap error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
