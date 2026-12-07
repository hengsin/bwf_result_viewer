import { useI18n } from '../lib/i18n'
import type { IsoWeekOption, WeekDayOption } from '../lib/time'

interface WeekDateSelectorProps {
  week: IsoWeekOption
  days: WeekDayOption[]
  selectedDate: string | null
  onSelectDate: (isoDate: string) => void
}

export function WeekDateSelector({ week, days, selectedDate, onSelectDate }: WeekDateSelectorProps) {
  const { t } = useI18n()
  const groupAriaLabel = week.isCurrent
    ? t('weekDate.selectCurrentWeek')
    : t('weekDate.selectWeek', { week: week.week, year: week.weekYear })

  return (
    <div className="control-row week-selector">
      <div className="week-day-grid" role="group" aria-label={groupAriaLabel}>
        {days.map((day) => {
          const isSelected = selectedDate === day.isoDate
          return (
            <button
              key={day.isoDate}
              type="button"
              title={day.isoDate}
              className={`week-day-btn${isSelected ? ' is-active' : ''}${day.isToday ? ' is-today' : ''}`}
              aria-pressed={isSelected}
              onClick={() => onSelectDate(day.isoDate)}
            >
              <span className="week-day-top">
                <span className="week-day-name">{day.weekdayShort}</span>
                {day.isToday ? <span className="week-today-badge">{t('weekDate.today')}</span> : null}
              </span>
              <time className="week-day-date" dateTime={day.isoDate}>
                {day.shortDateLabel}
              </time>
            </button>
          )
        })}
      </div>
    </div>
  )
}
