import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from "@/lib/auth-helpers";
import { supabase } from "@/lib/supabase";

const AGNES_BASE_URL = (process.env.AGNES_BASE_URL || 'https://apihub.agnes-ai.com/v1').replace(/\/$/, '');
const FALLBACK_COST_PER_IMAGE = 0.035;

export async function GET() {
    try {
        const user = await getAuthenticatedUser();
        if (!user || user.role !== 'admin') {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }

        const { data: settings } = await supabase
            .from('system_settings')
            .select('value')
            .eq('key', 'agnes_cost_per_image')
            .maybeSingle();

        const costPerImage = settings ? parseFloat(settings.value) : FALLBACK_COST_PER_IMAGE;

        const { data: keys, error: keysError } = await supabase
            .from('api_keys')
            .select('id, api_key, provider')
            .eq('provider', 'agnes')
            .eq('is_enabled', true);

        if (keysError) {
            console.error('Error fetching API keys:', keysError);
            return NextResponse.json({ success: false, error: 'Failed to fetch API keys' }, { status: 500 });
        }

        const balancePromises = (keys || []).map(async (key) => {
            try {
                const headers = {
                    'accept': 'application/json',
                    'Authorization': `Bearer ${key.api_key}`
                };

                const [subRes, usageRes] = await Promise.all([
                    fetch(`${AGNES_BASE_URL}/dashboard/billing/subscription`, { method: 'GET', headers }),
                    fetch(`${AGNES_BASE_URL}/dashboard/billing/usage`, { method: 'GET', headers })
                ]);

                if (!subRes.ok) {
                    return {
                        id: key.id,
                        error: `Status ${subRes.status}`,
                        success: false
                    };
                }

                const subData = await subRes.json();
                const usageData = usageRes.ok ? await usageRes.json() : {};
                const hardLimit = Number(subData.hard_limit_usd ?? subData.soft_limit_usd);
                const totalUsageUsd = Number(usageData.total_usage || 0) / 100;

                if (!Number.isFinite(hardLimit) || hardLimit >= 1000000) {
                    return {
                        id: key.id,
                        balance: null,
                        unlimited: true,
                        images_left: null,
                        success: true
                    };
                }

                const remaining = Math.max(0, hardLimit - totalUsageUsd);
                return {
                    id: key.id,
                    balance: remaining,
                    unlimited: false,
                    images_left: costPerImage > 0 ? Math.floor(remaining / costPerImage) : 0,
                    success: true
                };
            } catch (error) {
                return {
                    id: key.id,
                    error: error.message,
                    success: false
                };
            }
        });

        const balances = await Promise.all(balancePromises);

        return NextResponse.json({
            success: true,
            balances,
            cost_per_image: costPerImage
        });

    } catch (error) {
        console.error('Error in GET /api/admin/api-keys/balance:', error);
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
}
