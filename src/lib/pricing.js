export const DEFAULT_COIN_PACKS = [
    {
        id: '3_coins',
        name: 'Starter Pack',
        coins: 3,
        price: 50,
        originalPrice: null,
        icon: '🪙',
        description: 'Perfect for a quick test.',
        features: ['3 Coins (No Daily Limit)', 'High Quality 8K Photos', 'Fast Processing', 'Permanent Access']
    },
    {
        id: '9_coins',
        name: 'Pro Pack',
        coins: 9,
        price: 160,
        originalPrice: 240,
        icon: '💎',
        description: 'Most popular for regular users.',
        features: ['9 Premium Coins (No Limit)', 'Advanced AI Access', 'Faster Generation', 'Multi-Device Support']
    },
    {
        id: '25_coins',
        name: 'Elite Pack',
        coins: 25,
        price: 400,
        originalPrice: 560,
        icon: '🚀',
        description: 'Best value for power users.',
        features: ['25 Elite Coins (No Limit)', 'Priority AI Access', 'Ultra-Fast Generation', 'Lifetime History']
    },
    {
        id: '100_coins',
        name: 'Master Pack',
        coins: 100,
        price: 800,
        originalPrice: 1280,
        icon: '👑',
        description: 'Ultimate power for professionals.',
        features: ['100 Ultra Coins (No Limit)', 'Unlimited Speed', 'Priority Support', 'Lifetime History']
    },
];

export const PRO_MAX_PLAN = {
    id: 'pro_max',
    name: 'Pro Max',
    packageLabel: 'Pro Max (1 Month Unlimited)',
    durationDays: 30,
    coins: null,
    price: 3999,
    originalPrice: 7999,
    icon: '👑',
    badge: '3-DAY LIMITED OFFER',
    headline: '1 Month Unlimited Images',
    description:
        'Stop counting coins and unlock 30 full days of unlimited AI photo creations! Generate across every studio mode — Face Swap, HD Color & Clear, Mask Eraser, and all Pro tools — with zero coin deductions, priority ultra-fast servers, and VIP access worth over Rs 8,000+.',
    features: [
        'Unlimited AI Images for 30 Full Days',
        'Zero Coins Deducted Per Photo',
        'All Studio Modes & Face Swap Unlocked',
        'Priority Ultra-Fast Processing Servers',
        'Save 50% — Limited 3-Day Launch Deal',
    ],
};

export const DEFAULT_PRO_MAX_OFFER = {
    enabled: true,
    endsAt: '2026-12-20T23:59:59+05:00',
};

// Internal backend fair-use safeguard (not displayed on plan cards)
export const PRO_MAX_24H_LIMIT = 20;

export const DEFAULT_PRICING_CONFIG = Object.fromEntries(
    DEFAULT_COIN_PACKS.map((pack) => [
        pack.id,
        { price: pack.price, originalPrice: pack.originalPrice || 0 }
    ])
);

export const DEFAULT_PAYMENT_METHODS = {
    easypaisa: '03422168420',
    jazzcash: '',
    account_name: 'Rashed Ali',
    support_number: ''
};

export function isProMaxPackageName(pkg) {
    if (!pkg) return false;
    const normalized = String(pkg).toLowerCase().trim();
    return normalized === 'pro_max' || normalized.includes('pro max');
}

export function mergeProMaxWithSettings(pricingSetting) {
    if (!pricingSetting || typeof pricingSetting !== 'object') {
        return PRO_MAX_PLAN;
    }
    const override = pricingSetting.pro_max;
    if (override == null) return PRO_MAX_PLAN;

    let nextPrice = PRO_MAX_PLAN.price;
    let nextOriginal = PRO_MAX_PLAN.originalPrice;

    if (typeof override === 'number' && override > 0) {
        nextPrice = override;
    } else if (typeof override === 'object') {
        const parsedPrice = Number(override.price);
        if (Number.isFinite(parsedPrice) && parsedPrice > 0) {
            nextPrice = parsedPrice;
        }
        if ('originalPrice' in override) {
            const parsedOrig = Number(override.originalPrice);
            nextOriginal = Number.isFinite(parsedOrig) && parsedOrig > nextPrice ? parsedOrig : null;
        }
    }

    if (nextOriginal && nextOriginal <= nextPrice) {
        nextOriginal = null;
    }

    return {
        ...PRO_MAX_PLAN,
        price: nextPrice,
        originalPrice: nextOriginal,
    };
}

/**
 * Merges admin-configured `system_settings.pricing` onto DEFAULT_COIN_PACKS.
 * Supports `{ price, originalPrice }` objects or plain numeric values per pack id.
 */
export function mergeCoinPacksWithSettings(pricingSetting) {
    if (!pricingSetting || typeof pricingSetting !== 'object') {
        return DEFAULT_COIN_PACKS;
    }

    return DEFAULT_COIN_PACKS.map((pack) => {
        const override = pricingSetting[pack.id];
        if (override == null) return pack;

        let nextPrice = pack.price;
        let nextOriginal = pack.originalPrice;

        if (typeof override === 'number' && override > 0) {
            nextPrice = override;
        } else if (typeof override === 'object') {
            const parsedPrice = Number(override.price);
            if (Number.isFinite(parsedPrice) && parsedPrice > 0) {
                nextPrice = parsedPrice;
            }
            if ('originalPrice' in override) {
                const parsedOrig = Number(override.originalPrice);
                nextOriginal = Number.isFinite(parsedOrig) && parsedOrig > nextPrice ? parsedOrig : null;
            }
        }

        if (nextOriginal && nextOriginal <= nextPrice) {
            nextOriginal = null;
        }

        return {
            ...pack,
            price: nextPrice,
            originalPrice: nextOriginal
        };
    });
}

/**
 * Merges `system_settings.payment_methods` without reviving hardcoded fallback numbers
 * once an admin has explicitly saved a custom configuration.
 */
export function mergePaymentMethodsWithSettings(paymentSetting) {
    if (!paymentSetting || typeof paymentSetting !== 'object') {
        return { ...DEFAULT_PAYMENT_METHODS };
    }

    return {
        easypaisa: String(paymentSetting.easypaisa ?? '').trim(),
        jazzcash: String(paymentSetting.jazzcash ?? '').trim(),
        account_name: String(paymentSetting.account_name ?? '').trim(),
        support_number: String(paymentSetting.support_number ?? '').trim(),
    };
}
