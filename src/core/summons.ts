import { usualBoost } from '../../wod_system/src/creatures'
import { usablePowers } from '../../wod_system/src/fighter'
import type { Boost, PowerSummon } from '../../wod_system/src/model'
import { rules } from '../../wod_system/src/rules'
import { npcStats, playerStats, summonOf } from './creatures'
import type { AppState, Called, Campaign, Id, Media, Npc } from './model'

const IMAGE = 'summon-'

export const summonPortrait = (id: Id): Id | undefined => (rules.summons[id]?.image ? IMAGE + id : undefined)

/** Images that come with the rules. Every campaign has them and none can change them. */
export const summonImages = (): (Media & { file: string })[] =>
  Object.values(rules.summons).flatMap(({ id, name, image }) => (image ? [{ id: IMAGE + id, kind: 'image' as const, title: name, file: image, tags: [] }] : []))

/** An image of the campaign, or of a creature of the rules. */
export const imageOf = ({ media }: Pick<Campaign, 'media'>, id: Id): Media | undefined =>
  media[id] ?? (id.startsWith(IMAGE) ? summonImages().find((m) => m.id === id) : undefined)

/** Who takes part in a fight: ids of players and NPCs. */
const sheetOf = ({ campaign, live }: AppState, id: Id) => {
  const player = campaign.players.find((p) => p.id === id)
  const who = player ?? campaign.npcs[id]
  return who && { name: who.name, hidden: who.hiddenCombatPowers, stats: player ? playerStats(player, live.settings) : npcStats(who as Npc) }
}

const summonsIn = (sheet: ReturnType<typeof sheetOf>): PowerSummon[] =>
  sheet ? usablePowers(sheet).flatMap((p) => p.combat?.summon ?? []) : []

/** What these can bring to a fight with a power that is not hidden from it, each with whoever brings it. */
export function summonable(state: AppState, participants: readonly Id[]): { npc: Id; by: Id; name: string }[] {
  return [...new Set(participants)].flatMap((by) => {
    // What has been summoned summons nothing itself, as in simulations.
    if (state.campaign.npcs[by]?.summon) return []
    const sheet = sheetOf(state, by)
    return [...new Set(summonsIn(sheet).map((s) => s.creature))].filter((npc) => state.campaign.npcs[npc]).map((npc) => ({ npc, by, name: sheet!.name }))
  })
}

/** How the attributes of a summoned creature can be raised as it comes. */
export interface Boosting {
  traits: string[]
  /** What each point takes: a success, so much blood, or so much blood for them all. */
  by: 'success' | 'blood' | 'once'
  blood: number
  /** The most there can be, when the score of whoever summons it says. */
  most?: number
  usual: Boost
}

/** Missing when nothing raises them. Without whoever summons it, any power of the rules that does counts. */
export function boostingOf(state: AppState, npc: Id, by?: Id): Boosting | undefined {
  const creature = state.campaign.npcs[npc] && summonOf(state.campaign.npcs[npc])
  if (!creature) return undefined
  const sheet = by === undefined ? undefined : sheetOf(state, by)
  const ways = sheet ? summonsIn(sheet) : rules.disciplines.flatMap((d) => d.powers).flatMap((p) => p.combat?.summon ?? [])
  const way = ways.find((s) => s.creature === npc && (s.points || s.boost))
  if (!way) return undefined
  const { boost } = way
  return {
    traits: creature.boosts, by: !boost ? 'success' : boost.points ? 'blood' : 'once', blood: boost?.blood ?? 0,
    most: boost?.score && sheet ? (sheet.stats.traits[boost.score] ?? 0) : undefined, usual: boost ? {} : usualBoost(creature),
  }
}

/** Whether two were summoned by the same and with the same points. */
export const sameCall = (a: Called, b: Called): boolean => a.by === b.by && sameBoost(a.boost, b.boost)

function sameBoost(a: Boost | undefined, b: Boost | undefined): boolean {
  const key = (boost: Boost | undefined) => Object.entries(boost ?? {}).filter(([, n]) => n).sort(([x], [y]) => x.localeCompare(y)).join()
  return key(a) === key(b)
}
