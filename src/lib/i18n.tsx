import { createContext, useContext } from 'react'

export type AppLocale = 'en' | 'zh-CN' | 'ms-MY'

export interface LocaleOption {
  code: AppLocale
  nativeLabel: string
  intlLocale: string
}

export const LOCALE_OPTIONS: readonly LocaleOption[] = [
  { code: 'en', nativeLabel: 'English', intlLocale: 'en-US' },
  { code: 'zh-CN', nativeLabel: '简体中文', intlLocale: 'zh-CN' },
  { code: 'ms-MY', nativeLabel: 'Bahasa Melayu', intlLocale: 'ms-MY' },
]

export const LOCALE_STORAGE_KEY = 'bwf:locale:v1'

export function isAppLocale(value: unknown): value is AppLocale {
  return value === 'en' || value === 'zh-CN' || value === 'ms-MY'
}

function detectBrowserLocale(): AppLocale {
  if (typeof navigator === 'undefined') {
    return 'en'
  }
  const candidates = Array.isArray(navigator.languages) && navigator.languages.length > 0
    ? navigator.languages
    : [navigator.language]

  for (const raw of candidates) {
    if (!raw) continue
    const lower = raw.toLowerCase()
    if (lower.startsWith('zh')) {
      return 'zh-CN'
    }
    if (lower.startsWith('ms')) {
      return 'ms-MY'
    }
    if (lower.startsWith('en')) {
      return 'en'
    }
  }
  return 'en'
}

export function loadLocalePreference(): AppLocale {
  if (typeof window === 'undefined') {
    return 'en'
  }
  try {
    const raw = window.localStorage.getItem(LOCALE_STORAGE_KEY)
    if (isAppLocale(raw)) {
      return raw
    }
  } catch {
    // Ignore storage access failures.
  }
  return detectBrowserLocale()
}

export function saveLocalePreference(locale: AppLocale): void {
  if (typeof window === 'undefined') {
    return
  }
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale)
  } catch {
    // Ignore storage quota / privacy mode failures.
  }
}

export function getIntlLocale(locale: AppLocale): string {
  switch (locale) {
    case 'zh-CN':
      return 'zh-CN'
    case 'ms-MY':
      return 'ms-MY'
    default:
      return 'en-US'
  }
}

