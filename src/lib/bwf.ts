import { translate, type AppLocale } from './i18n'
import { getWebViewFetch, isNativeApp, usesDirectBwfHosts } from './platform'
import { formatCalendarDateRange, getIsoWeekInfo, getTimeZoneOffsetMs, isValidIsoDate } from './time'

export interface BwfTournament {
  id: number
  code: string
  name: string
  start_date: string
  end_date: string
  slug: string
  prize_money: string
  venue_name: string
  venue_address1: string
  date: string
  tmtLink?: string | null
  categoryModel?: { id: number; name: string } | null
}

export interface BwfPlayer {
  id: string
  nameDisplay: string
  nameType: number
  firstName: string
  lastName: string
  initials: string
  nameShort: string
  nameShort2: string
  slug: string
  countryCode: string | null
  countryName: string | null
  countryFlagUrl: string | null
  avatar: { title: string; thumbnailUrl: string } | null
}

export interface BwfTeam {
  countryCode: string | null
  countryFlagUrl: string | null
  teamId: number | null
  teamName: string | null
  players: BwfPlayer[]
  linkName: string | null
}

export interface BwfScoreSet {
  home?: number | null
  away?: number | null
  serve?: number | string | null
  service?: number | string | null
  lastPointWinner?: number | string | null
}

export interface DayMatch {
  id: number
  code: string
  tournamentCode: string
  tournamentName: string
  isTeamMatch: boolean
  scoreStatus: number
  scoreStatusValue: string
  winner: number
  team1: BwfTeam
  team2: BwfTeam
  team1seed: string | null
  team2seed: string | null
  matchTime: string
  matchTimeUtc: string
  matchStatus: string
  matchStatusValue: string
  oopRound: string
  oopText: string
  oopTypeId: number
  eventName: string
  roundName: string
  drawName: string
  drawCode: string
  courtName: string
  courtCode: string
  courtIndex: number
  locationName: string
  duration: number | null
  time: string
  matchOrder: number | null
  matchTypeId: number
  matchTypeValue: string
  matchTypeNo: string | null
  reliability: number
  serve?: number | string | null
  service?: number | string | null
  score: BwfScoreSet[]
  matches: DayMatch[]
}

export interface BwfTournamentDetails {
  tmtId: string
  tournament: BwfTournament
}

/**
 * Browser User-Agent used for the native HTTP layer. Cloudflare's bot management challenges
 * OkHttp's default agent, so Android builds send the same UA as the desktop proxy.
 * Browsers treat `User-Agent` as a forbidden header and silently ignore it, so this is safe
 * to apply on every platform.
 *
 * Note: on Android, GET requests are proxied through the WebView, which strips `User-Agent`
 * set from JavaScript. `capacitor.config.json` therefore also sets `android.overrideUserAgent`
 * to this same value so the WebView/native layer always sends a browser UA to BWF.
 */
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'

/** Adds the headers needed when BWF hosts are fetched from the native (Capacitor) shell. */
export function withBwfHeaders(init: RequestInit = {}): RequestInit {
  if (!isNativeApp()) {
    return init
  }
  const headers = new Headers(init.headers)
  headers.set('User-Agent', BROWSER_USER_AGENT)
  return { ...init, headers }
}

function appendCacheBustParam(url: string): string {
  const separator = url.includes('?') ? '&' : '?'
  const token = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  return `${url}${separator}_cb=${token}`
}

/**
 * Fetches a BWF Extranet JSON endpoint. In the Capacitor shell this prefers the WebView's own
 * network stack (when available) over `CapacitorHttp`, because the native proxy's GET requests
 * are sent through Android's `HttpURLConnection`, which Cloudflare can reject with HTTP 403.
 * The Extranet API reflects any `Origin`, so the WebView fetch is not blocked by CORS.
 *
 * Uses `cache: 'no-store'` to avoid stale conditional revalidation (`304 Not Modified`) errors
 * across iframe/CDN cache layers, and retries once with a cache-busting parameter if a proxy
 * or edge still returns HTTP 304.
 */
export async function bwfFetch(input: string, init?: RequestInit): Promise<Response> {
  const webViewFetch = getWebViewFetch()
  const doFetch = (url: string, options?: RequestInit) =>
    webViewFetch ? webViewFetch(url, options) : fetch(url, options)

  const requestInit: RequestInit = init?.cache ? init : { ...init, cache: 'no-store' }
  const res = await doFetch(input, requestInit)
  if (res.status !== 304) {
    return res
  }
  return doFetch(appendCacheBustParam(input), { ...requestInit, cache: 'no-store' })
}

// The Extranet JSON API reflects any Origin (`vary: Origin`), so every build (web, extension,
// Electron, Android) can fetch tournament lists, schedules, and player profiles directly.
export const EXTRANET_BASE = 'https://extranet-lv.bwfbadminton.com'

export interface CalendarTournament {
  id: string
  name: string
  dates: string
  dateLabel: string
  countryCode: string
  category: string
  city: string
  week: number
  weekYear: number
  startDate: string
  endDate: string
  url?: string | null
}

/** Fetches tournament metadata from BWF Extranet by numeric tournament ID. */
export async function fetchBwfTournamentById(tmtId: string): Promise<BwfTournament> {
  const res = await bwfFetch(
    `${EXTRANET_BASE}/api/match-center/vue-tournament-detail?tmtId=${encodeURIComponent(tmtId)}`,
    withBwfHeaders({ headers: { accept: 'application/json' } }),
  )
  if (!res.ok) {
    throw new Error(`BWF tournament detail request failed with status ${res.status}`)
  }
  const data = (await res.json()) as { results?: BwfTournament }
  const tournament = data?.results
  if (!tournament) {
    throw new Error('BWF tournament detail response did not contain a tournament')
  }
  return tournament
}

export async function fetchBwfTournamentDetails(url: string): Promise<BwfTournamentDetails | null> {
  const withProtocol = /^https?:\/\//i.test(url) ? url : `https://${url}`
  const parsed = new URL(withProtocol)
  const match = /^\/tournament\/([^/]+)\/([^/]+)(\/.*)?$/.exec(parsed.pathname)
  if (!match) {
    return null
  }
  const tmtId = match[1]
  const tournament = await fetchBwfTournamentById(tmtId)
  return { tmtId, tournament }
}

interface ExtranetCalendarTournamentItem {
  id?: number | string | null
  name?: string | null
  url?: string | null
  start_date?: string | null
  end_date?: string | null
  date?: string | null
  location?: string | null
  country?: string | null
  flag_url?: string | null
  category?: string | null
}

