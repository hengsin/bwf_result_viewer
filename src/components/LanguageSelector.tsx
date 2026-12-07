import { useId } from 'react'
import { LOCALE_OPTIONS, useI18n, type AppLocale } from '../lib/i18n'

export function LanguageSelector() {
  const { locale, setLocale, t } = useI18n()
  const selectId = useId()

  return (
    <div className="language-selector">
      <label className="visually-hidden" htmlFor={selectId}>
        {t('app.languageLabel')}
      </label>
      <svg
        className="language-selector-icon"
        viewBox="0 0 16 16"
        width="15"
        height="15"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="8" cy="8" r="6" />
        <path d="M2.2 8h11.6M8 2a9.2 9.2 0 0 1 2.4 6A9.2 9.2 0 0 1 8 14a9.2 9.2 0 0 1-2.4-6A9.2 9.2 0 0 1 8 2Z" />
      </svg>
      <select
        id={selectId}
        className="language-select"
        aria-label={t('app.languageLabel')}
        value={locale}
        onChange={(event) => setLocale(event.target.value as AppLocale)}
      >
        {LOCALE_OPTIONS.map((option) => (
          <option key={option.code} value={option.code}>
            {option.nativeLabel}
          </option>
        ))}
      </select>
    </div>
  )
}
