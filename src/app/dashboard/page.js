'use client';
import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useUser } from '@/hooks/useUser';
import PaymentAccountsCard from '@/components/PaymentAccountsCard';
import {
    DEFAULT_COIN_PACKS,
    DEFAULT_PAYMENT_METHODS,
    DEFAULT_PRO_MAX_OFFER,
    PRO_MAX_PLAN,
    mergeCoinPacksWithSettings,
    mergePaymentMethodsWithSettings,
    mergeProMaxWithSettings
} from '@/lib/pricing';



function DashboardContent() {
    const { user: authUser, isLoading: authLoading, refreshUser, signOut } = useUser();
    const router = useRouter();
    const searchParams = useSearchParams();

    // UI State
    useEffect(() => {
        setIsMounted(true);
        fetch('/api/promo/validate?check=active', { cache: 'no-store' })
            .then(res => res.json())
            .then(data => setHasActivePromo(Boolean(data?.hasActivePromo)))
            .catch(() => setHasActivePromo(false));
    }, []);

    const [isMounted, setIsMounted] = useState(false);
    const [prompt, setPrompt] = useState('');
    const [inputImage, setInputImage] = useState(null);
    const [previewUrl, setPreviewUrl] = useState(null);
    const [generatedImages, setGeneratedImages] = useState([]);
    const [isGenerating, setIsGenerating] = useState(false);
    const [elapsedSeconds, setElapsedSeconds] = useState(0);
    const [genError, setGenError] = useState('');
    const [genRetryable, setGenRetryable] = useState(false);
    const [retryCooldown, setRetryCooldown] = useState(0);
    const [activeTab, setActiveTab] = useState('studio');
    const [history, setHistory] = useState([]);
    const [isLoadingHistory, setIsLoadingHistory] = useState(false);
    const [user, setUser] = useState(null);
    const [userPayments, setUserPayments] = useState([]);
    const [isLoadingPayments, setIsLoadingPayments] = useState(false);
    const [selectedMode, setSelectedMode] = useState('bikini');
    const [faceSwapTool, setFaceSwapTool] = useState('faceswap');
    const handleSelectMode = (mode) => {
        setSelectedMode(mode);
    };
    const [provider, setProvider] = useState('agnes');
    const [selectedModel, setSelectedModel] = useState('agnes-image-2.5-flash');
    const [selectedPackage, setSelectedPackage] = useState(null);
    const [paymentProof, setPaymentProof] = useState(null);
    const [isUploading, setIsUploading] = useState(false);
    const [paymentMessage, setPaymentMessage] = useState({ type: null, text: null });
    const [hasActivePromo, setHasActivePromo] = useState(false);
    const [promoInput, setPromoInput] = useState('');
    const [promoStatus, setPromoStatus] = useState(null);
    const [promoData, setPromoData] = useState(null);
    const [promoError, setPromoError] = useState('');
    const [bonusStatus, setBonusStatus] = useState({ canClaim: false, message: '', timeRemaining: '' });
    const [isClaimingBonus, setIsClaimingBonus] = useState(false);
    const [claimMessage, setClaimMessage] = useState({ text: '', type: '' });
    const [currentUsage, setCurrentUsage] = useState(0);
    const [isLoadingUsage, setIsLoadingUsage] = useState(false);

    // Face Swap State
    const [fsSource, setFsSource] = useState(null);
    const [fsSourcePreview, setFsSourcePreview] = useState(null);
    const [fsTarget, setFsTarget] = useState(null);
    const [fsTargetPreview, setFsTargetPreview] = useState(null);
    const [fsResult, setFsResult] = useState(null);
    const [isSwapping, setIsSwapping] = useState(false);
    const [coinPacks, setCoinPacks] = useState(DEFAULT_COIN_PACKS);
    const [proMaxPlan, setProMaxPlan] = useState(PRO_MAX_PLAN);
    const [proMaxOfferActive, setProMaxOfferActive] = useState(() => Date.now() < Date.parse(DEFAULT_PRO_MAX_OFFER.endsAt));
    const [paymentInfo, setPaymentInfo] = useState(DEFAULT_PAYMENT_METHODS);
    const [paymentMethod, setPaymentMethod] = useState('easypaisa');

    const [copiedField, setCopiedField] = useState(null);
    const [referrals, setReferrals] = useState([]);
    const [isLoadingReferrals, setIsLoadingReferrals] = useState(false);
    const [referralError, setReferralError] = useState('');
    // Derived user data
    const displayUser = authUser ? { ...authUser, ...user } : user;
    const isProMax = Boolean(displayUser?.isProMax);
    const isFreeUser = !displayUser?.package || displayUser?.package === 'free' || displayUser?.package === 'trial';

    const handleCopy = (text, field) => {
        navigator.clipboard.writeText(text);
        setCopiedField(field);
        setTimeout(() => setCopiedField(null), 2000);
    };

    const NAME_MAP = {
        providers: {
            gradio: "Standard AI",
            pollinations: "Fast AI",
            agnes: "Premium AI"
        },
        models: {
            "agnes-image-2.5-flash": "Best Quality (Ultra HD)",
            "agnes-image-2.1-flash": "Balanced Quality (Sharp)",
            "agnes-image-2.0-flash": "Fast Mode (Quick Result)"
        }
    };

    const getCleanName = (type, key) => {
        if (!key) return "Neural Core";
        return NAME_MAP[type][key] || key;
    };

    useEffect(() => {
        if (!isGenerating) {
            setElapsedSeconds(0);
            return;
        }
        const start = Date.now();
        setElapsedSeconds(0);
        const timer = setInterval(() => {
            setElapsedSeconds((Date.now() - start) / 1000);
        }, 100);
        return () => clearInterval(timer);
    }, [isGenerating]);

    useEffect(() => {
        if (retryCooldown <= 0) return;
        const timer = setInterval(() => {
            setRetryCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
        }, 1000);
        return () => clearInterval(timer);
    }, [retryCooldown]);

    useEffect(() => {
        if (inputImage) {
            const url = URL.createObjectURL(inputImage);
            setPreviewUrl(url);
            return () => URL.revokeObjectURL(url);
        } else {
            setPreviewUrl(null);
        }
    }, [inputImage]);

    useEffect(() => {
        fetch('/api/settings')
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    const pr = data.settings.find(s => s.key === 'pricing');
                    if (pr?.value) {
                        setCoinPacks(mergeCoinPacksWithSettings(pr.value));
                        setProMaxPlan(mergeProMaxWithSettings(pr.value));
                    }
                    const proMaxOffer = data.proMaxOffer || data.settings.find(s => s.key === 'pro_max_offer')?.value || DEFAULT_PRO_MAX_OFFER;
                    const offset = data.serverTime ? Date.parse(data.serverTime) - Date.now() : 0;
                    const validOffset = Number.isFinite(offset) ? offset : 0;
                    const pmEndMs = proMaxOffer?.endsAt ? Date.parse(proMaxOffer.endsAt) : 0;
                    setProMaxOfferActive(Boolean(proMaxOffer?.enabled !== false && Number.isFinite(pmEndMs) && pmEndMs > Date.now() + validOffset));
                    const pm = data.settings.find(s => s.key === 'payment_methods');
                    if (pm?.value) {
                        const merged = mergePaymentMethodsWithSettings(pm.value);
                        setPaymentInfo(merged);
                        if (!merged.easypaisa && merged.jazzcash) {
                            setPaymentMethod('jazzcash');
                        }
                    }
                }
            })
            .catch(() => {});
    }, []);

    // Unified Fetch Effect to prevent infinite loops
    useEffect(() => {
        const controller = new AbortController();
        const signal = controller.signal;

        if (authUser) {
            fetchUser(signal);
            fetchUsage(signal);
        }

        if (activeTab === 'history') {
            fetchHistory(signal);
        } else if (activeTab === 'payments') {
            fetchUserPayments(signal);
        } else if (activeTab === 'referral') {
            fetchReferrals(signal);
        }

        return () => controller.abort(new DOMException('Dashboard cleanup', 'AbortError'));
    }, [authUser, activeTab]);

    // Bonus Countdown Effect - separate to ensure reactivity to claim time updates
    useEffect(() => {
        const updateCountdown = () => {
            if (displayUser?.last_bonus_claim) {
                const now = new Date();
                const lastClaim = new Date(displayUser.last_bonus_claim);
                const twentyFourHours = 24 * 60 * 60 * 1000;
                const timeSinceClaim = now - lastClaim;

                if (timeSinceClaim < twentyFourHours) {
                    const remaining = twentyFourHours - timeSinceClaim;
                    const hours = Math.floor(remaining / (1000 * 60 * 60));
                    const minutes = Math.floor((remaining % (1000 * 60 * 60)) / (1000 * 60));
                    const seconds = Math.floor((remaining % (1000 * 60)) / 1000);
                    setBonusStatus({
                        canClaim: false,
                        message: "Next Claim In",
                        timeRemaining: `${hours}h ${minutes}m ${seconds}s`
                    });
                } else {
                    setBonusStatus({ canClaim: true, message: "Claim Available!", timeRemaining: "" });
                }
            } else {
                setBonusStatus({ canClaim: true, message: "Claim Available!", timeRemaining: "" });
            }
        };

        updateCountdown();
        const interval = setInterval(updateCountdown, 1000);
        return () => clearInterval(interval);
    }, [displayUser?.last_bonus_claim]);

    // Sync tab with URL query param
    useEffect(() => {
        const tab = searchParams.get('tab');
        if (tab && ['studio', 'history', 'billing', 'payments', 'referral'].includes(tab)) {
            setActiveTab(tab);
        }
    }, [searchParams]);

    const fetchUser = async (signal) => {
        const fetchSignal = signal instanceof AbortSignal ? signal : null;
        try {
            const res = await fetch('/api/history', { signal: fetchSignal });
            const data = await res.json();
            if (data.success) {
                // Merge the fresh user data into our local state
                setUser(prev => ({ ...prev, ...data.user }));
            }
        } catch (err) {
            if (err.name === 'AbortError') return;
            console.error("Fetch user error:", err);
        }
    };

    const fetchHistory = async (signal) => {
        const fetchSignal = signal instanceof AbortSignal ? signal : null;
        setIsLoadingHistory(true);
        try {
            const res = await fetch('/api/history', { signal: fetchSignal });
            const data = await res.json();
            if (data.success) {
                setHistory(data.history);
            }
        } catch (err) {
            if (err.name === 'AbortError') return;
            console.error("Fetch history error:", err);
        } finally {
            if (fetchSignal && !fetchSignal.aborted) setIsLoadingHistory(false);
            else if (!fetchSignal) setIsLoadingHistory(false);
        }
    };

    const fetchUserPayments = async (signal) => {
        const fetchSignal = signal instanceof AbortSignal ? signal : null;
        setIsLoadingPayments(true);
        try {
            const res = await fetch('/api/user/payments', { signal: fetchSignal });
            if (!res.ok) {
                const text = await res.text();
                console.error(`[fetchUserPayments] API Error ${res.status}: ${text.substring(0, 100)}`);
                setIsLoadingHistory(false);
                return;
            }
            const data = await res.json();
            if (data.success) {
                setUserPayments(data.payments);
            }
        } catch (err) {
            if (err.name === 'AbortError') return;
            console.error("Fetch payments error:", err);
        } finally {
            if (fetchSignal && !fetchSignal.aborted) setIsLoadingPayments(false);
            else if (!fetchSignal) setIsLoadingPayments(false);
        }
    };

    const fetchUsage = async (signal) => {
        const fetchSignal = signal instanceof AbortSignal ? signal : null;
        setIsLoadingUsage(true);
        try {
            const res = await fetch('/api/user/usage', { signal: fetchSignal });
            const data = await res.json();
            if (data.success) {
                setCurrentUsage(data.usage);
            }
        } catch (err) {
            if (err.name === 'AbortError') return;
            console.error("Fetch usage error:", err);
        } finally {
            if (fetchSignal && !fetchSignal.aborted) setIsLoadingUsage(false);
            else if (!fetchSignal) setIsLoadingUsage(false);
        }
    };

    const fetchReferrals = async (signal) => {
        const fetchSignal = signal instanceof AbortSignal ? signal : null;
        setIsLoadingReferrals(true);
        setReferralError('');
        try {
            const res = await fetch('/api/user/referrals', { signal: fetchSignal });
            const data = await res.json();
            if (data.success) {
                setReferrals(data.referrals || []);
            } else {
                setReferralError(data.error || 'Could not load invited members.');
            }
        } catch (err) {
            if (err.name === 'AbortError') return;
            console.error("Fetch referrals error:", err);
            setReferralError('Failed to load invited members.');
        } finally {
            setIsLoadingReferrals(false);
        }
    };

    const getDiscountedPrice = (originalPrice) => {
        if (!promoData) return originalPrice;
        return Math.round(originalPrice * (1 - promoData.discount_percent / 100));
    };

    const handleApplyPromo = async () => {
        if (!promoInput.trim()) return;
        setPromoStatus('checking');
        setPromoError('');
        setPromoData(null);
        try {
            const res = await fetch(`/api/promo/validate?code=${encodeURIComponent(promoInput.trim())}`);
            const data = await res.json();
            if (data.valid) {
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

    const handleClaimBonus = async () => {
        if (!bonusStatus.canClaim || isClaimingBonus) return;
        setIsClaimingBonus(true);
        try {
            const res = await fetch('/api/user/claim-bonus', { method: 'POST' });
            const data = await res.json();
            if (data.success) {
                // Update local coins
                setUser(prev => ({
                    ...prev,
                    coins: data.coins,
                    last_bonus_claim: data.lastClaim
                }));
                setClaimMessage({ text: data.message, type: 'success' });
                setTimeout(() => setClaimMessage({ text: '', type: '' }), 5000);
            } else {
                setClaimMessage({ text: data.error, type: 'error' });
                setTimeout(() => setClaimMessage({ text: '', type: '' }), 5000);
            }
        } catch (err) {
            console.error("Claim bonus error:", err);
            setClaimMessage({ text: "Connection error. Try again.", type: 'error' });
            setTimeout(() => setClaimMessage({ text: '', type: '' }), 5000);
        } finally {
            setIsClaimingBonus(false);
        }
    };



    const handleDelete = async (imageId) => {
        if (!confirm("Are you sure you want to delete this visual log?")) return;
        try {
            const res = await fetch(`/api/history?id=${imageId}`, { method: 'DELETE' });
            const data = await res.json();
            if (data.success) {
                setHistory(prev => prev.filter(img => img.id !== imageId));
            } else {
                alert("Deletion failed: " + data.error);
            }
        } catch (err) {
            console.error("Delete error:", err);
        }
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
        if (inputImage) {
            formData.append('source', inputImage);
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
                    text: "Payment details successfully submitted! Please allow some time for admin verification."
                });
                setSelectedPackage(null);
                setPaymentProof(null);

                // Clear success message after 8 seconds
                setTimeout(() => setPaymentMessage({ type: null, text: null }), 8000);
            } else {
                setPaymentMessage({ type: 'error', text: "Upload failed: " + data.error });
            }
        } catch (err) {
            setPaymentMessage({ type: 'error', text: "An error occurred during upload. Please try again." });
        } finally {
            setIsUploading(false);
        }
    };

    const handleDownload = async (url, filename = 'xip-pro-render.png') => {
        try {
            // Use our proxy API to force download and avoid CORS issues
            const downloadUrl = `/api/download?url=${encodeURIComponent(url)}`;
            const a = document.createElement('a');
            a.href = downloadUrl;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
        } catch (err) {
            console.error("Download failed:", err);
            window.open(url, '_blank');
        }
    };

    useEffect(() => {
        if (!authLoading && !authUser) {
            router.replace('/login?callbackUrl=/dashboard');
        }
    }, [authLoading, authUser, router]);

    if (authLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-white">
                <div className="w-12 h-12 border-4 border-blue-100 border-t-blue-600 rounded-full animate-spin"></div>
            </div>
        );
    }

    if (!authUser) {
        // Should be redirected by useEffect, but render fallback just in case
        return (
            <div className="pt-32 pb-20 px-6 text-center space-y-8 animate-slide-up bg-white min-h-screen">
                <div className="text-6xl">👤</div>
                <h1 className="text-4xl font-black text-blue-950">Session <span className="text-blue-600">Expired</span></h1>
                <p className="text-blue-900/50 font-bold uppercase tracking-widest text-[10px]">Please sign in again to access your creator studio.</p>
                <Link href="/login" className="inline-block px-12 py-4 bg-blue-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-blue-700 transition-all shadow-lg">Sign In</Link>
            </div>
        );
    }

    if (displayUser?.package === 'banned') {
        return (
            <div className="pt-32 pb-20 px-6 text-center space-y-8 animate-slide-up bg-white min-h-screen">
                <div className="text-6xl flex justify-center mb-4">
                    <div className="relative">
                        <span className="text-7xl">👤</span>
                        <div className="absolute -bottom-2 -right-2 bg-red-500 text-white p-2 rounded-full border-4 border-white">
                            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </div>
                    </div>
                </div>
                <div className="max-w-md mx-auto space-y-4">
                    <h1 className="text-4xl font-black text-blue-950">Account <span className="text-red-600">Restricted</span></h1>
                    <div className="bg-red-50 p-6 rounded-[2.5rem] border border-red-100/50 shadow-sm shadow-red-500/5">
                        <p className="text-blue-950/80 font-bold text-sm leading-relaxed">
                            Your account (<span className="text-red-600 underline font-black">{displayUser?.email}</span>) has been restricted.
                        </p>
                        <p className="text-blue-950/80 font-bold text-sm mt-3 leading-relaxed">
                            Please login with your <span className="text-blue-600 font-extrabold uppercase tracking-tight">real Gmail account</span> to continue.
                        </p>
                    </div>
                    <p className="text-blue-900/40 font-black uppercase tracking-[0.2em] text-[10px]">Security enforcement active</p>
                </div>
                <div className="flex flex-col gap-3 max-w-xs mx-auto pt-6">
                    <button
                        onClick={() => signOut()}
                        className="w-full py-4 bg-blue-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-blue-700 transition-all shadow-xl shadow-blue-500/20 active:scale-95"
                    >
                        Sign Out & Switch
                    </button>
                    <Link
                        href="/support"
                        className="w-full py-4 bg-gray-50 text-gray-400 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-gray-100 transition-all"
                    >
                        Contact Support
                    </Link>
                </div>
            </div>
        );
    }


    const optimizeUploadImage = async (file, maxSide = 1536) => {
        if (!file || typeof window === 'undefined') return file;
        // Skip small files that are already lightweight
        if (file.size <= 1.2 * 1024 * 1024) return file;

        try {
            const bitmap = await createImageBitmap(file);
            const { width, height } = bitmap;
            const longest = Math.max(width, height);
            const scale = longest > maxSide ? maxSide / longest : 1;
            const targetW = Math.max(1, Math.round(width * scale));
            const targetH = Math.max(1, Math.round(height * scale));

            const canvas = document.createElement('canvas');
            canvas.width = targetW;
            canvas.height = targetH;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(bitmap, 0, 0, targetW, targetH);
            bitmap.close?.();

            const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.90));
            if (blob && blob.size < file.size) {
                return new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' });
            }
            return file;
        } catch {
            return file;
        }
    };

    const handleGenerate = async (e, modeOverride = null) => {
        if (e) e.preventDefault();
        const activeMode = modeOverride || selectedMode;

        // Check for sufficient coins (Pro Max users have unlimited generations without coin deduction)
        const cost = activeMode === 'nude' ? 6 : (activeMode === 'enhance' ? 1 : 2);
        if (!isProMax && (displayUser?.coins || 0) < cost) {
            const modeLabel = activeMode === 'nude'
                ? 'Nude'
                : (activeMode === 'remover' ? 'Mask Eraser' : (activeMode === 'enhance' ? 'HD Color & Clear' : 'Bikini'));
            alert(`Insufficient credits. ${modeLabel} mode requires ${cost} coin${cost === 1 ? '' : 's'}. Redirecting to plans...`);
            router.push('/pricing');
            return;
        }

        if (!inputImage) {
            setGenError("Please upload a source image.");
            setGenRetryable(false);
            return;
        }
        setGenError("");
        setGenRetryable(false);
        setRetryCooldown(0);
        setIsGenerating(true);
        setGeneratedImages([]);

        const preparedImage = await optimizeUploadImage(inputImage);
        const formData = new FormData();
        formData.append("prompt", prompt);
        formData.append("image", preparedImage);
        formData.append("mode", activeMode);
        formData.append("provider", provider);
        formData.append("model", selectedModel);

        try {
            const res = await fetch('/api/generate', {
                method: 'POST',
                body: formData,
            });
            const data = await res.json();
            if (data.success) {
                setGeneratedImages(data.images);
                // Update coins locally
                if (displayUser) {
                    setUser({ ...displayUser, coins: data.remainingCoins });
                }
                setCurrentUsage(prev => prev + 1);

                // Optimistically add to history state
                const newGen = {
                    id: data.generationId || Date.now(),
                    image_url: data.images[0],
                    prompt: prompt || "Visual transformation",
                    mode: activeMode,
                    provider: provider,
                    model: selectedModel,
                    timestamp: new Date().toISOString()
                };
                setHistory(prev => [newGen, ...prev]);

                // No redirection - User stays on Studio to see result
            } else {
                const isRetryable = data.retryable !== false && res.status !== 422;
                setGenError(data.error || "Please wait a moment and try again.");
                setGenRetryable(isRetryable);
                if (isRetryable) setRetryCooldown(4);
            }
        } catch (err) {
            setGenError("Connection hiccup — please wait a few seconds and try again. No coins were deducted.");
            setGenRetryable(true);
            setRetryCooldown(4);
        } finally {
            setIsGenerating(false);
        }
    };

    const handleFaceSwap = async (e) => {
        if (e) e.preventDefault();

        if (!isProMax && (displayUser?.coins || 0) < 2) {
            alert(`Insufficient credits. Face Swap requires 2 coins. Redirecting to plans...`);
            router.push('/pricing');
            return;
        }

        if (!fsSource || !fsTarget) {
            setGenError("Please upload both a source face and a target image.");
            setGenRetryable(false);
            return;
        }
        
        setGenError("");
        setGenRetryable(false);
        setRetryCooldown(0);
        setIsSwapping(true);
        setFsResult(null);

        const [preparedSource, preparedTarget] = await Promise.all([
            optimizeUploadImage(fsSource),
            optimizeUploadImage(fsTarget),
        ]);
        const formData = new FormData();
        formData.append("source_image", preparedSource);
        formData.append("target_image", preparedTarget);

        try {
            const res = await fetch('/api/faceswap', {
                method: 'POST',
                body: formData,
            });
            const data = await res.json();
            if (data.success) {
                setFsResult(data.images[0]);
                if (displayUser) {
                    setUser({ ...displayUser, coins: data.remainingCoins });
                }
                setCurrentUsage(prev => prev + 1);

                const newGen = {
                    id: data.generationId || Date.now(),
                    image_url: data.images[0],
                    prompt: "Face Swap",
                    mode: "faceswap",
                    provider: "agnes",
                    model: "agnes-image-2.5-flash",
                    timestamp: new Date().toISOString()
                };
                setHistory(prev => [newGen, ...prev]);
            } else {
                const isRetryable = data.retryable !== false && res.status !== 422;
                setGenError(data.error || "Please wait a moment and try again.");
                setGenRetryable(isRetryable);
                if (isRetryable) setRetryCooldown(4);
            }
        } catch (err) {
            setGenError("Connection hiccup — please wait a few seconds and try again. No coins were deducted.");
            setGenRetryable(true);
            setRetryCooldown(4);
        } finally {
            setIsSwapping(false);
        }
    };

    const selectedPack = selectedPackage === proMaxPlan.id
        ? proMaxPlan
        : coinPacks.find(p => p.id === selectedPackage);
    const finalPrice = selectedPack ? getDiscountedPrice(selectedPack.price) : 0;

    return (
        <div className="min-h-screen flex text-blue-950 pt-20 bg-white">
            {/* Dashboard Navigation (Responsive) */}
            {/* Desktop Sidebar */}
            <aside className="w-80 bg-white border-r border-blue-50 p-10 hidden lg:flex flex-col fixed h-[calc(100vh-80px)] top-20 left-0">
                <div className="space-y-12 flex-1">
                    <div className="space-y-4">
                        <h3 className="text-[10px] font-black uppercase tracking-[0.3em] text-blue-900/30 ml-4">Workspace</h3>
                        <nav className="space-y-2">
                            <div className="px-4 space-y-1">
                                <button onClick={() => setActiveTab('studio')} className={`w-full p-4 rounded-2xl flex items-center gap-4 transition-all ${activeTab === 'studio' ? 'bg-blue-600 text-white font-bold shadow-[0_10px_20px_rgba(37,99,235,0.15)]' : 'text-blue-900/50 hover:text-blue-600 hover:bg-blue-50'}`}>
                                    <span className="text-xl">✨</span>
                                    <span className="text-[10px] uppercase tracking-[0.2em]">Studio</span>
                                </button>
                                <button onClick={() => setActiveTab('faceswap')} className={`w-full p-4 rounded-2xl flex items-center gap-4 transition-all ${activeTab === 'faceswap' ? 'bg-blue-600 text-white font-bold shadow-[0_10px_20px_rgba(37,99,235,0.15)]' : 'text-blue-900/50 hover:text-blue-600 hover:bg-blue-50'}`}>
                                    <span className="text-xl">🎭</span>
                                    <span className="text-[10px] uppercase tracking-[0.2em]">Face Swap</span>
                                </button>
                                <button onClick={() => setActiveTab('history')} className={`w-full p-4 rounded-2xl flex items-center gap-4 transition-all ${activeTab === 'history' ? 'bg-blue-600 text-white font-bold shadow-[0_10px_20px_rgba(37,99,235,0.15)]' : 'text-blue-900/50 hover:text-blue-600 hover:bg-blue-50'}`}>
                                    <span className="text-xl">🕰️</span>
                                    <span className="text-[10px] uppercase tracking-[0.2em]">History</span>
                                </button>
                                <button onClick={() => setActiveTab('billing')} className={`w-full p-4 rounded-2xl flex items-center gap-4 transition-all ${activeTab === 'billing' ? 'bg-blue-600 text-white font-bold shadow-[0_10px_20px_rgba(37,99,235,0.15)]' : 'text-blue-900/50 hover:text-blue-600 hover:bg-blue-50'}`}>
                                    <span className="text-xl">💳</span>
                                    <span className="text-[10px] uppercase tracking-[0.2em]">Buy Coins</span>
                                </button>
                                <button onClick={() => setActiveTab('payments')} className={`w-full p-4 rounded-2xl flex items-center gap-4 transition-all ${activeTab === 'payments' ? 'bg-blue-600 text-white font-bold shadow-[0_10px_20px_rgba(37,99,235,0.15)]' : 'text-blue-900/50 hover:text-blue-600 hover:bg-blue-50'}`}>
                                    <span className="text-xl">💸</span>
                                    <span className="text-[10px] uppercase tracking-[0.2em]">Payments</span>
                                </button>
                                <button onClick={() => setActiveTab('referral')} className={`w-full p-4 rounded-2xl flex items-center gap-4 transition-all ${activeTab === 'referral' ? 'bg-blue-600 text-white font-bold shadow-[0_10px_20px_rgba(37,99,235,0.15)]' : 'text-blue-900/50 hover:text-blue-600 hover:bg-blue-50'}`}>
                                    <span className="text-xl">🤝</span>
                                    <span className="text-[10px] uppercase tracking-[0.2em]">Referral</span>
                                </button>
                            </div>
                        </nav>
                    </div>

                    <div className="space-y-4">
                        <h3 className="text-[10px] font-black uppercase tracking-[0.3em] text-blue-900/30 ml-4">Account</h3>
                        <div className="p-4 border-t border-blue-50">
                            <div className="p-6 rounded-3xl border border-blue-100 bg-blue-50/30 space-y-6">
                                <div className="flex items-center gap-4">
                                    <div className="w-12 h-12 rounded-full bg-blue-600 text-white flex items-center justify-center font-black">
                                        {(displayUser?.name?.[0] || displayUser?.email?.[0] || 'U').toUpperCase()}
                                    </div>
                                    <div>
                                        <p className="text-blue-950 text-sm font-bold tracking-tight line-clamp-1">{displayUser?.name || 'User'}</p>
                                        <p className="text-[9px] font-black uppercase tracking-widest text-blue-600">Elite Account</p>
                                    </div>
                                </div>
                                <div className="h-[2px] bg-blue-100 rounded-full overflow-hidden">
                                    <div className="h-full w-[85%] bg-blue-600"></div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="pt-10 border-t border-blue-50 flex justify-between items-center text-[10px] font-black text-blue-900/20 uppercase tracking-widest">
                    <span>CORE 2.0.4</span>
                    <div className="flex gap-1">
                        <div className="w-1 h-1 rounded-full bg-blue-500"></div>
                        <div className="w-1 h-1 rounded-full bg-blue-500 animate-pulse"></div>
                    </div>
                </div>
            </aside>

            {/* Mobile Bottom Navigation */}
            <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-blue-50 z-50 flex items-center justify-around p-2 lg:hidden shadow-[0_-10px_30px_rgba(0,0,0,0.05)]">
                <button
                    onClick={() => setActiveTab('studio')}
                    className={`flex flex-col items-center gap-1 p-2 transition-all ${activeTab === 'studio' ? 'text-blue-600' : 'text-blue-900/30'}`}
                >
                    <span className="text-xl">✨</span>
                    <span className="text-[8px] font-black uppercase tracking-widest">Studio</span>
                </button>
                <button
                    onClick={() => setActiveTab('faceswap')}
                    className={`flex flex-col items-center gap-1 p-2 transition-all ${activeTab === 'faceswap' ? 'text-blue-600' : 'text-blue-900/30'}`}
                >
                    <span className="text-xl">🎭</span>
                    <span className="text-[8px] font-black uppercase tracking-widest">Swap</span>
                </button>
                <button
                    onClick={() => setActiveTab('history')}
                    className={`flex flex-col items-center gap-1 p-2 transition-all ${activeTab === 'history' ? 'text-blue-600' : 'text-blue-900/30'}`}
                >
                    <span className="text-xl">🕰️</span>
                    <span className="text-[8px] font-black uppercase tracking-widest">Logs</span>
                </button>
                <button
                    onClick={() => setActiveTab('billing')}
                    className={`flex flex-col items-center gap-1 p-2 transition-all ${activeTab === 'billing' ? 'text-blue-600' : 'text-blue-900/30'}`}
                >
                    <span className="text-xl">💳</span>
                    <span className="text-[8px] font-black uppercase tracking-widest">Buy Coins</span>
                </button>
                <button
                    onClick={() => setActiveTab('payments')}
                    className={`flex flex-col items-center gap-1 p-2 transition-all ${activeTab === 'payments' ? 'text-blue-600' : 'text-blue-900/30'}`}
                >
                    <span className="text-xl">💸</span>
                    <span className="text-[8px] font-black uppercase tracking-widest">Vault</span>
                </button>
                <button
                    onClick={() => setActiveTab('referral')}
                    className={`flex flex-col items-center gap-1 p-2 transition-all ${activeTab === 'referral' ? 'text-blue-600' : 'text-blue-900/30'}`}
                >
                    <span className="text-xl">🤝</span>
                    <span className="text-[8px] font-black uppercase tracking-widest">Refer</span>
                </button>
            </nav>

            {/* Main Stage */}
            <main className="flex-1 lg:ml-80 p-6 md:p-16 pb-32 lg:pb-16">
                <div className="max-w-6xl mx-auto space-y-16 animate-slide-up">
                    {activeTab === 'studio' ? (
                        <div className="space-y-16">
                            <div className="flex flex-col md:flex-row md:items-center justify-between gap-10 pb-12 border-b border-blue-50">
                                <div className="space-y-2">
                                    <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-blue-950">AI Image <span className="text-blue-600">Studio</span></h1>
                                    <p className="text-[10px] font-black text-blue-900/30 uppercase tracking-[0.3em]">Create beautiful photos with AI</p>
                                </div>
                                <div className="flex flex-col items-end gap-3">
                                    <div className="flex flex-wrap items-center gap-4">
                                        <button
                                            onClick={handleClaimBonus}
                                            disabled={!bonusStatus.canClaim || isClaimingBonus}
                                            className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-sm transition-all ${bonusStatus.canClaim ? 'bg-blue-600 text-white hover:bg-blue-700 animate-pulse' : 'bg-gray-50 text-blue-900/30'}`}
                                        >
                                            <span>🎁</span> {isClaimingBonus ? "Claiming..." : bonusStatus.canClaim ? "Claim Free Coin" : `${bonusStatus.message}: ${bonusStatus.timeRemaining}`}
                                        </button>
                                        <button
                                            onClick={() => setActiveTab('referral')}
                                            className="flex items-center gap-2 px-5 py-2.5 bg-green-50 text-green-700 border border-green-200 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-sm hover:bg-green-100 transition-all"
                                        >
                                            <span>🤝</span> Refer & Earn 6 Coins
                                        </button>
                                        <div className="flex flex-col items-end gap-1">
                                            <div className="flex items-center gap-5 bg-blue-50/50 p-2 pr-8 rounded-2xl border border-blue-100">
                                                {isProMax ? (
                                                    <div className="px-4 py-2 bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-lg shadow-amber-400/20">👑 Pro Max Unlimited</div>
                                                ) : (
                                                    <div className="px-4 py-2 bg-yellow-500 text-white rounded-xl text-[10px] font-black uppercase tracking-widest shadow-lg shadow-yellow-500/20">🪙 {displayUser?.coins || 0} Coins</div>
                                                )}
                                                <span className="text-xs font-black uppercase tracking-widest text-blue-950">{isProMax ? 'Pro Max (1 Month)' : `${displayUser?.package || 'Starter'} Plan`}</span>
                                            </div>
                                        </div>
                                    </div>
                                    {claimMessage.text && (
                                        <p className={`text-[9px] font-black uppercase tracking-widest animate-slide-up-fade ${claimMessage.type === 'success' ? 'text-green-600' : 'text-red-500'}`}>
                                            {claimMessage.type === 'success' ? '✅' : '❌'} {claimMessage.text}
                                        </p>
                                    )}
                                </div>
                            </div>




                            <div className="grid lg:grid-cols-11 gap-8 md:gap-16">
                                {/* Left Side: Controls */}
                                <div className="lg:col-span-5 space-y-12">


                                    <div className="space-y-6">
                                        <label className="text-[10px] font-black uppercase tracking-[0.3em] text-blue-900/30 ml-1">1. Choose AI Speed</label>
                                        <div className="grid grid-cols-2 gap-4">
                                            <button
                                                onClick={() => setProvider('gradio')}
                                                className={`p-4 rounded-2xl border-2 transition-all flex flex-col items-center gap-2 ${provider === 'gradio' ? 'border-blue-600 bg-blue-50/50' : 'border-blue-50 bg-white hover:border-blue-200'}`}
                                            >
                                                <span className="text-xl">🦾</span>
                                                <div className="text-center">
                                                    <p className="text-[10px] font-black uppercase tracking-widest text-blue-950">{NAME_MAP.providers.gradio}</p>
                                                    <p className="text-[8px] font-bold text-blue-600">Regular Speed</p>
                                                </div>
                                            </button>
                                            <button
                                                onClick={() => setProvider('agnes')}
                                                className={`p-4 rounded-2xl border-2 transition-all flex flex-col items-center gap-2 ${provider === 'agnes' ? 'border-blue-600 bg-blue-50/50' : 'border-blue-50 bg-white hover:border-blue-200'}`}
                                            >
                                                <span className="text-xl">💎</span>
                                                <div className="text-center">
                                                    <p className="text-[10px] font-black uppercase tracking-widest text-blue-950">{NAME_MAP.providers.agnes}</p>
                                                    <p className="text-[8px] font-bold text-blue-600">Best Quality</p>
                                                </div>
                                            </button>
                                        </div>
                                    </div>

                                    {provider === 'agnes' && (
                                        <div className="space-y-4 animate-fade-in-down">
                                            <label className="text-[10px] font-black uppercase tracking-[0.3em] text-blue-900/30 ml-1">2. Choose Result Quality</label>
                                            <div className="grid grid-cols-3 gap-3">
                                                {[
                                                    { id: 'agnes-image-2.5-flash', label: 'Best Quality', sub: 'Ultra HD ⭐' },
                                                    { id: 'agnes-image-2.1-flash', label: 'Balanced', sub: 'Sharp ✨' },
                                                    { id: 'agnes-image-2.0-flash', label: 'Fast Mode', sub: 'Quick ⚡' },
                                                ].map((tier) => (
                                                    <button
                                                        key={tier.id}
                                                        type="button"
                                                        onClick={() => setSelectedModel(tier.id)}
                                                        className={`p-3.5 rounded-2xl border-2 transition-all duration-300 text-center flex flex-col items-center gap-1 ${
                                                            selectedModel === tier.id
                                                                ? 'border-blue-600 bg-blue-50/70 shadow-sm'
                                                                : 'border-blue-50 bg-white hover:border-blue-200'
                                                        }`}
                                                    >
                                                        <span className="text-[10px] font-black uppercase tracking-wider text-blue-950">{tier.label}</span>
                                                        <span className="text-[9px] font-bold text-blue-600">{tier.sub}</span>
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    <div className="space-y-6">
                                        <label className="text-[10px] font-black uppercase tracking-[0.3em] text-blue-900/30 ml-1">{provider === 'agnes' ? '3' : '2'}. Select Style</label>
                                        <div className="grid grid-cols-2 gap-4">
                                            <button
                                                onClick={() => handleSelectMode('bikini')}
                                                disabled={!isProMax && (displayUser?.coins || 0) < 2}
                                                className={`p-6 rounded-[2rem] border-2 transition-all flex flex-col items-center gap-3 ${!isProMax && (displayUser?.coins || 0) < 2 ? 'opacity-40 cursor-not-allowed bg-gray-50 border-gray-100' : selectedMode === 'bikini' ? 'border-blue-600 bg-blue-50/50' : 'border-blue-50 bg-white hover:border-blue-200'}`}
                                            >
                                                <span className="text-2xl">👙</span>
                                                <div className="text-center">
                                                    <p className="text-[10px] font-black uppercase tracking-widest text-blue-950">Bikini Mode</p>
                                                    <p className="text-[9px] font-bold text-blue-600">{isProMax ? 'Unlimited' : '2 Coins'}</p>
                                                </div>
                                            </button>
                                            <button
                                                onClick={() => handleSelectMode('nude')}
                                                disabled={!isProMax && (displayUser?.coins || 0) < 6}
                                                className={`p-6 rounded-[2rem] border-2 transition-all flex flex-col items-center gap-3 ${!isProMax && (displayUser?.coins || 0) < 6 ? 'opacity-40 cursor-not-allowed bg-gray-50 border-gray-100' : selectedMode === 'nude' ? 'border-blue-600 bg-blue-50/50' : 'border-blue-50 bg-white hover:border-blue-200'}`}
                                            >
                                                <span className="text-2xl">🔥</span>
                                                <div className="text-center">
                                                    <p className="text-[10px] font-black uppercase tracking-widest text-blue-950">Nude Mode</p>
                                                    <p className="text-[9px] font-bold text-blue-600">{isProMax ? 'Unlimited' : '6 Coins'}</p>
                                                </div>
                                            </button>
                                        </div>
                                    </div>

                                    <div className="space-y-6">
                                        <div className="flex items-center justify-between ml-1">
                                            <label className="text-[10px] font-black uppercase tracking-[0.3em] text-blue-900/30">{provider === 'agnes' ? '4' : '3'}. Upload Your Photo</label>
                                            {previewUrl && <button onClick={() => setInputImage(null)} className="text-[9px] font-black text-red-500 uppercase tracking-widest hover:opacity-70 transition-colors">Reset</button>}
                                        </div>
                                        <div className={`relative group aspect-[3/4] rounded-[3rem] border-2 border-dashed transition-all duration-500 cursor-pointer overflow-hidden ${previewUrl ? 'border-blue-200 bg-blue-50/30' : 'border-blue-100 hover:border-blue-300 hover:bg-blue-50/50'}`}>
                                            {previewUrl ? (
                                                <img src={previewUrl} className="w-full h-full object-cover animate-fade-in" alt="Source" />
                                            ) : (
                                                <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-12 space-y-6">
                                                    <div className="w-20 h-20 bg-blue-50 rounded-[2rem] flex items-center justify-center text-4xl group-hover:scale-110 group-hover:-rotate-3 transition-transform duration-500 text-blue-600">🖼️</div>
                                                    <div className="space-y-2">
                                                        <p className="text-xs font-black uppercase tracking-[0.2em] text-blue-950">Tap to Select Photo</p>
                                                        <p className="text-[10px] text-blue-900/30 font-bold uppercase tracking-widest leading-relaxed">Choose a clear photo for the best results.</p>
                                                    </div>
                                                    <input
                                                        type="file"
                                                        onChange={(e) => {
                                                            if ((displayUser?.coins || 0) === 0) {
                                                                alert("You have 0 coins. Redirecting to plans to recharge...");
                                                                router.push('/pricing');
                                                                return;
                                                            }
                                                            setInputImage(e.target.files[0]);
                                                        }}
                                                        className="absolute inset-0 opacity-0 cursor-pointer"
                                                        accept="image/*"
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <div className="space-y-3 text-left">
                                        <div className="flex items-center justify-between ml-1">
                                            <label className="text-[10px] font-black uppercase tracking-[0.3em] text-blue-900/30">
                                                {provider === 'agnes' ? '5' : '4'}. {isGenerating ? 'Live Progress' : 'Custom Request'}
                                            </label>
                                            {!isGenerating && (
                                                <span className="text-[9px] font-black text-blue-950/30 uppercase tracking-widest">
                                                    {prompt.length}/200
                                                </span>
                                            )}
                                        </div>

                                        {isGenerating ? (
                                            <div className="relative p-4 rounded-2xl border border-blue-100 bg-white shadow-lg overflow-hidden transition-all duration-500">
                                                <div className="absolute inset-0 opacity-15 animate-mix-gradient pointer-events-none" />
                                                <div className="relative z-10 space-y-3">
                                                    <div className="flex items-center justify-between gap-3">
                                                        <div className="flex items-center gap-2.5">
                                                            <span className="w-2.5 h-2.5 rounded-full animate-mix-gradient shrink-0 shadow-sm" />
                                                            <span className="text-xs font-black text-blue-950 tracking-tight">
                                                                {elapsedSeconds < 2.5
                                                                    ? 'Starting AI Process...'
                                                                    : elapsedSeconds < 10
                                                                    ? 'Creating Your Image...'
                                                                    : elapsedSeconds < 25
                                                                    ? 'Refining Photo Details...'
                                                                    : elapsedSeconds < 55
                                                                    ? 'High Traffic — Using Backup AI Server...'
                                                                    : 'Almost Done — Finishing HD Result...'}
                                                            </span>
                                                        </div>
                                                        <span className="px-2.5 py-1 rounded-xl bg-blue-950 text-white font-mono text-[11px] font-black tabular-nums shadow-sm">
                                                            {elapsedSeconds.toFixed(1)}s
                                                        </span>
                                                    </div>
                                                    <div className="w-full h-2.5 bg-blue-50 rounded-full overflow-hidden p-0.5 border border-blue-100">
                                                        <div
                                                            className="h-full rounded-full animate-mix-gradient transition-all duration-300 ease-out"
                                                            style={{ width: `${Math.min(95, Math.max(12, 12 + elapsedSeconds * 4.5))}%` }}
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="relative">
                                                <input
                                                    type="text"
                                                    maxLength={200}
                                                    value={prompt}
                                                    onChange={(e) => setPrompt(e.target.value)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter' && inputImage && !isGenerating) {
                                                            e.preventDefault();
                                                            handleGenerate();
                                                        }
                                                    }}
                                                    className="w-full h-12 bg-white border border-blue-100 rounded-2xl px-4 text-xs sm:text-sm font-medium text-blue-950 placeholder:text-blue-950/30 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-100/60 transition-all shadow-sm"
                                                    placeholder="Optional 1-line note (e.g. red bikini, soft lighting)..."
                                                />
                                            </div>
                                        )}
                                    </div>

                                    <button
                                        onClick={handleGenerate}
                                        disabled={isGenerating || !inputImage}
                                        className="group relative w-full h-20 bg-blue-600 text-white rounded-[2rem] font-black text-xs uppercase tracking-[0.4em] hover:bg-blue-700 transition-all active:scale-[0.98] disabled:opacity-30 overflow-hidden shadow-2xl shadow-blue-600/10"
                                    >
                                        <span className="relative z-10">{isGenerating ? "Creating Your Photo..." : "Create Photo Now"}</span>
                                        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-[1500ms]"></div>
                                    </button>

                                    {genError && (
                                        genRetryable ? (
                                            <div className="p-5 rounded-2xl bg-amber-50/80 border border-amber-200/80 text-amber-950 text-center space-y-3 shadow-sm">
                                                <div className="flex items-center justify-center gap-2 text-xs font-black uppercase tracking-wider text-amber-700">
                                                    <span>⏳</span>
                                                    <span>Please Wait & Try Again</span>
                                                </div>
                                                <p className="text-xs font-semibold text-amber-900/80 leading-relaxed">{genError}</p>
                                                <button
                                                    type="button"
                                                    onClick={handleGenerate}
                                                    disabled={isGenerating || retryCooldown > 0}
                                                    className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-blue-700 transition-all disabled:opacity-50"
                                                >
                                                    {retryCooldown > 0 ? `Wait ${retryCooldown}s...` : 'Try Again Now 🔄'}
                                                </button>
                                            </div>
                                        ) : (
                                            <div className="p-4 rounded-2xl bg-red-50 border border-red-100 text-red-600 text-xs font-bold text-center leading-relaxed">
                                                {genError}
                                            </div>
                                        )
                                    )}
                                </div>

                                {/* Right Side: Display */}
                                <div className="lg:col-span-6 space-y-12">
                                    <div className="space-y-6">
                                        <label className="text-[10px] font-black uppercase tracking-[0.3em] text-blue-900/30 ml-1">{provider === 'agnes' ? '6' : '5'}. Your Final Photo</label>
                                        <div className="aspect-[3/4] glass rounded-[3rem] border-blue-100 flex items-center justify-center relative overflow-hidden group shadow-2xl shadow-blue-900/[0.03]">
                                            {isGenerating ? (
                                                <div className="text-center space-y-8 z-10 px-8 w-full max-w-xs">
                                                    <div className="relative w-36 h-36 mx-auto">
                                                        <div className="absolute inset-0 rounded-full animate-mix-gradient opacity-20 blur-xl" />
                                                        <div className="absolute inset-0 border-4 border-blue-50 rounded-full" />
                                                        <div className="absolute inset-0 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
                                                        <div className="absolute inset-0 flex flex-col items-center justify-center">
                                                            <span className="font-mono font-black text-2xl text-blue-950 tabular-nums">{elapsedSeconds.toFixed(1)}s</span>
                                                            <span className="text-[8px] font-black uppercase tracking-widest text-blue-600">Working</span>
                                                        </div>
                                                    </div>
                                                    <div className="space-y-3">
                                                        <p className="text-xs font-black uppercase tracking-[0.35em] text-blue-600 animate-pulse">
                                                            {elapsedSeconds < 2.5 ? 'Starting Process' : elapsedSeconds < 8 ? 'Creating Photo' : 'Refining HD'}
                                                        </p>
                                                        <div className="w-full h-2 bg-blue-50 rounded-full overflow-hidden">
                                                            <div
                                                                className="h-full rounded-full animate-mix-gradient transition-all duration-300 ease-out"
                                                                style={{ width: `${Math.min(95, Math.max(12, 12 + elapsedSeconds * 4.5))}%` }}
                                                            />
                                                        </div>
                                                        <p className="text-[10px] text-blue-950/40 font-bold uppercase tracking-widest">Please wait while AI builds your photo</p>
                                                    </div>
                                                </div>
                                            ) : generatedImages.length > 0 ? (
                                                <>
                                                    <img src={generatedImages[0]} className="w-full h-full object-cover animate-fade-in" alt="Result" />
                                                    <div className="absolute inset-x-12 bottom-12 flex gap-4">
                                                        <button
                                                            onClick={() => handleDownload(generatedImages[0])}
                                                            className="flex-1 py-2.5 bg-blue-600 text-white rounded-3xl font-black text-xs flex items-center justify-center uppercase tracking-widest hover:scale-105 transition-all shadow-2xl shadow-blue-600/20"
                                                        >
                                                            Download Photo
                                                        </button>
                                                        <button onClick={() => setGeneratedImages([])} className="w-20 h-20 bg-red-50 border border-red-100 text-red-500 rounded-3xl flex items-center justify-center hover:bg-red-500 hover:text-white transition-all shadow-xl shadow-red-500/10">🗑️</button>
                                                    </div>
                                                </>
                                            ) : (
                                                <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-16 space-y-8">
                                                    <img
                                                        src="https://images.unsplash.com/photo-1614728263952-84ea256f9479?auto=format&fit=crop&q=80&w=1000"
                                                        className="absolute inset-0 w-full h-full object-cover opacity-5 grayscale group-hover:opacity-10 transition-opacity duration-1000"
                                                        alt="Awaiting"
                                                    />
                                                    <div className="relative z-10 space-y-6 opacity-40 group-hover:opacity-100 transition-all duration-700 group-hover:scale-110">
                                                        <div className="w-24 h-24 bg-blue-50 rounded-[2.5rem] flex items-center justify-center mx-auto text-5xl group-hover:rotate-12 transition-transform shadow-lg shadow-blue-950/5 text-blue-600">✨</div>
                                                        <div className="space-y-2">
                                                            <p className="text-xs font-black uppercase tracking-[0.4em] text-blue-950">Your Photo Result</p>
                                                            <p className="text-[10px] text-blue-950/30 font-bold uppercase tracking-widest leading-relaxed">Everything is ready. Just click Create now.</p>
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-6">
                                        <div className="p-8 glass rounded-[2.5rem] border-blue-100 space-y-4 shadow-sm">
                                            <h4 className="text-[10px] font-black uppercase tracking-widest text-blue-950/20">Latency</h4>
                                            <div className="text-2xl font-black tracking-tighter text-blue-950">0.8s <span className="text-[10px] text-blue-600 ml-2">ULTRA</span></div>
                                        </div>
                                        <div className="p-8 glass rounded-[2.5rem] border-blue-100 space-y-4 shadow-sm">
                                            <h4 className="text-[10px] font-black uppercase tracking-widest text-blue-950/20">Security</h4>
                                            <div className="text-2xl font-black tracking-tighter text-blue-950">Active <span className="text-[10px] text-blue-600 ml-2">PRO</span></div>
                                        </div>
                                    </div>
                                </div >
                                <Link href="/dashboard?tab=referral" className="block p-8 bg-gradient-to-br from-blue-600 to-blue-700 rounded-[3rem] text-white shadow-2xl shadow-blue-600/20 hover:scale-[1.01] transition-transform group">
                                    <div className="flex items-center justify-between">
                                        <div className="space-y-2">
                                            <p className="text-[10px] font-black uppercase tracking-widest text-blue-50/80">Referral Program</p>
                                            <h3 className="text-2xl font-black tracking-tighter leading-tight">
                                                Invite friends, get <span className="text-blue-100">Free Credits.</span>
                                            </h3>
                                        </div>
                                        <div className="w-16 h-16 bg-white/10 backdrop-blur-md text-white rounded-2xl flex items-center justify-center text-3xl group-hover:rotate-12 transition-transform border border-white/10">🤝</div>
                                    </div>
                                </Link>
                            </div >
                        </div>
                    ) : activeTab === 'faceswap' ? (
                        <div className="space-y-12">
                            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-8 border-b border-blue-50">
                                <div className="space-y-2">
                                    <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-blue-950">
                                        {faceSwapTool === 'faceswap' ? 'Face ' : faceSwapTool === 'remover' ? 'Mask ' : 'HD Color & '}
                                        <span className="text-blue-600">
                                            {faceSwapTool === 'faceswap' ? 'Swap' : faceSwapTool === 'remover' ? 'Eraser' : 'Clear'}
                                        </span>
                                    </h1>
                                    <p className="text-[10px] font-black text-blue-900/30 uppercase tracking-[0.3em]">
                                        {faceSwapTool === 'faceswap'
                                            ? 'Perfect 1:1 Identity Transfer'
                                            : faceSwapTool === 'remover'
                                                ? 'Clean Face & Mask Removal'
                                                : 'Sharp Ultra-HD Photo Enhancer'}
                                    </p>
                                </div>
                                <div className="grid grid-cols-3 gap-2 p-1.5 bg-blue-50/70 rounded-2xl border border-blue-100">
                                    <button
                                        type="button"
                                        onClick={() => { setFaceSwapTool('faceswap'); setGenError(''); }}
                                        className={`px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all ${faceSwapTool === 'faceswap' ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20' : 'text-blue-950/60 hover:text-blue-950'}`}
                                    >
                                        🔄 Face Swap
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => { setFaceSwapTool('remover'); setGenError(''); }}
                                        className={`px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all ${faceSwapTool === 'remover' ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20' : 'text-blue-950/60 hover:text-blue-950'}`}
                                    >
                                        🧼 Mask Eraser
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => { setFaceSwapTool('enhance'); setGenError(''); }}
                                        className={`px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all ${faceSwapTool === 'enhance' ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20' : 'text-blue-950/60 hover:text-blue-950'}`}
                                    >
                                        🌈 Enhancer
                                    </button>
                                </div>
                            </div>

                            {faceSwapTool === 'faceswap' ? (
                            <>
                            {/* How it works */}
                            <div className="p-8 glass rounded-[3rem] border-blue-100 flex flex-col md:flex-row gap-8 items-center bg-blue-50/30 shadow-sm">
                                <div className="flex-1 space-y-4">
                                    <h3 className="text-lg font-black text-blue-950 tracking-tight">How it works</h3>
                                    <p className="text-sm text-blue-900/60 leading-relaxed font-bold">
                                        Upload a clear photo of the face you want to use (Source), and the body/scene you want to place it on (Target). The AI will seamlessly swap the face while matching lighting, skin tone, and pose.
                                    </p>
                                    <div className="inline-block px-4 py-2 bg-blue-100/50 text-blue-600 font-black text-[10px] uppercase tracking-widest rounded-xl">
                                        Cost: 2 Coins / Swap
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 md:gap-4 opacity-90 pt-4 md:pt-0">
                                    <div className="flex flex-col items-center gap-2">
                                        <div className="w-16 h-16 md:w-20 md:h-20 rounded-2xl overflow-hidden border-2 border-white shadow-lg bg-blue-50">
                                            <img src="/examples/source_face.png" alt="Source" className="w-full h-full object-cover" />
                                        </div>
                                        <span className="text-[8px] font-black uppercase tracking-widest text-blue-900/50">Face</span>
                                    </div>
                                    <span className="text-xl text-blue-900/20 font-black">+</span>
                                    <div className="flex flex-col items-center gap-2">
                                        <div className="w-16 h-16 md:w-20 md:h-20 rounded-2xl overflow-hidden border-2 border-white shadow-lg bg-blue-50">
                                            <img src="/examples/target_body.png" alt="Target" className="w-full h-full object-cover top-object" style={{objectPosition: 'top'}} />
                                        </div>
                                        <span className="text-[8px] font-black uppercase tracking-widest text-blue-900/50">Body</span>
                                    </div>
                                    <span className="text-xl text-blue-600 font-black">→</span>
                                    <div className="flex flex-col items-center gap-2">
                                        <div className="w-20 h-20 md:w-24 md:h-24 rounded-2xl overflow-hidden border-4 border-blue-500 shadow-xl shadow-blue-500/20 md:scale-110 bg-blue-50">
                                            <img src="/examples/result_swap.png" alt="Result" className="w-full h-full object-cover top-object" style={{objectPosition: 'top'}} />
                                        </div>
                                        <span className="text-[8px] font-black uppercase tracking-widest text-blue-600 md:mt-1">Result</span>
                                    </div>
                                </div>
                            </div>

                            <div className="grid lg:grid-cols-12 gap-12 lg:gap-16 items-start">
                                <div className="lg:col-span-7 space-y-12">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                        {/* Source Face */}
                                        <div className="space-y-6">
                                            <label className="text-[10px] font-black uppercase tracking-[0.3em] text-blue-900/30 ml-1">1. Source Face</label>
                                            <div className="relative group">
                                                <div className={`aspect-square w-full rounded-[2.5rem] border-2 border-dashed ${fsSourcePreview ? 'border-blue-500 bg-blue-50/50' : 'border-blue-200 bg-blue-50/20 group-hover:bg-blue-50/50 group-hover:border-blue-300'} flex flex-col items-center justify-center p-8 text-center transition-all overflow-hidden relative cursor-pointer`}>
                                                    {fsSourcePreview ? (
                                                        <>
                                                            <img src={fsSourcePreview} className="absolute inset-0 w-full h-full object-cover rounded-[2.3rem]" alt="Source Face" />
                                                            <div className="absolute inset-0 bg-blue-900/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                                                <span className="bg-white text-blue-900 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-xl">Change Face</span>
                                                            </div>
                                                        </>
                                                    ) : (
                                                        <div className="space-y-4">
                                                            <div className="w-16 h-16 mx-auto bg-white rounded-2xl shadow-sm border border-blue-100 flex items-center justify-center text-3xl group-hover:scale-110 transition-transform">👤</div>
                                                            <div className="space-y-1">
                                                                <p className="text-xs font-black text-blue-950">Upload Face</p>
                                                                <p className="text-[9px] text-blue-900/40 uppercase tracking-widest font-bold">Clear front-facing</p>
                                                            </div>
                                                        </div>
                                                    )}
                                                    <input
                                                        type="file"
                                                        accept="image/*"
                                                        className="absolute inset-0 opacity-0 cursor-pointer"
                                                        onChange={(e) => {
                                                            const file = e.target.files[0];
                                                            if (file) {
                                                                setFsSource(file);
                                                                setFsSourcePreview(URL.createObjectURL(file));
                                                            }
                                                        }}
                                                    />
                                                </div>
                                            </div>
                                        </div>

                                        {/* Target Body */}
                                        <div className="space-y-6">
                                            <label className="text-[10px] font-black uppercase tracking-[0.3em] text-blue-900/30 ml-1">2. Target Body</label>
                                            <div className="relative group">
                                                <div className={`aspect-square w-full rounded-[2.5rem] border-2 border-dashed ${fsTargetPreview ? 'border-blue-500 bg-blue-50/50' : 'border-blue-200 bg-blue-50/20 group-hover:bg-blue-50/50 group-hover:border-blue-300'} flex flex-col items-center justify-center p-8 text-center transition-all overflow-hidden relative cursor-pointer`}>
                                                    {fsTargetPreview ? (
                                                        <>
                                                            <img src={fsTargetPreview} className="absolute inset-0 w-full h-full object-cover rounded-[2.3rem]" alt="Target Body" />
                                                            <div className="absolute inset-0 bg-blue-900/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                                                <span className="bg-white text-blue-900 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-xl">Change Body</span>
                                                            </div>
                                                        </>
                                                    ) : (
                                                        <div className="space-y-4">
                                                            <div className="w-16 h-16 mx-auto bg-white rounded-2xl shadow-sm border border-blue-100 flex items-center justify-center text-3xl group-hover:scale-110 transition-transform">👗</div>
                                                            <div className="space-y-1">
                                                                <p className="text-xs font-black text-blue-950">Upload Target</p>
                                                                <p className="text-[9px] text-blue-900/40 uppercase tracking-widest font-bold">Base image</p>
                                                            </div>
                                                        </div>
                                                    )}
                                                    <input
                                                        type="file"
                                                        accept="image/*"
                                                        className="absolute inset-0 opacity-0 cursor-pointer"
                                                        onChange={(e) => {
                                                            const file = e.target.files[0];
                                                            if (file) {
                                                                setFsTarget(file);
                                                                setFsTargetPreview(URL.createObjectURL(file));
                                                            }
                                                        }}
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    <button
                                        onClick={handleFaceSwap}
                                        disabled={isSwapping || !fsSource || !fsTarget}
                                        className="group relative w-full h-20 bg-blue-600 text-white rounded-[2rem] font-black text-xs uppercase tracking-[0.4em] hover:bg-blue-700 transition-all active:scale-[0.98] disabled:opacity-30 overflow-hidden shadow-2xl shadow-blue-600/10"
                                    >
                                        <span className="relative z-10">{isSwapping ? "Swapping Faces..." : "Swap Face Now"}</span>
                                        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-[1500ms]"></div>
                                    </button>
                                    
                                    {genError && (
                                        genRetryable ? (
                                            <div className="p-5 rounded-2xl bg-amber-50/80 border border-amber-200/80 text-amber-950 text-center space-y-3 shadow-sm">
                                                <div className="flex items-center justify-center gap-2 text-xs font-black uppercase tracking-wider text-amber-700">
                                                    <span>⏳</span>
                                                    <span>Please Wait & Try Again</span>
                                                </div>
                                                <p className="text-xs font-semibold text-amber-900/80 leading-relaxed">{genError}</p>
                                                <button
                                                    type="button"
                                                    onClick={handleFaceSwap}
                                                    disabled={isSwapping || retryCooldown > 0}
                                                    className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-blue-700 transition-all disabled:opacity-50"
                                                >
                                                    {retryCooldown > 0 ? `Wait ${retryCooldown}s...` : 'Try Again Now 🔄'}
                                                </button>
                                            </div>
                                        ) : (
                                            <div className="p-4 rounded-2xl bg-red-50 border border-red-100 text-red-600 text-xs font-bold text-center leading-relaxed">
                                                {genError}
                                            </div>
                                        )
                                    )}
                                </div>

                                {/* Right Side: Display */}
                                <div className="lg:col-span-5 space-y-6">
                                    <label className="text-[10px] font-black uppercase tracking-[0.3em] text-blue-900/30 ml-1">3. Your Final Photo</label>
                                    <div className="aspect-[3/4] glass rounded-[3rem] border-blue-100 flex items-center justify-center relative overflow-hidden group shadow-2xl shadow-blue-900/[0.03]">
                                        {isSwapping ? (
                                            <div className="text-center space-y-10 z-10 px-12">
                                                <div className="relative w-40 h-40 mx-auto">
                                                    <div className="absolute inset-0 border-4 border-blue-50 rounded-full"></div>
                                                    <div className="absolute inset-0 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                                                    <div className="absolute -inset-4 border border-blue-100 rounded-full animate-pulse"></div>
                                                    <div className="absolute inset-0 flex items-center justify-center font-black text-3xl text-blue-600 tracking-tighter">AI</div>
                                                </div>
                                                <div className="space-y-4">
                                                    <p className="text-sm font-black uppercase tracking-[0.5em] text-blue-600 animate-pulse">Processing</p>
                                                    <p className="text-[10px] text-blue-950/30 font-bold uppercase tracking-widest leading-relaxed">Perfectly blending identity...</p>
                                                </div>
                                            </div>
                                        ) : fsResult ? (
                                            <>
                                                <img src={fsResult} className="w-full h-full object-cover animate-fade-in" alt="Face Swap Result" />
                                                <div className="absolute inset-x-12 bottom-12 flex gap-4">
                                                    <button
                                                        onClick={() => handleDownload(fsResult)}
                                                        className="flex-1 py-2.5 bg-blue-600 text-white rounded-3xl font-black text-xs flex items-center justify-center uppercase tracking-widest hover:scale-105 transition-all shadow-2xl shadow-blue-600/20"
                                                    >
                                                        Download
                                                    </button>
                                                </div>
                                            </>
                                        ) : (
                                            <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-16 space-y-8">
                                                <div className="relative z-10 space-y-6 opacity-40">
                                                    <div className="w-24 h-24 bg-blue-50 rounded-[2.5rem] flex items-center justify-center mx-auto text-5xl text-blue-600">🎭</div>
                                                    <div className="space-y-2">
                                                        <p className="text-xs font-black uppercase tracking-[0.4em] text-blue-950">Awaiting Input</p>
                                                        <p className="text-[10px] text-blue-950/30 font-bold uppercase tracking-widest leading-relaxed">Upload both photos and click Swap.</p>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                            </>
                            ) : (
                            <div className="grid lg:grid-cols-12 gap-12 lg:gap-16 items-start">
                                <div className="lg:col-span-7 space-y-8">
                                    <div className="space-y-6">
                                        <div className="flex items-center justify-between ml-1">
                                            <label className="text-[10px] font-black uppercase tracking-[0.3em] text-blue-900/30">
                                                1. Upload Your Photo ({faceSwapTool === 'enhance' ? (isProMax ? 'Unlimited' : '1 Coin') : (isProMax ? 'Unlimited' : '2 Coins')})
                                            </label>
                                            {previewUrl && <button onClick={() => setInputImage(null)} className="text-[9px] font-black text-red-500 uppercase tracking-widest hover:opacity-70 transition-colors">Reset</button>}
                                        </div>
                                        <div className={`relative group aspect-[3/4] rounded-[3rem] border-2 border-dashed transition-all duration-500 cursor-pointer overflow-hidden ${previewUrl ? 'border-blue-200 bg-blue-50/30' : 'border-blue-100 hover:border-blue-300 hover:bg-blue-50/50'}`}>
                                            {previewUrl ? (
                                                <img src={previewUrl} className="w-full h-full object-cover animate-fade-in" alt="Source" />
                                            ) : (
                                                <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-12 space-y-6">
                                                    <div className="w-20 h-20 bg-blue-50 rounded-[2rem] flex items-center justify-center text-4xl group-hover:scale-110 group-hover:-rotate-3 transition-transform duration-500 text-blue-600">
                                                        {faceSwapTool === 'remover' ? '🧼' : '🌈'}
                                                    </div>
                                                    <div className="space-y-2">
                                                        <p className="text-xs font-black uppercase tracking-[0.2em] text-blue-950">Tap to Select Photo</p>
                                                        <p className="text-[10px] text-blue-900/30 font-bold uppercase tracking-widest leading-relaxed">
                                                            {faceSwapTool === 'remover' ? 'Upload a photo with a mask or sticker to clean.' : 'Upload a blurry or dull photo to enhance in HD.'}
                                                        </p>
                                                    </div>
                                                    <input
                                                        type="file"
                                                        onChange={(e) => {
                                                            if (!isProMax && (displayUser?.coins || 0) === 0) {
                                                                alert("You have 0 coins. Redirecting to plans to recharge...");
                                                                router.push('/pricing');
                                                                return;
                                                            }
                                                            setInputImage(e.target.files[0]);
                                                        }}
                                                        className="absolute inset-0 opacity-0 cursor-pointer"
                                                        accept="image/*"
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <div className="space-y-3 text-left">
                                        <label className="text-[10px] font-black uppercase tracking-[0.3em] text-blue-900/30 ml-1">2. Optional Note</label>
                                        <input
                                            type="text"
                                            value={prompt}
                                            onChange={(e) => setPrompt(e.target.value)}
                                            maxLength={200}
                                            placeholder={faceSwapTool === 'remover' ? 'Optional note (e.g. natural skin tone)' : 'Optional note (e.g. crisp outdoor lighting)'}
                                            className="w-full px-6 py-4 bg-white border-2 border-blue-50 rounded-2xl text-xs font-bold text-blue-950 focus:outline-none focus:border-blue-600"
                                        />
                                    </div>

                                    <button
                                        onClick={() => handleGenerate(null, faceSwapTool)}
                                        disabled={isGenerating || !inputImage}
                                        className="group relative w-full h-20 bg-blue-600 text-white rounded-[2rem] font-black text-xs uppercase tracking-[0.4em] hover:bg-blue-700 transition-all active:scale-[0.98] disabled:opacity-30 overflow-hidden shadow-2xl shadow-blue-600/10"
                                    >
                                        <span className="relative z-10">
                                            {isGenerating
                                                ? `Processing (${elapsedSeconds}s)...`
                                                : faceSwapTool === 'remover'
                                                    ? 'Remove Mask Now'
                                                    : 'Enhance Photo Now'}
                                        </span>
                                    </button>

                                    {genError && (
                                        <div className="p-4 rounded-2xl bg-red-50 border border-red-100 text-red-600 text-xs font-bold text-center leading-relaxed">
                                            {genError}
                                        </div>
                                    )}
                                </div>

                                <div className="lg:col-span-5 space-y-6">
                                    <label className="text-[10px] font-black uppercase tracking-[0.3em] text-blue-900/30 ml-1">3. Your Final Photo</label>
                                    <div className="aspect-[3/4] glass rounded-[3rem] border-blue-100 flex items-center justify-center relative overflow-hidden group shadow-2xl shadow-blue-900/[0.03]">
                                        {isGenerating ? (
                                            <div className="text-center space-y-8 z-10 px-12">
                                                <div className="relative w-32 h-32 mx-auto">
                                                    <div className="absolute inset-0 border-4 border-blue-50 rounded-full"></div>
                                                    <div className="absolute inset-0 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                                                    <div className="absolute inset-0 flex items-center justify-center font-black text-2xl text-blue-600">{elapsedSeconds}s</div>
                                                </div>
                                                <p className="text-xs font-black uppercase tracking-[0.4em] text-blue-600 animate-pulse">Generating</p>
                                            </div>
                                        ) : generatedImages.length > 0 ? (
                                            <>
                                                <img src={generatedImages[0]} className="w-full h-full object-cover animate-fade-in" alt="Result" />
                                                <div className="absolute inset-x-12 bottom-12 flex gap-4">
                                                    <button
                                                        onClick={() => handleDownload(generatedImages[0])}
                                                        className="flex-1 py-2.5 bg-blue-600 text-white rounded-3xl font-black text-xs flex items-center justify-center uppercase tracking-widest hover:scale-105 transition-all shadow-2xl shadow-blue-600/20"
                                                    >
                                                        Download
                                                    </button>
                                                </div>
                                            </>
                                        ) : (
                                            <div className="text-center p-12 space-y-4 opacity-40">
                                                <div className="text-5xl">{faceSwapTool === 'remover' ? '🧼' : '🌈'}</div>
                                                <p className="text-xs font-black uppercase tracking-[0.3em] text-blue-950">Awaiting Photo</p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                            )}
                        </div>
                    ) : activeTab === 'history' ? (
                        <div className="space-y-12">
                            <header className="flex flex-col md:flex-row md:items-center justify-between gap-10 pb-12 border-b border-blue-50">
                                <div className="space-y-2">
                                    <h1 className="text-4xl font-black tracking-tighter text-blue-950">Generation <span className="text-blue-600">Archive</span></h1>
                                    <p className="text-[10px] font-black text-blue-900/30 uppercase tracking-[0.3em]">All the photos you have created</p>
                                </div>
                                <button onClick={fetchHistory} className="px-6 py-2.5 bg-blue-50 text-blue-600 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-blue-100 transition-all">Refresh logs</button>
                            </header>

                            {isLoadingHistory ? (
                                <div className="flex justify-center py-20">
                                    <div className="w-10 h-10 border-4 border-blue-50 border-t-blue-600 rounded-full animate-spin"></div>
                                </div>
                            ) : history.length > 0 ? (
                                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-8">
                                    {history.map((item) => (
                                        <div key={item.id} className="group relative aspect-[3/4] rounded-[2rem] overflow-hidden border border-blue-50 shadow-lg hover:-translate-y-2 transition-all bg-slate-100">
                                            <img src={item.image_url} alt={item.prompt || 'Generated photo'} className="w-full h-full object-cover" />
                                            {/* Always visible bottom bar with Download button */}
                                            <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 bg-gradient-to-t from-blue-950/95 via-blue-950/75 to-transparent flex flex-col gap-2">
                                                <div className="flex justify-between items-center gap-2">
                                                    <p className="text-[9px] font-black text-white/80 uppercase tracking-widest truncate">
                                                        {item.mode === 'remover' ? 'Mask Eraser' : item.mode === 'enhance' ? 'HD Color & Clear' : `${item.mode} Mode`}
                                                    </p>
                                                    <p className="text-[8px] text-white/60 font-bold shrink-0">{new Date(item.timestamp).toLocaleDateString()}</p>
                                                </div>
                                                <div className="flex gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDownload(item.image_url, `xip-${item.mode || 'photo'}-${item.id}.png`)}
                                                        className="flex-1 py-2.5 px-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-lg shadow-blue-600/30 active:scale-95 transition-all"
                                                    >
                                                        <span>⬇️</span>
                                                        <span>Download</span>
                                                    </button>
                                                    {item.prompt && (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                navigator.clipboard.writeText(item.prompt);
                                                                alert("Prompt copied to clipboard!");
                                                            }}
                                                            className="px-3 py-2.5 bg-white/15 backdrop-blur-sm text-white rounded-xl text-[10px] hover:bg-white/25 transition-colors"
                                                            title="Copy Prompt"
                                                        >
                                                            📋
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                            {/* Always visible delete button - top right corner */}
                                            <button
                                                type="button"
                                                onClick={() => handleDelete(item.id)}
                                                className="absolute top-3 right-3 w-9 h-9 bg-red-500 hover:bg-red-600 text-white rounded-xl flex items-center justify-center text-sm shadow-lg transition-all hover:scale-110 active:scale-95 z-10"
                                                title="Delete"
                                            >
                                                🗑️
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="py-20 text-center space-y-6">
                                    <div className="text-5xl opacity-20">📭</div>
                                    <p className="text-blue-950/20 font-black uppercase tracking-widest text-xs">No photos found in your history.</p>
                                </div>
                            )}
                        </div>
                    ) : activeTab === 'payments' ? (
                        <div className="space-y-12">
                            <header className="flex flex-col md:flex-row md:items-center justify-between gap-10 pb-12 border-b border-blue-50">
                                <div className="space-y-2">
                                    <h1 className="text-4xl font-black tracking-tighter text-blue-950">Payment <span className="text-blue-600">Logs</span></h1>
                                    <p className="text-[10px] font-black text-blue-900/30 uppercase tracking-[0.3em]">Check the status of your coin payments</p>
                                </div>
                                <button onClick={fetchUserPayments} className="px-6 py-2.5 bg-blue-50 text-blue-600 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-blue-100 transition-all">Update logs</button>
                            </header>

                            {isLoadingPayments ? (
                                <div className="flex justify-center py-20">
                                    <div className="w-10 h-10 border-4 border-blue-50 border-t-blue-600 rounded-full animate-spin"></div>
                                </div>
                            ) : userPayments.length > 0 ? (
                                <div className="bg-white border border-blue-50 rounded-[2.5rem] overflow-hidden shadow-2xl shadow-blue-950/[0.02] animate-slide-up">
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left">
                                            <thead className="bg-blue-50/50 border-b border-blue-50">
                                                <tr>
                                                    <th className="p-6 text-[10px] font-black uppercase tracking-widest text-blue-950/40">Coins Pack</th>
                                                    <th className="p-6 text-[10px] font-black uppercase tracking-widest text-blue-950/40">Value</th>
                                                    <th className="p-6 text-[10px] font-black uppercase tracking-widest text-blue-950/40">Status</th>
                                                    <th className="p-6 text-[10px] font-black uppercase tracking-widest text-blue-950/40 text-right">Timestamp</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-blue-50/50">
                                                {userPayments.map(p => (
                                                    <tr key={p.id} className="hover:bg-blue-50/30 transition-colors">
                                                        <td className="p-6">
                                                            <div className="font-black text-blue-950 text-sm uppercase tracking-tight">{p.package}</div>
                                                        </td>
                                                        <td className="p-6">
                                                            <div className="font-bold text-blue-600 text-sm">Rs {p.amount}</div>
                                                        </td>
                                                        <td className="p-6">
                                                            <span className={`px-4 py-1.5 rounded-full text-[9px] font-black uppercase tracking-widest ${p.status === 'approved' ? 'bg-green-50 text-green-600 border border-green-100' :
                                                                p.status === 'pending' ? 'bg-yellow-50 text-yellow-600 border border-yellow-100' :
                                                                    'bg-red-50 text-red-600 border border-red-100'
                                                                }`}>
                                                                {p.status}
                                                            </span>
                                                        </td>
                                                        <td className="p-6 text-right">
                                                            <div className="text-[10px] font-black text-blue-900/30 uppercase">{new Date(p.timestamp).toLocaleDateString()}</div>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            ) : (
                                <div className="py-20 text-center space-y-6">
                                    <div className="text-5xl opacity-20">💸</div>
                                    <p className="text-blue-950/20 font-black uppercase tracking-widest text-xs">No transaction records detected.</p>
                                </div>
                            )}
                        </div>
                    ) : activeTab === 'referral' ? (
                        <div className="space-y-12 pb-10">
                            <header className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-8 border-b border-blue-50">
                                <div className="space-y-2">
                                    <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-blue-950">Invite &amp; <span className="text-blue-600">Earn 6 Coins</span></h1>
                                    <p className="text-[10px] font-black text-blue-900/30 uppercase tracking-[0.3em]">Instant reward when your friend signs up</p>
                                </div>
                                <div className="flex items-center gap-3">
                                    <div className="px-5 py-2.5 bg-green-50 text-green-700 rounded-2xl text-[10px] font-black uppercase tracking-widest border border-green-100">
                                        +6 Coins / Signup
                                    </div>
                                </div>
                            </header>

                            <div className="grid lg:grid-cols-12 gap-8 md:gap-12">
                                {/* Left Side: Sharing Card + Guidelines */}
                                <div className="lg:col-span-7 space-y-8">
                                    <div className="relative group overflow-hidden p-8 md:p-12 bg-gradient-to-br from-blue-600 to-blue-700 rounded-[3rem] text-white shadow-2xl shadow-blue-600/20">
                                        <div className="absolute top-0 right-0 w-64 h-64 bg-white/5 rounded-full -mr-20 -mt-20 blur-3xl group-hover:bg-white/10 transition-all duration-700"></div>
                                        <div className="absolute bottom-0 left-0 w-40 h-40 bg-blue-400/10 rounded-full -ml-10 -mb-10 blur-2xl"></div>

                                        <div className="relative z-10 space-y-8">
                                            <div className="space-y-3">
                                                <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/10 backdrop-blur-md rounded-full border border-white/10 text-[9px] font-black uppercase tracking-widest text-blue-50">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse"></span>
                                                    Instant 6 Coins Per Signup
                                                </div>
                                                <h3 className="text-3xl md:text-5xl font-black tracking-tighter leading-tight">
                                                    Invite 1 Friend,<br className="hidden md:block" /> Get <span className="text-blue-100">6 Coins Instantly.</span>
                                                </h3>
                                                <p className="text-sm md:text-base font-medium text-blue-50/85 leading-relaxed max-w-md">
                                                    Share your link with friends. As soon as they sign up using your link, 6 coins are added straight to your account — no purchase required!
                                                </p>
                                            </div>

                                            <div className="space-y-4">
                                                <label className="text-[10px] font-black uppercase tracking-[0.2em] text-white/40 ml-1">Your Personal Invitation Link</label>
                                                <div className="flex flex-col sm:flex-row gap-3">
                                                    <div className="flex-1 bg-white/10 backdrop-blur-md border border-white/10 rounded-2xl px-6 py-4 text-xs font-bold truncate flex items-center">
                                                        {displayUser?.referral_code ? (
                                                            `${isMounted ? window.location.origin : ''}?ref=${displayUser.referral_code}`
                                                        ) : (
                                                            <div className="flex items-center gap-3 w-full">
                                                                <span className="opacity-40 italic">Initializing link...</span>
                                                                <button
                                                                    onClick={() => { refreshUser(); fetchUser(); }}
                                                                    className="ml-auto text-[9px] font-black text-blue-500 hover:text-blue-600 bg-blue-500/10 px-3 py-1.5 rounded-full"
                                                                >
                                                                    SYNC NOW
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="flex gap-2">
                                                        <button
                                                            onClick={() => {
                                                                if (displayUser?.referral_code && isMounted) {
                                                                    handleCopy(`${window.location.origin}?ref=${displayUser.referral_code}`, 'ref');
                                                                }
                                                            }}
                                                            disabled={!displayUser?.referral_code}
                                                            className="flex-1 sm:flex-none px-8 py-4 bg-white text-blue-600 rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-white shadow-lg active:scale-95 transition-all flex items-center justify-center min-w-[120px] disabled:opacity-50"
                                                        >
                                                            {copiedField === 'ref' ? 'Copied!' : 'Copy'}
                                                        </button>
                                                        {isMounted && navigator.share && (
                                                            <button
                                                                onClick={() => {
                                                                    navigator.share({
                                                                        title: 'XIP AI - Free AI Studio',
                                                                        text: 'Join XIP AI with my invite link!',
                                                                        url: `${window.location.origin}?ref=${displayUser.referral_code}`
                                                                    }).catch(() => { });
                                                                }}
                                                                className="w-14 h-14 bg-white/20 backdrop-blur-md text-white rounded-2xl flex items-center justify-center hover:bg-white/30 transition-all border border-white/10"
                                                            >
                                                                📤
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Stats Row */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                                        <div className="p-8 border border-blue-50 rounded-[2.5rem] bg-white group hover:border-blue-200 transition-all">
                                            <div className="flex items-center justify-between mb-4">
                                                <p className="text-[10px] font-black uppercase tracking-widest text-blue-900/30">Verified Invites</p>
                                                <div className="w-8 h-8 rounded-xl bg-blue-50 flex items-center justify-center text-sm group-hover:scale-110 transition-transform">👥</div>
                                            </div>
                                            <div className="flex items-baseline gap-2">
                                                <p className="text-4xl font-black tracking-tighter text-blue-950">{displayUser?.referral_count || 0}</p>
                                                <span className="text-[10px] font-black text-blue-600 uppercase">Friends</span>
                                            </div>
                                        </div>
                                        <div className="p-8 border border-blue-50 rounded-[2.5rem] bg-white group hover:border-blue-200 transition-all">
                                            <div className="flex items-center justify-between mb-4">
                                                <p className="text-[10px] font-black uppercase tracking-widest text-blue-900/30">Coins Earned</p>
                                                <div className="w-8 h-8 rounded-xl bg-yellow-50 flex items-center justify-center text-sm group-hover:scale-110 transition-transform">🪙</div>
                                            </div>
                                            <div className="flex items-baseline gap-2">
                                                <p className="text-4xl font-black tracking-tighter text-blue-950">{(displayUser?.referral_rewarded_count ?? displayUser?.referral_count ?? 0) * 6}</p>
                                                <span className="text-[10px] font-black text-blue-600 uppercase">Total Coins</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Clear Step-by-Step Guidelines */}
                                    <div className="p-8 border border-blue-100 rounded-[2.5rem] bg-blue-50/30 space-y-6">
                                        <div className="flex items-center justify-between">
                                            <div>
                                                <p className="text-[10px] font-black uppercase tracking-[0.25em] text-blue-600">Guidelines</p>
                                                <h3 className="text-xl font-black tracking-tight text-blue-950">How You Get 6 Coins</h3>
                                            </div>
                                            <span className="px-3 py-1 bg-white border border-blue-100 rounded-full text-[9px] font-black uppercase tracking-widest text-blue-600">3 Simple Steps</span>
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                            <div className="bg-white p-5 rounded-2xl border border-blue-50 space-y-2">
                                                <div className="w-8 h-8 rounded-xl bg-blue-600 text-white font-black text-xs flex items-center justify-center">1</div>
                                                <p className="text-xs font-black text-blue-950">Share Link</p>
                                                <p className="text-[11px] font-medium text-blue-900/60 leading-relaxed">Copy your personal link above and send it on WhatsApp or Telegram.</p>
                                            </div>
                                            <div className="bg-white p-5 rounded-2xl border border-blue-50 space-y-2">
                                                <div className="w-8 h-8 rounded-xl bg-blue-600 text-white font-black text-xs flex items-center justify-center">2</div>
                                                <p className="text-xs font-black text-blue-950">Friend Signs Up</p>
                                                <p className="text-[11px] font-medium text-blue-900/60 leading-relaxed">Your friend opens your link and registers with a fresh Google account.</p>
                                            </div>
                                            <div className="bg-white p-5 rounded-2xl border border-blue-50 space-y-2">
                                                <div className="w-8 h-8 rounded-xl bg-green-600 text-white font-black text-xs flex items-center justify-center">3</div>
                                                <p className="text-xs font-black text-blue-950">Get +6 Coins</p>
                                                <p className="text-[11px] font-medium text-blue-900/60 leading-relaxed">6 coins are added automatically — good for 3 Bikini/FaceSwap or 1 Nude photo!</p>
                                            </div>
                                        </div>

                                        <div className="bg-white/90 p-4 rounded-2xl border border-amber-100 flex items-start gap-3">
                                            <span className="text-base mt-0.5">🛡️</span>
                                            <p className="text-[11px] font-bold text-blue-950/70 leading-relaxed">
                                                <span className="font-black text-blue-950">Important Rules:</span> Only genuine new users count. Creating fake or multiple accounts on the same phone/IP or inviting yourself will automatically block the 6-coin reward.
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                {/* Right Side: Reward Breakdown & Invited Members */}
                                <div className="lg:col-span-5 space-y-8">
                                    <div className="p-8 border border-blue-50 rounded-[3rem] bg-blue-50/20 backdrop-blur-sm space-y-6">
                                        <div className="flex justify-between items-center">
                                            <div className="space-y-1">
                                                <p className="text-[10px] font-black uppercase tracking-[0.3em] text-blue-900/40">Reward Per Invite</p>
                                                <h3 className="text-3xl font-black tracking-tighter text-blue-950">
                                                    +6 <span className="text-blue-600">Coins</span>
                                                </h3>
                                            </div>
                                            <div className="text-[10px] font-black text-green-700 uppercase tracking-widest bg-green-50 px-3 py-1.5 rounded-full border border-green-100">
                                                Instant Credit
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-2 gap-3">
                                            <div className="bg-white p-4 rounded-2xl border border-blue-50">
                                                <p className="text-[9px] font-black uppercase tracking-widest text-blue-900/40">1 Invite =</p>
                                                <p className="text-sm font-black text-blue-950 mt-1">3 Bikini / Swap Photos</p>
                                            </div>
                                            <div className="bg-white p-4 rounded-2xl border border-blue-50">
                                                <p className="text-[9px] font-black uppercase tracking-widest text-blue-900/40">1 Invite =</p>
                                                <p className="text-sm font-black text-blue-950 mt-1">1 Nude Mode Photo</p>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="bg-blue-950 rounded-[3rem] p-8 md:p-10 text-white space-y-6 shadow-2xl shadow-blue-950/20">
                                        <div className="flex items-center justify-between pb-5 border-b border-white/10">
                                            <div className="flex items-center gap-4">
                                                <div className="w-10 h-10 bg-white/10 rounded-xl flex items-center justify-center text-xl">👥</div>
                                                <div className="space-y-0.5">
                                                    <p className="text-[10px] font-black uppercase tracking-widest text-white/40">Invited Members</p>
                                                    <p className="text-[11px] font-bold text-white/90">{referrals.length} {referrals.length === 1 ? 'person' : 'people'} joined via your link</p>
                                                </div>
                                            </div>
                                            <button
                                                onClick={() => fetchReferrals()}
                                                disabled={isLoadingReferrals}
                                                className="px-3 py-1.5 rounded-lg bg-white/10 text-[9px] font-black uppercase tracking-widest text-blue-300 hover:bg-white/20 transition-colors disabled:opacity-50"
                                            >
                                                {isLoadingReferrals ? 'Loading...' : 'Refresh'}
                                            </button>
                                        </div>

                                        {referralError ? (
                                            <div className="py-10 text-center space-y-3">
                                                <p className="text-xs font-bold text-red-300">{referralError}</p>
                                                <button
                                                    onClick={() => fetchReferrals()}
                                                    className="px-4 py-2 bg-white/10 hover:bg-white/20 rounded-xl text-[10px] font-black uppercase tracking-widest text-white transition-all"
                                                >
                                                    Try Again
                                                </button>
                                            </div>
                                        ) : isLoadingReferrals && referrals.length === 0 ? (
                                            <div className="space-y-3">
                                                {[0, 1, 2].map((skeleton) => (
                                                    <div key={skeleton} className="h-14 rounded-2xl bg-white/5 animate-pulse" />
                                                ))}
                                            </div>
                                        ) : referrals.length > 0 ? (
                                            <div className="space-y-3 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
                                                {referrals.map((ref, idx) => (
                                                    <div key={idx} className="group flex justify-between items-center bg-white/5 hover:bg-white/10 p-4 rounded-2xl border border-white/5 transition-all gap-3">
                                                        <div className="flex items-center gap-3 min-w-0">
                                                            <div className="w-8 h-8 rounded-full bg-blue-500/20 flex items-center justify-center text-[10px] font-black text-blue-300 shrink-0">
                                                                {ref.email[0].toUpperCase()}
                                                            </div>
                                                            <div className="min-w-0">
                                                                <div className="text-[11px] font-bold text-white/90 truncate">{ref.email}</div>
                                                                <div className="text-[9px] font-bold text-white/40">
                                                                    {new Date(ref.timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <span className={`px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-wider shrink-0 ${
                                                            ref.status === 'blocked'
                                                                ? 'bg-red-500/20 text-red-300'
                                                                : 'bg-green-500/20 text-green-300'
                                                        }`}>
                                                            {ref.status === 'blocked' ? 'Blocked' : '+6 Coins'}
                                                        </span>
                                                    </div>
                                                ))}
                                            </div>
                                        ) : (
                                            <div className="py-12 text-center space-y-3 opacity-60">
                                                <div className="text-4xl">💎</div>
                                                <p className="text-[11px] font-black uppercase tracking-widest">No invited members yet</p>
                                                <p className="text-[10px] text-white/50">Share your invite link above — each friend who signs up gives you +6 coins.</p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    ) : activeTab === 'billing' ? (
                        <div className="space-y-12">
                            <header className="flex flex-col md:flex-row md:items-center justify-between gap-10 pb-12 border-b border-blue-50">
                                <div className="space-y-2">
                                    <h1 className="text-4xl font-black tracking-tighter text-blue-950">Buy <span className="text-blue-600">Coins</span></h1>
                                    <p className="text-[10px] font-black text-blue-900/30 uppercase tracking-[0.3em]">Purchase credits to create more photos</p>
                                </div>
                                {selectedPackage && (
                                    <button onClick={() => setSelectedPackage(null)} className="px-6 py-2.5 bg-blue-50 text-blue-600 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-blue-100 transition-all">← Back to Plans</button>
                                )}
                            </header>

                            {paymentMessage.text && (
                                <div className={`max-w-7xl mx-auto p-6 rounded-[2rem] border animate-fade-in-down mb-8 ${paymentMessage.type === 'success' ? 'bg-green-50 border-green-100 text-green-700' : 'bg-red-50 border-red-100 text-red-700'}`}>
                                    <div className="flex items-center gap-4">
                                        <div className={`w-10 h-10 rounded-2xl flex items-center justify-center text-xl ${paymentMessage.type === 'success' ? 'bg-green-600 text-white' : 'bg-red-600 text-white'}`}>
                                            {paymentMessage.type === 'success' ? '✅' : '❌'}
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black uppercase tracking-widest opacity-40">System Notification</p>
                                            <p className="text-sm font-bold tracking-tight">{paymentMessage.text}</p>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {!selectedPackage ? (
                                <div className="space-y-10">
                                    {proMaxOfferActive && (
                                        <div
                                            onClick={() => setSelectedPackage(proMaxPlan.id)}
                                            className="relative overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-950 text-white p-8 md:p-10 border border-amber-400/30 shadow-2xl cursor-pointer hover:-translate-y-1 transition-all"
                                        >
                                            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8">
                                                <div className="space-y-4 max-w-2xl">
                                                    <span className="inline-block px-3.5 py-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-widest">
                                                        🔥 {proMaxPlan.badge}
                                                    </span>
                                                    <h2 className="text-3xl md:text-4xl font-black tracking-tighter">
                                                        {proMaxPlan.icon} {proMaxPlan.name} — <span className="text-amber-300">{proMaxPlan.headline}</span>
                                                    </h2>
                                                    <p className="text-blue-100/80 text-xs sm:text-sm font-medium leading-relaxed">
                                                        {proMaxPlan.description}
                                                    </p>
                                                    <div className="grid sm:grid-cols-2 gap-2 pt-1">
                                                        {proMaxPlan.features.map((feature) => (
                                                            <div key={feature} className="flex items-center gap-2 text-[11px] font-bold text-white/90">
                                                                <span className="text-amber-300">✓</span>
                                                                <span>{feature}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                                <div className="shrink-0 bg-white/10 border border-white/15 rounded-3xl p-6 space-y-4 min-w-[240px]">
                                                    {proMaxPlan.originalPrice && (
                                                        <p className="text-xs font-black line-through text-white/50">Rs {proMaxPlan.originalPrice.toLocaleString()}</p>
                                                    )}
                                                    <p className="text-3xl font-black tracking-tighter">Rs {proMaxPlan.price.toLocaleString()} <span className="text-xs text-amber-200 font-bold">/ 1 Month</span></p>
                                                    <div className="py-3 px-5 rounded-xl bg-amber-400 text-slate-950 text-center text-[10px] font-black uppercase tracking-widest">
                                                        Unlock Pro Max →
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 md:gap-8">
                                        {coinPacks.map((pack) => (
                                            <div
                                                key={pack.id}
                                                onClick={() => setSelectedPackage(pack.id)}
                                                className={`group relative p-6 md:p-8 rounded-[2.5rem] md:rounded-[3rem] transition-all cursor-pointer shadow-xl hover:-translate-y-2 border ${pack.id === '9_coins' ? 'bg-blue-600 border-blue-400 text-white' : pack.id === '25_coins' ? 'bg-purple-600 border-purple-400 text-white' : 'bg-white border-blue-50 hover:border-blue-200 text-blue-950'}`}
                                            >
                                                {pack.id === '9_coins' && <div className="absolute top-0 right-0 p-6 md:p-8 text-white/5 text-6xl md:text-8xl font-black -rotate-12 translate-x-5 -translate-y-5 md:translate-x-10 md:-translate-y-10">PRO</div>}
                                                {pack.id === '25_coins' && <div className="absolute top-0 right-0 p-6 md:p-8 text-white/5 text-6xl md:text-8xl font-black -rotate-12 translate-x-5 -translate-y-5 md:translate-x-10 md:-translate-y-10">ELITE</div>}
                                                <div className="space-y-6 md:space-y-8 relative z-10">
                                                    <div className="flex justify-between items-start">
                                                        <div className={`w-14 h-14 md:w-16 md:h-16 rounded-2xl flex items-center justify-center text-2xl md:text-3xl ${pack.id === '9_coins' || pack.id === '25_coins' ? 'bg-white/10' : 'bg-blue-50'}`}>{pack.icon}</div>
                                                        <div className="text-right">
                                                            <p className={`text-[10px] font-black uppercase tracking-widest ${pack.id === '9_coins' || pack.id === '25_coins' ? 'text-white/40' : 'text-blue-900/30'}`}>{pack.name}</p>
                                                            <div className="flex flex-col items-end">
                                                                {pack.originalPrice && (
                                                                    <span className={`text-[10px] line-through opacity-40 font-black italic`}>Rs {pack.originalPrice}</span>
                                                                )}
                                                                <p className="text-2xl md:text-3xl font-black tracking-tighter">Rs {pack.price}</p>
                                                                {pack.originalPrice && (
                                                                    <span className="text-[8px] font-black bg-white text-blue-600 px-2 py-0.5 rounded-full mt-1 animate-pulse">SAVE {Math.round((1 - pack.price / pack.originalPrice) * 100)}%</span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div>
                                                        <h3 className="text-xl md:text-2xl font-black tracking-tight">{pack.coins} Coins</h3>
                                                        <p className={`text-xs font-bold mt-2 ${pack.id === '9_coins' || pack.id === '25_coins' ? 'text-white/40' : 'text-blue-950/40'}`}>{pack.description}</p>
                                                    </div>
                                                    <ul className="space-y-3 md:space-y-4">
                                                        {pack.features.map((feature) => (
                                                            <li key={feature} className={`flex items-center gap-3 text-[10px] md:text-[11px] font-black uppercase tracking-widest ${pack.id === '9_coins' || pack.id === '25_coins' ? 'text-white/60' : 'text-blue-950/60'}`}>
                                                                <span className={`w-4 h-4 md:w-5 md:h-5 shrink-0 rounded-full flex items-center justify-center text-[8px] ${pack.id === '9_coins' || pack.id === '25_coins' ? 'bg-white/10 text-white' : 'bg-blue-50 text-blue-600'}`}>✓</span>
                                                                {feature.replace('Credits', 'Photos').replace('Queue', 'Speed').replace('Generation', 'Speed')}
                                                            </li>
                                                        ))}
                                                    </ul>
                                                    <div className={`py-4 md:py-5 text-center rounded-2xl font-black text-[10px] uppercase tracking-[0.2em] transition-all shadow-lg ${pack.id === '9_coins' || pack.id === '25_coins' ? 'bg-white text-blue-600 hover:bg-blue-50' : 'bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white'}`}>
                                                        Get Pack
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>

                                </div>
                            ) : (
                                <div className="max-w-2xl mx-auto space-y-12 animate-slide-up">
                                    <div className="p-10 bg-blue-50 rounded-[3rem] border border-blue-100 space-y-6">
                                        <div className="text-center">
                                            <div className="w-20 h-20 mx-auto bg-white rounded-3xl flex items-center justify-center text-4xl shadow-sm text-blue-600 mb-6">
                                                {selectedPack?.icon}
                                            </div>
                                            <div className="space-y-2">
                                                <h2 className="text-2xl font-black text-blue-950">{selectedPack?.name}</h2>
                                            </div>
                                        </div>

                                        <div className="pt-6 border-t border-blue-100/50 space-y-3">
                                            <div className="flex justify-between items-center">
                                                <span className="text-[10px] font-black text-blue-900/40 uppercase tracking-[0.2em]">Package Cost</span>
                                                <span className="text-sm font-black text-blue-950">Rs {selectedPack?.price}</span>
                                            </div>
                                            {promoData && (
                                                <div className="flex justify-between items-center">
                                                    <span className="text-[10px] font-black text-purple-600 uppercase tracking-[0.2em]">Promo Discount ({promoData.discount_percent}% OFF)</span>
                                                    <span className="text-sm font-black text-purple-600">- Rs {selectedPack?.price - finalPrice}</span>
                                                </div>
                                            )}
                                            <div className="flex justify-between items-center pt-2">
                                                <span className="text-[10px] font-black text-blue-950 uppercase tracking-[0.2em]">Total Price</span>
                                                <div className="flex items-center gap-3">
                                                    {promoData && <span className="text-sm font-black text-blue-950/30 line-through">Rs {selectedPack?.price}</span>}
                                                    <span className={`text-2xl font-black tracking-tighter ${promoData ? 'text-purple-600' : 'text-blue-600'}`}>Rs {finalPrice}</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Promo Code Section (only shown when an active promo code exists in Admin Panel) */}
                                    {hasActivePromo && (
                                    <div className="space-y-3">
                                        <label className="text-[10px] font-black text-blue-950/30 uppercase tracking-[0.3em] ml-2">🎟️ Have a Promo Code?</label>
                                        {promoStatus === 'valid' ? (
                                            <div className="flex flex-col sm:flex-row items-center justify-between bg-purple-50 border border-purple-100 rounded-2xl p-4 gap-4">
                                                <div className="flex items-center gap-3">
                                                    <span className="text-xl">🎉</span>
                                                    <div>
                                                        <p className="text-sm font-black text-purple-700 uppercase tracking-widest">{promoData?.code}</p>
                                                        <p className="text-[10px] font-bold text-purple-500 uppercase tracking-widest">{promoData?.discount_percent}% discount applied!</p>
                                                    </div>
                                                </div>
                                                <button onClick={handleRemovePromo} className="w-full sm:w-auto px-3 py-1.5 bg-white border border-purple-100 text-purple-500 rounded-xl text-[9px] font-black uppercase tracking-widest hover:bg-red-50 hover:text-red-500 hover:border-red-100 transition-all">Remove</button>
                                            </div>
                                        ) : (
                                            <div className="flex flex-col sm:flex-row gap-3">
                                                <input
                                                    type="text"
                                                    value={promoInput}
                                                    onChange={(e) => {
                                                        setPromoInput(e.target.value.toUpperCase());
                                                        if (promoStatus === 'invalid') { setPromoStatus(null); setPromoError(''); }
                                                    }}
                                                    onKeyDown={(e) => e.key === 'Enter' && handleApplyPromo()}
                                                    placeholder="ENTER CODE..."
                                                    className={`w-full sm:flex-1 px-5 py-4 bg-gray-50 border-2 rounded-2xl text-sm font-mono font-bold text-blue-950 outline-none transition-all ${promoStatus === 'invalid' ? 'border-red-200 bg-red-50' : 'border-transparent focus:border-purple-200 focus:bg-white'}`}
                                                />
                                                <button
                                                    onClick={handleApplyPromo}
                                                    disabled={promoStatus === 'checking' || !promoInput.trim()}
                                                    className="w-full sm:w-auto px-6 py-4 bg-purple-600 text-white rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-purple-700 transition-all disabled:opacity-50 shadow-lg shadow-purple-600/20"
                                                >
                                                    {promoStatus === 'checking' ? '⌛' : 'Apply'}
                                                </button>
                                            </div>
                                        )}
                                        {promoStatus === 'invalid' && promoError && (
                                            <p className="text-[10px] font-black text-red-500 uppercase tracking-widest ml-2">⚠️ {promoError}</p>
                                        )}
                                    </div>
                                    )}

                                    <form onSubmit={handlePaymentUpload} className="space-y-8 bg-white p-10 rounded-[3rem] border border-blue-100 shadow-2xl shadow-blue-950/[0.03]">
                                        <div className="space-y-6">
                                            <PaymentAccountsCard
                                                paymentInfo={paymentInfo}
                                                selectedMethod={paymentMethod}
                                                onSelectMethod={setPaymentMethod}
                                                copiedField={copiedField}
                                                onCopy={handleCopy}
                                            />

                                            <div className="space-y-4">
                                                <label className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-900/30 ml-2">Upload Payment Proof</label>
                                                <div className={`relative h-32 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center cursor-pointer transition-all ${paymentProof ? 'border-green-400 bg-green-50' : 'border-blue-100 hover:border-blue-300 hover:bg-blue-50'}`}>
                                                    <input
                                                        type="file"
                                                        onChange={(e) => setPaymentProof(e.target.files[0])}
                                                        accept="image/*"
                                                        className="absolute inset-0 opacity-0 cursor-pointer"
                                                        required
                                                    />
                                                    {paymentProof ? (
                                                        <div className="flex items-center gap-2 text-green-700">
                                                            <span className="text-xl">✅</span>
                                                            <span className="text-[10px] font-black uppercase tracking-widest">{paymentProof.name}</span>
                                                        </div>
                                                    ) : (
                                                        <div className="text-center space-y-2">
                                                            <span className="text-2xl block mb-2 opacity-50">📤</span>
                                                            <span className="text-[10px] font-black uppercase tracking-widest text-blue-900/30">Tap to upload screenshot</span>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        <button
                                            disabled={isUploading || !paymentProof}
                                            type="submit"
                                            className="w-full h-16 bg-blue-600 text-white rounded-2xl font-black text-xs uppercase tracking-[0.3em] hover:bg-blue-700 transition-all disabled:opacity-50 shadow-xl shadow-blue-600/10"
                                        >
                                            {isUploading ? "Verifying Payment..." : "Submit Payment"}
                                        </button>
                                    </form>
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="py-20 text-center space-y-6">
                            <div className="text-5xl opacity-20">🛡️</div>
                            <p className="text-blue-950/20 font-black uppercase tracking-widest text-xs">Terminal access restricted.</p>
                        </div>
                    )
                    }

                    {/* Limit Modal removed: all users with coins can generate without daily cap */}

                </div >
            </main >
        </div >
    );
}

export default function DashboardPage() {
    return (
        <Suspense fallback={
            <div className="min-h-screen flex items-center justify-center bg-white">
                <div className="w-12 h-12 border-4 border-blue-100 border-t-blue-600 rounded-full animate-spin"></div>
            </div>
        }>
            <DashboardContent />
        </Suspense>
    );
}