const EN_MESSAGES = {
  // App shell & header
  'app.title': 'Badminton Match Schedule',
  'app.drawTitleSuffix': 'Draw',
  'app.localTime': 'Local time: {tz}',
  'app.languageLabel': 'Language',
  'app.sourceTimezone': 'Source timezone',
  'app.sourceTimezonePlaceholder': 'Europe/Berlin or GMT+1',
  'app.showUrlForm': 'Show schedule page URL',
  'app.hideUrlForm': 'Hide schedule page URL',
  'app.urlLabel': 'Match schedule page URL',
  'app.urlHintPrefix': 'Must end with a date in',
  'app.urlHintMiddle': 'format (for example',
  'app.urlHintSuffix': ').',
  'app.refresh': 'Refresh',
  'app.refreshing': 'Refreshing…',
  'app.errorLabel': 'Error',
  'app.loading': 'Loading…',
  'app.loadingTournamentData': 'Loading tournament data',
  'app.loadingDraw': 'Loading tournament draw…',
  'app.failedToLoad': 'Failed to load: {error}',
  'app.emptyChoosePrompt':
    'Choose a tournament above to view its court schedule or draw, or open the schedule page URL input to load a BWF link directly.',
  'app.footerLiveNote': 'Content is fetched live from the BWF website.',
  'app.zoomGroup': 'Zoom',
  'app.zoomOut': 'Zoom out',
  'app.zoomIn': 'Zoom in',
  'app.zoomReset': 'Reset zoom (currently {percent}%)',
  'app.checkUpdates': 'Check for updates',
  'app.checkingUpdates': 'Checking…',
  'app.downloadVersion': 'Download v{version}',
  'app.updateAvailable': 'Update available: v{version}',
  'app.upToDate': 'You are up to date (v{version})',
  'app.updateCheckFailed': 'Unable to check for updates right now.',
  'app.urlErrorEmpty': 'Please enter a BWF match schedule page URL ending with a date in YYYY-MM-DD format.',
  'app.urlErrorScheme': 'Please enter an HTTP or HTTPS URL ending with a YYYY-MM-DD date.',
  'app.urlErrorInvalid': 'Please enter a valid URL ending with a YYYY-MM-DD date (for example .../results/2026-11-25).',
  'app.urlErrorMissingDate':
    'The input URL must end with a date in YYYY-MM-DD format (for example .../results/2026-11-25), or pick a day below.',
  'app.urlErrorInvalidDate': 'The trailing date "{date}" is not a valid calendar date (YYYY-MM-DD).',
  'app.urlErrorNeedValidFirst': 'Please enter a valid URL first, then choose a day to set YYYY-MM-DD.',
  'app.urlErrorSelectTournamentFirst': 'Select a tournament first or enter a BWF results URL, then choose a day.',
  'app.urlErrorAnnouncement': 'Match schedule page URL: Error: {message}',
  'app.failedToResolveTournament': 'Failed to resolve URL for {name}',
  'app.failedToLoadCalendar': 'Failed to load calendar tournaments',
  'app.failedToLoadPage': 'Failed to load the page content',

  // Theme selector
  'theme.legend': 'Theme',
  'theme.ariaLabel': 'Color theme',
  'theme.light': 'Light',
  'theme.dark': 'Dark',
  'theme.system': 'System ({mode})',
  'theme.systemTitle': 'Follow system preference (currently {mode})',

  // Tournament view switch
  'viewSwitch.ariaLabel': 'Tournament view',
  'viewSwitch.schedule': 'Schedule',
  'viewSwitch.draw': 'Draw',

  // Week date selector
  'weekDate.selectCurrentWeek': 'Select a date from the current week',
  'weekDate.selectWeek': 'Select a date from week {week}, {year}',
  'weekDate.today': 'Today',
  'weekDate.thisWeekPrefix': 'This week · ',
  'weekDate.weekOption': 'Week {week} · {range}',

  // Week tournaments
  'weekTmt.heading': 'Week {week} tournaments',
  'weekTmt.eventOne': '{count} event',
  'weekTmt.eventMany': '{count} events',
  'weekTmt.weekLabel': 'Week',
  'weekTmt.hideList': 'Hide list',
  'weekTmt.showList': 'Show list',
  'weekTmt.weekName': 'week {week}, {year}',
  'weekTmt.loading': 'Loading {weekName} tournaments…',
  'weekTmt.loadError': 'Could not load the {year} calendar: {error}',
  'weekTmt.retry': 'Retry',
  'weekTmt.empty': 'No tournaments listed for {weekName}.',
  'weekTmt.opening': 'Opening {name}',

  // Court sidebar
  'sidebar.ariaLabel': 'Schedule controls, filters, and court navigation',
  'sidebar.menu': 'Menu',
  'sidebar.scheduleMenu': 'Schedule menu',
  'sidebar.openMenu': 'Open schedule menu',
  'sidebar.closeMenu': 'Close schedule menu',
  'sidebar.refreshTitle': 'Refresh',
  'sidebar.nextIn': 'Next in {time}',
  'sidebar.off': 'Off',
  'sidebar.refreshNow': 'Refresh now',
  'sidebar.autoRefresh': 'Auto refresh',
  'sidebar.autoRefreshInterval': 'Auto refresh interval',
  'sidebar.interval30s': 'every 30 seconds',
  'sidebar.interval1m': 'every minute',
  'sidebar.interval5m': 'every 5 minutes',
  'sidebar.interval15m': 'every 15 minutes',
  'sidebar.interval30m': 'every 30 minutes',
  'sidebar.interval1h': 'every hour',
  'sidebar.filters': 'Filters',
  'sidebar.reset': 'Reset',
  'sidebar.inProgressOnly': 'In progress only',
  'sidebar.country': 'Country',
  'sidebar.allCountriesCount': 'All countries ({count})',
  'sidebar.pinnedMatches': 'Pinned matches',
  'sidebar.pinnedEmpty': 'Pin any match to get notified when it is about to start.',
  'sidebar.unpin': 'Unpin {summary}',
  'sidebar.enableSystemAlerts': 'Enable system alerts',
  'sidebar.systemAlertsOn': 'System alerts on',
  'sidebar.systemAlertsBlocked': 'System alerts blocked',
  'sidebar.soundAlert': 'Sound alert',
  'sidebar.autoRefreshTip': 'Auto refresh is off. Enable it to detect when the previous match finishes.',
  'sidebar.enable1mRefresh': 'Enable 1m refresh',
  'sidebar.viewingCourt': 'Viewing court',
  'sidebar.courtsAria': 'Courts',
  'sidebar.noCourtsMatch': 'No courts match the active filters.',
  'sidebar.courtMetaLiveMany': '{live} live · {total}',
  'sidebar.courtMetaLiveOne': 'In progress #{order} · {total}',
  'sidebar.courtMetaLastFinished': 'Last finished #{order} · {total}',
  'sidebar.focusLive': 'Focus in-progress match #{order}: {summary}',
  'sidebar.focusLastFinished': 'Focus last finished match #{order}: {summary}',
  'sidebar.jumpToCourt': 'Jump to {court}',
  'sidebar.srFocusLive': ', focuses in-progress match #{order}',
  'sidebar.srFocusLastFinished': ', focuses last finished match #{order}',
  'sidebar.srLiveCount': ' ({count} live)',

  // Schedule view
  'schedule.matchOne': '{count} match',
  'schedule.matchMany': '{count} matches',
  'schedule.inProgressCount': '{count} in progress',
  'schedule.filteredMatches': '{visible} of {total} matches',
  'schedule.pinnedCount': '{count} pinned',
  'schedule.timezoneNoteBefore': 'Times below are converted from',
  'schedule.timezoneNoteMiddle': 'to your local time (',
  'schedule.timezoneNoteAfter': ').',
  'schedule.timezoneInfoLabel': 'Time zone conversion info',
  'schedule.emptyNoMatches': 'No matches scheduled for this date.',
  'schedule.emptyCountryLive': 'No matches for {name} ({code}) are currently in progress.',
  'schedule.emptyLive': 'No matches are currently in progress.',
  'schedule.emptyCountry': 'No matches found for {name} ({code}).',
  'schedule.emptyFilters': 'No matches match the active filters.',
  'schedule.clearFilters': 'Clear filters',
  'schedule.servingTitle': 'Currently serving',
  'schedule.servingSr': ' (Serving)',
  'schedule.winnerTitle': 'Match winner',
  'schedule.winnerSr': ' (Winner)',
  'schedule.teamScoresAria': 'Team {team} game scores',
  'schedule.tbd': 'TBD',
  'schedule.actualStartTitleDiff': 'Actual start time captured when match began (scheduled: {scheduled})',
  'schedule.actualStartTitle': 'Actual start time captured when match began',
  'schedule.actualStartDiff': 'Actual · sched. {scheduled}',
  'schedule.actualStart': 'Actual start',
  'schedule.calcStartTitleDiff': 'Calculated from previous match + duration + 8m gap (scheduled: {scheduled})',
  'schedule.calcStartTitle': 'Calculated from previous match + duration + 8m gap',
  'schedule.calcStartDiff': 'Calc. · sched. {scheduled}',
  'schedule.calcStart': 'Calc. start',
  'schedule.estTitle': 'Estimated from the current in-progress match (original schedule: {scheduled})',
  'schedule.estDiff': 'Est. · was {scheduled}',
  'schedule.liveEta': '~{minutes}m left',
  'schedule.matchOrder': 'Match #{order}',
  'schedule.roundPrefix': 'Round {round}',
  'schedule.matchDurationAria': 'Match duration: {duration}',
  'schedule.pinnedPrefix': 'Pinned · {label}',
  'schedule.pin': 'Pin',

  // Match statuses & pinned hints & notifications
  'status.finished': 'Finished',
  'status.waiting': 'Waiting to start',
  'status.onCourt': 'On court',
  'status.warmup': 'Warm-up',
  'status.challenge': 'Challenge',
  'status.inProgress': 'In progress',
  'status.scheduled': 'Scheduled',
  'hint.liveEta': '{status} · ~{minutes}m left',
  'hint.startsIn': 'Starts in {minutes}m',
  'hint.startingNow': 'Starting now',
  'hint.firstOnCourt': '1st on court · {time}',
  'hint.upNextPrevFinished': 'Up next · prev finished',
  'hint.afterLiveEst': 'After live · Est. {time}',
  'hint.afterLive': 'After live match',
  'hint.nthOnCourt': '#{order} on court · {time}',
  'hint.estTime': 'Est. {time}',
  'notify.startsInMin': 'Starts in {minutes} min ({time})',
  'notify.startsLessThanMin': 'Starts in less than a minute ({time})',
  'notify.scheduledNow': 'Scheduled to start now ({time})',
  'notify.startingSoonTitle': 'Match starting soon · {court}',
  'notify.upNextTitle': 'Up next on {court}',
  'notify.prevFinishedBody': '{summary} — Previous match ({prevSummary}) just finished.',
  'notify.actionsAvailable': 'Actions available',
  'toast.srHeading': 'Match alert announcements',
  'toast.regionAria': 'Match notifications',
  'toast.alertCount': '{count} match alerts',
  'toast.dismissAll': 'Dismiss all',
  'toast.viewMatch': 'View match',
  'toast.closeAlert': 'Close alert: {title}',

  // Draw view
  'draw.subtitle': '{range} · Tournament Draw',
  'draw.subtitleOnly': 'Tournament Draw',
  'draw.liveCount': '{count} live',
  'draw.drawOne': '{count} draw',
  'draw.drawMany': '{count} draws',
  'draw.daysScheduledOne': '{withMatches} of {total} day scheduled',
  'draw.daysScheduledMany': '{withMatches} of {total} days scheduled',
  'draw.timezoneBefore': 'Times shown in',
  'draw.timezoneFrom': '(from {tz})',
  'draw.loadError': 'Could not load tournament draw: {error}',
  'draw.empty': 'No tournament draws are published by BWF for {name} yet.',
  'draw.refreshDraw': 'Refresh draw',
  'draw.tabsAria': 'Tournament draws',
  'draw.completedProgress': '{completed}/{total} completed',
  'draw.searchLabel': 'Search player or pair',
  'draw.searchPlaceholder': 'Find player…',
  'draw.filterCountryAria': 'Filter by country',
  'draw.allCountries': 'All countries',
  'draw.halfGroupAria': 'Draw half',
  'draw.halfFull': 'Full',
  'draw.halfTop': 'Top half',
  'draw.halfBottom': 'Bottom half',
  'draw.halfTopSuffix': ' (Top half)',
  'draw.halfBottomSuffix': ' (Bottom half)',
  'draw.zoomGroupAria': 'Bracket zoom',
  'draw.zoomOut': 'Zoom out bracket',
  'draw.zoomIn': 'Zoom in bracket',
  'draw.zoomReset': 'Reset bracket zoom (currently {percent}%)',
  'draw.matchingOne': '{count} matching match in {event}{half}',
  'draw.matchingMany': '{count} matching matches in {event}{half}',
  'draw.champion': 'Champion',
  'draw.winnerFallback': 'Winner',
  'draw.jumpToRoundAria': 'Jump to round',
  'draw.bye': 'Bye',
  'draw.qualifier': 'Qualifier',
  'draw.live': 'Live',
  'draw.notScheduled': 'Not scheduled',
  'draw.eventMS': "Men's Singles",
  'draw.eventWS': "Women's Singles",
  'draw.eventMD': "Men's Doubles",
  'draw.eventWD': "Women's Doubles",
  'draw.eventXD': 'Mixed Doubles',
  'draw.qualificationSuffix': 'Qualification',
  'draw.groupPrefix': 'Group {group}',
  'draw.roundOf': 'Round of {size}',
  'draw.roundOfShort': 'R{size}',
  'draw.qualRoundOf': 'Qual. Round of {size}',
  'draw.qualRoundOfShort': 'Q-R{size}',
  'draw.quarterFinals': 'Quarter-finals',
  'draw.quarterFinalsShort': 'QF',
  'draw.qualQuarterFinals': 'Qual. Quarter-finals',
  'draw.qualQuarterFinalsShort': 'Q-QF',
  'draw.semiFinals': 'Semi-finals',
  'draw.semiFinalsShort': 'SF',
  'draw.qualSemiFinals': 'Qual. Semi-finals',
  'draw.qualSemiFinalsShort': 'Q-SF',
  'draw.thirdPlace': '3rd Place',
  'draw.thirdPlaceShort': '3rd',
  'draw.final': 'Final',
  'draw.finalShort': 'Final',
  'draw.qualFinal': 'Qual. Final',
  'draw.qualFinalShort': 'Q-Final',
  'draw.roundNum': 'Round {num}',
  'draw.qualRoundNum': 'Qual. Round {num}',

  // Player hovercard
  'player.loading': 'Loading BWF profile…',
  'player.worldRank': 'World rank',
  'player.careerHigh': 'Career high',
  'player.age': 'Age',
  'player.plays': 'Plays',
  'player.rightHanded': 'Right-handed',
  'player.leftHanded': 'Left-handed',
  'player.height': 'Height',
  'player.heightUnit': '{cm} cm',
  'player.residence': 'Residence',
  'player.birthplace': 'Birthplace',
  'player.prizeMoney': 'Prize money',
  'player.noBio': 'No additional BWF bio details available.',
  'player.openProfileHint': 'Click name to open BWF profile',
  'player.openOfficialProfile': 'Open official BWF profile',
  'player.close': 'Close player details',
  'player.loadError': 'Could not load BWF player details.',
  'player.retry': 'Retry',

  // Update banner
  'update.ariaLabel': 'Application update available',
  'update.title': 'Update available: v{version}',
  'update.message': 'You are running v{current}. A newer release is ready on GitHub.',
  'update.download': 'Download update',
  'update.closeAria': 'Close update notice for v{version}',
} as const

