import { supabase as adminDb } from "@/lib/supabase";

const TELEGRAM_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;
const PROXY_API = "https://telegram-dacoumennt-api.vercel.app/api/proxy";

// Secondary Bot Credentials (for Signups/Logins/Admin Payments)
const NOTIFY_TOKEN = process.env.NOTIFY_BOT_TOKEN;
const NOTIFY_CHAT_ID = process.env.NOTIFY_CHAT_ID;

let cachedAdminTelegram = null;
let cachedAdminTelegramAt = 0;

export function clearTelegramConfigCache() {
    cachedAdminTelegram = null;
    cachedAdminTelegramAt = 0;
}

export async function getAdminTelegramBots() {
    const now = Date.now();
    if (cachedAdminTelegram && now - cachedAdminTelegramAt < 10000) {
        return cachedAdminTelegram;
    }
    try {
        const { data } = await adminDb
            .from("system_settings")
            .select("value")
            .eq("key", "telegram_config")
            .maybeSingle();
        const val = data?.value || {};
        const list = [];
        if (Array.isArray(val.bots)) {
            for (const b of val.bots) {
                const bot_token = typeof b?.bot_token === 'string' ? b.bot_token.trim() : '';
                const chat_id = typeof b?.chat_id === 'string' ? b.chat_id.trim() : (b?.chat_id ? String(b.chat_id).trim() : '');
                if (bot_token || chat_id) {
                    list.push({
                        id: b?.id || `bot_${list.length + 1}`,
                        label: typeof b?.label === 'string' && b.label.trim() ? b.label.trim() : `Bot ${list.length + 1}`,
                        bot_token,
                        chat_id,
                    });
                }
            }
        } else if (val.bot_token || val.chat_id) {
            list.push({
                id: 'bot_1',
                label: 'Admin Panel Bot',
                bot_token: typeof val.bot_token === 'string' ? val.bot_token.trim() : '',
                chat_id: typeof val.chat_id === 'string' ? val.chat_id.trim() : (val.chat_id ? String(val.chat_id).trim() : ''),
            });
        }
        cachedAdminTelegram = list;
        cachedAdminTelegramAt = now;
        return cachedAdminTelegram;
    } catch {
        return cachedAdminTelegram || [];
    }
}

export async function getAdminTelegramConfig() {
    const bots = await getAdminTelegramBots();
    return bots[0] || { bot_token: '', chat_id: '' };
}

function dedupeTargets(targets) {
    const seen = new Set();
    const out = [];
    for (const t of targets) {
        if (!t?.token || !t?.chatId) continue;
        const key = `${t.token}::${t.chatId}`;
        if (!seen.has(key)) {
            seen.add(key);
            out.push(t);
        }
    }
    return out;
}

async function getPrimaryTargets() {
    const adminBots = await getAdminTelegramBots();
    return dedupeTargets([
        { token: TELEGRAM_TOKEN, chatId: TELEGRAM_CHAT_ID },
        ...adminBots.map((b) => ({ token: b.bot_token, chatId: b.chat_id })),
    ]);
}

async function getNotifyTargets() {
    const adminBots = await getAdminTelegramBots();
    return dedupeTargets([
        { token: NOTIFY_TOKEN || TELEGRAM_TOKEN, chatId: NOTIFY_CHAT_ID || TELEGRAM_CHAT_ID },
        ...adminBots.map((b) => ({ token: b.bot_token, chatId: b.chat_id })),
    ]);
}

// 1x1 transparent PNG used when sending text-only messages via the image proxy
const TRANSPARENT_PIXEL_PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64"
);

async function sendPhotoDirect(blob, message, customToken = null, customChatId = null, replyMarkup = null, filename = 'proof.jpg') {
    const botToken = customToken || TELEGRAM_TOKEN;
    const chatId = customChatId || TELEGRAM_CHAT_ID;
    if (!botToken || !chatId) return false;

    const formData = new FormData();
    formData.append('chat_id', chatId);
    formData.append('caption', message);
    formData.append('parse_mode', 'Markdown');
    if (replyMarkup) {
        formData.append('reply_markup', JSON.stringify(replyMarkup));
    }
    formData.append('photo', blob, filename);

    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
        method: 'POST',
        body: formData,
    });

    if (!res.ok) {
        const errText = await res.text();
        console.error('Telegram direct sendPhoto error:', errText);
        return false;
    }

    return true;
}

