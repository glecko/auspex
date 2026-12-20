import { breakingPoint, difficultyAgainst, powerHit, resistanceTo, traitsFaced, type PowerHit, type Used, type Victim } from './combat'
import {
  absorption, actionOf, boostedPool, characterState, conditionOf, formsOf, freshVitals, ownedPowers, powerDamage, rolledPool, shieldOf,
  startingResolucion, summonStats, trackOf, usualBoost, type FormChoice,
} from './creatures'
import { breedFormKey, woundGarou } from './garou'
import { addWound, healingCost, type Condition, type HealthLevel, type Wound } from './health'
import type { CreatureKind, Form, FormKey, Power, PowerCost, PowerResist, PowerSummon, Stats, Vitals } from './model'
import { fold } from './names'
import { fromRules, rules } from './rules'

/** Somebody who takes part in a worked out fight, as their sheet describes them. */
export interface Entrant {
  name: string
  /** On the side of the players, whether or not they are one. */
  ours: boolean
  player: boolean
  kind: CreatureKind
  stats: Stats
  forms?: Form[]
  form?: FormKey
  generation?: number
  breed?: string
  /** Names of the powers that they do not use. */
  hidden?: readonly string[]
  /** Brought by somebody during the fight. */
  summoned?: boolean
}

/** Every attribute. Blood can raise any of them, and the points it adds are listed in this order. */
export const attributes = fromRules((r) => r.attributes.flatMap(({ traits }) => traits))
export const staminaPlace = fromRules(() => attributes().indexOf('Resistencia'))

/** Programmed on their own, so nothing about them is read from the rules but whether somebody has them. */
const CELERIDAD = 'Celeridad'
const POTENCIA = 'Potencia'
const EXTRA_ADDITIONAL = 'Acción adicional extra'
const EXTRA_MAIN = 'Acción principal extra'
const SURE_DAMAGE = 'Éxitos de Potencia'
const SURE_SOAK = 'Absorción de Fortaleza'
/** Claws only hurt once they are out. */
const CLAWS = 'Garras'
const CLAWS_OUT = 'Armas salvajes'
export const PROGRAMMED: readonly string[] = [EXTRA_ADDITIONAL, EXTRA_MAIN, SURE_DAMAGE, SURE_SOAK, CLAWS_OUT]
/** The form in which the claws of cainites do garou less harm. */
const CRINOS = 'Crinos'

/** What attacks and other powers have in common. */
interface Move {
  name: string
  /** Places of the attributes in its roll. */
  raisedBy: number[]
  /** Rolled with a physical attribute. */
  bodily: boolean
  /** A blow: shields stop it, and Resistencia absorbs it even if it is aggravated. */
  physical: boolean
  blood: number
  cost?: PowerCost
}

export interface Attack extends Move {
  /** Its place among all the attacks of somebody, whatever their form. */
  slot: number
  dice: number
  difficulty: number
  damage: number
  /** The same of its damage. */
  damageRaisedBy: number[]
  bodilyDamage: boolean
  /** Of those of damage, the ones that blood turns into successes. */
  potencia: number
  type: Wound
  penetration: number
  reload: number
  /** Only with the claws out. */
  claws: boolean
  /** Aggravated damage from the body of a cainite, half of which is lethal to a garou in Crinos. */
  wild: boolean
}

/** A power that does to its victim what `combat` says. */
export interface Spell extends Move {
  /** Missing when nobody rolls. */
  dice?: number
  fire: boolean
  harder: number
  power: Used
  /** Against each stance of the fight, or undefined when it cannot be used: see `meet`. */
  against: (Against | undefined)[]
}

/** A power that brings creatures to the fight. */
export interface Summoning extends Move {
  /** Missing when nobody rolls. */
  dice?: number
  difficulty: number
  summon: PowerSummon
  control?: { dice: number; raisedBy: number[]; bodily: boolean; difficulty: number; needs: number }
  /** Attribute points that the blood of `boost` gives each time. */
  boost: number
  /** The creature, by the attribute points it has been given: see `summonedBy`. */
  creatures: Sheet[]
}

export interface Against {
  difficulty: number
  /** Places of the attributes of the victim that make it harder. */
  raisedBy: number[]
  /** Index n is what n successes do. */
  hits: PowerHit[]
  /** Successes gathered that are the end of them, if the power gathers any. */
  breaksAt?: number
  resist?: { dice: number; raisedBy: number[]; difficulty: number; roll: NonNullable<PowerResist['roll']> | 'once'; resolucion: number }
  /** What its effects are expected to be worth, kept by whoever works it out. */
  worth: Map<number, number[]>
}

