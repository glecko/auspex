import { useEffect, useRef, useState, type ReactNode } from 'react'
import { dateText, daysInMonth, festivityOn, fromDayNumber, moonOn, parseDateText, toDayNumber, weekday, yearOf, yearsOfMonth } from '../../core/calendar'
import { es } from '../../ui/strings'
import { useApp } from './app'
import { Icon, Moon } from './Icon'
import { useDraft } from './useDraft'

/** The corner of every screen: today's date and moon. Opens into the day, and from there into the month. */
export function CalendarCorner() {
  const { state, dispatch, mode, go } = useApp()
  const [open, setOpen] = useState<'no' | 'day' | 'month'>('no')
  const box = useRef<HTMLDivElement>(null)
  const { calendar } = state.live
  const { today } = calendar
  const { text: festivity } = festivityOn(calendar, today)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        setOpen((was) => (was === 'no' ? 'day' : 'no'))
      } else if (e.key === 'Escape' && open !== 'no') {
        e.stopImmediatePropagation()
        setOpen(open === 'month' ? 'day' : 'no')
      }
    }
    const onPointer = (e: PointerEvent) => {
      if (open !== 'no' && !box.current?.contains(e.target as Node)) setOpen('no')
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onPointer)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onPointer)
    }
  }, [open])

  const toDay = (day: number) => dispatch({ type: 'calendar/goTo', day })
  return (
    <div className="calendar" ref={box}>
      <button className="today" data-mark aria-expanded={open !== 'no'} onClick={() => setOpen(open === 'no' ? 'day' : 'no')} title={festivity}>
        <Moon phase={moonOn(calendar, today)} />
        {es.calendar.short(fromDayNumber(today))}
        {festivity && <i className="feast" />}
      </button>
      {open === 'day' && (
        <div className="popover day" role="dialog">
          <DayHead day={today} onGo={toDay} />
          {festivity && <p className="day-feast">{festivity}</p>}
          <Sentence key={today} day={today} autoFocus />
          <button
            className="quiet"
            onClick={() => {
              setOpen(mode === 'plan' ? 'no' : 'month')
              if (mode === 'plan') go('calendar')
            }}
          >
            {es.calendar.wholeMonth}
          </button>
        </div>
      )}
      {open === 'month' && (
        <div className="month month-over" role="dialog">
          <Month
            chosen={today}
            onChoose={(day) => {
              toDay(day)
              setOpen('day')
            }}
          >
            <button className="quiet month-close" title={es.close} aria-label={es.close} onClick={() => setOpen('no')}>
              <Icon name="close" />
            </button>
          </Month>
        </div>
      )}
    </div>
  )
}

/** Planning: looking at a day, and writing on it, does not move the campaign to it. */
export function CalendarScreen() {
  const { day, chooseDay } = useApp()
  return (
    <section className="pane month">
      <Month chosen={day} onChoose={chooseDay} />
    </section>
  )
}

export function DayPlan() {
  const { state, day, chooseDay, dispatch } = useApp()
  const { startDay } = state.live.calendar
  const field = useRef<HTMLInputElement>(null)
  const setStart = (date: number) => {
    dispatch({ type: 'calendar/start', day: date })
    chooseDay(date)
  }
  return (
    <div className="day">
      <DayHead day={day} onGo={chooseDay} />
      <Festivity key={`feast-${day}`} day={day} />
      <Sentence key={day} day={day} />
      <div className="day-start">
        <form onSubmit={(e) => {
          e.preventDefault()
          const input = field.current!
          const date = parseDateText(input.value.trim())
          if (date === undefined) {
            input.setCustomValidity(es.calendar.invalidDate)
            input.reportValidity()
          } else setStart(date)
        }}>
          <label><small>{es.calendar.startDay}</small>
            <input ref={field} key={startDay} data-mark defaultValue={dateText(startDay)} placeholder={es.calendar.dateFormat} onInput={(e) => e.currentTarget.setCustomValidity('')} />
          </label>
          <button className="quiet" data-mark type="submit" aria-label={es.calendar.saveStartDay}>{es.reading.save}</button>
        </form>
        {day !== startDay && <button className="quiet" data-mark onClick={() => setStart(day)}>
          <Icon name="calendar" />{es.calendar.setStartDay}
        </button>}
      </div>
    </div>
  )
}

