import { supabase as adminDb } from '@/lib/supabase';
import { sendPushToAll, sendPushToUser } from '@/lib/push';

function generateGiftCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `XIP-${suffix}`;
}

export function getHelpText() {
  return [
    '🤖 XIP AI Telegram Admin Commands:',
    '',
    '1) /user <email>',
    '   User coins, package, referrals & quick buttons (+10/-10/Ban)',
    '',
    '2) /addcoins <email> <amount>',
    '   Example: /addcoins ali@gmail.com 20 (or -5 to deduct)',
    '',
    '3) /gift <coins> [CODE]',
    '   Example: /gift 15  or  /gift 15 EID15',
    '',
    '4) /promo <CODE> <discount%> [max_uses]',
    '   Example: /promo SALE30 30  or  /promo EID50 50 100',
    '',
    '5) /push <Title> | <Message>',
    '   Send push alert to ALL mobile app users',
    '   Or 1 user: /push ali@gmail.com | Title | Message',
  ].join('\n');
}

export function buildUserKeyboard(targetUser) {
  const isBanned = targetUser.package === 'banned';
  return {
    inline_keyboard: [
      [
        { text: '➕ 10 Coins', callback_data: `user_coins:${targetUser.id}:10` },
        { text: '➖ 10 Coins', callback_data: `user_coins:${targetUser.id}:-10` },
      ],
      [
        isBanned
          ? { text: '✅ Unban User', callback_data: `user_unban:${targetUser.id}` }
          : { text: '🚫 Ban User', callback_data: `user_ban:${targetUser.id}` },
      ],
    ],
  };
}

export async function formatUserSummary(targetUser) {
  const [{ data: payments }, { count: genCount }] = await Promise.all([
    adminDb
      .from('payments')
      .select('amount, status')
      .eq('user_id', targetUser.id),
    adminDb
      .from('generations')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', targetUser.id),
  ]);

  const approved = (payments || []).filter((p) => p.status === 'approved');
  const pending = (payments || []).filter((p) => p.status === 'pending');
  const totalSpent = approved.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  return [
    '👤 USER DETAILS',
    '',
    `📧 Email: ${targetUser.email}`,
    `🆔 ID: ${targetUser.id}`,
    `🪙 Coins: ${targetUser.coins || 0}`,
    `📦 Package: ${targetUser.package || 'free'}`,
    `🛡️ Role: ${targetUser.role || 'user'}`,
    `🤝 Referrals: ${targetUser.referral_count || 0}`,
    `🎨 Generations: ${genCount || 0}`,
    `💳 Approved Payments: ${approved.length} (PKR ${totalSpent})`,
    `⏳ Pending Payments: ${pending.length}`,
    `🌐 IP: ${targetUser.ip_address || 'N/A'}`,
  ].join('\n');
}

export async function findUserByEmail(email) {
  const { data } = await adminDb
    .from('users')
    .select('*')
    .ilike('email', email.trim())
    .maybeSingle();
  return data || null;
}

export async function adjustUserCoins(userId, delta) {
  const { data: targetUser, error: fetchErr } = await adminDb
    .from('users')
    .select('*')
    .eq('id', userId)
    .single();

  if (fetchErr || !targetUser) {
    return { ok: false, error: 'User not found.' };
  }

  const newBalance = Math.max(0, (targetUser.coins || 0) + delta);
  const { data: updated, error: updateErr } = await adminDb
    .from('users')
    .update({ coins: newBalance })
    .eq('id', targetUser.id)
    .select('*')
    .single();

  if (updateErr) {
    return { ok: false, error: updateErr.message };
  }

  if (delta > 0) {
    await sendPushToUser(targetUser.id, {
      title: '🪙 Coins Added!',
      body: `${delta} coins were added to your XIP AI account. New balance: ${newBalance} coins.`,
      url: '/dashboard',
      tag: `coins-${targetUser.id}`,
    });
  }

  return { ok: true, user: updated || { ...targetUser, coins: newBalance }, newBalance };
}