export type MessageKey = keyof typeof EN_MESSAGES
type MessageDictionary = Record<MessageKey, string>

const ZH_CN_MESSAGES: MessageDictionary = {
  // App shell & header
  'app.title': '羽毛球赛程',
  'app.drawTitleSuffix': '签表',
  'app.localTime': '本地时间：{tz}',
  'app.languageLabel': '语言',
  'app.sourceTimezone': '赛事时区',
  'app.sourceTimezonePlaceholder': '例如 Europe/Berlin 或 GMT+1',
  'app.showUrlForm': '显示赛程页网址',
  'app.hideUrlForm': '隐藏赛程页网址',
  'app.urlLabel': '赛程页面网址',
  'app.urlHintPrefix': '网址末尾须包含',
  'app.urlHintMiddle': '格式的日期（例如',
  'app.urlHintSuffix': '）。',
  'app.refresh': '刷新',
  'app.refreshing': '刷新中…',
  'app.errorLabel': '错误',
  'app.loading': '加载中…',
  'app.loadingTournamentData': '正在加载赛事数据',
  'app.loadingDraw': '正在加载赛事签表…',
  'app.failedToLoad': '加载失败：{error}',
  'app.emptyChoosePrompt': '请在上方选择一项赛事以查看场地赛程或签表，或展开赛程页网址输入 BWF 链接。',
  'app.footerLiveNote': '内容实时获取自 BWF 官方网站。',
  'app.zoomGroup': '缩放',
  'app.zoomOut': '缩小',
  'app.zoomIn': '放大',
  'app.zoomReset': '重置缩放（当前 {percent}%）',
  'app.checkUpdates': '检查更新',
  'app.checkingUpdates': '正在检查…',
  'app.downloadVersion': '下载 v{version}',
  'app.updateAvailable': '发现新版本：v{version}',
  'app.upToDate': '已是最新版本 (v{version})',
  'app.updateCheckFailed': '暂时无法检查更新。',
  'app.urlErrorEmpty': '请输入以 YYYY-MM-DD 日期结尾的 BWF 赛程页面网址。',
  'app.urlErrorScheme': '请输入以 YYYY-MM-DD 日期结尾的 HTTP 或 HTTPS 网址。',
  'app.urlErrorInvalid': '请输入以 YYYY-MM-DD 日期结尾的有效网址（例如 .../results/2026-11-25）。',
  'app.urlErrorMissingDate': '网址末尾须为 YYYY-MM-DD 格式的日期（例如 .../results/2026-11-25），或在下方选择日期。',
  'app.urlErrorInvalidDate': '末尾日期“{date}”不是有效的日历日期 (YYYY-MM-DD)。',
  'app.urlErrorNeedValidFirst': '请先输入有效网址，再选择日期以设置 YYYY-MM-DD。',
  'app.urlErrorSelectTournamentFirst': '请先选择一项赛事或输入 BWF 赛果网址，再选择日期。',
  'app.urlErrorAnnouncement': '赛程页面网址：错误：{message}',
  'app.failedToResolveTournament': '无法获取 {name} 的赛事网址',
  'app.failedToLoadCalendar': '无法加载赛事日历',
  'app.failedToLoadPage': '无法加载页面内容',

  // Theme selector
  'theme.legend': '主题',
  'theme.ariaLabel': '颜色主题',
  'theme.light': '浅色',
  'theme.dark': '深色',
  'theme.system': '跟随系统（{mode}）',
  'theme.systemTitle': '跟随系统外观设置（当前为{mode}）',

  // Tournament view switch
  'viewSwitch.ariaLabel': '赛事视图',
  'viewSwitch.schedule': '赛程',
  'viewSwitch.draw': '签表',

  // Week date selector
  'weekDate.selectCurrentWeek': '选择本周日期',
  'weekDate.selectWeek': '选择 {year} 年第 {week} 周的日期',
  'weekDate.today': '今天',
  'weekDate.thisWeekPrefix': '本周 · ',
  'weekDate.weekOption': '第 {week} 周 · {range}',

  // Week tournaments
  'weekTmt.heading': '第 {week} 周赛事',
  'weekTmt.eventOne': '{count} 项赛事',
  'weekTmt.eventMany': '{count} 项赛事',
  'weekTmt.weekLabel': '周次',
  'weekTmt.hideList': '收起列表',
  'weekTmt.showList': '展开列表',
  'weekTmt.weekName': '{year} 年第 {week} 周',
  'weekTmt.loading': '正在加载 {weekName} 赛事…',
  'weekTmt.loadError': '无法加载 {year} 年赛历：{error}',
  'weekTmt.retry': '重试',
  'weekTmt.empty': '{weekName} 暂无赛事。',
  'weekTmt.opening': '正在打开 {name}',

  // Court sidebar
  'sidebar.ariaLabel': '赛程控制、筛选和场地导航',
  'sidebar.menu': '菜单',
  'sidebar.scheduleMenu': '赛程菜单',
  'sidebar.openMenu': '打开赛程菜单',
  'sidebar.closeMenu': '关闭赛程菜单',
  'sidebar.refreshTitle': '刷新',
  'sidebar.nextIn': '{time} 后刷新',
  'sidebar.off': '已关闭',
  'sidebar.refreshNow': '立即刷新',
  'sidebar.autoRefresh': '自动刷新',
  'sidebar.autoRefreshInterval': '自动刷新间隔',
  'sidebar.interval30s': '每 30 秒',
  'sidebar.interval1m': '每 1 分钟',
  'sidebar.interval5m': '每 5 分钟',
  'sidebar.interval15m': '每 15 分钟',
  'sidebar.interval30m': '每 30 分钟',
  'sidebar.interval1h': '每 1 小时',
  'sidebar.filters': '筛选',
  'sidebar.reset': '重置',
  'sidebar.inProgressOnly': '仅看进行中',
  'sidebar.country': '国家/地区',
  'sidebar.allCountriesCount': '全部国家/地区（{count}）',
  'sidebar.pinnedMatches': '已关注场次',
  'sidebar.pinnedEmpty': '关注任意比赛，即可在即将开赛时收到提醒。',
  'sidebar.unpin': '取消关注 {summary}',
  'sidebar.enableSystemAlerts': '开启系统通知',
  'sidebar.systemAlertsOn': '系统通知已开启',
  'sidebar.systemAlertsBlocked': '系统通知已被阻止',
  'sidebar.soundAlert': '提示音提醒',
  'sidebar.autoRefreshTip': '自动刷新已关闭。开启后可在上一场结束时及时提醒。',
  'sidebar.enable1mRefresh': '开启 1 分钟刷新',
  'sidebar.viewingCourt': '当前场地',
  'sidebar.courtsAria': '场地列表',
  'sidebar.noCourtsMatch': '没有符合当前筛选条件的场地。',
  'sidebar.courtMetaLiveMany': '{live} 场进行中 · {total}',
  'sidebar.courtMetaLiveOne': '第 {order} 场进行中 · {total}',
  'sidebar.courtMetaLastFinished': '最近完赛第 {order} 场 · {total}',
  'sidebar.focusLive': '定位进行中的第 {order} 场：{summary}',
  'sidebar.focusLastFinished': '定位最近完赛的第 {order} 场：{summary}',
  'sidebar.jumpToCourt': '跳转至 {court}',
  'sidebar.srFocusLive': '，定位到进行中的第 {order} 场',
  'sidebar.srFocusLastFinished': '，定位到最近完赛的第 {order} 场',
  'sidebar.srLiveCount': '（{count} 场进行中）',

  // Schedule view
  'schedule.matchOne': '{count} 场',
  'schedule.matchMany': '{count} 场',
  'schedule.inProgressCount': '{count} 场进行中',
  'schedule.filteredMatches': '显示 {visible} / {total} 场',
  'schedule.pinnedCount': '已关注 {count} 场',
  'schedule.timezoneNoteBefore': '以下时间已从',
  'schedule.timezoneNoteMiddle': '换算为您的本地时间（',
  'schedule.timezoneNoteAfter': '）。',
  'schedule.timezoneInfoLabel': '时区换算说明',
  'schedule.emptyNoMatches': '该日期暂无排期比赛。',
  'schedule.emptyCountryLive': '{name}（{code}）目前没有正在进行的比赛。',
  'schedule.emptyLive': '目前没有正在进行的比赛。',
  'schedule.emptyCountry': '未找到 {name}（{code}）的相关比赛。',
  'schedule.emptyFilters': '没有符合当前筛选条件的比赛。',
  'schedule.clearFilters': '清除筛选',
  'schedule.servingTitle': '当前发球方',
  'schedule.servingSr': '（发球）',
  'schedule.winnerTitle': '获胜方',
  'schedule.winnerSr': '（胜）',
  'schedule.teamScoresAria': '第 {team} 方各局比分',
  'schedule.tbd': '待定',
  'schedule.actualStartTitleDiff': '开赛时记录的实际时间（原定：{scheduled}）',
  'schedule.actualStartTitle': '开赛时记录的实际开赛时间',
  'schedule.actualStartDiff': '实际 · 原定 {scheduled}',
  'schedule.actualStart': '实际开赛',
  'schedule.calcStartTitleDiff': '按前一场时长 + 8 分钟换场间隔推算（原定：{scheduled}）',
  'schedule.calcStartTitle': '按前一场时长 + 8 分钟换场间隔推算',
  'schedule.calcStartDiff': '推算 · 原定 {scheduled}',
  'schedule.calcStart': '推算开赛',
  'schedule.estTitle': '根据当前进行中比赛预计（原定：{scheduled}）',
  'schedule.estDiff': '预计 · 原定 {scheduled}',
  'schedule.liveEta': '预计剩余 {minutes} 分钟',
  'schedule.matchOrder': '第 {order} 场',
  'schedule.roundPrefix': '{round}',
  'schedule.matchDurationAria': '比赛时长：{duration}',
  'schedule.pinnedPrefix': '已关注 · {label}',
  'schedule.pin': '关注',

  // Match statuses & pinned hints & notifications
  'status.finished': '已结束',
  'status.waiting': '等待开赛',
  'status.onCourt': '已入场',
  'status.warmup': '热身中',
  'status.challenge': '鹰眼挑战',
  'status.inProgress': '进行中',
  'status.scheduled': '已排期',
  'hint.liveEta': '{status} · 约剩 {minutes} 分钟',
  'hint.startsIn': '{minutes} 分钟后开赛',
  'hint.startingNow': '即将开赛',
  'hint.firstOnCourt': '首场 · {time}',
  'hint.upNextPrevFinished': '即将上场 · 上一场已结束',
  'hint.afterLiveEst': '紧接本场 · 约 {time}',
  'hint.afterLive': '紧接进行中比赛',
  'hint.nthOnCourt': '第 {order} 场 · {time}',
  'hint.estTime': '预计 {time}',
  'notify.startsInMin': '{minutes} 分钟后开赛（{time}）',
  'notify.startsLessThanMin': '不到 1 分钟后开赛（{time}）',
  'notify.scheduledNow': '已到预计开赛时间（{time}）',
  'notify.startingSoonTitle': '比赛即将开始 · {court}',
  'notify.upNextTitle': '{court} 下一场即将开始',
  'notify.prevFinishedBody': '{summary} — 上一场（{prevSummary}）刚刚结束。',
  'notify.actionsAvailable': '可进行操作',
  'toast.srHeading': '比赛提醒播报',
  'toast.regionAria': '比赛提醒',
  'toast.alertCount': '{count} 条比赛提醒',
  'toast.dismissAll': '全部关闭',
  'toast.viewMatch': '查看比赛',
  'toast.closeAlert': '关闭提醒：{title}',

  // Draw view
  'draw.subtitle': '{range} · 赛事签表',
  'draw.subtitleOnly': '赛事签表',
  'draw.liveCount': '{count} 场进行中',
  'draw.drawOne': '{count} 个项目签表',
  'draw.drawMany': '{count} 个项目签表',
  'draw.daysScheduledOne': '已排期 {withMatches}/{total} 天',
  'draw.daysScheduledMany': '已排期 {withMatches}/{total} 天',
  'draw.timezoneBefore': '时间按本地时区显示：',
  'draw.timezoneFrom': '（赛事时区 {tz}）',
  'draw.loadError': '无法加载赛事签表：{error}',
  'draw.empty': 'BWF 暂未公布 {name} 的赛事签表。',
  'draw.refreshDraw': '刷新签表',
  'draw.tabsAria': '赛事项目签表',
  'draw.completedProgress': '已完成 {completed}/{total}',
  'draw.searchLabel': '搜索球员或组合',
  'draw.searchPlaceholder': '搜索球员…',
  'draw.filterCountryAria': '按国家/地区筛选',
  'draw.allCountries': '全部国家/地区',
  'draw.halfGroupAria': '签表半区',
  'draw.halfFull': '全部',
  'draw.halfTop': '上半区',
  'draw.halfBottom': '下半区',
  'draw.halfTopSuffix': '（上半区）',
  'draw.halfBottomSuffix': '（下半区）',
  'draw.zoomGroupAria': '签表缩放',
  'draw.zoomOut': '缩小签表',
  'draw.zoomIn': '放大签表',
  'draw.zoomReset': '重置签表缩放（当前 {percent}%）',
  'draw.matchingOne': '{event}{half} 中找到 {count} 场匹配比赛',
  'draw.matchingMany': '{event}{half} 中找到 {count} 场匹配比赛',
  'draw.champion': '冠军',
  'draw.winnerFallback': '胜者',
  'draw.jumpToRoundAria': '跳转到轮次',
  'draw.bye': '轮空',
  'draw.qualifier': '资格赛晋级',
  'draw.live': '进行中',
  'draw.notScheduled': '暂未排期',
  'draw.eventMS': '男单',
  'draw.eventWS': '女单',
  'draw.eventMD': '男双',
  'draw.eventWD': '女双',
  'draw.eventXD': '混双',
  'draw.qualificationSuffix': '资格赛',
  'draw.groupPrefix': '{group} 组',
  'draw.roundOf': '{size}强',
  'draw.roundOfShort': '{size}强',
  'draw.qualRoundOf': '资格赛{size}强',
  'draw.qualRoundOfShort': '资格赛{size}强',
  'draw.quarterFinals': '四分之一决赛',
  'draw.quarterFinalsShort': '八强',
  'draw.qualQuarterFinals': '资格赛八强',
  'draw.qualQuarterFinalsShort': '资格赛八强',
  'draw.semiFinals': '半决赛',
  'draw.semiFinalsShort': '半决赛',
  'draw.qualSemiFinals': '资格赛半决赛',
  'draw.qualSemiFinalsShort': '资格赛半决赛',
  'draw.thirdPlace': '季军赛',
  'draw.thirdPlaceShort': '季军赛',
  'draw.final': '决赛',
  'draw.finalShort': '决赛',
  'draw.qualFinal': '资格赛决赛',
  'draw.qualFinalShort': '资格赛决赛',
  'draw.roundNum': '第 {num} 轮',
  'draw.qualRoundNum': '资格赛第 {num} 轮',

  // Player hovercard
  'player.loading': '正在加载 BWF 球员资料…',
  'player.worldRank': '世界排名',
  'player.careerHigh': '生涯最高',
  'player.age': '年龄',
  'player.plays': '持拍手',
  'player.rightHanded': '右手持拍',
  'player.leftHanded': '左手持拍',
  'player.height': '身高',
  'player.heightUnit': '{cm} 厘米',
  'player.residence': '常住地',
  'player.birthplace': '出生地',
  'player.prizeMoney': '生涯奖金',
  'player.noBio': '暂无更多 BWF 球员资料。',
  'player.openProfileHint': '点击姓名打开 BWF 球员主页',
  'player.openOfficialProfile': '打开 BWF 官方球员主页',
  'player.close': '关闭球员资料',
  'player.loadError': '无法加载 BWF 球员资料。',
  'player.retry': '重试',

  // Update banner
  'update.ariaLabel': '发现应用更新',
  'update.title': '发现新版本：v{version}',
  'update.message': '当前版本为 v{current}，GitHub 上已有新版本可供下载。',
  'update.download': '下载更新',
  'update.closeAria': '关闭 v{version} 更新提示',
}