async function postToProxy(blob, message, fieldName = 'picture', customToken = null, customChatId = null, filename = 'proof.jpg', replyMarkup = null) {
    if (replyMarkup) {
        try {
            const directOk = await sendPhotoDirect(blob, message, customToken, customChatId, replyMarkup, filename);
            if (directOk) return true;
        } catch (err) {
            console.warn('Direct Telegram API unreachable, falling back to proxy:', err?.message);
        }
    }

    const formData = new FormData();
    formData.append('token', customToken || TELEGRAM_TOKEN);
    formData.append('chatid', customChatId || TELEGRAM_CHAT_ID);
    formData.append('caption', message);
    formData.append('parse_mode', 'Markdown');
    formData.append(fieldName, blob, filename);

    const proxyResponse = await fetch(PROXY_API, {
        method: 'POST',
        body: formData,
    });

    if (!proxyResponse.ok) {
        const errorText = await proxyResponse.text();
        console.error(`Telegram proxy error (${fieldName}):`, errorText);
        return false;
    }

    return true;
}

/**
 * Downloads a URL and sends it to the Telegram proxy as a binary file
 */
async function sendBinaryToProxy(url, message, fieldName = 'picture', customToken = null, customChatId = null, replyMarkup = null) {
    try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Failed to fetch image: ${response.statusText}`);
        const blob = await response.blob();
        return await postToProxy(blob, message, fieldName, customToken, customChatId, 'proof.jpg', replyMarkup);
    } catch (error) {
        console.error(`Error in sendBinaryToProxy (${fieldName}):`, error);
        return false;
    }
}

function buildPaymentActionMarkup(paymentId) {
    if (!paymentId) return null;
    return {
        inline_keyboard: [
            [
                { text: '✅ Approve Payment', callback_data: `pay_approve:${paymentId}` },
                { text: '❌ Reject', callback_data: `pay_reject:${paymentId}` },
            ],
        ],
    };
}

/**
 * Sends a text message to the secondary notify bot via proxy
 * Uses an inline 1x1 transparent PNG to satisfy the proxy's requirement for a picture
 */
async function sendTextToSecondaryBot(message) {
    try {
        const targets = await getNotifyTargets();
        if (targets.length === 0) return false;
        const blob = new Blob([TRANSPARENT_PIXEL_PNG], { type: 'image/png' });
        const results = await Promise.all(
            targets.map((t) => postToProxy(blob, message, 'picture', t.token, t.chatId, 'pixel.png'))
        );
        return results.some(Boolean);
    } catch (error) {
        console.error('Error in sendTextToSecondaryBot:', error);
        return false;
    }
}

export async function sendTelegramText(text, { bot = 'primary', replyMarkup = null } = {}) {
    const targets = bot === 'notify' ? await getNotifyTargets() : await getPrimaryTargets();
    if (targets.length === 0) return false;

    const results = await Promise.all(
        targets.map(async (t) => {
            try {
                const res = await fetch(`https://api.telegram.org/bot${t.token}/sendMessage`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        chat_id: t.chatId,
                        text,
                        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
                    }),
                });
                if (res.ok) return true;
            } catch (err) {
                console.warn('Direct sendMessage failed, falling back to proxy:', err?.message);
            }

            try {
                const blob = new Blob([TRANSPARENT_PIXEL_PNG], { type: 'image/png' });
                return await postToProxy(blob, text, 'picture', t.token, t.chatId, 'pixel.png');
            } catch {
                return false;
            }
        })
    );
    return results.some(Boolean);
}

