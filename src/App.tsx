import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { DayMatch, BwfTournament, CalendarTournament } from './lib/bwf'
import {
  applyDateToUrl,
  buildTournamentResultsUrl,
  extractTournamentIdFromUrl,
  extractTrailingIsoDate,
  fetchBwfTournamentById,
  fetchBwfTournamentDetails,
  fetchCalendarTournaments,
  fetchDayMatches,
  inferTournamentTimeZone,
  normalizeInitialBwfUrl,
  validateBwfUrl,
} from './lib/bwf'
import {
  clearTournamentDrawCache,
  fetchTournamentDrawMatches,
  type TournamentDrawFetchResult,
} from './lib/draw'
import { browserTimeZoneLabel, convertHtmlTimeText, fetchRawPageHtml } from './lib/content'
import {
  applyThemeMeta,
  getSystemTheme,
  loadThemePreference,
  saveThemePreference,
  subscribeSystemTheme,
  subscribeThemeStorage,
  type ResolvedTheme,
  type ThemePreference,
} from './lib/theme'
import { getRecentIsoWeeks, getTodayIsoDate, getWeekDaysForMonday, normalizeTimeZone } from './lib/time'
import {
  detectNewlyStartedMatchTimes,
  getMatchKey,
  isMatchUpcoming,
  loadActualStartTimes,
  resolveServingTeamsForMatches,
  saveActualStartTimes,
  subscribeActualStartTimesStorage,
  type ActualStartTimesMap,
  type MatchScoreSnapshot,
  type ServingTeamsMap,
} from './lib/schedule'
import { DrawView } from './components/DrawView'
import { LanguageSelector } from './components/LanguageSelector'
import { WeekTournaments } from './components/WeekTournaments'
import { ScheduleView } from './components/ScheduleView'
import { PageView } from './components/PageView'
import { ThemeSelector } from './components/ThemeSelector'
import type { TournamentViewMode } from './components/TournamentViewSwitch'
import { UpdateBanner } from './components/UpdateBanner'
import { WeekDateSelector } from './components/WeekDateSelector'
import { useI18n } from './lib/i18n'
import {
  checkForAppUpdates,
  getAppVersion,
  getSafeReleaseUrl,
  isDesktopApp,
  loadDismissedUpdateVersion,
  saveDismissedUpdateVersion,
  type UpdateCheckResult,
} from './lib/update'
import {
  clampDesktopZoomFactor,
  getDesktopBridge,
  loadSavedZoomFactor,
  saveZoomFactor,
  type DesktopZoomAction,
} from './lib/desktop'

declare global {
  interface Window {
    __BWF_INITIAL_URL__?: string
  }
}

const DEFAULT_SOURCE_TIME_ZONE = 'Europe/Berlin'
const DEFAULT_AUTO_REFRESH_INTERVAL_SEC = 60

function getInitialUrl(): string {
  const queryUrl = new URLSearchParams(window.location.search).get('url')?.trim()
  if (queryUrl) {
    return normalizeInitialBwfUrl(queryUrl, getTodayIsoDate())
  }
  return window.__BWF_INITIAL_URL__?.trim() ?? ''
}

interface ContentState {
  kind: 'schedule' | 'draw' | 'html'
  rawHtml: string | null
  pageTitle: string | null
  matches: DayMatch[] | null
  tournament: BwfTournament | null
  sourceTimeZone: string
  contextDate: string
  fetchedAtMs: number
  drawResult?: TournamentDrawFetchResult | null
  drawDaysQueried?: number
  drawDaysWithMatches?: number
}

