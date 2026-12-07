const formatterCache = new Map<string, Intl.DateTimeFormat>()

interface ZonedDateParts {
  year: number
  month: number // 1-12
  day: number
  hour: number
  minute: number
  second: number
}

function formatterFor(
  timeZone: string,
  options: Intl.DateTimeFormatOptions,
  locale = 'en-US',
): Intl.DateTimeFormat {
  const resolvedTimeZone = normalizeTimeZone(timeZone) ?? timeZone
  const key = `${locale}|${resolvedTimeZone}|${JSON.stringify(options)}`
  const cached = formatterCache.get(key)
  if (cached) {
    return cached
  }
  const formatter = new Intl.DateTimeFormat(locale, { timeZone: resolvedTimeZone, ...options })
  formatterCache.set(key, formatter)
  return formatter
}

const FIXED_OFFSET_TZ_PATTERN = /^(?:(?:UTC|GMT)\s*)?([+-])\s*(\d{1,2})(?::?(\d{2}))?$/i
const ZERO_OFFSET_TZ_PATTERN = /^(?:UTC|GMT)$/i

/**
 * Normalizes a timezone identifier into a value accepted by `Intl.DateTimeFormat`.
 * Supports IANA names (e.g. `Africa/Algiers`), ISO offsets (`+01:00`), and common
 * human-entered fixed offsets (`GMT+1`, `UTC+01:00`, `GMT-5`, `UTC+5:30`, `+1`).
 */