export async function setUserStatus(userId, mode) {
  const { data: targetUser, error: fetchErr } = await adminDb
    .from('users')
    .select('*')
    .eq('id', userId)
    .single();

  if (fetchErr || !targetUser) {
    return { ok: false, error: 'User not found.' };
  }

  const updates =
    mode === 'ban'
      ? { package: 'banned' }
      : mode === 'allow'
        ? { package: 'free', coins: targetUser.coins > 0 ? targetUser.coins : 1 }
        : { package: 'free' };

  const { data: updated, error: updateErr } = await adminDb
    .from('users')
    .update(updates)
    .eq('id', targetUser.id)
    .select('*')
    .single();

  if (updateErr) {
    return { ok: false, error: updateErr.message };
  }

  if (mode === 'allow') {
    try {
      const { data: wlRow } = await adminDb
        .from('system_settings')
        .select('value')
        .eq('key', 'security_whitelist')
        .maybeSingle();

      const existing = Array.isArray(wlRow?.value) ? wlRow.value : [];
      const entries = new Set(existing);
      if (targetUser.email) entries.add(targetUser.email);
      if (targetUser.ip_address) entries.add(targetUser.ip_address);

      await adminDb.from('system_settings').upsert(
        {
          key: 'security_whitelist',
          value: Array.from(entries),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      );
    } catch (wlErr) {
      console.warn('[Telegram Allow] Could not update security_whitelist:', wlErr?.message);
    }
  }

  return { ok: true, user: updated || { ...targetUser, ...updates } };
}

export async function handleTelegramCommand(rawText) {
  const text = (rawText || '').trim();
  if (!text.startsWith('/')) return null;

  const [rawCmd, ...restParts] = text.split(/\s+/);
  const cmd = rawCmd.split('@')[0].toLowerCase();
  const restText = text.slice(rawCmd.length).trim();

  if (cmd === '/start' || cmd === '/help') {
    return { text: getHelpText() };
  }

  if (cmd === '/user') {
    const email = restParts[0];
    if (!email) {
      return { text: 'Usage: /user email@gmail.com' };
    }
    const targetUser = await findUserByEmail(email);
    if (!targetUser) {
      return { text: `❌ User "${email}" not found.` };
    }
    const summary = await formatUserSummary(targetUser);
    return { text: summary, replyMarkup: buildUserKeyboard(targetUser) };
  }

  if (cmd === '/addcoins') {
    const email = restParts[0];
    const amount = parseInt(restParts[1], 10);
    if (!email || !Number.isFinite(amount) || amount === 0) {
      return { text: 'Usage: /addcoins email@gmail.com 20' };
    }
    const targetUser = await findUserByEmail(email);
    if (!targetUser) {
      return { text: `❌ User "${email}" not found.` };
    }
    const res = await adjustUserCoins(targetUser.id, amount);
    if (!res.ok) {
      return { text: `❌ Failed: ${res.error}` };
    }
    return {
      text: `✅ ${targetUser.email}\n${amount > 0 ? `+${amount}` : amount} coins updated.\n🪙 New Balance: ${res.newBalance} coins`,
    };
  }

  if (cmd === '/gift') {
    const coins = parseInt(restParts[0], 10);
    if (!Number.isFinite(coins) || coins <= 0) {
      return { text: 'Usage: /gift <coins> [CODE]\nExample: /gift 15' };
    }
    const code = (restParts[1] || generateGiftCode()).trim().toUpperCase();
    const { error } = await adminDb.from('gift_codes').insert([
      {
        code,
        coins,
        is_used: false,
        created_at: new Date().toISOString(),
      },
    ]);
    if (error) {
      return { text: `❌ Could not create gift code: ${error.message}` };
    }
    return {
      text: `🎁 Gift Code Created!\n\nCode: ${code}\nCoins: ${coins}\nStatus: Unused (ready to share)`,
    };
  }

  if (cmd === '/promo') {
    const code = restParts[0]?.trim().toUpperCase();
    const discount = parseInt(restParts[1], 10);
    const maxUses = restParts[2] ? parseInt(restParts[2], 10) : null;

    if (!code || !Number.isFinite(discount) || discount < 1 || discount > 100) {
      return { text: 'Usage: /promo <CODE> <discount%> [max_uses]\nExample: /promo SALE30 30' };
    }

    const { error } = await adminDb.from('promo_codes').insert([
      {
        code,
        discount_percent: discount,
        is_active: true,
        usage_count: 0,
        max_uses: Number.isFinite(maxUses) && maxUses > 0 ? maxUses : null,
        created_at: new Date().toISOString(),
      },
    ]);

    if (error) {
      return { text: `❌ Could not create promo code: ${error.message}` };
    }
    return {
      text: `🏷️ Promo Code Created!\n\nCode: ${code}\nDiscount: ${discount}%\nMax Uses: ${maxUses || 'Unlimited'}`,
    };
  }

  if (cmd === '/push') {
    const parts = restText.split('|').map((s) => s.trim()).filter(Boolean);
    if (parts.length < 2) {
      return {
        text: 'Usage:\nAll users: /push Title | Message\n1 user: /push user@gmail.com | Title | Message',
      };
    }

    if (parts.length >= 3 && parts[0].includes('@')) {
      const [email, title, ...msgParts] = parts;
      const body = msgParts.join(' | ');
      const targetUser = await findUserByEmail(email);
      if (!targetUser) {
        return { text: `❌ User "${email}" not found.` };
      }
      const res = await sendPushToUser(targetUser.id, {
        title,
        body,
        url: '/dashboard',
        tag: `tg-direct-${targetUser.id}-${Date.now()}`,
      });
      if (!res.total) {
        return { text: `⚠️ ${targetUser.email} has not enabled push notifications yet.` };
      }
      return { text: `✅ Push sent to ${res.sent} device(s) for ${targetUser.email}.` };
    }

    const [title, ...msgParts] = parts;
    const body = msgParts.join(' | ');
    const res = await sendPushToAll({
      title,
      body,
      url: '/dashboard',
      tag: `tg-broadcast-${Date.now()}`,
    });
    return {
      text: `🚀 Broadcast Push Sent!\nDelivered: ${res.sent || 0} / ${res.total || 0} device(s).`,
    };
  }

  return { text: `Unknown command. Send /help to see available commands.` };
}
