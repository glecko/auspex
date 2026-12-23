import { cainitePlayerStats, characterState, creatureStats, freshStats, summonStats, type CharacterState, type FormChoice } from '../../wod_system/src/creatures'
import type { CreatureKind, Stats, Summon } from '../../wod_system/src/model'
import { rules } from '../../wod_system/src/rules'
import type { AppState, Called, Campaign, CampaignForm, Combat, Combatant, Id, Npc, Player, Settings } from './model'

export const playerStats = (player: Player, settings: Pick<Settings, 'startingResolucion'>): Stats =>
  cainitePlayerStats(player.stats, player.generation, settings.startingResolucion)

export const npcStats = (npc: Npc): Stats => creatureStats(npc.kind, npc.stats, npc.generation, npc.faith)

export const summonOf = (npc: Npc): Summon | undefined => (npc.summon ? rules.summons[npc.id] : undefined)

/** An NPC in a fight. One that was summoned takes after whoever did it, with the attribute points it was given. */
export function fightStats({ players, npcs }: Pick<Campaign, 'players' | 'npcs'>, npc: Npc, { by, boost }: Called): Stats {
  const summon = summonOf(npc)
  if (!summon) return npcStats(npc)
  const summoner = by === undefined ? undefined : (players.find((p) => p.id === by) ?? npcs[by])
  return summonStats(summon, summoner?.stats, boost)
}

/** Leave blood unwritten in a new NPC sheet so it follows the generation. */
export const freshNpcStats = (cainite: boolean): Stats => ({ ...freshStats(cainite), blood: undefined })

/** Whose turn it is. */
export const actingIn = ({ order, current, combatants }: Combat): Combatant | undefined =>
  combatants[order.find((t) => t.id === current)?.combatant ?? '']

/** The conditions still in force, with the turns each has left. */
export const activeConditions = ({ conditions, turnsBegun }: Combatant): { id: Id; text: string; left: number }[] =>
  conditions.flatMap(({ id, text, until }) => (until > turnsBegun ? [{ id, text, left: until - turnsBegun }] : []))

export function formPortrait(form: FormChoice | undefined, custom?: CampaignForm[]): Id | undefined {
  const index = form?.customIndex ?? (typeof form?.key === 'number' ? form.key : undefined)
  return index === undefined ? undefined : custom?.[index]?.portrait
}

export interface Actor extends CharacterState {
  id: Id
  name: string
  player: boolean
  kind: CreatureKind
  /** Garou only. */
  breed?: string
  portrait?: Id
  combatant?: Combatant
}

export function getActor({ campaign, live }: AppState, id: Id): Actor | undefined {
  const combatant = live.combat?.combatants[id]
  const player = campaign.players.find((p) => p.id === (combatant?.ref ?? id))
  if (player) {
    const state = characterState(
      'cainita', playerStats(player, live.settings), player.forms, live.party[player.id], combatant?.form, combatant?.ignorePenalty,
    )
    return {
      ...state, id, name: player.name, player: true, kind: 'cainita', combatant,
      portrait: formPortrait(state.form, player.forms) ?? player.portrait,
    }
  }
  const npc = combatant && campaign.npcs[combatant.ref]
  if (!npc || !combatant.vitals) return undefined
  const state = characterState(npc.kind, fightStats(campaign, npc, combatant), npc.forms, combatant.vitals, combatant.form, combatant.ignorePenalty)
  return {
    ...state, id, name: combatant.name, player: false, kind: npc.kind, breed: npc.breed, combatant,
    portrait: formPortrait(state.form, npc.forms) ?? npc.portrait,
  }
}
