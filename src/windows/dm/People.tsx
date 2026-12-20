import { useEffect, useRef, useState, type ReactNode } from 'react'
import { freshNpcStats, npcStats } from '../../core/creatures'
import type { AppState, Called, CampaignForm, Id, Npc } from '../../core/model'
import { boostingOf, sameCall, summonable, type Boosting } from '../../core/summons'
import { fold, fuzzyScore } from '../../core/text'
import { generationLimit } from '../../../wod_system/src/creation'
import { CAINITE_DOTS, formsOf, maxBlood, trackOf, usedTraits } from '../../../wod_system/src/creatures'
import { garouBreeds } from '../../../wod_system/src/garou'
import type { HealthLevel } from '../../../wod_system/src/health'
import type { Boost, CreatureKind, Stats } from '../../../wod_system/src/model'
import { rules } from '../../../wod_system/src/rules'
import { es, signed } from '../../ui/strings'
import { useApp } from './app'
import { AddByName, Chips, Combo, Field, PortraitPicker, Segments, Stepper, TextField } from './Fields'
import { Icon } from './Icon'
import { LinkedText } from './LinkedText'
import { PowersEditor, WeaponsEditor, givenPowers, traitOptions } from './Powers'
import { Learn, TraitBands, TraitRow } from './Traits'

export const kindOf = (n: Npc): string => n.summon ? es.npc.summon : n.clan ?? n.tribe ?? es.npc.creature[n.kind]

export const byName = (a: Npc, b: Npc) => a.name.localeCompare(b.name, 'es')

