import type { Wound } from './health'
import type { CreatureKind, Power, PowerToll, Stats } from './model'
import { fold } from './names'
import { rules } from './rules'
import { allTraits, traitKind, virtuesOf } from './traits'

/** What a roll of a power does to one victim, before they absorb or resist anything. */
export interface PowerHit {
  wounds: number
  type?: Wound
  /** Difficulty of absorbing the wounds, or "none" if nothing does. Missing for the usual one. */
  soak?: number | 'none'
  /** Dice lost, in every roll and only in those with a physical attribute. */
  dice: number
  physicalDice: number
  /** Blood lost, and how much of it goes to whoever used the power. */
  blood: number
  stolenBlood: number
  /** Turns without those dice. */
  turns: number
  /** Turns in which the victim does nothing for their own side. */
  lostTurns: number
  /** Successes that stay against the victim until there are enough: see `breakingPoint`. */
  gathered: number
}

/** What matters here of a power, and the discipline it comes from. */
export type Used = Pick<Power, 'name' | 'difficulty' | 'combat'> & { discipline?: string }

/** A value, or the one for this score or these successes: the first at 1, the last for any higher. */
const atLevel = (value: number | number[], level: number): number =>
  typeof value === 'number' ? value : level < 1 ? 0 : value[Math.min(level, value.length) - 1]!

/** Who suffers a power, for what depends on that alone. */
export interface Victim {
  kind: CreatureKind
  faith?: number
}

/** What a power whose roll got these successes does to this victim. Nothing for one that is not modelled. One without a roll has one success. */
export function powerHit(power: Used, user: Stats, victim: Victim, successes: number): PowerHit | undefined {
  const { combat } = power
  if (!combat) return undefined
  const level = user.traits[power.discipline ?? ''] ?? 0
  const counted = Math.min(Math.max(0, successes), combat.max ?? Infinity)
  const total = (of: (toll: PowerToll) => number | undefined) =>
    successes < 1 ? 0 : (combat.perSuccess ? of(combat.perSuccess) ?? 0 : 0) * counted + (combat.onSuccess ? of(combat.onSuccess) ?? 0 : 0)
  const { multipliers = {} } = combat
  const times = (victim.kind === 'mortal' && victim.faith ? multipliers.faithful : undefined) ?? multipliers[victim.kind] ?? 1
  const multiply = (value: number) => Math.floor(Math.abs(value) * times)
  const multiplied = (of: (toll: PowerToll) => number | undefined) => multiply(total(of))
  const tabled = combat.bySuccesses ? atLevel(combat.bySuccesses.lostTurns, counted) : 0
  const stolenBlood = total((toll) => toll.stolenBlood)
  return {
    wounds: multiplied((toll) => toll.wounds && atLevel(toll.amount ?? 1, level)),
    type: combat.perSuccess?.wounds ?? combat.onSuccess?.wounds,
    soak: combat.soak === undefined || combat.soak === 'none' ? combat.soak : atLevel(combat.soak, level),
    // As positive amounts: the rules write them as what they change.
    dice: multiplied((toll) => toll.dice), physicalDice: multiplied((toll) => toll.physicalDice),
    blood: Math.abs(total((toll) => toll.blood)) + stolenBlood, stolenBlood,
    turns: successes < 1 ? 0 : (combat.turns ?? 0) + total((toll) => toll.turns),
    lostTurns: multiply(total((toll) => toll.lostTurns) + tabled),
    gathered: combat.breaksAt ? multiply(counted) : 0,
  }
}

const OWN_LEVEL = 'nivel de la senda'
const WILLPOWER = 'FDV'

/** What a difficulty in words adds. */
const termsOf = (difficulty: string): string[] => difficulty.replace(/ del objetivo\b/g, '').split('+').map((t) => t.trim())
const isNumber = (term: string): boolean => /^\d+$/.test(term)

/**
 * The difficulty of a power against this victim, from 2 to 10. One in words adds numbers and traits of the victim, such as
 * "Coraje + 4" or "FDV", or the score of whoever uses it ("nivel de la senda"). Undefined when it depends on anything else,
 * or on an attribute, a virtue or a willpower that is not written on the victim's sheet.
 */
