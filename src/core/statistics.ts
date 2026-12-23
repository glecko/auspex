import { trackOf } from '../../wod_system/src/creatures'
import { leastSevere, type Wound } from '../../wod_system/src/health'
import { actingIn, getActor, type Actor } from './creatures'
import type { AppState, Combat, Combatant, Fought, Id, StatisticsChoice, Tally } from './model'
import { currentSession } from './xp'

export const NO_TALLY: Tally = { times: [], blood: 0, dealt: 0, taken: 0, letargo: 0 }

// --- Gathering ------------------------------------------------------------------------------------

/** Changes the figures of a player or an NPC. */
function tally(combat: Combat, ref: Id | undefined, change: (before: Tally) => Partial<Tally>): Combat {
  if (ref === undefined) return combat
  const before = combat.tallies[ref] ?? NO_TALLY
  return { ...combat, tallies: { ...combat.tallies, [ref]: { ...before, ...change(before) } } }
}

/** Keeps how long the current turn took. */
export const endTurn = (combat: Combat, now: number): Combat =>
  tally(combat, actingIn(combat)?.ref, ({ times }) => ({ times: [...times, Math.max(0, now - combat.began)] }))

/** Going back to a turn takes its time up again, as if it had never ended. */
export function resumeTurn(combat: Combat, ref: Id | undefined, now: number): Combat {
  const last = combat.tallies[ref ?? '']?.times.at(-1)
  if (last === undefined) return { ...combat, began: now }
  return { ...tally(combat, ref, ({ times }) => ({ times: times.slice(0, -1) })), began: combat.began - last }
}

/** Whether somebody fights beside the players: one of them, an ally, or whoever these summoned. */
function isOurs({ campaign }: AppState, { fight }: Combat, { ref, by }: Combatant): boolean {
  const ours = [...campaign.players.map((p) => p.id), ...(campaign.fights[fight ?? '']?.enemies ?? []).flatMap((e) => (e.ally ? [e.npc] : []))]
  return ours.includes(ref) || (by !== undefined && ours.includes(by))
}

/** Whether somebody is beaten for good: a cainite in letargo, a garou full of aggravated wounds, or anybody dead. */
function isBeaten({ kind, condition, vitals: { wounds }, stats }: Actor): boolean {
  if (kind === 'cainita') return condition.out
  return condition.collapse === 'Muerto' || (kind === 'garou' && wounds.length >= trackOf(stats).length && leastSevere(wounds) === 'a')
}

/** Every wound during a fight is taken for the work of whoever is acting. */
export function tallyWounds(before: AppState, after: AppState, target: Id, wound: Wound, count: number): AppState {
  const { combat } = after.live
  const who = combat?.combatants[target]
  const was = getActor(before, target)
  const is = getActor(after, target)
  if (combat?.phase !== 'running' || !who || !was || !is) return after
  const acting = actingIn(combat)
  const kill = !isBeaten(was) && isBeaten(is) && acting !== undefined && isOurs(after, combat, acting) !== isOurs(after, combat, who)
  if (count === 0 && !kill) return after
  const taken = tally(combat, who.ref, (t) => ({ taken: t.taken + count }))
  const dealt = tally(taken, acting?.ref, (t) => ({
    dealt: t.dealt + count,
    ...(count > 0 && { dealtBy: { ...t.dealtBy, [wound]: (t.dealtBy?.[wound] ?? 0) + count } }),
    ...(kill && { kills: (t.kills ?? 0) + 1 }),
  }))
  return { ...after, live: { ...after.live, combat: dealt } }
}

/** The blood that somebody spent between two states, and whether they fell. */
export function tallyChange(before: AppState, after: AppState, id: Id): AppState {
  const { combat } = after.live
  const who = combat?.combatants[id]
  if (before === after || combat?.phase !== 'running' || !who) return after
  const was = getActor(before, id)
  const is = getActor(after, id)
  if (!was || !is) return after
  const spent = Math.max(0, was.vitals.blood - is.vitals.blood)
  const fell = is.condition.out && !was.condition.out ? 1 : 0
  if (spent + fell === 0) return after
  return { ...after, live: { ...after.live, combat: tally(combat, who.ref, (t) => ({ blood: t.blood + spent, letargo: t.letargo + fell })) } }
}

