import type { Campaign, Grant, Id, Player, XpAward } from './model'
import { otherTraits, sheetOrder } from '../../wod_system/src/traits'
import { costKind, xpCost, type CostKind } from '../../wod_system/src/xp'

export interface Purchase {
  trait: string
  kind: CostKind
  from: number
  to: number
  cost: number
}

/** Every trait that is not where it began, in the order of the sheet. */
export function purchases(player: Player): Purchase[] {
  const now = player.stats.traits
  return sheetOrder(otherTraits({ ...player.start, ...now })).flatMap((trait) => {
    const from = player.start[trait] ?? 0
    const to = now[trait] ?? 0
    const kind = costKind(player.clan, trait)
    return from === to ? [] : [{ trait, kind, from, to, cost: xpCost(kind, from, to) }]
  })
}

export const awarded = (award: XpAward, player: Id): number => award.general + (award.adjustments[player]?.amount ?? 0)

/** What a point given for free would have cost. */
export const grantWorth = (player: Player, { trait, from, to }: Pick<Grant, 'trait' | 'from' | 'to'>): number =>
  xpCost(costKind(player.clan, trait), from, to)

export const xpEarned = (campaign: Campaign, player: Player): number =>
  campaign.xp.reduce((sum, a) => sum + awarded(a, player.id), 0) + player.grants.reduce((sum, g) => sum + grantWorth(player, g), 0)

export const xpSpent = (player: Player): number =>
  purchases(player).reduce((sum, p) => sum + p.cost, 0) + player.expenses.reduce((sum, e) => sum + e.amount, 0)

/** Never stored: what was earned, less what the sheet and the expenses say was spent. */
export const xpAvailable = (campaign: Campaign, player: Player): number => xpEarned(campaign, player) - xpSpent(player)

export const currentSession = ({ pages, currentSession }: Campaign): number => pages[currentSession]?.number ?? 1
