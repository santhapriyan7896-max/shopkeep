// Installing Shopkeep as an app on a phone or computer (see public/manifest.webmanifest).
// There is no service worker on purpose: browsers don't need one to install the app,
// and without a cache an update can't leave an old version behind.
import { useSyncExternalStore } from "react";

// Chrome, Edge and Samsung Internet hand the page this event, which opens their install window.
type InstallPrompt = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let prompt: InstallPrompt | null = null;
let isInstalled = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

// The event can come before any screen is up, so main.tsx loads this file first.
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault(); // offered in Settings instead of a pop-up
  prompt = e as InstallPrompt;
  isInstalled = false;
  changed();
});
addEventListener("appinstalled", () => {
  prompt = null;
  isInstalled = true;
  changed();
});

const isOpenAsApp = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
// iPads say they are Macs, but Macs have no touch screen.
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

async function install() {
  const p = prompt;
  if (!p) return;
  prompt = null; // each event works once; the browser sends a new one if it can be offered again
  await p.prompt();
  await p.userChoice;
  changed();
}

const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

// What to say, and `install` when the browser lets a button do it.
export function useInstall(): { text: string; install?: () => Promise<void> } {
  const canPrompt = useSyncExternalStore(subscribe, () => !!prompt);
  const installed = useSyncExternalStore(subscribe, () => isInstalled);
  if (isOpenAsApp()) return { text: "You're using the installed app." };
  if (installed) return { text: "Installed. Open Shopkeep from your home screen or apps." };
  if (canPrompt) return { text: "Opens in its own window, with an icon on your home screen or in your apps.", install };
  if (isApple()) return { text: "Tap Share in your browser, then Add to Home Screen." };
  return { text: "In your browser's menu, choose Install app, Add to Home screen or Add to Dock." };
}
