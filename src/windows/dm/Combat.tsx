import { useEffect, useRef, useState } from 'react'
import { activeConditions, getActor, type Actor } from '../../core/creatures'
import type { Combat, Combatant, Fight, Id, Turn, Visibility } from '../../core/model'
import {
  powerEffect, NATURAL, absorption, canPay, hasCost, initiative, isInitiativeDie, poolMaximum, powersOf, shieldOf, startingForm, trackOf, type FormChoice,
} from '../../../wod_system/src/creatures'
import { garouShapes, lostTheWolf, SHIFT_AT_ONCE, shiftOf, wakeDifficulty } from '../../../wod_system/src/garou'
import { leastSevere } from '../../../wod_system/src/health'
import { rules } from '../../../wod_system/src/rules'
import { linksFrom } from '../../core/markdown'
import { sameCall } from '../../core/summons'
import { es } from '../../ui/strings'
import { useApp } from './app'
import { Icon, type IconName } from './Icon'
import { NpcPicker, summonOffers, type Offer } from './People'
import { PowerActionLabel, PowerName } from './PowerReference'
import { Powers, costLabel } from './Powers'
import { Vitals } from './Vitals'

const LEVELS: Visibility[] = [1, 2, 3, 4]
const LEVEL_ICONS: Record<Visibility, IconName> = { 1: 'absent', 2: 'unknown', 3: 'present', 4: 'portrait' }

const titleOf = (combat: Combat) => combat.title || es.combat.improvised
const actingIn = (combat: Combat) => combat.combatants[combat.order.find((t) => t.id === combat.current)?.combatant ?? '']

export function CombatScreen() {
  const { combat } = useApp().state.live
  return (
    <section className="pane">
      {!combat ? <Prepared /> : combat.phase === 'initiative' ? <Initiative combat={combat} /> : <Running combat={combat} />}
    </section>
  )
}

/** Beside the turns: who acts and with what. Before that, who could join. */
export function CombatPanel() {
  const { state, selected } = useApp()
  const { combat } = state.live
  if (!combat || combat.phase === 'initiative') return <Recruit />
  const acting = actingIn(combat)
  const chosen = selected && selected !== acting?.id ? combat.combatants[selected] : undefined
  return (
    <>
      {acting && <Fighter key={acting.id} who={acting} combat={combat} label={es.combat.acting} />}
      {chosen && <Fighter key={chosen.id} who={chosen} combat={combat} label={es.combat.chosen} />}
    </>
  )
}

// --- Before the fight -------------------------------------------------------------------------

