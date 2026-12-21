import { condition, type Condition, type HealthLevel } from './health'
import { WEAPON_KINDS, type Boost, type CreatureKind, type Form, type FormKey, type Power, type PowerAction, type PowerCost, type Stats, type Summon, type Vitals, type Weapon } from './model'
import { fold } from './names'
import { FAITH, GAROU_POOLS, biteOf, weaponRulesKey, formPowerKey, namedPowerReference, powerKey, rules, type DisciplinePower, type GarouPool } from './rules'
import { virtuesOf } from './traits'

export const NO_STATS: Stats = { traits: {}, powers: [] }

export const trackOf = (stats: Stats): HealthLevel[] => stats.track ?? rules.track

export const startingResolucion = (stats: Stats): number => stats.resolucion ?? rules.resolucion.start

/** What a table of the rules gives a generation, holding on to its first and last entries beyond them. */
function forGeneration(table: Record<number, number>, generation: number): number {
  const known = Object.keys(table).map(Number).sort((a, b) => a - b)
  const at = Math.min(known.at(-1)!, Math.max(known[0]!, Math.trunc(generation)))
  return table[at] ?? 0
}

export const maxBlood = (generation: number): number => forGeneration(rules.bloodByGeneration, generation)

/** Most blood a cainite of this generation can spend in one turn, on everything together. */
export const maxBloodPerTurn = (generation: number): number => forGeneration(rules.bloodPerTurnByGeneration, generation)

export const generationOf = (generation?: number): number => generation ?? rules.newCharacter.generation

export const cainitePlayerStats = (stats: Stats, generation?: number, resolucion = rules.resolucion.start): Stats => ({
  ...stats, blood: maxBlood(generationOf(generation)), bloodPerTurn: maxBloodPerTurn(generationOf(generation)), resolucion, cainite: true,
})

export function creatureStats(kind: CreatureKind, stats: Stats = NO_STATS, generation?: number, faith?: number): Stats {
  const cainite = kind === 'cainita'
  return {
    ...stats, faith: faith || undefined, cainite: cainite || undefined, garou: kind === 'garou' || undefined,
    blood: stats.blood ?? (cainite ? maxBlood(generationOf(generation)) : undefined),
    bloodPerTurn: cainite ? maxBloodPerTurn(generationOf(generation)) : undefined,
  }
}

/** Where so many attribute points of a summoned creature go when nobody says. */
export function usualBoost({ grows, typical = 0 }: Summon, points = typical): Boost {
  const boost: Boost = {}
  for (let i = 0; i < points; i++) boost[grows[i % grows.length]!] = (boost[grows[i % grows.length]!] ?? 0) + 1
  return boost
}

/** A summoned creature with these attribute points to its favour, and with the scores that it takes from whoever summons it, if anybody does. */
export function summonStats(summon: Summon, summoner?: Stats, boost = usualBoost(summon)): Stats {
  const { kind, stats, follows } = summon
  const traits = { ...stats.traits }
  if (summoner && follows) {
    for (const [trait, from] of Object.entries(follows.traits)) traits[trait] = Math.ceil(from.reduce((sum, t) => sum + (summoner.traits[t] ?? 0), 0) * follows.times)
  }
  for (const [trait, points] of Object.entries(boost)) traits[trait] = (traits[trait] ?? 0) + points
  return creatureStats(kind, { ...stats, traits })
}

/** A weapon as a power: the pool and damage of its kind, with its own bonus. */
export function weaponPower(weapon: Weapon): Power {
  const kind = rules.weapons.kinds[weapon.kind]
  return {
    name: weapon.name, traits: kind.pool, difficulty: weapon.difficulty ?? rules.weapons.difficulty,
    damage: { type: weapon.type ?? kind.type, traits: kind.damage, bonus: weapon.bonus ?? kind.bonus, penetration: weapon.penetration },
    reload: weapon.reload, effect: weapon.effect ?? '', reference: weaponRulesKey(weapon.kind),
  }
}

/** Whether an attack is a weapon or the bite, which are always blows: see `Power.melee`. */
export const isWeapon = ({ reference }: Power): boolean =>
  reference !== undefined && (reference === powerKey('attack', '', rules.weapons.bite.name) || WEAPON_KINDS.some((kind) => reference === weaponRulesKey(kind)))

