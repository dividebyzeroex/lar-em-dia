// Colocar o Lustrei na tela inicial do celular, como um aplicativo.
import { inStoreApp } from "./storeApp";
import { useEffect, useState } from "react";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const DISMISS_KEY = "lustrei-instalar-depois";

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    listeners.forEach((listener) => listener());
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    window.localStorage.setItem(DISMISS_KEY, String(Date.now() + 3650 * 864e5));
    listeners.forEach((listener) => listener());
  });
}

/** O endereço trocou de app (do Lustrei para o painel): o convite guardado era do outro. */
export function forgetInstallPrompt(): void {
  deferred = null;
  listeners.forEach((listener) => listener());
}

export type InstallPlatform = "iphone" | "android" | "outro";

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return inStoreApp || window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function platform(): InstallPlatform {
  if (typeof navigator === "undefined") return "outro";
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iphone";
  if (/Android/i.test(ua)) return "android";
  return "outro";
}

function dismissed(): boolean {
  if (typeof window === "undefined") return true;
  return Number(window.localStorage.getItem(DISMISS_KEY) ?? 0) > Date.now();
}

export function useInstall() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const listener = () => setTick((value) => value + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  const kind = platform();
  return {
    platform: kind,
    canPrompt: deferred !== null,
    /** Mostrar o convite: no celular, fora do app instalado, e se ela não pediu para esperar. */
    show: kind !== "outro" && !isStandalone() && !dismissed(),
    async install(): Promise<boolean> {
      if (!deferred) return false;
      const event = deferred;
      await event.prompt();
      const choice = await event.userChoice;
      deferred = null;
      listeners.forEach((listener) => listener());
      return choice.outcome === "accepted";
    },
    later(): void {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now() + 14 * 864e5));
      listeners.forEach((listener) => listener());
    },
  };
}
