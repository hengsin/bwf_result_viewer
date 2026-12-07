import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  getIntlLocale,
  I18nContext,
  isAppLocale,
  loadLocalePreference,
  LOCALE_STORAGE_KEY,
  saveLocalePreference,
  translate,
  type AppLocale,
  type I18nContextValue,
  type MessageKey,
  type TranslationParams,
} from '../lib/i18n'

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>(() => loadLocalePreference())

  const setLocale = useCallback((next: AppLocale) => {
    setLocaleState(next)
    saveLocalePreference(next)
  }, [])

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale
    }
  }, [locale])

  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }
    const handleStorage = (event: StorageEvent) => {
      if (event.key === LOCALE_STORAGE_KEY && isAppLocale(event.newValue)) {
        setLocaleState(event.newValue)
      }
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  const intlLocale = getIntlLocale(locale)

  const t = useCallback(
    (key: MessageKey, params?: TranslationParams) => translate(locale, key, params),
    [locale],
  )

  const value = useMemo<I18nContextValue>(
    () => ({ locale, intlLocale, setLocale, t }),
    [locale, intlLocale, setLocale, t],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}
