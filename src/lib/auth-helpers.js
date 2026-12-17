import { createClient } from "@/lib/supabase/server";
import { supabase as adminDb } from "@/lib/supabase";
import { sendAuthNotification, sendDuplicateAccountAlert } from "@/lib/telegram";
import { getUserProMaxStatus } from "@/lib/pro-max";

const ADMIN_EMAILS = ['nadeemalikalhoro310@gmail.com'];

function isAdminEmail(email) {
    return Boolean(email && ADMIN_EMAILS.includes(email.toLowerCase()));
}

function isPlaceholderEmail(email) {
    return !email || email.endsWith('@placeholder.local');
}

async function generateUniqueReferralCode() {
    let code;
    for (let attempts = 0; attempts < 5; attempts++) {
        code = Math.random().toString(36).substring(2, 8).toUpperCase();
        const { count } = await adminDb
            .from("users")
            .select('*', { count: 'exact', head: true })
            .eq('referral_code', code);
        if (count === 0) return code;
    }
    return code;
}

async function findUserByEmailOrId(table, authUser) {
    if (authUser.email) {
        const resByEmail = await adminDb
            .from(table)
            .select("*")
            .eq("email", authUser.email)
            .maybeSingle();
        if (resByEmail.data || resByEmail.error) return resByEmail;
    }

    return await adminDb
        .from(table)
        .select("*")
        .eq("id", authUser.id)
        .maybeSingle();
}

async function syncUserFields(dbUser, targetTable, authUser, ipAddress) {
    const updates = {};
    const displayName = authUser.user_metadata?.full_name || authUser.user_metadata?.name || "";

    if (targetTable === "users" && isPlaceholderEmail(dbUser.email) && authUser.email) {
        updates.email = authUser.email;
        if (!dbUser.name) updates.name = displayName || authUser.email.split('@')[0];
        if (!dbUser.full_name && displayName) updates.full_name = displayName;
        if (!dbUser.package || dbUser.package === 'none') updates.package = 'free';
    }

    if (targetTable === "users" && isAdminEmail(authUser.email) && dbUser.role !== 'admin') {
        updates.role = 'admin';
    }

    if (!dbUser.referral_code) {
        updates.referral_code = await generateUniqueReferralCode();
    }

    if (ipAddress && ipAddress !== 'unknown' && dbUser.ip_address !== ipAddress) {
        updates.ip_address = ipAddress;
    }

    if (Object.keys(updates).length === 0) return dbUser;

    const { data: updatedUser, error: updateErr } = await adminDb
        .from(targetTable)
        .update(updates)
        .eq("id", dbUser.id)
        .select("*")
        .single();

    if (updateErr) {
        console.error(`[Auth Helpers] Failed to sync user fields in ${targetTable} for ${authUser.email}:`, updateErr.message);
        return { ...dbUser, ...updates };
    }

    return updatedUser || { ...dbUser, ...updates };
}

async function resolveClientIp(ipAddress) {
    if (ipAddress && ipAddress !== 'unknown') return ipAddress;
    try {
        const { headers } = await import('next/headers');
        const h = await headers();
        const forwarded = h.get('x-forwarded-for');
        const realIp = h.get('x-real-ip');
        const parsed = forwarded ? forwarded.split(',')[0].trim() : realIp;
        if (parsed) return parsed;
    } catch {
        // headers() unavailable outside request context
    }
    return ipAddress || null;
}

