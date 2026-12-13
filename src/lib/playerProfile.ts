import { bwfFetch, EXTRANET_BASE, withBwfHeaders } from './bwf'
import type { BwfPlayer } from './bwf'
import { toSafeHttpsUrl } from './schedule'

export interface PlayerRankingEventOption {
  id: string | number
  name?: string | null
  partner_id?: number | string | null
}

export interface PlayerProfileData {
  playerId: string
  eventLabel: string | null
  currentRank: number | null
  highestRank: number | null
  highestRankDate: string | null
  age: number | null
  hand: 'Right' | 'Left' | null
  heightCm: number | null
  residence: string | null
  placeOfBirth: string | null
  prizeMoney: string | null
  loadFailed?: boolean
}

const EVENT_PREFIX_BY_CODE: Record<string, string> = {
  MS: '6',
  WS: '7',
  MD: '8',
  WD: '9',
  XD: '10',
}

const SAFE_PLAYER_ID_PATTERN = /^[a-zA-Z0-9_-]{1,40}$/
const SAFE_SLUG_PATTERN = /^[a-zA-Z0-9-]{1,120}$/
const REQUEST_TIMEOUT_MS = 8_000

const profileCache = new Map<string, PlayerProfileData>()
const inFlightRequests = new Map<string, Promise<PlayerProfileData>>()

/**
 * Builds a validated HTTPS URL to a player's official BWF profile page.
 */
export function getPlayerProfileUrl(player: BwfPlayer): string | null {
  const id = player.id?.trim() ?? ''
  if (!SAFE_PLAYER_ID_PATTERN.test(id)) {
    return null
  }
  const slug = player.slug?.trim() ?? ''
  const rawUrl = SAFE_SLUG_PATTERN.test(slug)
    ? `https://bwfbadminton.com/player/${encodeURIComponent(id)}/${encodeURIComponent(slug)}/`
    : `https://bwfbadminton.com/player/${encodeURIComponent(id)}/`
  return toSafeHttpsUrl(rawUrl)
}

export function getPlayerProfileCacheKey(
  playerId: string,
  eventName?: string,
  partnerId?: string | null,
): string {
  const normalizedId = playerId.trim()
  const normalizedEvent = (eventName ?? '').trim().toUpperCase()
  const normalizedPartner = (partnerId ?? '').trim()
  return `${normalizedId}|${normalizedEvent}|${normalizedPartner}`
}

export function getCachedPlayerProfile(
  playerId: string,
  eventName?: string,
  partnerId?: string | null,
): PlayerProfileData | null {
  return profileCache.get(getPlayerProfileCacheKey(playerId, eventName, partnerId)) ?? null
}

function emptyPlayerProfile(playerId: string, loadFailed = false): PlayerProfileData {
  return {
    playerId,
    eventLabel: null,
    currentRank: null,
    highestRank: null,
    highestRankDate: null,
    age: null,
    hand: null,
    heightCm: null,
    residence: null,
    placeOfBirth: null,
    prizeMoney: null,
    loadFailed,
  }
}

function normalizeText(value: unknown, maxLength = 80): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  if (!trimmed) {
    return null
  }
  return trimmed.slice(0, maxLength)
}

function parsePositiveInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.round(value)
  }
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value.trim())
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.round(parsed)
    }
  }
  return null
}

function formatHand(raw: unknown): 'Right' | 'Left' | null {
  if (typeof raw !== 'string') {
    return null
  }
  const code = raw.trim().toUpperCase()
  if (code === 'R') {
    return 'Right'
  }
  if (code === 'L') {
    return 'Left'
  }
  return null
}

function formatPlace(raw: string | null): string | null {
  if (!raw) {
    return null
  }
  // BWF bio strings are often uppercase like "THAILAND" or lowercase like "rayong thailand".
  if (raw === raw.toUpperCase() || raw === raw.toLowerCase()) {
    return raw
      .toLowerCase()
      .replace(/\b[a-z]/g, (ch) => ch.toUpperCase())
  }
  return raw
}

function normalizeRankingEventId(raw: unknown): string {
  if (typeof raw === 'string') {
    return raw.trim()
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return String(raw)
  }
  return ''
}

function pickBestRankingEvent(
  events: PlayerRankingEventOption[],
  eventName?: string,
  partnerId?: string | null,
): PlayerRankingEventOption | null {
  const validEvents = events.filter(
    (ev): ev is PlayerRankingEventOption =>
      Boolean(ev && typeof ev === 'object' && normalizeRankingEventId(ev.id) !== ''),
  )
  if (validEvents.length === 0) {
    return null
  }
  const normalizedEvent = (eventName ?? '').trim().toUpperCase()
  const prefix = EVENT_PREFIX_BY_CODE[normalizedEvent]
  const partner = partnerId?.trim() ?? ''

  if (prefix && partner) {
    const exactPair = validEvents.find(
      (ev) =>
        normalizeRankingEventId(ev.id).startsWith(`${prefix}-`) &&
        String(ev.partner_id ?? '').trim() === partner,
    )
    if (exactPair) {
      return exactPair
    }
  }
  if (prefix) {
    const disciplineMatch = validEvents.find((ev) =>
      normalizeRankingEventId(ev.id).startsWith(`${prefix}-`),
    )
    if (disciplineMatch) {
      return disciplineMatch
    }
  }
  return validEvents[0]
}

