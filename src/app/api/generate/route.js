import { NextResponse } from 'next/server';
import { generateImage as generateImageGradio } from "@/lib/gradio";
import { generateImage as generateImageAgnes } from "@/lib/agnes";
import { supabase as adminDb } from "@/lib/supabase";
import { sendGenerationAlert, sendGenerationResult, sendErrorAlert } from "@/lib/telegram";
import { getAuthenticatedUser } from "@/lib/auth-helpers";
import { acquireSlot, releaseSlot } from "@/lib/concurrency";
import { checkProMax24hLimit, getUserProMaxStatus } from "@/lib/pro-max";

export const maxDuration = 300; // Allow 5 minutes for queuing and generation

export async function POST(req) {
    let alertUser = null;
    let alertMode = '';
    let alertProvider = '';
    let alertModel = '';
    let alertPrompt = '';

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
        const prompt = formData.get("prompt");
        const file = formData.get("image");
        const selectedMode = formData.get("mode");
        const provider = formData.get("provider") || "gradio";
        const model = formData.get("model");

        const mode = selectedMode || user.package;
        alertMode = mode || '';
        alertProvider = provider || '';
        alertModel = model || '';
        alertPrompt = typeof prompt === 'string' ? prompt : '';
        const cost = mode === 'nude' ? 6 : (mode === 'enhance' ? 1 : (mode === 'bikini' || mode === 'remover' ? 2 : 0));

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
            return NextResponse.json({ error: `Insufficient coins. ${mode} mode costs ${cost} coin${cost === 1 ? '' : 's'}.` }, { status: 403 });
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

        if (!file) {
            return NextResponse.json({ error: "Image file is required" }, { status: 400 });
        }

        // Convert file to Buffer
        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        // Send Telegram Generation Alert (Async, don't block generation)
        sendGenerationAlert({
            userId: user.id,
            mode: mode,
            prompt: prompt,
            provider: provider,
        }, buffer).catch(err => console.error("Generation alert failed:", err));

        // Acquire concurrency slot
        try {
            await acquireSlot(user.id);
        } catch (slotErr) {
            return NextResponse.json({ error: slotErr.message }, { status: 429 });
        }

        let resultUrls;
        let usedProvider = provider;
        let usedModel = model || (provider === "agnes" ? "agnes-image-2.5-flash" : "Gradio Pool");
        const routeDeadlineMs = Date.now() + 260000; // Keep inside 300s maxDuration

        try {
            if (provider === "agnes") {
                try {
                    resultUrls = await generateImageAgnes(prompt, buffer, mode, model, {
                        budgetMs: 60000,
                        requestTimeoutMs: 30000,
                        maxQueueFullRetries: 3,
                        maxTimeouts: 2,
                        label: "Agnes"
                    });
                } catch (agnesErr) {
                    console.warn("Agnes AI failed, falling back to Gradio Pool:", agnesErr.message);
                    const isSafetyErr = agnesErr.code === 'AGNES_SAFETY';
                    try {
                        const gradioBudget = Math.max(45000, Math.min(115000, routeDeadlineMs - Date.now() - 40000));
                        resultUrls = await generateImageGradio(prompt, buffer, mode, {
                            budgetMs: gradioBudget,
                            spaceTimeoutMs: 85000
                        });
                        usedProvider = "gradio";
                        usedModel = "Gradio Pool (Fallback)";
                    } catch (gradioErr) {
                        // Wave 3: If Agnes failed due to transient queue/timeout (not safety), retry Agnes once more after Gradio
                        const remainingMs = routeDeadlineMs - Date.now();
                        if (!isSafetyErr && remainingMs >= 30000) {
                            console.warn("Gradio fallback failed, running final Agnes fast-model recovery wave...");
                            try {
                                resultUrls = await generateImageAgnes(prompt, buffer, mode, "agnes-image-2.0-flash", {
                                    budgetMs: Math.min(50000, remainingMs),
                                    requestTimeoutMs: 30000,
                                    maxQueueFullRetries: 3,
                                    maxTimeouts: 2,
                                    modelsOverride: ["agnes-image-2.0-flash", "agnes-image-2.1-flash", "agnes-image-2.5-flash"],
                                    label: "Agnes Recovery"
                                });
                                usedProvider = "agnes";
                                usedModel = "agnes-image-2.0-flash";
                            } catch (recoveryErr) {
                                const combined = new Error(`${agnesErr.message} | Gradio failed: ${gradioErr.message} | Recovery failed: ${recoveryErr.message}`);
                                combined.code = recoveryErr.code || agnesErr.code || 'ALL_PROVIDERS_BUSY';
                                throw combined;
                            }
                        } else {
                            const combined = new Error(`${agnesErr.message} | Fallback failed: ${gradioErr.message}`);
                            combined.code = isSafetyErr ? 'AGNES_SAFETY' : (agnesErr.code || 'ALL_PROVIDERS_BUSY');
                            throw combined;
                        }
                    }
                }
            } else {
                try {
                    resultUrls = await generateImageGradio(prompt, buffer, mode, {
                        budgetMs: 115000,
                        spaceTimeoutMs: 85000
                    });
                } catch (gradioErr) {
                    console.warn("Gradio Pool failed, falling back to Agnes AI:", gradioErr.message);
                    try {
                        const agnesBudget = Math.max(45000, Math.min(95000, routeDeadlineMs - Date.now()));
                        resultUrls = await generateImageAgnes(prompt, buffer, mode, model, {
                            budgetMs: agnesBudget,
                            requestTimeoutMs: 35000,
                            maxQueueFullRetries: 4,
                            maxTimeouts: 2,
                            label: "Agnes Fallback"
                        });
                        usedProvider = "agnes";
                        usedModel = model || "agnes-image-2.5-flash";
                    } catch (agnesErr) {
                        const combined = new Error(`${gradioErr.message} | Fallback failed: ${agnesErr.message}`);
                        combined.code = agnesErr.code || 'ALL_PROVIDERS_BUSY';
                        throw combined;
                    }
                }
            }
        } finally {
            // Always release the slot, even if generation fails
            releaseSlot(user.id);
        }

        // Process generated images and upload to Supabase Storage
        const processedUrls = [];
        if (resultUrls && resultUrls.length > 0) {
            // Ensure bucket exists
            const { data: buckets } = await adminDb.storage.listBuckets();
            if (!buckets?.find(b => b.name === 'generated_images')) {
                await adminDb.storage.createBucket('generated_images', { public: true });
            }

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
                        if (!response.ok) throw new Error(`Failed to fetch generated image: ${response.statusText}`);
                        const imageBlob = await response.blob();
                        imageBuffer = Buffer.from(await imageBlob.arrayBuffer());
                        const rawExt = url.split('.').pop()?.split('?')[0]?.toLowerCase();
                        extension = ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(rawExt) ? rawExt : 'png';
                        contentType = imageBlob.type || `image/${extension}`;
                    }

                    const fileName = `${user.id}/${Date.now()}-${Math.random().toString(36).substring(7)}.${extension}`;

                    // Upload to Supabase Storage
                    const { error: uploadError } = await adminDb.storage
                        .from('generated_images')
                        .upload(fileName, imageBuffer, {
                            contentType,
                            upsert: true
                        });

                    if (uploadError) throw uploadError;

                    // Get Public URL
                    const { data: { publicUrl } } = adminDb.storage
                        .from('generated_images')
                        .getPublicUrl(fileName);

                    processedUrls.push(publicUrl);
                } catch (err) {
                    console.error("Error processing generated image:", err);
                    // Fallback to original URL if upload fails
                    processedUrls.push(url);
                }
            }
        }

        let generationId = null;
        // Log generation and deduct coins
        if (processedUrls.length > 0) {
            const basePrompt = prompt || "Visual transformation";
            // Log generation
            const { data: genData, error: genError } = await adminDb
                .from("generations")
                .insert([
                    {
                        user_id: user.id, // Use the DB-verified user ID
                        prompt: basePrompt,
                        image_url: processedUrls[0],
                        mode: mode,
                        provider: usedProvider,
                        model: usedModel,
                    }
                ])
                .select("id")
                .single();

            if (genError && (genError.code === '23514' || genError.message?.includes('generations_mode_check'))) {
                // Bypass legacy DB check constraint if migration hasn't been applied yet
                const { data: fallbackGen, error: fallbackErr } = await adminDb
                    .from("generations")
                    .insert([
                        {
                            user_id: user.id,
                            prompt: `[HD Color & Clear] ${basePrompt}`,
                            image_url: processedUrls[0],
                            mode: 'remover',
                            provider: usedProvider,
                            model: usedModel,
                        }
                    ])
                    .select("id")
                    .single();

                if (fallbackErr) {
                    console.error("Critical: Database fallback log failed for generation:", fallbackErr);
                } else {
                    generationId = fallbackGen?.id;
                }
            } else if (genError) {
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
            
            // 3. Update DAILY USAGE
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
                mode: mode,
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
        console.error("Generation error:", error);

        sendErrorAlert({
            route: 'POST /api/generate',
            userId: alertUser?.id,
            userEmail: alertUser?.email,
            mode: alertMode,
            provider: alertProvider,
            model: alertModel,
            prompt: alertPrompt,
            errorCode: error?.code || 'ERR_GENERATE',
            errorMessage: error?.message || String(error)
        }).catch(err => console.error("Telegram error alert failed:", err));

        const raw = (error?.message || "").toLowerCase();
        if (error?.code === 'AGNES_SAFETY' || raw.includes('content policy') || raw.includes('safety') || raw.includes('moderation')) {
            return NextResponse.json({
                retryable: false,
                error: "This photo or note couldn't pass the safety check. Please try another photo or adjust your note — no coins were deducted."
            }, { status: 422 });
        }
        if (
            error?.code === 'AGNES_QUEUE_FULL' ||
            error?.code === 'AGNES_TIMEOUT' ||
            error?.code === 'ALL_PROVIDERS_BUSY' ||
            raw.includes('timeout') ||
            raw.includes('timed out') ||
            raw.includes('queue is full') ||
            raw.includes('503') ||
            raw.includes('429') ||
            raw.includes('gradio')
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