/** Best first, by name, alias or clan. Without a query, in alphabetical order. */
function findNpcs(npcs: Npc[], query: string): Npc[] {
  const text = query.trim()
  if (!text) return npcs.toSorted(byName)
  return npcs
    .map((n) => ({ n, score: Math.max(...[n.name, ...n.aliases].map((t) => fuzzyScore(text, t)), fuzzyScore(text, kindOf(n)) * 0.5) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || byName(a.n, b.n))
    .map(({ n }) => n)
}

/** Every NPC, to find one by face, name, clan or alias. */
export function NpcScreen() {
  const { state, looks, look, thumbUrl, create, edit } = useApp()
  const [filter, setFilter] = useState('')
  const all = Object.values(state.campaign.npcs)
  const shown = findNpcs(all, filter)
  const first = looks[0]
  const chosen = first?.type === 'npc' ? first.id : all.toSorted(byName)[0]?.id
  return (
    <section className="pane">
      <div className="pane-tools">
        <input
          data-mark value={filter} placeholder={es.npc.filter} aria-label={es.npc.filter} spellCheck={false}
          onChange={(e) => setFilter(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && shown[0] && look({ type: 'npc', id: shown[0].id })}
        />
      </div>
      <AddByName
        label={es.plan.newNpc}
        onCreate={(name) => {
          const id = create.npc(name)
          look({ type: 'npc', id })
          edit(id)
        }}
      />
      <ul className="people">
        {shown.map((n) => (
          <li key={n.id}>
            <button data-mark aria-current={n.id === chosen} onClick={() => look({ type: 'npc', id: n.id })}>
              <span className="face">{n.portrait && <img src={thumbUrl(n.portrait)} alt="" />}</span>
              <span>
                <b>{n.name}</b>
                <small>{kindOf(n)}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

interface BoostsProps {
  name: string
  boosting: Boosting
  onAdd: (boost?: Boost) => void
  onClose: () => void
}

/** Which attributes a summoned creature comes with raised. It stays open, because corpses rise in groups. */
function Boosts({ name, boosting: { traits, by, blood, most, usual }, onAdd, onClose }: BoostsProps) {
  const [boost, setBoost] = useState<Boost>(usual)
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    form.current?.querySelector('input')?.focus({ preventScroll: true })
    form.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  const total = traits.reduce((sum, t) => sum + (boost[t] ?? 0), 0)
  // Nothing comes without at least one success.
  const able = by !== 'success' || total > 0
  const add = () => able && onAdd(total > 0 ? Object.fromEntries(Object.entries(boost).filter(([, n]) => n > 0)) : undefined)
  return (
    <form
      ref={form} className="boosts" aria-label={es.combat.boost(name)}
      onSubmit={(e) => {
        e.preventDefault()
        add()
      }}
      onKeyDownCapture={(e) => {
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement) add()
        else if (e.key === 'Escape') onClose()
        else return
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      <p className="hint">{es.combat.boostCost[by](blood, most)}</p>
      {traits.map((t) => (
        <div key={t}>
          <span>{t}</span>
          <Stepper
            label={t} value={boost[t] ?? 0} max={most === undefined ? undefined : (boost[t] ?? 0) + most - total}
            onChange={(n) => setBoost({ ...boost, [t]: n ?? 0 })}
          />
        </div>
      ))}
      <button className="quiet" data-mark disabled={!able}>{es.combat.add}</button>
    </form>
  )
}

interface NpcPickerProps {
  title?: string
  hint?: string
  /** Shown before the others, with a word about why. */
  first?: readonly Offer[]
  /** Those already in. */
  taken: readonly (Called & { npc: Id })[]
  autoFocus?: boolean
  onAdd: (npc: Id, called?: Called) => void
}

export interface Offer {
  npc: Id
  called?: Called
  note: string
}

/** What these can bring to a fight with their powers. */
export const summonOffers = (state: AppState, participants: readonly Id[]): Offer[] =>
  summonable(state, participants).map(({ npc, by, name }) => ({ npc, called: { by }, note: es.combat.summonedBy(name) }))

/** Faces to add to a fight, one for each touch. It stays open, because wolves come in packs. */
export function NpcPicker({ title, hint, first = [], taken, autoFocus, onAdd }: NpcPickerProps) {
  const { state, thumbUrl, create } = useApp()
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  /** Whose attributes are being chosen. */
  const [asking, setAsking] = useState<string>()
  const list = useRef<HTMLUListElement>(null)
  const all = Object.values(state.campaign.npcs)
  const found = findNpcs(all, query)
  const offered = new Set(first.map((o) => o.npc))
  const shown: { npc: Npc; called?: Called; note?: string }[] = [
    ...first.flatMap((o) => found.filter((n) => n.id === o.npc).map((npc) => ({ ...o, npc }))),
    ...found.filter((n) => !offered.has(n.id)).map((npc) => ({ npc })),
  ]
  const text = query.trim()
  const isNew = text !== '' && !all.some((n) => fold(n.name) === fold(text))
  const last = shown.length + (isNew ? 0 : -1)
  useEffect(() => {
    list.current?.querySelector('[data-at=true]')?.scrollIntoView({ block: 'nearest' })
  }, [at])

  const keyOf = ({ npc, called, note }: (typeof shown)[number]) => JSON.stringify([npc.id, note, called?.by, called?.boost])
  const choose = (i: number) => {
    const who = shown[i]
    if (who) {
      const asks = !who.called?.boost && boostingOf(state, who.npc.id, who.called?.by)
      if (asks) setAsking(asking === keyOf(who) ? undefined : keyOf(who))
      else onAdd(who.npc.id, who.called)
    } else if (isNew && i === shown.length) {
      onAdd(create.npc(text))
      setQuery('')
      setAt(0)
    }
  }
  return (
    <section className="npc-picker">
      {title && <h1>{title}</h1>}
      {hint && <p className="hint">{hint}</p>}
      <div className="pane-tools">
        <input
          data-mark autoFocus={autoFocus} value={query} placeholder={es.combat.addFilter} aria-label={es.combat.addFilter} spellCheck={false}
          onChange={(e) => {
            setQuery(e.target.value)
            setAt(0)
          }}
          onKeyDown={(e) => {
            const move = { ArrowDown: 1, ArrowUp: -1 }[e.key]
            if (move) setAt(Math.max(0, Math.min(last, at + move)))
            else if (e.key === 'Enter' && text) choose(at)
            else if (e.key === 'Escape' && query) setQuery('')
            else return
            e.preventDefault()
            e.stopPropagation()
          }}
        />
      </div>
      <ul className="people" ref={list}>
        {shown.map((who, i) => {
          const { npc, called, note } = who
          const n = taken.filter((t) => t.npc === npc.id && (!note || (called?.boost ? sameCall(t, called) : t.by === called?.by))).length
          const key = keyOf(who)
          const boosting = asking === key ? boostingOf(state, npc.id, called?.by) : undefined
          return (
            <li key={key} data-asking={!!boosting}>
              <button data-mark aria-expanded={boosting && true} data-at={text !== '' && i === at} title={es.edit.add(npc.name)} onClick={() => choose(i)}>
                <span className="face">{npc.portrait && <img src={thumbUrl(npc.portrait)} alt="" loading="lazy" />}</span>
                <span>
                  <b>{npc.name}</b>
                  <small>{[note ?? kindOf(npc), called?.boost && es.combat.boosted(called.boost)].filter(Boolean).join(' · ')}</small>
                </span>
                {n > 0 ? <em>×{n}</em> : <Icon name="plus" />}
              </button>
              {boosting && (
                <Boosts
                  name={npc.name} boosting={boosting} onAdd={(boost) => onAdd(npc.id, { ...called, boost })}
                  onClose={() => {
                    setAsking(undefined)
                    list.current?.parentElement?.querySelector('input')?.focus()
                  }}
                />
              )}
            </li>
          )
        })}
        {isNew && (
          <li>
            <button data-mark data-at={at === shown.length} onClick={() => choose(shown.length)}>
              <span className="face"><Icon name="plus" /></span>
              <span><b>{es.edit.createNamed(text)}</b></span>
            </button>
          </li>
        )}
      </ul>
      {all.length === 0 && !isNew && <p className="hint">{es.edit.noNpcs}</p>}
    </section>
  )
}

// --- One NPC --------------------------------------------------------------------------------------

/** The fields of each kind. Another kind has no use for them. */
const FIELDS = ['clan', 'generation', 'sire', 'city', 'faith', 'breed', 'tribe', 'auspice', 'rank'] as const

type Change = (patch: Partial<Omit<Npc, 'id'>>, typing?: boolean) => void

interface Eyes {
  hidden: readonly string[]
  onHide: (power: string, hide: boolean) => void
}

export function NpcEditor({ npc }: { npc: Npc }) {
  const { state, dispatch, edit, remove } = useApp()
  const others = Object.values(state.campaign.npcs).filter((other) => other.id !== npc.id)
  const idOf = new Map(others.map((other) => [other.name, other.id]))
  const change: Change = (patch, typing) => dispatch({ type: 'npc/change', npc: npc.id, patch, typing })
  const { kind, stats } = npc
  const word = (key: 'sire' | 'city' | 'tribe' | 'auspice' | 'rank') => (
    <TextField label={es.npc.field[key]} value={npc[key] ?? ''} onChange={(text) => change({ [key]: text || undefined }, true)} />
  )
  const figure = (key: 'faith', max: number) => (
    <Field label={es.npc.field[key]}><Stepper label={es.npc.field[key]} value={npc[key] ?? 0} max={max} onChange={(n) => change({ [key]: n || undefined })} /></Field>
  )
  const people = (ids: Id[], add: string, onChange: (ids: Id[]) => void) => (
    <Chips
      values={ids.map((id) => state.campaign.npcs[id]?.name ?? id)} add={add}
      options={others.map((other) => ({ value: other.name, hint: other.clan ?? es.npc.creature[other.kind] }))}
      onChange={(names) => onChange(names.flatMap((name) => idOf.get(name) ?? (ids.includes(name) ? [name] : [])))}
    />
  )
  const clans = [...new Set([npc.clan ?? '', ...Object.keys(rules.clans)])].filter(Boolean)
  /** Which powers stay out of the way during a fight. */
  const eyes: Eyes = {
    hidden: npc.hiddenCombatPowers ?? [],
    onHide: (power, hide) => dispatch({ type: 'npc/powerVisibility', npc: npc.id, power, visible: !hide }),
  }
  const turnInto = (to: CreatureKind) => {
    const fresh = freshNpcStats(true)
    change({
      ...Object.fromEntries(FIELDS.map((key) => [key, undefined])), kind: to,
      ...(to === 'cainita' && {
        generation: rules.newCharacter.generation,
        // Whatever it already had stays.
        ...(stats && { stats: { ...fresh, ...stats, traits: { ...fresh.traits, ...stats.traits } } }),
      }),
    })
  }
  return (
    <div className="npc-editor">
      <header className="identity">
        <PortraitPicker value={npc.portrait} name={npc.name} onChange={(portrait) => change({ portrait })} />
        <div className="heading-line">
          <TextField heading required label={es.plan.name} value={npc.name} onChange={(name) => change({ name }, true)} />
          <button className="primary" data-mark onClick={() => edit(null)}>{es.edit.done}</button>
        </div>
        <div className="fields">
          <Field label={es.plan.kind} wide>
            <Segments<CreatureKind> label={es.plan.kind} value={kind} options={Object.entries(es.npc.creature) as [CreatureKind, string][]} onChange={turnInto} />
          </Field>
          {kind === 'cainita' && (
            <>
              <label className="field">
                <small>{es.plan.clan}</small>
                <select data-mark value={npc.clan ?? ''} onChange={(e) => change({ clan: e.target.value || undefined })}>
                  <option value="">{es.plan.noClan}</option>
                  {clans.map((name) => <option key={name}>{name}</option>)}
                </select>
              </label>
              <Field label={es.plan.generation}>
                <Stepper label={es.plan.generation} value={npc.generation ?? rules.newCharacter.generation} min={1} max={15} onChange={(generation) => change({ generation })} />
              </Field>
              {word('sire')}
              {word('city')}
            </>
          )}
          {kind === 'mortal' && figure('faith', 5)}
          {kind === 'garou' && (
            <>
              <label className="field">
                <small>{es.npc.field.breed}</small>
                <select data-mark value={npc.breed ?? garouBreeds()[0]} onChange={(e) => change({ breed: e.target.value === garouBreeds()[0] ? undefined : e.target.value })}>
                  {[...new Set([...garouBreeds(), ...(npc.breed ? [npc.breed] : [])])].map((breed) => <option key={breed}>{breed}</option>)}
                </select>
              </label>
              {word('tribe')}{word('auspice')}{word('rank')}
            </>
          )}
          <Field label={es.plan.aliases} wide>
            <Chips values={npc.aliases} add={es.edit.addAlias} free options={[]} onChange={(aliases) => change({ aliases })} />
          </Field>
          <Field label={es.edit.companions} wide>
            {people(npc.companions ?? [], es.edit.addCompanion, (companions) => change({ companions: companions.length ? companions : undefined }))}
          </Field>
        </div>
      </header>

      <div className="field npc-notes">
        <small>
          {es.plan.notes}
          <span className="hint">{es.edit.notesHint}</span>
        </small>
        <LinkedText label={es.plan.notes} placeholder={es.edit.npcNotes} value={npc.notes} tag={npc.name} onWrite={(notes) => change({ notes }, true)} />
      </div>

      <NpcForms forms={npc.forms ?? []} npc={npc} onChange={(forms, typing) => change({ forms: forms.length ? forms : undefined }, typing)} {...eyes} />
      {stats ? <NpcStats npc={npc} stats={stats} change={change} {...eyes} /> : (
        <button className="quiet add-stats" data-mark onClick={() => change({ stats: freshNpcStats(kind === 'cainita') })}>
          <Icon name="plus" />
          {es.edit.addStats}
        </button>
      )}
      <footer className="sheet-foot">
        <button className="quiet remove" data-mark onClick={() => remove('npc', npc.id, npc.name)}>
          <Icon name="trash" />
          {es.edit.remove(npc.name)}
        </button>
      </footer>
    </div>
  )
}

function NpcStats({ npc, stats, change, ...eyes }: { npc: Npc; stats: Stats; change: Change } & Eyes) {
  const set = (patch: Partial<Stats>, typing?: boolean) => change({ stats: { ...stats, ...patch } }, typing)
  const { traits } = stats
  const setTrait = (trait: string, to: number) => {
    const { [trait]: _, ...others } = traits
    set({ traits: to > 0 ? { ...traits, [trait]: to } : others })
  }
  const clanName = npc.kind === 'cainita' ? npc.clan : undefined
  const clan = rules.clans[clanName ?? ''] ?? []
  // A cainite's sheet goes to 10, the most any generation reaches.
  const used = usedTraits(stats, npc.forms)
  const top = npc.kind === 'cainita' ? CAINITE_DOTS : Math.max(8, npc.generation ? generationLimit(npc.generation) : 0)
  return (
    <>
      <section className="band">
        <h2 className="band-title">{es.edit.inCombat}</h2>
        <div className="fields">
          <Field label={es.vitals.blood}>
            <Stepper label={es.vitals.blood} value={stats.blood} usual={npc.kind === 'cainita' ? maxBlood(npc.generation ?? rules.newCharacter.generation) : 0} onChange={(blood) => set({ blood })} />
          </Field>
          <Field label={es.npc.startingResolucion}>
            <Stepper label={es.npc.startingResolucion} value={stats.resolucion} usual={rules.resolucion.start} onChange={(resolucion) => set({ resolucion })} />
          </Field>
          <Field label={es.edit.initiativeBonus}>
            <Stepper label={es.edit.initiativeBonus} value={stats.initiativeBonus} usual={0} min={-20} extra onChange={(n) => set({ initiativeBonus: n || undefined })} />
          </Field>
          <HealthField stats={stats} onChange={(track) => set({ track }, true)} />
        </div>
      </section>
      <TraitBands
        traits={traits} clan={clanName} garou={npc.kind === 'garou'}
        row={(trait, max = top) => <TraitRow key={trait} trait={trait} score={traits[trait] ?? 0} max={max} used={used.has(trait)} onSet={(to) => setTrait(trait, to)} />}
        learn={<Learn traits={traits} clan={clan} onLearn={(trait) => setTrait(trait, 1)} />}
      />
      <section className="sheet-powers">
        <h2 className="band-title">{es.sheet.powers}</h2>
        <WeaponsEditor stats={stats} actor={{ stats: npcStats({ ...npc, stats }), penalty: 0 }} onChange={set} />
        <PowersEditor
          powers={stats.powers} given={givenPowers(npcStats({ ...npc, stats }))} actor={{ stats: npcStats({ ...npc, stats }), penalty: 0 }} onChange={(powers, typing) => set({ powers }, typing)} {...eyes}
        />
      </section>
    </>
  )
}

/** The whole track in one line: "Malherido −1, Lesionado −3, Moribundo". The level without a number is where nobody can act. */
const trackText = (track: readonly HealthLevel[]) =>
  track.map(({ name, penalty }) => (penalty === null ? name : `${name} ${penalty === 0 ? '0' : `−${Math.abs(penalty)}`}`)).join(', ')

const parseTrack = (text: string): HealthLevel[] =>
  text.split(',').map((part) => part.trim()).filter(Boolean).map((part) => {
    const [, name = part, number] = /^(.*?)\s+[-−+]?(\d+)$/.exec(part) ?? []
    return { name, penalty: number === undefined ? null : number === '0' ? 0 : -Number(number) }
  })

const HealthField = ({ stats, onChange }: { stats: Stats; onChange: (track: HealthLevel[] | undefined) => void }) => (
  <TextField
    label={es.edit.health(trackOf(stats).length)} wide lines value={stats.track ? trackText(stats.track) : ''} placeholder={trackText(rules.track)}
    onChange={(text) => {
      const track = parseTrack(text)
      onChange(track.length > 0 ? track : undefined)
    }}
  />
)

const modifierText = (bonus: Record<string, number>, set: Record<string, number> = {}) =>
  [...Object.entries(bonus).map(([trait, n]) => `${trait} ${signed(n)}`), ...Object.entries(set).map(([trait, n]) => `${trait} ${n}`)].join(', ')

/** Other shapes of the same creature, each with what it changes. */
function NpcForms({ forms, npc, onChange, ...eyes }: { forms: CampaignForm[]; npc: Npc; onChange: (forms: CampaignForm[], typing?: boolean) => void } & Eyes) {
  const [selected, setSelected] = useState<string>()
  // Those the rules give come too: what is written here only changes them.
  const ruled = formsOf(npcStats(npc), []).filter((f) => f.activation)
  const ruleOf = (name: string) => ruled.find((r) => fold(r.name) === fold(name))
  const names = [...forms.map((f) => f.name), ...ruled.map((r) => r.name).filter((name) => !forms.some((f) => fold(f.name) === fold(name)))]
  const name = names.find((n) => n === selected) ?? names[0]
  const at = forms.findIndex((f) => f.name === name)
  const rule = name === undefined ? undefined : ruleOf(name)
  const form: CampaignForm | undefined = forms[at] ?? (rule && { name: rule.name, bonus: {} })
  const update = (patch: Partial<CampaignForm>, typing?: boolean) => {
    if (!form) return
    if (patch.name !== undefined) setSelected(patch.name)
    onChange(at >= 0 ? forms.with(at, { ...form, ...patch }) : [...forms, { ...form, ...patch }], typing)
  }
  const stats = npc.stats ?? { traits: {}, powers: [] }
  const shifted = { ...stats.traits }
  for (const [trait, bonus] of Object.entries({ ...rule?.bonus, ...form?.bonus })) shifted[trait] = (shifted[trait] ?? 0) + bonus
  Object.assign(shifted, rule?.set)
  const given = (rule?.powers ?? []).filter((p) => !form?.powers?.some((own) => own.name === p.name))
  return (
    <section className="npc-forms">
      <h2 className="band-title">{es.plan.forms}</h2>
      <div className="line">
        {names.length > 0 && name !== undefined && (
          <Segments
            label={es.plan.forms} value={name} options={names.map((n): [string, ReactNode] => [n, n])}
            onChange={setSelected}
          />
        )}
        <button
          className="quiet" data-mark
          onClick={() => {
            const fresh = es.plan.formNameAt(forms.length + 1)
            onChange([...forms, { name: fresh, bonus: {} }])
            setSelected(fresh)
          }}
        >
          <Icon name="plus" />
          {es.plan.addForm}
        </button>
      </div>
      {form && (
        <div className="npc-form identity" key={rule ? name : at}>
          <PortraitPicker value={form.portrait} name={`${npc.name}, ${form.name}`} onChange={(portrait) => update({ portrait })} />
          <div className="fields">
            {rule ? <p className="hint form-rules">{es.edit.formByRules(modifierText({ ...rule.bonus }, rule.set))}</p> : (
              <TextField label={es.plan.formName} required value={form.name} onChange={(name) => update({ name }, true)} />
            )}
            {npc.kind === 'mortal' && (
              <Field label={es.edit.formFaith}>
                <Stepper label={es.edit.formFaith} value={form.faith} usual={npc.faith ?? 0} max={5} onChange={(faith) => update({ faith })} />
              </Field>
            )}
            <Field label={es.plan.formModifiers} wide>
              <div className="line">
                {Object.entries(form.bonus).map(([trait, value]) => {
                  const { [trait]: _, ...others } = form.bonus
                  return (
                    <span key={trait} className="modifier">
                      {trait}
                      <Stepper label={trait} value={value} min={-10} max={20} extra onChange={(n) => update({ bonus: { ...form.bonus, [trait]: n ?? 0 } })} />
                      <button type="button" className="tool" title={es.edit.take(trait)} aria-label={es.edit.take(trait)} onClick={() => update({ bonus: others })}>
                        <Icon name="close" />
                      </button>
                    </span>
                  )
                })}
                <Combo label={es.edit.addTrait} options={traitOptions().filter((o) => !(o.value in form.bonus))} onPick={(trait) => update({ bonus: { ...form.bonus, [trait]: 1 } })} />
              </div>
            </Field>
          </div>
          <div className="npc-form-powers">
            <PowersEditor
              powers={form.powers ?? []} given={given} actor={{ penalty: 0, stats: { ...npcStats(npc), traits: shifted } }}
              onChange={(powers, typing) => update({ powers: powers.length ? powers : undefined }, typing)} {...eyes}
            />
            {at >= 0 && (
              <button className="quiet remove" data-mark onClick={() => onChange(forms.filter((_, i) => i !== at))}>
                <Icon name="trash" />
                {rule ? es.edit.backToRules(form.name) : es.edit.remove(form.name)}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
