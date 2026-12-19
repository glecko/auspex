import { boostedPool, rolledPool } from './creatures'
import { rules } from './rules'
import { traitKind } from './traits'

/** Exact distribution of the net result of `dice` D10s at `difficulty`. Index i holds P(net = i - dice). */
export function netDistribution(dice: number, difficulty: number): number[] {
  const success = (11 - difficulty) / 10
  const one = 0.1
  const nothing = 1 - success - one
  let dist = [1]
  for (let n = 0; n < dice; n++) {
    const next = new Array<number>(dist.length + 2).fill(0)
    dist.forEach((p, i) => {
      next[i] = next[i]! + p * one
      next[i + 1] = next[i + 1]! + p * nothing
      next[i + 2] = next[i + 2]! + p * success
    })
    dist = next
  }
  return dist
}

export interface Roll {
  dice: number
  difficulty: number
  /** Maximum net successes; undefined means unlimited. */
  cap?: number
  /** Resolución spent before the roll. */
  resolucion?: number
}

/** Probability, 0 to 1, of at least `successes`. Resolución adds successes, guarantees them and raises the cap. */
export function chanceOfAtLeast(successes: number, { dice, difficulty, cap, resolucion = 0 }: Roll): number {
  if (successes <= resolucion) return 1
  if (cap !== undefined && successes > cap + resolucion) return 0
  const dist = netDistribution(dice, difficulty)
  const needed = successes - resolucion
  let total = 0
  for (let i = dist.length - 1; i >= 0 && i - dice >= needed; i--) total += dist[i]!
  return total
}

export type Limit = { kind: 'abilities' } | { kind: 'none' } | { kind: 'trait'; trait: string }

/** Only whoever has the most, or the least, of a trait or of dice (`by: null`). */
export interface Who {
  order: 'most' | 'least'
  by: string | null
}

export interface Check {
  traits: string[]
  difficulty: number
  limit: Limit
  /** Missing when everybody rolls. */
  who?: Who
  /** Resolución that each spends before the roll. */
  resolucion?: number
}

export interface Roller {
  id: string
  name: string
  traits: Record<string, number>
  /** Wound penalty, zero or negative. */
  penalty: number
}

export interface Odds {
  /** One line per number of successes that somebody can reach. */
  lines: {
    successes: number
    chances: { id: string; name: string; chance: number }[]
    /** Chance that at least one of them gets there. Missing when only one person rolls. */
    somebody?: number
  }[]
  /** Trait that everyone lacks, when nobody can roll. */
  everyoneLacks?: string
}

export const DEFAULT_DIFFICULTY = 6

export function checkOdds(check: Check, rollers: readonly Roller[]): Odds {
  const asked = check.limit.kind === 'none' ? [] : check.limit.kind === 'trait' ? [check.limit.trait] : check.traits.filter((t) => traitKind(t) === 'ability')
  const everybody = rollers.flatMap((r) => {
    const score = (t: string) => r.traits[t] ?? 0
    // Whoever lacks an ability with a fallback rolls that instead, at a higher difficulty.
    const { pool, harder } = rolledPool(r.traits, check.traits)
    const limiting = rolledPool(r.traits, asked).pool
    const cap = limiting.length > 0 ? limiting.reduce((sum, t) => sum + score(t), 0) : undefined
    // Disciplines such as Celeridad add to the pool, but never to the cap.
    const dice = boostedPool(pool).reduce((sum, t) => sum + score(t), 0) + r.penalty
    const difficulty = Math.min(10, check.difficulty + harder)
    const { who } = check
    return cap === 0 || dice <= 0 ? [] : [{ id: r.id, name: r.name, dice, cap, difficulty, rank: !who ? 0 : who.by === null ? dice : score(who.by) }]
  })
  const ranks = everybody.map((r) => r.rank)
  const wanted = check.who?.order === 'least' ? Math.min(...ranks) : Math.max(...ranks)
  // A tie leaves several: the table decides which of them rolls.
  const able = check.who ? everybody.filter((r) => r.rank === wanted) : everybody
  const lines = [1, 2, 3].flatMap((successes) => {
    const chances = able
      .map(({ id, name, dice, cap, difficulty }) => ({
        id, name, chance: chanceOfAtLeast(successes, { dice, difficulty, cap, resolucion: check.resolucion }),
      }))
      .filter((c) => c.chance > 0)
      .sort((a, b) => b.chance - a.chance)
    if (chances.length === 0) return []
    if (check.who || chances.length === 1) return [{ successes, chances }]
    return [{ successes, chances, somebody: 1 - chances.reduce((none, c) => none * (1 - c.chance), 1) }]
  })
  const lacks = (r: Roller, t: string) => !r.traits[t] && !r.traits[rules.fallbacks[t]?.trait ?? t]
  const everyoneLacks = asked.find((t) => rollers.every((r) => lacks(r, t)))
  return able.length === 0 && everyoneLacks ? { lines, everyoneLacks } : { lines }
}
