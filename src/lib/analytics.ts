// Google Analytics 4 — gtag.js loader + typed tracking helpers.
//
// Everything is a no-op until VITE_GA4_MEASUREMENT_ID is configured (paste it in
// the Keys/API keys tab), so the app never errors in dev or before GA is set up.
// Page views are fired manually on route change (SPA), so send_page_view is off.

const GA_ID = import.meta.env.VITE_GA4_MEASUREMENT_ID as string | undefined;

declare global {
  interface Window {
    dataLayer?: unknown[][];
    gtag?: (...args: unknown[]) => void;
  }
}

export function analyticsEnabled(): boolean {
  return Boolean(GA_ID);
}

export function initAnalytics(): void {
  if (!GA_ID || window.gtag) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer!.push(args);
  };
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
  document.head.appendChild(script);
  window.gtag("js", new Date());
  // send_page_view:false — this SPA fires page views manually on route change.
  window.gtag("config", GA_ID, { send_page_view: false });
}

export function trackPage(pathname: string, search: string): void {
  if (!GA_ID || !window.gtag) return;
  window.gtag("config", GA_ID, { page_path: pathname + search });
}

export function track(eventName: string, params?: Record<string, unknown>): void {
  if (!GA_ID || !window.gtag) return;
  window.gtag("event", eventName, params);
}

export function trackUser(id: number | string): void {
  if (!GA_ID || !window.gtag) return;
  window.gtag("set", { user_id: String(id) });
}
