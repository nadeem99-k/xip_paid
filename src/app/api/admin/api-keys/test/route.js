import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from "@/lib/auth-helpers";
import { supabase } from "@/lib/supabase";

const AGNES_BASE_URL = (process.env.AGNES_BASE_URL || 'https://apihub.agnes-ai.com/v1').replace(/\/$/, '');

// POST - Test an API key to see if it works
export async function POST(request) {
    try {
        const user = await getAuthenticatedUser();
        if (!user || user.role !== 'admin') {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();
        const provider = body.provider;
        const api_key = typeof body.api_key === 'string' ? body.api_key.trim() : '';

        if (!provider || !api_key) {
            return NextResponse.json({
                success: false,
                error: 'Missing required fields: provider, api_key'
            }, { status: 400 });
        }

        let testResult = { success: false, status: 'error', message: '' };

        if (provider === 'agnes') {
            try {
                // Step 1: Verify token against /v1/models
                const modelsRes = await fetch(`${AGNES_BASE_URL}/models`, {
                    method: 'GET',
                    headers: {
                        'accept': 'application/json',
                        'Authorization': `Bearer ${api_key}`
                    }
                });

                if (modelsRes.status === 401) {
                    testResult = {
                        success: false,
                        status: 'invalid',
                        message: 'API key is invalid (401 Unauthorized)'
                    };
                } else if (modelsRes.status === 403) {
                    testResult = {
                        success: false,
                        status: 'invalid',
                        message: 'Agnes AI account is suspended or forbidden (403 Forbidden)'
                    };
                } else if (modelsRes.status === 429) {
                    const retryAfter = modelsRes.headers.get('retry-after');
                    testResult = {
                        success: false,
                        status: 'rate_limited',
                        message: `API key is rate limited (429)${retryAfter ? ` — wait ${retryAfter}s` : ''}`
                    };
                } else {
                    // Step 2: Probe /v1/images/generations without prompt to verify image endpoint & quota without generating
                    const probeRes = await fetch(`${AGNES_BASE_URL}/images/generations`, {
                        method: 'POST',
                        headers: {
                            'accept': 'application/json',
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${api_key}`
                        },
                        body: JSON.stringify({ model: 'agnes-image-2.5-flash' })
                    });

                    if (probeRes.status === 401) {
                        testResult = {
                            success: false,
                            status: 'invalid',
                            message: 'API key is invalid (401 Unauthorized)'
                        };
                    } else if (probeRes.status === 403) {
                        testResult = {
                            success: false,
                            status: 'invalid',
                            message: 'Agnes AI account is suspended or forbidden (403 Forbidden)'
                        };
                    } else if (probeRes.status === 429) {
                        const retryAfter = probeRes.headers.get('retry-after');
                        testResult = {
                            success: false,
                            status: 'rate_limited',
                            message: `API key is valid but rate limited (429)${retryAfter ? ` — wait ${retryAfter}s before generating` : ''}`
                        };
                    } else {
                        const errText = probeRes.ok ? '' : await probeRes.text();
                        const lower = errText.toLowerCase();

                        if (probeRes.status === 402 || lower.includes('insufficient') || lower.includes('quota') || lower.includes('balance') || lower.includes('credit')) {
                            testResult = {
                                success: false,
                                status: 'invalid',
                                message: 'API key has insufficient balance/quota'
                            };
                        } else if (probeRes.ok || probeRes.status === 400 || probeRes.status === 422) {
                            // 400 ("prompt is required") confirms auth, quota, and image endpoint access
                            testResult = {
                                success: true,
                                status: 'active',
                                message: 'Agnes AI API key is active and ready'
                            };
                        } else {
                            testResult = {
                                success: false,
                                status: 'error',
                                message: `Agnes AI returned status ${probeRes.status}`
                            };
                        }
                    }
                }
            } catch (error) {
                testResult = {
                    success: false,
                    status: 'error',
                    message: `Test failed: ${error.message}`
                };
            }
        } else if (provider === 'gradio') {
            if (api_key.startsWith('hf_')) {
                try {
                    const hfRes = await fetch('https://huggingface.co/api/whoami-v2', {
                        method: 'GET',
                        headers: { 'Authorization': `Bearer ${api_key}` }
                    });
                    if (hfRes.ok) {
                        const hfData = await hfRes.json();
                        testResult = {
                            success: true,
                            status: 'active',
                            message: `Hugging Face token active (${hfData.name || 'verified'})`
                        };
                    } else if (hfRes.status === 401 || hfRes.status === 403) {
                        testResult = {
                            success: false,
                            status: 'invalid',
                            message: `Hugging Face token invalid (${hfRes.status})`
                        };
                    } else {
                        testResult = {
                            success: false,
                            status: 'error',
                            message: `Hugging Face returned status ${hfRes.status}`
                        };
                    }
                } catch (error) {
                    testResult = {
                        success: false,
                        status: 'error',
                        message: `Test failed: ${error.message}`
                    };
                }
            } else {
                testResult = {
                    success: true,
                    status: 'active',
                    message: 'Gradio spaces are publicly accessible (or enter hf_... token)'
                };
            }
        } else {
            return NextResponse.json({
                success: false,
                error: `Unknown provider: ${provider}`
            }, { status: 400 });
        }

        // Sync status to database if result is definitive (active, invalid, rate_limited)
        console.log(`Test result for key ${api_key.slice(-8)}: ${testResult.status} (Success: ${testResult.success})`);

        if (['active', 'invalid', 'rate_limited'].includes(testResult.status)) {
            try {
                const { data, error } = await supabase
                    .from('api_keys')
                    .update({
                        status: testResult.status,
                        updated_at: new Date().toISOString()
                    })
                    .eq('api_key', api_key.trim())
                    .select();

                if (error) {
                    console.error('Database update error:', error);
                } else if (!data || data.length === 0) {
                    console.warn(`No record found in DB for api_key: ...${api_key.slice(-8)}`);
                } else {
                    console.log(`Successfully updated status to ${testResult.status} for key ...${api_key.slice(-8)}`);
                }
            } catch (dbError) {
                console.error('Failed to sync API key status to DB:', dbError);
            }
        }

        return NextResponse.json(testResult);

    } catch (error) {
        if (error?.code === 'ECONNRESET' || error?.message === 'aborted') {
            return NextResponse.json({ success: false, error: 'Request aborted' }, { status: 499 });
        }
        console.error('Error in POST /api/admin/api-keys/test:', error);
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
}
