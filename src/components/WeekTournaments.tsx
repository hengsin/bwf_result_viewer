import { useId, useState } from 'react'
import type { CalendarTournament } from '../lib/bwf'
import type { IsoWeekOption } from '../lib/time'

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
  const [expanded, setExpanded] = useState(true)
  const panelId = useId()
  const selectId = useId()
  const weekName = `week ${selectedWeek.week}, ${selectedWeek.weekYear}`

  return (
    <div className="control-row week-tournaments">
      <div className="week-tournaments-header">
        <div className="week-tournaments-title-group">
          <h2 className="control-label week-tournaments-heading">
            Week {selectedWeek.week} tournaments
          </h2>
          <span className="week-tournaments-range">{selectedWeek.rangeLabel}</span>
          {!loading && !error ? (
            <span className="week-tournaments-count">
              {tournaments.length} {tournaments.length === 1 ? 'event' : 'events'}
            </span>
          ) : null}
        </div>

        <div className="week-tournaments-controls">
          <label className="week-select-label" htmlFor={selectId}>
            Week
          </label>
          <select
            id={selectId}
            className="interval-select week-select"
            value={selectedWeek.key}
            onChange={(event) => onSelectWeek(event.target.value)}
          >
            {weekOptions.map((option) => (
              <option key={option.key} value={option.key}>
                {option.optionLabel}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="sidebar-text-btn"
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={() => setExpanded((current) => !current)}
          >
            {expanded ? 'Hide list' : 'Show list'}
          </button>
        </div>
      </div>

      <div id={panelId} className="week-tournaments-body" hidden={!expanded}>
        {loading ? (
          <div className="week-tournaments-status">
            <progress aria-label={`Loading ${weekName} tournaments`} className="loading-spinner" />
            <span>Loading {weekName} tournaments…</span>
          </div>
        ) : null}

        {!loading && error ? (
          <div className="week-tournaments-error" role="alert">
            <span>Could not load the {selectedWeek.weekYear} calendar: {error}</span>
            <button type="button" className="btn btn-secondary week-retry-btn" onClick={onRetryLoad}>
              Retry
            </button>
          </div>
        ) : null}

        {resolveError ? (
          <div className="week-tournaments-error" role="alert">
            <span>{resolveError}</span>
          </div>
        ) : null}

        {!loading && !error && tournaments.length === 0 ? (
          <div className="week-tournaments-empty">
            No tournaments listed for {weekName}.
          </div>
        ) : null}

        {!loading && !error && tournaments.length > 0 ? (
          <ul className="tournament-list">
            {tournaments.map((tournament) => {
              const isSelected = activeTournamentId === tournament.id
              const isResolving = resolvingId === tournament.id
              const location = [tournament.city, tournament.countryCode].filter(Boolean).join(', ')
              const metaParts = [
                tournament.dateLabel,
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
                      if (
                        typeof window !== 'undefined' &&
                        window.matchMedia?.('(max-width: 640px)').matches
                      ) {
                        setExpanded(false)
                      }
                      onSelectTournament(tournament)
                    }}
                  >
                    <span className="tournament-item-top">
                      <span className="tournament-item-name">{tournament.name}</span>
                      {isResolving ? (
                        <progress
                          aria-label={`Opening ${tournament.name}`}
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
