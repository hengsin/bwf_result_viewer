import {
  fetchDayMatches,
  fetchTournamentDrawData,
  fetchTournamentDrawList,
  type BwfDrawDataResponse,
  type BwfDrawListItem,
  type BwfPlayer,
  type BwfScoreSet,
  type BwfTeam,
  type BwfTournament,
  type DayMatch,
} from './bwf'
import {
  getIntlLocale,
  translate,
  translateDrawEventName,
  translateDrawTabLabel,
  translateRoundName,
  type AppLocale,
} from './i18n'
import {
  extractMatchCountryCodes,
  getMatchKey,
  getMatchStatusTone,
  isMatchFinished,
  isMatchLive,
  matchHasCountry,
  playerDisplayName,
  statusLabelFor,
  type MatchStatusTone,
} from './schedule'
import {
  formatDurationMinutes,
  formatInTimeZone,
  formatTimeOfDay,
  getBrowserTimeZone,
  getTimeZoneOffsetMs,
  isValidIsoDate,
  sourceWallTimeToInstant,
} from './time'

export interface PublishedDrawPayload {
  drawId: string
  text: string
  slug: string
  eventName: string
  isQualification: boolean
  fieldSize: number | null
  doubles: boolean
  data: BwfDrawDataResponse
}

export interface TournamentDrawFetchResult {
  source: 'official-draws' | 'day-matches'
  publishedDraws: PublishedDrawPayload[]
  matches: DayMatch[]
  datesQueried: string[]
  daysWithMatches: number
  fetchedAtMs: number
}

export interface DrawMatchNode {
  match: DayMatch
  matchKey: string
  statusLabel: string
  statusTone: MatchStatusTone
  isLive: boolean
  isFinished: boolean
  isBye: boolean
  localTimeLabel: string
  localDateShortLabel: string
  durationLabel: string | null
  durationLongLabel: string | null
  durationIso: string | null
  team1Signature: string
  team2Signature: string
  countryCodes: string[]
  searchableText: string
}

export interface DrawRound {
  id: string
  name: string
  shortName: string
  rank: number
  isGroupRound: boolean
  matches: DrawMatchNode[]
  /** True when this round's matches pair 2-to-1 into the next round in bracket order. */
  connectsToNext: boolean
}

export interface TournamentDrawEvent {
  id: string
  key: string
  drawName: string
  shortLabel: string
  eventName: string
  isQualification: boolean
  isGroupStage: boolean
  rounds: DrawRound[]
  totalMatches: number
  completedMatches: number
  liveMatches: number
  champion: {
    team: BwfTeam
    seed: string | null
    finalMatch: DrawMatchNode
  } | null
}

const MAX_TOURNAMENT_DAYS = 16
const DRAW_FETCH_CONCURRENCY = 4
const GRID_CELL_KEY_PATTERN = /^(\d+)-(\d+)$/
const BYE_NAME_PATTERN = /^bye$/i
const drawCache = new Map<string, TournamentDrawFetchResult>()
const publishedDrawInFlight = new Map<string, Promise<TournamentDrawFetchResult | null>>()

function extractIsoDate(value: string | null | undefined): string | null {
  if (!value) {
    return null
  }
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim())
  return match && isValidIsoDate(match[1]) ? match[1] : null
}

/** Enumerates inclusive `YYYY-MM-DD` dates between `start_date` and `end_date` (clamped safely). */
export function getTournamentDateRange(tournament: BwfTournament): string[] {
  const startIso = extractIsoDate(tournament.start_date)
  const endIso = extractIsoDate(tournament.end_date) ?? startIso
  if (!startIso) {
    return []
  }
  const [sy, sm, sd] = startIso.split('-').map(Number)
  const [ey, em, ed] = (endIso ?? startIso).split('-').map(Number)
  const startMs = Date.UTC(sy, sm - 1, sd)
  const endMs = Math.max(startMs, Date.UTC(ey, em - 1, ed))
  const dayCount = Math.min(
    MAX_TOURNAMENT_DAYS,
    Math.max(1, Math.round((endMs - startMs) / (24 * 60 * 60 * 1000)) + 1),
  )

  const dates: string[] = []
  for (let i = 0; i < dayCount; i++) {
    const dt = new Date(startMs + i * 24 * 60 * 60 * 1000)
    const y = dt.getUTCFullYear()
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0')
    const d = String(dt.getUTCDate()).padStart(2, '0')
    dates.push(`${y}-${m}-${d}`)
  }
  return dates
}