/** Somebody in one of their forms. */
export interface Stance {
  /** Its place among those of everybody in the fight. */
  id: number
  key?: FormKey
  traits: Record<string, number>
  faith?: number
  attacks: Attack[]
  spells: Spell[]
  summonings: Summoning[]
  /** The one whose successes are gathered, which changes whom they go for. */
  breaker?: Spell
  stamina: number
  fortitude: number
  shield: number
  crinos: boolean
  /** What taking it asks for in the middle of a fight. Missing for whoever can only start in it. */
  change?: { additional: boolean; cost?: PowerCost }
}

/** What does not change in a fight. */
export interface Sheet extends Entrant {
  index: number
  track: HealthLevel[]
  stances: Stance[]
  /** The one they start in. */
  start: number
  slots: number
  /** Dice that each extra main action lacks, in the order they are used. */
  extras: number[]
  sureDamage: boolean
  sureSoak: boolean
  /** What taking the claws out costs, for whoever has them. */
  claws?: number
  /** Most points that blood adds to their attributes in a fight, on all of them together. */
  mostRaised: number
  /** Places of the attributes worth raising against these enemies, and those of them that are for suffering less: see `meet`. */
  raises: number[]
  defends: number[]
  /** Most blood spent in a turn, on everything together. */
  perTurn: number
  /** The wounds that their turns are expected to do, kept by whoever works them out: by how they stand, and against whom. */
  struck: Map<number, Map<number, number>>
}

const FIGHTING = ['Pelea', 'Armas C.C.', 'Tiro con Arco', 'Atletismo']
const isPhysical = ({ traits = [], damage }: Power): boolean =>
  Boolean(damage?.traits?.includes('Fuerza')) || traits.some((t) => t === 'Fuerza' || FIGHTING.includes(t))

/** The powers they would use in a fight, other than forms. */
export function usablePowers({ stats, hidden = [] }: Pick<Entrant, 'stats' | 'hidden'>) {
  const away = new Set(hidden.map(fold))
  return ownedPowers(stats).filter((p) => !p.form && !away.has(fold(p.name)))
}

const sumOf = (traits: Record<string, number>, pool: readonly string[]) => boostedPool(pool).reduce((sum, t) => sum + (traits[t] ?? 0), 0)
const placesOf = (pool: readonly string[]) => attributes().flatMap((t, place) => (pool.includes(t) ? [place] : []))
const isBodily = (pool: readonly string[]) => rules.attributes[0]!.traits.some((t) => pool.includes(t))

type State = ReturnType<typeof characterState>

function attacksOf(powers: Power[], { form, stats }: State, { kind, stats: { weapons = [] } }: Entrant, slotOf: (name: string) => number): Attack[] {
  const drawn = powers.some((p) => p.name === CLAWS_OUT)
  const inForm = new Set((form?.powers ?? []).map((p) => p.name))
  return powers.flatMap((p): Attack[] => {
    const { damage } = p
    if (!damage || actionOf(p) !== 'main') return []
    const { pool, harder } = rolledPool(stats.traits, p.traits ?? [])
    const base = p.difficulty ?? rules.weapons.difficulty
    if (typeof base !== 'number' || (!p.traits && p.dice === undefined)) return []
    const rolled = p.dice === undefined ? pool : []
    const hurting = damage.traits ?? []
    const physical = isPhysical(p)
    return [{
      name: p.name, slot: slotOf(p.name), dice: p.dice ?? sumOf(stats.traits, pool), raisedBy: placesOf(rolled), bodily: isBodily(rolled), difficulty: Math.min(10, base + harder),
      damage: powerDamage(p, { stats, form })!.dice, damageRaisedBy: placesOf(hurting), bodilyDamage: isBodily(hurting),
      potencia: boostedPool(hurting).includes(POTENCIA) ? (stats.traits[POTENCIA] ?? 0) : 0,
      type: damage.type, penetration: damage.penetration ?? 0, physical, reload: p.reload ?? 0, blood: p.cost?.blood ?? 0, cost: p.cost,
      claws: p.name === CLAWS && drawn && !inForm.has(CLAWS),
      wild: kind === 'cainita' && damage.type === 'a' && physical && !weapons.some((w) => w.name === p.name),
    }]
  })
}

