import { getDesktopBridge } from './desktop'
import { isChromeExtension, isDesktopApp, isNativeApp } from './platform'

export type SystemNotificationPermission = 'granted' | 'denied' | 'default' | 'unsupported'

export interface SystemNotificationPayload {
  title: string
  body: string
  tag: string
}

const ANDROID_CHANNEL_ID = 'bwf-match-alerts'

interface ChromeNotificationsApi {
  create: (
    notificationId: string,
    options: {
      type: 'basic'
      iconUrl: string
      title: string
      message: string
      priority?: number
    },
    callback?: (notificationId: string) => void,
  ) => void
  getPermissionLevel?: (callback: (level: string) => void) => void
}

interface ChromeRuntimeGlobal {
  chrome?: {
    notifications?: ChromeNotificationsApi
    runtime?: {
      id?: string
      getURL?: (path: string) => string
      lastError?: { message?: string }
    }
  }
}

let androidChannelReadyPromise: Promise<void> | null = null

function getChromeNotifications(): { api: ChromeNotificationsApi; iconUrl: string } | null {
  if (!isChromeExtension()) {
    return null
  }
  const g = globalThis as ChromeRuntimeGlobal
  const api = g.chrome?.notifications
  const getURL = g.chrome?.runtime?.getURL
  if (!api || typeof api.create !== 'function' || typeof getURL !== 'function') {
    return null
  }
  return {
    api,
    iconUrl: getURL('icons/icon-128.png'),
  }
}

function hashNotificationId(tag: string): number {
  let hash = 2166136261
  for (let i = 0; i < tag.length; i += 1) {
    hash ^= tag.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  // Android notification IDs must be positive 32-bit signed integers.
  return ((hash >>> 0) % 2147483646) + 1
}

function mapCapacitorPermission(display: string | undefined): SystemNotificationPermission {
  if (display === 'granted') {
    return 'granted'
  }
  if (display === 'denied') {
    return 'denied'
  }
  if (display === 'prompt' || display === 'prompt-with-rationale') {
    return 'default'
  }
  return 'unsupported'
}

async function ensureAndroidNotificationChannel(): Promise<void> {
  if (!androidChannelReadyPromise) {
    androidChannelReadyPromise = (async () => {
      try {
        const { LocalNotifications } = await import('@capacitor/local-notifications')
        await LocalNotifications.createChannel({
          id: ANDROID_CHANNEL_ID,
          name: 'Match Alerts',
          description: 'System notifications when pinned BWF matches are about to start',
          importance: 4,
          visibility: 1,
          vibration: true,
        })
      } catch {
        // Channel creation may fail on older Android versions or non-Android shells; ignore.
      }
    })()
  }
  await androidChannelReadyPromise
}

/**
 * Synchronous best-effort initial permission state to avoid UI flicker before async checks resolve.
 */
export function getInitialSystemNotificationPermission(): SystemNotificationPermission {
  if (isDesktopApp() && getDesktopBridge()?.showNotification) {
    return 'granted'
  }
  if (getChromeNotifications()) {
    return 'granted'
  }
  if (isNativeApp()) {
    return 'default'
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported'
  }
  return window.Notification.permission
}

export async function getSystemNotificationPermission(): Promise<SystemNotificationPermission> {
  if (isDesktopApp()) {
    const bridge = getDesktopBridge()
    if (bridge?.isNotificationSupported) {
      try {
        const supported = await bridge.isNotificationSupported()
        return supported ? 'granted' : 'unsupported'
      } catch {
        return 'unsupported'
      }
    }
  }

  const chromeNotif = getChromeNotifications()
  if (chromeNotif) {
    if (typeof chromeNotif.api.getPermissionLevel === 'function') {
      return new Promise<SystemNotificationPermission>((resolve) => {
        try {
          chromeNotif.api.getPermissionLevel?.((level) => {
            resolve(level === 'denied' ? 'denied' : 'granted')
          })
        } catch {
          resolve('granted')
        }
      })
    }
    return 'granted'
  }

  if (isNativeApp()) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications')
      const status = await LocalNotifications.checkPermissions()
      return mapCapacitorPermission(status.display)
    } catch {
      return 'unsupported'
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported'
  }
  return window.Notification.permission
}

export async function requestSystemNotificationPermission(): Promise<SystemNotificationPermission> {
  if (isDesktopApp()) {
    return getSystemNotificationPermission()
  }

  if (getChromeNotifications()) {
    return getSystemNotificationPermission()
  }

  if (isNativeApp()) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications')
      const status = await LocalNotifications.requestPermissions()
      const mapped = mapCapacitorPermission(status.display)
      if (mapped === 'granted') {
        await ensureAndroidNotificationChannel()
      }
      return mapped
    } catch {
      return 'unsupported'
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported'
  }
  try {
    return await window.Notification.requestPermission()
  } catch {
    return window.Notification.permission
  }
}

export async function showSystemNotification(payload: SystemNotificationPayload): Promise<boolean> {
  const title = payload.title.trim()
  const body = payload.body.trim()
  const tag = payload.tag.trim() || `bwf-${Date.now()}`
  if (!title) {
    return false
  }

  // 1. Electron desktop app (native OS notification via main process)
  if (isDesktopApp()) {
    const bridge = getDesktopBridge()
    if (bridge?.showNotification) {
      try {
        return await bridge.showNotification({ title, body })
      } catch {
        return false
      }
    }
  }

  // 2. Chrome extension (chrome.notifications API)
  const chromeNotif = getChromeNotifications()
  if (chromeNotif) {
    return new Promise<boolean>((resolve) => {
      try {
        chromeNotif.api.create(
          tag.slice(0, 120),
          {
            type: 'basic',
            iconUrl: chromeNotif.iconUrl,
            title,
            message: body,
            priority: 2,
          },
          () => {
            const g = globalThis as ChromeRuntimeGlobal
            resolve(!g.chrome?.runtime?.lastError)
          },
        )
      } catch {
        resolve(false)
      }
    })
  }

  // 3. Android / Capacitor native app
  if (isNativeApp()) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications')
      const status = await LocalNotifications.checkPermissions()
      if (status.display !== 'granted') {
        return false
      }
      await ensureAndroidNotificationChannel()
      await LocalNotifications.schedule({
        notifications: [
          {
            id: hashNotificationId(tag),
            title,
            body,
            channelId: ANDROID_CHANNEL_ID,
            autoCancel: true,
          },
        ],
      })
      return true
    } catch {
      return false
    }
  }

  // 4. Standard web browser
  if (typeof window !== 'undefined' && 'Notification' in window && window.Notification.permission === 'granted') {
    try {
      const browserNotification = new window.Notification(title, {
        body,
        tag,
      })
      browserNotification.onclick = () => {
        window.focus()
        browserNotification.close()
      }
      return true
    } catch {
      return false
    }
  }

  return false
}