export function normalizeTimeZone(timeZone: string): string | null {
  const trimmed = timeZone.trim()
  if (!trimmed) {
    return null
  }

  let candidate = trimmed
  if (ZERO_OFFSET_TZ_PATTERN.test(trimmed)) {
    candidate = 'UTC'
  } else {
    const offsetMatch = FIXED_OFFSET_TZ_PATTERN.exec(trimmed)
    if (offsetMatch) {
      const sign = offsetMatch[1]
      const hours = Number(offsetMatch[2])
      const minutes = offsetMatch[3] ? Number(offsetMatch[3]) : 0
      const signedMinutes = (sign === '-' ? -1 : 1) * (hours * 60 + minutes)
      if (minutes >= 60 || signedMinutes < -12 * 60 || signedMinutes > 14 * 60) {
        return null
      }
      candidate =
        signedMinutes === 0
          ? 'UTC'
          : `${sign}${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
    }
  }

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate })
    return candidate
  } catch {
    return null
  }
}

export function isValidTimeZone(timeZone: string): boolean {
  return normalizeTimeZone(timeZone) !== null
}

export function getBrowserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

function getZonedParts(instant: Date, timeZone: string): ZonedDateParts {
  const formatter = formatterFor(timeZone, {
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  const parts = formatter.formatToParts(instant)
  const read = (type: string): number => {
    const part = parts.find((p) => p.type === type)
    const value = Number(part?.value ?? 0)
    return Number.isNaN(value) ? 0 : value
  }
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour'),
    minute: read('minute'),
    second: read('second'),
  }
}

/** Offset of `timeZone` at the given instant, in milliseconds east of UTC. */
export function getTimeZoneOffsetMs(timeZone: string, instant: Date): number {
  const parts = getZonedParts(instant, timeZone)
  const asUTC = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
  return asUTC - Math.floor(instant.getTime() / 1000) * 1000
}

/**
 * Turns wall-clock components (interpreted in `sourceTimeZone`) into the
 * corresponding point in time. Returns the instant as a Date.
 */
export function sourceWallTimeToInstant(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  sourceTimeZone: string,
): Date {
  const asUTC = Date.UTC(year, month - 1, day, hour, minute, second)
  const firstGuess = asUTC - getTimeZoneOffsetMs(sourceTimeZone, new Date(asUTC))
  const refinedOffsetMs = getTimeZoneOffsetMs(sourceTimeZone, new Date(firstGuess))
  return new Date(asUTC - refinedOffsetMs)
}

export function formatInTimeZone(
  instant: Date,
  timeZone: string,
  options: Intl.DateTimeFormatOptions,
  locale = 'en-US',
): string {
  return formatterFor(timeZone, options, locale).format(instant)
}

/** Formats a time of day (hour + minute) in the given timezone, e.g. "10:00 AM". */
export function formatTimeOfDay(instant: Date, timeZone?: string, locale = 'en-US'): string {
  return formatterFor(
    timeZone ?? getBrowserTimeZone(),
    {
      hour: 'numeric',
      minute: 'numeric',
      hour12: true,
    },
    locale,
  ).format(instant)
}

/** Formats a full date (weekday, long month, day, year) in the given timezone. */
export function formatLongDate(instant: Date, timeZone?: string, locale = 'en-US'): string {
  return formatterFor(
    timeZone ?? getBrowserTimeZone(),
    {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    },
    locale,
  ).format(instant)
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

interface TemporalPlainDateLike {
  readonly year: number
  readonly month: number
  readonly day: number
  readonly dayOfWeek: number
  add(duration: { days: number }): TemporalPlainDateLike
  subtract(duration: { days: number }): TemporalPlainDateLike
  toString(): string
}

interface TemporalDurationLike {
  readonly hours: number
  readonly minutes: number
  round(options: { largestUnit: 'hour' }): TemporalDurationLike
  toString(): string
}

interface TemporalGlobalLike {
  PlainDate?: {
    from(item: string, options?: { overflow?: 'constrain' | 'reject' }): TemporalPlainDateLike
  }
  Duration?: {
    from(item: { minutes: number }): TemporalDurationLike
  }
  Now?: {
    plainDateISO(): TemporalPlainDateLike
  }
}

interface IntlDurationFormatLike {
  format(duration: { hours?: number; minutes?: number }): string
}

interface IntlWithDurationFormat {
  DurationFormat?: new (
    locales?: string | string[],
    options?: { style?: 'long' | 'short' | 'narrow' | 'digital' },
  ) => IntlDurationFormatLike
}

export interface FormattedDuration {
  label: string
  longLabel: string
  iso: string
  totalMinutes: number
}

const durationFormatterCache = new Map<string, IntlDurationFormatLike | null>()

function getDurationFormatter(style: 'narrow' | 'long', locale = 'en-US'): IntlDurationFormatLike | null {
  const key = `${locale}|${style}`
  if (durationFormatterCache.has(key)) {
    return durationFormatterCache.get(key) ?? null
  }
  const DurationFormatCtor = (Intl as IntlWithDurationFormat).DurationFormat
  if (typeof DurationFormatCtor !== 'function') {
    durationFormatterCache.set(key, null)
    return null
  }
  try {
    const formatter = new DurationFormatCtor(locale, { style })
    durationFormatterCache.set(key, formatter)
    return formatter
  } catch {
    durationFormatterCache.set(key, null)
    return null
  }
}

function formatDurationFallback(
  hours: number,
  minutes: number,
  style: 'narrow' | 'long',
  locale = 'en-US',
): string {
  const lower = locale.toLowerCase()
  const parts: string[] = []
  if (lower.startsWith('zh')) {
    if (style === 'narrow') {
      if (hours > 0) parts.push(`${hours}小时`)
      if (minutes > 0) parts.push(`${minutes}分`)
      return parts.join('')
    }
    if (hours > 0) parts.push(`${hours}小时`)
    if (minutes > 0) parts.push(`${minutes}分钟`)
    return parts.join('')
  }
  if (lower.startsWith('ms')) {
    if (style === 'narrow') {
      if (hours > 0) parts.push(`${hours}j`)
      if (minutes > 0) parts.push(`${minutes}m`)
      return parts.join(' ')
    }
    if (hours > 0) parts.push(`${hours} jam`)
    if (minutes > 0) parts.push(`${minutes} minit`)
    return parts.join(', ')
  }
  if (style === 'narrow') {
    if (hours > 0) {
      parts.push(`${hours}h`)
    }
    if (minutes > 0) {
      parts.push(`${minutes}m`)
    }
    return parts.join(' ')
  }
  if (hours > 0) {
    parts.push(`${hours} ${hours === 1 ? 'hour' : 'hours'}`)
  }
  if (minutes > 0) {
    parts.push(`${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`)
  }
  return parts.join(', ')
}

/**
 * Formats a positive duration in minutes into compact (`42m`, `1h 8m`), long (`1 hour, 8 minutes`),
 * and ISO 8601 (`PT1H8M`) strings using `Temporal.Duration` and `Intl.DurationFormat` when available.
 */
export function formatDurationMinutes(
  rawMinutes: number | string | null | undefined,
  locale = 'en-US',
): FormattedDuration | null {
  const numeric =
    typeof rawMinutes === 'number'
      ? rawMinutes
      : typeof rawMinutes === 'string' && /^\d+(?:\.\d+)?$/.test(rawMinutes.trim())
        ? Number(rawMinutes.trim())
        : NaN
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return null
  }
  const totalMinutes = Math.round(numeric)
  if (totalMinutes <= 0) {
    return null
  }

  const temporal = getTemporalApi()
  let hours: number
  let minutes: number
  let iso: string

  if (temporal?.Duration) {
    const balanced = temporal.Duration.from({ minutes: totalMinutes }).round({ largestUnit: 'hour' })
    hours = balanced.hours
    minutes = balanced.minutes
    iso = balanced.toString()
  } else {
    hours = Math.floor(totalMinutes / 60)
    minutes = totalMinutes % 60
    iso = `PT${hours > 0 ? `${hours}H` : ''}${minutes > 0 ? `${minutes}M` : ''}`
  }

  const parts: { hours?: number; minutes?: number } = {}
  if (hours > 0) {
    parts.hours = hours
  }
  if (minutes > 0) {
    parts.minutes = minutes
  }

  const narrowFormatter = getDurationFormatter('narrow', locale)
  const longFormatter = getDurationFormatter('long', locale)
  const label = narrowFormatter ? narrowFormatter.format(parts) : formatDurationFallback(hours, minutes, 'narrow', locale)
  const longLabel = longFormatter ? longFormatter.format(parts) : formatDurationFallback(hours, minutes, 'long', locale)

  return { label, longLabel, iso, totalMinutes }
}

function getTemporalApi(): TemporalGlobalLike | null {
  const candidate = (globalThis as { Temporal?: TemporalGlobalLike }).Temporal
  if (candidate?.PlainDate && candidate?.Now) {
    return candidate
  }
  return null
}

function formatIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`
}

/** Returns true when `value` is a valid calendar date in strict `YYYY-MM-DD` format. */
export function isValidIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) {
    return false
  }
  const temporal = getTemporalApi()
  if (temporal?.PlainDate) {
    try {
      temporal.PlainDate.from(value, { overflow: 'reject' })
      return true
    } catch {
      return false
    }
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false
  }
  const check = new Date(Date.UTC(year, month - 1, day))
  return check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day
}

/** Returns today's calendar date in the viewer's local timezone as `YYYY-MM-DD`. */
export function getTodayIsoDate(): string {
  const temporal = getTemporalApi()
  if (temporal?.Now) {
    return temporal.Now.plainDateISO().toString()
  }
  const now = new Date()
  return formatIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

export interface WeekDayOption {
  isoDate: string
  weekdayShort: string
  weekdayLong: string
  shortDateLabel: string
  isToday: boolean
}

function buildWeekDayOption(
  year: number,
  month: number,
  day: number,
  todayIso: string,
  locale = 'en-US',
): WeekDayOption {
  const isoDate = formatIsoDate(year, month, day)
  const utcCalendarDate = new Date(Date.UTC(year, month - 1, day))
  return {
    isoDate,
    weekdayShort: formatterFor('UTC', { weekday: 'short' }, locale).format(utcCalendarDate),
    weekdayLong: formatterFor('UTC', { weekday: 'long' }, locale).format(utcCalendarDate),
    shortDateLabel: formatterFor('UTC', { month: 'short', day: 'numeric' }, locale).format(utcCalendarDate),
    isToday: isoDate === todayIso,
  }
}

/** Returns the 7 calendar days (Monday to Sunday) of the current week in the viewer's local calendar. */
export function getCurrentWeekDays(locale = 'en-US'): WeekDayOption[] {
  const temporal = getTemporalApi()
  if (temporal?.Now) {
    const today = temporal.Now.plainDateISO()
    const todayIso = today.toString()
    const monday = today.subtract({ days: today.dayOfWeek - 1 })
    return Array.from({ length: 7 }, (_, index) => {
      const current = monday.add({ days: index })
      return buildWeekDayOption(current.year, current.month, current.day, todayIso, locale)
    })
  }

  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth() + 1
  const day = now.getDate()
  const todayIso = formatIsoDate(year, month, day)
  const jsDay = now.getDay()
  const isoDayOfWeek = jsDay === 0 ? 7 : jsDay
  const mondayOffset = -(isoDayOfWeek - 1)

  return Array.from({ length: 7 }, (_, index) => {
    const utc = new Date(Date.UTC(year, month - 1, day + mondayOffset + index))
    return buildWeekDayOption(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate(), todayIso, locale)
  })
}

/** Returns the 7 calendar days (Monday to Sunday) starting from `mondayIso` (`YYYY-MM-DD`). */
export function getWeekDaysForMonday(
  mondayIso: string,
  todayIso: string = getTodayIsoDate(),
  locale = 'en-US',
): WeekDayOption[] {
  const monday = isoDateToUtcDate(mondayIso)
  if (!monday) {
    return getCurrentWeekDays(locale)
  }
  const year = monday.getUTCFullYear()
  const month = monday.getUTCMonth()
  const day = monday.getUTCDate()
  return Array.from({ length: 7 }, (_, index) => {
    const utc = new Date(Date.UTC(year, month, day + index))
    return buildWeekDayOption(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate(), todayIso, locale)
  })
}

export interface IsoWeekInfo {
  weekYear: number
  week: number
}

function isoWeekInfoFromUtcDate(date: Date): IsoWeekInfo {
  // The Thursday of the week determines the ISO week-year.
  const thursday = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + (4 - (date.getUTCDay() || 7))),
  )
  const weekYear = thursday.getUTCFullYear()
  const jan4 = new Date(Date.UTC(weekYear, 0, 4))
  const jan4DayOfWeek = jan4.getUTCDay() || 7
  const firstThursday = new Date(jan4)
  firstThursday.setUTCDate(jan4.getUTCDate() + (4 - jan4DayOfWeek))
  const week = 1 + Math.round((thursday.getTime() - firstThursday.getTime()) / (7 * 24 * 60 * 60 * 1000))
  return { weekYear, week }
}

