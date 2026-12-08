import { supabase } from '@/lib/supabase';
import { buildGenerationPrompt } from '@/lib/prompts';

const AGNES_BASE_URL = (process.env.AGNES_BASE_URL || 'https://apihub.agnes-ai.com/v1').replace(/\/$/, '');
const DEFAULT_AGNES_MODEL = 'agnes-image-2.5-flash';
const FALLBACK_AGNES_MODELS = ['agnes-image-2.5-flash', 'agnes-image-2.1-flash', 'agnes-image-2.0-flash'];
const FAILURE_THRESHOLD = 5;
const MAX_ATTEMPTS_PER_KEY = 2;
const REQUEST_TIMEOUT_MS = 35000; // 35s per API attempt so a hung connection fails over fast
const TOTAL_AGNES_BUDGET_MS = 75000; // 75s default total budget before fallback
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
    const lower = (errorText || '').toLowerCase();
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

function isQueueFullOrOverloaded(status, errorText) {
    const lower = (errorText || '').toLowerCase();
    return (
        status === 502 ||
        status === 503 ||
        status === 504 ||
        lower.includes('queue is full') ||
        lower.includes('queue full') ||
        lower.includes('overloaded') ||
        lower.includes('too busy') ||
        lower.includes('please retry later')
    );
}

function isTimeoutError(error) {
    if (!error) return false;
    const msg = (error.message || '').toLowerCase();
    return (
        error.name === 'TimeoutError' ||
        error.name === 'AbortError' ||
        msg.includes('timeout') ||
        msg.includes('timed out') ||
        msg.includes('aborted')
    );
}

/**
 * Sends a generation/edit request to Agnes AI with timeout and normalized failover actions.
 * Returns { ok: true, urls } or { ok: false, action: 'next_key' | 'queue_full' | 'next_model' | 'abort_prompt', error }.
 */