const spellsOf = (powers: ReturnType<typeof usablePowers>, { stats }: State): Spell[] =>
  powers.flatMap((p): Spell[] => {
    if (!p.combat || p.combat.summon || p.damage || actionOf(p) !== 'main') return []
    const { pool, harder } = rolledPool(stats.traits, p.traits ?? [])
    const rolled = p.dice === undefined ? pool : []
    return [{
      name: p.name, dice: p.dice ?? (p.traits && sumOf(stats.traits, pool)), raisedBy: placesOf(rolled), bodily: isBodily(rolled), physical: isPhysical(p),
      fire: Boolean(p.combat.fire), harder, blood: p.cost?.blood ?? 0, cost: p.cost,
      power: { name: p.name, difficulty: p.difficulty, combat: p.combat, discipline: p.discipline }, against: [],
    }]
  })

const summoningsOf = (powers: ReturnType<typeof usablePowers>, { stats }: State): Summoning[] =>
  powers.flatMap((p): Summoning[] => {
    const summon = p.combat?.summon
    if (!summon || actionOf(p) !== 'main' || (p.traits && typeof p.difficulty !== 'number')) return []
    const { pool, harder } = rolledPool(stats.traits, p.traits ?? [])
    const { control, boost } = summon
    const ordered = control && rolledPool(stats.traits, control.traits)
    return [{
      name: p.name, dice: p.traits && sumOf(stats.traits, pool), raisedBy: placesOf(pool), bodily: isBodily(pool), physical: false,
      difficulty: Number(p.difficulty ?? 0) + harder, blood: p.cost?.blood ?? 0, cost: p.cost, summon,
      control: ordered && {
        dice: sumOf(stats.traits, ordered.pool), raisedBy: placesOf(ordered.pool), bodily: isBodily(ordered.pool),
        difficulty: control.difficulty + ordered.harder, needs: control.needs,
      },
      boost: boost ? (boost.points ?? stats.traits[boost.score ?? ''] ?? 0) : 0, creatures: [],
    }]
  })

/** The forms somebody can take in a fight. Versions of them that no power brings can only be started in. */
function stancesOf(entrant: Entrant, slotOf: (name: string) => number): Stance[] {
  const { kind, stats: base, forms: custom, form: start, hidden = [] } = entrant
  const away = new Set(hidden.map(fold))
  const usable = ({ activation, name }: FormChoice) => activation && !away.has(fold(activation.name)) && !away.has(fold(name))
  const forms = formsOf(base, custom).filter((f) => usable(f) || f.key === start)
  const natural = start === undefined || kind === 'garou' ? [undefined] : []
  return [...natural, ...forms].map((choice): Stance => {
    const state = characterState(kind, base, custom, undefined, choice?.key)
    const { stats } = state
    const powers = usablePowers({ stats, hidden })
    const spells = spellsOf(powers, state)
    const activation = choice && usable(choice) ? choice.activation : undefined
    return {
      id: -1, key: choice?.key, traits: stats.traits, faith: stats.faith, attacks: attacksOf(powers, state, entrant, slotOf), spells,
      summonings: entrant.summoned ? [] : summoningsOf(powers, state),
      breaker: spells.find((s) => s.power.combat!.breaksAt), ...absorption(stats),
      shield: shieldOf(stats), crinos: kind === 'garou' && choice?.name === CRINOS,
      change: kind === 'garou' ? { additional: true } : activation && { additional: actionOf(activation) === 'additional', cost: activation.cost },
    }
  })
}

export function fighterSheet(entrant: Entrant, index: number): Sheet {
  const { kind, stats, form } = entrant
  const powers = usablePowers(entrant)
  const powerNamed = (name: string) => powers.find((p) => p.name === name)
  const bloodPerTurn = kind === 'cainita' ? (stats.bloodPerTurn ?? 0) : 0
  const names: string[] = []
  const slotOf = (name: string) => (names.includes(name) ? names.indexOf(name) : names.push(name) - 1)
  const stances = stancesOf(entrant, slotOf)
  const claws = powerNamed(CLAWS_OUT)
  return {
    ...entrant, index, track: trackOf(stats), stances, start: Math.max(0, stances.findIndex((s) => s.key === form)), slots: names.length,
    // Every even point of Celeridad gives a main action, with as many dice less as that point.
    extras: powerNamed(EXTRA_MAIN) ? Array.from({ length: Math.floor((stats.traits[CELERIDAD] ?? 0) / 2) }, (_, i) => 2 * (i + 1)) : [],
    sureDamage: Boolean(powerNamed(SURE_DAMAGE)), sureSoak: Boolean(powerNamed(SURE_SOAK)), claws: claws && (claws.cost?.blood ?? 0),
    mostRaised: bloodPerTurn, raises: [], defends: [], perTurn: kind === 'cainita' ? bloodPerTurn : Infinity, struck: new Map(),
  }
}