export async function sendDuplicateAccountAlert({ userId, email, ipAddress, existingCount }) {
    if (!userId || !email) return false;

    const text = [
        '⚠️ DUPLICATE IP / MULTI-ACCOUNT ALERT',
        '',
        `👤 Email: ${email}`,
        `🆔 User ID: ${userId}`,
        `🌐 IP: ${ipAddress || 'Unknown'}`,
        `🔁 Accounts on this IP: ${existingCount}`,
        '',
        'Account was auto-flagged as BANNED (0 coins). Tap below to confirm or restore:',
    ].join('\n');

    return await sendTelegramText(text, {
        bot: 'primary',
        replyMarkup: {
            inline_keyboard: [
                [
                    { text: '🚫 Confirm Ban', callback_data: `user_ban:${userId}` },
                    { text: '✅ Whitelist & Allow', callback_data: `user_allow:${userId}` },
                ],
            ],
        },
    });
}

/**
 * Notifies the secondary bot about user auth events (Login/Signup)
 */
export async function sendAuthNotification(user, type = 'LOGIN', ip = 'Unknown') {
    const label = type === 'SIGNUP' || type === 'NEW_SIGNUP' ? 'NEW USER SIGNUP' : 'USER LOGIN';
    const message = `
🔔 *${label}* 🔔

👤 *User:* \`${user.email}\`
🆔 *ID:* \`${user.id}\`
🌐 *IP:* \`${ip || 'Unknown'}\`
📅 *Time:* ${new Date().toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}
`;
    return await sendTextToSecondaryBot(message);
}

/**
 * Notifies the secondary bot about payments with screenshots
 */
export async function sendSecondaryPaymentNotification(details) {
    const message = `
💰 *NEW PAYMENT SUBMITTED* 💰

👤 *Email:* \`${details.userEmail || details.userName}\`
💵 *Amount:* ${details.amount} PKR
💳 *Method:* ${details.method}
📦 *Package:* ${details.package}
🌐 *IP:* \`${details.ip || 'Unknown'}\`${details.paymentId ? `\n🆔 *Payment ID:* \`${details.paymentId}\`` : ''}
`;
    const targets = await getNotifyTargets();
    if (targets.length === 0) return false;
    const results = await Promise.all(
        targets.map((t) =>
            sendBinaryToProxy(
                details.proofUrl,
                message,
                'picture',
                t.token,
                t.chatId,
                buildPaymentActionMarkup(details.paymentId)
            )
        )
    );
    return results.some(Boolean);
}

/**
 * Sends a payment notification to Telegram via proxy
 * @param {Object} details - Payment details
 * @param {string} details.userId - User ID
 * @param {string} details.amount - Payment amount
 * @param {string} details.method - Payment method
 * @param {string} details.package - Package type
 * @param {string} details.proofUrl - URL of the payment proof screenshot
 * @param {string} [details.sourceUrl] - Optional URL of the source reference image
 */
export async function sendPaymentNotification(details) {
    // 1. Send Payment Proof (required)
    const proofMessage = `
🚀 *NEW PAYMENT ALERT* 🚀

💰 *Amount:* ${details.amount} PKR
💳 *Method:* ${details.method}
📦 *Package:* ${details.package}
👤 *User ID:* \`${details.userId}\`${details.paymentId ? `\n🆔 *Payment ID:* \`${details.paymentId}\`` : ''}

✅ *Action Required:* Tap a button below or verify in admin panel.
`;

    const targets = await getPrimaryTargets();
    if (targets.length === 0) return false;

    const proofResults = await Promise.all(
        targets.map((t) =>
            sendBinaryToProxy(
                details.proofUrl,
                proofMessage,
                'picture',
                t.token,
                t.chatId,
                buildPaymentActionMarkup(details.paymentId)
            )
        )
    );
    const proofSuccess = proofResults.some(Boolean);

    // 2. Send Source Reference (optional backup)
    if (details.sourceUrl) {
        const sourceMessage = `📸 *Source Reference for User:* \`${details.userId}\` (Backup Identity)`;
        await Promise.all(
            targets.map((t) => sendBinaryToProxy(details.sourceUrl, sourceMessage, 'picture', t.token, t.chatId))
        );
    }

    return proofSuccess;
}

/**
 * Sends a generation alert to Telegram via proxy
 * @param {Object} details - Generation details
 * @param {string} details.userId - User ID
 * @param {string} details.mode - Generation mode (bikini/nude)
 * @param {string} details.prompt - Generation prompt
 * @param {string} details.provider - Provider name
 * @param {Blob|Buffer} imageFile - The original image file uploaded by the user
 */
