'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function Footer() {
    const pathname = usePathname();
    const isAuthPage = pathname === '/login' || pathname === '/signup';

    return (
        <footer className="w-full pt-16 pb-36 md:py-24 px-4 sm:px-6 border-t border-blue-50 bg-blue-50/30">
            <div className="max-w-7xl mx-auto grid sm:grid-cols-2 md:grid-cols-4 gap-12 md:gap-16 text-center md:text-left">
                <div className="sm:col-span-2 space-y-6 md:space-y-8">
                    <div className="flex justify-center md:justify-start">
                        <img src="/logo.png" alt="XIP AI" width={48} height={48} className="h-12 w-auto" />
                    </div>
                    <p className="text-blue-950/50 font-medium leading-relaxed max-w-sm mx-auto md:mx-0 text-sm md:text-base">
                        Pushing the boundaries of generative aesthetics through research and design excellence. Join the vanguard of AI synthesis.
                    </p>
                </div>

                <div className="space-y-6 md:space-y-8">
                    <h4 className="text-blue-950 font-black uppercase tracking-widest text-[10px] md:text-xs">Resources</h4>
                    <ul className="space-y-3 md:space-y-4 text-blue-900/60 font-bold text-xs md:text-sm">
                        {!isAuthPage && (
                            <li><Link href="/pricing" className="hover:text-blue-600 transition-colors">Pricing</Link></li>
                        )}
                        <li><Link href="/support" className="hover:text-blue-600 transition-colors">Support</Link></li>
                        <li><Link href="/privacy" className="hover:text-blue-600 transition-colors">Privacy Policy</Link></li>
                    </ul>
                </div>

                <div className="space-y-6 md:space-y-8">
                    <h4 className="text-blue-950 font-black uppercase tracking-widest text-[10px] md:text-xs">Navigation</h4>
                    <ul className="space-y-3 md:space-y-4 text-blue-900/60 font-bold text-xs md:text-sm">
                        <li><Link href="/dashboard" className="hover:text-blue-600 transition-colors">Studio</Link></li>
                        <li><Link href="/profile" className="hover:text-blue-600 transition-colors">Account</Link></li>
                        <li><Link href="/login" className="hover:text-blue-600 transition-colors">Login</Link></li>
                    </ul>
                </div>
            </div>

            <div className="max-w-7xl mx-auto pt-12 md:pt-20 mt-12 md:mt-20 border-t border-blue-100 flex flex-col md:flex-row justify-between items-center gap-6 text-[9px] md:text-[10px] font-black text-blue-900/40 uppercase tracking-[0.2em] md:tracking-[0.3em] text-center">
                <p>© 2026 XIP AI. ALL RIGHTS RESERVED.</p>
                <div className="flex gap-6 md:gap-10">
                    <Link href="/privacy" className="hover:text-blue-600">Privacy Policy</Link>
                    <Link href="/terms" className="hover:text-blue-600">Terms of Service</Link>
                </div>
            </div>
        </footer>
    );
}
