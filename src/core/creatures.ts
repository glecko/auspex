import { cainitePlayerStats, characterState, creatureStats, freshStats, type CharacterState, type FormChoice } from '../../wod_system/src/creatures'
import type { CreatureKind, Stats } from '../../wod_system/src/model'
import type { AppState, Campaign, CampaignForm, Combatant, Id, Npc, Player, Settings } from './model'

export const playerStats = (player: Player, settings: Pick<Settings, 'startingResolucion'>): Stats =>
  cainitePlayerStats(player.stats, player.generation, settings.startingResolucion)

/** Everybody who turns up in a fight when this NPC does: one, or the members of a group. */
export function membersOf(npcs: Campaign['npcs'], id: Id): Id[] {
  const members = npcs[id]?.members
  if (Array.isArray(members)) {
    const known = members.filter((member) => npcs[member])
    return known.length > 0 ? known : [id]
  }
  return Array<Id>(members ?? 1).fill(id)
}

export const npcStats = (npc: Npc): Stats => creatureStats(npc.kind, npc.stats, npc.generation, npc.faith)

/** Leave blood unwritten in a new NPC sheet so it follows the generation. */
export const freshNpcStats = (cainite: boolean): Stats => ({ ...freshStats(cainite), blood: undefined })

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
  const state = characterState(npc.kind, npcStats(npc), npc.forms, combatant.vitals, combatant.form, combatant.ignorePenalty)
  return {
    ...state, id, name: combatant.name, player: false, kind: npc.kind, breed: npc.breed, combatant,
    portrait: formPortrait(state.form, npc.forms) ?? npc.portrait,
  }
}