export async function getAuthenticatedUser(ipAddress = null, options = {}) {
    const { knownAuthUser = null, notifyLogin = false } = options || {};
    let authUser = knownAuthUser;
    if (!authUser) {
        const supabase = await createClient();
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user) return null;
        authUser = user;
    }

    const resolvedIp = await resolveClientIp(ipAddress);

    let targetTable = "users";
    let { data: dbUser, error } = await findUserByEmailOrId("users", authUser);

    // FALLBACK: Check old_users table
    if (!dbUser && !error) {
        console.log("[Auth Helpers] User not in 'users', checking 'old_users' for:", authUser.email);
        const { data: oldUser, error: oldError } = await findUserByEmailOrId("old_users", authUser);

        if (oldUser) {
            console.log("[Auth Helpers] Found user in 'old_users' table.");
            dbUser = oldUser;
            targetTable = "old_users";
        } else if (oldError) {
            console.warn("[Auth Helpers] Error checking 'old_users':", oldError.message);
        }
    }

    if (error) {
        console.error("[Auth Helpers] Database user fetch error:", error.message);
        // Fallback for admins if DB is totally down/failing
        if (isAdminEmail(authUser.email)) {
            console.log("[Auth Helpers] Emergency Admin fallback for:", authUser.email);
            return { ...authUser, role: 'admin', bypassDb: true };
        }
        return null;
    }

    if (dbUser) {
        const synced = await syncUserFields(dbUser, targetTable, authUser, resolvedIp);
        if (notifyLogin) {
            try {
                await sendAuthNotification(synced, 'LOGIN', resolvedIp || 'Unknown');
            } catch (e) {
                console.error("[Auth Helpers] Login telegram notification failed:", e);
            }
        }
        const proMaxStatus = await getUserProMaxStatus(synced);
        return {
            ...synced,
            package: proMaxStatus.expired ? 'free' : synced.package,
            isProMax: proMaxStatus.active,
            proMaxExpiresAt: proMaxStatus.expiresAt || null,
        };
    }

    if (!dbUser) {
        console.log("[Auth Helpers] No DB user found for:", authUser.email, "Creating new record...");

        const referralCode = await generateUniqueReferralCode();

        // ANTI-MULTI-ACCOUNT CHECK
        let isFlagged = false;
        let existingIpCount = 0;
        if (resolvedIp && resolvedIp !== 'unknown') {
            const { count } = await adminDb
                .from("users")
                .select('*', { count: 'exact', head: true })
                .eq('ip_address', resolvedIp);
            
            existingIpCount = count || 0;
            if (existingIpCount >= 2) {
                console.warn(`[Auth Helpers] IP ${resolvedIp} has ${existingIpCount} accounts. Flagging new account as BANNED.`);
                isFlagged = true;
            }
        }

        const newUserData = {
            id: authUser.id,
            email: authUser.email,
            name: authUser.user_metadata?.full_name || authUser.user_metadata?.name || authUser.email.split('@')[0],
            full_name: authUser.user_metadata?.full_name || authUser.user_metadata?.name || "",
            role: isAdminEmail(authUser.email) ? "admin" : "user",
            package: isFlagged ? "banned" : "free",
            coins: isFlagged ? 0 : 1, // 0 coins for banned users
            referral_code: referralCode,
            referral_count: 0,
            referral_rewarded_count: 0,
            password: "", // Satistfy NOT NULL constraint if present
            joined_whatsapp: false,
            ip_address: resolvedIp
        };

        console.log("[Auth Helpers] Attempting to insert new user:", newUserData.email);
        let { data: newUser, error: createError } = await adminDb
            .from("users")
            .insert([newUserData])
            .select("*")
            .single();

        if (createError && createError.message?.includes('ip_address')) {
            console.warn("[Auth Helpers] ip_address column missing, retrying without it...");
            const { ip_address, ...resilientUserData } = newUserData;
            const { data: retryNewUser, error: retryError } = await adminDb
                .from("users")
                .insert([resilientUserData])
                .select("*")
                .single();
            newUser = retryNewUser;
            createError = retryError;
        }

        if (createError) {
            console.error("[Auth Helpers] CRITICAL: Failed to create user record:", createError.message, createError.details);
            // One last attempt: Check if user was created by a trigger/race condition (by email or id)
            const { data: checkAgain } = await findUserByEmailOrId("users", authUser);
            if (checkAgain) {
                dbUser = await syncUserFields(checkAgain, "users", authUser, resolvedIp);
            } else {
                if (isAdminEmail(authUser.email)) return { ...authUser, role: 'admin', bypassDb: true };
                return null;
            }
        } else {
            console.log("[Auth Helpers] Successfully created user record for:", newUser.email);
            dbUser = newUser;
            try {
                await sendAuthNotification(newUser, 'SIGNUP', resolvedIp || 'Unknown');
            } catch (e) {
                console.error("[Auth Helpers] Signup telegram notification failed:", e);
            }
            if (isFlagged) {
                sendDuplicateAccountAlert({
                    userId: newUser.id,
                    email: newUser.email,
                    ipAddress: resolvedIp,
                    existingCount: existingIpCount,
                }).catch(() => {});
            }
        }

        // Process referral if code exists in cookies (OAuth flow)
        try {
            const { cookies } = await import('next/headers');
            const cookieStore = await cookies();
            const referralCode = cookieStore.get("referral_code")?.value;
            if (referralCode) {
                await processReferral(authUser.email, referralCode);
                // Refetch user to get updated referred_by
                const { data: updatedUser } = await adminDb
                    .from("users")
                    .select("*")
                    .eq("id", dbUser.id)
                    .single();
                if (updatedUser) dbUser = updatedUser;
            }
        } catch (cookieErr) {
            console.warn("[Auth Helpers] Could not process referral in OAuth signup:", cookieErr.message);
        }
    }

    const proMaxStatus = await getUserProMaxStatus(dbUser);
    return {
        ...dbUser,
        package: proMaxStatus.expired ? 'free' : dbUser.package,
        isProMax: proMaxStatus.active,
        proMaxExpiresAt: proMaxStatus.expiresAt || null,
    };
}

