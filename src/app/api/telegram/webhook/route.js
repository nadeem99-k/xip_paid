import { NextResponse } from 'next/server';
import { processPaymentDecision } from '@/lib/payment-approval';
import { getAdminTelegramBots } from '@/lib/telegram';
import {
  adjustUserCoins,
  buildUserKeyboard,
  formatUserSummary,
  handleTelegramCommand,
  setUserStatus,
} from '@/lib/telegram-commands';

async function resolveBotToken(botParam, chatId) {
  const adminBots = await getAdminTelegramBots();
  if (botParam && botParam.startsWith('custom_')) {
    const idx = Number.parseInt(botParam.replace('custom_', ''), 10);
    if (Number.isFinite(idx) && adminBots[idx]?.bot_token) {
      return adminBots[idx].bot_token;
    }
  }
  if (botParam === 'custom' && adminBots[0]?.bot_token) {
    return adminBots[0].bot_token;
  }
  if (botParam === 'notify' && process.env.NOTIFY_BOT_TOKEN) {
    return process.env.NOTIFY_BOT_TOKEN;
  }
  if (botParam === 'primary' && process.env.TELEGRAM_BOT_TOKEN) {
    return process.env.TELEGRAM_BOT_TOKEN;
  }
  if (chatId) {
    const matchedAdminBot = adminBots.find((b) => b.chat_id && String(b.chat_id) === String(chatId) && b.bot_token);
    if (matchedAdminBot) return matchedAdminBot.bot_token;
  }
  if (chatId && String(chatId) === String(process.env.NOTIFY_CHAT_ID) && process.env.NOTIFY_BOT_TOKEN) {
    return process.env.NOTIFY_BOT_TOKEN;
  }
  return process.env.TELEGRAM_BOT_TOKEN || process.env.NOTIFY_BOT_TOKEN || adminBots[0]?.bot_token || '';
}

async function isAuthorizedTelegramChat(chatId, fromId) {
  const adminBots = await getAdminTelegramBots();
  const allowedIds = [
    process.env.TELEGRAM_CHAT_ID,
    process.env.NOTIFY_CHAT_ID,
    ...adminBots.map((b) => b.chat_id),
  ]
    .filter(Boolean)
    .map((id) => String(id).trim());

  if (allowedIds.length === 0) return false;
  return (
    (chatId !== undefined && allowedIds.includes(String(chatId))) ||
    (fromId !== undefined && allowedIds.includes(String(fromId)))
  );
}

async function callTelegramApi(botToken, method, body) {
  if (!botToken) return null;
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return await res.json().catch(() => null);
  } catch (err) {
    console.warn(`[Telegram Webhook] ${method} failed:`, err?.message);
    return null;
  }
}

