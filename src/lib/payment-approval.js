import { supabase as adminDb } from '@/lib/supabase';
import { sendPushToUser } from '@/lib/push';
import { isProMaxPackageName } from '@/lib/pricing';
import { activateUserProMax } from '@/lib/pro-max';

/**
 * Processes an admin payment approval or rejection atomically/idempotently
 * and notifies the user via Web Push.
 */
export async function processPaymentDecision(paymentId, action) {
  if (!paymentId || (action !== 'approve' && action !== 'reject')) {
    return { ok: false, status: 400, error: 'Invalid paymentId or action' };
  }

  const { data: payment, error: fetchError } = await adminDb
    .from('payments')
    .select('*')
    .eq('id', paymentId)
    .single();

  if (fetchError || !payment) {
    return { ok: false, status: 404, error: 'Payment not found' };
  }

  if (payment.status === 'approved' || payment.status === 'rejected') {
    return {
      ok: false,
      status: 409,
      alreadyProcessed: true,
      currentStatus: payment.status,
      payment,
      error: `Payment already ${payment.status}.`,
    };
  }

  if (action === 'approve') {
    const { data: updatedPayment, error: paymentUpdateError } = await adminDb
      .from('payments')
      .update({ status: 'approved' })
      .eq('id', paymentId)
      .eq('status', 'pending')
      .select('*')
      .maybeSingle();

    if (paymentUpdateError) throw paymentUpdateError;
    if (!updatedPayment) {
      return {
        ok: false,
        status: 409,
        alreadyProcessed: true,
        error: 'Payment was already processed.',
      };
    }

    const isProMax = isProMaxPackageName(payment.package);
    const updateData = { package: isProMax ? 'Pro Max' : payment.package };
    let coinsAdded = 0;
    let newBalance = null;
    let proMaxExpiresAt = null;

    if (isProMax) {
      const activated = await activateUserProMax(payment.user_id, payment.id, 30);
      proMaxExpiresAt = activated?.expiresAt || null;
    } else {
      if (payment.package && payment.package.toLowerCase().includes('coin')) {
        const match = payment.package.match(/(\d+)/);
        coinsAdded = match ? parseInt(match[0], 10) : 0;

        if (coinsAdded > 0) {
          const { data: targetUser } = await adminDb
            .from('users')
            .select('coins')
            .eq('id', payment.user_id)
            .single();

          newBalance = (targetUser?.coins || 0) + coinsAdded;
          updateData.coins = newBalance;
        }
      }

      const { error: userUpdateError } = await adminDb
        .from('users')
        .update(updateData)
        .eq('id', payment.user_id);

      if (userUpdateError) throw userUpdateError;
    }

    const pushResult = await sendPushToUser(payment.user_id, {
      title: '✅ Payment Approved!',
      body: isProMax
        ? `Your Pro Max (1 Month Unlimited) plan is now active for 30 days!`
        : `Your ${payment.package || 'Coin Pack'} payment (PKR ${payment.amount}) has been approved. Credits are now in your account!`,
      url: '/dashboard',
      tag: `payment-${payment.id}`,
    });

    return {
      ok: true,
      status: 200,
      action: 'approved',
      payment: updatedPayment,
      coinsAdded,
      newBalance,
      proMaxExpiresAt,
      push: pushResult,
      message: isProMax
        ? 'Payment approved and Pro Max (1 Month Unlimited) unlocked.'
        : 'Payment approved and package unlocked.',
    };
  }

  const { data: rejectedPayment, error: rejectError } = await adminDb
    .from('payments')
    .update({ status: 'rejected' })
    .eq('id', paymentId)
    .eq('status', 'pending')
    .select('*')
    .maybeSingle();

  if (rejectError) throw rejectError;
  if (!rejectedPayment) {
    return {
      ok: false,
      status: 409,
      alreadyProcessed: true,
      error: 'Payment was already processed.',
    };
  }

  const pushResult = await sendPushToUser(payment.user_id, {
    title: '❌ Payment Rejected',
    body: `Your ${payment.package || 'payment'} verification could not be approved. Please check details or contact support.`,
    url: '/pricing',
    tag: `payment-${payment.id}`,
  });

  return {
    ok: true,
    status: 200,
    action: 'rejected',
    payment: rejectedPayment,
    push: pushResult,
    message: 'Payment rejected.',
  };
}