/** Weapons, and the bite of a cainite who knows how to fight, unless something of theirs has its name. */
export function attacksOf({ weapons = [], powers, traits, cainite }: Stats): DisciplinePower[] {
  const bite = rules.weapons.bite
  const named = [...weapons, ...powers].some((p) => fold(p.name) === fold(bite.name))
  const bites = cainite && !named && (traits[bite.needs] ?? 0) >= 1
  return [...weapons.map(weaponPower), ...(bites ? [{ ...biteOf(rules), reference: powerKey('attack', '', bite.name) }] : [])]
}

/** Dice of defence of a shield, which never exceed the score that limits them. */
export const shieldOf = ({ shield, traits }: Stats): number => Math.min(shield ?? 0, traits[rules.weapons.shield.limit] ?? 0)

export const freshVitals = (stats: Stats): Vitals => ({
  wounds: [], blood: stats.blood ?? 0, resolucion: startingResolucion(stats),
  ...(stats.garou && Object.fromEntries(GAROU_POOLS.map((pool) => [pool, poolMaximum(stats, pool)]))),
})

export const poolMaximum = (stats: Stats, pool: GarouPool): number => stats.traits[rules.garouSheet.pools[pool]] ?? 0

export const changeBlood = (blood: number, delta: number, stats: Stats): number =>
  Math.min(stats.blood ?? 0, Math.max(0, blood + delta))

export const changeGarouPool = (vitals: Vitals, pool: GarouPool, delta: number, stats: Stats): number =>
  Math.min(poolMaximum(stats, pool), Math.max(0, (vitals[pool] ?? 0) + delta))

/** Whoever was full stays full when their maximum changes. */
export const bloodAtNewMaximum = (blood: number, previous: number, next: number): number =>
  blood === previous ? next : Math.min(blood, next)

export function bloodWarning(kind: CreatureKind, before: number, after: number) {
  if (kind !== 'cainita' || after >= before) return undefined
  if (after === 0) return { kind: 'bloodless' as const }
  const frenzy = rules.frenzy[after]
  return frenzy ? { kind: 'frenzy' as const, ...frenzy } : undefined
}

/** Without blood a cainite falls into letargo, however healthy. */
const bloodless: Condition = { word: 'Letargo', collapse: 'Letargo', penalty: 0, out: true }

export function conditionOf(kind: CreatureKind, stats: Stats, vitals: Vitals): Condition {
  const wounds = condition(vitals.wounds, trackOf(stats), kind, vitals)
  const drained = kind === 'cainita' && Boolean(stats.blood) && vitals.blood === 0
  return drained && wounds.collapse !== 'Muerte definitiva' ? bloodless : wounds
}

export interface CharacterState {
  stats: Stats
  vitals: Vitals
  condition: Condition
  penalty: number
  form?: FormChoice
  forms: FormChoice[]
}

export function characterState(
  kind: CreatureKind, base: Stats, custom?: Form[], vitals = freshVitals(base), key?: FormKey, ignorePenalty = false,
): CharacterState {
  const forms = formsOf(base, custom)
  const form = activeForm(forms, key)
  const stats = formStats(base, form)
  const cond = conditionOf(kind, stats, vitals)
  return { stats, vitals, condition: cond, penalty: ignorePenalty ? 0 : cond.penalty, form, forms }
}

export function formStats(base: Stats, form?: FormChoice): Stats {
  if (!form) return base
  const traits = { ...base.traits }
  for (const [trait, bonus] of Object.entries(form.bonus)) traits[trait] = Math.max(0, (traits[trait] ?? 0) + bonus)
  Object.assign(traits, form.set)
  const powers = form.powers ?? []
  return {
    ...base, traits, faith: form.faith ?? base.faith,
    powers: [...powers, ...base.powers.filter(({ name }) => !powers.some((p) => p.name === name))],
  }
}

type OwnedPower = DisciplinePower & { discipline?: string }

export const actionOf = ({ action }: Power): PowerAction => action ?? 'main'

/** The action of a power with this name unless it says otherwise: that of the rules, if it is one of theirs. */
export const usualAction = (name: string): PowerAction => actionOf(namedPowerReference(name)?.power ?? { name, effect: '' })

