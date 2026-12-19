import { useState } from 'react'
import { actionOf, ownPower, ownedPowers, powerDamage, powerDamageAddends, powerDice, powerDiceAddends, powerEffect, rolledPower, usualAction, weaponPower, type CharacterState } from '../../../wod_system/src/creatures'
import type { Wound } from '../../../wod_system/src/health'
import { POWER_ACTIONS, WEAPON_KINDS, type Power, type PowerAction, type PowerCost, type PowerDamage, type Stats, type Weapon, type WeaponKind } from '../../../wod_system/src/model'
import { fold } from '../../../wod_system/src/names'
import { GAROU_POOLS, fromRules, powerReferences, rules } from '../../../wod_system/src/rules'
import { clanAbilities } from '../../../wod_system/src/traits'
import { es } from '../../ui/strings'
import { AddByName, Chips, Combo, Field, Segments, Stepper, TextField, type Option } from './Fields'
import { Icon } from './Icon'
import { PowerActionLabel, PowerName, referenceLabel } from './PowerReference'

export const costLabel = (cost?: PowerCost) =>
  [
    cost?.blood && `${cost.blood} ${es.vitals.blood.toLowerCase()}`, cost?.resolucion && `${cost.resolucion} ${es.vitals.resolucion.toLowerCase()}`,
    ...GAROU_POOLS.map((pool) => cost?.[pool] && `${cost[pool]} ${rules.garouSheet.pools[pool].toLowerCase()}`),
  ].filter(Boolean).join(', ')

type Bearer = Pick<CharacterState, 'stats' | 'penalty' | 'form'>

const PowerTitle = ({ power }: { power: Power }) => (
  <span className="power-title"><PowerName power={power} /> <PowerActionLabel power={power} /></span>
)

/** What is needed to use a power, with its final pool. */
function PowerText({ power: written, actor }: { power: Power; actor: Bearer }) {
  const power = rolledPower(written, actor.stats)
  const dice = powerDice(power, actor)
  const damage = powerDamage(power, actor)
  const effect = powerEffect(power, actor.stats)
  const pool = powerDiceAddends(power, actor)
  const hurt = powerDamageAddends(power, actor)
  return (
    <>
      <span className="power-roll">
        {dice !== undefined && (
          <>
            <b title={pool && es.npc.addends(pool)}>{dice}</b> {es.npc.powerDifficulty(power.difficulty)}
          </>
        )}
      </span>
      <span className="power-effect">
        {damage && <><span title={hurt && es.npc.addends(hurt)}>{es.npc.damage(damage.dice, es.vitals.wound[damage.type])}</span>{power.damage?.penetration ? ` · ${es.npc.penetration(power.damage.penetration)}` : ''}{power.reload ? ` · ${es.npc.reload(power.reload)}` : ''}{effect && ' · '}</>}
        {effect}
      </span>
    </>
  )
}

/** Powers with their final pools. With `onPay`, the cost is a button that spends it. */
export function Powers({ powers, actor, onPay }: { powers: Power[]; actor: Bearer; onPay?: (power: Power) => void }) {
  if (powers.length === 0) return null
  return (
    <ul className="powers">
      {powers.map((power) => {
        const cost = costLabel(power.cost)
        return (
          <li key={power.name}>
            <PowerTitle power={power} />
            <PowerText power={power} actor={actor} />
            {cost &&
              (onPay ? (
                <button className="pay" data-mark onClick={() => onPay(power)}>
                  −{cost}
                </button>
              ) : (
                <span className="power-cost">{cost}</span>
              ))}
          </li>
        )
      })}
    </ul>
  )
}

// --- Editing --------------------------------------------------------------------------------------

const rulePowers = fromRules((): Option[] =>
  [...new Map(powerReferences().filter(({ kind }) => kind !== 'form')
    .map((entry) => [entry.power.name, { value: entry.power.name, hint: referenceLabel(entry) }])).values()]
    .sort((a, b) => a.value.localeCompare(b.value, 'es')))

