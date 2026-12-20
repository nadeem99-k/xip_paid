'use client';

import { useUser } from '@/hooks/useUser';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import PaymentAccountsCard from '@/components/PaymentAccountsCard';
import { isPushSupported, subscribeToPushNotifications } from '@/lib/pwa-client';
import {
    DEFAULT_COIN_PACKS,
    DEFAULT_PAYMENT_METHODS,
    DEFAULT_PRO_MAX_OFFER,
    PRO_MAX_PLAN,
    mergeCoinPacksWithSettings,
    mergePaymentMethodsWithSettings,
    mergeProMaxWithSettings
} from '@/lib/pricing';

export default function PricingPage() {
    const { user } = useUser();
    const [selectedPackage, setSelectedPackage] = useState(null);
    const [paymentProof, setPaymentProof] = useState(null);
    const [isUploading, setIsUploading] = useState(false);
    const [paymentMessage, setPaymentMessage] = useState({ type: null, text: null });
    const [copiedField, setCopiedField] = useState(null);
    const [pushBannerState, setPushBannerState] = useState('idle'); // 'idle' | 'enabled' | 'denied'

    // Promo Code State
    const [hasActivePromo, setHasActivePromo] = useState(false);
    const [promoInput, setPromoInput] = useState('');
    const [promoStatus, setPromoStatus] = useState(null); // null | 'checking' | 'valid' | 'invalid'
    const [promoData, setPromoData] = useState(null); // { code, discount_percent }
    const [promoError, setPromoError] = useState('');

    const [coinPacks, setCoinPacks] = useState(DEFAULT_COIN_PACKS);
    const [proMaxPlan, setProMaxPlan] = useState(PRO_MAX_PLAN);
    const [paymentInfo, setPaymentInfo] = useState(DEFAULT_PAYMENT_METHODS);
    const [paymentMethod, setPaymentMethod] = useState('easypaisa');
    const [flashSaleEndMs, setFlashSaleEndMs] = useState(null);
    const [proMaxOfferEndMs, setProMaxOfferEndMs] = useState(Date.parse(DEFAULT_PRO_MAX_OFFER.endsAt));
    const [serverOffsetMs, setServerOffsetMs] = useState(0);
    const [timeLeft, setTimeLeft] = useState(null);
    const [proMaxTimeLeft, setProMaxTimeLeft] = useState(null);

    useEffect(() => {
        fetch('/api/promo/validate?check=active', { cache: 'no-store' })
            .then(res => res.json())
            .then(data => setHasActivePromo(Boolean(data?.hasActivePromo)))
            .catch(() => setHasActivePromo(false));

        fetch('/api/settings')
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    const pr = data.settings.find(s => s.key === 'pricing');
                    if (pr?.value) {
                        setCoinPacks(mergeCoinPacksWithSettings(pr.value));
                        setProMaxPlan(mergeProMaxWithSettings(pr.value));
                    }
                    const pm = data.settings.find(s => s.key === 'payment_methods');
                    if (pm?.value) {
                        const merged = mergePaymentMethodsWithSettings(pm.value);
                        setPaymentInfo(merged);
                        if (!merged.easypaisa && merged.jazzcash) {
                            setPaymentMethod('jazzcash');
                        }
                    }

                    const flashSale = data.flashSale || data.settings.find(s => s.key === 'flash_sale')?.value;
                    const proMaxOffer = data.proMaxOffer || data.settings.find(s => s.key === 'pro_max_offer')?.value || DEFAULT_PRO_MAX_OFFER;
                    const offset = data.serverTime ? Date.parse(data.serverTime) - Date.now() : 0;
                    const validOffset = Number.isFinite(offset) ? offset : 0;
                    setServerOffsetMs(validOffset);

                    if (flashSale?.enabled !== false && flashSale?.endsAt) {
                        const endMs = Date.parse(flashSale.endsAt);
                        if (Number.isFinite(endMs) && endMs > Date.now() + validOffset) {
                            setFlashSaleEndMs(endMs);
                        } else {
                            setFlashSaleEndMs(null);
                            setTimeLeft(null);
                        }
                    }

                    if (proMaxOffer?.enabled !== false && proMaxOffer?.endsAt) {
                        const pmEndMs = Date.parse(proMaxOffer.endsAt);
                        if (Number.isFinite(pmEndMs) && pmEndMs > Date.now() + validOffset) {
                            setProMaxOfferEndMs(pmEndMs);
                        } else {
                            setProMaxOfferEndMs(null);
                            setProMaxTimeLeft(null);
                        }
                    } else {
                        setProMaxOfferEndMs(null);
                        setProMaxTimeLeft(null);
                    }
                }
            })
            .catch(err => console.error('Settings fetch error:', err));
    }, []);

    useEffect(() => {
        const formatDiff = (diff) => {
            const totalSeconds = Math.floor(diff / 1000);
            return {
                d: Math.floor(totalSeconds / 86400),
                h: Math.floor((totalSeconds % 86400) / 3600),
                m: Math.floor((totalSeconds % 3600) / 60),
                s: totalSeconds % 60,
            };
        };

        const computeRemaining = () => {
            const now = Date.now() + serverOffsetMs;
            let active = false;

            if (flashSaleEndMs) {
                const diff = flashSaleEndMs - now;
                if (diff > 0) {
                    setTimeLeft(formatDiff(diff));
                    active = true;
                } else {
                    setTimeLeft(null);
                }
            } else {
                setTimeLeft(null);
            }

            if (proMaxOfferEndMs) {
                const pmDiff = proMaxOfferEndMs - now;
                if (pmDiff > 0) {
                    setProMaxTimeLeft(formatDiff(pmDiff));
                    active = true;
                } else {
                    setProMaxTimeLeft(null);
                }
            } else {
                setProMaxTimeLeft(null);
            }

            return active;
        };

        if (!computeRemaining()) return;
        const timer = setInterval(() => {
            if (!computeRemaining()) {
                clearInterval(timer);
            }
        }, 1000);

        return () => clearInterval(timer);
    }, [flashSaleEndMs, proMaxOfferEndMs, serverOffsetMs]);

    const handleCopy = (text, field) => {
        navigator.clipboard.writeText(text);
        setCopiedField(field);
        setTimeout(() => setCopiedField(null), 2000);
    };

    // Compute final price after promo discount
    const getDiscountedPrice = (originalPrice) => {
        if (!promoData) return originalPrice;
        return Math.round(originalPrice * (1 - promoData.discount_percent / 100));
    };

    const handleApplyPromo = async () => {
        const trimmed = promoInput.trim();
        if (!trimmed) {
            setPromoError('Please enter a promo code');
            setPromoStatus('invalid');
            return;
        }
        setPromoStatus('checking');
        setPromoError('');
        setPromoData(null);
        try {
            const res = await fetch(`/api/promo/validate?code=${encodeURIComponent(trimmed)}`);
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.valid) {
                setPromoData({ code: data.code, discount_percent: data.discount_percent });
                setPromoStatus('valid');
            } else {
                setPromoError(data.error || 'Invalid promo code');
                setPromoStatus('invalid');
            }
        } catch (e) {
            setPromoError('Failed to validate code. Try again.');
            setPromoStatus('invalid');
        }
    };

    const handleRemovePromo = () => {
        setPromoData(null);
        setPromoStatus(null);
        setPromoInput('');
        setPromoError('');
    };

    const handlePaymentUpload = async (e) => {
        e.preventDefault();
        const pack = selectedPackage === proMaxPlan.id
            ? proMaxPlan
            : coinPacks.find(p => p.id === selectedPackage);
        if (!paymentProof || !pack) return;

        const finalPrice = getDiscountedPrice(pack.price);
        const packagePayload = pack.id === proMaxPlan.id
            ? proMaxPlan.packageLabel
            : `${pack.coins} Coins`;

        setIsUploading(true);
        const formData = new FormData();
        formData.append('proof', paymentProof);
        formData.append('amount', finalPrice);
        formData.append('method', paymentMethod);
        formData.append('package', packagePayload);
        if (promoData) {
            formData.append('promo_code', promoData.code);
        }

        try {
            const res = await fetch('/api/payment/upload', {
                method: 'POST',
                body: formData,
            });
            const data = await res.json();
            if (data.success) {
                setPaymentMessage({
                    type: 'success',
                    text: `Payment submitted! ${promoData ? `Promo ${promoData.code} applied (${promoData.discount_percent}% off). ` : ''}Please allow some time for admin verification.`
                });
                setSelectedPackage(null);
                setPaymentProof(null);
                setPromoData(null);
                setPromoInput('');
                setPromoStatus(null);
                if (isPushSupported() && Notification.permission === 'granted') {
                    subscribeToPushNotifications({ promptIfDefault: false }).catch(() => {});
                    setPushBannerState('enabled');
                }
                setTimeout(() => setPaymentMessage({ type: null, text: null }), 12000);
            } else {
                setPaymentMessage({ type: 'error', text: "Upload failed: " + data.error });
            }
        } catch (err) {
            setPaymentMessage({ type: 'error', text: "An error occurred during upload. Please try again." });
        } finally {
            setIsUploading(false);
        }
    };

    const selectedPack = selectedPackage === proMaxPlan.id
        ? proMaxPlan
        : coinPacks.find(p => p.id === selectedPackage);
    const finalPrice = selectedPack ? getDiscountedPrice(selectedPack.price) : 0;

    return (
        <div className="pt-28 sm:pt-32 pb-28 sm:pb-24 px-4 sm:px-6 min-h-screen bg-white text-blue-950">
            <div className="max-w-6xl mx-auto space-y-12 sm:space-y-20 animate-slide-up">
                {/* Sale Banner */}
                <div className="relative overflow-hidden bg-blue-600 rounded-[2rem] sm:rounded-[2.5rem] p-6 sm:p-8 md:p-12 text-white flex flex-col md:flex-row items-center justify-between gap-6 shadow-2xl shadow-blue-600/20">
                    <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full blur-3xl -mr-20 -mt-20 pointer-events-none"></div>
                    <div className="space-y-2 text-center md:text-left relative z-10">
                        <div className="inline-block px-3 py-1 bg-white/20 rounded-lg text-[10px] font-black uppercase tracking-widest mb-1">
                            {timeLeft ? 'Flash Sale Active' : 'Special Offer'}
                        </div>
                        <h2 className="text-2xl sm:text-3xl md:text-4xl font-black tracking-tighter">UP TO 50% DISCOUNT! 🎁</h2>
                        <p className="text-blue-100 text-[10px] font-bold uppercase tracking-widest opacity-90">Unlock Premium Models &amp; Unlimited Speed Now</p>
                    </div>
                    {timeLeft ? (
                        <div className="flex items-center justify-center gap-2 sm:gap-3 relative z-10">
                            {[
                                { value: timeLeft.d, label: 'Days' },
                                { value: timeLeft.h, label: 'Hrs' },
                                { value: timeLeft.m, label: 'Mins' },
                                { value: timeLeft.s, label: 'Secs' },
                            ].map((unit, idx) => (
                                <React.Fragment key={unit.label}>
                                    {idx > 0 && <span className="text-lg sm:text-2xl font-black mb-5">:</span>}
                                    <div className="flex flex-col items-center">
                                        <div className="w-12 h-12 sm:w-14 sm:h-14 bg-white/[0.15] backdrop-blur-md rounded-2xl flex items-center justify-center text-lg sm:text-2xl font-black">
                                            {String(unit.value).padStart(2, '0')}
                                        </div>
                                        <span className="text-[8px] font-black mt-1.5 uppercase tracking-widest opacity-70">{unit.label}</span>
                                    </div>
                                </React.Fragment>
                            ))}
                        </div>
                    ) : (
                        <div className="relative z-10 px-5 py-3 bg-white/15 backdrop-blur-md rounded-2xl text-center">
                            <p className="text-[10px] font-black uppercase tracking-widest text-blue-100">Instant Activation</p>
                            <p className="text-sm sm:text-base font-black tracking-tight">EasyPaisa &amp; JazzCash</p>
                        </div>
                    )}
                </div>

                <div className="text-center space-y-4 md:space-y-6 max-w-2xl mx-auto">
                    <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-blue-50 text-blue-600 rounded-full border border-blue-100">
                        <span className="text-[10px] font-black uppercase tracking-widest text-blue-600/60">Monetization System v2.0</span>
                    </div>
                    <h1 className="text-4xl md:text-6xl font-black tracking-tighter text-blue-950">Unlock <span className="text-blue-600">Full Access</span></h1>
                    <p className="text-blue-950/40 font-bold uppercase tracking-widest text-[9px] md:text-[10px] leading-relaxed">Start with 1 free coin every 24 hours. <br className="hidden md:block" />Buy a coin pack anytime for instant generations and full access!</p>
                </div>

                {paymentMessage.text && (
                    <div className={`max-w-2xl mx-auto p-6 rounded-[2rem] border animate-fade-in-down mb-8 ${paymentMessage.type === 'success' ? 'bg-green-50 border-green-100 text-green-700' : 'bg-red-50 border-red-100 text-red-700'}`}>
                        <div className="flex items-center gap-4">
                            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center text-xl shrink-0 ${paymentMessage.type === 'success' ? 'bg-green-600 text-white' : 'bg-red-600 text-white'}`}>
                                {paymentMessage.type === 'success' ? '✅' : '❌'}
                            </div>
                            <div>
                                <p className="text-[10px] font-black uppercase tracking-widest opacity-40">System Notification</p>
                                <p className="text-sm font-bold tracking-tight">{paymentMessage.text}</p>
                                {paymentMessage.type === 'success' && isPushSupported() && pushBannerState !== 'enabled' && Notification.permission !== 'granted' && (
                                    <button
                                        type="button"
                                        onClick={async () => {
                                            const res = await subscribeToPushNotifications({ promptIfDefault: true });
                                            setPushBannerState(res.ok ? 'enabled' : 'denied');
                                        }}
                                        className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition-all"
                                    >
                                        🔔 Notify Me When Approved
                                    </button>
                                )}
                                {paymentMessage.type === 'success' && pushBannerState === 'enabled' && (
                                    <p className="mt-1.5 text-[11px] font-bold text-green-700">
                                        🔔 You will get a mobile notification when admin approves your payment.
                                    </p>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {!selectedPackage ? (
                    <div className="space-y-10 max-w-6xl mx-auto">
                        {proMaxTimeLeft && (
                            <div className="relative overflow-hidden rounded-[2.5rem] sm:rounded-[3rem] bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-950 text-white p-6 sm:p-10 md:p-12 border border-amber-400/30 shadow-2xl shadow-blue-950/25">
                                <div className="absolute -top-24 -right-24 w-80 h-80 bg-amber-400/15 rounded-full blur-3xl pointer-events-none" />
                                <div className="absolute -bottom-24 -left-24 w-72 h-72 bg-blue-500/20 rounded-full blur-3xl pointer-events-none" />

                                <div className="relative z-10 grid lg:grid-cols-12 gap-8 items-center">
                                    <div className="lg:col-span-7 space-y-5">
                                        <div className="flex flex-wrap items-center gap-2.5">
                                            <span className="px-3.5 py-1.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-widest shadow-lg">
                                                🔥 {proMaxPlan.badge}
                                            </span>
                                            <span className="px-3.5 py-1.5 rounded-full bg-white/10 border border-white/20 text-amber-200 text-[10px] font-black uppercase tracking-widest">
                                                ⏳ Ends in {proMaxTimeLeft.d}d {String(proMaxTimeLeft.h).padStart(2, '0')}h {String(proMaxTimeLeft.m).padStart(2, '0')}m {String(proMaxTimeLeft.s).padStart(2, '0')}s
                                            </span>
                                        </div>

                                        <div className="space-y-2">
                                            <h2 className="text-3xl sm:text-5xl font-black tracking-tighter">
                                                {proMaxPlan.icon} {proMaxPlan.name} — <span className="text-amber-300">{proMaxPlan.headline}</span>
                                            </h2>
                                            <p className="text-blue-100/85 text-sm sm:text-base font-medium leading-relaxed max-w-2xl">
                                                {proMaxPlan.description}
                                            </p>
                                        </div>

                                        <div className="grid sm:grid-cols-2 gap-3 pt-1">
                                            {proMaxPlan.features.map((feature) => (
                                                <div key={feature} className="flex items-center gap-2.5 text-xs font-bold text-white/90">
                                                    <span className="w-5 h-5 rounded-full bg-amber-400/20 text-amber-300 flex items-center justify-center text-[10px] shrink-0">✓</span>
                                                    <span>{feature}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="lg:col-span-5 bg-white/10 backdrop-blur-md border border-white/15 rounded-[2rem] p-6 sm:p-8 flex flex-col justify-between gap-6">
                                        <div className="flex items-start justify-between gap-4">
                                            <div>
                                                <p className="text-[10px] font-black uppercase tracking-widest text-amber-300">30 Days All-Access Pass</p>
                                                <p className="text-xs font-bold text-blue-100/70 mt-1">Worth Rs {proMaxPlan.originalPrice?.toLocaleString()}+ in coin packs</p>
                                            </div>
                                            {proMaxPlan.originalPrice && (
                                                <span className="px-3 py-1 rounded-full bg-green-400 text-slate-950 text-[10px] font-black uppercase tracking-widest shrink-0">
                                                    SAVE {Math.round((1 - proMaxPlan.price / proMaxPlan.originalPrice) * 100)}%
                                                </span>
                                            )}
                                        </div>

                                        <div>
                                            {proMaxPlan.originalPrice && (
                                                <p className="text-sm font-black line-through text-white/45">Rs {proMaxPlan.originalPrice.toLocaleString()}</p>
                                            )}
                                            <div className="flex items-baseline gap-2">
                                                <span className="text-4xl sm:text-5xl font-black tracking-tighter text-white">Rs {proMaxPlan.price.toLocaleString()}</span>
                                                <span className="text-xs font-black uppercase tracking-widest text-amber-200">/ 1 Month</span>
                                            </div>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => setSelectedPackage(proMaxPlan.id)}
                                            className="w-full py-4 sm:py-5 bg-gradient-to-r from-amber-400 to-yellow-300 hover:from-amber-300 hover:to-yellow-200 text-slate-950 rounded-2xl font-black text-xs uppercase tracking-[0.2em] transition-all shadow-xl shadow-amber-400/20 active:scale-[0.98] cursor-pointer"
                                        >
                                            Unlock Pro Max — Rs {proMaxPlan.price.toLocaleString()} →
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 md:gap-8">
                        {coinPacks.map((pack) => (
                            <button
                                key={pack.id}
                                type="button"
                                onClick={() => setSelectedPackage(pack.id)}
                                className={`group relative w-full text-left p-6 md:p-8 rounded-[2.5rem] md:rounded-[3rem] transition-all cursor-pointer shadow-xl hover:-translate-y-2 border focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400 overflow-hidden ${pack.id === '9_coins' ? 'bg-blue-600 border-blue-400 text-white' : pack.id === '25_coins' ? 'bg-purple-600 border-purple-400 text-white' : 'bg-white border-blue-50 hover:border-blue-200 text-blue-950'}`}
                            >
                                {pack.id === '9_coins' && <div className="absolute top-0 right-0 p-6 md:p-8 text-white/5 text-6xl md:text-8xl font-black -rotate-12 translate-x-5 -translate-y-5 md:translate-x-10 md:-translate-y-10 pointer-events-none">PRO</div>}
                                {pack.id === '25_coins' && <div className="absolute top-0 right-0 p-6 md:p-8 text-white/5 text-6xl md:text-8xl font-black -rotate-12 translate-x-5 -translate-y-5 md:translate-x-10 md:-translate-y-10 pointer-events-none">ELITE</div>}
                                <div className="space-y-6 md:space-y-8 relative z-10">
                                    <div className="flex justify-between items-start gap-2">
                                        <div className={`w-14 h-14 md:w-16 md:h-16 rounded-2xl flex items-center justify-center text-2xl md:text-3xl shrink-0 ${pack.id === '9_coins' || pack.id === '25_coins' ? 'bg-white/10' : 'bg-blue-50'}`}>{pack.icon}</div>
                                        <div className="text-right min-w-0">
                                            <h2 className={`text-xs font-black uppercase tracking-widest ${pack.id === '9_coins' || pack.id === '25_coins' ? 'text-white/80' : 'text-blue-900/60'}`}>{pack.name.replace(/\s*Pack$/i, '')}</h2>
                                            <div className="flex flex-col items-end">
                                                {pack.originalPrice && (
                                                    <span className="text-[10px] line-through opacity-60 font-black italic">Rs {pack.originalPrice}</span>
                                                )}
                                                <p className="text-2xl md:text-3xl font-black tracking-tighter">Rs {pack.price}</p>
                                                {pack.originalPrice && (
                                                    <span className="text-[8px] font-black bg-white text-blue-600 px-2 py-0.5 rounded-full mt-1 animate-pulse">SAVE {Math.round((1 - pack.price / pack.originalPrice) * 100)}%</span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                    <div>
                                        <div className="text-xl md:text-2xl font-black tracking-tight">{pack.coins} Coins</div>
                                        <p className={`text-xs font-bold mt-2 ${pack.id === '9_coins' || pack.id === '25_coins' ? 'text-white/75' : 'text-blue-950/55'}`}>{pack.description}</p>
                                    </div>
                                    <ul className="space-y-3 md:space-y-4">
                                        {pack.features.map((feature) => (
                                            <li key={feature} className={`flex items-center gap-3 text-[10px] md:text-[11px] font-black uppercase tracking-widest ${pack.id === '9_coins' || pack.id === '25_coins' ? 'text-white/75' : 'text-blue-950/65'}`}>
                                                <span className={`w-4 h-4 md:w-5 md:h-5 shrink-0 rounded-full flex items-center justify-center text-[8px] ${pack.id === '9_coins' || pack.id === '25_coins' ? 'bg-white/15 text-white' : 'bg-blue-50 text-blue-600'}`}>✓</span>
                                                <span>{feature}</span>
                                            </li>
                                        ))}
                                    </ul>
                                    <div className={`py-4 md:py-5 text-center rounded-2xl font-black text-[10px] uppercase tracking-[0.2em] transition-all shadow-lg ${pack.id === '9_coins' || pack.id === '25_coins' ? 'bg-white text-blue-600 hover:bg-blue-50' : 'bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white'}`}>
                                        Get Pack
                                    </div>
                                </div>
                            </button>
                        ))}
                        </div>
                    </div>
                ) : (
                    <div className="max-w-2xl mx-auto bg-white border border-blue-100 p-5 sm:p-8 md:p-12 rounded-[2rem] sm:rounded-[3.5rem] space-y-6 sm:space-y-10 shadow-2xl shadow-blue-950/[0.03] animate-fade-in-up overflow-hidden">
                        <button type="button" onClick={() => { setSelectedPackage(null); handleRemovePromo(); }} className="inline-flex items-center gap-2 text-[10px] font-black text-blue-600 uppercase tracking-widest hover:opacity-70 transition-opacity">
                            <span>←</span> Choose Different Pack
                        </button>

                        <div className="space-y-3 text-center">
                            <h2 className="text-3xl sm:text-4xl font-black text-blue-950 tracking-tighter">Complete <span className="text-blue-600">Payment</span></h2>
                            <p className="text-blue-950/50 text-[10px] font-black uppercase tracking-widest leading-relaxed">
                                Send payment via {paymentInfo.easypaisa && paymentInfo.jazzcash ? 'EasyPaisa or JazzCash' : paymentInfo.jazzcash ? 'JazzCash' : 'EasyPaisa'} to get your coins.
                            </p>
                        </div>

                        {/* Payment Info */}
                        <PaymentAccountsCard
                            paymentInfo={paymentInfo}
                            selectedMethod={paymentMethod}
                            onSelectMethod={setPaymentMethod}
                            copiedField={copiedField}
                            onCopy={handleCopy}
                        >
                            {/* Price Section */}
                            <div className="pt-5 sm:pt-6 border-t border-blue-100 space-y-3">
                                <div className="flex flex-wrap justify-between items-center gap-x-4 gap-y-1">
                                    <span className="text-[10px] font-black text-blue-950/40 uppercase tracking-[0.15em] shrink-0">Package</span>
                                    <span className="text-sm font-black text-blue-950 text-right">
                                        {selectedPack?.id === proMaxPlan.id
                                            ? proMaxPlan.packageLabel
                                            : `${selectedPack?.coins} Coins — ${selectedPack?.name}`}
                                    </span>
                                </div>
                                {promoData && (
                                    <div className="flex flex-wrap justify-between items-center gap-x-4 gap-y-1">
                                        <span className="text-[10px] font-black text-blue-950/40 uppercase tracking-[0.15em] shrink-0">Original Price</span>
                                        <span className="text-base sm:text-lg font-black text-blue-950/40 line-through">Rs {selectedPack?.price}</span>
                                    </div>
                                )}
                                {promoData && (
                                    <div className="flex flex-wrap justify-between items-center gap-x-4 gap-y-1">
                                        <span className="text-[10px] font-black text-purple-600 uppercase tracking-[0.15em] shrink-0">Promo Discount ({promoData.discount_percent}% OFF)</span>
                                        <span className="text-sm font-black text-purple-600">- Rs {selectedPack?.price - finalPrice}</span>
                                    </div>
                                )}
                                <div className="flex flex-wrap justify-between items-center gap-x-4 gap-y-1">
                                    <span className="text-[10px] font-black text-blue-950/40 uppercase tracking-[0.15em] shrink-0">Total Price</span>
                                    <div className="flex items-center gap-2 sm:gap-3">
                                        {promoData && <span className="text-base sm:text-lg font-black text-blue-950/30 line-through">Rs {selectedPack?.price}</span>}
                                        <span className={`text-2xl sm:text-3xl font-black tracking-tighter ${promoData ? 'text-purple-600' : 'text-blue-600'}`}>Rs {finalPrice}</span>
                                    </div>
                                </div>
                            </div>
                        </PaymentAccountsCard>

                        {/* Promo Code Section (only shown when an active promo code exists in Admin Panel) */}
                        {hasActivePromo && (
                        <div className="space-y-3">
                            <label htmlFor="pricing-promo-input" className="text-[10px] font-black text-blue-950/40 uppercase tracking-[0.2em] ml-1">🎟️ Have a Promo Code?</label>
                            {promoStatus === 'valid' ? (
                                <div className="flex flex-col sm:flex-row items-center justify-between bg-purple-50 border border-purple-100 rounded-2xl p-4 gap-4">
                                    <div className="flex items-center gap-3">
                                        <span className="text-xl">🎉</span>
                                        <div>
                                            <p className="text-sm font-black text-purple-700 uppercase tracking-widest">{promoData?.code}</p>
                                            <p className="text-[10px] font-bold text-purple-600 uppercase tracking-widest">{promoData?.discount_percent}% discount applied!</p>
                                        </div>
                                    </div>
                                    <button type="button" onClick={handleRemovePromo} className="w-full sm:w-auto px-3 py-1.5 bg-white border border-purple-100 text-purple-500 rounded-xl text-[9px] font-black uppercase tracking-widest hover:bg-red-50 hover:text-red-500 hover:border-red-100 transition-all">Remove</button>
                                </div>
                            ) : (
                                <div className="flex flex-col sm:flex-row gap-3">
                                    <input
                                        id="pricing-promo-input"
                                        type="text"
                                        value={promoInput}
                                        onChange={(e) => {
                                            setPromoInput(e.target.value.toUpperCase());
                                            if (promoStatus === 'invalid') { setPromoStatus(null); setPromoError(''); }
                                        }}
                                        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleApplyPromo())}
                                        placeholder="ENTER CODE..."
                                        className={`w-full sm:flex-1 px-4 sm:px-5 py-3.5 sm:py-4 bg-gray-50 border-2 rounded-2xl text-sm font-mono font-bold text-blue-950 outline-none transition-all ${promoStatus === 'invalid' ? 'border-red-300 bg-red-50' : 'border-transparent focus:border-purple-200 focus:bg-white'}`}
                                    />
                                    <button
                                        type="button"
                                        onClick={handleApplyPromo}
                                        disabled={promoStatus === 'checking' || !promoInput.trim()}
                                        className="w-full sm:w-auto px-6 py-3.5 sm:py-4 bg-purple-600 text-white rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-purple-700 transition-all disabled:opacity-50 shadow-lg shadow-purple-600/20"
                                    >
                                        {promoStatus === 'checking' ? 'Checking...' : 'Apply'}
                                    </button>
                                </div>
                            )}
                            {promoStatus === 'invalid' && promoError && (
                                <p role="alert" className="text-[11px] font-black text-red-600 tracking-wide ml-1">⚠️ {promoError}</p>
                            )}
                        </div>
                        )}

                        {/* Upload Form */}
                        <form onSubmit={handlePaymentUpload} className="space-y-6 sm:space-y-8">
                            <div className="space-y-3 sm:space-y-4">
                                <label className="text-[10px] font-black text-blue-950/40 uppercase tracking-[0.2em] ml-1">Upload Screenshot of Payment</label>
                                <div className="relative h-16 sm:h-20 bg-blue-50 border border-blue-100 rounded-2xl flex items-center px-4 sm:px-6 group hover:border-blue-300 transition-colors">
                                    <input
                                        type="file"
                                        onChange={(e) => setPaymentProof(e.target.files[0])}
                                        accept="image/*"
                                        className="absolute inset-0 opacity-0 cursor-pointer z-10"
                                        required
                                    />
                                    <div className="flex items-center justify-between gap-3 w-full min-w-0">
                                        <span className="text-xs font-black text-blue-950/60 uppercase tracking-wider truncate min-w-0">{paymentProof ? paymentProof.name : "Choose photo..."}</span>
                                        <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-blue-600 shadow-sm shrink-0 transition-transform group-hover:-rotate-6">📎</div>
                                    </div>
                                </div>
                            </div>

                            {user ? (
                                <button
                                    disabled={isUploading}
                                    type="submit"
                                    className={`w-full min-h-[64px] sm:h-20 px-4 py-3 font-black rounded-2xl sm:rounded-3xl text-xs sm:text-sm uppercase tracking-[0.15em] sm:tracking-[0.3em] transition-all active:scale-[0.98] disabled:opacity-50 shadow-2xl text-center leading-snug ${promoData ? 'bg-purple-600 hover:bg-purple-700 text-white shadow-purple-600/20' : 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-600/20'}`}
                                >
                                    {isUploading ? "Sending..." : `Submit Payment — Rs ${finalPrice}`}
                                </button>
                            ) : (
                                <Link
                                    href={`/login?callbackUrl=/pricing`}
                                    className="w-full min-h-[64px] sm:h-20 px-4 py-3 bg-blue-600 text-white font-black rounded-2xl sm:rounded-3xl text-xs sm:text-sm uppercase tracking-[0.15em] sm:tracking-[0.3em] hover:bg-blue-700 transition-all active:scale-[0.98] shadow-2xl shadow-blue-600/20 flex items-center justify-center text-center leading-snug"
                                >
                                    Sign In to Purchase
                                </Link>
                            )}
                        </form>
                    </div>
                )}
            </div>
        </div>
    );
}