export function difficultyAgainst({ difficulty, discipline }: Used, user: Stats, victim: Stats): number | undefined {
  if (difficulty === undefined || typeof difficulty === 'number') return difficulty
  let sum = 0
  for (const term of termsOf(difficulty)) {
    const value = isNumber(term) ? Number(term) : fold(term) === OWN_LEVEL ? user.traits[discipline ?? ''] : scoreOf(victim.traits, term)
    if (value === undefined) return undefined
    sum += value
  }
  return Math.min(10, Math.max(2, sum))
}

/**
 * The dice and the difficulty of the victim's roll against a power. Undefined when it has none, or when it depends on something
 * that is not written on one of the sheets.
 */
export function resistanceTo({ combat }: Used, user: Stats, victim: Stats): { dice: number; difficulty: number } | undefined {
  if (!combat?.resist) return undefined
  const named = combat.resist.traits.map(traitOf)
  // Disciplines such as Fortaleza add to the pools of their attribute, as in any other roll.
  const boosts = [...new Set(named.flatMap((t) => (t && rules.boosts[t]) || []))].filter((b) => !named.includes(b))
  const scores = [...combat.resist.traits.map((trait) => scoreOf(victim.traits, trait)), ...boosts.map((b) => victim.traits[b] ?? 0)]
  // The other way round: in this roll it is the victim who faces the traits of whoever uses the power.
  const difficulty = difficultyAgainst({ name: '', difficulty: combat.resist.difficulty }, victim, user)
  if (difficulty === undefined || scores.includes(undefined)) return undefined
  return { dice: scores.reduce<number>((sum, score) => sum + score!, 0), difficulty }
}

/** How many gathered successes are the end of this victim. Undefined if the power gathers none, or if the sheet does not say. */
export const breakingPoint = ({ combat }: Used, victim: Stats): number | undefined =>
  combat?.breaksAt === undefined ? undefined : scoreOf(victim.traits, combat.breaksAt)

/**
 * The traits that the rolls of this power need and that are not on the sheet of the victim, or on that of whoever uses it.
 * Undefined when its words ask for something that no sheet has.
 */
export function missingAgainst({ difficulty, discipline, combat }: Used, user: Stats, victim: Stats): { user: string[]; victim: string[] } | undefined {
  const missing = { user: [] as string[], victim: [] as string[] }
  const look = (written: number | string | undefined, side: 'user' | 'victim'): boolean => typeof written !== 'string' || termsOf(written).every((term) => {
    if (isNumber(term) || (fold(term) === OWN_LEVEL && discipline)) return true
    const trait = traitOf(term)
    if (trait && scoreOf((side === 'user' ? user : victim).traits, term) === undefined) missing[side].push(trait)
    return trait !== undefined
  })
  const known = look(difficulty, 'victim') && look(combat?.breaksAt, 'victim') && look(combat?.resist?.difficulty, 'user') && (combat?.resist?.traits ?? []).every((t) => look(t, 'victim'))
  return known ? missing : undefined
}

/** The traits of the victim that the difficulty of a power adds up, and those that they resist it with. */
export function traitsFaced({ difficulty, combat }: Used): { difficulty: string[]; resist: string[] } {
  const named = (terms: string[]) => terms.flatMap((t) => traitOf(t) ?? [])
  return { difficulty: typeof difficulty === 'string' ? named(termsOf(difficulty)) : [], resist: named(combat?.resist?.traits ?? []) }
}

const traitOf = (written: string): string | undefined =>
  fold(written) === fold(WILLPOWER) ? rules.willpower : allTraits().find((t) => fold(t) === fold(written))

function scoreOf(traits: Record<string, number>, written: string): number | undefined {
  const trait = traitOf(written)
  if (!trait) return undefined
  // Whoever follows Instinto rolls it wherever Autocontrol is asked for.
  const at = rules.virtues.findIndex((options) => options.includes(trait))
  const score = traits[at < 0 ? trait : virtuesOf(traits)[at]!]
  const kind = traitKind(trait)
  return score ?? (kind === 'ability' || kind === undefined ? 0 : undefined)
}
