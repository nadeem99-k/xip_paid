import { Client, handle_file } from "@gradio/client";
import { supabase } from "@/lib/supabase";
import { buildGenerationPrompt, getAspectFitDimensions } from "@/lib/prompts";

// Verified live img2img Spaces
const SPACE_POOL = [
    { id: "black-forest-labs/FLUX.2-klein-9B", name: "Flux-Klein-9B", type: "flux2_klein", endpoint: "/generate" },
    { id: "black-forest-labs/FLUX.2-klein-4B", name: "Flux-Klein-4B", type: "flux2_klein", endpoint: "/infer" },
    { id: "Akjava/flux1-schnell-img2img", name: "Flux-Schnell-Img2Img", type: "flux1_schnell", endpoint: "/process_images" },
];

const SPACE_TIMEOUT_MS = 85000; // 85s per round so HF ZeroGPU queue + cold start can finish
const TOTAL_GRADIO_BUDGET_MS = 115000; // Total budget across HF token/anon attempts
const TOKEN_CACHE_TTL_MS = 15000;

// In-memory cooldown & load-balancing state for HF tokens and Spaces
const hfState = {
    tokens: new Map(), // tokenKey ('anon' or token) -> { cooldownUntil, inFlight, lastUsedAt }
    spaces: new Map(), // spaceId -> { cooldownUntil, failCount }
    cachedDbTokens: null,
    cacheFetchedAt: 0,

    getTokenState(token) {
        const key = token || "__anon__";
        if (!this.tokens.has(key)) {
            this.tokens.set(key, { cooldownUntil: 0, inFlight: 0, lastUsedAt: 0 });
        }
        return this.tokens.get(key);
    },

    markTokenQuotaOrRateLimit(token, cooldownMs = 15 * 60 * 1000) {
        const state = this.getTokenState(token);
        state.cooldownUntil = Date.now() + cooldownMs;
        console.log(`[Gradio Pool] Token ${token ? token.slice(0, 8) : 'ANON'} cooling down for ${Math.round(cooldownMs / 1000)}s`);
    },

    markSpaceCooldown(spaceId, cooldownMs = 60 * 1000) {
        const current = this.spaces.get(spaceId) || { cooldownUntil: 0, failCount: 0 };
        current.failCount++;
        current.cooldownUntil = Date.now() + cooldownMs;
        this.spaces.set(spaceId, current);
    },

    markSpaceHealthy(spaceId) {
        this.spaces.set(spaceId, { cooldownUntil: 0, failCount: 0 });
    }
};

function getEnvHfTokens() {
    const raw = [process.env.HF_TOKENS, process.env.HF_TOKEN].filter(Boolean).join(",");
    return [...new Set(
        raw
            .split(/[\n,]+/)
            .map(t => t.trim())
            .filter(t => t.startsWith("hf_"))
    )];
}

async function getHfTokenCandidates() {
    const now = Date.now();
    let dbTokens = [];

    if (supabase) {
        if (hfState.cachedDbTokens && (now - hfState.cacheFetchedAt) < TOKEN_CACHE_TTL_MS) {
            dbTokens = hfState.cachedDbTokens;
        } else {
            try {
                const { data, error } = await supabase
                    .from("api_keys")
                    .select("api_key")
                    .eq("provider", "gradio")
                    .eq("is_enabled", true)
                    .neq("status", "invalid");

                if (!error && Array.isArray(data)) {
                    dbTokens = data
                        .map(r => r.api_key?.trim())
                        .filter(t => t && t.startsWith("hf_"));
                    hfState.cachedDbTokens = dbTokens;
                    hfState.cacheFetchedAt = now;
                }
            } catch (e) {
                console.warn("[Gradio Pool] Failed to fetch DB HF tokens:", e.message);
            }
        }
    }

    const merged = [...new Set([...dbTokens, ...getEnvHfTokens()])];

    // Sort active tokens by lowest inFlight, then LRU
    const activeTokens = merged
        .filter(t => hfState.getTokenState(t).cooldownUntil <= now)
        .sort((a, b) => {
            const sa = hfState.getTokenState(a);
            const sb = hfState.getTokenState(b);
            if (sa.inFlight !== sb.inFlight) return sa.inFlight - sb.inFlight;
            return sa.lastUsedAt - sb.lastUsedAt;
        });

    // Always include anonymous (null) at the end as a ZeroGPU bypass fallback
    const candidates = [...activeTokens];
    if (hfState.getTokenState(null).cooldownUntil <= now) {
        candidates.push(null);
    }

    // If every token and anon are cooling, still try the soonest one rather than failing immediately
    if (candidates.length === 0) {
        const all = [...merged, null].sort(
            (a, b) => hfState.getTokenState(a).cooldownUntil - hfState.getTokenState(b).cooldownUntil
        );
        return all.slice(0, 2);
    }

    return candidates;
}

function isQuotaError(msg = "") {
    const lower = msg.toLowerCase();
    return (
        lower.includes("quota") ||
        lower.includes("exceeded") ||
        lower.includes("429") ||
        lower.includes("too many requests") ||
        lower.includes("maximum allowed") ||
        lower.includes("subscribe to hugging face pro")
    );
}