/** Fights written beforehand. Those of the current session come first. */
function Prepared() {
  const { state, dispatch, findNames, thumbUrl } = useApp()
  const { campaign } = state
  const session = campaign.pages[campaign.currentSession]
  const mentioned = new Set(session ? linksFrom(session.body, findNames).flatMap((l) => (l.kind === 'fight' ? [l.id] : [])) : [])
  const fights = Object.values(campaign.fights).sort((a, b) => Number(mentioned.has(b.id)) - Number(mentioned.has(a.id)))
  const enemies = (fight: Fight) => {
    const count = new Map<Id, number>()
    for (const { npc } of fight.enemies) count.set(npc, (count.get(npc) ?? 0) + 1)
    return [...count].flatMap(([id, n]) => (campaign.npcs[id] ? [{ npc: campaign.npcs[id], n }] : []))
  }
  return (
    <div className="prepared">
      <h1>{es.combat.prepared}</h1>
      {fights.length === 0 && <p className="hint">{es.plan.chooseFight}</p>}
      <ul>
        {fights.map((fight) => (
          <li key={fight.id}>
            <button data-mark onClick={() => dispatch({ type: 'combat/prepare', fight: fight.id })}>
              <span className="prepared-faces">
                {enemies(fight).map(({ npc }) => (
                  <span key={npc.id} className="face">
                    {npc.portrait && <img src={thumbUrl(npc.portrait)} alt="" />}
                  </span>
                ))}
              </span>
              <b>{fight.title}</b>
              <small>{enemies(fight).map(({ npc, n }) => (n > 1 ? `${n} × ${npc.name}` : npc.name)).join(', ')}</small>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Planned reinforcements first, then what those who fight can summon, and then the remaining NPCs. */
function Recruit({ autoFocus }: { autoFocus?: boolean }) {
  const { state, dispatch } = useApp()
  const { combat } = state.live
  const fighting = Object.values(combat?.combatants ?? {})
  const planned = state.campaign.fights[combat?.fight ?? '']?.enemies.filter((e) => e.reinforcement) ?? []
  const reinforcements = planned
    .filter((e, i) => planned.findIndex((other) => other.npc === e.npc && sameCall(other, e)) === i)
    .map(({ npc, by, boost }): Offer => ({ npc, called: { by, boost }, note: es.combat.reinforcement }))
  const participants = combat ? fighting.map((c) => c.ref) : state.campaign.players.map((p) => p.id)
  return (
    <NpcPicker
      {...(!combat && { title: es.combat.improvise, hint: es.combat.improviseHint })} autoFocus={autoFocus}
      first={[...reinforcements, ...summonOffers(state, participants)]}
      taken={fighting.filter((c) => !c.player).map(({ ref, by, boost }) => ({ npc: ref, by, boost }))}
      onAdd={(npc, called) => dispatch({ type: 'combat/add', npc, called })}
    />
  )
}

/** How much of somebody the players see. */
export const VisibilityChoice = ({ value, onChange }: { value: Visibility; onChange: (value: Visibility) => void }) => (
  <span className="visibility" role="group">
    {LEVELS.map((v) => (
      <button key={v} type="button" data-level={v} title={es.combat.visibility[v]} aria-label={es.combat.visibility[v]} aria-pressed={value === v} onClick={() => onChange(v)}>
        <Icon name={LEVEL_ICONS[v]} />
      </button>
    ))}
  </span>
)

/** The form somebody starts a fight in. Nothing for whoever has only one. */
export function StartingForm({ forms, value, name, onChange }: { forms: FormChoice[]; value?: string; name: string; onChange: (form: string) => void }) {
  if (forms.length === 0) return null
  const label = es.combat.startingForm(name)
  return (
    <select className="starting-form" data-mark title={label} aria-label={label} value={value ?? NATURAL} onChange={(e) => onChange(e.target.value)}>
      <option value={NATURAL}>{es.npc.ownForm}</option>
      {forms.map((f) => <option key={f.name} value={f.name}>{f.name}</option>)}
    </select>
  )
}

function VisibilityControl({ who }: { who: Combatant }) {
  const { dispatch } = useApp()
  return <VisibilityChoice value={who.visibility} onChange={(visibility) => dispatch({ type: 'combat/visibility', combatant: who.id, visibility })} />
}

/** Real dice may be written for anybody; the app adds the rest and rolls whatever is left empty. */
function Initiative({ combat }: { combat: Combat }) {
  const { state, dispatch, thumbUrl } = useApp()
  const [dice, setDice] = useState<Record<Id, string>>({})
  const form = useRef<HTMLFormElement>(null)
  const all = Object.values(combat.combatants)
  const players = all.filter((c) => c.player)
  const enemies = all.filter((c) => !c.player)
  // In the order of the inputs.
  const rolled = [...players, ...enemies]
  const invalid = (id: Id) => {
    const text = dice[id]?.trim() ?? ''
    const value = Number(text)
    return text !== '' && (String(value) !== text || !isInitiativeDie(value))
  }
  const face = (id: Id) => {
    const portrait = getActor(state, id)?.portrait
    return <span className="face">{portrait && <img src={thumbUrl(portrait)} alt="" />}</span>
  }
  const withdraw = (c: Combatant) => (
    <button type="button" className="quiet withdraw" tabIndex={-1} title={es.combat.withdraw(c.name)} aria-label={es.combat.withdraw(c.name)} onClick={() => dispatch({ type: 'combat/withdraw', combatant: c.id })}>
      <Icon name="close" />
    </button>
  )
  const begin = () => {
    const bad = rolled.findIndex(({ id }) => invalid(id))
    if (bad >= 0) return form.current?.querySelectorAll('input')[bad]?.focus()
    const entered = rolled.flatMap(({ id }) => dice[id]?.trim() ? [[id, Number(dice[id])] as const] : [])
    dispatch({ type: 'combat/begin', dice: Object.fromEntries(entered) })
  }
  const formOf = (c: Combatant) => {
    const actor = getActor(state, c.id)!
    return (
      <StartingForm
        forms={actor.forms} value={actor.form?.name} name={c.name}
        onChange={(name) => dispatch({ type: 'combat/startForm', combatant: c.id, form: startingForm(actor.forms, name) })}
      />
    )
  }
  /** The die, and the total once there is one. */
  const die = (c: Combatant, first = false) => {
    const { stats } = getActor(state, c.id)!
    const value = Number(dice[c.id])
    return (
      <>
        <input
          autoFocus={first} inputMode="numeric" value={dice[c.id] ?? ''} aria-label={es.combat.die(c.name)}
          aria-invalid={invalid(c.id)} aria-describedby={invalid(c.id) ? 'die-error' : undefined}
          onChange={(e) => setDice({ ...dice, [c.id]: e.target.value })}
        />
        <b>{value && !invalid(c.id) ? initiative(stats, value) : ''}</b>
      </>
    )
  }
  return (
    <form
      ref={form} className="initiative"
      onSubmit={(e) => {
        e.preventDefault()
        const inputs = [...form.current!.querySelectorAll('input')]
        const next = inputs[inputs.indexOf(document.activeElement as HTMLInputElement) + 1]
        if (document.activeElement instanceof HTMLInputElement && next) next.focus()
        else begin()
      }}
    >
      <h1>{titleOf(combat)}</h1>
      <p className="hint">{es.combat.diceHint}</p>
      {rolled.some(({ id }) => invalid(id)) && <p className="initiative-error" role="alert" id="die-error"><Icon name="alert" />{es.combat.dieError}</p>}
      <div className="initiative-sides">
        <div>
          {players.map((c, i) => (
            <div key={c.id} className="initiative-row">
              {face(c.id)}
              <span>{c.name}</span>
              {formOf(c)}
              {die(c, i === 0)}
              {withdraw(c)}
            </div>
          ))}
        </div>
        <div>
          {enemies.map((c) => (
            <div key={c.id} className="initiative-row">
              {face(c.id)}
              <span>{c.name}</span>
              <VisibilityControl who={c} />
              {formOf(c)}
              {die(c, players.length === 0 && c === enemies[0])}
              {withdraw(c)}
            </div>
          ))}
        </div>
      </div>
      <div className="initiative-go">
        <button type="button" className="primary" data-mark disabled={all.length === 0} onClick={begin}>
          {es.combat.begin}
        </button>
        <button type="button" className="quiet" data-mark onClick={() => dispatch({ type: 'combat/end' })}>
          {es.combat.cancel}
        </button>
      </div>
    </form>
  )
}

// --- The fight --------------------------------------------------------------------------------

function Running({ combat }: { combat: Combat }) {
  const { state, dispatch, selected } = useApp()
  const list = useRef<HTMLOListElement>(null)
  const [dragged, setDragged] = useState<Id | null>(null)
  const [adding, setAdding] = useState(false)

  useEffect(() => {
    list.current?.querySelector('[data-current=true]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [combat.current])
  useEffect(() => {
    if (selected) list.current?.querySelector('[data-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  return (
    <div className="fight">
      <header className="fight-head">
        <h1>{titleOf(combat)}</h1>
        <b className="round">{es.combat.round(combat.round)}</b>
        <button className="quiet" data-mark onClick={() => dispatch({ type: 'combat/end' })}>
          {es.combat.end}
        </button>
        <button className="primary" data-mark onClick={() => dispatch({ type: 'combat/next' })}>
          {es.combat.next} <kbd>{es.combat.space}</kbd>
        </button>
      </header>
      {/* Rabia and Gnosis take two more columns, for everybody so that the columns line up. */}
      <ol className="turns" ref={list} data-pools={Object.keys(combat.combatants).some((id) => getActor(state, id)?.stats.garou)}>
        {combat.order.map((turn, i) => (
          <TurnRow
            key={turn.id} turn={turn} combat={combat}
            extra={combat.order.findIndex((t) => t.combatant === turn.combatant) !== i}
            dragging={dragged === turn.id}
            onDrag={setDragged}
            onDrop={() => {
              if (dragged && dragged !== turn.id) dispatch({ type: 'combat/move', turn: dragged, to: i })
              setDragged(null)
            }}
          />
        ))}
      </ol>
      {/* Whoever joins goes to the end of the table, so that is where they are added. */}
      <div className="recruit">
        <button className="quiet recruit-toggle" data-mark aria-expanded={adding} onClick={() => setAdding(!adding)}>
          <Icon name={adding ? 'close' : 'plus'} />
          {adding ? es.close : es.combat.add}
        </button>
        {adding && <Recruit autoFocus />}
      </div>
      {/* Over the end of the list, so that a warning never moves a row from under the pointer. */}
      <div className="notices" role="status">
        {combat.notices.map((notice) => (
          <button key={notice.id} className="notice" title={es.close} onClick={() => dispatch({ type: 'combat/dismiss', notice: notice.id })}>
            {es.combat.notice(notice)}
            <Icon name="close" />
          </button>
        ))}
      </div>
    </div>
  )
}

interface TurnRowProps {
  turn: Turn
  combat: Combat
  /** The same combatant acting again this round. */
  extra: boolean
  dragging: boolean
  onDrag: (turn: Id | null) => void
  onDrop: () => void
}

function TurnRow({ turn, combat, extra, dragging, onDrag, onDrop }: TurnRowProps) {
  const { state, dispatch, selected, select, thumbUrl } = useApp()
  const who = combat.combatants[turn.combatant]!
  const actor = getActor(state, who.id)!
  // A long name may be cut, but never the number that tells one wolf from another.
  const [, label = who.name, number = ''] = /^(.*?)(\s\d+)?$/.exec(who.name) ?? []
  const chosen = selected === who.id && !extra
  const healthLabel = who.showHealth ? es.combat.hideHealth : es.combat.showHealth
  const { stamina, fortitude } = absorption(actor.stats)
  const shield = shieldOf(actor.stats)
  return (
    <li
      className="turn" data-current={combat.current === turn.id} data-selected={chosen} data-out={actor.condition.out}
      data-hidden={!who.player && who.visibility === 1} data-dragging={dragging}
      onDragOver={(e) => e.preventDefault()} onDrop={onDrop}
      onClick={(e) => {
        if (!(e.target as HTMLElement).closest('button, a')) select(chosen ? null : who.id)
      }}
    >
      <span className="face" draggable onDragStart={() => onDrag(turn.id)} onDragEnd={() => onDrag(null)}>
        {actor.portrait && <img src={thumbUrl(actor.portrait)} alt="" draggable={false} />}
      </span>
      {/* Choosing the row: the link is on the chosen one's name, below. */}
      <span className="turn-who" title={who.name}>
        <span>{label}</span>
        {number}
      </span>
      {!extra && (
        <>
          <Vitals actor={actor} mini={false}>
            {!who.player && (
              <button
                className="show-health" aria-pressed={who.showHealth} title={healthLabel} aria-label={healthLabel}
                onClick={() => dispatch({ type: 'combat/showHealth', combatant: who.id })}
              >
                <Icon name={who.showHealth ? 'eye' : 'eyeOff'} />
              </button>
            )}
          </Vitals>
          <span className="turn-absorption" role="img" aria-label={es.combat.absorptionHint(stamina, fortitude)} title={es.combat.absorptionHint(stamina, fortitude)}>
            <Icon name="armor" />
            <span><b>{stamina}</b>{fortitude > 0 && ` ${es.combat.fortitudeBonus(fortitude)}`}</span>
            {shield > 0 && (
              <span className="turn-shield" title={es.combat.shieldHint(shield)} aria-label={es.combat.shieldHint(shield)}>
                <Icon name="shield" /><b>{shield}</b>
              </span>
            )}
          </span>
        </>
      )}
      {!extra && !who.player && <VisibilityControl who={who} />}
      {!extra && <Conditions who={who} />}
    </li>
  )
}

/** What somebody is suffering and for how many of their own turns. */
function Conditions({ who }: { who: Combatant }) {
  const { dispatch } = useApp()
  const active = activeConditions(who)
  if (active.length === 0) return null
  return (
    <ul className="conditions">
      {active.map(({ id, text, left }) => (
        <li key={id}>
          <span title={text}>{text}</span> <small>{es.combat.turnsLeft(left)}</small>
          <button title={es.combat.endCondition(text)} aria-label={es.combat.endCondition(text)} onClick={() => dispatch({ type: 'combat/endCondition', combatant: who.id, condition: id })}>
            <Icon name="close" />
          </button>
        </li>
      ))}
    </ul>
  )
}

function AddCondition({ who }: { who: Combatant }) {
  const { dispatch } = useApp()
  const [text, setText] = useState('')
  const [turns, setTurns] = useState('')
  const count = useRef<HTMLInputElement>(null)
  return (
    <form
      className="add-condition"
      onSubmit={(e) => {
        e.preventDefault()
        if (!text.trim()) return
        if (!Number(turns)) return count.current?.focus()
        dispatch({ type: 'combat/condition', combatant: who.id, text, turns: Number(turns) })
        setText('')
        setTurns('')
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      }}
    >
      <input data-mark value={text} placeholder={es.combat.condition} aria-label={es.combat.condition} spellCheck={false} onChange={(e) => setText(e.target.value)} />
      <input ref={count} value={turns} inputMode="numeric" maxLength={2} placeholder={es.combat.turns} aria-label={es.combat.turns} onChange={(e) => setTurns(e.target.value.replace(/\D/g, ''))} />
      <button className="quiet" hidden={!text.trim() || !Number(turns)} title={es.combat.condition} aria-label={es.combat.condition}>
        <Icon name="plus" />
      </button>
    </form>
  )
}

/** One combatant up close: form, powers with their final pools, and what can be changed about the turn. */
function Fighter({ who, combat, label }: { who: Combatant; combat: Combat; label: string }) {
  const { state, dispatch, look, openSheet, thumbUrl } = useApp()
  const actor = getActor(state, who.id)!
  const { players, npcs } = state.campaign
  const hidden = (who.player ? players.find((p) => p.id === who.ref) : npcs[who.ref])?.hiddenCombatPowers
  const powers = powersOf(actor.stats).filter(({ name }) => !hidden?.includes(name))
  const acting = combat.order.find((t) => t.id === combat.current)
  const turn = acting?.combatant === who.id ? acting : combat.order.find((t) => t.combatant === who.id)
  const at = combat.order.findIndex((t) => t.id === turn?.id)
  return (
    <section className="fighter" data-acting={acting?.combatant === who.id}>
      <header>
        <span className="face">{actor.portrait && <img src={thumbUrl(actor.portrait)} alt="" />}</span>
        <div>
          <small>{[label, who.boost && es.combat.boosted(who.boost)].filter(Boolean).join(' · ')}</small>
          <h2>
            <a data-mark role="link" tabIndex={0} onClick={() => (who.player ? openSheet(who.ref) : look({ type: 'npc', id: who.ref }))}>
              {who.name}
            </a>
          </h2>
        </div>
      </header>
      <GarouFall key={who.id} actor={actor} />
      <CombatForms actor={actor} />
      <Powers powers={powers} actor={actor} onPay={(p) => p.cost && dispatch({ type: 'pay', target: who.id, cost: p.cost })} />
      <AddCondition who={who} />
      {turn && (
        <div className="fighter-turn">
          <button className="quiet" onClick={() => dispatch({ type: 'combat/move', turn: turn.id, to: Math.max(0, at - 1) })}>
            <Icon name="up" />
            {es.combat.up}
          </button>
          <button className="quiet" onClick={() => dispatch({ type: 'combat/move', turn: turn.id, to: at + 1 })}>
            <Icon name="down" />
            {es.combat.down}
          </button>
          <button className="quiet" onClick={() => dispatch({ type: 'combat/ignorePenalty', combatant: who.id })}>
            {who.ignorePenalty ? es.combat.heedPenalty : es.combat.ignorePenalty}
          </button>
          <button className="quiet" onClick={() => dispatch({ type: 'combat/remove', turn: turn.id })}>
            {es.combat.remove}
          </button>
        </div>
      )}
    </section>
  )
}

function CombatForms({ actor }: { actor: Actor }) {
  const { dispatch } = useApp()
  const { form, forms, stats, vitals } = actor
  if (!forms.length) return null
  const garou = actor.kind === 'garou'
  const changed = form && !form.hideDetails ? [...new Set([...Object.keys(form.bonus), ...Object.keys(form.set ?? {})])] : []
  const returningCosts = hasCost(form?.returnCost)
  const shapes = garou ? garouShapes() : []
  const choices = forms.filter(({ key }) => key !== form?.key && !shapes.includes(key as string))
  return (
    <div className="fighter-forms">
      {(form || garou) && (
        <div className="fighter-form-active">
          <span className="fighter-form-name">
            <strong>{form?.name ?? rules.garouForms.natural.name}</strong>
            {form?.activation && <PowerName power={form.activation} icon />}
          </span>
          {changed.length > 0 && <span>{changed.map((trait) => es.sheet.score(trait, stats.traits[trait] ?? 0)).join(' · ')}</span>}
          {!garou && !form?.hideDetails && form?.activation?.effect && <span>{powerEffect(form.activation, stats)}</span>}
        </div>
      )}
      {!actor.condition.out && (
        <div className="segmented" role="group" aria-label={es.plan.forms}>
          {form && !garou && (
            <button data-mark disabled={!canPay(vitals, form.returnCost)}
              onClick={() => dispatch({ type: 'combat/form', combatant: actor.id, form: undefined })}>
              {es.combat.returnForm}{returningCosts && ` · ${costLabel(form.returnCost)}`}
            </button>
          )}
            {garou && <GarouShapes actor={actor} />}
          {choices.map(({ key, name, activation }) => (
            <div className="fighter-form-choice" key={key}>
              <button data-mark disabled={returningCosts || !canPay(vitals, activation?.cost)}
                title={returningCosts ? es.combat.returnBeforeShifting : undefined}
                onClick={() => dispatch({ type: 'combat/form', combatant: actor.id, form: key })}>
                {activation?.name ?? name}{hasCost(activation?.cost) && ` · ${costLabel(activation?.cost)}`}
                {activation && <> <PowerActionLabel power={activation} /></>}
              </button>
              {activation && <PowerName power={activation} icon />}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** Every other shape of a garou, with what changing to it asks for from the current one. */
function GarouShapes({ actor }: { actor: Actor }) {
  const { dispatch } = useApp()
  const { form, forms, vitals, breed } = actor
  const lost = lostTheWolf(vitals)
  const pool = (rules.garouForms.powers[0]?.traits ?? []).join(' + ')
  return garouShapes().filter((key) => key !== form?.key).map((key) => {
    const choice = forms.find((f) => f.key === key)
    const name = choice?.name ?? rules.garouForms.natural.name
    const shift = shiftOf(form?.key, key, breed) ?? { free: true }
    const blocked = !shift.free && lost
    const rage = es.combat.shiftWithRage(name)
    // Changing to the natural shape has no power of its own: it takes what the others do.
    const power = choice?.activation ?? rules.garouForms.powers[0]
    return (
      <div className="fighter-form-choice garou-shape" key={name}>
        <button data-mark disabled={blocked}
          title={blocked ? es.combat.lostTheWolf : shift.free ? es.combat.shiftFreeHint(name) : es.combat.shiftHint(name, pool, shift.successes, shift.difficulty)}
          onClick={() => dispatch({ type: 'combat/form', combatant: actor.id, form: key })}>
          {name} <small>{shift.free ? es.combat.shiftFree : es.combat.shiftRoll(shift.successes, shift.difficulty)}</small>
          {!shift.free && power && <> <PowerActionLabel power={power} /></>}
        </button>
        {!shift.free && (
          <button className="shift-rage" data-icon="rage" data-mark disabled={!canPay(vitals, SHIFT_AT_ONCE)} title={rage} aria-label={rage}
            onClick={() => dispatch({ type: 'combat/form', combatant: actor.id, form: key, rage: true })}>
            <Icon name="rage" />
          </button>
        )}
        {choice?.activation && <PowerName power={choice.activation} icon />}
      </div>
    )
  })
}

/** A garou whose track is full: the roll of Rabia that may keep them up, or the one that wakes them. */
function GarouFall({ actor }: { actor: Actor }) {
  const { dispatch } = useApp()
  const [successes, setSuccesses] = useState('')
  const { condition, vitals, stats } = actor
  if (actor.kind !== 'garou') return null
  if (condition.collapse === 'Incapacitado') {
    const lethal = leastSevere(vitals.wounds) === 'l'
    return (
      <form
        className="garou-fall"
        onSubmit={(e) => {
          e.preventDefault()
          const n = Number(successes)
          if (successes.trim() === '' || !Number.isInteger(n) || n < 0) return
          dispatch({ type: 'garou/channel', target: actor.id, successes: n })
          setSuccesses('')
        }}
      >
        <b>{es.combat.channel}</b>
        <span>{es.combat.channelHint(poolMaximum(stats, 'rage'), rules.garouHealth.channel, lethal)}</span>
        <span className="garou-fall-roll">
          <input inputMode="numeric" maxLength={2} value={successes} placeholder={es.combat.successes} aria-label={es.combat.successes}
            onChange={(e) => setSuccesses(e.target.value.replace(/\D/g, ''))} />
          <button className="primary" data-mark disabled={successes === ''}>{es.combat.apply}</button>
        </span>
      </form>
    )
  }
  const difficulty = wakeDifficulty(vitals.wounds)
  if (!condition.wakes || vitals.wounds.length >= trackOf(stats).length || difficulty > 10) return null
  const hint = es.combat.wakeHint(rules.garouHealth.wake.traits.join(' + '), difficulty)
  return (
    <div className="garou-fall">
      <button className="quiet" data-mark title={hint} onClick={() => dispatch({ type: 'garou/wake', target: actor.id })}>
        {es.combat.wake}
      </button>
      <span>{hint}</span>
    </div>
  )
}
