import { supabase } from '@/lib/supabase';

const AGNES_BASE_URL = (process.env.AGNES_BASE_URL || 'https://apihub.agnes-ai.com/v1').replace(/\/$/, '');
const DEFAULT_AGNES_MODEL = 'agnes-image-2.5-flash';
const FALLBACK_AGNES_MODELS = ['agnes-image-2.5-flash', 'agnes-image-2.1-flash', 'agnes-image-2.0-flash'];
const FAILURE_THRESHOLD = 5;
const MAX_ATTEMPTS_PER_KEY = 2;
const REQUEST_TIMEOUT_MS = 45000; // 45s per API attempt so a hung connection fails over fast
const TOTAL_AGNES_BUDGET_MS = 120000; // 2 min total budget across keys before fallback
const KEY_CACHE_TTL_MS = 15000; // Cache active DB keys for 15s to prevent DB bottleneck under heavy load

// In-memory state for API Pool Manager (load balancing + cooldowns + circuit breaker)
const poolManager = {
    keys: new Map(), // api_key -> { backoffLevel, cooldownUntil, failCount, inFlight, lastDispatchedAt }
    cachedDbKeys: null,
    cacheFetchedAt: 0,

    getKeyState(apiKey) {
        if (!this.keys.has(apiKey)) {
            this.keys.set(apiKey, {
                backoffLevel: 0,
                cooldownUntil: 0,
                failCount: 0,
                inFlight: 0,
                lastDispatchedAt: 0
            });
        }
        return this.keys.get(apiKey);
    },

    acquireKey(apiKey) {
        const state = this.getKeyState(apiKey);
        state.inFlight++;
        state.lastDispatchedAt = Date.now();
    },

    releaseKey(apiKey) {
        const state = this.getKeyState(apiKey);
        state.inFlight = Math.max(0, state.inFlight - 1);
    },

    markRateLimited(apiKey, retryAfterHeader = null) {
        const state = this.getKeyState(apiKey);
        state.backoffLevel++;
        const parsedRetry = retryAfterHeader ? parseInt(retryAfterHeader, 10) : NaN;
        const backoffSeconds = Number.isFinite(parsedRetry) && parsedRetry > 0
            ? Math.min(parsedRetry + 1, 70)
            : (state.backoffLevel === 1 ? 15 : (state.backoffLevel === 2 ? 30 : 60));
        state.cooldownUntil = Date.now() + (backoffSeconds * 1000);
        console.log(`[Agnes PoolManager] 429 Rate Limit for ${apiKey.slice(0, 8)}. Level ${state.backoffLevel}, Cooldown: ${backoffSeconds}s`);
    },

    markTransientFailure(apiKey, cooldownSeconds = 15) {
        const state = this.getKeyState(apiKey);
        state.failCount++;
        state.cooldownUntil = Date.now() + (cooldownSeconds * 1000);
        console.log(`[Agnes PoolManager] Transient failure for ${apiKey.slice(0, 8)}. Fails: ${state.failCount}, Cooldown: ${cooldownSeconds}s`);
    },

    markPermanentFailure(apiKey) {
        const state = this.getKeyState(apiKey);
        state.failCount = FAILURE_THRESHOLD;
        this.cachedDbKeys = null; // Force DB refresh so invalid key isn't re-picked from cache
    },

    markSuccess(apiKey) {
        const state = this.getKeyState(apiKey);
        state.backoffLevel = 0;
        state.failCount = 0;
        state.cooldownUntil = 0;
    }
};

function getEnvAgnesKeys() {
    return (process.env.AGNES_API_KEYS || process.env.AGNES_API_KEY || '')
        .split(/[\n,]+/)
        .map(k => k.trim())
        .filter(Boolean);
}