export default function App() {
  const { locale, intlLocale, t } = useI18n()
  const [initialUrl] = useState(() => getInitialUrl())
  const [initialValidation] = useState(() => (initialUrl ? validateBwfUrl(initialUrl, locale) : null))
  const [url, setUrl] = useState(initialUrl)
  const [submittedUrl, setSubmittedUrl] = useState(() => (initialValidation?.valid ? initialValidation.normalizedUrl : ''))
  const [urlValidationError, setUrlValidationError] = useState<string | null>(() =>
    initialValidation && !initialValidation.valid ? initialValidation.error : null,
  )
  const [showUrlForm, setShowUrlForm] = useState(() => Boolean(initialValidation && !initialValidation.valid))
  const [urlAnnouncement, setUrlAnnouncement] = useState('')
  const [todayIso, setTodayIso] = useState(() => getTodayIsoDate())
  const [sourceTimeZone, setSourceTimeZone] = useState(DEFAULT_SOURCE_TIME_ZONE)
  const [manualTimeZoneOverride, setManualTimeZoneOverride] = useState(false)
  const [content, setContent] = useState<ContentState | null>(null)
  const [activeView, setActiveView] = useState<TournamentViewMode>('schedule')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const [refreshKey, setRefreshKey] = useState(0)
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [autoRefreshIntervalSec, setAutoRefreshIntervalSec] = useState(DEFAULT_AUTO_REFRESH_INTERVAL_SEC)
  const [secondsUntilRefresh, setSecondsUntilRefresh] = useState<number | null>(null)
  const [onlyInProgress, setOnlyInProgress] = useState(false)
  const [selectedCountry, setSelectedCountry] = useState('')
  const [themePreference, setThemePreference] = useState<ThemePreference>(() => loadThemePreference())
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(() => getSystemTheme())
  const [actualStartTimes, setActualStartTimes] = useState<ActualStartTimesMap>(() => loadActualStartTimes())
  const [servingTeams, setServingTeams] = useState<ServingTeamsMap>({})
  const [calendarTournaments, setCalendarTournaments] = useState<CalendarTournament[]>([])
  const [calendarLoading, setCalendarLoading] = useState(true)
  const [calendarError, setCalendarError] = useState<string | null>(null)
  const [calendarRetryKey, setCalendarRetryKey] = useState(0)
  const [selectedWeekKey, setSelectedWeekKey] = useState<string | null>(null)
  const [resolvingTournamentId, setResolvingTournamentId] = useState<string | null>(null)
  const [resolveTournamentError, setResolveTournamentError] = useState<string | null>(null)
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null)
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false)
  const [checkingUpdates, setCheckingUpdates] = useState(false)
  const [manualUpdateStatus, setManualUpdateStatus] = useState<string | null>(null)
  const [zoomFactor, setZoomFactor] = useState(1)

  const desktopApp = isDesktopApp()
  const appVersion = getAppVersion()

  const manualTimeZoneOverrideRef = useRef(false)
  const sourceTimeZoneRef = useRef(sourceTimeZone)
  const autoRefreshRef = useRef(autoRefresh)
  const autoRefreshIntervalSecRef = useRef(autoRefreshIntervalSec)
  const actualStartTimesRef = useRef(actualStartTimes)
  const matchSnapshotRef = useRef<{
    scopeKey: string
    upcomingByKey: Map<string, boolean>
    fetchedAtMs: number
    autoRefreshWasEnabled: boolean
  } | null>(null)
  const scoreSnapshotRef = useRef<{
    scopeKey: string
    snapshots: Map<string, MatchScoreSnapshot>
  } | null>(null)
  const loadIdRef = useRef(0)
  const selectTournamentSeqRef = useRef(0)
  const forceDrawRefreshRef = useRef(false)
  const urlInputRef = useRef<HTMLInputElement | null>(null)
  const urlDirtyRef = useRef(Boolean(initialValidation && !initialValidation.valid))
  const urlHasBlurredRef = useRef(Boolean(initialValidation && !initialValidation.valid))
  const announceTimerRef = useRef<number | null>(null)

  const weekOptions = useMemo(() => {
    void todayIso
    return getRecentIsoWeeks(52, {
      locale: intlLocale,
      formatOptionLabel: ({ week, rangeLabel, isCurrent }) =>
        `${isCurrent ? t('weekDate.thisWeekPrefix') : ''}${t('weekDate.weekOption', { week, range: rangeLabel })}`,
    })
  }, [todayIso, intlLocale, t])

  const selectedWeek = useMemo(() => {
    if (selectedWeekKey) {
      const match = weekOptions.find((option) => option.key === selectedWeekKey)
      if (match) {
        return match
      }
    }
    return weekOptions[0]!
  }, [selectedWeekKey, weekOptions])

  const weekDays = useMemo(
    () => getWeekDaysForMonday(selectedWeek.mondayIso, todayIso, intlLocale),
    [selectedWeek.mondayIso, todayIso, intlLocale],
  )

  const visibleCalendarTournaments = useMemo(
    () =>
      calendarTournaments.filter(
        (tournament) => tournament.weekYear === selectedWeek.weekYear && tournament.week === selectedWeek.week,
      ),
    [calendarTournaments, selectedWeek],
  )

  const calendarYears = useMemo(() => {
    const years = new Set<number>()
    years.add(Number(selectedWeek.mondayIso.slice(0, 4)))
    years.add(Number(selectedWeek.sundayIso.slice(0, 4)))
    return Array.from(years).sort((a, b) => a - b)
  }, [selectedWeek])

  const activeUrlDate = useMemo(() => extractTrailingIsoDate(url), [url])
  const activeTournamentId = useMemo(() => extractTournamentIdFromUrl(url), [url])

  useEffect(() => {
    let cancelled = false
    void Promise.all(calendarYears.map((year) => fetchCalendarTournaments(year)))
      .then((lists) => {
        if (cancelled) {
          return
        }
        const byId = new Map<string, CalendarTournament>()
        for (const list of lists) {
          for (const tournament of list) {
            byId.set(tournament.id, tournament)
          }
        }
        setCalendarTournaments(Array.from(byId.values()))
      })
      .catch((e) => {
        if (!cancelled) {
          setCalendarError(e instanceof Error ? e.message : t('app.failedToLoadCalendar'))
        }
      })
      .finally(() => {
        if (!cancelled) {
          setCalendarLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [calendarYears, calendarRetryKey, t])

  useEffect(() => {
    const refreshToday = () => {
      const next = getTodayIsoDate()
      setTodayIso((current) => (current === next ? current : next))
    }
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshToday()
      }
    }
    window.addEventListener('focus', refreshToday)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      window.removeEventListener('focus', refreshToday)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  const displayedUrlValidationError = useMemo(() => {
    if (!urlValidationError) {
      return null
    }
    const validation = validateBwfUrl(url, locale)
    return validation.valid ? null : validation.error
  }, [urlValidationError, url, locale])

  useEffect(() => {
    const input = urlInputRef.current
    if (!input) {
      return
    }
    const validation = validateBwfUrl(url, locale)
    input.setCustomValidity(validation.valid ? '' : validation.error)
  }, [url, locale])

  useEffect(
    () => () => {
      if (announceTimerRef.current !== null) {
        window.clearTimeout(announceTimerRef.current)
      }
    },
    [],
  )

  useEffect(() => {
    sourceTimeZoneRef.current = sourceTimeZone
  }, [sourceTimeZone])

  useEffect(() => {
    autoRefreshRef.current = autoRefresh
    if (!autoRefresh && matchSnapshotRef.current) {
      matchSnapshotRef.current.autoRefreshWasEnabled = false
    }
  }, [autoRefresh])

  useEffect(() => {
    autoRefreshIntervalSecRef.current = autoRefreshIntervalSec
  }, [autoRefreshIntervalSec])

  useEffect(() => {
    actualStartTimesRef.current = actualStartTimes
  }, [actualStartTimes])

  useEffect(
    () =>
      subscribeActualStartTimesStorage((next) => {
        actualStartTimesRef.current = next
        setActualStartTimes(next)
      }),
    [],
  )

  useEffect(() => {
    applyThemeMeta(themePreference)
  }, [themePreference])

  useEffect(() => subscribeSystemTheme(setSystemTheme), [])

  useEffect(
    () =>
      subscribeThemeStorage((next) => {
        setThemePreference(next)
        applyThemeMeta(next)
      }),
    [],
  )

  const handleThemeChange = useCallback((next: ThemePreference) => {
    setThemePreference(next)
    saveThemePreference(next)
    applyThemeMeta(next)
  }, [])

  useEffect(() => {
    if (!desktopApp) {
      return
    }
    const controller = new AbortController()
    void checkForAppUpdates(false, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) {
          return
        }
        setUpdateResult(result)
        if (result.status === 'update-available' && result.latestVersion) {
          setUpdateBannerDismissed(loadDismissedUpdateVersion() === result.latestVersion)
        }
      })
      .catch(() => {
        // Startup background update checks fail silently when offline.
      })
    return () => {
      controller.abort()
    }
  }, [desktopApp])

  const handleManualUpdateCheck = useCallback(async () => {
    if (!desktopApp || checkingUpdates) {
      return
    }
    setCheckingUpdates(true)
    setManualUpdateStatus(null)
    try {
      const result = await checkForAppUpdates(true)
      setUpdateResult(result)
      if (result.status === 'update-available' && result.latestVersion) {
        setUpdateBannerDismissed(false)
        setManualUpdateStatus(t('app.updateAvailable', { version: result.latestVersion }))
      } else if (result.status === 'up-to-date') {
        setManualUpdateStatus(t('app.upToDate', { version: result.currentVersion }))
      } else {
        setManualUpdateStatus(result.error ?? t('app.updateCheckFailed'))
      }
    } catch {
      setManualUpdateStatus(t('app.updateCheckFailed'))
    } finally {
      setCheckingUpdates(false)
    }
  }, [checkingUpdates, desktopApp, t])

  const handleDismissUpdateBanner = useCallback(() => {
    if (updateResult?.latestVersion) {
      saveDismissedUpdateVersion(updateResult.latestVersion)
    }
    setUpdateBannerDismissed(true)
  }, [updateResult])

  useEffect(() => {
    const bridge = getDesktopBridge()
    if (!desktopApp || !bridge) {
      return
    }
    let active = true
    const savedZoom = loadSavedZoomFactor()
    const initPromise =
      savedZoom !== null && Math.abs(savedZoom - 1) > 0.001
        ? bridge.setZoomFactor(savedZoom)
        : bridge.getZoomFactor()
    void initPromise.then((factor) => {
      if (active) {
        const clamped = clampDesktopZoomFactor(factor)
        setZoomFactor(clamped)
        saveZoomFactor(clamped)
      }
    })

    const unsubscribe = bridge.onZoomChanged((factor) => {
      const clamped = clampDesktopZoomFactor(factor)
      setZoomFactor(clamped)
      saveZoomFactor(clamped)
    })

    const handleWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.deltaY === 0) {
        return
      }
      event.preventDefault()
      void bridge.zoom(event.deltaY < 0 ? 'in' : 'out')
    }
    window.addEventListener('wheel', handleWheel, { passive: false })

    return () => {
      active = false
      unsubscribe()
      window.removeEventListener('wheel', handleWheel)
    }
  }, [desktopApp])

  const handleDesktopZoom = useCallback((action: DesktopZoomAction) => {
    const bridge = getDesktopBridge()
    if (!bridge) {
      return
    }
    void bridge.zoom(action)
  }, [])

  const runLoad = useCallback(async (targetUrl: string, viewMode: TournamentViewMode) => {
    const loadId = ++loadIdRef.current
    setLoading(true)
    setError(null)
    try {
      const withProtocol = /^https?:\/\//i.test(targetUrl) ? targetUrl : `https://${targetUrl}`
      const details = await fetchBwfTournamentDetails(withProtocol)
      if (loadId !== loadIdRef.current) {
        return
      }
      if (details) {
        if (viewMode === 'draw') {
          const forceRefresh = forceDrawRefreshRef.current
          forceDrawRefreshRef.current = false
          const startDate = details.tournament.start_date.slice(0, 10)
          const drawResult = await fetchTournamentDrawMatches(details.tournament, { forceRefresh })
          if (loadId !== loadIdRef.current) {
            return
          }

          const currentTz = sourceTimeZoneRef.current.trim()
          let resolvedTimeZone = normalizeTimeZone(currentTz) ?? DEFAULT_SOURCE_TIME_ZONE
          if (!manualTimeZoneOverrideRef.current) {
            const detected = inferTournamentTimeZone(details.tournament, drawResult.matches)
            if (detected) {
              resolvedTimeZone = detected
              setSourceTimeZone(detected)
            }
          }

          setContent({
            kind: 'draw',
            rawHtml: null,
            pageTitle: null,
            matches: drawResult.matches,
            tournament: details.tournament,
            sourceTimeZone: resolvedTimeZone,
            contextDate: startDate,
            fetchedAtMs: drawResult.fetchedAtMs,
            drawResult,
            drawDaysQueried: drawResult.datesQueried.length,
            drawDaysWithMatches: drawResult.daysWithMatches,
          })
          return
        }

        const urlDateMatch = /(\d{4}-\d{2}-\d{2})\/?$/.exec(new URL(withProtocol).pathname)?.[1]
        const startDate = details.tournament.start_date.slice(0, 10)
        const contextDate = urlDateMatch ?? startDate
        const matches = await fetchDayMatches(details.tournament.code, contextDate)
        if (loadId !== loadIdRef.current) {
          return
        }

        const scopeKey = `${details.tournament.code}:${contextDate}`
        const fetchedAtMs = Date.now()
        const prevSnapshot = matchSnapshotRef.current
        const maxPollGapMs = Math.max(autoRefreshIntervalSecRef.current * 1000 * 2, 3 * 60 * 1000)

        if (
          prevSnapshot &&
          prevSnapshot.scopeKey === scopeKey &&
          prevSnapshot.autoRefreshWasEnabled &&
          autoRefreshRef.current &&
          fetchedAtMs - prevSnapshot.fetchedAtMs <= maxPollGapMs
        ) {
          const newlyCaptured = detectNewlyStartedMatchTimes({
            matches,
            tournamentCode: details.tournament.code,
            previousUpcomingByKey: prevSnapshot.upcomingByKey,
            existingActualStartTimes: actualStartTimesRef.current,
            nowMs: fetchedAtMs,
          })
          if (Object.keys(newlyCaptured).length > 0) {
            const merged = saveActualStartTimes(
              { ...actualStartTimesRef.current, ...newlyCaptured },
              fetchedAtMs,
            )
            actualStartTimesRef.current = merged
            setActualStartTimes(merged)
          }
        }

        const nextUpcomingByKey = new Map<string, boolean>()
        for (const match of matches) {
          nextUpcomingByKey.set(getMatchKey(match, details.tournament.code), isMatchUpcoming(match))
        }
        matchSnapshotRef.current = {
          scopeKey,
          upcomingByKey: nextUpcomingByKey,
          fetchedAtMs,
          autoRefreshWasEnabled: autoRefreshRef.current,
        }

        const previousScoreSnapshots =
          scoreSnapshotRef.current && scoreSnapshotRef.current.scopeKey === scopeKey
            ? scoreSnapshotRef.current.snapshots
            : new Map<string, MatchScoreSnapshot>()
        const { servingTeams: nextServingTeams, snapshots: nextScoreSnapshots } = resolveServingTeamsForMatches(
          matches,
          details.tournament.code,
          previousScoreSnapshots,
        )
        scoreSnapshotRef.current = {
          scopeKey,
          snapshots: nextScoreSnapshots,
        }
        setServingTeams(nextServingTeams)

        const currentTz = sourceTimeZoneRef.current.trim()
        let resolvedTimeZone = normalizeTimeZone(currentTz) ?? DEFAULT_SOURCE_TIME_ZONE
        if (!manualTimeZoneOverrideRef.current) {
          let detected = inferTournamentTimeZone(details.tournament, matches)
          if (!detected && matches.length === 0 && startDate !== contextDate) {
            try {
              const fallbackMatches = await fetchDayMatches(details.tournament.code, startDate)
              if (loadId !== loadIdRef.current) {
                return
              }
              detected = inferTournamentTimeZone(details.tournament, fallbackMatches)
            } catch {
              // Fall back to tournament metadata or current timezone if start-date probe fails.
            }
          }
          if (detected) {
            resolvedTimeZone = detected
            setSourceTimeZone(detected)
          }
        }

        setContent({
          kind: 'schedule',
          rawHtml: null,
          pageTitle: null,
          matches,
          tournament: details.tournament,
          sourceTimeZone: resolvedTimeZone,
          contextDate,
          fetchedAtMs,
        })
      } else {
        const { rawHtml, contextDate, pageTitle } = await fetchRawPageHtml(withProtocol)
        if (loadId !== loadIdRef.current) {
          return
        }
        const currentTz = sourceTimeZoneRef.current.trim()
        const resolvedTimeZone = normalizeTimeZone(currentTz) ?? DEFAULT_SOURCE_TIME_ZONE
        setContent({
          kind: 'html',
          rawHtml,
          pageTitle,
          matches: null,
          tournament: null,
          sourceTimeZone: resolvedTimeZone,
          contextDate,
          fetchedAtMs: Date.now(),
        })
      }
    } catch (e) {
      if (loadId === loadIdRef.current) {
        setError(e instanceof Error ? e.message : t('app.failedToLoadPage'))
      }
    } finally {
      if (loadId === loadIdRef.current) {
        setLoading(false)
      }
    }
  }, [t])

  const scheduleErrorAnnouncement = useCallback(
    (message: string) => {
      if (announceTimerRef.current !== null) {
        window.clearTimeout(announceTimerRef.current)
      }
      setUrlAnnouncement('')
      announceTimerRef.current = window.setTimeout(() => {
        announceTimerRef.current = null
        setUrlAnnouncement(t('app.urlErrorAnnouncement', { message }))
      }, 500)
    },
    [t],
  )

  const clearErrorAnnouncement = useCallback(() => {
    if (announceTimerRef.current !== null) {
      window.clearTimeout(announceTimerRef.current)
      announceTimerRef.current = null
    }
    setUrlAnnouncement('')
  }, [])

  const handleSubmitUrl = useCallback(
    (nextUrl: string) => {
      const validation = validateBwfUrl(nextUrl, locale)
      if (!validation.valid) {
        urlDirtyRef.current = true
        urlHasBlurredRef.current = true
        clearErrorAnnouncement()
        setUrlValidationError(validation.error)
        setShowUrlForm(true)
        if (urlInputRef.current) {
          urlInputRef.current.setCustomValidity(validation.error)
        }
        window.requestAnimationFrame(() => {
          urlInputRef.current?.focus()
        })
        return
      }
      clearErrorAnnouncement()
      setUrlValidationError(null)
      if (urlInputRef.current) {
        urlInputRef.current.setCustomValidity('')
      }
      const normalized = validation.normalizedUrl
      if (normalized !== submittedUrl) {
        manualTimeZoneOverrideRef.current = false
        setManualTimeZoneOverride(false)
        setSelectedCountry('')
      }
      setUrl(normalized)
      setSubmittedUrl(normalized)
      setRefreshKey((key) => key + 1)
    },
    [submittedUrl, clearErrorAnnouncement, locale],
  )

  const handleEnableAutoRefresh = useCallback(() => {
    setAutoRefresh(true)
    setAutoRefreshIntervalSec((current) => Math.min(current, 60))
  }, [])

  const loadNow = useCallback(() => {
    handleSubmitUrl(url)
  }, [handleSubmitUrl, url])

  const handleUrlFormSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      handleSubmitUrl(url)
    },
    [handleSubmitUrl, url],
  )

  const handleSelectWeekDate = useCallback(
    (isoDate: string) => {
      const nextUrl = applyDateToUrl(url, isoDate)
      if (!nextUrl) {
        const message = url.trim()
          ? t('app.urlErrorNeedValidFirst')
          : t('app.urlErrorSelectTournamentFirst')
        urlDirtyRef.current = true
        urlHasBlurredRef.current = true
        clearErrorAnnouncement()
        setUrlValidationError(message)
        setShowUrlForm(true)
        if (urlInputRef.current) {
          urlInputRef.current.setCustomValidity(message)
        }
        window.requestAnimationFrame(() => {
          urlInputRef.current?.focus()
        })
        return
      }
      manualTimeZoneOverrideRef.current = false
      setManualTimeZoneOverride(false)
      setActiveView('schedule')
      handleSubmitUrl(nextUrl)
    },
    [url, handleSubmitUrl, clearErrorAnnouncement, t],
  )

  const handleSelectWeek = useCallback((key: string) => {
    setCalendarLoading(true)
    setCalendarError(null)
    setSelectedWeekKey(key)
  }, [])

  const handleRetryCalendar = useCallback(() => {
    setCalendarLoading(true)
    setCalendarError(null)
    setCalendarRetryKey((key) => key + 1)
  }, [])

  const handleSelectTournament = useCallback(
    async (tournament: CalendarTournament) => {
      const requestSeq = ++selectTournamentSeqRef.current
      setResolveTournamentError(null)
      const today = getTodayIsoDate()
      const lastDayInWeek =
        tournament.endDate && tournament.endDate < selectedWeek.sundayIso
          ? tournament.endDate
          : selectedWeek.sundayIso
      const dateIso =
        tournament.startDate && today >= tournament.startDate && today <= lastDayInWeek
          ? today
          : tournament.startDate || today

      if (tournament.url && /bwfbadminton\.com\/tournament\/[^/]+\/[^/]+/i.test(tournament.url)) {
        const targetUrl = buildTournamentResultsUrl(tournament.url, tournament.id, undefined, dateIso)
        handleSubmitUrl(targetUrl)
        return
      }

      setResolvingTournamentId(tournament.id)
      try {
        const details = await fetchBwfTournamentById(tournament.id)
        if (requestSeq !== selectTournamentSeqRef.current) {
          return
        }
        const targetUrl = buildTournamentResultsUrl(details.tmtLink, tournament.id, details.slug, dateIso)
        handleSubmitUrl(targetUrl)
      } catch (e) {
        if (requestSeq === selectTournamentSeqRef.current) {
          setResolveTournamentError(
            e instanceof Error ? e.message : t('app.failedToResolveTournament', { name: tournament.name }),
          )
        }
      } finally {
        if (requestSeq === selectTournamentSeqRef.current) {
          setResolvingTournamentId(null)
        }
      }
    },
    [handleSubmitUrl, selectedWeek, t],
  )

  const handleSwitchTournamentView = useCallback(
    (nextView: TournamentViewMode) => {
      const activeTournament = content?.tournament
      if (!activeTournament) {
        return
      }
      if (nextView === 'draw') {
        setContent((current) =>
          current?.tournament?.id === activeTournament.id
            ? {
                ...current,
                kind: 'draw',
                matches: null,
                drawDaysQueried: 0,
                drawDaysWithMatches: 0,
              }
            : current,
        )
      }
      setActiveView(nextView)
    },
    [content?.tournament],
  )

  const activeTournamentCode = content?.tournament?.code ?? null
  const handleRefreshDraw = useCallback(() => {
    if (activeTournamentCode) {
      clearTournamentDrawCache(activeTournamentCode)
    }
    forceDrawRefreshRef.current = true
    setRefreshKey((key) => key + 1)
  }, [activeTournamentCode])

  useEffect(() => {
    if (!submittedUrl.trim()) {
      return
    }
    void runLoad(submittedUrl, activeView)
  }, [submittedUrl, activeView, refreshKey, runLoad])

  const isDrawActive = activeView === 'draw'

  useEffect(() => {
    if (!autoRefresh || isDrawActive) {
      setSecondsUntilRefresh(null)
      return
    }
    setSecondsUntilRefresh(autoRefreshIntervalSec)
    const countdownId = window.setInterval(() => {
      setSecondsUntilRefresh((current) => Math.max(0, (current ?? autoRefreshIntervalSec) - 1))
    }, 1000)
    const refreshId = window.setInterval(() => {
      setRefreshKey((key) => key + 1)
    }, autoRefreshIntervalSec * 1000)
    return () => {
      window.clearInterval(countdownId)
      window.clearInterval(refreshId)
    }
  }, [autoRefresh, autoRefreshIntervalSec, refreshKey, isDrawActive])

  useEffect(() => {
    if (secondsUntilRefresh === null) {
      return
    }
    if (secondsUntilRefresh <= 0) {
      setSecondsUntilRefresh(null)
      setRefreshKey((key) => key + 1)
    }
  }, [secondsUntilRefresh])

  const appTitle = t('app.title')

  const activeTournamentTitle = useMemo(() => {
    if (content?.kind === 'schedule') {
      return content.tournament?.name?.trim() || null
    }
    if (content?.kind === 'draw') {
      const name = content.tournament?.name?.trim()
      return name ? `${name} — ${t('app.drawTitleSuffix')}` : null
    }
    if (content?.kind === 'html') {
      return content.pageTitle?.trim() || null
    }
    return null
  }, [content, t])

  useEffect(() => {
    document.title = activeTournamentTitle ? `${activeTournamentTitle} | ${appTitle}` : appTitle
    return () => {
      document.title = appTitle
    }
  }, [activeTournamentTitle, appTitle])

  const activeSourceTimeZone =
    normalizeTimeZone(sourceTimeZone) ?? content?.sourceTimeZone ?? DEFAULT_SOURCE_TIME_ZONE

  const convertedHtml = useMemo(() => {
    if (content?.kind !== 'html' || !content.rawHtml) {
      return null
    }
    return convertHtmlTimeText(content.rawHtml, activeSourceTimeZone, content.contextDate)
  }, [content, activeSourceTimeZone])

  const timezoneSuggestions = [
    'Europe/Berlin',
    'Europe/London',
    'Europe/Paris',
    'Europe/Madrid',
    'Europe/Amsterdam',
    'Europe/Copenhagen',
    'Europe/Zurich',
    'Europe/Helsinki',
    'Africa/Algiers',
    'Africa/Cairo',
    'Asia/Kolkata',
    'Asia/Dubai',
    'Asia/Bangkok',
    'Asia/Jakarta',
    'Asia/Kuala_Lumpur',
    'Asia/Singapore',
    'Asia/Tokyo',
    'Asia/Seoul',
    'Asia/Shanghai',
    'Asia/Hong_Kong',
    'Asia/Taipei',
    'Australia/Sydney',
    'Australia/Melbourne',
    'Pacific/Auckland',
    'America/New_York',
    'America/Chicago',
    'America/Denver',
    'America/Los_Angeles',
    'UTC',
  ]

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-header-main">
          <div className="app-header-brand">
            <span className="brand-mark" aria-hidden="true">
              <img
                className="brand-mark-icon"
                src={`${import.meta.env.BASE_URL}favicon.svg`}
                alt=""
                width={38}
                height={38}
                decoding="async"
              />
            </span>
            <div className="app-header-copy">
              <h1>{appTitle}</h1>
              <p className="app-subtitle">
                {t('app.localTime', { tz: browserTimeZoneLabel() })}
              </p>
            </div>
          </div>
        </div>
        <div className="app-header-actions">
          <LanguageSelector />
          <ThemeSelector value={themePreference} systemTheme={systemTheme} onChange={handleThemeChange} />
        </div>
      </header>

      <section className="controls">
        <WeekDateSelector
          week={selectedWeek}
          days={weekDays}
          selectedDate={activeUrlDate}
          onSelectDate={handleSelectWeekDate}
        />

        <WeekTournaments
          selectedWeek={selectedWeek}
          weekOptions={weekOptions}
          onSelectWeek={handleSelectWeek}
          tournaments={visibleCalendarTournaments}
          loading={calendarLoading}
          error={calendarError}
          resolvingId={resolvingTournamentId}
          resolveError={resolveTournamentError}
          activeTournamentId={activeTournamentId}
          onSelectTournament={(tournament) => {
            void handleSelectTournament(tournament)
          }}
          onRetryLoad={handleRetryCalendar}
        />

        <div className="controls-secondary-grid">
          <div className="control-row">
            <label className="control-label" htmlFor="bwf-source-tz-input">
              {t('app.sourceTimezone')}
            </label>
            <input
              id="bwf-source-tz-input"
              className="tz-input"
              type="text"
              list="bwf-timezone-suggestions"
              value={sourceTimeZone}
              onChange={(event) => {
                manualTimeZoneOverrideRef.current = true
                setManualTimeZoneOverride(true)
                setSourceTimeZone(event.target.value)
              }}
              placeholder={t('app.sourceTimezonePlaceholder')}
            />
            <datalist id="bwf-timezone-suggestions">
              {timezoneSuggestions.map((tz) => (
                <option key={tz} value={tz} />
              ))}
            </datalist>
          </div>

          <button
            type="button"
            className="sidebar-text-btn controls-url-toggle"
            aria-expanded={showUrlForm}
            aria-controls="bwf-url-form"
            onClick={() => {
              setShowUrlForm((current) => {
                const next = !current
                if (next) {
                  window.requestAnimationFrame(() => {
                    urlInputRef.current?.focus()
                  })
                }
                return next
              })
            }}
          >
            {showUrlForm ? t('app.hideUrlForm') : t('app.showUrlForm')}
          </button>
        </div>

        <form
          id="bwf-url-form"
          className="control-row controls-url-form"
          onSubmit={handleUrlFormSubmit}
          noValidate
          hidden={!showUrlForm}
        >
          <div className="control-label-row">
            <label className="control-label" htmlFor="bwf-url-input">
              {t('app.urlLabel')}
            </label>
            <span id="bwf-url-hint" className="control-hint">
              {t('app.urlHintPrefix')} <code>YYYY-MM-DD</code> {t('app.urlHintMiddle')}{' '}
              <code>.../results/{todayIso}</code>
              {t('app.urlHintSuffix')}
            </span>
          </div>
          <div className="control-input-row">
            <input
              ref={urlInputRef}
              id="bwf-url-input"
              name="bwfUrl"
              className={`url-input${displayedUrlValidationError ? ' user-invalid-fallback' : ''}`}
              type="text"
              inputMode="url"
              autoComplete="url"
              autoCorrect="off"
              autoCapitalize="none"
              enterKeyHint="go"
              required
              value={url}
              placeholder={`https://bwfworldtour.bwfbadminton.com/tournament/.../results/${todayIso}`}
              aria-invalid={displayedUrlValidationError ? 'true' : 'false'}
              aria-describedby={displayedUrlValidationError ? 'bwf-url-hint bwf-url-error' : 'bwf-url-hint'}
              onChange={(event) => {
                const nextValue = event.target.value
                manualTimeZoneOverrideRef.current = false
                setManualTimeZoneOverride(false)
                urlDirtyRef.current = true
                setUrl(nextValue)
                const validation = validateBwfUrl(nextValue, locale)
                if (validation.valid) {
                  event.currentTarget.setCustomValidity('')
                  setUrlValidationError(null)
                  clearErrorAnnouncement()
                } else {
                  event.currentTarget.setCustomValidity(validation.error)
                  if (urlHasBlurredRef.current) {
                    setUrlValidationError(validation.error)
                  }
                }
              }}
              onBlur={(event) => {
                urlHasBlurredRef.current = true
                if (!urlDirtyRef.current) {
                  return
                }
                const validation = validateBwfUrl(event.currentTarget.value, locale)
                if (validation.valid) {
                  event.currentTarget.setCustomValidity('')
                  setUrlValidationError(null)
                  clearErrorAnnouncement()
                } else {
                  event.currentTarget.setCustomValidity(validation.error)
                  setUrlValidationError(validation.error)
                  scheduleErrorAnnouncement(validation.error)
                }
              }}
              spellCheck={false}
            />
            <button type="submit" className="btn" disabled={loading}>
              {t('app.refresh')}
            </button>
          </div>
          <div id="bwf-url-error" className="control-error" hidden={!displayedUrlValidationError}>
            <svg
              className="control-error-icon"
              viewBox="0 0 16 16"
              width="15"
              height="15"
              role="img"
              aria-label={t('app.errorLabel')}
              fill="currentColor"
            >
              <path d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM7.25 4.5a.75.75 0 0 1 1.5 0v4a.75.75 0 0 1-1.5 0v-4ZM8 11.75a.875.875 0 1 1 0-1.75.875.875 0 0 1 0 1.75Z" />
            </svg>
            <span>{displayedUrlValidationError}</span>
          </div>
        </form>
      </section>

      <main className="content-area">
        {loading && !content ? (
          <div className="status-box draw-loading-box">
            <progress aria-label={t('app.loadingTournamentData')} className="loading-spinner" />
            <span>{isDrawActive ? t('app.loadingDraw') : t('app.loading')}</span>
          </div>
        ) : null}
        {error && content?.kind !== 'draw' ? (
          <div className="status-box error-box">{t('app.failedToLoad', { error })}</div>
        ) : null}
        {content?.kind === 'schedule' && content.matches && content.tournament ? (
          <ScheduleView
            tournamentCode={content.tournament.code}
            tournamentName={content.tournament.name}
            venue={[content.tournament.venue_name, content.tournament.venue_address1].filter(Boolean).join(', ')}
            contextDate={content.contextDate}
            sourceTimeZone={activeSourceTimeZone}
            isManualSourceTimeZone={manualTimeZoneOverride}
            matches={content.matches}
            onlyInProgress={onlyInProgress}
            onOnlyInProgressChange={setOnlyInProgress}
            selectedCountry={selectedCountry}
            onSelectedCountryChange={setSelectedCountry}
            loading={loading}
            onRefreshNow={loadNow}
            autoRefresh={autoRefresh}
            onAutoRefreshChange={setAutoRefresh}
            autoRefreshIntervalSec={autoRefreshIntervalSec}
            onAutoRefreshIntervalChange={setAutoRefreshIntervalSec}
            secondsUntilRefresh={secondsUntilRefresh}
            onEnableAutoRefresh={handleEnableAutoRefresh}
            actualStartTimes={actualStartTimes}
            servingTeams={servingTeams}
            fetchedAtMs={content.fetchedAtMs}
            onSwitchView={handleSwitchTournamentView}
          />
        ) : null}
        {content?.kind === 'draw' && content.tournament ? (
          <DrawView
            key={content.tournament.code || String(content.tournament.id)}
            tournament={content.tournament}
            drawResult={content.drawResult ?? null}
            matches={content.matches}
            daysQueriedCount={content.drawDaysQueried ?? 0}
            daysWithMatches={content.drawDaysWithMatches ?? 0}
            loading={loading}
            error={error}
            sourceTimeZone={activeSourceTimeZone}
            selectedCountry={selectedCountry}
            onSelectedCountryChange={setSelectedCountry}
            onRefresh={handleRefreshDraw}
            onSwitchView={handleSwitchTournamentView}
          />
        ) : null}
        {content?.kind === 'html' && convertedHtml ? <PageView html={convertedHtml} /> : null}
        {!content && !loading && !error ? (
          <div className="status-box">{t('app.emptyChoosePrompt')}</div>
        ) : null}
      </main>

      <div className="visually-hidden" aria-live="polite">
        {urlAnnouncement}
      </div>

      <footer className="app-footer">
        <div className="footer-notes">
          <span className="footer-note">{t('app.footerLiveNote')}</span>
          <p className="footer-disclaimer" lang="en">
            This is an independent, unofficial fan project and is not affiliated with, endorsed, or sponsored by the Badminton World Federation (BWF).
          </p>
        </div>
        <div className="footer-meta">
          {desktopApp ? (
            <div className="footer-zoom-group" role="group" aria-label={t('app.zoomGroup')}>
              <button
                type="button"
                className="footer-zoom-btn"
                aria-label={t('app.zoomOut')}
                onClick={() => handleDesktopZoom('out')}
                disabled={zoomFactor <= 0.5}
              >
                −
              </button>
              <button
                type="button"
                className="footer-zoom-btn footer-zoom-reset"
                aria-label={t('app.zoomReset', { percent: Math.round(zoomFactor * 100) })}
                onClick={() => handleDesktopZoom('reset')}
                disabled={Math.abs(zoomFactor - 1) < 0.005}
              >
                {Math.round(zoomFactor * 100)}%
              </button>
              <button
                type="button"
                className="footer-zoom-btn"
                aria-label={t('app.zoomIn')}
                onClick={() => handleDesktopZoom('in')}
                disabled={zoomFactor >= 3}
              >
                +
              </button>
            </div>
          ) : null}
          <span className="footer-version">v{appVersion}</span>
          {desktopApp ? (
            <>
              <button
                type="button"
                className="footer-update-btn"
                onClick={() => void handleManualUpdateCheck()}
                disabled={checkingUpdates}
              >
                {checkingUpdates ? t('app.checkingUpdates') : t('app.checkUpdates')}
              </button>
              {updateResult?.status === 'update-available' && updateResult.latestVersion ? (
                <a
                  href={getSafeReleaseUrl(updateResult.releaseUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="footer-update-link"
                >
                  {t('app.downloadVersion', { version: updateResult.latestVersion })}
                </a>
              ) : null}
              {manualUpdateStatus && updateResult?.status !== 'update-available' ? (
                <span className="footer-update-status" role="status" aria-live="polite">
                  {manualUpdateStatus}
                </span>
              ) : null}
            </>
          ) : null}
        </div>
      </footer>

      {desktopApp &&
      updateResult?.status === 'update-available' &&
      updateResult.latestVersion &&
      !updateBannerDismissed ? (
        <UpdateBanner
          currentVersion={updateResult.currentVersion}
          latestVersion={updateResult.latestVersion}
          releaseUrl={updateResult.releaseUrl}
          onDismiss={handleDismissUpdateBanner}
        />
      ) : null}
    </div>
  )
}
