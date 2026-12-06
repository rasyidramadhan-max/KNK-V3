import { useEffect, useState } from 'react';
import { detectPWAPlatform, type PWAPlatformInfo } from '../utils/pwaHelpers';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [platform, setPlatform] = useState<PWAPlatformInfo>(() => {
    if (typeof window === 'undefined') {
      return { isIOS: false, isIOSChrome: false, isAndroid: false, isStandalone: false };
    }
    return detectPWAPlatform(
      window.navigator.userAgent,
      window.navigator.maxTouchPoints || 0,
      window.matchMedia('(display-mode: standalone)').matches,
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    );
  });

  useEffect(() => {
    const updatePlatform = () => {
      setPlatform(
        detectPWAPlatform(
          window.navigator.userAgent,
          window.navigator.maxTouchPoints || 0,
          window.matchMedia('(display-mode: standalone)').matches,
          (window.navigator as unknown as { standalone?: boolean }).standalone === true
        )
      );
    };

    updatePlatform();

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleMediaChange = () => updatePlatform();
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setPlatform((prev) => ({ ...prev, isStandalone: true }));
    };

    mediaQuery.addEventListener?.('change', handleMediaChange);
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      mediaQuery.removeEventListener?.('change', handleMediaChange);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
      setPlatform((prev) => ({ ...prev, isStandalone: true }));
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled: platform.isStandalone,
    isIOS: platform.isIOS,
    isIOSChrome: platform.isIOSChrome,
    isAndroid: platform.isAndroid,
    install,
  };
}
