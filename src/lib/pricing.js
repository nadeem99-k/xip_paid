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
