import { NextResponse } from 'next/server';
import { generateFaceSwap } from "@/lib/agnes";
import { supabase as adminDb } from "@/lib/supabase";
import { sendGenerationAlert, sendGenerationResult, sendErrorAlert } from "@/lib/telegram";
import { getAuthenticatedUser } from "@/lib/auth-helpers";
import { acquireSlot, releaseSlot } from "@/lib/concurrency";
import { checkProMax24hLimit, getUserProMaxStatus } from "@/lib/pro-max";

export const maxDuration = 300;

export async function POST(req) {
    let alertUser = null;

    try {
        const user = await getAuthenticatedUser();
        if (!user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        alertUser = user;

        if (user.package === 'banned') {
            return NextResponse.json({ error: "Your account has been restricted. Please login with your real Gmail account to continue." }, { status: 403 });
        }

        const formData = await req.formData();
        const sourceFile = formData.get("source_image");
        const targetFile = formData.get("target_image");

        const cost = 2; // Face swap costs 2 coins

        const proMaxStatus = await getUserProMaxStatus(user);
        const isProMax = Boolean(proMaxStatus?.active);

        if (isProMax) {
            const limitCheck = await checkProMax24hLimit(user.id);
            if (!limitCheck.allowed) {
                return NextResponse.json({
                    retryable: false,
                    error: "High-speed fair-use cooldown active right now. Please wait a little while before creating your next batch!"
                }, { status: 429 });
            }
        } else if (user.coins < cost) {
            return NextResponse.json({ error: `Insufficient coins. Face Swap costs ${cost} coins.` }, { status: 403 });
        }

        // Fetch current daily usage count for analytics tracking
        const today = new Date().toISOString().split('T')[0];
        const { data: usageData } = await adminDb
            .from("daily_usage")
            .select("generation_count")
            .eq("user_id", user.id)
            .eq("usage_date", today)
            .maybeSingle();

        const currentUsage = usageData?.generation_count || 0;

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

            // Deduct coins (Pro Max users generate without coin deduction)
            if (!isProMax && cost > 0) {
                const { error: deductError } = await adminDb
                    .from("users")
                    .update({ coins: user.coins - cost })
                    .eq("id", user.id);

                if (deductError) {
                    console.error("Critical: Coin deduction failed:", deductError);
                }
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
            remainingCoins: isProMax ? user.coins : (user.coins - cost)
        });

    } catch (error) {
        console.error("Face Swap error:", error);

        sendErrorAlert({
            route: 'POST /api/faceswap',
            userId: alertUser?.id,
            userEmail: alertUser?.email,
            mode: 'faceswap',
            provider: 'agnes',
            model: 'agnes-image-2.5-flash',
            prompt: 'Face Swap Operation',
            errorCode: error?.code || 'ERR_FACESWAP',
            errorMessage: error?.message || String(error)
        }).catch(err => console.error("Telegram error alert failed:", err));

        const raw = (error?.message || "").toLowerCase();
        if (error?.code === 'AGNES_SAFETY' || raw.includes('content policy') || raw.includes('safety') || raw.includes('moderation')) {
            return NextResponse.json({
                retryable: false,
                error: "This photo couldn't pass the safety check. Please try a different photo — no coins were deducted."
            }, { status: 422 });
        }
        if (
            error?.code === 'AGNES_QUEUE_FULL' ||
            error?.code === 'AGNES_TIMEOUT' ||
            raw.includes('timeout') ||
            raw.includes('timed out') ||
            raw.includes('queue is full') ||
            raw.includes('503') ||
            raw.includes('429')
        ) {
            return NextResponse.json({
                retryable: true,
                error: "Our AI servers are a little busy right now. Please wait a few seconds and try again — no coins were deducted."
            }, { status: 503 });
        }
        return NextResponse.json({
            retryable: true,
            error: "Please wait a moment and try again — no coins were deducted."
        }, { status: 500 });
    }
}