function isoDateToUtcDate(isoDate: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate)
  if (!match) {
    return null
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null
  }
  return date
}

/** Returns the ISO-8601 week-year and week number for an `YYYY-MM-DD` date. */
export function getIsoWeekInfo(isoDate: string): IsoWeekInfo | null {
  const date = isoDateToUtcDate(isoDate)
  return date ? isoWeekInfoFromUtcDate(date) : null
}

/** Formats an inclusive ISO date range such as `2026-11-30`–`2026-12-06` in the given locale. */
export function formatCalendarDateRange(startIso: string, endIso: string, locale = 'en-US'): string {
  const start = isoDateToUtcDate(startIso)
  const end = isoDateToUtcDate(endIso)
  if (!start || !end) {
    return ''
  }
  const startYear = start.getUTCFullYear()
  const endYear = end.getUTCFullYear()
  const startMonth = start.getUTCMonth()
  const endMonth = end.getUTCMonth()
  const startDay = start.getUTCDate()
  const endDay = end.getUTCDate()

  const lower = locale.toLowerCase()
  if (lower.startsWith('zh')) {
    const sm = startMonth + 1
    const em = endMonth + 1
    if (startYear === endYear) {
      if (startMonth === endMonth) {
        return startDay === endDay
          ? `${startYear}年${sm}月${startDay}日`
          : `${startYear}年${sm}月${startDay}日–${endDay}日`
      }
      return `${startYear}年${sm}月${startDay}日–${em}月${endDay}日`
    }
    return `${startYear}年${sm}月${startDay}日–${endYear}年${em}月${endDay}日`
  }

  const monthFormatter = formatterFor('UTC', { month: 'short' }, locale)
  const startMonthLabel = monthFormatter.format(start)
  const endMonthLabel = monthFormatter.format(end)

  if (lower.startsWith('ms')) {
    if (startYear === endYear) {
      if (startMonth === endMonth) {
        return startDay === endDay
          ? `${startDay} ${startMonthLabel} ${startYear}`
          : `${startDay}–${endDay} ${startMonthLabel} ${startYear}`
      }
      return `${startDay} ${startMonthLabel} – ${endDay} ${endMonthLabel} ${startYear}`
    }
    return `${startDay} ${startMonthLabel} ${startYear} – ${endDay} ${endMonthLabel} ${endYear}`
  }

  if (startYear === endYear) {
    if (startMonth === endMonth) {
      return startDay === endDay
        ? `${startMonthLabel} ${startDay}, ${startYear}`
        : `${startMonthLabel} ${startDay}–${endDay}, ${startYear}`
    }
    return `${startMonthLabel} ${startDay} – ${endMonthLabel} ${endDay}, ${startYear}`
  }
  return `${startMonthLabel} ${startDay}, ${startYear} – ${endMonthLabel} ${endDay}, ${endYear}`
}

