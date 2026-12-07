import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { BwfPlayer, BwfTeam, BwfTournament, DayMatch } from '../lib/bwf'
import {
  buildTournamentDraws,
  buildTournamentDrawsFromResult,
  drawMatchMatchesFilters,
  sliceDrawRoundsByHalf,
  type DrawHalfFilter,
  type DrawMatchNode,
  type DrawRound,
  type TournamentDrawEvent,
  type TournamentDrawFetchResult,
} from '../lib/draw'
import { translatePlaceholderTeamName, useI18n } from '../lib/i18n'
import { fetchPlayerProfile, getPlayerProfileUrl } from '../lib/playerProfile'
import { buildCountryOptions, playerDisplayName, toSafeFlagUrl } from '../lib/schedule'
import { formatCalendarDateRange, getBrowserTimeZone } from '../lib/time'
import { CountryFlag } from './CountryFlag'
import { PlayerHovercard, type HoveredPlayerTarget } from './PlayerHovercard'
import { TournamentViewSwitch, type TournamentViewMode } from './TournamentViewSwitch'

interface DrawViewProps {
  tournament: BwfTournament
  drawResult: TournamentDrawFetchResult | null
  matches: DayMatch[] | null
  daysQueriedCount: number
  daysWithMatches: number
  loading: boolean
  error: string | null
  sourceTimeZone: string
  selectedCountry: string
  onSelectedCountryChange: (countryCode: string) => void
  onRefresh: () => void
  onSwitchView: (next: TournamentViewMode) => void
}

const BRACKET_ZOOM_MIN = 60
const BRACKET_ZOOM_MAX = 130
const BRACKET_ZOOM_STEP = 10

function buildPlayerTarget(
  matchKey: string,
  teamIndex: 1 | 2,
  playerIndex: number,
  player: BwfPlayer,
  partner: BwfPlayer | null,
  eventName: string,
): HoveredPlayerTarget {
  return {
    triggerKey: `draw:${matchKey}:t${teamIndex}:p${playerIndex}`,
    player,
    eventName,
    partnerId: partner?.id?.trim() || null,
    profileUrl: getPlayerProfileUrl(player),
  }
}

interface DrawTeamLaneProps {
  matchKey: string
  eventName: string
  teamIndex: 1 | 2
  team: BwfTeam
  seed: string | null
  isWinner: boolean
  isLoser: boolean
  scores: Array<{ value: number | null; won: boolean; lost: boolean }>
  hovercardId: string
  activeTriggerKey: string | null
  onTriggerIntent: (target: HoveredPlayerTarget, el: HTMLAnchorElement) => void
  onTriggerLeave: (triggerKey: string) => void
  onTriggerFocus: (target: HoveredPlayerTarget, el: HTMLAnchorElement) => void
  onTriggerBlur: (triggerKey: string) => void
}