// Non-blocking usage tracker so DB latency never slows down or breaks image delivery
async function trackUsage(apiKey, { success = false, disableKey = false, rateLimit = false, transientFail = false } = {}) {
    if (!supabase) return;

    try {
        const { data: keyData, error: keyError } = await supabase
            .from('api_keys')
            .select('id, status')
            .eq('api_key', apiKey)
            .single();

        if (keyError || !keyData) return;

        const keyId = keyData.id;
        const nowIso = new Date().toISOString();

        const keyUpdates = { last_used_at: nowIso, updated_at: nowIso };
        if (rateLimit) {
            keyUpdates.status = 'rate_limited';
        } else if (disableKey) {
            keyUpdates.status = 'invalid';
            keyUpdates.is_enabled = false;
        } else if (success) {
            keyUpdates.status = 'active';
        }

        await supabase.from('api_keys').update(keyUpdates).eq('id', keyId);

        const today = nowIso.split('T')[0];
        const { data: existingUsage } = await supabase
            .from('api_key_usage')
            .select('id, success_count, failure_count, rate_limit_count')
            .eq('api_key_id', keyId)
            .eq('request_date', today)
            .maybeSingle();

        const isFailure = disableKey || transientFail;
        if (existingUsage) {
            const updates = { updated_at: nowIso };
            if (success) updates.success_count = (existingUsage.success_count || 0) + 1;
            if (isFailure) updates.failure_count = (existingUsage.failure_count || 0) + 1;
            if (rateLimit) updates.rate_limit_count = (existingUsage.rate_limit_count || 0) + 1;
            await supabase.from('api_key_usage').update(updates).eq('id', existingUsage.id);
        } else {
            await supabase.from('api_key_usage').insert({
                api_key_id: keyId,
                request_date: today,
                success_count: success ? 1 : 0,
                failure_count: isFailure ? 1 : 0,
                rate_limit_count: rateLimit ? 1 : 0
            });
        }
    } catch (err) {
        console.warn('[Agnes] Failed to track usage:', err.message);
    }
}

function handleRateLimitResponse(apiKey, response) {
    const retryAfter = response.headers.get('retry-after');
    const dailyRemaining = response.headers.get('x-ratelimit-daily-remaining');
    if (dailyRemaining === '0') {
        poolManager.markPermanentFailure(apiKey);
        trackUsage(apiKey, { rateLimit: true }).catch(console.error);
        return new Error(`Agnes AI Daily Limit Reached (429) for key ${apiKey.slice(0, 8)}.`);
    }
    poolManager.markRateLimited(apiKey, retryAfter);
    trackUsage(apiKey, { rateLimit: true }).catch(console.error);
    return new Error(`Agnes AI Rate Limit (429)${retryAfter ? ` - retry after ${retryAfter}s` : ''}.`);
}

async function loadCandidateKeys() {
    const now = Date.now();
    let dbKeys = [];

    if (supabase) {
        if (poolManager.cachedDbKeys && (now - poolManager.cacheFetchedAt) < KEY_CACHE_TTL_MS) {
            dbKeys = poolManager.cachedDbKeys;
        } else {
            const { data, error } = await supabase
                .from('api_keys')
                .select('api_key, status, last_used_at')
                .eq('provider', 'agnes')
                .eq('is_enabled', true)
                .neq('status', 'invalid')
                .order('last_used_at', { ascending: true });

            if (error) throw error;
            dbKeys = data || [];
            poolManager.cachedDbKeys = dbKeys;
            poolManager.cacheFetchedAt = now;
        }
    }

    // Merge DB keys (primary) + .env.local keys (fallback/backup) without duplicates
    const seen = new Set();
    const merged = [];

    for (const k of dbKeys) {
        const clean = k.api_key?.trim();
        if (clean && !seen.has(clean)) {
            seen.add(clean);
            merged.push({ apiKey: clean, isEnvFallback: false, dbLastUsedAt: k.last_used_at ? new Date(k.last_used_at).getTime() : 0 });
        }
    }

    for (const envKey of getEnvAgnesKeys()) {
        if (!seen.has(envKey)) {
            seen.add(envKey);
            merged.push({ apiKey: envKey, isEnvFallback: true, dbLastUsedAt: 0 });
        }
    }

    return merged;
}