/** A power of a character. Writing only the name of one of the rules brings the rest. */
export function ownPower(p: Power): OwnedPower {
  if (p.reference) return p
  const entry = namedPowerReference(p.name)
  if (!entry) return p
  const action = p.action ?? entry.power.action
  const combat = p.combat ?? entry.power.combat
  const known = { ...entry.power, action, combat, discipline: entry.kind === 'discipline' ? entry.group : undefined, reference: entry.key }
  if (!p.traits && p.dice === undefined && !p.damage && !p.effect) return known
  return known.form
    ? { ...known, ...p, cost: p.cost ?? known.cost, action, combat, reference: entry.key }
    : { ...p, action, combat, melee: p.melee ?? known.melee, discipline: known.discipline, reference: entry.key }
}

/** What is written in the character's file, and whatever their disciplines give. */
export function ownedPowers(stats: Stats): OwnedPower[] {
  const { traits, powers, faith } = stats
  const own = [...attacksOf(stats), ...powers.map(ownPower)]
  const named = new Set(own.map((p) => fold(p.name)))
  const shapes = stats.garou
    ? rules.garouForms.powers.filter((p) => !named.has(fold(p.name))).map((p) => ({ ...p, reference: powerKey('garou', rules.garouForms.name, p.name) }))
    : []
  const given = [...rules.disciplines, { name: FAITH, powers: rules.faith }].flatMap((d) =>
    d.powers.filter((p) => !p.chosen && p.level !== undefined && p.level <= (d.name === FAITH ? (faith ?? 0) : (traits[d.name] ?? 0)) && !named.has(fold(p.name)))
      .map((p) => ({ ...p, discipline: d.name, reference: powerKey(d.name === FAITH ? 'faith' : 'discipline', d.name, p.name) })))
  return [...own, ...shapes, ...given.filter((p, i) => given.findIndex((q) => q.name === p.name) === i)]
}

export const powersOf = (stats: Stats): Power[] => ownedPowers(stats).filter((p) => !p.form)

/** The traits that some power, attack or form power of theirs rolls or adds to its damage. */
export function usedTraits(stats: Stats, forms: Form[] = []): Set<string> {
  const powers: Power[] = [...ownedPowers(stats), ...formsOf(stats, forms).flatMap((f) => f.powers ?? [])]
  return new Set(powers.flatMap((p) => [...(p.traits ?? []), ...rolledPool(stats.traits, p.traits ?? []).pool, ...(p.damage?.traits ?? [])]))
}

export interface FormChoice extends Form {
  key: FormKey
  /** Position of the matching custom form, if any. */
  customIndex?: number
  upgradeKeys?: string[]
  activation?: Power
  set?: Record<string, number>
  returnCost?: PowerCost
  brawlDamage?: number
  hideDetails?: boolean
  start?: boolean
}

/** Explicitly selects the natural shape even if the rules start in another form. */
export const NATURAL = 'natural'

/** The form somebody starts a fight in: the one named, or the one their rules start in. */
export function startingForm(forms: FormChoice[], name?: string): FormKey | undefined {
  if (name === NATURAL) return undefined
  return (name === undefined ? forms.find((f) => f.start) : forms.find((f) => fold(f.name) === fold(name)))?.key
}