interface FetchJsonResult<T> {
  ok: boolean
  data: T | null
}

async function fetchJsonSafely<T>(url: string): Promise<FetchJsonResult<T>> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timeoutId =
    controller !== null && typeof globalThis.setTimeout === 'function'
      ? globalThis.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
      : null

  try {
    const init = withBwfHeaders(controller ? { signal: controller.signal } : undefined)
    const res = await bwfFetch(url, init)
    if (!res.ok) {
      return { ok: false, data: null }
    }
    const data = (await res.json()) as T
    return { ok: true, data }
  } catch {
    return { ok: false, data: null }
  } finally {
    if (timeoutId !== null) {
      globalThis.clearTimeout(timeoutId)
    }
  }
}

interface BioApiResponse {
  height?: string | number | null
  age?: number | string | null
  hand?: string | null
  current_residence?: string | null
  prize_money?: string | null
  qa?: {
    place_of_birth?: string | null
  } | null
}

interface RankingEventsApiResponse {
  results?: Record<string, PlayerRankingEventOption> | PlayerRankingEventOption[] | null
}

interface RankingCurrentApiResponse {
  results?: number | string | null
}

interface RankingHighestApiResponse {
  results?: {
    rank?: number | string | null
    date?: string | null
  } | null
}

/**
 * Fetches and caches public player bio and ranking summary from the BWF extranet API.
 */
export async function fetchPlayerProfile(
  player: BwfPlayer,
  eventName?: string,
  partnerId?: string | null,
  options?: { forceRefresh?: boolean },
): Promise<PlayerProfileData> {
  const playerId = player.id?.trim() ?? ''
  if (!SAFE_PLAYER_ID_PATTERN.test(playerId)) {
    return emptyPlayerProfile(playerId, false)
  }

  const key = getPlayerProfileCacheKey(playerId, eventName, partnerId)
  if (options?.forceRefresh) {
    profileCache.delete(key)
  } else {
    const cached = profileCache.get(key)
    if (cached) {
      return cached
    }
    const existingPromise = inFlightRequests.get(key)
    if (existingPromise) {
      return existingPromise
    }
  }

  const loadPromise = (async (): Promise<PlayerProfileData> => {
    try {
      const encodedId = encodeURIComponent(playerId)
      const [bioRes, rankingEventsRes] = await Promise.all([
        fetchJsonSafely<BioApiResponse>(`${EXTRANET_BASE}/api/vue-player-bio?playerId=${encodedId}`),
        fetchJsonSafely<RankingEventsApiResponse>(
          `${EXTRANET_BASE}/api/vue-player-ranking-events?playerId=${encodedId}`,
        ),
      ])

      const bio = bioRes.data
      const rawResults = rankingEventsRes.data?.results
      const eventOptions: PlayerRankingEventOption[] = Array.isArray(rawResults)
        ? rawResults
        : rawResults && typeof rawResults === 'object'
          ? Object.values(rawResults)
          : []
      const chosenEvent = pickBestRankingEvent(eventOptions, eventName, partnerId)
      const chosenEventId = chosenEvent ? normalizeRankingEventId(chosenEvent.id) : ''

      let currentRank: number | null = null
      let highestRank: number | null = null
      let highestRankDate: string | null = null

      if (chosenEventId) {
        const encodedEvent = encodeURIComponent(chosenEventId)
        const [currentRes, highestRes] = await Promise.all([
          fetchJsonSafely<RankingCurrentApiResponse>(
            `${EXTRANET_BASE}/api/vue-player-ranking-current?playerId=${encodedId}&rankingEvent=${encodedEvent}`,
          ),
          fetchJsonSafely<RankingHighestApiResponse>(
            `${EXTRANET_BASE}/api/vue-player-ranking-highest?playerId=${encodedId}&rankingEvent=${encodedEvent}`,
          ),
        ])
        currentRank = parsePositiveInt(currentRes.data?.results)
        highestRank = parsePositiveInt(highestRes.data?.results?.rank)
        highestRankDate = normalizeText(highestRes.data?.results?.date, 20)
      }

      const rawPrize = normalizeText(bio?.prize_money, 30)
      const prizeMoney = rawPrize && rawPrize !== '0' ? rawPrize : null
      const allInitialRequestsFailed = !bioRes.ok && !rankingEventsRes.ok

      const profile: PlayerProfileData = {
        playerId,
        eventLabel: normalizeText(chosenEvent?.name, 80),
        currentRank,
        highestRank,
        highestRankDate,
        age: parsePositiveInt(bio?.age),
        hand: formatHand(bio?.hand),
        heightCm: parsePositiveInt(bio?.height),
        residence: formatPlace(normalizeText(bio?.current_residence, 60)),
        placeOfBirth: formatPlace(normalizeText(bio?.qa?.place_of_birth, 60)),
        prizeMoney,
        loadFailed: allInitialRequestsFailed,
      }

      // Only cache profiles where at least one endpoint responded cleanly so transient
      // network/timeout failures can be retried on the next open or Retry click.
      if (!allInitialRequestsFailed) {
        profileCache.set(key, profile)
      }
      return profile
    } catch {
      return emptyPlayerProfile(playerId, true)
    }
  })()

  inFlightRequests.set(key, loadPromise)
  try {
    return await loadPromise
  } finally {
    if (inFlightRequests.get(key) === loadPromise) {
      inFlightRequests.delete(key)
    }
  }
}
