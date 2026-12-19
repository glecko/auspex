import { appRules } from './rules'

/** In-game dates use the Julian calendar, stored as Julian day numbers. Files write them with the year changing on 1 January. */

export interface GameDate {
  year: number
  /** 1 to 12 */
  month: number
  day: number
}

const div = Math.floor

export function toDayNumber({ year, month, day }: GameDate): number {
  const a = div((14 - month) / 12)
  const y = year + 4800 - a
  const m = month + 12 * a - 3
  return day + div((153 * m + 2) / 5) + 365 * y + div(y / 4) - 32083
}

export function fromDayNumber(dayNumber: number): GameDate {
  const c = dayNumber + 32082
  const d = div((4 * c + 3) / 1461)
  const e = c - div((1461 * d) / 4)
  const m = div((5 * e + 2) / 153)
  return { day: e - div((153 * m + 2) / 5) + 1, month: m + 3 - 12 * div(m / 10), year: d - 4800 + div(m / 10) }
}

export function dateText(dayNumber: number): string {
  const { year, month, day } = fromDayNumber(dayNumber)
  return [String(year).padStart(4, '0'), String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-')
}

export function parseDateText(text: string): number | undefined {
  const match = /^(\d{1,4})-(\d{1,2})-(\d{1,2})$/.exec(text)
  if (!match) return undefined
  const date = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) }
  const number = toDayNumber(date)
  const actual = fromDayNumber(number)
  if (date.year === actual.year && date.month === actual.month && date.day === actual.day) return number
}

/** The year as it was said then, when it changed on the day the rules give, such as 25 March. */
export function yearOf({ year, month, day }: GameDate): number {
  const begins = appRules.yearBegins
  return month < begins.month || (month === begins.month && day < begins.day) ? year - 1 : year
}

/** The years a month belongs to: two for the one in which the year changes. */
export const yearsOfMonth = (year: number, month: number): number[] =>
  [...new Set([yearOf({ year, month, day: 1 }), yearOf({ year, month, day: daysInMonth(year, month) })])]

/** 0 is Monday. */
export const weekday = (dayNumber: number): number => dayNumber % 7

export const daysInMonth = (year: number, month: number): number =>
  toDayNumber(month === 12 ? { year: year + 1, month: 1, day: 1 } : { year, month: month + 1, day: 1 }) -
  toDayNumber({ year, month, day: 1 })

export const MOON_PHASES = ['nueva', 'creciente', 'llena', 'menguante'] as const
export type MoonPhase = (typeof MOON_PHASES)[number]

export interface CalendarState {
  today: number
  startDay: number
  /** A day on which a new moon week begins. Every other day's phase follows from it. */
  newMoon: number
  sentences: Record<number, string>
  /** Keyed by day number, or by "month-day" when repeated every year. */
  festivities: Record<string, string>
}

export const moonOn = (calendar: CalendarState, day: number): MoonPhase =>
  MOON_PHASES[((div((day - calendar.newMoon) / 7) % 4) + 4) % 4]!

export const yearlyKey = (day: number): string => {
  const { month, day: d } = fromDayNumber(day)
  return `${month}-${d}`
}

/** What is special about a day. Something written for that very day wins over what comes back every year. */
export function festivityOn({ festivities }: CalendarState, day: number): { text: string; yearly: boolean } {
  const once = festivities[day]
  const text = once ?? festivities[yearlyKey(day)]
  return { text: text ?? '', yearly: once === undefined && text !== undefined }
}