function canonicalEventFromText(text: string | null | undefined, slug?: string | null): string {
  const combined = `${text ?? ''} ${slug ?? ''}`.trim()
  if (!combined) {
    return ''
  }
  if (/\bws\b|\bwomen'?s?\s+singles?\b/i.test(combined)) return 'WS'
  if (/\bms\b|\bmen'?s?\s+singles?\b/i.test(combined)) return 'MS'
  if (/\bwd\b|\bwomen'?s?\s+doubles?\b/i.test(combined)) return 'WD'
  if (/\bmd\b|\bmen'?s?\s+doubles?\b/i.test(combined)) return 'MD'
  if (/\bxd\b|\bmixed\s+doubles?\b/i.test(combined)) return 'XD'
  return ''
}

function normalizeTextValue(value: unknown): string {
  if (typeof value === 'string') {
    return value.trim()
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value)
  }
  return ''
}

function normalizeSeedValue(value: unknown): string | null {
  const text = normalizeTextValue(value)
  if (!text || text === '0') {
    return null
  }
  return text
}

function normalizeFlagUrl(value: unknown): string | null {
  const text = normalizeTextValue(value)
  if (!text) {
    return null
  }
  if (text.startsWith('//')) {
    return `https:${text}`
  }
  return text
}

function normalizePlayer(raw: Partial<BwfPlayer> | null | undefined): BwfPlayer | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const nameDisplay = normalizeTextValue(raw.nameDisplay)
  const firstName = normalizeTextValue(raw.firstName)
  const lastName = normalizeTextValue(raw.lastName)
  const nameShort = normalizeTextValue(raw.nameShort)
  const nameShort2 = normalizeTextValue(raw.nameShort2)
  const id = normalizeTextValue(raw.id)
  if (!nameDisplay && !firstName && !lastName && !nameShort && !nameShort2 && !id) {
    return null
  }
  return {
    id,
    nameDisplay: nameDisplay || [firstName, lastName].filter(Boolean).join(' ') || nameShort || nameShort2,
    nameType: typeof raw.nameType === 'number' ? raw.nameType : 0,
    firstName,
    lastName,
    initials: normalizeTextValue(raw.initials),
    nameShort,
    nameShort2,
    slug: normalizeTextValue(raw.slug),
    countryCode: normalizeTextValue(raw.countryCode) || null,
    countryName: normalizeTextValue(raw.countryName) || null,
    countryFlagUrl: normalizeFlagUrl(raw.countryFlagUrl),
    avatar:
      raw.avatar && typeof raw.avatar === 'object'
        ? {
            title: normalizeTextValue(raw.avatar.title),
            thumbnailUrl: normalizeTextValue(raw.avatar.thumbnailUrl),
          }
        : null,
  }
}

function normalizeTeam(raw: Partial<BwfTeam> | null | undefined): BwfTeam {
  if (!raw || typeof raw !== 'object') {
    return {
      countryCode: null,
      countryFlagUrl: null,
      teamId: null,
      teamName: null,
      players: [],
      linkName: null,
    }
  }
  const players = Array.isArray(raw.players)
    ? raw.players
        .map((player) => normalizePlayer(player))
        .filter((player): player is BwfPlayer => player !== null)
    : []
  const rawTeamId: unknown = raw.teamId
  const teamId =
    typeof rawTeamId === 'number' && Number.isFinite(rawTeamId)
      ? rawTeamId
      : typeof rawTeamId === 'string' && /^\d+$/.test(rawTeamId.trim())
        ? Number(rawTeamId.trim())
        : null

  return {
    countryCode: normalizeTextValue(raw.countryCode) || null,
    countryFlagUrl: normalizeFlagUrl(raw.countryFlagUrl),
    teamId,
    teamName: normalizeTextValue(raw.teamName) || null,
    players,
    linkName: normalizeTextValue(raw.linkName) || null,
  }
}

function normalizeScoreSets(raw: unknown): BwfScoreSet[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const out: BwfScoreSet[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') {
      continue
    }
    const setObj = entry as Record<string, unknown>
    const homeRaw = setObj.home
    const awayRaw = setObj.away
    const home =
      typeof homeRaw === 'number' && Number.isFinite(homeRaw)
        ? homeRaw
        : typeof homeRaw === 'string' && homeRaw.trim() !== '' && Number.isFinite(Number(homeRaw))
          ? Number(homeRaw)
          : null
    const away =
      typeof awayRaw === 'number' && Number.isFinite(awayRaw)
        ? awayRaw
        : typeof awayRaw === 'string' && awayRaw.trim() !== '' && Number.isFinite(Number(awayRaw))
          ? Number(awayRaw)
          : null
    out.push({
      home,
      away,
      serve: (setObj.serve as number | string | null | undefined) ?? null,
      service: (setObj.service as number | string | null | undefined) ?? null,
      lastPointWinner: (setObj.lastPointWinner as number | string | null | undefined) ?? null,
    })
  }
  return out
}

function hasRawTeamContent(team: Partial<BwfTeam> | null | undefined): boolean {
  if (!team || typeof team !== 'object') {
    return false
  }
  if (Array.isArray(team.players) && team.players.length > 0) {
    return true
  }
  return Boolean(normalizeTextValue(team.teamName))
}

function mergeRawMatch(
  gridMatch: Partial<DayMatch>,
  flatMatch: Partial<DayMatch> | undefined,
): Partial<DayMatch> {
  if (!flatMatch) {
    return gridMatch
  }
  return {
    ...gridMatch,
    ...flatMatch,
    id: flatMatch.id ?? gridMatch.id,
    code: flatMatch.code ?? gridMatch.code,
    roundName: normalizeTextValue(flatMatch.roundName) || normalizeTextValue(gridMatch.roundName),
    eventName: normalizeTextValue(flatMatch.eventName) || normalizeTextValue(gridMatch.eventName),
    drawName: normalizeTextValue(flatMatch.drawName) || normalizeTextValue(gridMatch.drawName),
    team1: hasRawTeamContent(flatMatch.team1) ? flatMatch.team1 : gridMatch.team1,
    team2: hasRawTeamContent(flatMatch.team2) ? flatMatch.team2 : gridMatch.team2,
    team1seed: normalizeSeedValue(flatMatch.team1seed) ?? normalizeSeedValue(gridMatch.team1seed),
    team2seed: normalizeSeedValue(flatMatch.team2seed) ?? normalizeSeedValue(gridMatch.team2seed),
    score:
      Array.isArray(flatMatch.score) && flatMatch.score.length > 0 ? flatMatch.score : gridMatch.score,
  }
}

function normalizeDrawMatch(
  raw: Partial<DayMatch>,
  context: {
    tournamentCode: string
    tournamentName: string
    eventName: string
    drawName: string
    drawCode: string
  },
): DayMatch {
  const idNum = Number(raw.id)
  const winnerNum = Number(raw.winner)
  const scoreStatusNum = Number(raw.scoreStatus)
  const durationNum = raw.duration !== null && raw.duration !== undefined ? Number(raw.duration) : null
  const team1 = normalizeTeam(raw.team1)
  const team2 = normalizeTeam(raw.team2)
  const rawRecord = raw as Record<string, unknown>
  const team1Raw = raw.team1 as Record<string, unknown> | null | undefined
  const team2Raw = raw.team2 as Record<string, unknown> | null | undefined

  return {
    id: Number.isFinite(idNum) && idNum > 0 ? idNum : 0,
    code: normalizeTextValue(raw.code),
    tournamentCode: normalizeTextValue(raw.tournamentCode) || context.tournamentCode,
    tournamentName: normalizeTextValue(raw.tournamentName) || context.tournamentName,
    isTeamMatch: Boolean(raw.isTeamMatch),
    scoreStatus: Number.isFinite(scoreStatusNum) ? scoreStatusNum : 0,
    scoreStatusValue: normalizeTextValue(raw.scoreStatusValue),
    winner: winnerNum === 1 || winnerNum === 2 ? winnerNum : 0,
    team1,
    team2,
    team1seed: normalizeSeedValue(raw.team1seed ?? rawRecord.team1Seed ?? team1Raw?.seed),
    team2seed: normalizeSeedValue(raw.team2seed ?? rawRecord.team2Seed ?? team2Raw?.seed),
    matchTime: normalizeTextValue(raw.matchTime ?? rawRecord.match_time),
    matchTimeUtc: normalizeTextValue(raw.matchTimeUtc ?? rawRecord.match_time_utc),
    matchStatus: normalizeTextValue(raw.matchStatus) || 'N',
    matchStatusValue: normalizeTextValue(raw.matchStatusValue),
    oopRound: normalizeTextValue(raw.oopRound),
    oopText: normalizeTextValue(raw.oopText),
    oopTypeId: typeof raw.oopTypeId === 'number' ? raw.oopTypeId : 0,
    eventName: normalizeTextValue(raw.eventName) || context.eventName,
    roundName: normalizeTextValue(raw.roundName),
    drawName: normalizeTextValue(raw.drawName) || context.drawName,
    drawCode: normalizeTextValue(raw.drawCode) || context.drawCode,
    courtName: normalizeTextValue(raw.courtName),
    courtCode: normalizeTextValue(raw.courtCode),
    courtIndex: typeof raw.courtIndex === 'number' ? raw.courtIndex : 0,
    locationName: normalizeTextValue(raw.locationName),
    duration: durationNum !== null && Number.isFinite(durationNum) && durationNum > 0 ? durationNum : null,
    time: normalizeTextValue(raw.time),
    matchOrder: typeof raw.matchOrder === 'number' ? raw.matchOrder : null,
    matchTypeId: typeof raw.matchTypeId === 'number' ? raw.matchTypeId : 0,
    matchTypeValue: normalizeTextValue(raw.matchTypeValue),
    matchTypeNo: normalizeTextValue(raw.matchTypeNo) || null,
    reliability: typeof raw.reliability === 'number' ? raw.reliability : 0,
    serve: raw.serve ?? null,
    service: raw.service ?? null,
    score: normalizeScoreSets(raw.score),
    matches: [],
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function countGridCells(data: BwfDrawDataResponse | null | undefined): number {
  if (!data || !isPlainRecord(data.results)) {
    return 0
  }
  let count = 0
  for (const [key, cell] of Object.entries(data.results)) {
    if (GRID_CELL_KEY_PATTERN.test(key) && isPlainRecord(cell) && isPlainRecord(cell.match)) {
      count++
    }
  }
  return count
}

function collectNormalizedMatchesFromDrawData(
  draw: PublishedDrawPayload,
  tournament: BwfTournament,
): DayMatch[] {
  const context = {
    tournamentCode: tournament.code,
    tournamentName: tournament.name,
    eventName: draw.eventName,
    drawName: draw.text,
    drawCode: draw.drawId,
  }
  const flatList = Array.isArray(draw.data.matches) ? draw.data.matches : []
  const byCode = new Map<string, Partial<DayMatch>>()
  for (const item of flatList) {
    if (item && item.code != null && String(item.code).trim() !== '') {
      byCode.set(String(item.code).trim(), item)
    }
  }

  const normalized: DayMatch[] = []
  const seenCodes = new Set<string>()

  if (isPlainRecord(draw.data.results)) {
    for (const [key, cell] of Object.entries(draw.data.results)) {
      if (!GRID_CELL_KEY_PATTERN.test(key) || !isPlainRecord(cell) || !isPlainRecord(cell.match)) {
        continue
      }
      const gridMatch = cell.match as Partial<DayMatch>
      const codeKey = gridMatch.code != null ? String(gridMatch.code).trim() : ''
      const flatMatch = codeKey ? byCode.get(codeKey) : undefined
      if (codeKey) {
        seenCodes.add(codeKey)
      }
      normalized.push(normalizeDrawMatch(mergeRawMatch(gridMatch, flatMatch), context))
    }
  } else if (Array.isArray(draw.data.results)) {
    for (const entry of draw.data.results) {
      if (!isPlainRecord(entry)) {
        continue
      }
      const candidate = isPlainRecord(entry.match) ? (entry.match as Partial<DayMatch>) : (entry as Partial<DayMatch>)
      const codeKey = candidate.code != null ? String(candidate.code).trim() : ''
      const flatMatch = codeKey ? byCode.get(codeKey) : undefined
      if (codeKey) {
        if (seenCodes.has(codeKey)) {
          continue
        }
        seenCodes.add(codeKey)
      }
      normalized.push(normalizeDrawMatch(mergeRawMatch(candidate, flatMatch), context))
    }
  }

  for (const item of flatList) {
    if (!item || typeof item !== 'object') {
      continue
    }
    const codeKey = item.code != null ? String(item.code).trim() : ''
    if (codeKey && seenCodes.has(codeKey)) {
      continue
    }
    normalized.push(normalizeDrawMatch(item, context))
  }

  return normalized
}

function matchRichnessScore(match: DayMatch): number {
  let score = 0
  if (match.winner === 1 || match.winner === 2) score += 10
  if (isMatchLive(match)) score += 6
  if (Array.isArray(match.score) && match.score.length > 0) score += 4
  if (match.duration && match.duration > 0) score += 2
  if (match.team1?.players?.length) score += 1
  if (match.team2?.players?.length) score += 1
  return score
}

function deduplicateMatches(dayLists: DayMatch[][], tournamentCode: string): DayMatch[] {
  const byKey = new Map<string, DayMatch>()

  const visit = (list: DayMatch[]) => {
    for (const match of list) {
      if (match.isTeamMatch && Array.isArray(match.matches) && match.matches.length > 0) {
        visit(match.matches)
        continue
      }
      const key =
        match.id > 0
          ? `id:${match.id}`
          : `${tournamentCode}:${match.drawCode || match.drawName}:${match.roundName}:${match.code || getMatchKey(match, tournamentCode)}`
      const existing = byKey.get(key)
      if (!existing || matchRichnessScore(match) >= matchRichnessScore(existing)) {
        byKey.set(key, match)
      }
    }
  }

  for (const list of dayLists) {
    visit(list)
  }

  return Array.from(byKey.values())
}

async function fetchPublishedDrawsForTournament(
  tournament: BwfTournament,
): Promise<{ publishedDraws: PublishedDrawPayload[]; matches: DayMatch[] } | null> {
  if (!tournament.id || !Number.isFinite(tournament.id)) {
    return null
  }

  let list: BwfDrawListItem[]
  try {
    list = await fetchTournamentDrawList(tournament.id)
  } catch {
    return null
  }

  const validItems = list.filter((item) => item && normalizeTextValue(item.value) !== '')
  if (validItems.length === 0) {
    return null
  }

  const fetched: Array<PublishedDrawPayload | null> = new Array(validItems.length).fill(null)
  let nextIndex = 0

  const worker = async () => {
    while (nextIndex < validItems.length) {
      const idx = nextIndex++
      const item = validItems[idx]!
      const drawId = normalizeTextValue(item.value)
      const text = normalizeTextValue(item.text) || normalizeTextValue(item.slug) || `Draw ${drawId}`
      const slug = normalizeTextValue(item.slug)
      const isQualification = Boolean(item.qualification) || /\bqual/i.test(`${text} ${slug}`)
      const rawSize = Number(item.size)
      const fieldSize = Number.isFinite(rawSize) && rawSize > 0 ? rawSize : null

      try {
        const data = await fetchTournamentDrawData(tournament.id, drawId)
        const cellCount = countGridCells(data)
        const flatCount = Array.isArray(data?.matches) ? data.matches.length : 0
        if (cellCount === 0 && flatCount === 0) {
          continue
        }
        const firstFlatEvent = Array.isArray(data?.matches)
          ? normalizeTextValue(data.matches[0]?.eventName)
          : ''
        const eventName =
          canonicalEventFromText(text, slug) ||
          canonicalEventFromText(firstFlatEvent) ||
          firstFlatEvent.toUpperCase() ||
          text.toUpperCase()

        fetched[idx] = {
          drawId,
          text,
          slug,
          eventName,
          isQualification,
          fieldSize,
          doubles: Boolean(item.doubles),
          data,
        }
      } catch {
        // Individual draw endpoints occasionally return HTTP 500 on some BWF tournaments;
        // continue loading the remaining draws and fall back to day-matches if none succeed.
      }
    }
  }

  const workerCount = Math.min(DRAW_FETCH_CONCURRENCY, validItems.length)
  await Promise.all(Array.from({ length: workerCount }, () => worker()))

  const publishedDraws = fetched.filter((entry): entry is PublishedDrawPayload => entry !== null)
  if (publishedDraws.length === 0) {
    return null
  }

  const matchLists = publishedDraws.map((draw) => collectNormalizedMatchesFromDrawData(draw, tournament))
  const matches = deduplicateMatches(matchLists, tournament.code)
  return { publishedDraws, matches }
}

function drawCacheKeyFor(tournament: BwfTournament): string {
  return tournament.code.trim() || String(tournament.id || '')
}

/**
 * Fetches only BWF's official published draws (`vue-tournament-draws` + `vue-tournament-draw-data`),
 * sharing `drawCache` and deduplicating concurrent requests. Returns `null` when official draws are
 * unavailable or empty (never triggering a multi-day `day-matches` fallback).
 */
export async function fetchPublishedDrawMatchesOnly(
  tournament: BwfTournament,
  options?: { forceRefresh?: boolean; maxAgeMs?: number },
): Promise<TournamentDrawFetchResult | null> {
  const cacheKey = drawCacheKeyFor(tournament)
  if (!options?.forceRefresh && cacheKey) {
    const cached = drawCache.get(cacheKey)
    if (
      cached &&
      cached.source === 'official-draws' &&
      (options?.maxAgeMs === undefined || Date.now() - cached.fetchedAtMs <= options.maxAgeMs)
    ) {
      return cached
    }
    const inFlight = publishedDrawInFlight.get(cacheKey)
    if (inFlight) {
      return inFlight
    }
  }

  const request = (async (): Promise<TournamentDrawFetchResult | null> => {
    const official = await fetchPublishedDrawsForTournament(tournament)
    if (!official || official.publishedDraws.length === 0) {
      return null
    }
    const payload: TournamentDrawFetchResult = {
      source: 'official-draws',
      publishedDraws: official.publishedDraws,
      matches: official.matches,
      datesQueried: [],
      daysWithMatches: 0,
      fetchedAtMs: Date.now(),
    }
    if (cacheKey) {
      drawCache.set(cacheKey, payload)
    }
    return payload
  })()

  if (cacheKey) {
    publishedDrawInFlight.set(cacheKey, request)
  }
  try {
    return await request
  } finally {
    if (cacheKey && publishedDrawInFlight.get(cacheKey) === request) {
      publishedDrawInFlight.delete(cacheKey)
    }
  }
}

function resolveDrawMatchVenueIsoDate(match: DayMatch, sourceTimeZone: string): string | null {
  const localPrefix = extractIsoDate(match.matchTime)
  if (localPrefix) {
    return localPrefix
  }
  const utcRaw = match.matchTimeUtc?.trim()
  if (utcRaw) {
    const parsed = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?:Z)?$/i.exec(utcRaw)
    if (parsed) {
      const utcInstant = new Date(
        Date.UTC(
          Number(parsed[1]),
          Number(parsed[2]) - 1,
          Number(parsed[3]),
          Number(parsed[4]),
          Number(parsed[5]),
          parsed[6] ? Number(parsed[6]) : 0,
        ),
      )
      if (!Number.isNaN(utcInstant.getTime())) {
        try {
          const offsetMs = getTimeZoneOffsetMs(sourceTimeZone, utcInstant)
          const shifted = new Date(utcInstant.getTime() + offsetMs)
          return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(shifted.getUTCDate()).padStart(2, '0')}`
        } catch {
          return extractIsoDate(utcRaw)
        }
      }
    }
  }
  return extractIsoDate(match.time)
}

/**
 * Extracts real (non-Bye) matches scheduled on `contextDate` (`YYYY-MM-DD`) from published draw
 * match data so daily schedule views can supplement incomplete `day-matches` responses.
 */
export function extractDrawMatchesForDate(
  matches: readonly DayMatch[],
  contextDate: string,
  sourceTimeZone: string,
): DayMatch[] {
  if (!isValidIsoDate(contextDate)) {
    return []
  }
  const result: DayMatch[] = []
  for (const match of matches) {
    if (!match) {
      continue
    }
    if (isExplicitByeTeam(match.team1) || isExplicitByeTeam(match.team2)) {
      continue
    }
    const has1 = hasRealParticipant(match.team1)
    const has2 = hasRealParticipant(match.team2)
    if (!has1 && !has2) {
      continue
    }
    const hasScore = Array.isArray(match.score) && match.score.length > 0
    if (has1 !== has2 && !hasScore && match.winner !== 0 && match.matchStatus !== 'O') {
      continue
    }
    const matchDate = resolveDrawMatchVenueIsoDate(match, sourceTimeZone)
    if (matchDate === contextDate) {
      result.push(match)
    }
  }
  return result
}

/**
 * Fetches tournament draws from BWF's official `vue-tournament-draws` + `vue-tournament-draw-data`
 * endpoints first (which include published brackets even for upcoming tournaments before daily
 * schedules are posted), and automatically falls back to `day-matches` across tournament dates if
 * official draw endpoints are unavailable or empty.
 */
export async function fetchTournamentDrawMatches(
  tournament: BwfTournament,
  options?: { forceRefresh?: boolean; maxAgeMs?: number },
): Promise<TournamentDrawFetchResult> {
  const cacheKey = drawCacheKeyFor(tournament)
  if (!options?.forceRefresh && cacheKey) {
    const cached = drawCache.get(cacheKey)
    if (cached && (options?.maxAgeMs === undefined || Date.now() - cached.fetchedAtMs <= options.maxAgeMs)) {
      return cached
    }
  }

  const official = await fetchPublishedDrawMatchesOnly(tournament, options)
  if (official && official.publishedDraws.length > 0) {
    return official
  }

  const dates = getTournamentDateRange(tournament)
  if (dates.length === 0) {
    return {
      source: 'day-matches',
      publishedDraws: [],
      matches: [],
      datesQueried: [],
      daysWithMatches: 0,
      fetchedAtMs: Date.now(),
    }
  }

  const results: Array<{ ok: boolean; matches: DayMatch[]; error?: unknown }> = new Array(dates.length)
  let nextIndex = 0

  const worker = async () => {
    while (nextIndex < dates.length) {
      const idx = nextIndex++
      const date = dates[idx]!
      try {
        const dayMatches = await fetchDayMatches(tournament.code, date)
        results[idx] = { ok: true, matches: Array.isArray(dayMatches) ? dayMatches : [] }
      } catch (error) {
        results[idx] = { ok: false, matches: [], error }
      }
    }
  }

  const workerCount = Math.min(DRAW_FETCH_CONCURRENCY, dates.length)
  await Promise.all(Array.from({ length: workerCount }, () => worker()))

  const anySucceeded = results.some((item) => item?.ok)
  if (!anySucceeded) {
    const firstError = results.find((item) => item && !item.ok)?.error
    throw firstError instanceof Error
      ? firstError
      : new Error('Failed to load tournament draw matches from BWF.')
  }

  const dayLists = results.map((item) => item?.matches ?? [])
  const daysWithMatches = dayLists.filter((list) => list.length > 0).length
  const matches = deduplicateMatches(dayLists, tournament.code)

  const payload: TournamentDrawFetchResult = {
    source: 'day-matches',
    publishedDraws: [],
    matches,
    datesQueried: dates,
    daysWithMatches,
    fetchedAtMs: Date.now(),
  }

  if (cacheKey) {
    drawCache.set(cacheKey, payload)
  }
  return payload
}

export function clearTournamentDrawCache(tournamentCode?: string): void {
  if (tournamentCode) {
    drawCache.delete(tournamentCode.trim())
  } else {
    drawCache.clear()
  }
}

function teamSignature(team: BwfTeam | null | undefined): string {
  if (!team) {
    return ''
  }
  const playerIds = (team.players ?? [])
    .map((p) => p.id?.trim())
    .filter((id): id is string => Boolean(id))
    .sort()
  if (playerIds.length > 0) {
    return `ids:${playerIds.join('+')}`
  }
  const names = (team.players ?? [])
    .map((p) => playerDisplayName(p).toLowerCase().replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .sort()
  if (names.length > 0) {
    return `names:${names.join('+')}`
  }
  const teamName = (team.teamName ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
  return teamName && !BYE_NAME_PATTERN.test(teamName) ? `team:${teamName}` : ''
}

function hasRealParticipant(team: BwfTeam | null | undefined): boolean {
  if (!team) {
    return false
  }
  if ((team.players ?? []).length > 0) {
    return true
  }
  const name = team.teamName?.trim() ?? ''
  return Boolean(name) && !BYE_NAME_PATTERN.test(name)
}

function isExplicitByeTeam(team: BwfTeam | null | undefined): boolean {
  if (!team) {
    return false
  }
  if ((team.players ?? []).length > 0) {
    return false
  }
  return BYE_NAME_PATTERN.test(team.teamName?.trim() ?? '')
}

function teamSearchText(team: BwfTeam | null | undefined): string {
  if (!team) {
    return ''
  }
  const parts: string[] = []
  if (team.teamName) parts.push(team.teamName)
  if (team.countryCode) parts.push(team.countryCode)
  for (const player of team.players ?? []) {
    parts.push(playerDisplayName(player))
    if (player.countryCode) parts.push(player.countryCode)
    if (player.countryName) parts.push(player.countryName)
  }
  return parts.join(' ').toLowerCase()
}

function parseMatchLocalInstant(match: DayMatch, sourceTimeZone: string): Date | null {
  const raw = match.matchTime?.trim()
  if (!raw) {
    return null
  }
  const parsed = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(raw)
  if (!parsed) {
    return null
  }
  return sourceWallTimeToInstant(
    Number(parsed[1]),
    Number(parsed[2]),
    Number(parsed[3]),
    Number(parsed[4]),
    Number(parsed[5]),
    parsed[6] ? Number(parsed[6]) : 0,
    sourceTimeZone,
  )
}

function buildDrawMatchNode(
  match: DayMatch,
  tournamentCode: string,
  sourceTimeZone: string,
  localTimeZone: string,
  options?: { uniqueSlotKey?: string; isBye?: boolean; locale?: AppLocale },
): DrawMatchNode {
  const locale: AppLocale = options?.locale ?? 'en'
  const intlLocale = getIntlLocale(locale)
  const baseKey =
    match.id > 0
      ? getMatchKey(match, tournamentCode)
      : `${tournamentCode || 'tmt'}:${options?.uniqueSlotKey || match.code || 'slot'}`
  const matchKey = options?.uniqueSlotKey && match.id <= 0 ? `${tournamentCode || 'tmt'}:${options.uniqueSlotKey}` : baseKey
  const isBye = Boolean(options?.isBye)
  const statusLabel = isBye ? translate(locale, 'draw.bye') : statusLabelFor(match, locale)
  const statusTone = isBye ? 'scheduled' : getMatchStatusTone(match)
  const instant = parseMatchLocalInstant(match, sourceTimeZone)
  const localTimeLabel = instant ? formatTimeOfDay(instant, localTimeZone, intlLocale) : match.time || ''
  const localDateShortLabel = instant
    ? formatInTimeZone(instant, localTimeZone, { weekday: 'short', month: 'short', day: 'numeric' }, intlLocale)
    : ''
  const duration = formatDurationMinutes(match.duration, intlLocale)

  return {
    match,
    matchKey,
    statusLabel,
    statusTone,
    isLive: !isBye && isMatchLive(match),
    isFinished: !isBye && isMatchFinished(match),
    isBye,
    localTimeLabel,
    localDateShortLabel,
    durationLabel: duration?.label ?? null,
    durationLongLabel: duration?.longLabel ?? null,
    durationIso: duration?.iso ?? null,
    team1Signature: teamSignature(match.team1),
    team2Signature: teamSignature(match.team2),
    countryCodes: extractMatchCountryCodes(match),
    searchableText: `${teamSearchText(match.team1)} ${teamSearchText(match.team2)} ${match.roundName ?? ''} ${match.courtName ?? ''}`.toLowerCase(),
  }
}

interface ParsedRoundMeta {
  rank: number
  shortName: string
  isGroupRound: boolean
  isQualificationRound: boolean
}

function parseRoundMeta(rawRoundName: string): ParsedRoundMeta {
  const name = rawRoundName.trim()
  const lower = name.toLowerCase()
  const isQual = /\bqual/i.test(lower) || /^q\d+\b/i.test(lower)

  if (/\b(group|pool|stage)\b/i.test(lower)) {
    const groupMatch = /\bgroup\s+([a-z0-9]+)/i.exec(name)
    const shortName = groupMatch ? `Group ${groupMatch[1].toUpperCase()}` : name || 'Group'
    const letterCode = groupMatch ? groupMatch[1].toUpperCase().charCodeAt(0) : 0
    return { rank: 5 + (letterCode % 26) * 0.01, shortName, isGroupRound: true, isQualificationRound: isQual }
  }

  // Matches "Round of 128", "Round of 64", "Qualification round of 32", "R32", etc.
  const roundOfMatch = /(?:round\s+of\s+|\br)(\d+)\b/i.exec(lower)
  if (roundOfMatch) {
    const size = Number(roundOfMatch[1])
    if (size >= 2) {
      // Larger bracket size = earlier round (lower rank)
      const rank = Math.max(10, 60 - Math.round(Math.log2(size) * 8))
      return {
        rank: isQual ? rank - 50 : rank,
        shortName: isQual ? `Q-R${size}` : `R${size}`,
        isGroupRound: false,
        isQualificationRound: isQual,
      }
    }
  }

  if (/\bquarter/i.test(lower) || /\bqf\b/i.test(lower)) {
    return { rank: isQual ? -8 : 50, shortName: isQual ? 'Q-QF' : 'QF', isGroupRound: false, isQualificationRound: isQual }
  }
  if (/\bsemi/i.test(lower) || /\bsf\b/i.test(lower)) {
    return { rank: isQual ? -4 : 60, shortName: isQual ? 'Q-SF' : 'SF', isGroupRound: false, isQualificationRound: isQual }
  }
  if (/\b(3rd|third|bronze)\b/i.test(lower)) {
    return { rank: 65, shortName: '3rd', isGroupRound: false, isQualificationRound: false }
  }
  if (/\bfinal/i.test(lower) || lower === 'f') {
    return { rank: isQual ? -1 : 70, shortName: isQual ? 'Q-Final' : 'Final', isGroupRound: false, isQualificationRound: isQual }
  }

  // Round 1 / Round 2 / Q1 / Q2
  const numberedRound = /(?:round|q)\s*(\d+)/i.exec(lower)
  if (numberedRound) {
    const num = Number(numberedRound[1])
    return {
      rank: (isQual ? -30 : 15) + num * 5,
      shortName: isQual ? `Q${num}` : `R${num}`,
      isGroupRound: false,
      isQualificationRound: isQual,
    }
  }

  return {
    rank: isQual ? -20 : 25,
    shortName: name.length > 14 ? `${name.slice(0, 12)}…` : name || 'Round',
    isGroupRound: false,
    isQualificationRound: isQual,
  }
}

function inferRoundNameFromMatchCount(matchCount: number, isQualification: boolean, colIndex: number): string {
  if (isQualification) {
    if (matchCount === 1) return 'Qual. Final'
    return `Qual. R${matchCount * 2}`
  }
  switch (matchCount) {
    case 1:
      return 'Final'
    case 2:
      return 'Semi-finals'
    case 4:
      return 'Quarter-finals'
    case 8:
      return 'Round of 16'
    case 16:
      return 'Round of 32'
    case 32:
      return 'Round of 64'
    case 64:
      return 'Round of 128'
    default:
      return `Round ${colIndex + 1}`
  }
}

const EVENT_PRIORITY: Record<string, number> = {
  MS: 1,
  WS: 2,
  MD: 3,
  WD: 4,
  XD: 5,
}

function extractNumericSuffix(value: string | null | undefined): number {
  if (!value) {
    return Number.MAX_SAFE_INTEGER
  }
  const match = /(\d+)(?!.*\d)/.exec(value)
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER
}

function compareMatchesFallback(a: DrawMatchNode, b: DrawMatchNode): number {
  const numA = extractNumericSuffix(a.match.matchTypeNo ?? a.match.code)
  const numB = extractNumericSuffix(b.match.matchTypeNo ?? b.match.code)
  if (numA !== numB) {
    return numA - numB
  }
  return a.match.id - b.match.id
}

function nodeHasTeamSignature(node: DrawMatchNode, signature: string): boolean {
  if (!signature) {
    return false
  }
  return node.team1Signature === signature || node.team2Signature === signature
}

function nodeWinnerSignature(node: DrawMatchNode): string {
  if (node.match.winner === 1) return node.team1Signature
  if (node.match.winner === 2) return node.team2Signature
  return ''
}

/**
 * Aligns earlier rounds to match the top/bottom feeder structure of later rounds so
 * winners flow straight across the knockout bracket from left to right.
 */
function alignKnockoutRounds(rounds: DrawRound[]): DrawRound[] {
  if (rounds.length <= 1) {
    return rounds
  }

  // Clone and sort every round deterministically first
  const ordered = rounds.map((round) => ({
    ...round,
    matches: [...round.matches].sort(compareMatchesFallback),
    connectsToNext: false,
  }))

  // Walk backwards from the latest round to align feeder matches with each next-round match's team1 / team2
  for (let r = ordered.length - 1; r >= 1; r--) {
    const nextRound = ordered[r]!
    const prevRound = ordered[r - 1]!
    if (nextRound.isGroupRound || prevRound.isGroupRound) {
      continue
    }

    const remaining = [...prevRound.matches]
    const aligned: Array<DrawMatchNode | null> = new Array(nextRound.matches.length * 2).fill(null)

    const takeMatchingFeeder = (targetSignature: string): DrawMatchNode | null => {
      if (!targetSignature) {
        return null
      }
      // Prefer a feeder whose recorded winner matches targetSignature
      let idx = remaining.findIndex((candidate) => nodeWinnerSignature(candidate) === targetSignature)
      if (idx === -1) {
        idx = remaining.findIndex((candidate) => nodeHasTeamSignature(candidate, targetSignature))
      }
      if (idx === -1) {
        return null
      }
      return remaining.splice(idx, 1)[0] ?? null
    }

    let linkedCount = 0
    for (let i = 0; i < nextRound.matches.length; i++) {
      const nextMatch = nextRound.matches[i]!
      const topFeeder = takeMatchingFeeder(nextMatch.team1Signature)
      const bottomFeeder = takeMatchingFeeder(nextMatch.team2Signature)
      if (topFeeder) {
        aligned[i * 2] = topFeeder
        linkedCount++
      }
      if (bottomFeeder) {
        aligned[i * 2 + 1] = bottomFeeder
        linkedCount++
      }
    }

    // Fill any unlinked slots in deterministic order with remaining matches
    const filled: DrawMatchNode[] = []
    for (const slot of aligned) {
      if (slot) {
        filled.push(slot)
      } else if (remaining.length > 0) {
        filled.push(remaining.shift()!)
      }
    }
    while (remaining.length > 0) {
      filled.push(remaining.shift()!)
    }

    prevRound.matches = filled
    // Mark as clean 2:1 bracket pairing when prevRound has exactly 2x nextRound matches (and at least 1 feeder linked or power-of-2 progression)
    const isExactHalving =
      nextRound.matches.length > 0 && prevRound.matches.length === nextRound.matches.length * 2
    prevRound.connectsToNext = isExactHalving && (linkedCount > 0 || prevRound.matches.length <= 32)
  }

  return ordered
}

function buildShortEventTabLabel(
  eventName: string,
  drawName: string,
  isQualification: boolean,
  locale: AppLocale = 'en',
): string {
  return translateDrawTabLabel(locale, eventName, drawName, isQualification)
}

function buildFriendlyDrawName(
  eventName: string,
  drawName: string,
  isQualification: boolean,
  locale: AppLocale = 'en',
): string {
  return translateDrawEventName(locale, eventName, drawName, isQualification)
}

function computeEventStatsAndChampion(
  rounds: DrawRound[],
  isQualification: boolean,
  isGroupStage: boolean,
): {
  totalMatches: number
  completedMatches: number
  liveMatches: number
  champion: TournamentDrawEvent['champion']
} {
  let totalMatches = 0
  let completedMatches = 0
  let liveMatches = 0
  for (const round of rounds) {
    for (const node of round.matches) {
      if (node.isBye) {
        continue
      }
      totalMatches++
      if (node.isFinished) completedMatches++
      if (node.isLive) liveMatches++
    }
  }

  let champion: TournamentDrawEvent['champion'] = null
  if (!isQualification && !isGroupStage) {
    const finalRound = rounds.find(
      (round) =>
        round.rank === 70 ||
        (/^final$/i.test(round.name.trim()) && round.matches.length === 1),
    )
    const finalNode = finalRound?.matches.length === 1 ? finalRound.matches[0] : null
    if (finalNode && !finalNode.isBye && (finalNode.match.winner === 1 || finalNode.match.winner === 2)) {
      const winnerTeam = finalNode.match.winner === 1 ? finalNode.match.team1 : finalNode.match.team2
      const winnerSeed = finalNode.match.winner === 1 ? finalNode.match.team1seed : finalNode.match.team2seed
      champion = { team: winnerTeam, seed: winnerSeed, finalMatch: finalNode }
    }
  }

  return { totalMatches, completedMatches, liveMatches, champion }
}

function buildEventFromPublishedDraw(
  draw: PublishedDrawPayload,
  hasQualForDiscipline: boolean,
  tournamentCode: string,
  sourceTimeZone: string,
  localTimeZone: string,
  locale: AppLocale = 'en',
): TournamentDrawEvent | null {
  const context = {
    tournamentCode,
    tournamentName: '',
    eventName: draw.eventName,
    drawName: draw.text,
    drawCode: draw.drawId,
  }

  const flatList = Array.isArray(draw.data.matches) ? draw.data.matches : []
  const byCode = new Map<string, Partial<DayMatch>>()
  for (const item of flatList) {
    if (item && item.code != null && String(item.code).trim() !== '') {
      byCode.set(String(item.code).trim(), item)
    }
  }

  const columns = new Map<number, Map<number, DayMatch>>()
  if (isPlainRecord(draw.data.results)) {
    for (const [cellKey, cell] of Object.entries(draw.data.results)) {
      const coord = GRID_CELL_KEY_PATTERN.exec(cellKey)
      if (!coord || !isPlainRecord(cell) || !isPlainRecord(cell.match)) {
        continue
      }
      const col = Number(coord[1])
      const row = Number(coord[2])
      if (!Number.isFinite(col) || !Number.isFinite(row)) {
        continue
      }
      const gridMatch = cell.match as Partial<DayMatch>
      const codeKey = gridMatch.code != null ? String(gridMatch.code).trim() : ''
      const flatMatch = codeKey ? byCode.get(codeKey) : undefined
      const normalized = normalizeDrawMatch(mergeRawMatch(gridMatch, flatMatch), context)

      let rowMap = columns.get(col)
      if (!rowMap) {
        rowMap = new Map()
        columns.set(col, rowMap)
      }
      rowMap.set(row, normalized)
    }
  }

  const key = `${draw.eventName}::${draw.isQualification ? 'Q' : 'M'}::${draw.drawId}::${draw.text.toLowerCase()}`

  // If the draw payload is a non-grid draw (e.g. Group stage / Round Robin), build from `matches[]`.
  if (columns.size === 0) {
    if (flatList.length === 0) {
      return null
    }
    const normalizedFlat = flatList
      .filter((item): item is Partial<DayMatch> => Boolean(item) && typeof item === 'object')
      .map((item) => normalizeDrawMatch(item, context))
    const fallbackEvents = buildTournamentDraws(normalizedFlat, tournamentCode, sourceTimeZone, locale)
    return fallbackEvents[0] ?? null
  }

  const sortedColIndices = Array.from(columns.keys()).sort((a, b) => a - b)
  const firstCol = sortedColIndices[0]!
  const col1Map = columns.get(firstCol + 1)

  const rounds: DrawRound[] = []

  for (let i = 0; i < sortedColIndices.length; i++) {
    const colIndex = sortedColIndices[i]!
    const rowMap = columns.get(colIndex)!
    const sortedRows = Array.from(rowMap.keys()).sort((a, b) => a - b)

    let rawRoundName = ''
    for (const row of sortedRows) {
      const candidate = rowMap.get(row)?.roundName?.trim()
      if (candidate) {
        rawRoundName = candidate
        break
      }
    }
    if (!rawRoundName) {
      rawRoundName = inferRoundNameFromMatchCount(sortedRows.length, draw.isQualification, i)
    }
    const meta = parseRoundMeta(rawRoundName)

    const nodes: DrawMatchNode[] = sortedRows.map((row) => {
      const original = rowMap.get(row)!
      let match = original
      let isBye = false

      if (colIndex === firstCol) {
        const explicitBye1 = isExplicitByeTeam(match.team1)
        const explicitBye2 = isExplicitByeTeam(match.team2)
        const has1 = hasRealParticipant(match.team1)
        const has2 = hasRealParticipant(match.team2)

        if (explicitBye1 || explicitBye2) {
          isBye = true
        } else if (
          has1 !== has2 &&
          !isMatchLive(match) &&
          !(Array.isArray(match.score) && match.score.length > 0)
        ) {
          const filledSide = has1 ? 1 : 2
          const filledSig = teamSignature(filledSide === 1 ? match.team1 : match.team2)
          const nextMatch = col1Map?.get(Math.floor(row / 2))
          const advancedAlready =
            Boolean(filledSig && nextMatch) &&
            (teamSignature(nextMatch?.team1) === filledSig || teamSignature(nextMatch?.team2) === filledSig)

          // A first-round cell with one participant and an empty opponent is a Bye when:
          // - the player has already been placed into column 1, OR
          // - BWF marked that side as winner with no score, OR
          // - there is no qualification draw feeding into this draw (so the empty slot is not a Qualifier).
          if (
            advancedAlready ||
            match.winner === filledSide ||
            draw.isQualification ||
            !hasQualForDiscipline
          ) {
            isBye = true
            match =
              filledSide === 1
                ? { ...match, team2: { ...match.team2, teamName: 'Bye' } }
                : { ...match, team1: { ...match.team1, teamName: 'Bye' } }
          } else {
            // Main draw slot awaiting a Qualifier from the qualification draw
            match =
              filledSide === 1
                ? { ...match, team2: { ...match.team2, teamName: 'Qualifier' } }
                : { ...match, team1: { ...match.team1, teamName: 'Qualifier' } }
          }
        }
      }

      return buildDrawMatchNode(match, tournamentCode, sourceTimeZone, localTimeZone, {
        uniqueSlotKey: `d${draw.drawId}:c${colIndex}-r${row}`,
        isBye,
        locale,
      })
    })

    rounds.push({
      id: `${key}::col-${colIndex}`.replace(/[^a-z0-9_-]/gi, '-'),
      name: translateRoundName(locale, rawRoundName, false) || rawRoundName,
      shortName: translateRoundName(locale, rawRoundName, true) || meta.shortName,
      rank: meta.rank,
      isGroupRound: meta.isGroupRound,
      matches: nodes,
      connectsToNext: false,
    })
  }

  // Exact official BWF grid geometry: column c connects 2-to-1 into column c+1 whenever
  // column c has exactly 2x the match slots of column c+1.
  for (let i = 0; i < rounds.length - 1; i++) {
    const current = rounds[i]!
    const next = rounds[i + 1]!
    if (!current.isGroupRound && !next.isGroupRound) {
      current.connectsToNext =
        next.matches.length > 0 && current.matches.length === next.matches.length * 2
    }
  }

  const isGroupStage = rounds.every((round) => round.isGroupRound)
  const { totalMatches, completedMatches, liveMatches, champion } = computeEventStatsAndChampion(
    rounds,
    draw.isQualification,
    isGroupStage,
  )

  return {
    id: key.replace(/[^a-z0-9_-]/gi, '-'),
    key,
    drawName: buildFriendlyDrawName(draw.eventName, draw.text, draw.isQualification, locale),
    shortLabel: buildShortEventTabLabel(draw.eventName, draw.text, draw.isQualification, locale),
    eventName: draw.eventName,
    isQualification: draw.isQualification,
    isGroupStage,
    rounds,
    totalMatches,
    completedMatches,
    liveMatches,
    champion,
  }
}

function sortDrawEvents(events: TournamentDrawEvent[]): TournamentDrawEvent[] {
  return events.sort((a, b) => {
    if (a.isQualification !== b.isQualification) {
      return a.isQualification ? 1 : -1
    }
    const prioA = EVENT_PRIORITY[a.eventName] ?? 99
    const prioB = EVENT_PRIORITY[b.eventName] ?? 99
    if (prioA !== prioB) {
      return prioA - prioB
    }
    return a.drawName.localeCompare(b.drawName)
  })
}

/**
 * Builds `TournamentDrawEvent[]` from a `TournamentDrawFetchResult`, preferring BWF's official
 * published bracket grid (`source === 'official-draws'`) and falling back to daily match
 * reconstruction (`source === 'day-matches'`).
 */
export function buildTournamentDrawsFromResult(
  drawResult: TournamentDrawFetchResult | null,
  tournamentCode: string,
  sourceTimeZone: string,
  locale: AppLocale = 'en',
): TournamentDrawEvent[] {
  if (!drawResult) {
    return []
  }
  if (drawResult.source === 'official-draws' && drawResult.publishedDraws.length > 0) {
    const localTimeZone = getBrowserTimeZone()
    const qualDisciplines = new Set(
      drawResult.publishedDraws
        .filter((draw) => draw.isQualification && draw.eventName)
        .map((draw) => draw.eventName.toUpperCase()),
    )

    const events: TournamentDrawEvent[] = []
    for (const draw of drawResult.publishedDraws) {
      const built = buildEventFromPublishedDraw(
        draw,
        qualDisciplines.has(draw.eventName.toUpperCase()),
        tournamentCode,
        sourceTimeZone,
        localTimeZone,
        locale,
      )
      if (built) {
        events.push(built)
      }
    }
    if (events.length > 0) {
      return sortDrawEvents(events)
    }
  }

  return buildTournamentDraws(drawResult.matches, tournamentCode, sourceTimeZone, locale)
}

/**
 * Groups tournament matches into per-event draws (`MS`, `WS`, `MD`, `WD`, `XD`, plus
 * Qualification draws if present), sorted into progression rounds and bracket-aligned.
 */
export function buildTournamentDraws(
  matches: DayMatch[],
  tournamentCode: string,
  sourceTimeZone: string,
  locale: AppLocale = 'en',
): TournamentDrawEvent[] {
  const localTimeZone = getBrowserTimeZone()
  const eventBuckets = new Map<
    string,
    {
      eventName: string
      drawName: string
      isQualification: boolean
      roundMap: Map<string, { name: string; meta: ParsedRoundMeta; matches: DrawMatchNode[] }>
    }
  >()

  let slotCounter = 0
  for (const match of matches) {
    const eventName = (match.eventName || '').trim().toUpperCase() || 'OTHER'
    const rawDrawName = (match.drawName || eventName).trim()
    const rawRoundName = (match.roundName || 'Matches').trim()
    const roundMeta = parseRoundMeta(rawRoundName)
    const isQualification = /\bqual/i.test(rawDrawName) || roundMeta.isQualificationRound
    const bucketKey = `${eventName}::${isQualification ? 'Q' : 'M'}::${rawDrawName.toLowerCase()}`

    let bucket = eventBuckets.get(bucketKey)
    if (!bucket) {
      bucket = {
        eventName,
        drawName: rawDrawName,
        isQualification,
        roundMap: new Map(),
      }
      eventBuckets.set(bucketKey, bucket)
    }

    const roundKey = rawRoundName.toLowerCase()
    let roundEntry = bucket.roundMap.get(roundKey)
    if (!roundEntry) {
      roundEntry = { name: rawRoundName, meta: roundMeta, matches: [] }
      bucket.roundMap.set(roundKey, roundEntry)
    }

    roundEntry.matches.push(
      buildDrawMatchNode(match, tournamentCode, sourceTimeZone, localTimeZone, {
        uniqueSlotKey: `m${slotCounter++}`,
        locale,
      }),
    )
  }

  const events: TournamentDrawEvent[] = []

  for (const [key, bucket] of eventBuckets.entries()) {
    const rawRounds: DrawRound[] = Array.from(bucket.roundMap.entries())
      .map(([roundKey, entry]) => ({
        id: `${key}::${roundKey}`.replace(/[^a-z0-9_-]/gi, '-'),
        name: translateRoundName(locale, entry.name, false) || entry.name,
        shortName: translateRoundName(locale, entry.name, true) || entry.meta.shortName,
        rank: entry.meta.rank,
        isGroupRound: entry.meta.isGroupRound,
        matches: entry.matches,
        connectsToNext: false,
      }))
      .sort((a, b) => {
        if (a.rank !== b.rank) {
          return a.rank - b.rank
        }
        // Fallback: more matches = earlier round
        if (a.matches.length !== b.matches.length) {
          return b.matches.length - a.matches.length
        }
        return a.name.localeCompare(b.name)
      })

    const isGroupStage = rawRounds.every((r) => r.isGroupRound)
    const rounds = isGroupStage ? rawRounds : alignKnockoutRounds(rawRounds)
    const { totalMatches, completedMatches, liveMatches, champion } = computeEventStatsAndChampion(
      rounds,
      bucket.isQualification,
      isGroupStage,
    )

    events.push({
      id: key.replace(/[^a-z0-9_-]/gi, '-'),
      key,
      drawName: buildFriendlyDrawName(bucket.eventName, bucket.drawName, bucket.isQualification, locale),
      shortLabel: buildShortEventTabLabel(bucket.eventName, bucket.drawName, bucket.isQualification, locale),
      eventName: bucket.eventName,
      isQualification: bucket.isQualification,
      isGroupStage,
      rounds,
      totalMatches,
      completedMatches,
      liveMatches,
      champion,
    })
  }

  return sortDrawEvents(events)
}

/** Returns true when `node` matches both the active country filter and search query. */
export function drawMatchMatchesFilters(
  node: DrawMatchNode,
  selectedCountry: string,
  searchQuery: string,
): boolean {
  if (selectedCountry && !matchHasCountry(node.countryCodes, selectedCountry)) {
    return false
  }
  const normalizedQuery = searchQuery.trim().toLowerCase()
  if (normalizedQuery && !node.searchableText.includes(normalizedQuery)) {
    return false
  }
  return true
}

export type DrawHalfFilter = 'all' | 'top' | 'bottom'

/**
 * Slices knockout bracket rounds to show only the top half or bottom half of the draw,
 * preserving the Final (1-match) column at the end and recomputing 2-to-1 connector eligibility.
 */
export function sliceDrawRoundsByHalf(rounds: DrawRound[], half: DrawHalfFilter): DrawRound[] {
  if (half === 'all') {
    return rounds
  }

  const sliced = rounds
    .map((round) => {
      if (round.matches.length < 2) {
        return { ...round, connectsToNext: false }
      }
      const splitIndex = Math.ceil(round.matches.length / 2)
      const matches =
        half === 'top' ? round.matches.slice(0, splitIndex) : round.matches.slice(splitIndex)
      return {
        ...round,
        matches,
        connectsToNext: round.connectsToNext,
      }
    })
    .filter((round) => round.matches.length > 0)

  for (let i = 0; i < sliced.length; i++) {
    const current = sliced[i]!
    const next = sliced[i + 1]
    if (!next) {
      current.connectsToNext = false
      continue
    }
    current.connectsToNext =
      current.connectsToNext &&
      current.matches.length >= 2 &&
      next.matches.length > 0 &&
      current.matches.length === next.matches.length * 2
  }

  return sliced
}
