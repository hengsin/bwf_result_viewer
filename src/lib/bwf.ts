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

/**
 * Fetches a BWF Extranet JSON endpoint. In the Capacitor shell this prefers the WebView's own
 * network stack (when available) over `CapacitorHttp`, because the native proxy's GET requests
 * are sent through Android's `HttpURLConnection`, which Cloudflare can reject with HTTP 403.
 * The Extranet API reflects any `Origin`, so the WebView fetch is not blocked by CORS.
 */
export function bwfFetch(input: string, init?: RequestInit): Promise<Response> {
  const webViewFetch = getWebViewFetch()
  return webViewFetch ? webViewFetch(input, init) : fetch(input, init)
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

export async function fetchDayMatches(tournamentCode: string, date: string): Promise<DayMatch[]> {
  const params = new URLSearchParams({
    tournamentCode,
    date,
    order: '2',
    court: '0',
  })
  const res = await bwfFetch(
    `${EXTRANET_BASE}/api/tournaments/day-matches?${params.toString()}`,
    withBwfHeaders({ headers: { accept: 'application/json' } }),
  )
  if (!res.ok) {
    throw new Error(`BWF day matches request failed with status ${res.status}`)
  }
  const data = (await res.json()) as DayMatch[]
  return data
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
export function validateBwfUrl(rawUrl: string): BwfUrlValidationResult {
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return {
      valid: false,
      error: 'Please enter a BWF match schedule page URL ending with a date in YYYY-MM-DD format.',
    }
  }
  const schemeMatch = EXPLICIT_SCHEME_PATTERN.exec(trimmed)
  if (schemeMatch && !/^https?$/i.test(schemeMatch[1])) {
    return {
      valid: false,
      error: 'Please enter an HTTP or HTTPS URL ending with a YYYY-MM-DD date.',
    }
  }
  const parsed = parseHttpUrl(trimmed)
  if (!parsed) {
    return {
      valid: false,
      error: 'Please enter a valid URL ending with a YYYY-MM-DD date (for example .../results/2026-11-25).',
    }
  }
  const match = TRAILING_ISO_DATE_PATTERN.exec(trimmed)
  if (!match) {
    return {
      valid: false,
      error: 'The input URL must end with a date in YYYY-MM-DD format (for example .../results/2026-11-25), or pick a day below.',
    }
  }
  const date = match[1]
  if (!isValidIsoDate(date)) {
    return {
      valid: false,
      error: `The trailing date "${date}" is not a valid calendar date (YYYY-MM-DD).`,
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