async function handleCallbackQuery(callbackQuery, botParam) {
  const chatId = callbackQuery.message?.chat?.id;
  const fromId = callbackQuery.from?.id;
  const messageId = callbackQuery.message?.message_id;
  const botToken = await resolveBotToken(botParam, chatId);

  if (!(await isAuthorizedTelegramChat(chatId, fromId))) {
    await callTelegramApi(botToken, 'answerCallbackQuery', {
      callback_query_id: callbackQuery.id,
      text: 'Unauthorized chat.',
      show_alert: true,
    });
    return;
  }

  const data = callbackQuery.data || '';

  // 1. Payment Approve / Reject
  if (data.startsWith('pay_approve:') || data.startsWith('pay_reject:')) {
    const action = data.startsWith('pay_approve:') ? 'approve' : 'reject';
    const paymentId = data.split(':')[1]?.trim();
    const result = await processPaymentDecision(paymentId, action);

    const popupText = result.ok
      ? action === 'approve'
        ? '✅ Payment Approved! Coins added & user notified.'
        : '❌ Payment Rejected & user notified.'
      : result.alreadyProcessed
        ? `ℹ️ Already ${result.currentStatus || 'processed'}.`
        : `⚠️ ${result.error || 'Action failed.'}`;

    await callTelegramApi(botToken, 'answerCallbackQuery', {
      callback_query_id: callbackQuery.id,
      text: popupText,
      show_alert: !result.ok,
    });

    if (chatId && messageId && (result.ok || result.alreadyProcessed)) {
      const finalLabel = result.ok
        ? action === 'approve'
          ? '✅ APPROVED via Telegram'
          : '❌ REJECTED via Telegram'
        : `ℹ️ ALREADY ${(result.currentStatus || 'PROCESSED').toUpperCase()}`;

      const originalCaption = callbackQuery.message?.caption || '';
      const updatedCaption = originalCaption.includes('STATUS:')
        ? originalCaption
        : `${originalCaption}\n\nSTATUS: ${finalLabel}`.trim();

      if (originalCaption) {
        await callTelegramApi(botToken, 'editMessageCaption', {
          chat_id: chatId,
          message_id: messageId,
          caption: updatedCaption,
          reply_markup: { inline_keyboard: [] },
        });
      } else {
        await callTelegramApi(botToken, 'editMessageReplyMarkup', {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: { inline_keyboard: [] },
        });
      }
    }
    return;
  }

  // 2. User Coins Adjustment (user_coins:<userId>:<delta>)
  if (data.startsWith('user_coins:')) {
    const [, userId, deltaStr] = data.split(':');
    const delta = parseInt(deltaStr, 10);
    if (!userId || !Number.isFinite(delta)) return;

    const res = await adjustUserCoins(userId, delta);
    await callTelegramApi(botToken, 'answerCallbackQuery', {
      callback_query_id: callbackQuery.id,
      text: res.ok ? `🪙 Balance updated: ${res.newBalance} coins` : `⚠️ ${res.error}`,
      show_alert: !res.ok,
    });

    if (res.ok && chatId && messageId) {
      const updatedText = await formatUserSummary(res.user);
      await callTelegramApi(botToken, 'editMessageText', {
        chat_id: chatId,
        message_id: messageId,
        text: updatedText,
        reply_markup: buildUserKeyboard(res.user),
      });
    }
    return;
  }

  // 3. User Ban / Unban / Whitelist-Allow
  if (data.startsWith('user_ban:') || data.startsWith('user_unban:') || data.startsWith('user_allow:')) {
    const [prefix, userId] = data.split(':');
    const mode = prefix === 'user_ban' ? 'ban' : prefix === 'user_allow' ? 'allow' : 'unban';
    const res = await setUserStatus(userId, mode);

    const statusLabel =
      mode === 'ban'
        ? '🚫 User Banned'
        : mode === 'allow'
          ? '✅ Whitelisted & Restored'
          : '✅ User Unbanned';

    await callTelegramApi(botToken, 'answerCallbackQuery', {
      callback_query_id: callbackQuery.id,
      text: res.ok ? statusLabel : `⚠️ ${res.error}`,
      show_alert: !res.ok,
    });

    if (res.ok && chatId && messageId) {
      const currentText = callbackQuery.message?.text || '';
      if (currentText.startsWith('👤 USER DETAILS')) {
        const updatedText = await formatUserSummary(res.user);
        await callTelegramApi(botToken, 'editMessageText', {
          chat_id: chatId,
          message_id: messageId,
          text: updatedText,
          reply_markup: buildUserKeyboard(res.user),
        });
      } else {
        const updatedText = currentText.includes('ACTION:')
          ? currentText
          : `${currentText}\n\nACTION: ${statusLabel}`.trim();
        await callTelegramApi(botToken, 'editMessageText', {
          chat_id: chatId,
          message_id: messageId,
          text: updatedText,
          reply_markup: { inline_keyboard: [] },
        });
      }
    }
    return;
  }

  await callTelegramApi(botToken, 'answerCallbackQuery', {
    callback_query_id: callbackQuery.id,
  });
}

async function handleIncomingMessage(message, botParam) {
  const chatId = message?.chat?.id;
  const fromId = message?.from?.id;
  const text = message?.text || '';

  if (!text.startsWith('/')) return;
  if (!(await isAuthorizedTelegramChat(chatId, fromId))) return;

  const botToken = await resolveBotToken(botParam, chatId);
  const reply = await handleTelegramCommand(text);
  if (!reply?.text) return;

  await callTelegramApi(botToken, 'sendMessage', {
    chat_id: chatId,
    text: reply.text,
    ...(reply.replyMarkup ? { reply_markup: reply.replyMarkup } : {}),
  });
}

export async function POST(req) {
  try {
    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (expectedSecret) {
      const incomingSecret = req.headers.get('x-telegram-bot-api-secret-token');
      if (incomingSecret !== expectedSecret) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
    }

    const update = await req.json().catch(() => null);
    const botParam = req.nextUrl.searchParams.get('bot');

    if (update?.callback_query) {
      await handleCallbackQuery(update.callback_query, botParam);
    } else if (update?.message) {
      await handleIncomingMessage(update.message, botParam);
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[Telegram Webhook] Error:', error);
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}
