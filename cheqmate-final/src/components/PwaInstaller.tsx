"use client";

import { useEffect, useState } from "react";
import { Download, X, Share } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export default function PwaInstaller() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosTip, setShowIosTip] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    // Register Service Worker for PWA installability & offline shell
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }

    try {
      if (sessionStorage.getItem("cheqmate_pwa_dismissed") === "1") {
        setDismissed(true);
        return;
      }
    } catch {
      // ignore
    }

    // Detect if already running as installed standalone app
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (isStandalone) return;

    // Android / Desktop Chrome native install prompt
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handleBeforeInstall);

    // iOS Safari Add to Home Screen hint
    const ua = window.navigator.userAgent;
    const isIos = /iPhone|iPad|iPod/i.test(ua);
    const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS/i.test(ua);
    if (isIos && isSafari) {
      setShowIosTip(true);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
    };
  }, []);

  const handleDismiss = () => {
    setDismissed(true);
    setDeferredPrompt(null);
    setShowIosTip(false);
    try {
      sessionStorage.setItem("cheqmate_pwa_dismissed", "1");
    } catch {
      // ignore
    }
  };

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
  };

  if (dismissed || (!deferredPrompt && !showIosTip)) return null;

  return (
    <div className="fixed bottom-20 left-4 right-4 z-40 mx-auto max-w-lg print:hidden">
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#E85D04]/40 bg-[#1C1917] px-4 py-3 text-white shadow-xl">
        {deferredPrompt ? (
          <>
            <div className="min-w-0">
              <p className="text-xs font-bold">Install CheqMate App</p>
              <p className="text-[11px] text-[#D6D3D1] truncate">
                Add to home screen for 1-tap receipt scanning
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleInstallClick}
                className="inline-flex items-center gap-1 rounded-xl bg-[#E85D04] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#D45303]"
              >
                <Download className="h-3.5 w-3.5" />
                Install
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="rounded-lg p-1 text-[#A8A29E] hover:text-white"
                aria-label="Dismiss"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2 text-xs leading-snug">
              <Share className="h-4 w-4 text-[#FDBA74] shrink-0" />
              <span>
                Install <strong>CheqMate</strong>: tap <strong>Share</strong> then{" "}
                <strong>Add to Home Screen</strong>.
              </span>
            </div>
            <button
              type="button"
              onClick={handleDismiss}
              className="rounded-lg p-1 text-[#A8A29E] hover:text-white shrink-0"
              aria-label="Dismiss"
            >
              <X className="h-4 w-4" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
