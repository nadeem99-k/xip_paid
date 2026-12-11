'use client';

import { useEffect, useState, useCallback } from 'react';
import { useUser } from '@/hooks/useUser';
import {
  isPushSupported,
  registerServiceWorker,
  subscribeToPushNotifications,
} from '@/lib/pwa-client';

const DISMISS_KEY = 'xip_pwa_prompt_dismissed_at';
const INSTALLED_KEY = 'xip_pwa_installed';
const DISMISS_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export default function PwaManager() {
  const { user } = useUser();
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(true);
  const [hasCheckedInstall, setHasCheckedInstall] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [showManualGuide, setShowManualGuide] = useState(false);
  const [pushReady, setPushReady] = useState(false);
  const [permission, setPermission] = useState('default');
  const [isDismissed, setIsDismissed] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [statusNote, setStatusNote] = useState('');

  useEffect(() => {
    registerServiceWorker();

    if (window.__xipDeferredInstallPrompt) {
      setDeferredPrompt(window.__xipDeferredInstallPrompt);
      try {
        localStorage.removeItem(INSTALLED_KEY);
      } catch {
        // ignore
      }
    }

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;

    let markedInstalled = false;
    try {
      markedInstalled = localStorage.getItem(INSTALLED_KEY) === '1';
    } catch {
      markedInstalled = false;
    }

    if (standalone) {
      try {
        localStorage.setItem(INSTALLED_KEY, '1');
      } catch {
        // ignore
      }
    }

    setIsInstalled(standalone || markedInstalled);
    setHasCheckedInstall(true);

    if (!standalone && typeof navigator.getInstalledRelatedApps === 'function') {
      navigator
        .getInstalledRelatedApps()
        .then((apps) => {
          if (Array.isArray(apps) && apps.length > 0) {
            setIsInstalled(true);
            try {
              localStorage.setItem(INSTALLED_KEY, '1');
            } catch {
              // ignore
            }
          }
        })
        .catch(() => {});
    }

    const ua = window.navigator.userAgent || '';
    const iosDevice = /iphone|ipad|ipod/i.test(ua) && !window.MSStream;
    setIsIos(iosDevice);

    const supported = isPushSupported();
    setPushReady(supported);
    if (supported) {
      setPermission(Notification.permission);
    }

    try {
      const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || '0');
      setIsDismissed(dismissedAt > 0 && Date.now() - dismissedAt < DISMISS_COOLDOWN_MS);
    } catch {
      setIsDismissed(false);
    }

    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      window.__xipDeferredInstallPrompt = e;
      try {
        localStorage.removeItem(INSTALLED_KEY);
      } catch {
        // ignore
      }
      setIsInstalled(false);
      setDeferredPrompt(e);
      setShowManualGuide(false);
    };

    const handleInstallReady = () => {
      if (window.__xipDeferredInstallPrompt) {
        setIsInstalled(false);
        setDeferredPrompt(window.__xipDeferredInstallPrompt);
        setShowManualGuide(false);
      }
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      window.__xipDeferredInstallPrompt = null;
      try {
        localStorage.setItem(INSTALLED_KEY, '1');
      } catch {
        // ignore
      }
      setIsInstalled(true);
      setShowManualGuide(false);
    };

    const handleTriggerInstall = async () => {
      setIsDismissed(false);
      const promptEvent = window.__xipDeferredInstallPrompt;
      if (promptEvent) {
        try {
          promptEvent.prompt();
          const choice = await promptEvent.userChoice;
          if (choice?.outcome === 'accepted') {
            setDeferredPrompt(null);
            window.__xipDeferredInstallPrompt = null;
            try {
              localStorage.setItem(INSTALLED_KEY, '1');
            } catch {
              // ignore
            }
            setIsInstalled(true);
            setShowManualGuide(false);
            window.dispatchEvent(new Event('xip:app-installed'));
          }
        } catch {
          setShowManualGuide(true);
        }
      } else {
        setShowManualGuide(true);
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('xip:install-ready', handleInstallReady);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('xip:app-installed', handleAppInstalled);
    window.addEventListener('xip:trigger-install', handleTriggerInstall);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('xip:install-ready', handleInstallReady);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('xip:app-installed', handleAppInstalled);
      window.removeEventListener('xip:trigger-install', handleTriggerInstall);
    };
  }, []);

  const syncPwaStatusToServer = useCallback(async ({ installed, permissionState, standaloneMode } = {}) => {
    if (!user?.id) return;
    const perm = permissionState || (isPushSupported() ? Notification.permission : 'unsupported');
    const isApp = Boolean(installed);
    const isStandalone = Boolean(standaloneMode);

    if (!isApp && perm !== 'granted' && perm !== 'denied') {
      return;
    }

    const signature = `${user.id}:${isApp ? 1 : 0}:${isStandalone ? 1 : 0}:${perm}`;
    try {
      if (sessionStorage.getItem('xip_pwa_status_sig') === signature) {
        return;
      }
    } catch {
      // ignore
    }

    try {
      const res = await fetch('/api/user/pwa-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pwa_installed: isApp,
          standalone: isStandalone,
          notification_permission: perm,
        }),
      });
      if (res.ok) {
        try {
          sessionStorage.setItem('xip_pwa_status_sig', signature);
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
  }, [user?.id]);

  // Automatically sync active push subscription & PWA install status when user is signed in
  useEffect(() => {
    if (!user?.id || !hasCheckedInstall) return;
    const standaloneNow =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    const currentPerm = pushReady ? Notification.permission : 'unsupported';

    if (pushReady && currentPerm === 'granted') {
      subscribeToPushNotifications({ promptIfDefault: false })
        .then(() => {
          syncPwaStatusToServer({
            installed: isInstalled || standaloneNow,
            permissionState: 'granted',
            standaloneMode: standaloneNow,
          });
        })
        .catch(() => {});
    } else if (isInstalled || standaloneNow || currentPerm === 'denied') {
      syncPwaStatusToServer({
        installed: isInstalled || standaloneNow,
        permissionState: currentPerm,
        standaloneMode: standaloneNow,
      });
    }
  }, [user?.id, pushReady, isInstalled, hasCheckedInstall, syncPwaStatusToServer]);

  const handleInstallClick = useCallback(async () => {
    const promptEvent =
      deferredPrompt || (typeof window !== 'undefined' ? window.__xipDeferredInstallPrompt : null);
    if (promptEvent) {
      setIsWorking(true);
      try {
        promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice?.outcome === 'accepted') {
          setDeferredPrompt(null);
          window.__xipDeferredInstallPrompt = null;
          try {
            localStorage.setItem(INSTALLED_KEY, '1');
          } catch {
            // ignore
          }
          setIsInstalled(true);
          setShowManualGuide(false);
          window.dispatchEvent(new Event('xip:app-installed'));
        }
      } finally {
        setIsWorking(false);
      }
      return;
    }

    setShowManualGuide((prev) => !prev);
  }, [deferredPrompt]);

  const handleEnableNotifications = useCallback(async () => {
    setIsWorking(true);
    setStatusNote('');
    try {
      const result = await subscribeToPushNotifications({ promptIfDefault: true });
      if (isPushSupported()) {
        setPermission(Notification.permission);
      }
      if (result.ok) {
        setStatusNote('Payment alerts enabled!');
        syncPwaStatusToServer({
          installed: isInstalled,
          permissionState: 'granted',
          standaloneMode: window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true,
        });
        setTimeout(() => {
          setStatusNote('');
        }, 3000);
      } else if (result.reason === 'denied') {
        syncPwaStatusToServer({
          installed: isInstalled,
          permissionState: 'denied',
          standaloneMode: window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true,
        });
        setStatusNote('Notifications blocked in browser settings.');
      }
    } finally {
      setIsWorking(false);
    }
  }, [isInstalled, syncPwaStatusToServer]);

  const handleDismiss = () => {
    setIsDismissed(true);
    setShowManualGuide(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore
    }
  };

  const canInstall = !isInstalled;
  const canEnablePush = Boolean(user?.id) && pushReady && permission === 'default';

  if (isDismissed || (!canInstall && !canEnablePush && !statusNote)) {
    return null;
  }

  return (
    <div className="fixed bottom-3 left-3 right-16 sm:right-auto sm:left-6 sm:bottom-6 sm:w-80 z-[95]">
      <div className="bg-white/95 backdrop-blur-xl border border-blue-100 rounded-2xl p-3 sm:p-3.5 shadow-[0_18px_45px_rgba(15,23,42,0.12)] text-blue-950 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/icons/icon-192x192.png"
              alt="XIP AI"
              className="w-9 h-9 rounded-xl border border-blue-100 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-[11px] font-black tracking-tight text-blue-950 truncate">
                {canInstall ? 'XIP AI Mobile App' : 'XIP AI Alerts'}
              </p>
              <p className="text-[10px] font-semibold text-blue-950/60 leading-tight">
                {canInstall
                  ? 'Use on mobile like an APK (No Play Store needed)'
                  : 'Get instant alerts on payment approval'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss app prompt"
            className="text-blue-950/35 hover:text-blue-950 p-1 shrink-0 transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {showManualGuide && canInstall && (
          <div className="text-[10px] font-semibold text-blue-900 bg-blue-50 border border-blue-100 rounded-xl p-2.5 leading-relaxed space-y-1">
            {isIos ? (
              <p>
                iPhone: Tap the <strong>Share</strong> icon at the bottom of Safari and select{' '}
                <strong>Add to Home Screen</strong>.
              </p>
            ) : (
              <p>
                Android Chrome: Open the <strong>⋮ Menu</strong> in the top-right corner and tap{' '}
                <strong>Install app</strong> or <strong>Add to Home screen</strong>.
              </p>
            )}
          </div>
        )}

        {statusNote && (
          <p className="text-[10px] font-bold text-green-700 bg-green-50 border border-green-100 rounded-xl px-2.5 py-1.5">
            {statusNote}
          </p>
        )}

        <div className="flex items-center gap-2">
          {canInstall && (
            <button
              type="button"
              disabled={isWorking}
              onClick={handleInstallClick}
              className="flex-1 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-black uppercase tracking-wider rounded-xl transition-all active:scale-95 disabled:opacity-50"
            >
              📲 Install App
            </button>
          )}
          {canEnablePush && (
            <button
              type="button"
              disabled={isWorking}
              onClick={handleEnableNotifications}
              className="flex-1 px-3 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-black uppercase tracking-wider rounded-xl transition-all active:scale-95 disabled:opacity-50"
            >
              🔔 Enable Alerts
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
