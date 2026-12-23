import type { Wound } from '../../wod_system/src/health'
import type { CalendarState } from './calendar'
import type { PrintSettings } from './print'
import type { Boost, CreatureKind, Form, FormKey, Stats, Vitals } from '../../wod_system/src/model'

export type Id = string

// --- Campaign content -------------------------------------------------------------------------

export const PAGE_KINDS = ['session', 'module', 'place', 'reference', 'printable'] as const
export type PageKind = (typeof PAGE_KINDS)[number]

export interface Page {
  id: Id
  kind: PageKind
  title: string
  /** Sessions only. */
  number?: number
  /** Printables only. */
  print?: PrintSettings
  body: string
  /** Sessions only: what happened at the table, in the DM's own words. Kept in a file of its own. */
  notes?: string
}

export interface CampaignForm extends Form {
  portrait?: Id
}

export interface Npc {
  id: Id
  name: string
  aliases: string[]
  kind: CreatureKind
  /** A creature that the rules give to every campaign, and that is only changed there. */
  summon?: true
  clan?: string
  generation?: number
  sire?: string
  /** The city a cainite rules. */
  city?: string
  /** Fe Verdadera, 0 to 5. */
  faith?: number
  /** Garou: Homínido, Metis or Lupus; the first breed of the rules when missing. */
  breed?: string
  tribe?: string
  auspice?: string
  rank?: string
  portrait?: Id
  notes: string
  stats?: Stats
  forms?: CampaignForm[]
  /** Powers by name that stay out of the way during a fight, and that simulations leave out. */
  hiddenCombatPowers?: string[]
  /** Those who fight at their side or whom they summon, such as a ghoul or a raised corpse. */
  companions?: Id[]
}

export interface Player {
  generation?: number
  id: Id
  /** The character's short name, which is what everyone uses at the table, in combat and in links. */
  name: string
  /** Shown only on the sheet. */
  fullName?: string
  /** The person who plays the character, in free text. */
  playedBy?: string
  clan: string
  portrait?: Id
  stats: Stats
  /** What is their own in each form they can take, such as its portrait. */
  forms?: CampaignForm[]
  /** As for an NPC. */
  hiddenCombatPowers?: string[]
  /** Inventory, secret mission and anything else. Never shown to the players. */
  notes?: string
  /** Scores the character began with, which were free. Experience spent is the way from these to the current ones. */
  start: Record<string, number>
  /** Experience spent on anything that is not a trait. */
  expenses: Expense[]
  /** Points given for free. Each counts as having received exactly what it costs. */
  grants: Grant[]
}

export interface Grant {
  id: Id
  trait: string
  from: number
  to: number
  comment: string
  /** Number of the session it was given in. */
  session: number
}

export interface Expense {
  id: Id
  name: string
  amount: number
}

/** Experience given at the end of one session. */
export interface XpAward {
  session: number
  /** For everybody. */
  general: number
  /** Added to the general amount of one player; may be negative. */
  adjustments: Record<Id, { amount: number; reason: string }>
}

export interface Media {
  id: Id
  /** A video counts as an image: it is shown where one would be. */
  kind: 'image' | 'song'
  title: string
  /** In the media folder. */
  file?: string
  /** Of a song that is on the web instead. */
  url?: string
  /** Of a song: the second it begins at. */
  start?: number
  tags: string[]
}

/** Of a creature of the rules in a fight: which player or NPC summoned it, and the attribute points it was given. Without `boost`, the usual ones. */
export interface Called {
  by?: Id
  boost?: Boost
}

export interface Fight {
  id: Id
  title: string
  /**
   * Every NPC in it. They are enemies of the players unless marked as `ally`.
   * `form`: the name of the one they start in, if not the usual one; `natural` for none.
   */
  enemies: ({ npc: Id; ally?: boolean; visibility?: Visibility; reinforcement?: boolean; form?: string } & Called)[]
}

export interface Campaign {
  name: string
  currentSession: Id
  pages: Record<Id, Page>
  npcs: Record<Id, Npc>
  players: Player[]
  media: Record<Id, Media>
  fights: Record<Id, Fight>
  xp: XpAward[]
  /** The fights that are over, in the order they ended. */
  fought: Fought[]
}