export function formsOf(stats: Stats, custom: Form[] = []): FormChoice[] {
  const owned = ownedPowers(stats)
  const roots = new Map(owned.filter((p) => p.form?.name).map((p) => [p.name, p]))
  const upgrades = new Map<string, OwnedPower[]>()
  for (const power of owned) {
    const root = power.form?.upgrades
    if (!root) continue
    const base = roots.get(root) ?? ownPower({ name: root, effect: '' })
    if (!base.form?.name) continue
    roots.set(root, base)
    const list = upgrades.get(root) ?? []
    list.push(power)
    upgrades.set(root, list)
  }
  const available = [...roots.values()].flatMap((base): FormChoice[] => {
    const form = base.form
    const name = form?.name
    if (!name) return []
    const index = custom.findIndex((entry) => fold(entry.name) === fold(name))
    const local = custom[index]
    const bonus = { ...form.bonus }
    const set = { ...form.set }
    const withReference = (p: Power, parent?: string): Power =>
      parent ? { ...p, reference: formPowerKey(parent, p.name) } : p
    // Those of the creature replace the ones of the rules with the same name, and keep their text.
    const powers = new Map((form.powers ?? []).map((p) => [p.name, withReference(p, base.reference)]))
    for (const p of local?.powers ?? []) powers.set(p.name, { ...powers.get(p.name), ...p })
    let returnCost = form.returnCost
    let brawlDamage = form.brawlDamage ?? 0
    let { cost, action, effect } = base
    const improvements = upgrades.get(base.name) ?? []
    for (const upgrade of improvements) {
      if (!upgrade.form) continue
      for (const [trait, value] of Object.entries(upgrade.form.bonus)) bonus[trait] = (bonus[trait] ?? 0) + value
      Object.assign(set, upgrade.form.set)
      for (const p of upgrade.form.powers ?? []) {
        if (!powers.has(p.name)) powers.set(p.name, withReference(p, upgrade.reference))
      }
      cost = upgrade.cost ?? cost
      // A passive upgrade is always on, but changing into the form still takes its action.
      if (upgrade.action !== 'passive') action = upgrade.action ?? action
      returnCost = upgrade.form.returnCost ?? returnCost
      brawlDamage += upgrade.form.brawlDamage ?? 0
      effect = [effect, upgrade.effect].filter(Boolean).join(' · ')
    }
    return [{
      name: local?.name ?? name, faith: local?.faith, key: base.name, activation: { ...base, cost, action, effect }, customIndex: local ? index : undefined,
      bonus: { ...bonus, ...local?.bonus }, set, powers: [...powers.values()], returnCost, upgradeKeys: improvements.map((p) => p.name),
      brawlDamage, hideDetails: form.hideDetails, start: form.start,
    }]
  })
  return [
    ...custom.flatMap(({ name, bonus, powers, faith }, key) =>
      available.some((f) => f.customIndex === key) ? [] : [{ name, bonus, powers, faith, key }]),
    ...available,
  ]
}

export const activeForm = (forms: FormChoice[], key?: FormKey): FormChoice | undefined =>
  key === undefined ? undefined : forms.find((form) =>
    form.key === key || form.customIndex === key || (typeof key === 'string' && form.upgradeKeys?.includes(key)))

const COSTS = ['blood', 'resolucion', ...GAROU_POOLS] as const

export const hasCost = (cost?: PowerCost): boolean => COSTS.some((key) => cost?.[key])

export const canPay = (vitals: Vitals, cost?: PowerCost): boolean => COSTS.every((key) => (vitals[key] ?? 0) >= (cost?.[key] ?? 0))

/** What is left of each pool after paying. */
export const paid = (vitals: Vitals, cost?: PowerCost): Partial<Vitals> =>
  Object.fromEntries(COSTS.filter((key) => cost?.[key]).map((key) => [key, (vitals[key] ?? 0) - cost![key]!]))

/** The dots of a cainite's sheet. */
export const CAINITE_DOTS = 10

/** The stats of somebody new, before anything is decided. */
export function freshStats(cainite: boolean): Stats {
  const { attributes, virtues, willpower, generation } = rules.newCharacter
  return {
    traits: {
      ...Object.fromEntries(rules.attributes.flatMap((c) => c.traits).map((t) => [t, attributes])),
      ...(cainite ? Object.fromEntries(virtuesOf({}).map((t) => [t, virtues])) : {}),
      [rules.willpower]: willpower,
    },
    ...(cainite ? { blood: maxBlood(generation) } : {}),
    powers: [],
  }
}

/** Final dice pool of a power after wound penalties; undefined when it needs no roll. */
export function powerDice(power: Power, actor: Pick<CharacterState, 'stats' | 'penalty'>): number | undefined {
  const base = power.dice ?? (power.traits && sumTraits(actor.stats, power.traits))
  return base === undefined ? undefined : Math.max(0, base + actor.penalty)
}

/** What a sum is made of: each trait with its score, then fixed dice and what is added or taken away. */
export interface Addends {
  traits: [string, number][]
  dice?: number
  bonus?: number
  /** Of the form, to unarmed damage. */
  form?: number
  penalty?: number
}

/** The traits of a pool and the disciplines that add to them, without those of these at zero. */
const traitAddends = ({ traits }: Stats, pool: readonly string[]): [string, number][] =>
  boostedPool(pool).filter((t) => pool.includes(t) || traits[t]).map((t) => [t, traits[t] ?? 0])

