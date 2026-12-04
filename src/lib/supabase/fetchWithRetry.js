const RETRYABLE_CODES = new Set([
    'ECONNRESET',
    'ETIMEDOUT',
    'ECONNREFUSED',
    'ENOTFOUND',
    'EAI_AGAIN',
    'UND_ERR_CONNECT_TIMEOUT',
    'UND_ERR_SOCKET',
    'UND_ERR_HEADERS_TIMEOUT',
]);

function isRetryableNetworkError(err) {
    if (!err || err.name === 'AbortError') return false;
    const code = err.code || err.cause?.code;
    if (code && RETRYABLE_CODES.has(code)) return true;
    const msg = String(err.message || '');
    return msg.includes('fetch failed') || msg.includes('ECONNRESET') || msg.includes('socket');
}

function isReplayableBody(body) {
    if (body == null || typeof body === 'string') return true;
    if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return true;
    if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) return true;
    if (typeof Blob !== 'undefined' && body instanceof Blob) return true;
    if (typeof FormData !== 'undefined' && body instanceof FormData) return true;
    return false;
}

/**
 * Fetch wrapper that retries transient TCP/TLS resets (e.g. ECONNRESET) for Supabase calls.
 */
export async function fetchWithRetry(input, init = undefined) {
    const maxAttempts = isReplayableBody(init?.body) ? 3 : 1;
    let lastError;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        if (init?.signal?.aborted) {
            throw init.signal.reason || new DOMException('Aborted', 'AbortError');
        }

        try {
            return await fetch(input, init);
        } catch (err) {
            lastError = err;
            if (attempt === maxAttempts || !isRetryableNetworkError(err)) {
                throw err;
            }
            const delayMs = 200 * attempt;
            await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
    }

    throw lastError;
}