/** Successes beyond these do not make a creature any better. */
const MOST_POINTS = 10

/** The sheets of whatever somebody could bring to the fight, numbered from this index on. What they bring summons nothing itself. */
export function summonedBy(summoner: Sheet, index: number): Sheet[] {
  const made = new Map<string, Sheet>()
  for (const { summon, boost, creatures } of summoner.stances.flatMap((s) => s.summonings)) {
    const creature = rules.summons[summon.creature]!
    const most = summon.points ? MOST_POINTS : summon.boost?.points ? boost * Math.min(MOST_POINTS, summoner.perTurn) : boost
    for (let points = 0; points <= most; points += summon.points ?? Math.max(1, boost)) {
      const key = `${creature.id} ${points}`
      const sheet = made.get(key) ?? fighterSheet({
        name: creature.name, ours: summoner.ours, player: false, kind: creature.kind, stats: summonStats(creature, summoner.stats, usualBoost(creature, points)), summoned: true,
      }, index + made.size)
      made.set(key, sheet)
      creatures[points] = sheet
    }
  }
  return [...made.values()]
}

/** Works out what each power does to each of the enemies of whoever has it, in every form. */
export function meet(sheets: readonly Sheet[]): void {
  sheets.flatMap((s) => s.stances).forEach((stance, id) => {
    stance.id = id
  })
  for (const sheet of sheets) {
    for (const stance of sheet.stances) {
      const user: Stats = { ...sheet.stats, traits: stance.traits }
      for (const spell of stance.spells) {
        for (const enemy of sheets.filter((s) => s.ours !== sheet.ours)) {
          for (const { id, traits, faith } of enemy.stances) spell.against[id] = againstOf(spell, user, { ...enemy.stats, traits }, { kind: enemy.kind, faith })
        }
      }
    }
  }
  for (const sheet of sheets.filter((s) => s.mostRaised > 0)) {
    // What is not on the sheet cannot be raised.
    const worthRaising = (places: number[]) => [...new Set(places)].filter((i) => sheet.stats.traits[attributes()[i]!] !== undefined)
    const faced = sheets.filter((s) => s.ours !== sheet.ours).flatMap((s) => s.stances.flatMap(({ spells }) => spells))
      .flatMap(({ against }) => sheet.stances.flatMap(({ id }) => [...(against[id]?.raisedBy ?? []), ...(against[id]?.resist?.raisedBy ?? [])]))
    const used = sheet.stances.flatMap(({ attacks, spells }) => [...attacks.flatMap((a) => [...a.raisedBy, ...a.damageRaisedBy]), ...spells.flatMap((s) => s.raisedBy)])
    sheet.defends = worthRaising([staminaPlace(), ...faced])
    sheet.raises = worthRaising([...sheet.defends, ...used])
  }
}

function againstOf({ power, harder, dice = 1 }: Spell, user: Stats, victim: Stats, who: Victim): Against | undefined {
  const difficulty = difficultyAgainst(power, user, victim) ?? (power.difficulty === undefined ? rules.weapons.difficulty : undefined)
  const asked = power.combat!.resist
  const resist = resistanceTo(power, user, victim)
  const breaksAt = breakingPoint(power, victim)
  if (difficulty === undefined || (asked && !resist) || (power.combat!.breaksAt && breaksAt === undefined)) return undefined
  const faced = traitsFaced(power)
  return {
    difficulty: Math.min(10, difficulty + harder), raisedBy: placesOf(faced.difficulty), worth: new Map(),
    // As many successes as blood and Resolución can add to all of its dice.
    hits: Array.from({ length: dice + (user.bloodPerTurn ?? 0) + startingResolucion(user) + 1 }, (_, n) => powerHit(power, user, who, n)!),
    breaksAt: breaksAt && Math.max(1, breaksAt),
    resist: asked && resist && { ...resist, raisedBy: placesOf(faced.resist), roll: asked.roll ?? 'once', resolucion: asked.cost?.['resolucion'] ?? 0 },
  }
}

/** Dice that somebody has lost to a power, for some turns of theirs. */
export interface Loss {
  power: string
  dice: number
  physicalDice: number
  turns: number
}