export interface IsoWeekOption extends IsoWeekInfo {
  key: string
  mondayIso: string
  sundayIso: string
  rangeLabel: string
  optionLabel: string
  isCurrent: boolean
}

export interface RecentIsoWeeksOptions {
  locale?: string
  formatOptionLabel?: (info: { week: number; rangeLabel: string; isCurrent: boolean }) => string
}

/** Returns the current ISO week plus the previous `count - 1` weeks, newest first. */
export function getRecentIsoWeeks(count = 52, options?: RecentIsoWeeksOptions): IsoWeekOption[] {
  const locale = options?.locale ?? 'en-US'
  const currentMondayIso = getCurrentWeekDays(locale)[0]?.isoDate ?? getTodayIsoDate()
  const currentMonday = isoDateToUtcDate(currentMondayIso)
  if (!currentMonday) {
    return []
  }
  const weekCount = Math.max(1, Math.trunc(count))
  return Array.from({ length: weekCount }, (_, index) => {
    const monday = new Date(currentMonday)
    monday.setUTCDate(currentMonday.getUTCDate() - index * 7)
    const sunday = new Date(monday)
    sunday.setUTCDate(sunday.getUTCDate() + 6)
    const mondayIso = formatIsoDate(monday.getUTCFullYear(), monday.getUTCMonth() + 1, monday.getUTCDate())
    const sundayIso = formatIsoDate(sunday.getUTCFullYear(), sunday.getUTCMonth() + 1, sunday.getUTCDate())
    const info = isoWeekInfoFromUtcDate(monday)
    const rangeLabel = formatCalendarDateRange(mondayIso, sundayIso, locale)
    const isCurrent = index === 0
    const optionLabel = options?.formatOptionLabel
      ? options.formatOptionLabel({ week: info.week, rangeLabel, isCurrent })
      : `${isCurrent ? 'This week · ' : ''}Week ${info.week} · ${rangeLabel}`
    return {
      ...info,
      key: `${info.weekYear}-W${String(info.week).padStart(2, '0')}`,
      mondayIso,
      sundayIso,
      rangeLabel,
      isCurrent,
      optionLabel,
    }
  })
}

