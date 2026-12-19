import { useEffect, useRef } from 'react'
import { actionOf } from '../../../wod_system/src/creatures'
import type { Power } from '../../../wod_system/src/model'
import { powerReference, type PowerReference } from '../../../wod_system/src/rules'
import { es } from '../../ui/strings'
import { BookText } from '../shared/BookText'
import { useApp } from './app'
import { Icon } from './Icon'
import { Blocks, type TextHandlers } from './Text'

export function referenceLabel({ kind, group, power }: PowerReference) {
  const label = kind === 'ritual' ? `${es.powerReference.ritual} · ${group}`
    : kind === 'combination' ? es.powerReference.combination : kind === 'attack' ? es.powerReference.attack : group
  return power.level === undefined ? label : `${label} · ${es.powerReference.level(power.level)}`
}

export function PowerName({ power, icon = false }: { power: Power; icon?: boolean }) {
  const { look } = useApp()
  if (!power.reference) return icon ? null : <span className="power-name">{power.name}</span>
  const key = power.reference
  const label = es.powerReference.read(power.name)
  return (
    <button
      type="button" className={icon ? 'tool power-reference-tool' : 'power-name power-reference-link'} data-mark
      title={label} aria-label={icon ? label : undefined} onClick={() => look({ type: 'power', key }, true)}
    >
      {icon ? <Icon name="book" /> : power.name}
    </button>
  )
}

/** What using it takes of the turn. */
export function PowerActionLabel({ power }: { power: Power }) {
  const action = actionOf(power)
  return <small className="power-action" data-action={action} title={es.powerAction.hints[action]}>{es.powerAction.names[action]}</small>
}

export function PowerReferenceCard({ reference }: { reference: string }) {
  const { state, dispatch, open, look } = useApp()
  const handlers: TextHandlers = { stacked: true, onPage: (id) => open(id), onCheck: (check) => look({ type: 'odds', check }, true) }
  const heading = useRef<HTMLHeadingElement>(null)
  const entry = powerReference(reference)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [reference])
  if (!entry) return <p className="hint">{es.missing}</p>
  const { name, bookText, customRules, effect, requires } = entry.power
  const { tv } = state.live
  const on = !tv.blank && tv.rule?.key === reference
  return (
    <article className="power-reference-card">
      <span className="over">{referenceLabel(entry)}</span>
      <div className="heading-line">
        <h1 ref={heading} tabIndex={-1}>{name}</h1>
        {(bookText || customRules) && (
          <button
            className="to-tv" data-mark data-live={on} data-text
            onClick={() => dispatch(on ? { type: 'tv/clear' } : { type: 'tv/rule', key: reference })}
          >
            <Icon name="tv" />{on ? es.tv.onTv : es.tv.toTv}
          </button>
        )}
      </div>
      <p className="hint">{es.powerAction.hints[actionOf(entry.power)]}</p>
      {requires?.length ? <p className="hint">{es.powerReference.requires}: {requires.join(' · ')}</p> : null}
      {effect && <p className="power-reference-effect">{effect}</p>}
      {customRules && (
        <>
          <small className="hint">{es.powerReference.customRules}</small>
          <div className="power-reference-custom"><Blocks body={customRules} handlers={handlers} /></div>
        </>
      )}
      {bookText ? (
        <>
          <small className="hint">{es.powerReference.bookText}</small>
          <div className="power-reference-text"><BookText text={bookText} /></div>
        </>
      ) : !customRules && <p className="hint">{es.powerReference.noText}</p>}
    </article>
  )
}