/** What somebody has done in a fight. */
export interface Tally {
  /** Seconds that each of their turns took. */
  times: number[]
  /** Points spent. */
  blood: number
  /** Wounds given and received. */
  dealt: number
  /** Those given, by type. Fights from before this was kept only have the sum. */
  dealtBy?: Partial<Record<Wound, number>>
  taken: number
  /** Enemies put in letargo, if cainites, or killed. */
  kills?: number
  /** Times they were left out of the fight. */
  letargo: number
}

export interface Fought {
  /** Number of the session it was in. */
  session: number
  /** Empty when it was improvised. */
  title: string
  /** By player or NPC id: several of the same creature count together. */
  tallies: Record<Id, Tally>
}

// --- Live state -------------------------------------------------------------------------------

/** What the TV says of an enemy: 1 Ausente, 2 Desconocido, 3 Presente, 4 Presente without the name. */
export type Visibility = 1 | 2 | 3 | 4

export interface Combatant extends Called {
  id: Id
  name: string
  player: boolean
  /** Player or NPC id. */
  ref: Id
  /** NPCs only: players keep theirs after the fight. */
  vitals?: Vitals
  visibility: Visibility
  /** Enemies only: the TV also says the name of their health level. Independent of `visibility`. */
  showHealth: boolean
  ignorePenalty: boolean
  /** An NPC's custom form index, or the name of the discipline power that activates it. */
  form?: FormKey
  /** Turns of this combatant that have begun. Conditions are counted against it, so they wear off as a turn begins. */
  turnsBegun: number
  /** Garou: the last `turnsBegun` at which they regenerated, so that going back and forth does not heal twice. */
  regenerated?: number
  conditions: StatusCondition[]
}

/** Something temporary, in the DM's own words. It is over once its bearer has begun `until` turns. */
export interface StatusCondition {
  id: Id
  text: string
  until: number
}

export interface Turn {
  id: Id
  combatant: Id
  initiative: number
}

/** Something the DM has to act on. The UI puts it into words. */
export type Alert =
  | { kind: 'frenzy'; name: string; difficulty: number; successes: number }
  | { kind: 'bloodless'; name: string }
  | { kind: 'collapse'; name: string; state: string }
  /** A garou Incapacitado by lethal or aggravated damage, who may still channel their Rabia. */
  | { kind: 'channel'; name: string; dice: number; difficulty: number }
  | { kind: 'channelled'; name: string; healed: number }

export type Notice = Alert & { id: number }

export interface Combat {
  /** Null when it was improvised. */
  fight: Id | null
  title: string
  phase: 'initiative' | 'running'
  round: number
  combatants: Record<Id, Combatant>
  order: Turn[]
  current: Id
  /** Second of the clock at which the current turn began. The clock only runs while the app is open. */
  began: number
  tallies: Fought['tallies']
  /** Image shown beside the turn order. */
  image: Id | null
  notices: Notice[]
  nextId: number
}

export const TV_PLAYER_ITEMS = ['health', 'penalty', 'blood', 'resolucion'] as const
export type TvPlayerItem = (typeof TV_PLAYER_ITEMS)[number]

export interface Settings {
  tv: Record<TvPlayerItem, boolean>
  /** Keep player state on the TV outside combat. */
  tvAlways: boolean
  limitStartingAbilities: boolean
  /** Resolución of every player at the start of a session, when it is not that of the rules. */
  startingResolucion?: number
}

/** Which figures to show: of one fight, by its place in the campaign, or of all of them. */
export interface StatisticsChoice {
  fight: number | 'all'
  perTurn: boolean
}

export interface Live {
  party: Record<Id, Vitals>
  tv: { image: Id | null; blank: boolean; rule?: { key: string; page: number }; statistics?: StatisticsChoice }
  music: { song: Id | null; playing: boolean }
  combat: Combat | null
  calendar: CalendarState
  settings: Settings
}

export interface AppState {
  campaign: Campaign
  live: Live
}
