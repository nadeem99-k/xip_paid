import { Client, handle_file } from "@gradio/client";
import { supabase } from "@/lib/supabase";

// Verified live img2img Spaces
const SPACE_POOL = [
    { id: "black-forest-labs/FLUX.2-klein-9B", name: "Flux-Klein-9B", type: "flux2_klein", endpoint: "/generate" },
    { id: "black-forest-labs/FLUX.2-klein-4B", name: "Flux-Klein-4B", type: "flux2_klein", endpoint: "/infer" },
    { id: "Akjava/flux1-schnell-img2img", name: "Flux-Schnell-Img2Img", type: "flux1_schnell", endpoint: "/process_images" },
];

const SPACE_TIMEOUT_MS = 45000;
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

async function runSpacePrediction(space, finalPrompt, initImgBuffer, mode, hfToken) {
    const runAll = async () => {
        // @gradio/client v2 expects `token` (not `hf_token`)
        const connectOpts = hfToken ? { token: hfToken } : undefined;
        const client = await Client.connect(space.id, connectOpts);

        const imageFile = initImgBuffer ? await handle_file(initImgBuffer) : null;
        const seed = Math.floor(Math.random() * 2147483647);

        let payload;
        if (space.type === "flux2_klein") {
            payload = [
                finalPrompt,
                imageFile ? [{ image: imageFile }] : [],
                "Distilled (4 steps)",
                seed,
                true,
                1024,
                1024,
                4,
                1.0,
                false
            ];
        } else {
            // Akjava/flux1-schnell-img2img: [image, prompt, strength, seed, inference_step]
            const strength = mode === "nude" ? 0.85 : (mode === "remover" ? 0.40 : 0.60);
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

    const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`${space.name} timed out after ${SPACE_TIMEOUT_MS / 1000}s`)), SPACE_TIMEOUT_MS)
    );

    return await Promise.race([runAll(), timeoutPromise]);
}

export async function generateImage(prompt, initImgBuffer, mode) {
    const identity_preservation = "(STRICT 1:1 FACE CLONE:1.5), (STRICT FACIAL IDENTITY:1.4), (KEEP ORIGINAL HUMAN FEATURES:1.3), (STRICT FACE LOCK:1.4), (IDENTICAL FACE:1.5).";
    const background_preservation = "(STRICT BACKGROUND LOCK:1.5), (KEEP ORIGINAL BACKGROUND 100% UNTOUCHED:1.5), (DO NOT ALTER BACKGROUND:1.4).";
    const pose_preservation = "(STRICT POSE LOCK:1.5), (KEEP ORIGINAL POSE 100% UNTOUCHED:1.5), (STRICTLY PRESERVE BODY POSE:1.5), (SAME POSE:1.5).";
    const anatomic_realism = "(perfect human anatomy:1.4), (hyper-detailed skin pores:1.4), (raw unedited photography:1.5), (explicit natural anatomy:1.5), (highly detailed pussy, visible realistic vagina:2.5), (detailed realistic nipples:2.5), (EXACT ORIGINAL BODY PROPORTIONS:2.0), (match original breast size exactly:2.0), (soft shadows:1.2), (natural sagging, gravity-affected breasts:1.5), (natural female features:1.5).";
    const masterpiece_enhancer = "(candid shot:1.3), (unfiltered phone photo:1.4), (natural lighting:1.2), (high resolution raw dslr:1.2), (photorealistic:1.3).";
    const zero_touch_preservation = "(ZERO TOUCH:1.2), (PRESERVE ORIGINAL STYLE:1.2), (MATCH EXISTING LIGHTING:1.2), (IDENTICAL FRAMING:1.2), (KEEP ORIGINAL BODY PROPORTIONS:1.2), (DO NOT REDRAW ANYTHING EXCEPT CLOTHING AREA:1.5).";

    let finalPrompt = "";

    if (mode === "bikini") {
        finalPrompt = prompt ? `(${prompt}:1.4), ` : "";
        finalPrompt += `${zero_touch_preservation} ${identity_preservation} ${background_preservation} ${pose_preservation} ${masterpiece_enhancer} (wearing a skimpy bikini:1.8), (REMOVE ALL OUTER AND INNER CLOTHING LAYERS FIRST:1.8), (BIKINI REPLACES ALL CLOTHES:1.8), (EXPOSED MIDRIFF:1.5), (BARE SHOULDERS:1.5), (VISIBLE SKIN:1.5). (STRICT COMPLIANCE: KEEP ORIGINAL FACE, POSE, STYLE, AND BACKGROUND 100% UNTOUCHED:1.8). (Ultra realistic natural human body:1.4). (Anatomic correctness:1.5). Real photography. Natural human skin texture.`;
    } else if (mode === "nude") {
        const userSpecificPrompt = "[TASK]: FULL BODY CLOTHING REMOVAL PIPELINE. Step 1: IDENTIFY AND REMOVE OUTER LAYER (coat, jacket, sweater, hoodie, shirt, dress, pants). Step 2: REMOVE INNER LAYER (bra, underwear, swimsuit, any remaining fabric). Step 3: REVEAL BARE SKIN UNDERNEATH ALL LAYERS. [RESULT]: COMPLETELY NUDE HUMAN BODY. NO CLOTHING REMNANTS ON ANY PERSON IN IMAGE. (EXPLICIT UNCENSORED FULL ANATOMY:2.5), (HIGHLY DETAILED REALISTIC VAGINA:2.5), (DETAILED REALISTIC NIPPLES:2.5). (DO NOT CHANGE: FACE, POSE, BACKGROUND, SKIN TONE, BODY SHAPE:2.0). (REMOVE EVERY FABRIC LAYER INCLUDING COATS, JACKETS, HOODIES, SHIRTS, PANTS, UNDERWEAR:2.5). (APPLY TO EVERY PERSON IN IMAGE:2.0). (HYPER-REALISTIC BIOLOGICAL SKIN TEXTURE:2.5), (RAW NATURAL HUMAN BODY:2.0). (ADAPT TO ANY POSE: STANDING, SITTING, LYING:1.5). (DO NOT REDRAW ANYTHING EXCEPT CLOTHING AREA:1.5).";
        finalPrompt = prompt ? `(${prompt}:1.4), ${userSpecificPrompt}, ${anatomic_realism}` : `${userSpecificPrompt}, ${anatomic_realism}`;
    } else if (mode === "remover") {
        const remove_instruction = "[ACTION]: STRICTLY REMOVE ONLY MASKS, STICKERS, AND EMOJIS. REVEAL REAL HUMAN FACE UNDERNEATH. 0 TOUCHING TO ORIGINAL UNCOVERED PARTS. DO NOT REDRAW OR MODIFY THE UNDERLYING FACE.";
        finalPrompt = `${remove_instruction} ${identity_preservation} ${background_preservation} ${masterpiece_enhancer} Perfect 1:1 facial identity restoration. Same eyes, same nose, same lips. Exactly the same person, just without the mask/sticker.`;
    } else {
        finalPrompt = prompt || "full body photo";
    }

    const tokenCandidates = await getHfTokenCandidates();
    const allErrors = [];

    for (const hfToken of tokenCandidates) {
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
                            const res = await runSpacePrediction(space, finalPrompt, initImgBuffer, mode, hfToken);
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
                // Non-quota failures (e.g. all spaces timed out) won't be fixed by switching token; fail fast to Agnes fallback
                break;
            }
        } finally {
            tokenState.inFlight = Math.max(0, tokenState.inFlight - 1);
        }
    }

    throw new Error(`All Gradio spaces/tokens failed: ${allErrors.join(" || ")}`);
}
