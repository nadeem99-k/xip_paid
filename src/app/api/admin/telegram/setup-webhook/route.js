import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth-helpers';
import { getAdminTelegramBots } from '@/lib/telegram';

async function getConfiguredBots() {
  const bots = [];
  if (process.env.TELEGRAM_BOT_TOKEN) {
    bots.push({ key: 'primary', label: 'Primary Bot', token: process.env.TELEGRAM_BOT_TOKEN });
  }
  if (process.env.NOTIFY_BOT_TOKEN) {
    bots.push({ key: 'notify', label: 'Notify Bot', token: process.env.NOTIFY_BOT_TOKEN });
  }
  const adminBots = await getAdminTelegramBots();
  adminBots.forEach((b, idx) => {
    if (b?.bot_token && !bots.some((existing) => existing.token === b.bot_token)) {
      bots.push({
        key: `custom_${idx}`,
        label: b.label || `Admin Bot ${idx + 1}`,
        token: b.bot_token,
      });
    }
  });
  return bots;
}

function getBaseOrigin(req) {
  const forwardedHost = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const forwardedProto = req.headers.get('x-forwarded-proto') || 'https';
  if (forwardedHost && !forwardedHost.includes('localhost') && !forwardedHost.includes('127.0.0.1')) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  const nextAuthUrl = process.env.NEXTAUTH_URL;
  if (nextAuthUrl && nextAuthUrl.startsWith('https://')) {
    return nextAuthUrl.replace(/\/+$/, '');
  }
  return forwardedHost ? `${forwardedProto}://${forwardedHost}` : '';
}

export async function GET() {
  try {
    const user = await getAuthenticatedUser();
    if (!user || user.role !== 'admin') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const bots = await getConfiguredBots();
    const statuses = await Promise.all(
      bots.map(async (bot) => {
        try {
          const res = await fetch(`https://api.telegram.org/bot${bot.token}/getWebhookInfo`);
          const data = await res.json();
          const url = data?.result?.url || '';
          const allowed = Array.isArray(data?.result?.allowed_updates) ? data.result.allowed_updates : [];
          const hasAllUpdates = allowed.includes('callback_query') && allowed.includes('message');
          return {
            key: bot.key,
            label: bot.label,
            connected: Boolean(url && url.includes('/api/telegram/webhook') && hasAllUpdates),
            url,
            lastError: data?.result?.last_error_message || null,
          };
        } catch (err) {
          return {
            key: bot.key,
            label: bot.label,
            connected: false,
            url: '',
            lastError: err.message,
          };
        }
      })
    );

    return NextResponse.json({ success: true, bots: statuses });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const user = await getAuthenticatedUser();
    if (!user || user.role !== 'admin') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const origin = getBaseOrigin(req);
    if (!origin.startsWith('https://')) {
      return NextResponse.json(
        {
          success: false,
          error: 'Telegram requires an HTTPS URL. Please click this button on your live Vercel site (https://...).',
        },
        { status: 400 }
      );
    }

    const bots = await getConfiguredBots();
    if (bots.length === 0) {
      return NextResponse.json(
        { success: false, error: 'No Telegram bot tokens configured.' },
        { status: 400 }
      );
    }

    const secretToken = process.env.TELEGRAM_WEBHOOK_SECRET || undefined;

    const results = await Promise.all(
      bots.map(async (bot) => {
        const webhookUrl = `${origin}/api/telegram/webhook?bot=${bot.key}`;
        try {
          const res = await fetch(`https://api.telegram.org/bot${bot.token}/setWebhook`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url: webhookUrl,
              allowed_updates: ['callback_query', 'message'],
              ...(secretToken ? { secret_token: secretToken } : {}),
            }),
          });
          const data = await res.json();
          return {
            key: bot.key,
            label: bot.label,
            ok: Boolean(data?.ok),
            description: data?.description || '',
            webhookUrl,
          };
        } catch (err) {
          return {
            key: bot.key,
            label: bot.label,
            ok: false,
            description: err.message,
            webhookUrl,
          };
        }
      })
    );

    const anySuccess = results.some((r) => r.ok);
    return NextResponse.json({
      success: anySuccess,
      message: anySuccess
        ? 'Telegram 1-Click Approve webhook connected!'
        : 'Could not connect Telegram webhook.',
      results,
    });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