function extractImageUrls(data, clientRoot) {
    const results = [];
    const visit = (node) => {
        if (!node) return;
        if (Array.isArray(node)) {
            node.forEach(visit);
            return;
        }
        if (typeof node === "object") {
            let url = node.url || node.path || node.image?.url || node.image?.path;
            if (url && typeof url === "string") {
                if (!url.startsWith("http") && clientRoot) {
                    url = `${clientRoot.replace(/\/$/, "")}/file=${url}`;
                }
                results.push(url);
                return;
            }
            if (node.image) visit(node.image);
        }
    };
    visit(data);
    return [...new Set(results)];
}

async function runSpacePrediction(space, finalPrompt, initImgBuffer, mode, hfToken, timeoutMs = SPACE_TIMEOUT_MS) {
    const runAll = async () => {
        // @gradio/client v2 expects `token` (not `hf_token`)
        const connectOpts = hfToken ? { token: hfToken } : undefined;
        const client = await Client.connect(space.id, connectOpts);

        const imageFile = initImgBuffer ? await handle_file(initImgBuffer) : null;
        const seed = Math.floor(Math.random() * 2147483647);

        let payload;
        if (space.type === "flux2_klein") {
            const { width, height } = getAspectFitDimensions(initImgBuffer);
            payload = [
                finalPrompt,
                imageFile ? [{ image: imageFile }] : [],
                "Distilled (4 steps)",
                seed,
                true,
                width,
                height,
                4,
                1.0,
                false
            ];
        } else {
            // Akjava/flux1-schnell-img2img: [image, prompt, strength, seed, inference_step]
            const strength = mode === "nude"
                ? 0.85
                : (mode === "bikini" ? 0.70 : (mode === "remover" ? 0.40 : (mode === "enhance" ? 0.42 : 0.60)));
            payload = [imageFile, finalPrompt, strength, seed, 4];
        }

        const app = client.submit(space.endpoint, payload);
        let resultData = null;

        for await (const message of app) {
            if (message.type === "data") {
                resultData = message.data;
            } else if (message.type === "status" && message.stage === "error") {
                throw new Error(message.message || `Space ${space.name} failed during inference`);
            }
        }

        const urls = extractImageUrls(resultData, client.config?.root);
        if (urls.length === 0) {
            throw new Error(`No image returned from ${space.name}`);
        }
        return urls;
    };

    let timer;
    const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${space.name} timed out after ${Math.round(timeoutMs / 1000)}s`)), timeoutMs);
    });

    try {
        return await Promise.race([runAll(), timeoutPromise]);
    } finally {
        clearTimeout(timer);
    }
}

export async function generateImage(prompt, initImgBuffer, mode, options = {}) {
    const finalPrompt = buildGenerationPrompt(prompt, mode);
    const budgetMs = options.budgetMs || TOTAL_GRADIO_BUDGET_MS;
    const deadlineMs = Date.now() + budgetMs;

    const tokenCandidates = await getHfTokenCandidates();
    const allErrors = [];

    for (const hfToken of tokenCandidates) {
        const remainingMs = deadlineMs - Date.now();
        if (remainingMs < 15000) break;

        const roundTimeoutMs = Math.min(options.spaceTimeoutMs || SPACE_TIMEOUT_MS, remainingMs);
        const tokenState = hfState.getTokenState(hfToken);
        tokenState.inFlight++;
        tokenState.lastUsedAt = Date.now();

        try {
            const now = Date.now();
            const healthySpaces = SPACE_POOL.filter(s => (hfState.spaces.get(s.id)?.cooldownUntil || 0) <= now);
            const activePool = healthySpaces.length > 0 ? healthySpaces : SPACE_POOL;
            const shuffledPool = [...activePool].sort(() => Math.random() - 0.5);
            const roundErrors = [];

            try {
                const urls = await Promise.any(
                    shuffledPool.map(async (space) => {
                        try {
                            const res = await runSpacePrediction(space, finalPrompt, initImgBuffer, mode, hfToken, roundTimeoutMs);
                            hfState.markSpaceHealthy(space.id);
                            return res;
                        } catch (e) {
                            const msg = `${space.name}: ${e.message || "Unknown error"}`;
                            roundErrors.push(msg);
                            if (!isQuotaError(msg)) {
                                hfState.markSpaceCooldown(space.id, 45000);
                            }
                            throw new Error(msg);
                        }
                    })
                );
                return urls;
            } catch {
                const combined = roundErrors.join(" | ");
                allErrors.push(`[${hfToken ? hfToken.slice(0, 8) : "ANON"}] ${combined}`);
                if (isQuotaError(combined)) {
                    hfState.markTokenQuotaOrRateLimit(hfToken, 10 * 60 * 1000);
                    continue; // Try next HF token / ANON bypass
                }
                // Try next token/ANON if plenty of budget remains (e.g. token-specific auth/network glitch)
                if (deadlineMs - Date.now() >= 35000) {
                    continue;
                }
                break;
            }
        } finally {
            tokenState.inFlight = Math.max(0, tokenState.inFlight - 1);
        }
    }

    throw new Error(`All Gradio spaces/tokens failed: ${allErrors.join(" || ")}`);
}