export function powerDiceAddends(power: Power, actor: Pick<CharacterState, 'stats' | 'penalty'>): Addends | undefined {
  if (power.dice === undefined && !power.traits) return undefined
  return { traits: power.traits ? traitAddends(actor.stats, power.traits) : [], dice: power.dice, penalty: actor.penalty || undefined }
}

export function powerDamageAddends(power: Power, { stats, form }: Pick<CharacterState, 'stats' | 'form'>): Addends | undefined {
  const { damage } = power
  if (!damage) return undefined
  const brawl = power.traits?.includes('Pelea') ? (form?.brawlDamage ?? 0) : 0
  return { traits: traitAddends(stats, damage.traits ?? []), bonus: damage.bonus || undefined, form: brawl || undefined }
}

/** The traits of a pool with the disciplines that add to some of them, such as Celeridad to Destreza. */
export const boostedPool = (pool: readonly string[]): string[] =>
  [...new Set([...pool, ...pool.flatMap((t) => rules.boosts[t] ?? [])])]

/** A pool as this character rolls it: an ability they have none of gives way to its fallback, which makes it harder. */
export function rolledPool(traits: Record<string, number>, pool: readonly string[]): { pool: string[]; harder: number } {
  let harder = 0
  const rolled = pool.map((t) => {
    const fallback = rules.fallbacks[t]
    if (!fallback || traits[t]) return t
    harder += fallback.difficulty
    return fallback.trait
  })
  return { pool: [...new Set(rolled)], harder }
}

/** A difficulty, this much harder. One that is not a number keeps its words. */
export const harderDifficulty = (difficulty: Power['difficulty'], more: number): Power['difficulty'] =>
  !more ? difficulty : typeof difficulty === 'number' ? Math.min(10, difficulty + more) : difficulty === undefined ? `+${more}` : `${difficulty}, +${more}`

/** A power as this character rolls it, with the fallback of any ability they lack. */
export function rolledPower<P extends Power>(power: P, { traits }: Stats): P {
  if (!power.traits) return power
  const { pool, harder } = rolledPool(traits, power.traits)
  return harder ? { ...power, traits: pool, difficulty: harderDifficulty(power.difficulty, harder) } : power
}

const sumTraits = ({ traits }: Stats, pool: readonly string[]): number =>
  boostedPool(pool).reduce((sum, t) => sum + (traits[t] ?? 0), 0)

/** Damage before any extra attack successes, using the active form and no wound penalty. */
export function powerDamage(power: Power, { stats, form }: Pick<CharacterState, 'stats' | 'form'>) {
  const { damage } = power
  if (!damage) return undefined
  const brawl = power.traits?.includes('Pelea') ? (form?.brawlDamage ?? 0) : 0
  return { type: damage.type, dice: Math.max(0, sumTraits(stats, damage.traits ?? []) + (damage.bonus ?? 0) + brawl) }
}

/** {Trait} is its score. {Trait: a, b, c} is what the score picks: a at 1 or less, b at 2, the last one from there up. */
export const powerEffect = (power: Power, { traits, faith }: Stats): string =>
  power.effect.replace(/\{([^{}:]+)(?::([^{}]*))?\}/g, (_, name: string, table?: string) => {
    const trait = name.trim()
    const score = (trait === FAITH ? faith : traits[trait]) ?? 0
    if (table === undefined) return String(score)
    const rows = table.split(',').map((row) => row.trim())
    return rows[Math.min(rows.length, Math.max(1, score)) - 1] ?? ''
  })

export const absorption = ({ traits }: Stats) => ({
  stamina: traits['Resistencia'] ?? 0,
  fortitude: traits['Fortaleza'] ?? 0,
})

export const initiative = (stats: Stats, die: number): number =>
  sumTraits(stats, rules.initiative) + (stats.initiativeBonus ?? 0) + die

export const isInitiativeDie = (value: number): boolean => Number.isInteger(value) && value >= 1 && value <= 10

export const changeResolucion = (resolucion: number, delta: number): number => Math.max(0, resolucion + delta)

export function addMiniResolucion({ mini = 0, resolucion }: Vitals, delta: number): Pick<Vitals, 'mini' | 'resolucion'> {
  const goal = rules.resolucion.mini
  const total = Math.max(0, mini + delta)
  return { mini: total % goal, resolucion: resolucion + Math.floor(total / goal) }
}