/** Everything that can be added to a pool. */
export const traitOptions = fromRules((r): Option[] =>
  [...r.attributes, ...r.abilities].flatMap((c) => c.traits.map((value) => ({ value, hint: c.title })))
    .concat(Object.entries(clanAbilities()).flatMap(([title, traits]) => traits.map((value) => ({ value, hint: title }))))
    .concat([...r.virtues.flat(), r.willpower].map((value) => ({ value, hint: es.sheet.advantages })))
    .concat(r.disciplines.map((d) => ({ value: d.name, hint: es.sheet.disciplines }))))

interface PowersEditorProps {
  powers: Power[]
  actor: Bearer
  /** `typing` joins what is written in one go into a single step to undo. */
  onChange: (powers: Power[], typing?: boolean) => void
  /** Those that come with the scores in disciplines. They are only shown. */
  given?: Power[]
  /** Which of them stay out of the way during a fight. */
  hidden?: readonly string[]
  onHide?: (power: string, hide: boolean) => void
}

/** The powers of somebody, each opened to be changed. The ones of the rules fill themselves in from their name. */
export function PowersEditor({ powers, actor, onChange, given = [], hidden, onHide }: PowersEditorProps) {
  const [open, setOpen] = useState<number>()
  const taken = new Set([...powers, ...given].map((p) => fold(p.name)))
  const row = (power: Power, i?: number) => {
    const away = hidden?.includes(power.name) ?? false
    const eye = away ? es.npc.showInCombat(power.name) : es.npc.hideInCombat(power.name)
    return (
      <div className="power-line" data-away={away}>
        <div className="power-open">
          <PowerTitle power={power} />
          <PowerText power={power} actor={actor} />
        </div>
        <span className="power-cost">{costLabel(power.cost)}</span>
        {i !== undefined && (
          <button type="button" className="tool power-edit" data-mark aria-expanded={open === i} title={es.edit.change(power.name)} aria-label={es.edit.change(power.name)} onClick={() => setOpen(open === i ? undefined : i)}>
            <Icon name="pen" />
          </button>
        )}
        {onHide && (
          <button type="button" className="tool" aria-pressed={away} title={eye} aria-label={eye} onClick={() => onHide(power.name, !away)}>
            <Icon name={away ? 'eyeOff' : 'eye'} />
          </button>
        )}
      </div>
    )
  }
  return (
    <div className="powers-editor">
      <ul>
        {powers.map((power, i) => {
          const resolved = ownPower(power)
          const { name, traits, dice, difficulty, damage, cost, action, effect } = resolved
          return (
            <li key={i} data-open={open === i}>
              {row(resolved, i)}
              {open === i && (
                <PowerForm
                  power={{ name, traits, dice, difficulty, damage, cost, action, combat: power.combat, effect }} garou={actor.stats.garou}
                  onChange={(next, typing) => onChange(powers.with(i, next), typing)}
                  onRemove={() => {
                    onChange(powers.filter((_, at) => at !== i))
                    setOpen(undefined)
                  }}
                />
              )}
            </li>
          )
        })}
        {given.map((power) => <li key={power.name}>{row(power)}</li>)}
      </ul>
      <Combo
        label={es.edit.addPower} free options={rulePowers().filter((o) => !taken.has(fold(o.value)))}
        onPick={(name) => {
          if (taken.has(fold(name))) return
          onChange([...powers, { name, effect: '' }])
          setOpen(rulePowers().some((o) => o.value === name) ? undefined : powers.length)
        }}
      />
    </div>
  )
}

/** Those that nobody wrote, because they come with a discipline, or the bite. */
export const givenPowers = (stats: Stats): Power[] => {
  const own = new Set([...stats.powers, ...(stats.weapons ?? [])].map((p) => fold(p.name)))
  return ownedPowers(stats).filter((p) => !own.has(fold(p.name)))
}

