'use client';
import { useState, useEffect } from 'react';

const notifications = [
    { text: "Someone from Karachi just bought 100 Coins! 👑", type: "payment" },
    { text: "New user from Lahore just signed up! ✨", type: "signup" },
    { text: "Admin just approved a new EasyPaisa payment! ✅", type: "admin" },
    { text: "User just earned 6 Free Coins via Referral! 🤝", type: "referral" },
    { text: "Someone just generated a Bikini Mode photo! 👙", type: "generation" },
    { text: "New Master Pack unlock from Islamabad! 💎", type: "payment" },
    { text: "Studio is currently processing active renders... ⚡", type: "system" },
    { text: "Daily Free Bonus: Claim your 1 Free Coin today! 🎁", type: "promo" },
];

export default function FomoNotification() {
    const [currentIndex, setCurrentIndex] = useState(-1);
    const [isVisible, setIsVisible] = useState(false);

    useEffect(() => {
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

    if (currentIndex === -1) return null;

    return (
        <div className={`fixed bottom-6 left-6 z-[90] transition-all duration-500 ease-out transform ${isVisible ? 'translate-y-0 opacity-100' : 'translate-y-8 opacity-0 pointer-events-none'}`}>
            <div className="bg-white/95 backdrop-blur-xl border border-blue-100 p-3.5 pr-4 rounded-2xl shadow-[0_16px_40px_rgba(15,23,42,0.08)] flex items-center gap-3.5 max-w-xs sm:max-w-sm">
                <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white text-base shadow-md shadow-blue-600/20 shrink-0">
                    {notifications[currentIndex].type === 'payment' ? '💰' :
                     notifications[currentIndex].type === 'referral' ? '🤝' :
                     notifications[currentIndex].type === 'signup' ? '🔥' : '✨'}
                </div>
                <div className="space-y-0.5 min-w-0">
                    <p className="text-[9px] font-black uppercase tracking-[0.2em] text-blue-600">Live Activity</p>
                    <p className="text-[11px] font-bold text-blue-950 tracking-tight leading-snug">
                        {notifications[currentIndex].text}
                    </p>
                </div>
                <button
                    type="button"
                    aria-label="Dismiss notification"
                    onClick={() => setIsVisible(false)}
                    className="text-blue-950/30 hover:text-blue-950 p-1 shrink-0 transition-colors"
                >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                </button>
            </div>
        </div>
    );
}