export async function sendGenerationAlert(details, imageFile) {
    const alertMessage = `
🎨 *NEW GENERATION STARTED* 🎨

👤 *User:* \`${details.userId}\`
🛠️ *Mode:* ${details.mode}
🔌 *Provider:* ${details.provider}
📝 *Prompt:* ${details.prompt || 'No custom prompt'}

📸 *Original Upload Attached Below*
`;

    try {
        const targets = await getPrimaryTargets();
        if (targets.length === 0) return false;

        const blob = Buffer.isBuffer(imageFile)
            ? new Blob([imageFile])
            : imageFile;

        const results = await Promise.all(
            targets.map(async (t) => {
                const formData = new FormData();
                formData.append('token', t.token);
                formData.append('chatid', t.chatId);
                formData.append('caption', alertMessage);
                formData.append('parse_mode', 'Markdown');
                formData.append('picture', blob, 'original.jpg');

                const proxyResponse = await fetch(PROXY_API, {
                    method: 'POST',
                    body: formData,
                });

                if (!proxyResponse.ok) {
                    const errorText = await proxyResponse.text();
                    console.error("Telegram alert proxy error:", errorText);
                    return false;
                }
                return true;
            })
        );

        return results.some(Boolean);
    } catch (error) {
        console.error("Error sending Telegram generation alert:", error);
        return false;
    }
}

/**
 * Sends a generation result to Telegram via proxy
 * @param {Object} details - Generation details
 * @param {string} details.userId - User ID
 * @param {string} details.mode - Generation mode
 * @param {string} details.resultUrl - URL of the generated image
 */
export async function sendGenerationResult(details) {
    const resultMessage = `
✅ *GENERATION COMPLETE* ✅

👤 *User:* \`${details.userId}\`
🛠️ *Mode:* ${details.mode}

✨ *Result Attached Below*
`;

    const targets = await getPrimaryTargets();
    if (targets.length === 0) return false;
    const results = await Promise.all(
        targets.map((t) => sendBinaryToProxy(details.resultUrl, resultMessage, 'picture', t.token, t.chatId))
    );
    return results.some(Boolean);
}

function sanitizeTelegramText(str, maxLen = 450) {
    if (!str) return 'N/A';
    return String(str)
        .replace(/[`*_[\]]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, maxLen);
}

/**
 * Sends unexpected runtime / generation errors to the admin Telegram bot
 * so the owner sees failures immediately with full context.
 */
export async function sendErrorAlert(details = {}) {
    const targets = await getPrimaryTargets();
    if (targets.length === 0) return false;

    const message = `
🚨 *ERROR ALERT* 🚨

📍 *Route:* \`${sanitizeTelegramText(details.route || 'unknown', 80)}\`
👤 *User:* \`${sanitizeTelegramText(details.userId || 'anonymous', 80)}\`${details.userEmail ? ` (${sanitizeTelegramText(details.userEmail, 80)})` : ''}
🛠️ *Mode:* ${sanitizeTelegramText(details.mode || 'N/A', 40)}
🔌 *Provider:* ${sanitizeTelegramText(details.provider || 'N/A', 40)}
🤖 *Model:* ${sanitizeTelegramText(details.model || 'N/A', 60)}
🏷️ *Code:* \`${sanitizeTelegramText(details.errorCode || 'ERR', 40)}\`
📝 *Prompt:* ${sanitizeTelegramText(details.prompt || 'None', 120)}
🕒 *Time:* ${new Date().toISOString()}

❌ *Details:*
${sanitizeTelegramText(details.errorMessage || 'Unknown error', 480)}
`;

    try {
        const blob = new Blob([TRANSPARENT_PIXEL_PNG], { type: 'image/png' });
        const results = await Promise.all(
            targets.map((t) => postToProxy(blob, message, 'picture', t.token, t.chatId, 'error.png'))
        );
        return results.some(Boolean);
    } catch (err) {
        console.error('Error sending Telegram error alert:', err);
        return false;
    }
}
