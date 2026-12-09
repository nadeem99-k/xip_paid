import { NextResponse } from 'next/server';
import { processPaymentDecision } from '@/lib/payment-approval';

function resolveBotToken(botParam, chatId) {
  if (botParam === 'notify' && process.env.NOTIFY_BOT_TOKEN) {
    return process.env.NOTIFY_BOT_TOKEN;
  }
  if (botParam === 'primary' && process.env.TELEGRAM_BOT_TOKEN) {
    return process.env.TELEGRAM_BOT_TOKEN;
  }
  if (chatId && String(chatId) === String(process.env.NOTIFY_CHAT_ID) && process.env.NOTIFY_BOT_TOKEN) {
    return process.env.NOTIFY_BOT_TOKEN;
  }
  return process.env.TELEGRAM_BOT_TOKEN || process.env.NOTIFY_BOT_TOKEN || '';
}

function isAuthorizedTelegramChat(chatId, fromId) {
  const allowedIds = [
    process.env.TELEGRAM_CHAT_ID,
    process.env.NOTIFY_CHAT_ID,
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
    const callbackQuery = update?.callback_query;

    // Acknowledge non-callback updates quietly
    if (!callbackQuery) {
      return NextResponse.json({ ok: true });
    }

    const botParam = req.nextUrl.searchParams.get('bot');
    const chatId = callbackQuery.message?.chat?.id;
    const fromId = callbackQuery.from?.id;
    const messageId = callbackQuery.message?.message_id;
    const botToken = resolveBotToken(botParam, chatId);

    if (!isAuthorizedTelegramChat(chatId, fromId)) {
      await callTelegramApi(botToken, 'answerCallbackQuery', {
        callback_query_id: callbackQuery.id,
        text: 'Unauthorized chat.',
        show_alert: true,
      });
      return NextResponse.json({ ok: true });
    }

    const data = callbackQuery.data || '';
    let action = null;
    let paymentId = null;

    if (data.startsWith('pay_approve:')) {
      action = 'approve';
      paymentId = data.slice('pay_approve:'.length).trim();
    } else if (data.startsWith('pay_reject:')) {
      action = 'reject';
      paymentId = data.slice('pay_reject:'.length).trim();
    } else {
      await callTelegramApi(botToken, 'answerCallbackQuery', {
        callback_query_id: callbackQuery.id,
      });
      return NextResponse.json({ ok: true });
    }

    const result = await processPaymentDecision(paymentId, action);

    let popupText = result.ok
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

    // Update the Telegram message to remove buttons and show final status
    if (chatId && messageId && (result.ok || result.alreadyProcessed)) {
      const finalLabel = result.ok
        ? action === 'approve'
          ? '✅ APPROVED via Telegram'
          : '❌ REJECTED via Telegram'
        : `ℹ️ ALREADY ${(result.currentStatus || 'PROCESSED').toUpperCase()}`;

      const originalCaption = callbackQuery.message?.caption || '';
      const updatedCaption = originalCaption.includes('STATUS:')
        ? originalCaption
        : `${originalCaption}\n\n*STATUS:* ${finalLabel}`.trim();

      if (originalCaption) {
        await callTelegramApi(botToken, 'editMessageCaption', {
          chat_id: chatId,
          message_id: messageId,
          caption: updatedCaption,
          parse_mode: 'Markdown',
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

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[Telegram Webhook] Error:', error);
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}
