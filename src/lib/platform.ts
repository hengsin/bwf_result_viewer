/**
 * Runtime platform detection.
 *
 * The app ships as a plain web app, a Chrome extension, an Electron desktop app and an
 * Android app. BWF hosts are reached differently per target:
 *   - extension / Android / desktop: direct requests for all hosts (host permissions,
 *     native HTTP, or session-level CORS headers injected by the Electron main process)
 *   - web: direct requests for all Extranet JSON APIs (tournament list, match schedules,
 *     player profiles — BWF reflects any Origin); Vite proxy only for non-tournament HTML
 *     fallback pages that do not send CORS headers
 */

declare global {
  interface Window {
    __BWF_DESKTOP__?: boolean
    /**
     * Capacitor saves the WebView's original `fetch` here before replacing `window.fetch`
     * with its native HTTP proxy (see `native-bridge.js`).
     */
    CapacitorWebFetch?: typeof fetch
  }
}

/** True when running inside a Chrome extension page (MV3 host permissions grant CORS access). */
export function isChromeExtension(): boolean {
  const g = globalThis as { chrome?: { runtime?: { id?: string } } }
  return Boolean(g.chrome?.runtime?.id)
}

/** True when running inside the Capacitor Android/iOS shell. */
export function isNativeApp(): boolean {
  const g = globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }
  return typeof g.Capacitor?.isNativePlatform === 'function' && g.Capacitor.isNativePlatform() === true
}

/** True when running inside the Electron desktop app. */
export function isDesktopApp(): boolean {
  return typeof window !== 'undefined' && window.__BWF_DESKTOP__ === true
}

/** True when BWF hosts are requested directly instead of through the local proxy server. */
export function usesDirectBwfHosts(): boolean {
  return isChromeExtension() || isNativeApp() || isDesktopApp()
}

/**
 * Returns the WebView's original `fetch`, captured by Capacitor before it installed its native
 * HTTP proxy. The proxy routes GET requests through Android's `HttpURLConnection`, whose TLS and
 * header fingerprint Cloudflare can challenge with HTTP 403. Hosts that allow CORS (the BWF
 * Extranet JSON API reflects every Origin) can use the WebView's Chromium network stack instead.
 */
export function getWebViewFetch(): typeof fetch | null {
  if (!isNativeApp()) {
    return null
  }
  const webViewFetch = (globalThis as { CapacitorWebFetch?: typeof fetch }).CapacitorWebFetch
  return typeof webViewFetch === 'function' ? webViewFetch.bind(globalThis) : null
}
