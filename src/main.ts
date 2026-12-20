import "katex/dist/katex.min.css";
import "./styles/tokens.css";
import "./styles/app.css";
import "./styles/document.css";
import { initApp } from "./ui/app";

initApp();

async function setupServiceWorker(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  if (!import.meta.env.PROD) return;
  let notified = false;
  const notify = (): void => {
    if (notified) return;
    notified = true;
    window.dispatchEvent(new Event("chat-exportable:offline-ready"));
  };
  try {
    const { registerSW } = await import("virtual:pwa-register");
    registerSW({
      immediate: true,
      onOfflineReady: notify,
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        void registration.update().catch(() => undefined);
      },
      onRegisterError() {
        // Offline support is optional; the app remains fully local without a SW.
      },
    });
    if (navigator.serviceWorker.controller) notify();
    navigator.serviceWorker.ready
      .then((registration) => {
        if (registration.active) notify();
      })
      .catch(() => undefined);
  } catch {
    // No service worker (e.g. registration blocked by the browser).
  }
}

void setupServiceWorker();
