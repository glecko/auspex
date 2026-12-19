import { rules } from './rules'
import { traitKind } from './traits'

export type CostKind = 'attribute' | 'ability' | 'clanDiscipline' | 'discipline' | 'virtue' | 'willpower'

/** `first` is the price from 0 to 1; after that, the current score times `factor`. */
export type CostTable = Record<CostKind, { first: number; factor: number }>

export const clanDisciplinesOf = (clan: string): string[] => rules.clans[clan] ?? []

export function costKind(clan: string, trait: string): CostKind {
  const kind = traitKind(trait)
  // Only garou have pools, and they never buy anything.
  if (kind === 'pool') return 'willpower'
  return kind ?? (clanDisciplinesOf(clan).includes(trait) ? 'clanDiscipline' : 'discipline')
}

/** Price of taking a trait from one score to another; negative when it is lowered. */
export function xpCost(kind: CostKind, from: number, to: number): number {
  if (to < from) return -xpCost(kind, to, from)
  const { first, factor } = rules.xp[kind]
  let total = 0
  for (let score = from; score < to; score++) total += score === 0 ? first : score * factor
  return total
}