/** Weapons, whose pool and damage come from the rules for their kind, and the shield. */
export function WeaponsEditor({ stats, actor, onChange }: { stats: Stats; actor: Bearer; onChange: (patch: Pick<Stats, 'weapons' | 'shield'>, typing?: boolean) => void }) {
  const [open, setOpen] = useState<number>()
  const weapons = stats.weapons ?? []
  const set = (next: Weapon[], typing?: boolean) => onChange({ weapons: next.length ? next : undefined }, typing)
  return (
    <div className="powers-editor weapons-editor">
      <ul>
        {weapons.map((weapon, i) => (
          <li key={i} data-open={open === i}>
            <div className="power-line">
              <div className="power-open">
                <span className="power-name">{weapon.name}</span>
                <PowerText power={weaponPower(weapon)} actor={actor} />
              </div>
              <span className="power-cost">{es.weapon.kinds[weapon.kind]}</span>
              <button type="button" className="tool power-edit" data-mark aria-expanded={open === i} title={es.edit.change(weapon.name)} aria-label={es.edit.change(weapon.name)} onClick={() => setOpen(open === i ? undefined : i)}>
                <Icon name="pen" />
              </button>
            </div>
            {open === i && (
              <WeaponForm
                weapon={weapon} onChange={(next, typing) => set(weapons.with(i, next), typing)}
                onRemove={() => {
                  set(weapons.filter((_, at) => at !== i))
                  setOpen(undefined)
                }}
              />
            )}
          </li>
        ))}
      </ul>
      <div className="line">
        <AddByName label={es.weapon.add} onCreate={(name) => {
          set([...weapons, { name, kind: 'melee' }])
          setOpen(weapons.length)
        }} />
        <Field label={es.weapon.shield}>
          <Stepper label={es.weapon.shield} value={stats.shield} usual={0} max={10} onChange={(shield) => onChange({ shield: shield || undefined })} />
        </Field>
      </div>
    </div>
  )
}

function WeaponForm({ weapon, onChange, onRemove }: { weapon: Weapon; onChange: (weapon: Weapon, typing?: boolean) => void; onRemove: () => void }) {
  const kind = rules.weapons.kinds[weapon.kind]
  const change = (patch: Partial<Weapon>, typing?: boolean) => onChange({ ...weapon, ...patch }, typing)
  return (
    <div className="power-form">
      <TextField label={es.weapon.name} value={weapon.name} required onChange={(name) => change({ name }, true)} />
      <Field label={es.weapon.kind} wide>
        <Segments<WeaponKind>
          label={es.weapon.kind} value={weapon.kind} options={WEAPON_KINDS.map((k) => [k, es.weapon.kinds[k]] as const)}
          onChange={(to) => change({ kind: to })}
        />
      </Field>
      <Field label={es.edit.damage} wide>
        <div className="line">
          <Segments<Wound>
            label={es.edit.damage} value={weapon.type ?? kind.type} options={(['c', 'l', 'a'] as const).map((w) => [w, es.vitals.wound[w]] as const)}
            onChange={(type) => change({ type: type === kind.type ? undefined : type })}
          />
          <Stepper label={es.weapon.bonus} value={weapon.bonus} usual={kind.bonus} min={-10} max={10} extra onChange={(bonus) => change({ bonus: bonus === kind.bonus ? undefined : bonus })} />
        </div>
      </Field>
      <Field label={es.weapon.difficulty}>
        <Stepper label={es.weapon.difficulty} value={weapon.difficulty} usual={rules.weapons.difficulty} min={2} max={10} onChange={(difficulty) => change({ difficulty: difficulty === rules.weapons.difficulty ? undefined : difficulty })} />
      </Field>
      <Field label={es.weapon.penetration}>
        <Stepper label={es.weapon.penetration} value={weapon.penetration} usual={0} max={10} onChange={(penetration) => change({ penetration: penetration || undefined })} />
      </Field>
      <Field label={es.weapon.reload}>
        <Stepper label={es.weapon.reload} value={weapon.reload} usual={0} max={10} onChange={(reload) => change({ reload: reload || undefined })} />
      </Field>
      <TextField label={es.plan.powerEffect} value={weapon.effect ?? ''} lines wide onChange={(effect) => change({ effect: effect || undefined }, true)} />
      <button type="button" className="quiet remove" data-mark onClick={onRemove}>
        <Icon name="trash" />
        {es.weapon.remove}
      </button>
    </div>
  )
}

type Roll = 'none' | 'traits' | 'dice'