const MS_MY_MESSAGES: MessageDictionary = {
  // App shell & header
  'app.title': 'Jadual Perlawanan Badminton',
  'app.drawTitleSuffix': 'Undian',
  'app.localTime': 'Waktu tempatan: {tz}',
  'app.languageLabel': 'Bahasa',
  'app.sourceTimezone': 'Zon waktu kejohanan',
  'app.sourceTimezonePlaceholder': 'Europe/Berlin atau GMT+1',
  'app.showUrlForm': 'Papar URL halaman jadual',
  'app.hideUrlForm': 'Sembunyi URL halaman jadual',
  'app.urlLabel': 'URL halaman jadual perlawanan',
  'app.urlHintPrefix': 'Mesti berakhir dengan tarikh berformat',
  'app.urlHintMiddle': '(contohnya',
  'app.urlHintSuffix': ').',
  'app.refresh': 'Muat semula',
  'app.refreshing': 'Memuat semula…',
  'app.errorLabel': 'Ralat',
  'app.loading': 'Memuatkan…',
  'app.loadingTournamentData': 'Memuatkan data kejohanan',
  'app.loadingDraw': 'Memuatkan undian kejohanan…',
  'app.failedToLoad': 'Gagal memuatkan: {error}',
  'app.emptyChoosePrompt':
    'Pilih kejohanan di atas untuk melihat jadual gelanggang atau undian, atau buka ruangan URL halaman jadual untuk memuatkan pautan BWF secara terus.',
  'app.footerLiveNote': 'Kandungan diambil secara langsung daripada laman web BWF.',
  'app.zoomGroup': 'Zum',
  'app.zoomOut': 'Zum keluar',
  'app.zoomIn': 'Zum masuk',
  'app.zoomReset': 'Tetapkan semula zum (kini {percent}%)',
  'app.checkUpdates': 'Semak kemas kini',
  'app.checkingUpdates': 'Menyemak…',
  'app.downloadVersion': 'Muat turun v{version}',
  'app.updateAvailable': 'Kemas kini tersedia: v{version}',
  'app.upToDate': 'Versi anda adalah terkini (v{version})',
  'app.updateCheckFailed': 'Tidak dapat menyemak kemas kini buat masa ini.',
  'app.urlErrorEmpty': 'Sila masukkan URL halaman jadual BWF yang berakhir dengan tarikh YYYY-MM-DD.',
  'app.urlErrorScheme': 'Sila masukkan URL HTTP atau HTTPS yang berakhir dengan tarikh YYYY-MM-DD.',
  'app.urlErrorInvalid': 'Sila masukkan URL yang sah berakhir dengan tarikh YYYY-MM-DD (contohnya .../results/2026-11-25).',
  'app.urlErrorMissingDate':
    'URL mesti berakhir dengan tarikh berformat YYYY-MM-DD (contohnya .../results/2026-11-25), atau pilih hari di bawah.',
  'app.urlErrorInvalidDate': 'Tarikh "{date}" bukan tarikh kalendar yang sah (YYYY-MM-DD).',
  'app.urlErrorNeedValidFirst': 'Sila masukkan URL yang sah dahulu, kemudian pilih hari untuk menetapkan YYYY-MM-DD.',
  'app.urlErrorSelectTournamentFirst': 'Pilih kejohanan dahulu atau masukkan URL keputusan BWF, kemudian pilih hari.',
  'app.urlErrorAnnouncement': 'URL halaman jadual perlawanan: Ralat: {message}',
  'app.failedToResolveTournament': 'Gagal mendapatkan URL untuk {name}',
  'app.failedToLoadCalendar': 'Gagal memuatkan kalendar kejohanan',
  'app.failedToLoadPage': 'Gagal memuatkan kandungan halaman',

  // Theme selector
  'theme.legend': 'Tema',
  'theme.ariaLabel': 'Tema warna',
  'theme.light': 'Cerah',
  'theme.dark': 'Gelap',
  'theme.system': 'Sistem ({mode})',
  'theme.systemTitle': 'Ikut tetapan sistem (kini {mode})',

  // Tournament view switch
  'viewSwitch.ariaLabel': 'Paparan kejohanan',
  'viewSwitch.schedule': 'Jadual',
  'viewSwitch.draw': 'Undian',

  // Week date selector
  'weekDate.selectCurrentWeek': 'Pilih tarikh dalam minggu semasa',
  'weekDate.selectWeek': 'Pilih tarikh dalam minggu {week}, {year}',
  'weekDate.today': 'Hari ini',
  'weekDate.thisWeekPrefix': 'Minggu ini · ',
  'weekDate.weekOption': 'Minggu {week} · {range}',

  // Week tournaments
  'weekTmt.heading': 'Kejohanan minggu {week}',
  'weekTmt.eventOne': '{count} kejohanan',
  'weekTmt.eventMany': '{count} kejohanan',
  'weekTmt.weekLabel': 'Minggu',
  'weekTmt.hideList': 'Sembunyi senarai',
  'weekTmt.showList': 'Papar senarai',
  'weekTmt.weekName': 'minggu {week}, {year}',
  'weekTmt.loading': 'Memuatkan kejohanan {weekName}…',
  'weekTmt.loadError': 'Tidak dapat memuatkan kalendar {year}: {error}',
  'weekTmt.retry': 'Cuba lagi',
  'weekTmt.empty': 'Tiada kejohanan disenaraikan untuk {weekName}.',
  'weekTmt.opening': 'Membuka {name}',

  // Court sidebar
  'sidebar.ariaLabel': 'Kawalan jadual, penapis dan navigasi gelanggang',
  'sidebar.menu': 'Menu',
  'sidebar.scheduleMenu': 'Menu jadual',
  'sidebar.openMenu': 'Buka menu jadual',
  'sidebar.closeMenu': 'Tutup menu jadual',
  'sidebar.refreshTitle': 'Muat semula',
  'sidebar.nextIn': 'Seterusnya dlm {time}',
  'sidebar.off': 'Mati',
  'sidebar.refreshNow': 'Muat semula sekarang',
  'sidebar.autoRefresh': 'Muat semula automatik',
  'sidebar.autoRefreshInterval': 'Selang muat semula automatik',
  'sidebar.interval30s': 'setiap 30 saat',
  'sidebar.interval1m': 'setiap minit',
  'sidebar.interval5m': 'setiap 5 minit',
  'sidebar.interval15m': 'setiap 15 minit',
  'sidebar.interval30m': 'setiap 30 minit',
  'sidebar.interval1h': 'setiap jam',
  'sidebar.filters': 'Penapis',
  'sidebar.reset': 'Tetap semula',
  'sidebar.inProgressOnly': 'Sedang berlangsung sahaja',
  'sidebar.country': 'Negara',
  'sidebar.allCountriesCount': 'Semua negara ({count})',
  'sidebar.pinnedMatches': 'Perlawanan disemat',
  'sidebar.pinnedEmpty': 'Semat mana-mana perlawanan untuk menerima pemberitahuan apabila ia hampir bermula.',
  'sidebar.unpin': 'Nyahsemat {summary}',
  'sidebar.enableSystemAlerts': 'Aktifkan pemberitahuan sistem',
  'sidebar.systemAlertsOn': 'Pemberitahuan sistem aktif',
  'sidebar.systemAlertsBlocked': 'Pemberitahuan sistem disekat',
  'sidebar.soundAlert': 'Isyarat bunyi',
  'sidebar.autoRefreshTip': 'Muat semula automatik dimatikan. Aktifkan untuk mengesan apabila perlawanan sebelumnya tamat.',
  'sidebar.enable1mRefresh': 'Aktifkan muat semula 1m',
  'sidebar.viewingCourt': 'Gelanggang semasa',
  'sidebar.courtsAria': 'Gelanggang',
  'sidebar.noCourtsMatch': 'Tiada gelanggang sepadan dengan penapis aktif.',
  'sidebar.courtMetaLiveMany': '{live} langsung · {total}',
  'sidebar.courtMetaLiveOne': 'Berlangsung #{order} · {total}',
  'sidebar.courtMetaLastFinished': 'Tamat terakhir #{order} · {total}',
  'sidebar.focusLive': 'Fokus perlawanan berlangsung #{order}: {summary}',
  'sidebar.focusLastFinished': 'Fokus perlawanan tamat terakhir #{order}: {summary}',
  'sidebar.jumpToCourt': 'Pergi ke {court}',
  'sidebar.srFocusLive': ', fokus perlawanan sedang berlangsung #{order}',
  'sidebar.srFocusLastFinished': ', fokus perlawanan tamat terakhir #{order}',
  'sidebar.srLiveCount': ' ({count} langsung)',

  // Schedule view
  'schedule.matchOne': '{count} perlawanan',
  'schedule.matchMany': '{count} perlawanan',
  'schedule.inProgressCount': '{count} sedang berlangsung',
  'schedule.filteredMatches': '{visible} daripada {total} perlawanan',
  'schedule.pinnedCount': '{count} disemat',
  'schedule.timezoneNoteBefore': 'Masa di bawah ditukar daripada',
  'schedule.timezoneNoteMiddle': 'kepada waktu tempatan anda (',
  'schedule.timezoneNoteAfter': ').',
  'schedule.timezoneInfoLabel': 'Maklumat penukaran zon masa',
  'schedule.emptyNoMatches': 'Tiada perlawanan dijadualkan untuk tarikh ini.',
  'schedule.emptyCountryLive': 'Tiada perlawanan untuk {name} ({code}) sedang berlangsung buat masa ini.',
  'schedule.emptyLive': 'Tiada perlawanan sedang berlangsung buat masa ini.',
  'schedule.emptyCountry': 'Tiada perlawanan ditemui untuk {name} ({code}).',
  'schedule.emptyFilters': 'Tiada perlawanan sepadan dengan penapis aktif.',
  'schedule.clearFilters': 'Padam penapis',
  'schedule.servingTitle': 'Sedang membuat servis',
  'schedule.servingSr': ' (Servis)',
  'schedule.winnerTitle': 'Pemenang perlawanan',
  'schedule.winnerSr': ' (Pemenang)',
  'schedule.teamScoresAria': 'Mata set pasukan {team}',
  'schedule.tbd': 'Akan Ditentukan',
  'schedule.actualStartTitleDiff': 'Masa mula sebenar direkodkan semasa perlawanan bermula (jadual asal: {scheduled})',
  'schedule.actualStartTitle': 'Masa mula sebenar direkodkan semasa perlawanan bermula',
  'schedule.actualStartDiff': 'Sebenar · jadual {scheduled}',
  'schedule.actualStart': 'Mula sebenar',
  'schedule.calcStartTitleDiff': 'Dikira daripada perlawanan sebelumnya + tempoh + selang 8m (jadual asal: {scheduled})',
  'schedule.calcStartTitle': 'Dikira daripada perlawanan sebelumnya + tempoh + selang 8m',
  'schedule.calcStartDiff': 'Kiraan · jadual {scheduled}',
  'schedule.calcStart': 'Mula kiraan',
  'schedule.estTitle': 'Anggaran berdasarkan perlawanan yang sedang berlangsung (jadual asal: {scheduled})',
  'schedule.estDiff': 'Angg. · asal {scheduled}',
  'schedule.liveEta': '~{minutes}m lagi',
  'schedule.matchOrder': 'Perlawanan #{order}',
  'schedule.roundPrefix': 'Pusingan {round}',
  'schedule.matchDurationAria': 'Tempoh perlawanan: {duration}',
  'schedule.pinnedPrefix': 'Disemat · {label}',
  'schedule.pin': 'Semat',

  // Match statuses & pinned hints & notifications
  'status.finished': 'Tamat',
  'status.waiting': 'Menunggu mula',
  'status.onCourt': 'Di gelanggang',
  'status.warmup': 'Memanaskan badan',
  'status.challenge': 'Cabaran',
  'status.inProgress': 'Sedang berlangsung',
  'status.scheduled': 'Dijadualkan',
  'hint.liveEta': '{status} · ~{minutes}m lagi',
  'hint.startsIn': 'Mula dlm {minutes}m',
  'hint.startingNow': 'Bermula sekarang',
  'hint.firstOnCourt': 'Pertama di gelanggang · {time}',
  'hint.upNextPrevFinished': 'Seterusnya · sebelum ini tamat',
  'hint.afterLiveEst': 'Selepas langsung · Angg. {time}',
  'hint.afterLive': 'Selepas perlawanan langsung',
  'hint.nthOnCourt': '#{order} di gelanggang · {time}',
  'hint.estTime': 'Angg. {time}',
  'notify.startsInMin': 'Bermula dalam {minutes} min ({time})',
  'notify.startsLessThanMin': 'Bermula kurang daripada seminit ({time})',
  'notify.scheduledNow': 'Dijadualkan bermula sekarang ({time})',
  'notify.startingSoonTitle': 'Perlawanan akan bermula · {court}',
  'notify.upNextTitle': 'Seterusnya di {court}',
  'notify.prevFinishedBody': '{summary} — Perlawanan sebelumnya ({prevSummary}) baru tamat.',
  'notify.actionsAvailable': 'Tindakan tersedia',
  'toast.srHeading': 'Pengumuman pemberitahuan perlawanan',
  'toast.regionAria': 'Pemberitahuan perlawanan',
  'toast.alertCount': '{count} pemberitahuan perlawanan',
  'toast.dismissAll': 'Tutup semua',
  'toast.viewMatch': 'Lihat perlawanan',
  'toast.closeAlert': 'Tutup pemberitahuan: {title}',

  // Draw view
  'draw.subtitle': '{range} · Undian Kejohanan',
  'draw.subtitleOnly': 'Undian Kejohanan',
  'draw.liveCount': '{count} langsung',
  'draw.drawOne': '{count} undian',
  'draw.drawMany': '{count} undian',
  'draw.daysScheduledOne': '{withMatches} daripada {total} hari dijadualkan',
  'draw.daysScheduledMany': '{withMatches} daripada {total} hari dijadualkan',
  'draw.timezoneBefore': 'Masa dipaparkan dalam',
  'draw.timezoneFrom': '(daripada {tz})',
  'draw.loadError': 'Tidak dapat memuatkan undian kejohanan: {error}',
  'draw.empty': 'Tiada undian kejohanan diterbitkan oleh BWF untuk {name} buat masa ini.',
  'draw.refreshDraw': 'Muat semula undian',
  'draw.tabsAria': 'Undian kejohanan',
  'draw.completedProgress': '{completed}/{total} selesai',
  'draw.searchLabel': 'Cari pemain atau beregu',
  'draw.searchPlaceholder': 'Cari pemain…',
  'draw.filterCountryAria': 'Tapis mengikut negara',
  'draw.allCountries': 'Semua negara',
  'draw.halfGroupAria': 'Bahagian undian',
  'draw.halfFull': 'Penuh',
  'draw.halfTop': 'Separuh atas',
  'draw.halfBottom': 'Separuh bawah',
  'draw.halfTopSuffix': ' (Separuh atas)',
  'draw.halfBottomSuffix': ' (Separuh bawah)',
  'draw.zoomGroupAria': 'Zum carta undian',
  'draw.zoomOut': 'Zum keluar carta',
  'draw.zoomIn': 'Zum masuk carta',
  'draw.zoomReset': 'Tetap semula zum carta (kini {percent}%)',
  'draw.matchingOne': '{count} perlawanan sepadan dalam {event}{half}',
  'draw.matchingMany': '{count} perlawanan sepadan dalam {event}{half}',
  'draw.champion': 'Juara',
  'draw.winnerFallback': 'Pemenang',
  'draw.jumpToRoundAria': 'Lompat ke pusingan',
  'draw.bye': 'Bye',
  'draw.qualifier': 'Kelayakan',
  'draw.live': 'Langsung',
  'draw.notScheduled': 'Belum dijadualkan',
  'draw.eventMS': 'Perseorangan Lelaki',
  'draw.eventWS': 'Perseorangan Wanita',
  'draw.eventMD': 'Beregu Lelaki',
  'draw.eventWD': 'Beregu Wanita',
  'draw.eventXD': 'Beregu Campuran',
  'draw.qualificationSuffix': 'Kelayakan',
  'draw.groupPrefix': 'Kumpulan {group}',
  'draw.roundOf': 'Pusingan {size}',
  'draw.roundOfShort': 'P{size}',
  'draw.qualRoundOf': 'Kel. Pusingan {size}',
  'draw.qualRoundOfShort': 'Kel. P{size}',
  'draw.quarterFinals': 'Suku Akhir',
  'draw.quarterFinalsShort': 'SA',
  'draw.qualQuarterFinals': 'Kel. Suku Akhir',
  'draw.qualQuarterFinalsShort': 'Kel. SA',
  'draw.semiFinals': 'Separuh Akhir',
  'draw.semiFinalsShort': 'S/A',
  'draw.qualSemiFinals': 'Kel. Separuh Akhir',
  'draw.qualSemiFinalsShort': 'Kel. S/A',
  'draw.thirdPlace': 'Tempat Ke-3',
  'draw.thirdPlaceShort': 'Ke-3',
  'draw.final': 'Akhir',
  'draw.finalShort': 'Akhir',
  'draw.qualFinal': 'Kel. Akhir',
  'draw.qualFinalShort': 'Kel. Akhir',
  'draw.roundNum': 'Pusingan {num}',
  'draw.qualRoundNum': 'Kel. Pusingan {num}',

  // Player hovercard
  'player.loading': 'Memuatkan profil BWF…',
  'player.worldRank': 'Ranking dunia',
  'player.careerHigh': 'Tertinggi kerjaya',
  'player.age': 'Umur',
  'player.plays': 'Tangan',
  'player.rightHanded': 'Tangan kanan',
  'player.leftHanded': 'Tangan kiri',
  'player.height': 'Ketinggian',
  'player.heightUnit': '{cm} cm',
  'player.residence': 'Tempat tinggal',
  'player.birthplace': 'Tempat lahir',
  'player.prizeMoney': 'Hadiah wang',
  'player.noBio': 'Tiada butiran bio BWF tambahan tersedia.',
  'player.openProfileHint': 'Klik nama untuk buka profil BWF',
  'player.openOfficialProfile': 'Buka profil rasmi BWF',
  'player.close': 'Tutup butiran pemain',
  'player.loadError': 'Tidak dapat memuatkan butiran pemain BWF.',
  'player.retry': 'Cuba lagi',

  // Update banner
  'update.ariaLabel': 'Kemas kini aplikasi tersedia',
  'update.title': 'Kemas kini tersedia: v{version}',
  'update.message': 'Anda sedang menggunakan v{current}. Versi baharu sedia di GitHub.',
  'update.download': 'Muat turun kemas kini',
  'update.closeAria': 'Tutup notis kemas kini untuk v{version}',
}