/** Somebody in the middle of a fight. */
export interface Fighter {
  sheet: Sheet
  /** Their place among the fighters. Several may share a sheet. */
  place: number
  stance: Stance
  vitals: Vitals
  condition: Condition
  /** Points that blood has added to each attribute. */
  raised: number[]
  /** Blood spent this turn. */
  spent: number
  /** Whether they have already absorbed with sure successes this turn. */
  braced: boolean
  /** Turns of their own that have begun. */
  turns: number
  /** For each attack, the turns of reloading it still needs, and the first turn in which it can be used. */
  unloaded: number[]
  readyAt: number[]
  clawsOut: boolean
  losses: Loss[]
  /** Successes gathered against them by each power. With too many there is nothing left of them, as when a creature goes back where it came from. */
  gathered: Map<string, number>
  gone: boolean
  /** What those add up to: dice of every roll, and of those with a physical attribute besides. */
  lostDice: number
  lostPhysical: number
  /** Turns in which they will do nothing, and the roll that would end it. */
  lostTurns: number
  escape?: { dice: number; difficulty: number }
  /** Turns left without penalties for their wounds. */
  ignoring: number
  /** Place of whoever they went for last. */
  target?: number
  /** What they have brought to the fight. */
  summons: Fighter[]
  /** Turns of their own until they go back where they came from. */
  staying?: number
}

export const freshFighter = (sheet: Sheet, place = sheet.index): Fighter => ({
  sheet, place, stance: sheet.stances[sheet.start]!, vitals: freshVitals(sheet.stats), condition: { penalty: 0, out: false }, raised: attributes().map(() => 0),
  spent: 0, braced: false, turns: 0, unloaded: new Array<number>(sheet.slots).fill(0), readyAt: new Array<number>(sheet.slots).fill(0), clawsOut: false,
  gathered: new Map(), gone: false, summons: [], losses: [], lostDice: 0, lostPhysical: 0, lostTurns: 0, ignoring: 0,
})

/** Points that blood has added to the attributes in these places. */
export function raisedIn(places: readonly number[], raised: readonly number[]): number {
  let sum = 0
  for (const place of places) sum += raised[place]!
  return sum
}

/** Nothing is left to finish off. What was summoned does not outlive its fall. */
export const isDead = ({ sheet, condition: { collapse, out } }: Fighter): boolean =>
  collapse === 'Muerte definitiva' || collapse === 'Muerto' || (out && Boolean(sheet.summoned))

export const boxesLeft = ({ sheet, vitals }: Fighter): number => sheet.track.length - vitals.wounds.length

export const penaltyOf = ({ ignoring, condition }: Fighter): number => (ignoring > 0 ? 0 : condition.penalty)

/** Nobody spends the blood that would leave them below this. */
export const BLOOD_KEPT = 5

export const spendable = ({ sheet, vitals, spent }: Fighter): number => Math.max(0, Math.min(sheet.perTurn - spent, vitals.blood - BLOOD_KEPT))

export function spend(who: Fighter, blood: number): void {
  if (blood === 0) return
  who.vitals = { ...who.vitals, blood: who.vitals.blood - blood }
  who.spent += blood
}

export function changed(who: Fighter): void {
  who.condition = who.gone ? { penalty: 0, out: true, collapse: 'Muerte definitiva' } : conditionOf(who.sheet.kind, who.sheet.stats, who.vitals)
  // Unconscious by lethal damage, a garou lies in the form they were born in.
  if (who.condition.breedForm) who.stance = who.sheet.stances.find((s) => s.key === breedFormKey(who.sheet.breed)) ?? who.stance
}

export function hurt(who: Fighter, type: Wound, count: number): void {
  const { kind, track } = who.sheet
  // Enough to fill the track with the worst wounds. A power that kills outright does many more.
  for (let i = Math.min(count, 3 * track.length); i > 0; i--) {
    who.vitals = { ...who.vitals, ...(kind === 'garou' ? woundGarou(who.vitals, type, track.length) : { wounds: addWound(who.vitals.wounds, type, track.length) }) }
  }
  changed(who)
}

export function setLosses(who: Fighter, losses: Loss[]): void {
  who.losses = losses
  who.lostDice = losses.reduce((sum, l) => sum + l.dice, 0)
  who.lostPhysical = losses.reduce((sum, l) => sum + l.physicalDice, 0)
}

/** Lethal wounds go first: they cost the same as bashing ones, and only they bring letargo. Aggravated ones cost the most. */
export const HEALING_ORDER: readonly Wound[] = ['l', 'c', 'a']

/** The next wound that somebody would heal with this much blood. */
export const nextHealing = (who: Fighter, wounds: readonly Wound[], blood: number): Wound | undefined =>
  HEALING_ORDER.find((w) => wounds.includes(w) && healingCost(who.sheet.kind, w) <= blood && !(w === 'a' && who.vitals.aggravatedHealed !== undefined))
