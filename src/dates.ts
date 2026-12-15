import { formatInTimeZone, fromZonedTime } from 'date-fns-tz'

export const practiceTimeZone = import.meta.env['VITE_MINDNESS_TIME_ZONE'] || 'America/Sao_Paulo'

const longDate = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
})
const shortDate = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric', month: 'short', timeZone: 'UTC',
})
const monthLabel = new Intl.DateTimeFormat('pt-BR', {
  month: 'long', year: 'numeric', timeZone: 'UTC',
})
const weekdayLabel = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'UTC' })

// Dates without a time use UTC for calendar arithmetic. Sessions use the practice time zone.
const calendarDate = (day: string) => new Date(`${day}T00:00:00Z`)
const calendarKey = (date: Date) => date.toISOString().slice(0, 10)
const weekday = (day: string) => (calendarDate(day).getUTCDay() + 6) % 7

export const dayOf = (date: Date | string) => formatInTimeZone(date, practiceTimeZone, 'yyyy-MM-dd')
export const timeOf = (date: Date | string) => formatInTimeZone(date, practiceTimeZone, 'HH:mm')
export const atTime = (day: string, time = '00:00') => fromZonedTime(`${day}T${time}:00`, practiceTimeZone)
export const describeDay = (day: string) => longDate.format(calendarDate(day))
export const describeShortDay = (day: string) => shortDate.format(calendarDate(day)).replace('.', '')
export const describeWeekday = (day: string) => weekdayLabel.format(calendarDate(day)).replace('.', '')
export const describeMonth = (day: string) => monthLabel.format(calendarDate(day))
export const dayNumber = (day: string) => calendarDate(day).getUTCDate()
export const capitalized = (word: string) => word.charAt(0).toLocaleUpperCase('pt-BR') + word.slice(1)

export function addDays(day: string, offset: number) {
  const date = calendarDate(day)
  date.setUTCDate(date.getUTCDate() + offset)
  return calendarKey(date)
}

export function addMonths(month: string, offset: number) {
  const date = calendarDate(`${month.slice(0, 7)}-01`)
  date.setUTCMonth(date.getUTCMonth() + offset)
  return calendarKey(date)
}

export const startOfWeek = (day: string) => addDays(day, -weekday(day))

export function weekDays(start: string) {
  return Array.from({ length: 7 }, (_, index) => addDays(start, index))
}

export function describeWeek(start: string) {
  const end = addDays(start, 6)
  const first = start.slice(0, 7) === end.slice(0, 7) ? dayNumber(start) : describeShortDay(start)
  return `${first} a ${describeShortDay(end)}`
}

export function describeTimeRange(startsAt: string, endsAt: string) {
  return `${timeOf(startsAt)} – ${timeOf(endsAt)}`
}

export function greeting(now: Date) {
  const hour = Number(timeOf(now).slice(0, 2))
  if (hour < 12) return 'Bom dia'
  if (hour < 18) return 'Boa tarde'
  return 'Boa noite'
}