async function selectBestKey(attemptCounts = new Map(), deadlineMs = Date.now() + TOTAL_AGNES_BUDGET_MS) {
    let dbErrorRetries = 0;

    while (Date.now() < deadlineMs) {
        const now = Date.now();
        try {
            const mergedKeys = await loadCandidateKeys();

            if (mergedKeys.length === 0) {
                throw new Error("No active Agnes AI API keys configured in Admin -> API Keys or AGNES_API_KEYS.");
            }

            const candidates = mergedKeys.map(k => {
                const state = poolManager.getKeyState(k.apiKey);
                return { ...k, ...state };
            });

            const available = candidates.filter(
                k => k.failCount < FAILURE_THRESHOLD && (attemptCounts.get(k.apiKey) || 0) < MAX_ATTEMPTS_PER_KEY
            );

            if (available.length === 0) {
                throw new Error("All enabled Agnes AI API keys failed, were suspended, or are rate-limited.");
            }

            const active = available.filter(k => k.cooldownUntil <= now);
            const cooling = available.filter(k => k.cooldownUntil > now);

            if (active.length > 0) {
                // Sort active keys for optimal load distribution across 20+ keys:
                // 1. Untried in this request first
                // 2. DB keys before .env fallback (if equal)
                // 3. Fewest concurrent inFlight requests (prevents thundering herd on key #1)
                // 4. Oldest lastDispatchedAt / dbLastUsedAt (true LRU round-robin)
                active.sort((a, b) => {
                    const aTried = (attemptCounts.get(a.apiKey) || 0) > 0 ? 1 : 0;
                    const bTried = (attemptCounts.get(b.apiKey) || 0) > 0 ? 1 : 0;
                    if (aTried !== bTried) return aTried - bTried;

                    if (a.inFlight !== b.inFlight) return a.inFlight - b.inFlight;

                    if (a.isEnvFallback !== b.isEnvFallback) return a.isEnvFallback ? 1 : -1;

                    const aLast = a.lastDispatchedAt || a.dbLastUsedAt;
                    const bLast = b.lastDispatchedAt || b.dbLastUsedAt;
                    return aLast - bLast;
                });

                const chosen = active[0].apiKey;
                poolManager.acquireKey(chosen);
                return { apiKey: chosen, poolSize: mergedKeys.length };
            }

            if (cooling.length > 0) {
                const soonest = cooling.sort((a, b) => a.cooldownUntil - b.cooldownUntil)[0];
                const remainingMs = Math.max(0, soonest.cooldownUntil - now);
                if (now + remainingMs >= deadlineMs) {
                    break;
                }
                const waitTime = Math.min(remainingMs, 15000);
                console.log(`[Agnes PoolManager] All keys cooling. Waiting ${waitTime}ms for key ${soonest.apiKey.slice(0, 8)}`);
                await new Promise(r => setTimeout(r, waitTime));
                continue;
            }

            break;
        } catch (e) {
            if (e.message.startsWith("No active Agnes AI") || e.message.startsWith("All enabled Agnes AI")) {
                throw e;
            }
            console.error(`[Agnes PoolManager] Error selecting best key:`, e.message);
            dbErrorRetries++;
            if (dbErrorRetries >= 5) break;
            await new Promise(r => setTimeout(r, 1000));
        }
    }

    throw new Error("Timeout: All Agnes AI API keys are currently rate-limited or unavailable.");
}

function bufferToDataUri(buf) {
    let mime = 'image/jpeg';
    if (buf && buf.length >= 12) {
        if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) {
            mime = 'image/png';
        } else if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
                   buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50) {
            mime = 'image/webp';
        } else if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) {
            mime = 'image/gif';
        }
    }
    return `data:${mime};base64,${buf.toString('base64')}`;
}

function extractImageUrls(data) {
    const items = Array.isArray(data?.data) ? data.data : [];
    const urls = [];
    for (const item of items) {
        if (item?.url) {
            urls.push(item.url);
        } else if (item?.b64_json) {
            urls.push(`data:image/png;base64,${item.b64_json}`);
        }
    }
    return urls;
}

function isSafetyOrContentRejection(errorText) {
    const lower = errorText.toLowerCase();
    return (
        lower.includes('safety') ||
        lower.includes('moderation') ||
        lower.includes('policy') ||
        lower.includes('prohibited') ||
        lower.includes('inappropriate') ||
        lower.includes('nsfw') ||
        lower.includes('sensitive') ||
        lower.includes('violat')
    );
}

/**
 * Sends a generation/edit request to Agnes AI with timeout and normalized failover actions.
 * Returns { ok: true, urls } or { ok: false, action: 'next_key' | 'next_model' | 'abort_prompt', error }.
 */
