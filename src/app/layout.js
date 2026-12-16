'use client';
import "./globals.css";
import { Providers } from "./providers";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { usePathname } from "next/navigation";
import WhatsappFloatingIcon from "@/components/WhatsappFloatingIcon";
import BroadcastBanner from "@/components/BroadcastBanner";
import FomoNotification from "@/components/FomoNotification";
import PwaManager from "@/components/PwaManager";
import Head from 'next/head';

const HOMEPAGE_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'XIP AI',
  url: 'https://xippaid.cv/',
  applicationCategory: 'MultimediaApplication',
  operatingSystem: 'Web',
  description:
    'XIP AI is a premium AI image studio featuring Face Swap, HD Photo Clear, Mask Eraser, and photorealistic photo edits with fast 0.8s processing in your browser.',
  offers: {
    '@type': 'Offer',
    price: '50',
    priceCurrency: 'PKR',
  },
};

export default function RootLayout({ children }) {
  const pathname = usePathname();
  const isDashboard = pathname?.startsWith('/dashboard');
  const isNoIndexPage = pathname === '/login' || pathname === '/signup';
  const pageTitles = {
    '/': 'XIP AI | Premium AI Image Studio & Professional Render',
    '/pricing': 'Pricing & Coin Packs | XIP AI',
    '/support': 'Support Hub | XIP AI',
    '/privacy': 'Privacy Policy | XIP AI',
    '/terms': 'Terms of Service | XIP AI',
    '/login': 'Sign In | XIP AI',
    '/signup': 'Create Account | XIP AI',
    '/dashboard': 'AI Studio Dashboard | XIP AI',
    '/profile': 'My Profile | XIP AI',
    '/admin': 'Admin | XIP AI',
  };
  const pageTitle = pageTitles[pathname] || 'XIP AI | Premium AI Image Studio & Professional Render';

  return (
    <html lang="en" className="dark scroll-smooth" suppressHydrationWarning>
      <head>
        <title>{pageTitle}</title>
        <meta name="description" content="Generate high-quality AI images, professional renders, and creative visual transformations. Join 800+ users worldwide." />
        {isNoIndexPage && <meta name="robots" content="noindex, follow" />}
        {pathname === '/' && <link rel="canonical" href="https://xippaid.cv/" />}
        {pathname === '/' && <link rel="preload" as="image" href="/images/slider-1.webp" type="image/webp" />}
        {pathname === '/' && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(HOMEPAGE_JSON_LD) }}
          />
        )}
        
        {/* Open Graph / Facebook */}
        <meta property="og:type" content="website" />
        <meta property="og:url" content="https://xippaid.cv/" />
        <meta property="og:title" content="XIP AI | AI Photo Editor, Face Swap & HD Photo Enhancer" />
        <meta property="og:description" content="Face Swap, HD Color & Clear, and Mask Eraser powered by next-gen AI. Get started with 1 free coin daily!" />
        <meta property="og:image" content="https://xippaid.cv/images/og-image.jpg" />

        {/* Twitter */}
        <meta property="twitter:card" content="summary_large_image" />
        <meta property="twitter:url" content="https://xippaid.cv/" />
        <meta property="twitter:title" content="XIP AI | AI Photo Editor & Face Swap Studio" />
        <meta property="twitter:description" content="Professional AI Face Swap, HD Color & Clear, and Mask Eraser. High detail, low latency." />
        <meta property="twitter:image" content="https://xippaid.cv/images/og-image.jpg" />

        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="icon" type="image/png" href="/logo.png" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#2563eb" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="XIP AI" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                window.__xipDeferredInstallPrompt = null;
                window.addEventListener('beforeinstallprompt', function(e) {
                  e.preventDefault();
                  window.__xipDeferredInstallPrompt = e;
                  try { localStorage.removeItem('xip_pwa_installed'); } catch (err) {}
                  window.dispatchEvent(new Event('xip:install-ready'));
                });
                window.addEventListener('appinstalled', function() {
                  window.__xipDeferredInstallPrompt = null;
                  try { localStorage.setItem('xip_pwa_installed', '1'); } catch (err) {}
                  window.dispatchEvent(new Event('xip:app-installed'));
                });
                if ('serviceWorker' in navigator) {
                  window.addEventListener('load', function() {
                    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function() {});
                  });
                }
              })();
            `,
          }}
        />
      </head>
      <body className="antialiased selection:bg-white/10 selection:text-white pb-28 md:pb-12" suppressHydrationWarning>
        <Providers>
          <BroadcastBanner />
          <Navbar />
          <main className="min-h-screen">
            {children}
          </main>
          {!isDashboard && <Footer />}
          <WhatsappFloatingIcon />
          <FomoNotification />
          <PwaManager />
        </Providers>
      </body>
    </html>
  );
}
