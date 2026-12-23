import { useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { rules } from '../../../wod_system/src/rules'
import { otherTraits, sheetOf, traitKind, virtuesOf } from '../../../wod_system/src/traits'
import { clanDisciplinesOf } from '../../../wod_system/src/xp'
import { es } from '../../ui/strings'
import { Combo } from './Fields'

interface SheetBandProps {
  title: string
  headings: readonly string[]
  children: ReactNode[]
}

/** One band of the sheet, with its ornament and its three columns. */
export const SheetBand = ({ title, headings, children }: SheetBandProps) => (
  <section className="band">
    <h2 className="band-title">{title}</h2>
    <div className="band-columns">
      {children.map((column, i) => (
        <div key={headings[i]}>
          <h3>{headings[i]}</h3>
          {column}
        </div>
      ))}
    </div>
  </section>
)

interface TraitBandsProps {
  traits: Record<string, number>
  /** Its disciplines and abilities are shown even without any point. */
  clan?: string
  row: (trait: string, max?: number) => ReactNode
  /** A discipline outside the clan. */
  learn: ReactNode
  garou?: boolean
}

/** The printed sheet: attributes, abilities and advantages, three columns each. */
export function TraitBands({ traits, clan, row, learn, garou }: TraitBandsProps) {
  const sheet = sheetOf(garou, clan, traits)
  const disciplines = [...new Set([...clanDisciplinesOf(clan ?? ''), ...otherTraits(traits).filter((t) => traits[t])])]
  const [first, ...pools] = sheet.pools
  const advantages: [string, ReactNode][] = [
    ...(sheet.disciplines ? [[es.sheet.disciplines, <>{disciplines.map((t) => row(t))}{learn}</>] as [string, ReactNode]] : []),
    // Whatever is not on this sheet stays in sight.
    ...(first ? [[first, <>{row(first, 10)}{!sheet.disciplines && disciplines.map((t) => row(t))}</>] as [string, ReactNode]] : []),
    ...pools.map((t): [string, ReactNode] => [t, row(t, 10)]),
    [es.sheet.willpower, row(rules.willpower, 10)],
    ...(sheet.virtues ? [[es.sheet.virtues, virtuesOf(traits).map((t) => row(t, 5))] as [string, ReactNode]] : []),
  ]
  return (
    <>
      <SheetBand title={es.sheet.attributes} headings={sheet.attributes.map(({ title }) => title)}>
        {sheet.attributes.map(({ traits }) => traits.map((t) => row(t)))}
      </SheetBand>
      <SheetBand title={es.sheet.abilities} headings={sheet.abilities.map(({ title }) => title)}>
        {sheet.abilities.map(({ traits }) => traits.map((t) => row(t)))}
      </SheetBand>
      <SheetBand title={es.sheet.advantages} headings={advantages.map(([title]) => title)}>
        {advantages.map(([, column]) => column)}
      </SheetBand>
    </>
  )
}

/** A discipline that is not shown yet, from the rules or by any other name. */
export function Learn({ traits, clan, hint, onLearn }: { traits: Record<string, number>; clan: string[]; hint?: (trait: string) => string; onLearn: (trait: string) => void }) {
  const options = rules.disciplines.map((d) => d.name).filter((name) => !traits[name] && !clan.includes(name)).sort((a, b) => a.localeCompare(b, 'es'))
  return (
    <Combo
      label={es.sheet.learn} free options={options.map((value) => ({ value, hint: hint?.(value) }))}
      onPick={(name) => {
        if (!traitKind(name) && !traits[name]) onLearn(name)
      }}
    />
  )
}

interface PipsProps {
  label: string
  value: number
  max: number
  onSet: (to: number) => void
  onAim: (to: number | null) => void
}

/** Filled in as on paper: touching an empty one fills up to it, touching the last filled one empties it. Each says its own number. */
const Pips = ({ label, value, max, onSet, onAim }: PipsProps) => (
  <span className="pips" style={{ '--max': max } as CSSProperties} onPointerLeave={() => onAim(null)}>
    {Array.from({ length: max }, (_, i) => {
      const to = i + 1 === value ? i : i + 1
      return (
        <button
          key={i} type="button" tabIndex={-1} data-on={i < value} title={es.sheet.score(label, i + 1)} aria-label={es.sheet.score(label, to)}
          onPointerEnter={() => onAim(to)} onClick={() => onSet(to)}
        />
      )
    })}
  </span>
)

interface TraitRowProps {
  trait: string
  score: number
  max: number
  /** Said before paying. Missing when it costs nothing. */
  price?: (to: number) => string
  /** Some power of theirs rolls it. */
  used?: boolean
  onSet: (to: number) => void
}

/** A trait and its dots. The price shows before paying, and paying is one touch. */
export function TraitRow({ trait, score, max, price, used, onSet }: TraitRowProps) {
  const [aim, setAim] = useState<number | null>(null)
  const limit = Math.max(max, score)
  const target = aim ?? Math.min(limit, score + 1)
  const set = (to: number) => {
    if (to >= 0 && to <= limit && to !== score) onSet(to)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.altKey || e.ctrlKey) return
    const step = { ArrowRight: 1, '+': 1, ArrowLeft: -1, '-': -1 }[e.key]
    const move = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (step) set(score + step)
    // On the sheet of a player a number goes to a screen.
    else if (/^\d$/.test(e.key) && e.currentTarget.closest('.npc-editor')) set(Math.min(limit, Number(e.key)))
    else if (move) {
      const rows = [...document.querySelectorAll<HTMLElement>('.trait')]
      rows[rows.indexOf(e.currentTarget) + move]?.focus()
    } else return
    e.preventDefault()
  }
  return (
    <div
      className="trait" data-kind={traitKind(trait)} data-empty={score === 0} data-used={used || undefined} tabIndex={0} role="spinbutton"
      aria-label={trait} aria-valuenow={score} aria-valuemin={0} aria-valuemax={limit}
      onKeyDown={onKeyDown} onClick={(e) => e.currentTarget.focus()}
    >
      <span className="trait-name" title={trait}>{trait}</span>
      {price && target !== score && (
        <button type="button" className="trait-price" tabIndex={-1} title={es.sheet.raise(trait)} aria-label={es.sheet.raise(trait)} onClick={() => set(target)}>
          {price(target)}
        </button>
      )}
      <Pips label={trait} value={score} max={limit} onSet={set} onAim={setAim} />
    </div>
  )
}