async function callAgnesImageApi(apiKey, payload, label = 'Agnes') {
    const response = await fetch(`${AGNES_BASE_URL}/images/generations`, {
        method: 'POST',
        headers: {
            'accept': 'application/json',
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });

    if (response.status === 429) {
        const err = handleRateLimitResponse(apiKey, response);
        await new Promise(r => setTimeout(r, Math.random() * 300 + 150));
        return { ok: false, action: 'next_key', error: err };
    }

    if (response.status === 401 || response.status === 403) {
        const errorText = await response.text();
        const errorMsg = response.status === 403
            ? `Suspended/Forbidden (403) - ${errorText.slice(0, 150)}`
            : `Invalid (401) - ${errorText.slice(0, 150)}`;
        console.error(`[${label}] Key ${apiKey.slice(0, 8)} is ${errorMsg}.`);
        poolManager.markPermanentFailure(apiKey);
        trackUsage(apiKey, { disableKey: true }).catch(console.error);
        return { ok: false, action: 'next_key', error: new Error(`Agnes AI API Key ${errorMsg}`) };
    }

    if (!response.ok) {
        const errorText = await response.text();
        const lower = errorText.toLowerCase();

        if (response.status === 402 || lower.includes('insufficient') || lower.includes('quota') || lower.includes('balance') || lower.includes('credit')) {
            console.error(`[${label}] Key ${apiKey.slice(0, 8)} has insufficient quota/balance (${response.status}).`);
            poolManager.markPermanentFailure(apiKey);
            trackUsage(apiKey, { disableKey: true }).catch(console.error);
            return { ok: false, action: 'next_key', error: new Error(`Agnes AI Key ${apiKey.slice(0, 8)} has insufficient balance/quota.`) };
        }

        if (response.status === 400 || response.status === 422) {
            console.warn(`[${label}] Validation/Model error (${response.status}) for ${payload.model}: ${errorText.slice(0, 200)}`);
            if (isSafetyOrContentRejection(errorText)) {
                return { ok: false, action: 'abort_prompt', error: new Error(`Agnes AI content policy (${response.status}): ${errorText.slice(0, 150)}`) };
            }
            return { ok: false, action: 'next_model', error: new Error(`Agnes AI Error (${response.status}) for ${payload.model}: ${errorText.slice(0, 150)}`) };
        }

        // Transient 5xx errors: cooldown key briefly without disabling it in DB
        console.error(`[${label}] Transient error ${response.status}: ${errorText.slice(0, 200)}`);
        poolManager.markTransientFailure(apiKey, 15);
        trackUsage(apiKey, { transientFail: true }).catch(console.error);
        return { ok: false, action: 'next_key', error: new Error(`Agnes AI HTTP ${response.status}: ${errorText.slice(0, 150)}`) };
    }

    const data = await response.json();
    const urls = extractImageUrls(data);
    if (urls.length === 0) {
        return { ok: false, action: 'next_model', error: new Error(`Agnes AI completed (${payload.model}) but returned no image URL.`) };
    }

    return { ok: true, urls };
}

async function runWithKeyPool(modelsToTry, buildPayload, label) {
    let lastError = null;
    const attemptCounts = new Map();
    const deadlineMs = Date.now() + TOTAL_AGNES_BUDGET_MS;
    const maxRetries = 60; // Supports 20–30+ key pools cleanly

    for (let retry = 1; retry <= maxRetries; retry++) {
        if (Date.now() >= deadlineMs) break;

        let selection;
        try {
            selection = await selectBestKey(attemptCounts, deadlineMs);
        } catch (e) {
            if (lastError) throw lastError;
            throw e;
        }

        const { apiKey } = selection;
        attemptCounts.set(apiKey, (attemptCounts.get(apiKey) || 0) + 1);

        try {
            console.log(`[${label}] Attempt ${retry} with key ${apiKey.slice(0, 8)}...`);

            for (const currentModel of modelsToTry) {
                const payload = buildPayload(currentModel);
                const result = await callAgnesImageApi(apiKey, payload, label);

                if (result.ok) {
                    console.log(`[${label}] Success with model ${currentModel} (key ${apiKey.slice(0, 8)})`);
                    poolManager.markSuccess(apiKey);
                    trackUsage(apiKey, { success: true }).catch(console.error);
                    return result.urls;
                }

                lastError = result.error;

                if (result.action === 'abort_prompt') {
                    // Prompt/content rejection isn't a key failure; try next model or bubble up for fallback
                    continue;
                }

                if (result.action === 'next_key') {
                    break;
                }
            }

            // If every model returned abort_prompt on a healthy key, don't burn remaining 20+ keys
            if (lastError && isSafetyOrContentRejection(lastError.message)) {
                throw lastError;
            }
        } catch (error) {
            if (isSafetyOrContentRejection(error.message)) {
                throw error;
            }
            console.error(`[${label}] Request/Timeout error with key ${apiKey.slice(0, 8)}:`, error.message);
            lastError = error;
            poolManager.markTransientFailure(apiKey, 15);
            trackUsage(apiKey, { transientFail: true }).catch(console.error);
        } finally {
            poolManager.releaseKey(apiKey);
        }
    }

    throw lastError || new Error(`All Agnes AI keys exhausted, rate-limited, or timed out for ${label}.`);
}

export async function generateImage(prompt, initImgBuffer, mode, modelOverride) {
    const identity_preservation = "Absolute zero-touch on the face. Strict 1:1 facial identity clone, exact original human features, identical face, 100% same person. Do not modify the head, hair, or face in any way.";
    const background_preservation = "Absolute zero-touch on the background. Strict background lock, keep original background 100% untouched. Do not add, remove, or change any objects in the background.";
    const pose_preservation = "Strict pose lock, keep original pose strictly untouched, same exact posture.";
    const anatomic_realism = "Perfect human anatomy, flawless body structure, hyper-detailed skin pores, intricate biological details, raw unedited 8k photography, explicit natural anatomy, exact original body proportions, natural sagging gravity-affected breasts, highly detailed areolas and nipples, visible realistic female genitalia, soft realistic lighting, Kodak Portra 400 style natural coloring, intricate micro-details on skin.";
    const masterpiece_enhancer = "Candid amateur photograph, unfiltered smartphone camera, natural volumetric lighting, high dynamic range, photorealistic 8k.";
    const zero_touch_preservation = "Zero touch approach on anything that is not clothing. Seamlessly undress the subject without altering the original photography style. Preserve original lighting precisely, identical framing, do not redraw anything except the targeted clothing area.";

    let finalPrompt = "";

    if (mode === 'bikini') {
        finalPrompt = prompt ? `${prompt}, ` : "";
        finalPrompt += `${zero_touch_preservation} ${identity_preservation} ${background_preservation} ${pose_preservation} ${masterpiece_enhancer} wearing a skimpy bikini, remove all outer and inner clothing layers first, bikini replaces all clothes, exposed midriff, bare shoulders, visible skin. Strict compliance: keep original face, pose, style, and background 100% untouched. Ultra realistic natural human body. Anatomic correctness. Real photography. Natural human skin texture.`;
    } else if (mode === 'nude') {
        const userSpecificPrompt = "Zero touch on background, faces, hair, and hands. Seamlessly blend the clothing away into pure, completely bare naked skin. The subjects are fully stripped, wearing absolutely no underwear, no bra, no panties, no thong, and no swimsuit. Their bodies are fully exposed with explicit biological anatomy and flawless bare skin replacing the entire clothing area. Total absence of garments, fabric textures, or clothing outlines. Highly detailed, visible, realistic female anatomy and natural nipples. The person's face, identity, background, and exact body pose are preserved perfectly from the original image. Ensure there is no body paint and no residual fabric patterns.";
        finalPrompt = prompt ? `${prompt}, ${userSpecificPrompt}, ${anatomic_realism}, ${identity_preservation}, ${background_preservation}` : `${userSpecificPrompt}, ${anatomic_realism}, ${identity_preservation}, ${background_preservation}`;
    } else if (mode === 'remover') {
        const remove_instruction = "[ACTION]: STRICTLY REMOVE ONLY MASKS, STICKERS, AND EMOJIS. REVEAL REAL HUMAN FACE UNDERNEATH. 0 TOUCHING TO ORIGINAL UNCOVERED PARTS. DO NOT REDRAW OR MODIFY THE UNDERLYING FACE.";
        finalPrompt = `${remove_instruction} ${identity_preservation} ${background_preservation} ${masterpiece_enhancer} Perfect 1:1 facial identity restoration. Same eyes, same nose, same lips. Exactly the same person, just without the mask/sticker.`;
    } else {
        finalPrompt = prompt || "full body photo";
    }

    const primaryModel = modelOverride || DEFAULT_AGNES_MODEL;
    const modelsToTry = [...new Set([primaryModel, ...FALLBACK_AGNES_MODELS].filter(Boolean))];
    const imageDataUri = initImgBuffer ? bufferToDataUri(initImgBuffer) : null;

    return await runWithKeyPool(
        modelsToTry,
        (currentModel) => ({
            model: currentModel,
            prompt: finalPrompt,
            n: 1,
            ...(imageDataUri ? { image: imageDataUri } : {})
        }),
        'Agnes'
    );
}

export async function generateFaceSwap(sourceBuffer, targetBuffer) {
    const sourceDataUri = bufferToDataUri(sourceBuffer);
    const targetDataUri = bufferToDataUri(targetBuffer);
    const faceSwapPrompt = "Perform a seamless, photorealistic face swap using the two reference images. Take the exact facial identity, eyes, nose, mouth, skin features, and likeness from the first image (source face) and place them naturally onto the person in the second image (target body and scene). Keep the second image's exact pose, body, hair, clothing, lighting, framing, and background 100% untouched. Natural realistic photography, seamless skin tone and lighting blending.";

    return await runWithKeyPool(
        FALLBACK_AGNES_MODELS,
        (currentModel) => ({
            model: currentModel,
            prompt: faceSwapPrompt,
            image: [sourceDataUri, targetDataUri],
            n: 1
        }),
        'Agnes FaceSwap'
    );
}