interface ExtranetCalendarMonthGroup {
  month?: string
  monthNo?: number
  tournaments?: ExtranetCalendarTournamentItem[] | null
}

interface ExtranetGroupedYearTournamentsResponse {
  results?: ExtranetCalendarMonthGroup[] | null
}

function normalizeWhitespace(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim()
}

function extractIsoDatePrefix(value: string | null | undefined): string {
  if (!value) {
    return ''
  }
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim())
  return match && isValidIsoDate(match[1]) ? match[1] : ''
}

function extractCountryCodeFromFlagUrl(flagUrl: string | null | undefined): string {
  if (!flagUrl) {
    return ''
  }
  const match = /\/([A-Za-z]{2,4})\.(?:png|svg|jpe?g|webp)(?:[?#].*)?$/i.exec(flagUrl.trim())
  return match ? match[1].toUpperCase() : ''
}

function extractCityFromLocation(location: string | null | undefined, country: string | null | undefined): string {
  const normalizedLocation = normalizeWhitespace(location)
  if (!normalizedLocation) {
    return ''
  }
  const normalizedCountry = normalizeWhitespace(country)
  if (normalizedCountry) {
    const suffix = `, ${normalizedCountry}`
    if (normalizedLocation.toLowerCase().endsWith(suffix.toLowerCase())) {
      return normalizedLocation.slice(0, -suffix.length).trim()
    }
    if (normalizedLocation.toLowerCase() === normalizedCountry.toLowerCase()) {
      return ''
    }
  }
  return normalizedLocation
}

/** Converts the Extranet `vue-grouped-year-tournaments` payload into `CalendarTournament[]` tagged with ISO weeks. */
export function parseGroupedYearTournaments(payload: ExtranetGroupedYearTournamentsResponse): CalendarTournament[] {
  const groups = Array.isArray(payload?.results) ? payload.results : []
  const tournaments: CalendarTournament[] = []
  const seenIds = new Set<string>()

  for (const group of groups) {
    const items = Array.isArray(group?.tournaments) ? group.tournaments : []
    for (const item of items) {
      const id = item?.id !== undefined && item?.id !== null ? String(item.id).trim() : ''
      const name = normalizeWhitespace(item?.name)
      if (!id || !name || seenIds.has(id)) {
        continue
      }

      const startDate = extractIsoDatePrefix(item?.start_date)
      const endDate = extractIsoDatePrefix(item?.end_date) || startDate
      if (!startDate) {
        continue
      }

      const weekInfo = getIsoWeekInfo(startDate)
      if (!weekInfo) {
        continue
      }

      seenIds.add(id)
      const countryCode = extractCountryCodeFromFlagUrl(item?.flag_url) || normalizeWhitespace(item?.country)
      const city = extractCityFromLocation(item?.location, item?.country)
      const category = normalizeWhitespace(item?.category)
      const rawDate = normalizeWhitespace(item?.date)
      const dates = rawDate.replace(/\s*-\s*/g, '–')
      const url = typeof item?.url === 'string' && item.url.trim() ? item.url.trim() : null

      tournaments.push({
        id,
        name,
        dates,
        dateLabel: formatCalendarDateRange(startDate, endDate),
        countryCode,
        category,
        city,
        week: weekInfo.week,
        weekYear: weekInfo.weekYear,
        startDate,
        endDate,
        url,
      })
    }
  }

  return tournaments
}

const calendarCache = new Map<number, Promise<CalendarTournament[]>>()

/**
 * Fetches the BWF Extranet yearly tournament list for `year` and returns every tournament,
 * each tagged with its ISO week so callers can group or filter by week.
 */
export async function fetchCalendarTournaments(year: number): Promise<CalendarTournament[]> {
  const cached = calendarCache.get(year)
  if (cached) {
    return cached
  }

  const request = (async () => {
    const res = await bwfFetch(
      `${EXTRANET_BASE}/api/vue-grouped-year-tournaments?year=${encodeURIComponent(String(year))}`,
      withBwfHeaders({
        headers: { accept: 'application/json' },
      }),
    )
    if (!res.ok) {
      throw new Error(`BWF calendar request failed with status ${res.status}`)
    }
    const data = (await res.json()) as ExtranetGroupedYearTournamentsResponse
    return parseGroupedYearTournaments(data)
  })()

  calendarCache.set(year, request)
  try {
    return await request
  } catch (error) {
    if (calendarCache.get(year) === request) {
      calendarCache.delete(year)
    }
    throw error
  }
}

/**
 * Builds a `bwfbadminton.com/tournament` results URL ending with `dateIso` (`YYYY-MM-DD`).
 * When the base link ends with `overview`, replaces `overview` with `results/<dateIso>`.
 */
export function buildTournamentResultsUrl(
  tmtLink: string | null | undefined,
  tmtId: string,
  slug: string | undefined,
  dateIso: string,
): string {
  const fallbackUrl = `https://bwfbadminton.com/tournament/${tmtId}/${slug || 'tournament'}`
  const candidate = tmtLink?.trim() || ''
  const rawBase = candidate.includes('bwfbadminton.com/tournament') ? candidate : fallbackUrl
  const withProtocol = /^https?:\/\//i.test(rawBase) ? rawBase : `https://${rawBase}`
  const parsed = new URL(withProtocol)
  let pathname = parsed.pathname.replace(/\/+$/, '')

  if (/\/overview$/i.test(pathname)) {
    pathname = pathname.replace(/\/overview$/i, `/results/${dateIso}`)
  } else if (/\/results\/\d{4}-\d{2}-\d{2}$/i.test(pathname)) {
    pathname = pathname.replace(/\d{4}-\d{2}-\d{2}$/, dateIso)
  } else if (/\/results$/i.test(pathname)) {
    pathname = `${pathname}/${dateIso}`
  } else {
    pathname = `${pathname}/results/${dateIso}`
  }

  return `${parsed.origin}${pathname}`
}

/** Extracts the numeric tournament ID from a `bwfbadminton.com/tournament/<id>/...` URL, if present. */
export function extractTournamentIdFromUrl(rawUrl: string): string | null {
  const parsed = parseHttpUrl(rawUrl)
  if (!parsed) {
    return null
  }
  const match = /^\/tournament\/([^/]+)/.exec(parsed.pathname)
  return match ? match[1] : null
}

const LIVE_MATCH_STATUSES = new Set(['P', 'C', 'W', 'H'])
const FINISHED_MATCH_STATUSES = new Set(['F', 'O'])

function canonicalDisciplineCode(value: string | null | undefined): string {
  const text = (value ?? '').trim()
  if (!text) {
    return ''
  }
  if (/\bws\b|\bwomen'?s?\s+singles?\b/i.test(text)) return 'WS'
  if (/\bms\b|\bmen'?s?\s+singles?\b/i.test(text)) return 'MS'
  if (/\bwd\b|\bwomen'?s?\s+doubles?\b/i.test(text)) return 'WD'
  if (/\bmd\b|\bmen'?s?\s+doubles?\b/i.test(text)) return 'MD'
  if (/\bxd\b|\bmixed\s+doubles?\b/i.test(text)) return 'XD'
  return text.toUpperCase()
}

function buildTeamIdentitySignature(team: BwfTeam | null | undefined): string {
  if (!team) {
    return ''
  }
  const players = Array.isArray(team.players) ? team.players : []
  const ids = players
    .map((p) => (p?.id != null ? String(p.id).trim() : ''))
    .filter(Boolean)
    .sort()
  if (ids.length > 0) {
    return `id:${ids.join('+')}`
  }
  const names = players
    .map((p) =>
      normalizeWhitespace(p?.nameDisplay || [p?.firstName, p?.lastName].filter(Boolean).join(' ') || p?.nameShort).toLowerCase(),
    )
    .filter(Boolean)
    .sort()
  if (names.length > 0) {
    return `name:${names.join('+')}`
  }
  const teamName = normalizeWhitespace(team.teamName).toLowerCase()
  return teamName && teamName !== 'bye' && teamName !== 'tbd' && teamName !== 'qualifier' ? `team:${teamName}` : ''
}

function teamHasPlayers(team: BwfTeam | null | undefined): boolean {
  return Boolean(team && Array.isArray(team.players) && team.players.length > 0)
}

function matchProgressRank(match: DayMatch): number {
  if (FINISHED_MATCH_STATUSES.has(match.matchStatus) || match.winner === 1 || match.winner === 2) {
    return 3
  }
  if (LIVE_MATCH_STATUSES.has(match.matchStatus)) {
    return 2
  }
  if (match.matchStatus === 'S') {
    return 1
  }
  return 0
}

function matchScoreRichness(match: DayMatch): number {
  if (!Array.isArray(match.score) || match.score.length === 0) {
    return 0
  }
  let totalPoints = 0
  for (const set of match.score) {
    totalPoints += Number(set?.home ?? 0) + Number(set?.away ?? 0)
  }
  return match.score.length * 100 + totalPoints
}

function pickRicherTeam(base: BwfTeam | null | undefined, incoming: BwfTeam | null | undefined): BwfTeam {
  if (teamHasPlayers(base)) {
    return base!
  }
  if (teamHasPlayers(incoming)) {
    return incoming!
  }
  if (base?.teamName?.trim()) {
    return base
  }
  if (incoming) {
    return incoming
  }
  return base ?? {
    countryCode: null,
    countryFlagUrl: null,
    teamId: null,
    teamName: null,
    players: [],
    linkName: null,
  }
}

function mergeTwoMatches(base: DayMatch, incoming: DayMatch): DayMatch {
  const baseProgress = matchProgressRank(base)
  const incomingProgress = matchProgressRank(incoming)
  const baseScore = matchScoreRichness(base)
  const incomingScore = matchScoreRichness(incoming)

  const preferIncomingResult =
    incomingProgress > baseProgress ||
    (incomingProgress === baseProgress && incomingScore > baseScore)

  const resultSrc = preferIncomingResult ? incoming : base
  const fallbackResultSrc = preferIncomingResult ? base : incoming

  const score =
    Array.isArray(resultSrc.score) && resultSrc.score.length > 0
      ? resultSrc.score
      : Array.isArray(fallbackResultSrc.score)
        ? fallbackResultSrc.score
        : []

  const duration =
    typeof resultSrc.duration === 'number' && resultSrc.duration > 0
      ? resultSrc.duration
      : typeof fallbackResultSrc.duration === 'number' && fallbackResultSrc.duration > 0
        ? fallbackResultSrc.duration
        : null

  return {
    ...base,
    id: base.id > 0 ? base.id : incoming.id,
    code: base.code?.trim() || incoming.code?.trim() || '',
    tournamentCode: base.tournamentCode?.trim() || incoming.tournamentCode?.trim() || '',
    tournamentName: base.tournamentName?.trim() || incoming.tournamentName?.trim() || '',
    scoreStatus: resultSrc.scoreStatus || fallbackResultSrc.scoreStatus || 0,
    scoreStatusValue: resultSrc.scoreStatusValue?.trim() || fallbackResultSrc.scoreStatusValue?.trim() || '',
    winner: resultSrc.winner === 1 || resultSrc.winner === 2 ? resultSrc.winner : fallbackResultSrc.winner,
    team1: pickRicherTeam(base.team1, incoming.team1),
    team2: pickRicherTeam(base.team2, incoming.team2),
    team1seed: base.team1seed || incoming.team1seed || null,
    team2seed: base.team2seed || incoming.team2seed || null,
    matchTime: base.matchTime?.trim() || incoming.matchTime?.trim() || '',
    matchTimeUtc: base.matchTimeUtc?.trim() || incoming.matchTimeUtc?.trim() || '',
    matchStatus: resultSrc.matchStatus?.trim() || fallbackResultSrc.matchStatus?.trim() || 'N',
    matchStatusValue: resultSrc.matchStatusValue?.trim() || fallbackResultSrc.matchStatusValue?.trim() || '',
    oopRound: base.oopRound?.trim() || incoming.oopRound?.trim() || '',
    oopText: base.oopText?.trim() || incoming.oopText?.trim() || '',
    oopTypeId: base.oopTypeId || incoming.oopTypeId || 0,
    eventName: base.eventName?.trim() || incoming.eventName?.trim() || '',
    roundName: base.roundName?.trim() || incoming.roundName?.trim() || '',
    drawName: base.drawName?.trim() || incoming.drawName?.trim() || '',
    drawCode: base.drawCode?.trim() || incoming.drawCode?.trim() || '',
    courtName: base.courtName?.trim() || incoming.courtName?.trim() || '',
    courtCode: base.courtCode?.trim() || incoming.courtCode?.trim() || '',
    courtIndex: base.courtIndex || incoming.courtIndex || 0,
    locationName: base.locationName?.trim() || incoming.locationName?.trim() || '',
    duration,
    time: base.time?.trim() || incoming.time?.trim() || '',
    matchOrder: base.matchOrder ?? incoming.matchOrder ?? null,
    matchTypeId: base.matchTypeId || incoming.matchTypeId || 0,
    matchTypeValue: base.matchTypeValue?.trim() || incoming.matchTypeValue?.trim() || '',
    matchTypeNo: base.matchTypeNo?.trim() || incoming.matchTypeNo?.trim() || null,
    reliability: base.reliability || incoming.reliability || 0,
    serve: base.serve ?? incoming.serve ?? null,
    service: base.service ?? incoming.service ?? null,
    score,
    matches: Array.isArray(base.matches) && base.matches.length > 0 ? base.matches : incoming.matches ?? [],
  }
}

/**
 * Merges two lists of `DayMatch` records from different BWF endpoints (e.g. `order=2`, `order=1`,
 * and published draws) without duplicates, preserving court/OOP scheduling details and preferring
 * the most up-to-date match status, winner, and score.
 */
export function mergeDayMatches(primary: readonly DayMatch[], supplement: readonly DayMatch[]): DayMatch[] {
  const merged: DayMatch[] = []
  const byId = new Map<number, number>()
  const byCode = new Map<string, number>()
  const byDirectPair = new Map<string, number>()
  const byUnorderedPair = new Map<string, number>()

  const registerKeys = (match: DayMatch, index: number) => {
    if (typeof match.id === 'number' && Number.isFinite(match.id) && match.id > 0) {
      byId.set(match.id, index)
    }
    const event = canonicalDisciplineCode(match.eventName || match.drawName)
    const code = match.code?.trim()
    if (code) {
      byCode.set(`${event}|${code}`, index)
    }
    const sig1 = buildTeamIdentitySignature(match.team1)
    const sig2 = buildTeamIdentitySignature(match.team2)
    if (sig1 && sig2) {
      byDirectPair.set(`${event}|${sig1}|${sig2}`, index)
      const [a, b] = sig1 <= sig2 ? [sig1, sig2] : [sig2, sig1]
      byUnorderedPair.set(`${event}|${a}|${b}`, index)
    }
  }

  const findExisting = (match: DayMatch): { index: number; flipped: boolean } | null => {
    if (typeof match.id === 'number' && Number.isFinite(match.id) && match.id > 0) {
      const idx = byId.get(match.id)
      if (idx !== undefined) {
        return { index: idx, flipped: false }
      }
    }
    const event = canonicalDisciplineCode(match.eventName || match.drawName)
    const code = match.code?.trim()
    if (code) {
      const idx = byCode.get(`${event}|${code}`)
      if (idx !== undefined) {
        return { index: idx, flipped: false }
      }
    }
    const sig1 = buildTeamIdentitySignature(match.team1)
    const sig2 = buildTeamIdentitySignature(match.team2)
    if (sig1 && sig2) {
      const directIdx = byDirectPair.get(`${event}|${sig1}|${sig2}`)
      if (directIdx !== undefined) {
        return { index: directIdx, flipped: false }
      }
      const [a, b] = sig1 <= sig2 ? [sig1, sig2] : [sig2, sig1]
      const unorderedIdx = byUnorderedPair.get(`${event}|${a}|${b}`)
      if (unorderedIdx !== undefined) {
        return { index: unorderedIdx, flipped: true }
      }
    }
    return null
  }

  const ingest = (list: readonly DayMatch[]) => {
    for (const match of list) {
      if (!match || typeof match !== 'object') {
        continue
      }
      const found = findExisting(match)
      if (found === null) {
        const nextIndex = merged.length
        merged.push(match)
        registerKeys(match, nextIndex)
      } else if (!found.flipped) {
        merged[found.index] = mergeTwoMatches(merged[found.index]!, match)
        registerKeys(merged[found.index]!, found.index)
      }
    }
  }

  ingest(primary)
  ingest(supplement)
  return merged
}

function flattenDayMatches(items: DayMatch[]): DayMatch[] {
  const out: DayMatch[] = []
  for (const item of items) {
    if (!item || typeof item !== 'object') {
      continue
    }
    if (item.isTeamMatch && Array.isArray(item.matches) && item.matches.length > 0) {
      for (const child of item.matches) {
        if (!child || typeof child !== 'object') {
          continue
        }
        out.push({
          ...child,
          tournamentCode: child.tournamentCode || item.tournamentCode,
          tournamentName: child.tournamentName || item.tournamentName,
          courtName: child.courtName?.trim() || item.courtName?.trim() || '',
          courtCode: child.courtCode?.trim() || item.courtCode?.trim() || '',
          courtIndex: child.courtIndex || item.courtIndex || 0,
          locationName: child.locationName?.trim() || item.locationName?.trim() || '',
          matchTime: child.matchTime?.trim() || item.matchTime?.trim() || '',
          matchTimeUtc: child.matchTimeUtc?.trim() || item.matchTimeUtc?.trim() || '',
          roundName: child.roundName?.trim() || item.roundName?.trim() || '',
        })
      }
      continue
    }
    out.push(item)
  }
  return out
}

function extractDayMatchArray(payload: unknown): DayMatch[] {
  if (Array.isArray(payload)) {
    return flattenDayMatches(payload as DayMatch[])
  }
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>
    for (const key of ['results', 'data', 'matches']) {
      if (Array.isArray(obj[key])) {
        return flattenDayMatches(obj[key] as DayMatch[])
      }
    }
  }
  return []
}

async function fetchDayMatchesWithOrder(tournamentCode: string, date: string, order: '1' | '2'): Promise<DayMatch[]> {
  const params = new URLSearchParams({
    tournamentCode,
    date,
    order,
    court: '0',
  })
  const res = await bwfFetch(
    `${EXTRANET_BASE}/api/tournaments/day-matches?${params.toString()}`,
    withBwfHeaders({ headers: { accept: 'application/json' } }),
  )
  if (!res.ok) {
    throw new Error(`BWF day matches request failed with status ${res.status}`)
  }
  const data: unknown = await res.json()
  return extractDayMatchArray(data)
}

export async function fetchDayMatches(tournamentCode: string, date: string): Promise<DayMatch[]> {
  // Request both court/order-of-play view (`order=2`) and chronological view (`order=1`) in
  // parallel: on some tournaments (especially International Challenge / Series events), `order=2`
  // can omit matches without a court/OOP assignment that still appear in `order=1`.
  const [byCourtResult, byTimeResult] = await Promise.allSettled([
    fetchDayMatchesWithOrder(tournamentCode, date, '2'),
    fetchDayMatchesWithOrder(tournamentCode, date, '1'),
  ])

  const byCourt = byCourtResult.status === 'fulfilled' ? byCourtResult.value : null
  const byTime = byTimeResult.status === 'fulfilled' ? byTimeResult.value : null

  if (byCourt === null && byTime === null) {
    throw byCourtResult.status === 'rejected'
      ? byCourtResult.reason
      : new Error('BWF day matches request failed')
  }
  if (byCourt !== null && byTime !== null) {
    return mergeDayMatches(byCourt, byTime)
  }
  return byCourt ?? byTime ?? []
}

export interface BwfDrawListItem {
  value: string | number
  text: string
  qualification?: number | boolean | null
  size?: number | null
  slug?: string | null
  doubles?: boolean | null
  type?: number | null
}

export interface BwfDrawGridCell {
  match?: Partial<DayMatch> | null
  [key: string]: unknown
}

export interface BwfDrawDataResponse {
  results?: Record<string, BwfDrawGridCell> | unknown[] | null
  matches?: Array<Partial<DayMatch>> | null
  drawsize?: number | string | null
  drawendcol?: number | string | null
}

/**
 * Fetches the list of published draws (main & qualification) for a tournament by numeric `tmtId`
 * from BWF's Extranet API. This is available as soon as draws are published, even before daily
 * court schedules exist.
 */
export async function fetchTournamentDrawList(tmtId: string | number): Promise<BwfDrawListItem[]> {
  const params = new URLSearchParams({
    tmtId: String(tmtId),
    tmtType: '1',
  })
  const res = await bwfFetch(
    `${EXTRANET_BASE}/api/vue-tournament-draws?${params.toString()}`,
    withBwfHeaders({ headers: { accept: 'application/json' } }),
  )
  if (!res.ok) {
    throw new Error(`BWF tournament draw list request failed with status ${res.status}`)
  }
  const data = (await res.json()) as BwfDrawListItem[] | { results?: BwfDrawListItem[] | null }
  if (Array.isArray(data)) {
    return data
  }
  return Array.isArray(data?.results) ? data.results : []
}

/**
 * Fetches the bracket grid (`results["col-row"]`) and flat match list (`matches`) for a single
 * published tournament draw (`drawId`) from BWF's Extranet API.
 */
export async function fetchTournamentDrawData(
  tmtId: string | number,
  drawId: string | number,
): Promise<BwfDrawDataResponse> {
  const params = new URLSearchParams({
    tmtId: String(tmtId),
    tmtType: '1',
    drawId: String(drawId),
    isPara: '0',
  })
  const res = await bwfFetch(
    `${EXTRANET_BASE}/api/vue-tournament-draw-data?${params.toString()}`,
    withBwfHeaders({ headers: { accept: 'application/json' } }),
  )
  if (!res.ok) {
    throw new Error(`BWF tournament draw data request failed with status ${res.status}`)
  }
  return (await res.json()) as BwfDrawDataResponse
}

export interface ProxyTarget {
  proxyPath: string | null
  directUrl: string
}

export function toProxyUrl(url: string): ProxyTarget {
  const withProtocol = /^https?:\/\//i.test(url) ? url : `https://${url}`
  if (usesDirectBwfHosts()) {
    return { proxyPath: null, directUrl: withProtocol }
  }
  const parsed = new URL(withProtocol)
  const path = `${parsed.pathname}${parsed.search}`
  switch (parsed.host) {
    case 'bwfworldtour.bwfbadminton.com':
      return { proxyPath: `/proxy/bwfworldtour${path}`, directUrl: withProtocol }
    case 'bwfbadminton.com':
      return { proxyPath: `/proxy/bwfbadminton${path}`, directUrl: withProtocol }
    case 'match-centre.bwfbadminton.com':
      return { proxyPath: `/proxy/match-centre${path}`, directUrl: withProtocol }
    default:
      return { proxyPath: null, directUrl: withProtocol }
  }
}

const TOURNAMENT_TIMEZONE_HINTS: Array<{ pattern: RegExp; timeZone: string; multiZoneFallback?: boolean }> = [
  { pattern: /\b(india|syed modi|lucknow|guwahati|odisha|hyderabad|bengaluru|bangalore|chennai|mumbai|new delhi|pune|nagpur|raipur)\b/i, timeZone: 'Asia/Kolkata' },
  { pattern: /\b(germany|german|hylo|saarlandhalle|saarbrucken|saarbrücken|mulheim|mülheim|berlin|munich)\b/i, timeZone: 'Europe/Berlin' },
  { pattern: /\b(england|birmingham|london|glasgow|scottish|wales|welsh|cardiff)\b/i, timeZone: 'Europe/London' },
  { pattern: /\b(ireland|irish|dublin)\b/i, timeZone: 'Europe/Dublin' },
  { pattern: /\b(france|french|paris|orleans|orléans|lyon)\b/i, timeZone: 'Europe/Paris' },
  { pattern: /\b(spain|spanish|madrid|huelva|barcelona)\b/i, timeZone: 'Europe/Madrid' },
  { pattern: /\b(italy|italian|milan|milano|rome|roma|bolzano)\b/i, timeZone: 'Europe/Rome' },
  { pattern: /\b(austria|austrian|vienna|wien|graz)\b/i, timeZone: 'Europe/Vienna' },
  { pattern: /\b(swiss|switzerland|basel|zurich)\b/i, timeZone: 'Europe/Zurich' },
  { pattern: /\b(denmark|danish|odense|copenhagen|horsens|aarhus)\b/i, timeZone: 'Europe/Copenhagen' },
  { pattern: /\b(norway|norwegian|oslo|sandefjord)\b/i, timeZone: 'Europe/Oslo' },
  { pattern: /\b(iceland|icelandic|reykjavik|reykjavík)\b/i, timeZone: 'Atlantic/Reykjavik' },
  { pattern: /\b(finland|finnish|arctic open|vantaa|helsinki)\b/i, timeZone: 'Europe/Helsinki' },
  { pattern: /\b(sweden|swedish|uppsala|stockholm|malmo|malmö)\b/i, timeZone: 'Europe/Stockholm' },
  { pattern: /\b(poland|polish|warsaw|krakow|kraków)\b/i, timeZone: 'Europe/Warsaw' },
  { pattern: /\b(czech|czechia|prague|praha|brno)\b/i, timeZone: 'Europe/Prague' },
  { pattern: /\b(slovakia|slovak|bratislava|trencin|trenčín)\b/i, timeZone: 'Europe/Bratislava' },
  { pattern: /\b(hungary|hungarian|budapest|budaors|budaörs)\b/i, timeZone: 'Europe/Budapest' },
  { pattern: /\b(slovenia|slovenian|ljubljana|maribor|medvode)\b/i, timeZone: 'Europe/Ljubljana' },
  { pattern: /\b(croatia|croatian|zagreb)\b/i, timeZone: 'Europe/Zagreb' },
  { pattern: /\b(serbia|serbian|belgrade|novi sad)\b/i, timeZone: 'Europe/Belgrade' },
  { pattern: /\b(bulgaria|bulgarian|sofia|pazardzhik)\b/i, timeZone: 'Europe/Sofia' },
  { pattern: /\b(romania|romanian|bucharest|timisoara|timișoara)\b/i, timeZone: 'Europe/Bucharest' },
  { pattern: /\b(greece|greek|athens|sidirokastro)\b/i, timeZone: 'Europe/Athens' },
  { pattern: /\b(estonia|estonian|tallinn|tartu)\b/i, timeZone: 'Europe/Tallinn' },
  { pattern: /\b(latvia|latvian|riga|jelgava)\b/i, timeZone: 'Europe/Riga' },
  { pattern: /\b(lithuania|lithuanian|vilnius|kaunas|panevezys|panevėžys)\b/i, timeZone: 'Europe/Vilnius' },
  { pattern: /\b(netherlands|dutch|almere|den bosch|amsterdam|rotterdam)\b/i, timeZone: 'Europe/Amsterdam' },
  { pattern: /\b(belgium|belgian|leuven|brussels)\b/i, timeZone: 'Europe/Brussels' },
  { pattern: /\b(luxembourg)\b/i, timeZone: 'Europe/Luxembourg' },
  { pattern: /\b(portugal|portuguese|caldas da rainha|lisbon)\b/i, timeZone: 'Europe/Lisbon' },
  { pattern: /\b(malta|maltese)\b/i, timeZone: 'Europe/Malta' },
  { pattern: /\b(cyprus|cypriot|nicosia)\b/i, timeZone: 'Asia/Nicosia' },
  { pattern: /\b(turkey|turkiye|türkiye|ankara|istanbul)\b/i, timeZone: 'Europe/Istanbul' },
  { pattern: /\b(israel|israeli|tel aviv|hazor)\b/i, timeZone: 'Asia/Jerusalem' },
  { pattern: /\b(azerbaijan|baku)\b/i, timeZone: 'Asia/Baku' },
  { pattern: /\b(iran|iranian|tehran|fajr)\b/i, timeZone: 'Asia/Tehran' },
  { pattern: /\b(taipei|kaohsiung|taiwan)\b/i, timeZone: 'Asia/Taipei' },
  { pattern: /\b(hong kong)\b/i, timeZone: 'Asia/Hong_Kong' },
  { pattern: /\b(macau|macao)\b/i, timeZone: 'Asia/Macau' },
  { pattern: /\b(china|chinese|beijing|shenzhen|changzhou|ningbo|hangzhou|xiamen|chengdu|qingdao|wuhan|guangzhou|ruichang|baoji|shanghai)\b/i, timeZone: 'Asia/Shanghai' },
  { pattern: /\b(japan|japanese|tokyo|osaka|yokohama|kumamoto)\b/i, timeZone: 'Asia/Tokyo' },
  { pattern: /\b(korea|korean|seoul|suwon|yeosu|iksan|gwangju)\b/i, timeZone: 'Asia/Seoul' },
  { pattern: /\b(mongolia|mongolian|ulaanbaatar)\b/i, timeZone: 'Asia/Ulaanbaatar' },
  { pattern: /\b(malaysia|malaysian|kuala lumpur|axiata|ipoh|johor|penang)\b/i, timeZone: 'Asia/Kuala_Lumpur' },
  { pattern: /\b(singapore)\b/i, timeZone: 'Asia/Singapore' },
  { pattern: /\b(brunei|bandar seri begawan)\b/i, timeZone: 'Asia/Brunei' },
  { pattern: /\b(bali|makassar|balikpapan)\b/i, timeZone: 'Asia/Makassar' },
  { pattern: /\b(indonesia|indonesian|jakarta|istora|surabaya|medan|yogyakarta|pekanbaru|bandung)\b/i, timeZone: 'Asia/Jakarta', multiZoneFallback: true },
  { pattern: /\b(thailand|thai|bangkok|nonthaburi|pathumwan)\b/i, timeZone: 'Asia/Bangkok' },
  { pattern: /\b(vietnam|vietnamese|ho chi minh|hanoi)\b/i, timeZone: 'Asia/Ho_Chi_Minh' },
  { pattern: /\b(cambodia|cambodian|phnom penh)\b/i, timeZone: 'Asia/Phnom_Penh' },
  { pattern: /\b(laos|lao|vientiane)\b/i, timeZone: 'Asia/Vientiane' },
  { pattern: /\b(myanmar|yangon)\b/i, timeZone: 'Asia/Yangon' },
  { pattern: /\b(philippines|philippine|manila)\b/i, timeZone: 'Asia/Manila' },
  { pattern: /\b(perth)\b/i, timeZone: 'Australia/Perth' },
  { pattern: /\b(brisbane|gold coast)\b/i, timeZone: 'Australia/Brisbane' },
  { pattern: /\b(adelaide)\b/i, timeZone: 'Australia/Adelaide' },
  { pattern: /\b(melbourne|bendigo)\b/i, timeZone: 'Australia/Melbourne' },
  { pattern: /\b(australia|australian|sydney)\b/i, timeZone: 'Australia/Sydney', multiZoneFallback: true },
  { pattern: /\b(new zealand|auckland|north harbour)\b/i, timeZone: 'Pacific/Auckland' },
  { pattern: /\b(calgary|edmonton|alberta)\b/i, timeZone: 'America/Edmonton' },
  { pattern: /\b(vancouver|british columbia)\b/i, timeZone: 'America/Vancouver' },
  { pattern: /\b(canada|canadian|markham|toronto|ottawa|montreal)\b/i, timeZone: 'America/Toronto', multiZoneFallback: true },
  { pattern: /\b(los angeles|california|anaheim|san diego)\b/i, timeZone: 'America/Los_Angeles' },
  { pattern: /\b(new york|boston|miami|orlando)\b/i, timeZone: 'America/New_York' },
  { pattern: /\b(usa|us open|united states|council bluffs|fort worth|texas|chicago)\b/i, timeZone: 'America/Chicago', multiZoneFallback: true },
  { pattern: /\b(brazil|brazilian|sao paulo|são paulo|rio de janeiro)\b/i, timeZone: 'America/Sao_Paulo', multiZoneFallback: true },
  { pattern: /\b(peru|peruvian|lima)\b/i, timeZone: 'America/Lima' },
  { pattern: /\b(colombia|colombian|bogota|bogotá|medellin|medellín)\b/i, timeZone: 'America/Bogota' },
  { pattern: /\b(chile|chilean|santiago de chile)\b/i, timeZone: 'America/Santiago' },
  { pattern: /\b(argentina|argentinian|buenos aires)\b/i, timeZone: 'America/Argentina/Buenos_Aires' },
  { pattern: /\b(ecuador|quito|guayaquil)\b/i, timeZone: 'America/Guayaquil' },
  { pattern: /\b(guatemala)\b/i, timeZone: 'America/Guatemala' },
  { pattern: /\b(el salvador|san salvador)\b/i, timeZone: 'America/El_Salvador' },
  { pattern: /\b(costa rica)\b/i, timeZone: 'America/Costa_Rica' },
  { pattern: /\b(dominican|santo domingo)\b/i, timeZone: 'America/Santo_Domingo' },
  { pattern: /\b(trinidad|tobago|port of spain)\b/i, timeZone: 'America/Port_of_Spain' },
  { pattern: /\b(jamaica|jamaican)\b/i, timeZone: 'America/Jamaica' },
  { pattern: /\b(cuba|cuban|havana)\b/i, timeZone: 'America/Havana' },
  { pattern: /\b(venezuela|caracas)\b/i, timeZone: 'America/Caracas' },
  { pattern: /\b(mexico|mexican|guadalajara|aguascalientes|mexico city)\b/i, timeZone: 'America/Mexico_City', multiZoneFallback: true },
  { pattern: /\b(uae|dubai|abu dhabi|al ain)\b/i, timeZone: 'Asia/Dubai' },
  { pattern: /\b(saudi|riyadh|jeddah)\b/i, timeZone: 'Asia/Riyadh' },
  { pattern: /\b(bahrain)\b/i, timeZone: 'Asia/Bahrain' },
  { pattern: /\b(qatar|doha)\b/i, timeZone: 'Asia/Qatar' },
  { pattern: /\b(algeria|algerian|algiers|alger|oran|constantine|el biar)\b/i, timeZone: 'Africa/Algiers' },
  { pattern: /\b(morocco|moroccan|casablanca|rabat|marrakech)\b/i, timeZone: 'Africa/Casablanca' },
  { pattern: /\b(tunisia|tunisian|tunis)\b/i, timeZone: 'Africa/Tunis' },
  { pattern: /\b(egypt|egyptian|cairo)\b/i, timeZone: 'Africa/Cairo' },
  { pattern: /\b(nigeria|nigerian|lagos|abuja)\b/i, timeZone: 'Africa/Lagos' },
  { pattern: /\b(ghana|ghanaian|accra)\b/i, timeZone: 'Africa/Accra' },
  { pattern: /\b(cameroon|yaounde|yaoundé|douala)\b/i, timeZone: 'Africa/Douala' },
  { pattern: /\b(benin|cotonou)\b/i, timeZone: 'Africa/Porto-Novo' },
  { pattern: /\b(kenya|kenyan|nairobi)\b/i, timeZone: 'Africa/Nairobi' },
  { pattern: /\b(uganda|ugandan|kampala)\b/i, timeZone: 'Africa/Kampala' },
  { pattern: /\b(zambia|zambian|lusaka)\b/i, timeZone: 'Africa/Lusaka' },
  { pattern: /\b(botswana|gaborone)\b/i, timeZone: 'Africa/Gaborone' },
  { pattern: /\b(south africa|cape town|johannesburg|benoni)\b/i, timeZone: 'Africa/Johannesburg' },
  { pattern: /\b(reunion|réunion|saint-denis)\b/i, timeZone: 'Indian/Reunion' },
  { pattern: /\b(mauritius)\b/i, timeZone: 'Indian/Mauritius' },
  { pattern: /\b(kazakhstan|almaty|astana)\b/i, timeZone: 'Asia/Almaty' },
  { pattern: /\b(pakistan|pakistani|islamabad|karachi|lahore)\b/i, timeZone: 'Asia/Karachi' },
  { pattern: /\b(bangladesh|dhaka)\b/i, timeZone: 'Asia/Dhaka' },
  { pattern: /\b(sri lanka|colombo)\b/i, timeZone: 'Asia/Colombo' },
  { pattern: /\b(nepal|kathmandu)\b/i, timeZone: 'Asia/Kathmandu' },
  { pattern: /\b(maldives|maldivian|malé)\b/i, timeZone: 'Indian/Maldives' },
]

function parseApiDateTimeAsUtcMs(value: string | null | undefined): number | null {
  if (!value) {
    return null
  }
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(value.trim())
  if (!match) {
    return null
  }
  return Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    match[6] ? Number(match[6]) : 0,
  )
}

function formatUtcOffset(offsetMinutes: number): string {
  if (offsetMinutes === 0) {
    return 'UTC'
  }
  const sign = offsetMinutes > 0 ? '+' : '-'
  const abs = Math.abs(offsetMinutes)
  const hours = String(Math.floor(abs / 60)).padStart(2, '0')
  const minutes = String(abs % 60).padStart(2, '0')
  return `${sign}${hours}:${minutes}`
}

interface MatchOffsetSample {
  offsetMinutes: number
  utcInstant: Date
  isAnchored: boolean
}

function collectMatchOffsets(matches: DayMatch[], out: MatchOffsetSample[] = []): MatchOffsetSample[] {
  for (const match of matches) {
    const localMs = parseApiDateTimeAsUtcMs(match.matchTime)
    const utcMs = parseApiDateTimeAsUtcMs(match.matchTimeUtc)
    if (localMs !== null && utcMs !== null) {
      const offsetMinutes = Math.round((localMs - utcMs) / 60000)
      if (offsetMinutes >= -12 * 60 && offsetMinutes <= 14 * 60) {
        out.push({
          offsetMinutes,
          utcInstant: new Date(utcMs),
          isAnchored: match.oopTypeId === 1 || match.oopTypeId === 2,
        })
      }
    }
    if (match.matches && match.matches.length > 0) {
      collectMatchOffsets(match.matches, out)
    }
  }
  return out
}

/**
 * Infers the tournament's source timezone from match UTC offsets (`matchTime` vs `matchTimeUtc`)
 * and tournament metadata, returning an IANA timezone when matched or a fixed UTC offset string.
 */
export function inferTournamentTimeZone(tournament: BwfTournament, matches: DayMatch[]): string | null {
  const haystack = [tournament.name, tournament.slug, tournament.venue_name, tournament.venue_address1]
    .filter(Boolean)
    .join(' ')
  const matchingHints = TOURNAMENT_TIMEZONE_HINTS.filter((hint) => hint.pattern.test(haystack))
  const samples = collectMatchOffsets(matches)
  const primarySample = samples.find((sample) => sample.isAnchored) ?? samples[0] ?? null

  if (primarySample) {
    const hasAnchoredSample = samples.some((sample) => sample.isAnchored)
    const minOffset = Math.min(...samples.map((sample) => sample.offsetMinutes))
    const maxOffset = Math.max(...samples.map((sample) => sample.offsetMinutes))

    // Pass 1: Prefer a matching hint whose UTC offset agrees with the API's matchTime vs matchTimeUtc offset.
    for (const hint of matchingHints) {
      const matchesSampleOffset = samples.some(
        (sample) => Math.round(getTimeZoneOffsetMs(hint.timeZone, sample.utcInstant) / 60000) === sample.offsetMinutes,
      )
      if (matchesSampleOffset) {
        return hint.timeZone
      }
      if (!hasAnchoredSample) {
        const candidateOffset = Math.round(getTimeZoneOffsetMs(hint.timeZone, primarySample.utcInstant) / 60000)
        if (candidateOffset >= minOffset && candidateOffset <= maxOffset) {
          return hint.timeZone
        }
      }
    }

    // Pass 2: For a single-timezone country or specific city hint, trust the venue's known IANA timezone
    // even when BWF's matchTimeUtc offset is misconfigured (e.g. left at UTC or truncated on half-hour zones).
    const definiteHint = matchingHints.find((hint) => !hint.multiZoneFallback)
    if (definiteHint) {
      return definiteHint.timeZone
    }

    return formatUtcOffset(primarySample.offsetMinutes)
  }

  return matchingHints[0]?.timeZone ?? null
}

const TRAILING_ISO_DATE_PATTERN = /(\d{4}-\d{2}-\d{2})$/
const TRAILING_DATE_WITH_OPTIONAL_SLASH_PATTERN = /(\/?\d{4}-\d{2}-\d{2})\/?$/
const EXPLICIT_SCHEME_PATTERN = /^([a-zA-Z][a-zA-Z\d+.-]*):\/\//

function parseHttpUrl(rawUrl: string): URL | null {
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return null
  }
  const schemeMatch = EXPLICIT_SCHEME_PATTERN.exec(trimmed)
  if (schemeMatch && !/^https?$/i.test(schemeMatch[1])) {
    return null
  }
  const withProtocol = schemeMatch ? trimmed : `https://${trimmed}`
  try {
    const parsed = new URL(withProtocol)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }
    if (!parsed.hostname || (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost')) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

/** Extracts the trailing `YYYY-MM-DD` calendar date from `rawUrl` when present and valid. */
export function extractTrailingIsoDate(rawUrl: string): string | null {
  const trimmed = rawUrl.trim()
  const match = TRAILING_ISO_DATE_PATTERN.exec(trimmed)
  if (!match) {
    return null
  }
  return isValidIsoDate(match[1]) ? match[1] : null
}

export type BwfUrlValidationResult =
  | { valid: true; normalizedUrl: string; date: string }
  | { valid: false; error: string }

/** Validates that `rawUrl` is an HTTP(S) URL ending with a valid `YYYY-MM-DD` date. */
export function validateBwfUrl(rawUrl: string, locale: AppLocale = 'en'): BwfUrlValidationResult {
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return {
      valid: false,
      error: translate(locale, 'app.urlErrorEmpty'),
    }
  }
  const schemeMatch = EXPLICIT_SCHEME_PATTERN.exec(trimmed)
  if (schemeMatch && !/^https?$/i.test(schemeMatch[1])) {
    return {
      valid: false,
      error: translate(locale, 'app.urlErrorScheme'),
    }
  }
  const parsed = parseHttpUrl(trimmed)
  if (!parsed) {
    return {
      valid: false,
      error: translate(locale, 'app.urlErrorInvalid'),
    }
  }
  const match = TRAILING_ISO_DATE_PATTERN.exec(trimmed)
  if (!match) {
    return {
      valid: false,
      error: translate(locale, 'app.urlErrorMissingDate'),
    }
  }
  const date = match[1]
  if (!isValidIsoDate(date)) {
    return {
      valid: false,
      error: translate(locale, 'app.urlErrorInvalidDate', { date }),
    }
  }
  return { valid: true, normalizedUrl: trimmed, date }
}

/** Updates `rawUrl` so it ends with `isoDate` (`YYYY-MM-DD`), returning `null` if `rawUrl` cannot form a valid URL. */
export function applyDateToUrl(rawUrl: string, isoDate: string): string | null {
  if (!isValidIsoDate(isoDate)) {
    return null
  }
  const trimmed = rawUrl.trim()
  const parsed = parseHttpUrl(trimmed)
  if (!parsed) {
    return null
  }
  if (!parsed.search && !parsed.hash && TRAILING_DATE_WITH_OPTIONAL_SLASH_PATTERN.test(trimmed)) {
    return trimmed.replace(/(\d{4}-\d{2}-\d{2})\/?$/, isoDate)
  }
  const cleanPathname = parsed.pathname.replace(/(\/\d{4}-\d{2}-\d{2})?\/+$/, '')
  const base = `${parsed.origin}${cleanPathname}`
  return `${base}/${isoDate}`
}

/**
 * Normalizes an incoming `?url=` value from a browser tab (such as a BWF tournament page
 * without a trailing `YYYY-MM-DD`, or with a trailing slash/query/hash) into a schedule URL.
 */
export function normalizeInitialBwfUrl(rawUrl: string, todayIso: string): string {
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return ''
  }
  if (validateBwfUrl(trimmed).valid) {
    return trimmed
  }
  const parsed = parseHttpUrl(trimmed)
  if (!parsed) {
    return trimmed
  }
  const cleanPathname = parsed.pathname.replace(/\/+$/, '')
  const trailingDateMatch = /(\d{4}-\d{2}-\d{2})$/.exec(cleanPathname)
  if (trailingDateMatch && isValidIsoDate(trailingDateMatch[1])) {
    return `${parsed.origin}${cleanPathname}`
  }
  const isBwfHost =
    parsed.hostname === 'bwfbadminton.com' || parsed.hostname.endsWith('.bwfbadminton.com')
  if (isBwfHost) {
    const tournamentMatch = /^\/tournament\/([^/]+)(?:\/([^/]+))?/i.exec(cleanPathname)
    if (tournamentMatch && isValidIsoDate(todayIso)) {
      const [, tmtId, slug] = tournamentMatch
      const basePath = slug ? `/tournament/${tmtId}/${slug}` : `/tournament/${tmtId}`
      return `${parsed.origin}${basePath}/results/${todayIso}`
    }
  }
  return trimmed
}