function DrawTeamLane({
  matchKey,
  eventName,
  teamIndex,
  team,
  seed,
  isWinner,
  isLoser,
  scores,
  hovercardId,
  activeTriggerKey,
  onTriggerIntent,
  onTriggerLeave,
  onTriggerFocus,
  onTriggerBlur,
}: DrawTeamLaneProps) {
  const { locale, t } = useI18n()
  const players = team?.players ?? []
  const teamFlagUrl = toSafeFlagUrl(team?.countryFlagUrl)
  const teamCountryCode = team?.countryCode?.trim() || null
  const isDoubles = players.length > 1

  return (
    <div className={`draw-lane${isWinner ? ' is-winner' : ''}${isLoser ? ' is-loser' : ''}`}>
      <div className="draw-lane-team">
        <div className={`draw-lane-players${isDoubles ? ' is-doubles' : ''}`}>
          {players.length > 0 ? (
            players.map((player, idx) => {
              const name = playerDisplayName(player)
              const flagUrl = toSafeFlagUrl(player.countryFlagUrl) ?? (idx === 0 ? teamFlagUrl : null)
              const countryCode = player.countryCode?.trim() || (idx === 0 ? teamCountryCode : null)
              const partner = players.length === 2 ? (players[idx === 0 ? 1 : 0] ?? null) : null
              const target = buildPlayerTarget(matchKey, teamIndex, idx, player, partner, eventName)
              const isActive = activeTriggerKey === target.triggerKey

              return (
                <span className="draw-player-row" key={player.id || `${matchKey}-${teamIndex}-${idx}`}>
                  {flagUrl || countryCode ? (
                    <CountryFlag
                      flagUrl={flagUrl}
                      countryCode={countryCode}
                      countryName={player.countryName}
                    />
                  ) : null}
                  {target.profileUrl ? (
                    <a
                      href={target.profileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="draw-player-name player-trigger"
                      data-player-trigger={target.triggerKey}
                      aria-describedby={isActive ? hovercardId : undefined}
                      onMouseEnter={(event) => onTriggerIntent(target, event.currentTarget)}
                      onMouseLeave={() => onTriggerLeave(target.triggerKey)}
                      onFocus={(event) => onTriggerFocus(target, event.currentTarget)}
                      onBlur={() => onTriggerBlur(target.triggerKey)}
                    >
                      {name}
                    </a>
                  ) : (
                    <span className="draw-player-name">{name}</span>
                  )}
                </span>
              )
            })
          ) : (
            <span className="draw-player-row draw-player-tbd">
              {teamFlagUrl || teamCountryCode ? (
                <CountryFlag flagUrl={teamFlagUrl} countryCode={teamCountryCode} />
              ) : null}
              <span className="draw-player-name">{translatePlaceholderTeamName(locale, team?.teamName)}</span>
            </span>
          )}
        </div>

        <span className="draw-lane-badges">
          {seed ? <span className="draw-seed">[{seed}]</span> : null}
          {isWinner ? (
            <span className="draw-winner-check" title={t('schedule.winnerTitle')} aria-label={t('draw.winnerFallback')}>
              <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="none">
                <path
                  d="M3.25 8.5 6.5 11.75 12.75 4.5"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          ) : null}
        </span>
      </div>

      {scores.length > 0 ? (
        <div className="draw-lane-scores" aria-label={t('schedule.teamScoresAria', { team: teamIndex })}>
          {scores.map((cell, idx) => (
            <span
              key={idx}
              className={`draw-set-cell${cell.won ? ' is-set-won' : ''}${cell.lost ? ' is-set-lost' : ''}`}
            >
              {cell.value !== null ? cell.value : '–'}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  )
}

interface DrawMatchCardProps {
  node: DrawMatchNode
  isHighlighted: boolean
  isDimmed: boolean
  hovercardId: string
  activeTriggerKey: string | null
  onTriggerIntent: (target: HoveredPlayerTarget, el: HTMLAnchorElement) => void
  onTriggerLeave: (triggerKey: string) => void
  onTriggerFocus: (target: HoveredPlayerTarget, el: HTMLAnchorElement) => void
  onTriggerBlur: (triggerKey: string) => void
}

function DrawMatchCard({
  node,
  isHighlighted,
  isDimmed,
  hovercardId,
  activeTriggerKey,
  onTriggerIntent,
  onTriggerLeave,
  onTriggerFocus,
  onTriggerBlur,
}: DrawMatchCardProps) {
  const { t } = useI18n()
  const { match } = node
  const sets = Array.isArray(match.score)
    ? match.score.filter((s) => s.home !== null && s.home !== undefined && s.away !== null && s.away !== undefined)
    : []

  const team1Scores = sets.map((s, idx) => {
    const h = s.home ?? null
    const a = s.away ?? null
    const isFinalizedSet = !node.isLive || idx < sets.length - 1
    return {
      value: h,
      won: isFinalizedSet && h !== null && a !== null && h > a,
      lost: isFinalizedSet && h !== null && a !== null && h < a,
    }
  })

  const team2Scores = sets.map((s, idx) => {
    const h = s.home ?? null
    const a = s.away ?? null
    const isFinalizedSet = !node.isLive || idx < sets.length - 1
    return {
      value: a,
      won: isFinalizedSet && h !== null && a !== null && a > h,
      lost: isFinalizedSet && h !== null && a !== null && a < h,
    }
  })

  const team1Won = match.winner === 1
  const team2Won = match.winner === 2
  const hasWinner = team1Won || team2Won
  const scoreNote =
    match.scoreStatusValue && !/^normal$/i.test(match.scoreStatusValue.trim())
      ? match.scoreStatusValue.trim()
      : null

  const metaParts: string[] = []
  if (node.localDateShortLabel) {
    metaParts.push(node.localDateShortLabel)
  }
  if (node.localTimeLabel && !node.isFinished) {
    metaParts.push(node.localTimeLabel)
  }
  if (match.courtName && !node.isFinished) {
    metaParts.push(match.courtName)
  }

  return (
    <article
      className={`draw-match-card status-${node.statusTone}${node.isBye ? ' is-bye' : ''}${
        hasWinner && !node.isBye ? ' has-winner' : ''
      }${isHighlighted ? ' is-highlighted' : ''}${isDimmed ? ' is-dimmed' : ''}`}
    >
      <div className="draw-card-head">
        <span className="draw-card-meta">
          {node.isBye ? (
            <span className="draw-card-bye">{t('draw.bye')}</span>
          ) : node.isLive ? (
            <span className="draw-card-live">
              <span className="status-live-dot" aria-hidden="true" />
              {t('draw.live')}
            </span>
          ) : scoreNote ? (
            <span className="draw-card-note">{scoreNote}</span>
          ) : node.isFinished ? (
            <span className="draw-card-done">
              {node.localDateShortLabel || t('status.finished')}
            </span>
          ) : (
            <span className="draw-card-schedule">
              {metaParts.join(' · ') || t('draw.notScheduled')}
            </span>
          )}
        </span>

        {node.durationLabel && node.durationIso ? (
          <time
            className="draw-card-duration"
            dateTime={node.durationIso}
            title={t('schedule.matchDurationAria', { duration: node.durationLongLabel ?? node.durationLabel })}
          >
            {node.durationLabel}
          </time>
        ) : match.courtName && node.isLive ? (
          <span className="draw-card-court">{match.courtName}</span>
        ) : null}
      </div>

      <div className="draw-card-lanes">
        <DrawTeamLane
          matchKey={node.matchKey}
          eventName={match.eventName}
          teamIndex={1}
          team={match.team1}
          seed={match.team1seed}
          isWinner={team1Won}
          isLoser={team2Won}
          scores={team1Scores}
          hovercardId={hovercardId}
          activeTriggerKey={activeTriggerKey}
          onTriggerIntent={onTriggerIntent}
          onTriggerLeave={onTriggerLeave}
          onTriggerFocus={onTriggerFocus}
          onTriggerBlur={onTriggerBlur}
        />
        <DrawTeamLane
          matchKey={node.matchKey}
          eventName={match.eventName}
          teamIndex={2}
          team={match.team2}
          seed={match.team2seed}
          isWinner={team2Won}
          isLoser={team1Won}
          scores={team2Scores}
          hovercardId={hovercardId}
          activeTriggerKey={activeTriggerKey}
          onTriggerIntent={onTriggerIntent}
          onTriggerLeave={onTriggerLeave}
          onTriggerFocus={onTriggerFocus}
          onTriggerBlur={onTriggerBlur}
        />
      </div>
    </article>
  )
}

export function DrawView({
  tournament,
  drawResult,
  matches,
  daysQueriedCount,
  daysWithMatches,
  loading,
  error,
  sourceTimeZone,
  selectedCountry,
  onSelectedCountryChange,
  onRefresh,
  onSwitchView,
}: DrawViewProps) {
  const { locale, intlLocale, t } = useI18n()
  const [selectedEventKey, setSelectedEventKey] = useState<string>('')
  const [halfFilter, setHalfFilter] = useState<DrawHalfFilter>('all')
  const [zoomPercent, setZoomPercent] = useState<number>(100)
  const [searchQuery, setSearchQuery] = useState('')
  const [hoveredTarget, setHoveredTarget] = useState<HoveredPlayerTarget | null>(null)
  const [fallbackPosition, setFallbackPosition] = useState<{ top: number; left: number } | null>(null)

  const hovercardId = useId()
  const countrySelectId = useId()
  const searchInputId = useId()
  const hovercardRef = useRef<HTMLDivElement | null>(null)
  const roundColumnRefs = useRef<Map<string, HTMLElement>>(new Map())
  const openTimerRef = useRef<number | null>(null)
  const closeTimerRef = useRef<number | null>(null)

  const clearHoverTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current)
      openTimerRef.current = null
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }, [])

  useEffect(() => () => clearHoverTimers(), [clearHoverTimers])

  const openHovercard = useCallback((target: HoveredPlayerTarget, anchorEl: HTMLAnchorElement) => {
    const rect = anchorEl.getBoundingClientRect()
    const viewportWidth = window.innerWidth
    const cardWidth = 310
    const left = Math.max(12, Math.min(rect.left, viewportWidth - cardWidth - 12))
    const top = Math.min(window.innerHeight - 180, rect.bottom + 8)
    setFallbackPosition({ top: Math.max(12, top), left })
    setHoveredTarget(target)

    const playerId = target.player.id?.trim()
    if (playerId) {
      void fetchPlayerProfile(target.player, target.eventName, target.partnerId).catch(() => {})
    }

    const popoverEl = hovercardRef.current
    if (popoverEl && typeof popoverEl.showPopover === 'function') {
      try {
        if (!popoverEl.matches(':popover-open')) {
          popoverEl.showPopover()
        }
      } catch {
        // Fall back to fixed positioning
      }
    }
  }, [])

  const closeHovercard = useCallback(() => {
    setHoveredTarget(null)
    setFallbackPosition(null)
    const popoverEl = hovercardRef.current
    if (popoverEl && typeof popoverEl.hidePopover === 'function') {
      try {
        if (popoverEl.matches(':popover-open')) {
          popoverEl.hidePopover()
        }
      } catch {
        // Ignore if already closed
      }
    }
  }, [])

  const handleTriggerIntent = useCallback(
    (target: HoveredPlayerTarget, el: HTMLAnchorElement) => {
      clearHoverTimers()
      openTimerRef.current = window.setTimeout(() => {
        openTimerRef.current = null
        openHovercard(target, el)
      }, 180)
    },
    [clearHoverTimers, openHovercard],
  )

  const handleTriggerFocus = useCallback(
    (target: HoveredPlayerTarget, el: HTMLAnchorElement) => {
      clearHoverTimers()
      openHovercard(target, el)
    },
    [clearHoverTimers, openHovercard],
  )

  const handleTriggerLeave = useCallback(() => {
    clearHoverTimers()
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null
      closeHovercard()
    }, 150)
  }, [clearHoverTimers, closeHovercard])

  const handleHovercardMouseEnter = useCallback(() => {
    clearHoverTimers()
  }, [clearHoverTimers])

  const handleHovercardMouseLeave = useCallback(() => {
    handleTriggerLeave()
  }, [handleTriggerLeave])

  const allMatches = useMemo(() => drawResult?.matches ?? matches ?? [], [drawResult, matches])
  const draws = useMemo(
    () =>
      drawResult
        ? buildTournamentDrawsFromResult(drawResult, tournament.code, sourceTimeZone, locale)
        : buildTournamentDraws(allMatches, tournament.code, sourceTimeZone, locale),
    [drawResult, allMatches, tournament.code, sourceTimeZone, locale],
  )

  const countries = useMemo(() => buildCountryOptions(allMatches), [allMatches])

  const activeEvent: TournamentDrawEvent | null = useMemo(() => {
    if (draws.length === 0) {
      return null
    }
    return draws.find((event) => event.key === selectedEventKey) ?? draws[0]!
  }, [draws, selectedEventKey])

  const canSplitHalves = useMemo(
    () =>
      Boolean(
        activeEvent &&
          !activeEvent.isGroupStage &&
          activeEvent.rounds.some((round) => round.matches.length >= 2),
      ),
    [activeEvent],
  )

  const effectiveHalfFilter: DrawHalfFilter = canSplitHalves ? halfFilter : 'all'

  const visibleRounds = useMemo(
    () => (activeEvent ? sliceDrawRoundsByHalf(activeEvent.rounds, effectiveHalfFilter) : []),
    [activeEvent, effectiveHalfFilter],
  )

  const totalLiveCount = useMemo(
    () => draws.reduce((sum, event) => sum + event.liveMatches, 0),
    [draws],
  )

  const totalMatchCount = useMemo(
    () => draws.reduce((sum, event) => sum + event.totalMatches, 0),
    [draws],
  )

  const venue = [tournament.venue_name, tournament.venue_address1].filter(Boolean).join(', ')
  const startIso = tournament.start_date?.slice(0, 10) ?? ''
  const endIso = tournament.end_date?.slice(0, 10) || startIso
  const dateRangeLabel = formatCalendarDateRange(startIso, endIso, intlLocale) || tournament.date || ''
  const localTz = getBrowserTimeZone()

  const hasFilters = Boolean(selectedCountry || searchQuery.trim())

  const activeEventFilterStats = useMemo(() => {
    const matchedKeys = new Set<string>()
    for (const round of visibleRounds) {
      for (const node of round.matches) {
        if (drawMatchMatchesFilters(node, selectedCountry, searchQuery)) {
          matchedKeys.add(node.matchKey)
        }
      }
    }
    return { matchedCount: matchedKeys.size, matchedKeys }
  }, [visibleRounds, selectedCountry, searchQuery])

  const handleJumpToRound = useCallback((roundId: string) => {
    const el = roundColumnRefs.current.get(roundId)
    if (!el) {
      return
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' })
  }, [])

  const handleZoomOut = useCallback(() => {
    setZoomPercent((current) => Math.max(BRACKET_ZOOM_MIN, current - BRACKET_ZOOM_STEP))
  }, [])

  const handleZoomIn = useCallback(() => {
    setZoomPercent((current) => Math.min(BRACKET_ZOOM_MAX, current + BRACKET_ZOOM_STEP))
  }, [])

  const handleZoomReset = useCallback(() => {
    setZoomPercent(100)
  }, [])

  const renderRoundColumn = (round: DrawRound) => {
    const pairedMatches: Array<[DrawMatchNode, DrawMatchNode | null]> = []
    if (round.connectsToNext) {
      for (let i = 0; i < round.matches.length; i += 2) {
        pairedMatches.push([round.matches[i]!, round.matches[i + 1] ?? null])
      }
    }

    return (
      <section
        key={round.id}
        className={`draw-round-col${round.connectsToNext ? ' has-connectors' : ''}`}
        ref={(node) => {
          if (node) {
            roundColumnRefs.current.set(round.id, node)
          } else {
            roundColumnRefs.current.delete(round.id)
          }
        }}
      >
        <header className="draw-round-header">
          <h3 className="draw-round-title" title={round.name}>
            {round.name}
          </h3>
          <span className="draw-round-count">{round.matches.length}</span>
        </header>

        <div className="draw-round-body">
          {round.connectsToNext
            ? pairedMatches.map(([topNode, bottomNode], pairIdx) => (
                <div className="draw-bracket-pair" key={`${round.id}-pair-${pairIdx}`}>
                  <div className="draw-bracket-slot">
                    <DrawMatchCard
                      node={topNode}
                      isHighlighted={hasFilters && activeEventFilterStats.matchedKeys.has(topNode.matchKey)}
                      isDimmed={hasFilters && !activeEventFilterStats.matchedKeys.has(topNode.matchKey)}
                      hovercardId={hovercardId}
                      activeTriggerKey={hoveredTarget?.triggerKey ?? null}
                      onTriggerIntent={handleTriggerIntent}
                      onTriggerLeave={handleTriggerLeave}
                      onTriggerFocus={handleTriggerFocus}
                      onTriggerBlur={handleTriggerLeave}
                    />
                  </div>
                  {bottomNode ? (
                    <div className="draw-bracket-slot">
                      <DrawMatchCard
                        node={bottomNode}
                        isHighlighted={hasFilters && activeEventFilterStats.matchedKeys.has(bottomNode.matchKey)}
                        isDimmed={hasFilters && !activeEventFilterStats.matchedKeys.has(bottomNode.matchKey)}
                        hovercardId={hovercardId}
                        activeTriggerKey={hoveredTarget?.triggerKey ?? null}
                        onTriggerIntent={handleTriggerIntent}
                        onTriggerLeave={handleTriggerLeave}
                        onTriggerFocus={handleTriggerFocus}
                        onTriggerBlur={handleTriggerLeave}
                      />
                    </div>
                  ) : null}
                </div>
              ))
            : round.matches.map((node) => (
                <div className="draw-bracket-slot draw-bracket-slot--single" key={node.matchKey}>
                  <DrawMatchCard
                    node={node}
                    isHighlighted={hasFilters && activeEventFilterStats.matchedKeys.has(node.matchKey)}
                    isDimmed={hasFilters && !activeEventFilterStats.matchedKeys.has(node.matchKey)}
                    hovercardId={hovercardId}
                    activeTriggerKey={hoveredTarget?.triggerKey ?? null}
                    onTriggerIntent={handleTriggerIntent}
                    onTriggerLeave={handleTriggerLeave}
                    onTriggerFocus={handleTriggerFocus}
                    onTriggerBlur={handleTriggerLeave}
                  />
                </div>
              ))}
        </div>
      </section>
    )
  }

  const halfSuffixLabel =
    effectiveHalfFilter === 'top'
      ? t('draw.halfTopSuffix')
      : effectiveHalfFilter === 'bottom'
        ? t('draw.halfBottomSuffix')
        : ''

  return (
    <div className="draw-view">
      <header className="schedule-header draw-header">
        <div className="schedule-header-top">
          <div className="draw-header-title">
            <h2>{tournament.name}</h2>
            {venue ? <p className="schedule-venue">{venue}</p> : null}
            {dateRangeLabel ? (
              <p className="schedule-date">{t('draw.subtitle', { range: dateRangeLabel })}</p>
            ) : null}
          </div>

          <div className="draw-header-actions">
            <TournamentViewSwitch value="draw" onChange={onSwitchView} />
            <button
              type="button"
              className="btn btn-secondary draw-action-btn"
              onClick={onRefresh}
              disabled={loading}
            >
              {loading ? t('app.refreshing') : t('app.refresh')}
            </button>
          </div>
        </div>

        <div className="draw-header-subrow">
          <div className="schedule-summary-pills">
            {totalLiveCount > 0 ? (
              <span className="summary-pill is-live">
                <span className="court-live-dot" aria-hidden="true" />
                {t('draw.liveCount', { count: totalLiveCount })}
              </span>
            ) : null}
            {draws.length > 0 ? (
              <>
                <span className="summary-pill">
                  {t(draws.length === 1 ? 'draw.drawOne' : 'draw.drawMany', { count: draws.length })}
                </span>
                <span className="summary-pill">
                  {t(totalMatchCount === 1 ? 'schedule.matchOne' : 'schedule.matchMany', {
                    count: totalMatchCount,
                  })}
                </span>
              </>
            ) : null}
            {daysQueriedCount > 0 ? (
              <span className="summary-pill">
                {t(daysQueriedCount === 1 ? 'draw.daysScheduledOne' : 'draw.daysScheduledMany', {
                  withMatches: daysWithMatches,
                  total: daysQueriedCount,
                })}
              </span>
            ) : null}
          </div>

          <p className="draw-timezone-inline">
            {t('draw.timezoneBefore')} <strong>{localTz}</strong> {t('draw.timezoneFrom', { tz: sourceTimeZone })}
          </p>
        </div>
      </header>

      {loading && draws.length === 0 ? (
        <div className="status-box draw-loading-box">
          <progress aria-label={t('app.loadingDraw')} className="loading-spinner" />
          <span>{t('app.loadingDraw')}</span>
        </div>
      ) : error && draws.length === 0 ? (
        <div className="status-box empty-state-box error-box" role="alert">
          <p>{t('draw.loadError', { error })}</p>
          <div className="draw-empty-actions">
            <button type="button" className="btn btn-secondary" onClick={onRefresh}>
              {t('weekTmt.retry')}
            </button>
          </div>
        </div>
      ) : draws.length === 0 ? (
        <div className="status-box empty-state-box">
          <p>{t('draw.empty', { name: tournament.name })}</p>
          <div className="draw-empty-actions">
            <button type="button" className="btn btn-secondary" onClick={onRefresh} disabled={loading}>
              {t('draw.refreshDraw')}
            </button>
          </div>
        </div>
      ) : activeEvent ? (
        <div className="draw-workspace">
          <div className="draw-event-tabs" role="tablist" aria-label={t('draw.tabsAria')}>
            {draws.map((event) => {
              const isSelected = event.key === activeEvent.key
              return (
                <button
                  key={event.key}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={`draw-event-tab${isSelected ? ' is-active' : ''}`}
                  onClick={() => setSelectedEventKey(event.key)}
                >
                  {event.liveMatches > 0 ? <span className="court-live-dot" aria-hidden="true" /> : null}
                  <span className="draw-event-tab-label">{event.shortLabel}</span>
                  <span className="draw-event-tab-count">{event.totalMatches}</span>
                </button>
              )
            })}
          </div>

          <div className="draw-panel">
            <div className="draw-toolbar">
              <div className="draw-toolbar-title-group">
                <h3 className="draw-event-heading">{activeEvent.drawName}</h3>
                <span className="draw-event-progress">
                  {t('draw.completedProgress', {
                    completed: activeEvent.completedMatches,
                    total: activeEvent.totalMatches,
                  })}
                </span>
              </div>

              <div className="draw-toolbar-controls">
                <div className="draw-search-wrap">
                  <label className="visually-hidden" htmlFor={searchInputId}>
                    {t('draw.searchLabel')}
                  </label>
                  <input
                    id={searchInputId}
                    type="search"
                    className="draw-search-input"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder={t('draw.searchPlaceholder')}
                  />
                </div>

                {countries.length > 0 ? (
                  <div className="draw-country-wrap">
                    <label className="visually-hidden" htmlFor={countrySelectId}>
                      {t('draw.filterCountryAria')}
                    </label>
                    <select
                      id={countrySelectId}
                      className="interval-select draw-country-select"
                      value={selectedCountry}
                      onChange={(event) => onSelectedCountryChange(event.target.value)}
                    >
                      <option value="">{t('draw.allCountries')}</option>
                      {countries.map((option) => (
                        <option key={option.code} value={option.code}>
                          {option.name} ({option.code})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}

                {canSplitHalves ? (
                  <div className="draw-half-switch" role="group" aria-label={t('draw.halfGroupAria')}>
                    <button
                      type="button"
                      className={`draw-half-btn${effectiveHalfFilter === 'all' ? ' is-active' : ''}`}
                      aria-pressed={effectiveHalfFilter === 'all'}
                      onClick={() => setHalfFilter('all')}
                    >
                      {t('draw.halfFull')}
                    </button>
                    <button
                      type="button"
                      className={`draw-half-btn${effectiveHalfFilter === 'top' ? ' is-active' : ''}`}
                      aria-pressed={effectiveHalfFilter === 'top'}
                      onClick={() => setHalfFilter('top')}
                    >
                      {t('draw.halfTop')}
                    </button>
                    <button
                      type="button"
                      className={`draw-half-btn${effectiveHalfFilter === 'bottom' ? ' is-active' : ''}`}
                      aria-pressed={effectiveHalfFilter === 'bottom'}
                      onClick={() => setHalfFilter('bottom')}
                    >
                      {t('draw.halfBottom')}
                    </button>
                  </div>
                ) : null}

                <div className="draw-zoom-group" role="group" aria-label={t('draw.zoomGroupAria')}>
                  <button
                    type="button"
                    className="draw-zoom-btn"
                    aria-label={t('draw.zoomOut')}
                    onClick={handleZoomOut}
                    disabled={zoomPercent <= BRACKET_ZOOM_MIN}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    className="draw-zoom-btn draw-zoom-reset"
                    aria-label={t('draw.zoomReset', { percent: zoomPercent })}
                    onClick={handleZoomReset}
                    disabled={zoomPercent === 100}
                  >
                    {zoomPercent}%
                  </button>
                  <button
                    type="button"
                    className="draw-zoom-btn"
                    aria-label={t('draw.zoomIn')}
                    onClick={handleZoomIn}
                    disabled={zoomPercent >= BRACKET_ZOOM_MAX}
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {hasFilters ? (
              <div className="draw-filter-status">
                <span>
                  {t(activeEventFilterStats.matchedCount === 1 ? 'draw.matchingOne' : 'draw.matchingMany', {
                    count: activeEventFilterStats.matchedCount,
                    event: activeEvent.shortLabel,
                    half: halfSuffixLabel,
                  })}
                </span>
                <button
                  type="button"
                  className="sidebar-text-btn"
                  onClick={() => {
                    setSearchQuery('')
                    onSelectedCountryChange('')
                  }}
                >
                  {t('schedule.clearFilters')}
                </button>
              </div>
            ) : null}

            {activeEvent.champion ? (
              <div className="draw-champion-banner">
                <span className="draw-champion-label">
                  <svg
                    viewBox="0 0 16 16"
                    width="15"
                    height="15"
                    aria-hidden="true"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M4.5 2.5h7v3.75a3.5 3.5 0 1 1-7 0V2.5ZM4.5 4H2.5a1.5 1.5 0 0 0 1.5 2.5h.5M11.5 4h2A1.5 1.5 0 0 1 12 6.5h-.5M8 9.75v3M5.5 13.25h5" />
                  </svg>
                  {t('draw.champion')}
                </span>
                <span className="draw-champion-team">
                  {activeEvent.champion.team.countryFlagUrl || activeEvent.champion.team.countryCode ? (
                    <CountryFlag
                      flagUrl={toSafeFlagUrl(activeEvent.champion.team.countryFlagUrl)}
                      countryCode={activeEvent.champion.team.countryCode}
                    />
                  ) : null}
                  <strong>
                    {activeEvent.champion.team.players.length > 0
                      ? activeEvent.champion.team.players.map((p) => playerDisplayName(p)).join(' / ')
                      : activeEvent.champion.team.teamName || t('draw.winnerFallback')}
                  </strong>
                  {activeEvent.champion.seed ? (
                    <span className="draw-seed">[{activeEvent.champion.seed}]</span>
                  ) : null}
                </span>
                {activeEvent.champion.finalMatch.match.score?.length > 0 ? (
                  <span className="draw-champion-score">
                    {activeEvent.champion.finalMatch.match.score
                      .filter((s) => s.home !== null && s.away !== null)
                      .map((s) => `${s.home}-${s.away}`)
                      .join(', ')}
                  </span>
                ) : null}
              </div>
            ) : null}

            {visibleRounds.length > 1 ? (
              <nav className="draw-round-jump" aria-label={t('draw.jumpToRoundAria')}>
                {visibleRounds.map((round) => (
                  <button
                    key={round.id}
                    type="button"
                    className="draw-round-jump-btn"
                    onClick={() => handleJumpToRound(round.id)}
                  >
                    {round.shortName}
                  </button>
                ))}
              </nav>
            ) : null}

            <div className="draw-bracket-scroll">
              <div className="draw-bracket-grid" data-zoom={zoomPercent}>
                {visibleRounds.map((round) => renderRoundColumn(round))}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <PlayerHovercard
        hovercardId={hovercardId}
        hovercardRef={hovercardRef}
        target={hoveredTarget}
        fallbackPosition={fallbackPosition}
        onMouseEnterCard={handleHovercardMouseEnter}
        onMouseLeaveCard={handleHovercardMouseLeave}
      />
    </div>
  )
}
