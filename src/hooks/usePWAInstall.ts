import { useCallback, useEffect, useState } from 'react';

interface GlobalInstallStore {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  listeners: Set<() => void>;
}

const installStore: GlobalInstallStore = {
  deferredPrompt: null,
  isInstalled:
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true),
  listeners: new Set(),
};

let initialized = false;

function ensureListeners() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installStore.deferredPrompt = e as BeforeInstallPromptEvent;
    installStore.listeners.forEach((cb) => cb());
  });

  window.addEventListener('appinstalled', () => {
    installStore.isInstalled = true;
    installStore.deferredPrompt = null;
    installStore.listeners.forEach((cb) => cb());
  });
}

export function usePWAInstall() {
  const [, setTick] = useState(0);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    ensureListeners();
    const onChange = () => setTick((t) => t + 1);
    installStore.listeners.add(onChange);

    if (typeof window !== 'undefined') {
      const ua = window.navigator.userAgent.toLowerCase();
      setIsIOS(/iphone|ipad|ipod/.test(ua));
    }

    return () => {
      installStore.listeners.delete(onChange);
    };
  }, []);

  const install = useCallback(async (): Promise<boolean> => {
    const promptEvent = installStore.deferredPrompt;
    if (!promptEvent) return false;
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      installStore.isInstalled = true;
      installStore.deferredPrompt = null;
      installStore.listeners.forEach((cb) => cb());
      return true;
    }
    return false;
  }, []);

  return {
    isInstallable: Boolean(installStore.deferredPrompt) && !installStore.isInstalled,
    isInstalled: installStore.isInstalled,
    isIOS: isIOS && !installStore.isInstalled,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}