const MESSAGES_BY_LOCALE: Record<AppLocale, MessageDictionary> = {
  en: EN_MESSAGES,
  'zh-CN': ZH_CN_MESSAGES,
  'ms-MY': MS_MY_MESSAGES,
}

export type TranslationParams = Record<string, string | number>

export function translate(locale: AppLocale, key: MessageKey, params?: TranslationParams): string {
  const dict = MESSAGES_BY_LOCALE[locale] ?? EN_MESSAGES
  const template = dict[key] ?? EN_MESSAGES[key]
  if (!params) {
    return template
  }
  return template.replace(/\{(\w+)\}/g, (full, token: string) => {
    const value = params[token]
    return value === undefined ? full : String(value)
  })
}

export function translateMatchStatus(locale: AppLocale, matchStatus: string, fallbackValue?: string): string {
  switch (matchStatus) {
    case 'F':
    case 'O':
      return translate(locale, 'status.finished')
    case 'S':
      return translate(locale, 'status.waiting')
    case 'C':
      return translate(locale, 'status.onCourt')
    case 'W':
      return translate(locale, 'status.warmup')
    case 'H':
      return translate(locale, 'status.challenge')
    case 'P':
      return translate(locale, 'status.inProgress')
    case 'N':
      return translate(locale, 'status.scheduled')
    default:
      return fallbackValue || translate(locale, 'status.scheduled')
  }
}