function PowerForm({ power, garou, onChange, onRemove }: { power: Power; garou?: boolean; onChange: (power: Power, typing?: boolean) => void; onRemove: () => void }) {
  const roll: Roll = power.dice !== undefined ? 'dice' : power.traits ? 'traits' : 'none'
  const { damage, cost } = power
  const change = (patch: Partial<Power>, typing?: boolean) => {
    const next = { ...power, ...patch }
    onChange({ ...next, action: next.action === usualAction(next.name) ? undefined : next.action }, typing)
  }
  const pay = (patch: PowerCost) => {
    const next = Object.fromEntries(Object.entries({ ...cost, ...patch }).filter(([, n]) => n)) as PowerCost
    change({ cost: Object.keys(next).length > 0 ? next : undefined })
  }
  const hurt = (patch: Partial<PowerDamage>) => {
    const { type, traits, bonus } = { type: 'l' as Wound, ...damage, ...patch }
    // The file needs one of the two.
    change({ damage: traits?.length ? { type, traits, bonus } : { type, bonus: bonus ?? 0 } })
  }
  return (
    <div className="power-form">
      <TextField label={es.plan.powerName} value={power.name} required onChange={(name) => change({ name }, true)} />
      <Field label={es.powerAction.label} wide>
        <Segments<PowerAction>
          label={es.powerAction.label} value={actionOf(power)} options={POWER_ACTIONS.map((a) => [a, es.powerAction.names[a]] as const)}
          onChange={(action) => change({ action })}
        />
      </Field>
      <Field label={es.edit.roll} wide>
        <div className="line">
          <Segments<Roll>
            label={es.edit.roll} value={roll} options={[['none', es.edit.noRoll], ['traits', es.edit.byTraits], ['dice', es.edit.byDice]]}
            onChange={(to) => change(
              to === 'none' ? { traits: undefined, dice: undefined, difficulty: undefined }
              : to === 'dice' ? { traits: undefined, dice: 5, difficulty: power.difficulty ?? 6 }
              : { dice: undefined, traits: [], difficulty: power.difficulty ?? 6 },
            )}
          />
          {roll === 'dice' && <Stepper label={es.plan.powerDice} value={power.dice} onChange={(dice) => change({ dice })} />}
          {roll === 'traits' && <Chips values={power.traits ?? []} add={es.edit.addTrait} options={traitOptions()} free onChange={(traits) => change({ traits })} />}
        </div>
      </Field>
      <Field label={es.edit.damage} wide>
        <div className="line">
          <Segments<Wound | 'none'>
            label={es.edit.damage} value={damage?.type ?? 'none'}
            options={[['none', es.edit.noDamage], ['c', es.vitals.wound.c], ['l', es.vitals.wound.l], ['a', es.vitals.wound.a]]}
            onChange={(type) => (type === 'none' ? change({ damage: undefined }) : damage ? hurt({ type }) : hurt({ type, traits: [rules.attributes[0]!.traits[0]!] }))}
          />
          {damage && (
            <>
              <Chips values={damage.traits ?? []} add={es.edit.addTrait} options={traitOptions()} free onChange={(traits) => hurt({ traits })} />
              <Stepper label={es.edit.bonusDice} value={damage.bonus} usual={0} min={-20} max={20} extra onChange={(bonus) => hurt({ bonus: bonus || undefined })} />
            </>
          )}
        </div>
      </Field>
      {roll !== 'none' && (
        <TextField
          label={es.plan.powerDifficulty} value={String(power.difficulty ?? '')} placeholder={es.edit.difficultyHint}
          onChange={(text) => change({ difficulty: /^\d+$/.test(text) ? Number(text) : text || undefined }, true)}
        />
      )}
      <Field label={es.plan.bloodCost}><Stepper label={es.plan.bloodCost} value={cost?.blood ?? 0} onChange={(blood) => pay({ blood })} /></Field>
      <Field label={es.plan.resolucionCost}><Stepper label={es.plan.resolucionCost} value={cost?.resolucion ?? 0} onChange={(resolucion) => pay({ resolucion })} /></Field>
      {garou && GAROU_POOLS.map((pool) => {
        const label = es.plan.poolCost(rules.garouSheet.pools[pool])
        return <Field key={pool} label={label}><Stepper label={label} value={cost?.[pool] ?? 0} onChange={(n) => pay({ [pool]: n })} /></Field>
      })}
      <TextField label={es.plan.powerEffect} value={power.effect} lines wide onChange={(effect) => change({ effect }, true)} />
      <button type="button" className="quiet remove" data-mark onClick={onRemove}>
        <Icon name="trash" />
        {es.edit.removePower}
      </button>
    </div>
  )
}