/**
 * Processes a referral by linking a new user to their referrer and rewarding the referrer.
 * Rewards: 6 coins immediately for each verified invited signup.
 */
export async function processReferral(newUserEmail, referralCode) {
    if (!referralCode || !newUserEmail) return;

    console.log(`[Referral] Processing referral for ${newUserEmail} with code: ${referralCode}`);

    try {
        // 1. Find the referrer (Check both tables)
        let { data: referrer, error: referrerError } = await adminDb
            .from("users")
            .select("id, referral_count, referral_rewarded_count, coins, email, ip_address")
            .eq("referral_code", referralCode)
            .maybeSingle();

        let referrerTable = "users";

        if (!referrer && !referrerError) {
            const { data: oldReferrer, error: oldReferrerError } = await adminDb
                .from("old_users")
                .select("id, referral_count, referral_rewarded_count, coins, email, ip_address")
                .eq("referral_code", referralCode)
                .maybeSingle();
            
            if (oldReferrer) {
                referrer = oldReferrer;
                referrerTable = "old_users";
            }
            referrerError = oldReferrerError;
        }

        if (referrerError || !referrer) {
            console.warn(`[Referral] Referrer not found for code: ${referralCode}`);
            return;
        }

        // Prevent self-referral
        if (referrer.email === newUserEmail) {
            console.warn(`[Referral] Self-referral attempt blocked for: ${newUserEmail}`);
            return;
        }

        // 2. Fetch the new user (Check both tables)
        let { data: newcomer, error: fetchNewUserError } = await adminDb
            .from("users")
            .select("id, referred_by, ip_address, package")
            .eq("email", newUserEmail)
            .maybeSingle();

        let newcomerTable = "users";

        if (!newcomer && !fetchNewUserError) {
            const { data: oldNewcomer, error: oldNewcomerError } = await adminDb
                .from("old_users")
                .select("id, referred_by, ip_address, package")
                .eq("email", newUserEmail)
                .maybeSingle();
            
            if (oldNewcomer) {
                newcomer = oldNewcomer;
                newcomerTable = "old_users";
            }
            fetchNewUserError = oldNewcomerError;
        }

        if (fetchNewUserError || !newcomer) {
            console.error(`[Referral] CRITICAL: New user ${newUserEmail} not found in DB. Data:`, newcomer, "Error:", fetchNewUserError?.message);
            return;
        }

        // Idempotency guard: never process/reward twice for the same newcomer
        if (newcomer.referred_by) {
            console.log(`[Referral] User ${newUserEmail} already linked to a referrer. Skipping.`);
            return;
        }

        // Do not reward if newcomer was flagged/banned as a multi-account
        if (newcomer.package === 'banned') {
            console.warn(`[Referral] New user ${newUserEmail} is banned/flagged. Linking without reward.`);
            await adminDb.from(newcomerTable).update({ referred_by: referrer.id }).eq("id", newcomer.id);
            return;
        }

        // 2.5 Multi-Account Check (IP based)
        let rewardBlocked = false;
        if (newcomer.ip_address) {
            const { data: whitelistData } = await adminDb
                .from("system_settings")
                .select("value")
                .eq("key", "security_whitelist")
                .maybeSingle();

            const whitelist = whitelistData?.value || [];
            const isWhitelisted = whitelist.includes(newUserEmail) || whitelist.includes(newcomer.ip_address);

            if (isWhitelisted) {
                console.log(`[Referral] User ${newUserEmail} or IP ${newcomer.ip_address} is WHITELISTED. Bypassing multi-account check.`);
            } else {
                if (referrer.ip_address && referrer.ip_address === newcomer.ip_address) {
                    console.warn(`[Referral] Blocked self-referral IP match for ${newUserEmail} (${newcomer.ip_address}).`);
                    return;
                }

                const { count: countUsers, error: ipCheckErrorUsers } = await adminDb
                    .from("users")
                    .select('*', { count: 'exact', head: true })
                    .eq('ip_address', newcomer.ip_address)
                    .neq('email', newUserEmail);

                const { count: countOldUsers, error: ipCheckErrorOld } = await adminDb
                    .from("old_users")
                    .select('*', { count: 'exact', head: true })
                    .eq('ip_address', newcomer.ip_address)
                    .neq('email', newUserEmail);

                const count = (countUsers || 0) + (countOldUsers || 0);

                if (ipCheckErrorUsers || ipCheckErrorOld) {
                    console.error(`[Referral] IP check error for ${newUserEmail}:`, ipCheckErrorUsers?.message || ipCheckErrorOld?.message);
                } else if (count > 0) {
                    console.warn(`[Referral] Potential multi-account detected for ${newUserEmail} (IP: ${newcomer.ip_address}). Referral reward blocked.`);
                    rewardBlocked = true;
                }
            }
        }

        console.log(`[Referral] Linking newcomer ${newcomer.id} to referrer ${referrer.email} (${referrer.id})`);

        const { error: updateNewUserError } = await adminDb
            .from(newcomerTable)
            .update({ referred_by: referrer.id })
            .eq("id", newcomer.id);

        if (updateNewUserError) {
            console.error(`[Referral] Failed to link ${newUserEmail} to referrer ${referrer.id}:`, updateNewUserError.message);
            return;
        }

        if (rewardBlocked) {
            return;
        }

        const REFERRAL_REWARD_COINS = 6;
        const { error: rewardErr } = await adminDb
            .from(referrerTable)
            .update({
                referral_count: (referrer.referral_count || 0) + 1,
                referral_rewarded_count: (referrer.referral_rewarded_count || 0) + 1,
                coins: (referrer.coins || 0) + REFERRAL_REWARD_COINS
            })
            .eq("id", referrer.id);

        if (rewardErr) {
            console.error(`[Referral] Failed to credit ${REFERRAL_REWARD_COINS} coins to referrer ${referrer.email}:`, rewardErr.message);
        } else {
            console.log(`[Referral] Credited ${REFERRAL_REWARD_COINS} coins to ${referrer.email} for signup of ${newUserEmail}.`);
        }
    } catch (err) {
        console.error("[Referral] Unexpected error in processReferral:", err);
    }
}