export function translateDrawEventName(
  locale: AppLocale,
  eventCode: string,
  rawDrawName: string,
  isQualification: boolean,
): string {
  const code = eventCode.trim().toUpperCase()
  const keyMap: Record<string, MessageKey> = {
    MS: 'draw.eventMS',
    WS: 'draw.eventWS',
    MD: 'draw.eventMD',
    WD: 'draw.eventWD',
    XD: 'draw.eventXD',
  }
  const eventKey = keyMap[code]
  if (!eventKey) {
    return rawDrawName.trim() || code || translate(locale, 'draw.subtitleOnly')
  }
  const base = translate(locale, eventKey)
  const groupMatch = /\bgroup\s+([a-z0-9]+)/i.exec(rawDrawName)
  if (groupMatch) {
    return `${base} — ${translate(locale, 'draw.groupPrefix', { group: groupMatch[1].toUpperCase() })}`
  }
  if (isQualification) {
    return `${base} — ${translate(locale, 'draw.qualificationSuffix')}`
  }
  return base
}

export function translateDrawTabLabel(
  locale: AppLocale,
  eventCode: string,
  rawDrawName: string,
  isQualification: boolean,
): string {
  const code = eventCode.trim().toUpperCase()
  const groupMatch = /\bgroup\s+([a-z0-9]+)/i.exec(rawDrawName)
  if (locale === 'zh-CN') {
    const zhMap: Record<string, string> = { MS: '男单', WS: '女单', MD: '男双', WD: '女双', XD: '混双' }
    const base = zhMap[code]
    if (base) {
      if (groupMatch) return `${base} ${groupMatch[1].toUpperCase()}组`
      return isQualification ? `${base} 资格赛` : base
    }
  }
  if (code === 'MS' || code === 'WS' || code === 'MD' || code === 'WD' || code === 'XD') {
    if (groupMatch) {
      return locale === 'ms-MY' ? `${code} Kump ${groupMatch[1].toUpperCase()}` : `${code} Grp ${groupMatch[1].toUpperCase()}`
    }
    if (isQualification) {
      return locale === 'ms-MY' ? `${code} Kel` : `${code} Q`
    }
    return code
  }
  const cleaned = rawDrawName.trim()
  if (!cleaned) {
    return code || translate(locale, 'viewSwitch.draw')
  }
  return cleaned.length > 16 ? `${cleaned.slice(0, 14)}…` : cleaned
}

