import { useI18n } from '../lib/i18n'

export type TournamentViewMode = 'schedule' | 'draw'

interface TournamentViewSwitchProps {
  value: TournamentViewMode
  onChange: (next: TournamentViewMode) => void
  disabled?: boolean
}

export function TournamentViewSwitch({ value, onChange, disabled = false }: TournamentViewSwitchProps) {
  const { t } = useI18n()

  return (
    <div className="view-mode-switch" role="group" aria-label={t('viewSwitch.ariaLabel')}>
      <button
        type="button"
        className={`view-mode-option${value === 'schedule' ? ' is-active' : ''}`}
        aria-pressed={value === 'schedule'}
        disabled={disabled}
        onClick={() => {
          if (value !== 'schedule') {
            onChange('schedule')
          }
        }}
      >
        <svg
          className="view-mode-icon"
          viewBox="0 0 16 16"
          width="14"
          height="14"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="2" y="3" width="12" height="10.5" rx="1.5" />
          <path d="M5 1.75v2.25M11 1.75v2.25M2 6.5h12" />
        </svg>
        <span>{t('viewSwitch.schedule')}</span>
      </button>

      <button
        type="button"
        className={`view-mode-option${value === 'draw' ? ' is-active' : ''}`}
        aria-pressed={value === 'draw'}
        disabled={disabled}
        onClick={() => {
          if (value !== 'draw') {
            onChange('draw')
          }
        }}
      >
        <svg
          className="view-mode-icon"
          viewBox="0 0 16 16"
          width="14"
          height="14"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M2 3.5h3.5v4H2M2 8.5h3.5v4H2M5.5 5.5H9v5H5.5M9 8h5" />
        </svg>
        <span>{t('viewSwitch.draw')}</span>
      </button>
    </div>
  )
}