function DayHead({ day, onGo }: { day: number; onGo: (day: number) => void }) {
  const { state } = useApp()
  const phase = moonOn(state.live.calendar, day)
  return (
    <>
      <div className="day-head">
        <button className="quiet" title={es.calendar.previousDay} aria-label={es.calendar.previousDay} onClick={() => onGo(day - 1)}>
          <Icon name="back" />
        </button>
        <div>
          <small>{es.calendar.weekdays[weekday(day)]}</small>
          <b>{es.calendar.date(fromDayNumber(day), yearOf(fromDayNumber(day)))}</b>
        </div>
        <button className="quiet" title={es.calendar.nextDay} aria-label={es.calendar.nextDay} onClick={() => onGo(day + 1)}>
          <Icon name="forward" />
        </button>
      </div>
      <p className="day-moon">
        <Moon phase={phase} />
        {es.calendar.moon[phase]}
      </p>
    </>
  )
}

function Festivity({ day }: { day: number }) {
  const { state, dispatch } = useApp()
  const saved = festivityOn(state.live.calendar, day)
  const draft = useDraft(saved.text)
  const [yearly, setYearly] = useState(saved.text === '' || saved.yearly)
  return (
    <div className="day-festivity">
      <label>
        <small>{es.calendar.festivity}</small>
        <input
          data-mark {...draft.field}
          onChange={(e) => {
            draft.set(e.target.value)
            dispatch({ type: 'calendar/festivity', day, text: e.target.value, yearly })
          }}
        />
      </label>
      <label className="tick">
        <input
          type="checkbox" checked={yearly}
          onChange={() => {
            setYearly(!yearly)
            if (saved.text) dispatch({ type: 'calendar/festivity', day, text: saved.text, yearly: !yearly })
          }}
        />
        {es.calendar.yearly}
      </label>
    </div>
  )
}

function Sentence({ day, autoFocus = false }: { day: number; autoFocus?: boolean }) {
  const { state, dispatch } = useApp()
  const draft = useDraft(state.live.calendar.sentences[day] ?? '')
  return (
    <label>
      <small>{es.calendar.sentence}</small>
      <textarea
        data-mark autoFocus={autoFocus} rows={2} {...draft.field}
        onChange={(e) => {
          const text = e.target.value.replaceAll('\n', ' ')
          draft.set(text)
          dispatch({ type: 'calendar/sentence', day, text })
        }}
      />
    </label>
  )
}

interface MonthProps {
  chosen: number
  onChoose: (day: number) => void
  children?: ReactNode
}

function Month({ chosen, onChoose, children }: MonthProps) {
  const { state } = useApp()
  const { calendar } = state.live
  const monthOf = (day: number) => {
    const { year, month } = fromDayNumber(day)
    return { year, month }
  }
  const [shown, setShown] = useState(() => monthOf(chosen))
  const [followed, setFollowed] = useState(chosen)
  if (followed !== chosen) {
    setFollowed(chosen)
    setShown(monthOf(chosen))
  }
  const first = toDayNumber({ ...shown, day: 1 })
  const turn = (step: number) => {
    const index = shown.year * 12 + shown.month - 1 + step
    setShown({ year: Math.floor(index / 12), month: (index % 12) + 1 })
  }
  return (
    <>
      <header>
        <button className="quiet" title={es.calendar.previousMonth} aria-label={es.calendar.previousMonth} onClick={() => turn(-1)}>
          <Icon name="back" />
        </button>
        <h1>{es.calendar.month(shown.month, yearsOfMonth(shown.year, shown.month))}</h1>
        <button className="quiet" title={es.calendar.nextMonth} aria-label={es.calendar.nextMonth} onClick={() => turn(1)}>
          <Icon name="forward" />
        </button>
        {children}
      </header>
      <div className="month-grid">
        {es.calendar.weekdays.map((w) => (
          <span key={w} className="month-weekday">
            {w}
          </span>
        ))}
        {Array.from({ length: daysInMonth(shown.year, shown.month) }, (_, i) => {
          const day = first + i
          const phase = moonOn(calendar, day)
          const turns = phase !== moonOn(calendar, day - 1)
          const { text: festivity } = festivityOn(calendar, day)
          return (
            <button
              key={day} aria-current={day === chosen} data-today={day === calendar.today}
              title={[festivity, calendar.sentences[day]].filter(Boolean).join('\n')}
              style={i === 0 ? { gridColumnStart: weekday(first) + 1 } : undefined}
              onClick={() => onChoose(day)}
            >
              <span className="month-day">
                <b>{i + 1}</b>
                {turns && <Moon phase={phase} />}
                {festivity && <em>{festivity}</em>}
              </span>
              <span className="month-sentence">{calendar.sentences[day]}</span>
            </button>
          )
        })}
      </div>
    </>
  )
}
