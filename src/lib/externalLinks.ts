import { isNativeApp } from './platform'

/**
 * Opens `url` outside the app.
 *
 * In the Android shell plain `target="_blank"` anchors are ignored by the WebView, and a
 * same-window navigation would replace the app UI with the BWF website. The Capacitor
 * Browser plugin hands the link to the system browser instead.
 */
export async function openExternalUrl(url: string): Promise<void> {
  if (isNativeApp()) {
    const { Browser } = await import('@capacitor/browser')
    await Browser.open({ url })
    return
  }
  window.open(url, '_blank', 'noopener,noreferrer')
}

/**
 * Routes every http(s) anchor click to the system browser when running in the Android shell.
 * Returns a cleanup function; it is a no-op on the web, desktop and extension builds.
 */
export function installExternalLinkHandler(): () => void {
  if (!isNativeApp()) {
    return () => {}
  }
  const onClick = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0) {
      return
    }
    const target = event.target
    const anchor = target instanceof Element ? target.closest('a[href]') : null
    if (!(anchor instanceof HTMLAnchorElement)) {
      return
    }
    const href = anchor.getAttribute('href') ?? ''
    if (!/^https?:\/\//i.test(href)) {
      return
    }
    event.preventDefault()
    void openExternalUrl(href)
  }
  document.addEventListener('click', onClick)
  return () => document.removeEventListener('click', onClick)
}
