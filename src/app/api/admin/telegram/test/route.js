import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth-helpers';
import { getAdminTelegramConfig } from '@/lib/telegram';

const PROXY_API = 'https://telegram-dacoumennt-api.vercel.app/api/proxy';
const TRANSPARENT_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

export async function POST(req) {
  try {
    const user = await getAuthenticatedUser();
    if (!user || user.role !== 'admin') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const savedCfg = await getAdminTelegramConfig();
    const botToken = (body?.bot_token ?? savedCfg?.bot_token ?? '').trim();
    const chatId = (body?.chat_id ?? savedCfg?.chat_id ?? '').trim();

    if (!botToken || !chatId) {
      return NextResponse.json(
        { success: false, error: 'Bot Token and Chat ID are required to send a test message.' },
        { status: 400 }
      );
    }

    const testText = '✅ XIP AI Test Message — Telegram bot & chat ID are connected!';

    try {
      const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: testText }),
        signal: AbortSignal.timeout(5000),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok) {
        return NextResponse.json({ success: true, message: 'Test message sent to Telegram!' });
      }
      if (data?.description) {
        return NextResponse.json({ success: false, error: data.description }, { status: 400 });
      }
    } catch (directErr) {
      console.warn('[Telegram Test] Direct sendMessage failed, trying proxy:', directErr?.message);
    }

    const formData = new FormData();
    formData.append('token', botToken);
    formData.append('chatid', chatId);
    formData.append('caption', testText);
    formData.append('picture', new Blob([TRANSPARENT_PIXEL_PNG], { type: 'image/png' }), 'test.png');

    const proxyRes = await fetch(PROXY_API, { method: 'POST', body: formData });
    if (!proxyRes.ok) {
      const errText = await proxyRes.text().catch(() => 'Proxy request failed');
      let errMsg = errText;
      try {
        const parsed = JSON.parse(errText);
        if (parsed?.description) errMsg = parsed.description;
      } catch {
        // ignore
      }
      return NextResponse.json({ success: false, error: errMsg }, { status: 400 });
    }

    return NextResponse.json({ success: true, message: 'Test message sent to Telegram!' });
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
