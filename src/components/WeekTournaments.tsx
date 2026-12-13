import { useId, useState } from 'react'
import type { CalendarTournament } from '../lib/bwf'
import { useI18n } from '../lib/i18n'
import { formatCalendarDateRange, type IsoWeekOption } from '../lib/time'

interface WeekTournamentsProps {
  selectedWeek: IsoWeekOption
  weekOptions: IsoWeekOption[]
  onSelectWeek: (key: string) => void
  tournaments: CalendarTournament[]
  loading: boolean
  error: string | null
  resolvingId: string | null
  resolveError: string | null
  activeTournamentId: string | null
  onSelectTournament: (tournament: CalendarTournament) => void
  onRetryLoad: () => void
}

export function WeekTournaments({
  selectedWeek,
  weekOptions,
  onSelectWeek,
  tournaments,
  loading,
  error,
  resolvingId,
  resolveError,
  activeTournamentId,
  onSelectTournament,
  onRetryLoad,
}: WeekTournamentsProps) {
  const { intlLocale, t } = useI18n()
  const [expanded, setExpanded] = useState(() => !activeTournamentId)
  const panelId = useId()
  const selectId = useId()
  const weekName = t('weekTmt.weekName', { week: selectedWeek.week, year: selectedWeek.weekYear })
  const toggleHint = expanded ? t('weekTmt.hideList') : t('weekTmt.showList')
  const resolvingTournament = resolvingId
    ? tournaments.find((tournament) => tournament.id === resolvingId) ?? null
    : null

  return (
    <div className="control-row week-tournaments">
      <div className="week-tournaments-header">
        <h2 className="week-tournaments-heading-wrap">
          <button
            type="button"
            className="week-tournaments-toggle"
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={() => setExpanded((current) => !current)}
          >
            <span className="week-tournaments-toggle-info">
              <span className="control-label week-tournaments-heading">
                {t('weekTmt.heading', { week: selectedWeek.week })}
              </span>
              <span className="week-tournaments-range">{selectedWeek.rangeLabel}</span>
              {!loading && !error ? (
                <span className="week-tournaments-count">
                  {t(tournaments.length === 1 ? 'weekTmt.eventOne' : 'weekTmt.eventMany', { count: tournaments.length })}
                </span>
              ) : null}
              {resolvingTournament && !expanded ? (
                <progress
                  aria-label={t('weekTmt.opening', { name: resolvingTournament.name })}
                  className="loading-spinner is-sm"
                />
              ) : null}
            </span>
            <span className="week-tournaments-toggle-action" aria-hidden="true">
              <span>{toggleHint}</span>
              <svg
                className={`week-tournaments-chevron${expanded ? ' is-expanded' : ''}`}
                viewBox="0 0 16 16"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M4 6l4 4 4-4" />
              </svg>
            </span>
          </button>
        </h2>

        <div className="week-tournaments-controls">
          <label className="week-select-label" htmlFor={selectId}>
            {t('weekTmt.weekLabel')}
          </label>
          <select
            id={selectId}
            className="interval-select week-select"
            value={selectedWeek.key}
            onChange={(event) => {
              setExpanded(true)
              onSelectWeek(event.target.value)
            }}
          >
            {weekOptions.map((option) => (
              <option key={option.key} value={option.key}>
                {option.optionLabel}
              </option>
            ))}
          </select>
        </div>
      </div>

      {resolveError ? (
        <div className="week-tournaments-error" role="alert">
          <span>{resolveError}</span>
        </div>
      ) : null}

      <div id={panelId} className="week-tournaments-body" hidden={!expanded}>
        {loading ? (
          <div className="week-tournaments-status">
            <progress aria-label={t('weekTmt.loading', { weekName })} className="loading-spinner" />
            <span>{t('weekTmt.loading', { weekName })}</span>
          </div>
        ) : null}

        {!loading && error ? (
          <div className="week-tournaments-error" role="alert">
            <span>{t('weekTmt.loadError', { year: selectedWeek.weekYear, error })}</span>
            <button type="button" className="btn btn-secondary week-retry-btn" onClick={onRetryLoad}>
              {t('weekTmt.retry')}
            </button>
          </div>
        ) : null}

        {!loading && !error && tournaments.length === 0 ? (
          <div className="week-tournaments-empty">
            {t('weekTmt.empty', { weekName })}
          </div>
        ) : null}

        {!loading && !error && tournaments.length > 0 ? (
          <ul className="tournament-list">
            {tournaments.map((tournament) => {
              const isSelected = activeTournamentId === tournament.id
              const isResolving = resolvingId === tournament.id
              const location = [tournament.city, tournament.countryCode].filter(Boolean).join(', ')
              const localizedDateLabel =
                formatCalendarDateRange(tournament.startDate, tournament.endDate, intlLocale) || tournament.dateLabel
              const metaParts = [
                localizedDateLabel,
                location,
                tournament.category,
              ].filter(Boolean)

              return (
                <li key={tournament.id} className="tournament-list-item">
                  <button
                    type="button"
                    className={`tournament-item-btn${isSelected ? ' is-active' : ''}`}
                    aria-pressed={isSelected}
                    disabled={resolvingId !== null}
                    onClick={() => {
                      setExpanded(false)
                      onSelectTournament(tournament)
                    }}
                  >
                    <span className="tournament-item-top">
                      <span className="tournament-item-name">{tournament.name}</span>
                      {isResolving ? (
                        <progress
                          aria-label={t('weekTmt.opening', { name: tournament.name })}
                          className="loading-spinner is-sm"
                        />
                      ) : null}
                    </span>
                    {metaParts.length > 0 ? (
                      <span className="tournament-item-meta">{metaParts.join(' · ')}</span>
                    ) : null}
                  </button>
                </li>
              )
            })}
          </ul>
        ) : null}
      </div>
    </div>
  )
}