/** Everybody starts again from nothing, also in the fight going on. */
export function resetStatistics({ campaign, live }: AppState): AppState {
  const { statistics: _, ...tv } = live.tv
  const { combat } = live
  const tallies = Object.fromEntries(Object.keys(combat?.tallies ?? {}).map((ref) => [ref, NO_TALLY]))
  return { campaign: { ...campaign, fought: [] }, live: { ...live, tv, combat: combat && { ...combat, tallies } } }
}

// --- Showing --------------------------------------------------------------------------------------

/** The fights of the campaign. The one going on is the last, and keeps its place once it ends. */
function fightsOf({ campaign, live: { combat } }: AppState): (Fought & { acting?: Id })[] {
  if (combat?.phase !== 'running') return campaign.fought
  return [...campaign.fought, { session: currentSession(campaign), title: combat.title, tallies: combat.tallies, acting: actingIn(combat)?.ref }]
}

/** What there is to choose from: every fight of the current session, and the whole campaign unless that is the same single fight. */
export function statisticsChoices(state: AppState): { fight: StatisticsChoice['fight']; title: string }[] {
  const fights = fightsOf(state)
  const session = currentSession(state.campaign)
  const own = fights.flatMap((f, fight) => (f.session === session ? [{ fight, title: f.title }] : []))
  return fights.length > own.length || own.length > 1 ? [...own, { fight: 'all', title: '' }] : own
}

export interface Figures {
  /** Seconds. */
  time: number
  blood: number
  dealt: number
  taken: number
  kills: number
  letargo: number
}

/** Wounds by type. Older fights did not keep it. */
export type ByType = Record<Wound | 'unknown', number>

export interface Statistic extends Figures {
  dealtBy: ByType
  /** Player or NPC id. */
  ref: Id
  name: string
  player: boolean
  portrait?: Id
}

const sum = (numbers: number[]) => numbers.reduce((total, n) => total + n, 0)

/** The figures of everybody, players first. Of the whole campaign, only those of the players. Kills and falls are always counted in total: there are never so many every turn. */
export function statisticsOf(state: AppState, { fight, perTurn }: StatisticsChoice): Statistic[] {
  const { players, npcs } = state.campaign
  const all = fightsOf(state)
  const fights = fight === 'all' ? all : all.slice(fight, fight + 1)
  const refs = [...new Set(fights.flatMap((f) => Object.keys(f.tallies)))]
  const figures = (ref: Id): Figures & { dealtBy: ByType } => {
    const tallies = fights.flatMap((f) => f.tallies[ref] ?? [])
    const times = tallies.flatMap((t) => t.times)
    // The turn going on has no time yet, but what is done in it counts.
    const turns = times.length + fights.filter((f) => f.acting === ref).length
    const share = (total: number, among: number) => (perTurn ? total / Math.max(1, among) : total)
    const of = (what: 'blood' | 'dealt' | 'taken' | 'kills' | 'letargo') => sum(tallies.map((t) => t[what] ?? 0))
    const by = (wound: Wound) => sum(tallies.map((t) => t.dealtBy?.[wound] ?? 0))
    const unknown = of('dealt') - by('c') - by('l') - by('a')
    return {
      time: share(sum(times), times.length), blood: share(of('blood'), turns), dealt: share(of('dealt'), turns), taken: share(of('taken'), turns),
      kills: of('kills'), letargo: of('letargo'),
      dealtBy: { c: share(by('c'), turns), l: share(by('l'), turns), a: share(by('a'), turns), unknown: share(unknown, turns) },
    }
  }
  return [
    ...players.filter((p) => refs.includes(p.id)).map((p) => ({ ref: p.id, name: p.name, player: true, portrait: p.portrait, ...figures(p.id) })),
    ...(fight === 'all' ? [] : refs).flatMap((ref) => (npcs[ref] ? [{ ref, name: npcs[ref].name, player: false, portrait: npcs[ref].portrait, ...figures(ref) }] : [])),
  ]
}