async function callAgnesImageApi(apiKey, payload, label = 'Agnes', timeoutMs = REQUEST_TIMEOUT_MS) {
    const response = await fetch(`${AGNES_BASE_URL}/images/generations`, {
        method: 'POST',
        headers: {
            'accept': 'application/json',
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs)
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
                const err = new Error(`Agnes AI content policy (${response.status}): ${errorText.slice(0, 150)}`);
                err.code = 'AGNES_SAFETY';
                return { ok: false, action: 'abort_prompt', error: err };
            }
            return { ok: false, action: 'next_model', error: new Error(`Agnes AI Error (${response.status}) for ${payload.model}: ${errorText.slice(0, 150)}`) };
        }

        if (isQueueFullOrOverloaded(response.status, errorText)) {
            console.warn(`[${label}] Server queue full/overloaded (${response.status}): ${errorText.slice(0, 160)}`);
            // Server-wide queue saturation is NOT a broken key; apply brief 2s key spacing only
            const state = poolManager.getKeyState(apiKey);
            state.cooldownUntil = Math.max(state.cooldownUntil, Date.now() + 2000);
            const err = new Error(`Agnes AI HTTP ${response.status}: ${errorText.slice(0, 150)}`);
            err.code = 'AGNES_QUEUE_FULL';
            return { ok: false, action: 'queue_full', error: err };
        }

        // Other transient 5xx errors: cooldown key briefly without disabling it in DB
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

async function runWithKeyPool(modelsToTry, buildPayload, label, options = {}) {
    const {
        budgetMs = TOTAL_AGNES_BUDGET_MS,
        requestTimeoutMs = REQUEST_TIMEOUT_MS,
        maxQueueFullRetries = 3,
        maxTimeouts = 2
    } = options;

    let lastError = null;
    const attemptCounts = new Map();
    const deadlineMs = Date.now() + budgetMs;
    const maxRetries = 60; // Supports 20-30+ key pools cleanly
    let consecutiveQueueFull = 0;
    let consecutiveTimeouts = 0;
    let modelOffset = 0;

    for (let retry = 1; retry <= maxRetries; retry++) {
        const remainingBudget = deadlineMs - Date.now();
        if (remainingBudget < 4000) break;

        let selection;
        try {
            selection = await selectBestKey(attemptCounts, deadlineMs);
        } catch (e) {
            if (lastError) throw lastError;
            throw e;
        }

        const { apiKey } = selection;
        attemptCounts.set(apiKey, (attemptCounts.get(apiKey) || 0) + 1);

        // Rotate starting model when previous attempt hit queue saturation
        const orderedModels = modelOffset === 0 || modelsToTry.length <= 1
            ? modelsToTry
            : [...modelsToTry.slice(modelOffset % modelsToTry.length), ...modelsToTry.slice(0, modelOffset % modelsToTry.length)];

        let queueFullBackoffMs = 0;

        try {
            console.log(`[${label}] Attempt ${retry} with key ${apiKey.slice(0, 8)} (model: ${orderedModels[0]})...`);

            for (const currentModel of orderedModels) {
                const attemptRemaining = deadlineMs - Date.now();
                if (attemptRemaining < 3000) break;

                const timeoutMs = Math.min(requestTimeoutMs, attemptRemaining);
                const payload = buildPayload(currentModel);
                const result = await callAgnesImageApi(apiKey, payload, label, timeoutMs);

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

                if (result.action === 'queue_full') {
                    consecutiveQueueFull++;
                    modelOffset++;
                    const baseDelay = Math.min(2000 * Math.pow(1.6, consecutiveQueueFull - 1), 6000);
                    queueFullBackoffMs = Math.round(baseDelay + Math.random() * 800);
                    break;
                }

                if (result.action === 'next_key') {
                    consecutiveQueueFull = 0;
                    break;
                }
            }

            // If every model returned abort_prompt on a healthy key, don't burn remaining 20+ keys
            if (lastError && (lastError.code === 'AGNES_SAFETY' || isSafetyOrContentRejection(lastError.message))) {
                lastError.code = 'AGNES_SAFETY';
                throw lastError;
            }
        } catch (error) {
            if (error.code === 'AGNES_SAFETY' || isSafetyOrContentRejection(error.message)) {
                error.code = 'AGNES_SAFETY';
                throw error;
            }
            console.error(`[${label}] Request/Timeout error with key ${apiKey.slice(0, 8)}:`, error.message);
            lastError = error;

            if (isTimeoutError(error)) {
                consecutiveTimeouts++;
                error.code = 'AGNES_TIMEOUT';
                poolManager.markTransientFailure(apiKey, 10);
            } else {
                poolManager.markTransientFailure(apiKey, 15);
            }
            trackUsage(apiKey, { transientFail: true }).catch(console.error);
        } finally {
            poolManager.releaseKey(apiKey);
        }

        if (consecutiveQueueFull >= maxQueueFullRetries) {
            console.warn(`[${label}] Queue saturated (${consecutiveQueueFull}x 503). Failing over early after ${Math.round((budgetMs - (deadlineMs - Date.now())) / 1000)}s.`);
            break;
        }

        if (consecutiveTimeouts >= maxTimeouts) {
            console.warn(`[${label}] Consecutive timeouts (${consecutiveTimeouts}x). Failing over early.`);
            break;
        }

        if (queueFullBackoffMs > 0) {
            const safeSleep = Math.min(queueFullBackoffMs, Math.max(0, deadlineMs - Date.now() - 3000));
            if (safeSleep > 200) {
                console.log(`[${label}] Queue busy — backing off ${safeSleep}ms before next attempt...`);
                await new Promise(r => setTimeout(r, safeSleep));
            }
        }
    }

    throw lastError || new Error(`All Agnes AI keys exhausted, rate-limited, or timed out for ${label}.`);
}

export async function generateImage(prompt, initImgBuffer, mode, modelOverride, options = {}) {
    const finalPrompt = buildGenerationPrompt(prompt, mode);

    const primaryModel = modelOverride || DEFAULT_AGNES_MODEL;
    const defaultList = options.modelsOverride || [primaryModel, ...FALLBACK_AGNES_MODELS];
    const modelsToTry = [...new Set(defaultList.filter(Boolean))];
    const imageDataUri = initImgBuffer ? bufferToDataUri(initImgBuffer) : null;

    return await runWithKeyPool(
        modelsToTry,
        (currentModel) => ({
            model: currentModel,
            prompt: finalPrompt,
            n: 1,
            ...(imageDataUri ? { image: imageDataUri } : {})
        }),
        options.label || 'Agnes',
        options
    );
}

export async function generateFaceSwap(sourceBuffer, targetBuffer, options = {}) {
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
        'Agnes FaceSwap',
        {
            budgetMs: 140000,
            requestTimeoutMs: 40000,
            maxQueueFullRetries: 6,
            maxTimeouts: 3,
            ...options
        }
    );
}
