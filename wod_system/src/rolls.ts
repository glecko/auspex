import { netDistribution } from './dice'
import { fromRules, rules } from './rules'

/** Rolls for working out fights, many times over: net successes, where less than none counts as none. */

export type Random = () => number

/** The same numbers from 0 to 1 every time for the same seed (mulberry32). */
export function seeded(seed: number): Random {
  let at = seed | 0
  return () => {
    at = (at + 0x6d2b79f5) | 0
    let x = Math.imul(at ^ (at >>> 15), 1 | at)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

export const d10 = (random: Random): number => 1 + Math.floor(random() * 10)

const chances: number[][][] = []

/** Index n holds the chance of n net successes. */
export function netChances(dice: number, difficulty: number): number[] {
  const known = (chances[difficulty] ??= [])
  return (known[dice] ??= (() => {
    const all = netDistribution(dice, difficulty)
    return [all.slice(0, dice + 1).reduce((sum, p) => sum + p, 0), ...all.slice(dice + 1)]
  })())
}

export function netRoll(random: Random, dice: number, difficulty: number): number {
  if (dice <= 0) return 0
  const of = netChances(dice, difficulty)
  let left = random()
  for (let n = 0; n < of.length; n++) {
    left -= of[n]!
    if (left < 0) return n
  }
  return of.length - 1
}

const absorptions = fromRules(() => new Map<number, number>())

/** Of this many wounds, how many are expected to get through these dice, up to `most`. */
export function expectedAbsorbed(wounds: number, dice: number, difficulty: number, most: number): number {
  if (wounds <= 0) return 0
  const key = wounds + 128 * (dice + 128 * (difficulty + 16 * most))
  const known = absorptions()
  let found = known.get(key)
  if (found === undefined) {
    found = netChances(dice, difficulty).reduce((sum, q, less) => sum + q * Math.min(most, Math.max(0, wounds - less)), 0)
    known.set(key, found)
  }
  return found
}

const throughs = fromRules(() => new Map<number, number>())

/** Wounds expected of these dice of damage, up to `most`, once absorbed. `sure`: successes nobody rolls, less those of whoever absorbs. */
export function expectedThrough(damage: number, sure: number, soak: number, most: number): number {
  const key = damage + 128 * (sure + 64 + 128 * (soak + 128 * most))
  const known = throughs()
  let found = known.get(key)
  if (found === undefined) {
    const { difficulty } = rules.weapons
    found = netChances(damage, difficulty).reduce((sum, p, n) => sum + p * expectedAbsorbed(n + sure, soak, difficulty, most), 0)
    known.set(key, found)
  }
  return found
}

/** An attack once its dice are known: what stops it and what it does. */
export interface Blow {
  /** Dice of defence that take hits away. */
  shield: number
  /** Dice of damage, to which the net hits are added. */
  damage: number
  sure: number
  soak: number
  most: number
}

const landed = fromRules(() => new Map<number, number>())

const blowKey = ({ shield, damage, sure, soak, most }: Blow): number => shield + 8 * (damage + 64 * (sure + 32 + 64 * (soak + 64 * most)))

/** Wounds expected of an attack that has got these hits. */
export function expectedFrom(hits: number, blow: Blow): number {
  if (hits <= 0) return 0
  const key = hits + 64 * blowKey(blow)
  const known = landed()
  let found = known.get(key)
  if (found === undefined) {
    const { shield, damage, sure, soak, most } = blow
    found = netChances(shield, rules.weapons.difficulty).reduce((sum, q, less) => sum + (hits > less ? q * expectedThrough(damage + hits - less, sure, soak, most) : 0), 0)
    known.set(key, found)
  }
  return found
}

const attempts = fromRules(() => new Map<number, number>())

/** Wounds expected of one attack, counting the chance that it misses. `bonus`: hits nobody rolls. */
export function expectedWounds(dice: number, difficulty: number, blow: Blow, bonus = 0): number {
  if (dice <= 0 && bonus === 0) return 0
  const key = dice + 64 * (difficulty + 16 * (bonus + 2 * blowKey(blow)))
  const known = attempts()
  let found = known.get(key)
  if (found === undefined) {
    found = netChances(Math.max(0, dice), difficulty).reduce((sum, p, n) => sum + p * expectedFrom(n + bonus, blow), 0)
    known.set(key, found)
  }
  return found
}
