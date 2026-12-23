import { trackOf } from '../../wod_system/src/creatures'
import type { Wound } from '../../wod_system/src/health'
import type { CreatureKind } from '../../wod_system/src/model'
import { powerReference } from '../../wod_system/src/rules'
import { activeConditions, actingIn, getActor, type Actor } from './creatures'
import type { AppState, Id } from './model'
import { statisticsOf, type Figures } from './statistics'

/** Everything the TV window ever receives. Anything missing here cannot leak. */
export type TvView =
  | { mode: 'black' }
  | { mode: 'rule'; title: string; text: string; page: number; custom?: string }
  | { mode: 'image'; image: string | null; party: TvPlayer[] }
  | { mode: 'combat'; image: string | null; round: number; rows: TvRow[]; turnTime?: number }
  | { mode: 'statistics'; perTurn: boolean; all: boolean; rows: TvStatistic[] }

export interface TvStatistic extends Figures {
  name: string
  portrait: string | null
}

export interface TvPlayer {
  name: string
  portrait: string | null
  wounds?: Wound[]
  boxes?: number
  penalty?: number
  blood?: number
  resolucion?: number
  /** How hurt: Herido, Letargo, Muerte definitiva… */
  word?: string
  conditions?: TvCondition[]
}

export interface TvCondition {
  text: string
  left: number
}

export type TvRow = { key: string; current: boolean } & (
  | ({ kind: 'player' } & TvPlayer)
  /** Without `name`, `race` may say what they are. */
  | { kind: 'enemy'; name?: string; race?: Exclude<CreatureKind, 'otro'>; portrait: string | null; word?: string; conditions?: TvCondition[] }
  | { kind: 'unknown'; word?: string }
)

/** Turns an internal id into a token that says nothing: file names and ids may contain hidden names. */
export type Opaque = (id: Id) => string

/** The image the TV is showing right now: during a fight, only one sent during that fight. */
export function imageOnTv(state: AppState): Id | null {
  const { live } = state
  if (live.tv.blank || live.tv.statistics || ruleOnTv(state)) return null
  return live.combat?.phase === 'running' ? live.combat.image : live.tv.image
}

function ruleOnTv({ live }: AppState): Extract<TvView, { mode: 'rule' }> | undefined {
  const shown = live.tv.rule
  if (!shown) return
  const power = powerReference(shown.key)?.power
  if (power?.bookText || power?.customRules) {
    // Links mean nothing on the TV: only their words go.
    const custom = power.customRules?.replace(/\[([^\]]+)\]\(\w+:[^)\s]+\)/g, '$1')
    return { mode: 'rule', title: power.name, text: power.bookText ?? '', custom, page: shown.page }
  }
}

/** Milliseconds since the current turn began. */
export const turnTime = ({ live }: AppState, clock: number): number | undefined =>
  live.combat?.phase === 'running' ? Math.max(0, clock - live.combat.began * 1000) : undefined

export function buildTvView(state: AppState, opaque: Opaque, clock: number): TvView {
  const { live } = state
  if (live.tv.blank) return { mode: 'black' }
  const rule = ruleOnTv(state)
  if (rule) return rule
  const image = (id: Id | null | undefined) => (id ? opaque(id) : null)
  if (live.tv.statistics) {
    const { fight, perTurn } = live.tv.statistics
    // Those of the enemies, and even who they were, are only for the DM.
    const rows = statisticsOf(state, live.tv.statistics).filter((s) => s.player)
      .map(({ name, portrait, time, blood, dealt, taken, kills, letargo }) => ({ name, portrait: image(portrait), time, blood, dealt, taken, kills, letargo }))
    return { mode: 'statistics', perTurn, all: fight === 'all', rows }
  }

  if (live.combat?.phase === 'running') {
    const { order, combatants, current } = live.combat
    const named = Object.values(combatants).filter((c) => !c.player && c.visibility === 3)
    const rows = order.flatMap((turn): TvRow[] => {
      const c = combatants[turn.combatant]
      const actor = getActor(state, turn.combatant)
      if (!c || !actor || (!c.player && c.visibility === 1)) return []
      const base = { key: opaque(turn.id), current: turn.id === current }
      const active = activeConditions(c).map(({ text, left }) => ({ text, left }))
      const conditions = active.length > 0 ? { conditions: active } : {}
      if (c.player) return [{ ...base, kind: 'player', ...tvPlayer(state, actor, image), ...conditions }]
      const word = c.showHealth && actor.condition.word ? { word: actor.condition.word } : {}
      // Conditions are free text: on somebody unknown they could give away who it is.
      if (c.visibility === 2) return [{ ...base, kind: 'unknown', ...word }]
      // "Lobo 1" would reveal that there is another one still hidden.
      const alone = named.filter((other) => other.ref === c.ref).length === 1
      // A garou in their own shape passes for a mortal.
      const race = actor.kind === 'garou' && !actor.form ? 'mortal' : actor.kind
      const name = c.visibility !== 4 ? { name: alone ? state.campaign.npcs[c.ref]!.name : c.name } : race === 'otro' ? {} : { race }
      return [{ ...base, kind: 'enemy', ...name, portrait: image(actor.portrait), ...word, ...conditions }]
    })
    const timed = actingIn(live.combat)?.player ? { turnTime: turnTime(state, clock) } : {}
    return { mode: 'combat', image: image(live.combat.image), round: live.combat.round, rows, ...timed }
  }

  const party = live.settings.tvAlways
    ? state.campaign.players.flatMap((p) => {
        const actor = getActor(state, p.id)
        return actor ? [tvPlayer(state, actor, image)] : []
      })
    : []
  return live.tv.image || party.length > 0
    ? { mode: 'image', image: image(live.tv.image), party }
    : { mode: 'black' }
}

function tvPlayer({ live }: AppState, actor: Actor, image: (id: Id | undefined) => string | null): TvPlayer {
  const show = live.settings.tv
  return {
    name: actor.name,
    portrait: image(actor.portrait),
    ...(show.health && { wounds: actor.vitals.wounds, boxes: trackOf(actor.stats).length }),
    ...((show.health || show.penalty) && actor.condition.word && { word: actor.condition.word }),
    ...(show.penalty && { penalty: actor.penalty }),
    ...(show.blood && { blood: actor.vitals.blood }),
    ...(show.resolucion && { resolucion: actor.vitals.resolucion }),
  }
}
