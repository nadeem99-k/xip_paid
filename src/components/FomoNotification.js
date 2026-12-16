'use client';
import { useState, useEffect } from 'react';

const notifications = [
    { text: "Someone from Karachi just bought 100 Coins! 👑", type: "payment" },
    { text: "New user from Lahore just signed up! ✨", type: "signup" },
    { text: "Admin just approved a new EasyPaisa payment! ✅", type: "admin" },
    { text: "User just earned 6 Free Coins via Referral! 🤝", type: "referral" },
    { text: "Someone just enhanced a portrait in HD Color & Clear! ✨", type: "generation" },
    { text: "New Master Pack unlock from Islamabad! 💎", type: "payment" },
    { text: "Studio is currently processing active renders... ⚡", type: "system" },
    { text: "Daily Free Bonus: Claim your 1 Free Coin today! 🎁", type: "promo" },
];

const DISMISS_SESSION_KEY = 'xip_live_activity_dismissed';

export default function FomoNotification() {
    const [currentIndex, setCurrentIndex] = useState(-1);
    const [isVisible, setIsVisible] = useState(false);
    const [isDismissed, setIsDismissed] = useState(false);
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

    useEffect(() => {
        const handleMenuToggle = (e) => {
            setIsMobileMenuOpen(Boolean(e?.detail?.open));
        };
        window.addEventListener('xip:mobile-menu-toggle', handleMenuToggle);
        return () => window.removeEventListener('xip:mobile-menu-toggle', handleMenuToggle);
    }, []);

    useEffect(() => {
        try {
            if (sessionStorage.getItem(DISMISS_SESSION_KEY) === '1') {
                setIsDismissed(true);
                return;
            }
        } catch {
            // ignore
        }

        let nextTimer;
        let hideTimer;
        let cancelled = false;

        const scheduleNext = () => {
            const nextDelay = Math.floor(Math.random() * 15000) + 15000;
            nextTimer = setTimeout(() => {
                if (cancelled) return;
                setCurrentIndex(Math.floor(Math.random() * notifications.length));
                setIsVisible(true);

                hideTimer = setTimeout(() => {
                    if (!cancelled) setIsVisible(false);
                }, 5500);

                scheduleNext();
            }, nextDelay);
        };

        scheduleNext();
        return () => {
            cancelled = true;
            clearTimeout(nextTimer);
            clearTimeout(hideTimer);
        };
    }, []);

    const handleDismiss = () => {
        setIsVisible(false);
        setIsDismissed(true);
        try {
            sessionStorage.setItem(DISMISS_SESSION_KEY, '1');
        } catch {
            // ignore
        }
    };

    if (isDismissed || currentIndex === -1 || !isVisible || isMobileMenuOpen) return null;

    return (
        <div className="fixed top-[80px] left-3 right-3 sm:top-auto sm:bottom-6 sm:left-6 sm:right-auto z-[55] pointer-events-none flex justify-center sm:justify-start">
            <div className="pointer-events-auto bg-white/95 backdrop-blur-xl border border-blue-100 p-3 pr-2.5 rounded-2xl shadow-[0_16px_40px_rgba(15,23,42,0.12)] flex items-center gap-3 w-full max-w-[340px] sm:max-w-sm">
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white text-sm sm:text-base shadow-md shadow-blue-600/20 shrink-0">
                    {notifications[currentIndex].type === 'payment' ? '💰' :
                     notifications[currentIndex].type === 'referral' ? '🤝' :
                     notifications[currentIndex].type === 'signup' ? '🔥' : '✨'}
                </div>
                <div className="space-y-0.5 min-w-0 flex-1">
                    <p className="text-[9px] font-black uppercase tracking-[0.2em] text-blue-600">Live Activity</p>
                    <p className="text-[11px] font-bold text-blue-950 tracking-tight leading-snug">
                        {notifications[currentIndex].text}
                    </p>
                </div>
                <button
                    type="button"
                    aria-label="Dismiss notification"
                    onClick={handleDismiss}
                    className="w-8 h-8 rounded-xl flex items-center justify-center text-blue-950/50 hover:text-blue-950 hover:bg-blue-50 shrink-0 transition-colors cursor-pointer"
                >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                </button>
            </div>
        </div>
    );
}