interface ContextDateParts {
  year: number
  month: number
  day: number
}

function contextDateParts(contextDate: string): ContextDateParts {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(contextDate)
  if (match) {
    return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) }
  }
  const now = new Date()
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() }
}

/** "2026-10-29 10:00:00" -> "2026-10-29 20:00:00" (values re-expressed in the viewer's local timezone) */
const FULL_DATETIME_PATTERN = /(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/g

/** "10:00 AM" / "3:00PM" -> converted time of day in the viewer's local timezone */
const MERIDIEM_TIME_PATTERN = /(\d{1,2}):(\d{2})\s*([AaPp])\.?\s*([Mm])\.?/g

/**
 * Converts time expressions found in free text from a source timezone
 * (e.g. the venue timezone used by the BWF site) into the viewer's local timezone.
 */
export function convertTimeText(text: string, sourceTimeZone: string, contextDate: string): string {
  const localTz = getBrowserTimeZone()

  const withFullDatetimes = text.replace(
    FULL_DATETIME_PATTERN,
    (_match, year, month, day, hour, minute, second) => {
      const instant = sourceWallTimeToInstant(
        Number(year),
        Number(month),
        Number(day),
        Number(hour),
        Number(minute),
        second ? Number(second) : 0,
        sourceTimeZone,
      )
      const parts = getZonedParts(instant, localTz)
      const seconds = parts.second > 0 ? `:${pad(parts.second)}` : ''
      return `${parts.year}-${pad(parts.month)}-${pad(parts.day)} ${pad(parts.hour)}:${pad(parts.minute)}${seconds}`
    },
  )

  return withFullDatetimes.replace(
    MERIDIEM_TIME_PATTERN,
    (_match, hour, minute, meridiemInitial, meridiemM, _meridiemDot) => {
      const meridiem = `${meridiemInitial ?? ''}${meridiemM ?? ''}`.toUpperCase()
      const minutes = (Number(hour) % 12) * 60 + Number(minute) + (meridiem === 'PM' ? 12 * 60 : 0)
      const context = contextDateParts(contextDate)
      const instant = sourceWallTimeToInstant(
        context.year,
        context.month,
        context.day,
        Math.floor(minutes / 60),
        minutes % 60,
        0,
        sourceTimeZone,
      )
      const parts = getZonedParts(instant, localTz)
      const displayHour = parts.hour % 12 === 0 ? 12 : parts.hour % 12
      const displayMeridiem = parts.hour >= 12 ? 'PM' : 'AM'
      return `${displayHour}:${pad(parts.minute)} ${displayMeridiem}`
    },
  )
}
