import { absorption, canPay, freshVitals, powerDamage, powerDice, powersOf, rolledPower, shieldOf, trackOf, type FormChoice } from './creatures'
import { DEFAULT_DIFFICULTY } from './dice'
import type { Power, Stats } from './model'

/** Net successes that one die gives on average: those it wins, less the one that takes one away. */
export const averagePerDie = (difficulty: number): number => (11 - difficulty) / 10 - 0.1

export interface Fighter {
  stats: Stats
  form?: FormChoice
}

export interface SideEstimate {
  /** Expected each turn, if everybody uses their best attack. */
  wounds: number
  health: number
}

const difficultyOf = ({ difficulty }: Power): number => (typeof difficulty === 'number' ? difficulty : DEFAULT_DIFFICULTY)

/** Wounds one attack is expected to leave on one victim each turn, counting those spent reloading. */
function woundsOf(power: Power, attacker: Fighter, victim: Fighter): number {
  const { stats, form } = attacker
  const damage = powerDamage(power, { stats, form })
  if (!damage) return 0
  const rolled = rolledPower(power, stats)
  const dice = powerDice(rolled, { stats, penalty: 0 })
  const hits = dice === undefined ? 0 : dice * averagePerDie(difficultyOf(rolled))
  const landed = hits - shieldOf(victim.stats) * averagePerDie(DEFAULT_DIFFICULTY)
  if (dice !== undefined && landed <= 0) return 0
  const { stamina, fortitude } = absorption(victim.stats)
  const absorbed = Math.max(0, stamina - (power.damage?.penetration ?? 0)) + fortitude
  return Math.max(0, (damage.dice + landed - absorbed) * averagePerDie(DEFAULT_DIFFICULTY)) / (1 + (power.reload ?? 0))
}

function woundsPerTurn(attackers: readonly Fighter[], victims: readonly Fighter[]): number {
  return attackers.reduce((sum, attacker) => {
    const vitals = freshVitals(attacker.stats)
    const attacks = powersOf(attacker.stats).filter((p) => p.damage && canPay(vitals, p.cost))
    const average = (power: Power) => victims.reduce((all, victim) => all + woundsOf(power, attacker, victim), 0) / victims.length
    return sum + Math.max(0, ...attacks.map(average))
  }, 0)
}

const healthOf = (side: readonly Fighter[]): number => side.reduce((sum, { stats }) => sum + trackOf(stats).length, 0)

/** What two sides do to each other each turn, before dodging, healing, or anything that is not plain damage. */
export function estimateFight(ours: readonly Fighter[], theirs: readonly Fighter[]): { ours: SideEstimate; theirs: SideEstimate } | undefined {
  if (ours.length === 0 || theirs.length === 0) return undefined
  return {
    ours: { wounds: woundsPerTurn(ours, theirs), health: healthOf(ours) },
    theirs: { wounds: woundsPerTurn(theirs, ours), health: healthOf(theirs) },
  }
}

export type Hardness = 'easy' | 'favourable' | 'even' | 'hard' | 'deadly'

/** Which side would fall first, and by how much. */
export function hardnessOf({ ours, theirs }: { ours: SideEstimate; theirs: SideEstimate }): Hardness {
  const lasting = theirs.wounds > 0 ? ours.health / theirs.wounds : Infinity
  const needed = ours.wounds > 0 ? theirs.health / ours.wounds : Infinity
  const margin = needed === Infinity ? 0 : lasting / needed
  return margin >= 3 ? 'easy' : margin >= 1.5 ? 'favourable' : margin >= 0.8 ? 'even' : margin >= 0.45 ? 'hard' : 'deadly'
}