export function translateRoundName(
  locale: AppLocale,
  rawRoundName: string,
  short = false,
): string {
  const name = rawRoundName.trim()
  if (!name) {
    return ''
  }
  const lower = name.toLowerCase()
  const isQual = /\bqual/i.test(lower) || /^q\d+\b/i.test(lower)

  const groupMatch = /\bgroup\s+([a-z0-9]+)/i.exec(name)
  if (groupMatch) {
    return translate(locale, 'draw.groupPrefix', { group: groupMatch[1].toUpperCase() })
  }

  const roundOfMatch = /(?:round\s+of\s+|\br)(\d+)\b/i.exec(lower)
  if (roundOfMatch) {
    const size = Number(roundOfMatch[1])
    if (size >= 2) {
      if (isQual) {
        return translate(locale, short ? 'draw.qualRoundOfShort' : 'draw.qualRoundOf', { size })
      }
      return translate(locale, short ? 'draw.roundOfShort' : 'draw.roundOf', { size })
    }
  }

  if (/\bquarter/i.test(lower) || /\bqf\b/i.test(lower)) {
    if (isQual) {
      return translate(locale, short ? 'draw.qualQuarterFinalsShort' : 'draw.qualQuarterFinals')
    }
    return translate(locale, short ? 'draw.quarterFinalsShort' : 'draw.quarterFinals')
  }
  if (/\bsemi/i.test(lower) || /\bsf\b/i.test(lower)) {
    if (isQual) {
      return translate(locale, short ? 'draw.qualSemiFinalsShort' : 'draw.qualSemiFinals')
    }
    return translate(locale, short ? 'draw.semiFinalsShort' : 'draw.semiFinals')
  }
  if (/\b(3rd|third|bronze)\b/i.test(lower)) {
    return translate(locale, short ? 'draw.thirdPlaceShort' : 'draw.thirdPlace')
  }
  if (/\bfinal/i.test(lower) || lower === 'f') {
    if (isQual) {
      return translate(locale, short ? 'draw.qualFinalShort' : 'draw.qualFinal')
    }
    return translate(locale, short ? 'draw.finalShort' : 'draw.final')
  }

  const numbered = /(?:round|q)\s*(\d+)/i.exec(lower)
  if (numbered) {
    const num = Number(numbered[1])
    return translate(locale, isQual ? 'draw.qualRoundNum' : 'draw.roundNum', { num })
  }

  return name
}

export function translatePlaceholderTeamName(locale: AppLocale, rawName: string | null | undefined): string {
  const trimmed = rawName?.trim() ?? ''
  if (!trimmed || /^tbd$/i.test(trimmed)) {
    return translate(locale, 'schedule.tbd')
  }
  if (/^bye$/i.test(trimmed)) {
    return translate(locale, 'draw.bye')
  }
  if (/^qualifier$/i.test(trimmed)) {
    return translate(locale, 'draw.qualifier')
  }
  return trimmed
}

export interface I18nContextValue {
  locale: AppLocale
  intlLocale: string
  setLocale: (next: AppLocale) => void
  t: (key: MessageKey, params?: TranslationParams) => string
}

export const I18nContext = createContext<I18nContextValue>({
  locale: 'en',
  intlLocale: 'en-US',
  setLocale: () => {},
  t: (key, params) => translate('en', key, params),
})

export function useI18n(): I18nContextValue {
  return useContext(I18nContext)
}
