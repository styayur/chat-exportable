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
    void prepareOffline().catch(() => undefined);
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

    navigator.serviceWorker.ready
      .then((registration) => {
        if (registration.active) notify();
      })
      .catch(() => undefined);
  } catch {
    // No service worker (e.g. registration blocked by the browser).
  }
}

async function prepareOffline(): Promise<void> {
  const urls: string[] = await (await fetch(import.meta.env.BASE_URL + "offline.json")).json();
  if (!urls.every((u) => /^assets\/[\w.-]+$/.test(u))) return;
  const cache = await caches.open(import.meta.env.BASE_URL==="/chat-exportable-beta/"?"ce-assets-beta-v1":"ce-assets-v8");
  const button = document.querySelector<HTMLButtonElement>("#offline-all");
  const result = document.querySelector<HTMLElement>("#offline-result");
  if (!button || !result) return;
  const fill = async (full: boolean) => {
    const present = new Set((await cache.keys()).map((r) => r.url));
    const missing = urls.filter((u) => !present.has(new URL(u, document.baseURI).href));
    const queue = full
      ? missing
      : missing.filter((u) =>
          /\.woff2$|\/(?:github-|javascript-|typescript-|python-|bash-|json-)/.test(u),
        );
    button.disabled = true;
    try {
      for (let i = 0; i < queue.length; i += 6) {
        await cache.addAll(queue.slice(i, i + 6));
        if (full) result.textContent = Math.min(i + 6, queue.length) + " / " + queue.length;
      }
      if (missing.length === queue.length) {
        result.textContent =
          document.documentElement.lang === "en" ? "Fully offline ready" : "完整离线就绪";
        return;
      }
    } catch {
      result.textContent =
        document.documentElement.lang === "en"
          ? "Incomplete · retry online"
          : "下载未完成，请联网重试";
    }
    button.disabled = false;
  };
  button.addEventListener("click", () => void fill(true));
  await fill(false);
}
void setupServiceWorker();
