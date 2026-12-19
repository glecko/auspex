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
}

type Used = Power & { discipline?: string }

/** A value, or the one for this score or these successes: the first at 1, the last for any higher. */
const atLevel = (value: number | number[], level: number): number =>
  typeof value === 'number' ? value : level < 1 ? 0 : value[Math.min(level, value.length) - 1]!

/** What a power whose roll got these successes does to a victim of this kind. Nothing for one that is not modelled. One without a roll has one success. */
export function powerHit(power: Used, user: Stats, victim: CreatureKind, successes: number): PowerHit | undefined {
  const { combat } = power
  if (!combat) return undefined
  const level = user.traits[power.discipline ?? ''] ?? 0
  const counted = Math.min(Math.max(0, successes), combat.max ?? Infinity)
  const total = (of: (toll: PowerToll) => number | undefined) =>
    successes < 1 ? 0 : (combat.perSuccess ? of(combat.perSuccess) ?? 0 : 0) * counted + (combat.onSuccess ? of(combat.onSuccess) ?? 0 : 0)
  const multiply = (value: number) => Math.floor(Math.abs(value) * (combat.multipliers?.[victim] ?? 1))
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
  }
}

const OWN_LEVEL = 'nivel de la senda'
const WILLPOWER = 'FDV'

/**
 * The difficulty of a power against this victim, from 2 to 10. One in words adds numbers and traits of the victim, such as
 * "Coraje + 4" or "FDV", or the score of whoever uses it ("nivel de la senda"). Undefined when it depends on anything else,
 * or on an attribute, a virtue or a willpower that is not written on the victim's sheet.
 */
export function difficultyAgainst({ difficulty, discipline }: Used, user: Stats, victim: Stats): number | undefined {
  if (difficulty === undefined || typeof difficulty === 'number') return difficulty
  let sum = 0
  for (const term of difficulty.replace(/ del objetivo\b/g, '').split('+').map((t) => t.trim())) {
    const value = /^\d+$/.test(term) ? Number(term) : fold(term) === OWN_LEVEL ? user.traits[discipline ?? ''] : scoreOf(victim.traits, term)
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
  const scores = combat.resist.traits.map((trait) => scoreOf(victim.traits, trait))
  // The other way round: in this roll it is the victim who faces the traits of whoever uses the power.
  const difficulty = difficultyAgainst({ name: '', effect: '', difficulty: combat.resist.difficulty }, victim, user)
  if (difficulty === undefined || scores.includes(undefined)) return undefined
  return { dice: scores.reduce<number>((sum, score) => sum + score!, 0), difficulty }
}

function scoreOf(traits: Record<string, number>, written: string): number | undefined {
  const trait = fold(written) === fold(WILLPOWER) ? rules.willpower : allTraits().find((t) => fold(t) === fold(written))
  if (!trait) return undefined
  // Whoever follows Instinto rolls it wherever Autocontrol is asked for.
  const at = rules.virtues.findIndex((options) => options.includes(trait))
  const score = traits[at < 0 ? trait : virtuesOf(traits)[at]!]
  const kind = traitKind(trait)
  return score ?? (kind === 'ability' || kind === undefined ? 0 : undefined)
}
