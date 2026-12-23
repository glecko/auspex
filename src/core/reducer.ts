import {
  addMiniResolucion, bloodAtNewMaximum, bloodWarning, canPay, changeBlood, changeGarouPool, changeResolucion, formsOf,
  freshStats, freshVitals, generationOf, hasCost, initiative, maxBlood, paid, poolMaximum, startingForm, startingResolucion, trackOf,
} from '../../wod_system/src/creatures'
import { breedFormKey, channelRage, lostTheWolf, regenerateGarou, SHIFT_AT_ONCE, shiftOf, woundGarou } from '../../wod_system/src/garou'
import { addWound, healWound, type Wound } from '../../wod_system/src/health'
import type { FormKey, PowerCost, Vitals } from '../../wod_system/src/model'
import { powerReference, rules, type GarouPool } from '../../wod_system/src/rules'
import { yearlyKey } from './calendar'
import { fightStats, getActor, playerStats } from './creatures'
import { reconcile } from './files/campaign'
import type {
  Alert, AppState, Called, Campaign, Combat, Combatant, Fight, Id, Live, Media, Npc, Page, PageKind, Player, StatisticsChoice, TvPlayerItem, Visibility, XpAward,
} from './model'
import { NO_TALLY, endTurn, resetStatistics, resumeTurn, tallyChange, tallyWounds } from './statistics'
import { currentSession } from './xp'

/** A power can go to the TV with the manual's text, a house rule or both. */
const hasRuleText = (key: string) => {
  const power = powerReference(key)?.power
  return Boolean(power?.bookText || power?.customRules)
}

export type Action =
  | { type: 'tv/show'; image: Id }
  | { type: 'tv/rule'; key: string }
  | { type: 'tv/rulePage'; key: string; page: number }
  /** Only the figures of the players ever reach the TV. */
  | ({ type: 'tv/statistics' } & StatisticsChoice)
  | { type: 'tv/clear' }
  | { type: 'tv/blank' }
  | { type: 'music/play'; song: Id }
  | { type: 'music/toggle' }
  | { type: 'music/stop' }
  | { type: 'scene'; image: Id; song: Id }
  | { type: 'wound' | 'heal'; target: Id; wound: Wound; count?: number }
  | { type: 'blood' | 'resolucion'; target: Id; delta: number }
  /** Temporary Rabia or Gnosis, never above the permanent one. */
  | { type: 'pool'; pool: GarouPool; target: Id; delta: number }
  /** Spends what a power costs, if there is enough. */
  | { type: 'pay'; target: Id; cost: PowerCost }
  /** Secret small merits of a player. Enough of them become one point of resolución. */
  | { type: 'mini'; target: Id; delta: number }
  | { type: 'party/fillBlood' }
  | { type: 'combat/prepare'; fight: Id }
  | { type: 'combat/begin'; dice: Record<Id, number> }
  | { type: 'combat/next' }
  | { type: 'combat/previous' }
  | { type: 'combat/move'; turn: Id; to: number }
  /** With no fight going on, it starts an improvised one. */
  | { type: 'combat/add'; npc: Id; called?: Called }
  /** Before the first turn: whoever is not in this fight after all. */
  | { type: 'combat/withdraw'; combatant: Id }
  /** Before the fight begins: the form somebody is already in, at no cost. */
  | { type: 'combat/startForm'; combatant: Id; form?: FormKey }
  | { type: 'combat/remove'; turn: Id }
  | { type: 'combat/visibility'; combatant: Id; visibility: Visibility }
  | { type: 'combat/showHealth'; combatant: Id }
  /** With `rage`, a garou spends a point of Rabia to change at once. */
  | { type: 'combat/form'; combatant: Id; form: FormKey | undefined; rage?: boolean }
  | { type: 'combat/ignorePenalty'; combatant: Id }
  /** A garou Incapacitado by lethal or aggravated damage rolled their permanent Rabia to stay up. */
  | { type: 'garou/channel'; target: Id; successes: number }
  /** A garou knocked out by bashing damage rolled to wake, and did. */
  | { type: 'garou/wake'; target: Id }
  /** In force until the combatant has finished that many turns. */
  | { type: 'combat/condition'; combatant: Id; text: string; turns: number }
  | { type: 'combat/endCondition'; combatant: Id; condition: Id }
  | { type: 'combat/dismiss'; notice: number }
  | { type: 'combat/end' }
  /** Forgets every fight of the campaign. */
  | { type: 'statistics/reset' }
  | { type: 'calendar/goTo'; day: number }
  | { type: 'calendar/start'; day: number }
  | { type: 'calendar/sentence'; day: number; text: string }
  | { type: 'calendar/festivity'; day: number; text: string; yearly: boolean }
  /** `from` is the text the edit was based on. While `typing`, all the changes to one thing are a single step to undo. */
  | { type: 'page/edit'; page: Id; body: string; from?: string; typing?: boolean; notes?: true }
  /** Ids are chosen by whoever asks, so that what was just made can be opened. */
  | { type: 'page/create'; id: Id; kind: PageKind; title: string }
  | { type: 'page/change'; page: Id; patch: Partial<Pick<Page, 'title' | 'number' | 'print'>>; typing?: boolean }
  /** Back from the print shop, or to be sent again. */
  | { type: 'print/done'; pages: Id[]; printed: boolean }
  | { type: 'npc/create'; id: Id; name: string }
  | { type: 'npc/powerVisibility'; npc: Id; power: string; visible: boolean }
  | { type: 'player/powerVisibility'; player: Id; power: string; visible: boolean }
  | { type: 'npc/change'; npc: Id; patch: Partial<Omit<Npc, 'id'>>; typing?: boolean }
  | { type: 'player/create'; id: Id; name: string }
  | { type: 'player/change'; player: Id; patch: Partial<Omit<Player, 'id' | 'start' | 'expenses' | 'grants'>>; typing?: boolean }
  | { type: 'fight/create'; id: Id; title: string }
  | { type: 'fight/change'; fight: Id; patch: Partial<Omit<Fight, 'id'>>; typing?: boolean }
  | { type: 'media/change'; media: Id; patch: Partial<Pick<Media, 'title' | 'tags' | 'start'>>; typing?: boolean }
  /** A song that is on the web. */
  | { type: 'media/create'; id: Id; title: string; url: string; tags?: string[] }
  /** Puts a tag on all of them, or takes it off. */
  | { type: 'media/tag'; media: Id[]; tag: string; on: boolean }
  | { type: 'remove'; what: 'page' | 'npc' | 'player' | 'fight'; id: Id }
  /** Begins to play a session: everybody has their starting resolución again. */
  | { type: 'session/play'; page: Id }
  /** Adds to what the current session gives, to everybody or to one player. */
  | { type: 'xp'; player: Id | null; amount: number }
  | { type: 'xp/general'; session: number; amount: number }
  | { type: 'xp/adjust'; session: number; player: Id; amount?: number; reason?: string }
  | { type: 'xp/spend'; player: Id; name: string; amount: number }
  | { type: 'xp/unspend'; player: Id; expense: Id }
  /** Buys or gives back points of a trait. */
  | { type: 'player/trait'; player: Id; trait: string; to: number }
  /** One more point of a trait without paying for it. */
  | { type: 'player/grant'; player: Id; trait: string; comment: string }
  /** The point stays, but from then on it has been paid for. */
  | { type: 'player/ungrant'; player: Id; grant: Id }
  /** Corrects a score the character began with. */
  | { type: 'player/start'; player: Id; trait: string; to: number }
  | { type: 'settings/tv'; item: TvPlayerItem | 'always' }
  | { type: 'settings/startingAbilities'; enabled: boolean }
  | { type: 'settings/startingResolucion'; value: number }

export type RollD10 = () => number
/** Seconds of a clock that never goes back. */
export type Clock = () => number

const STAGE: readonly Action['type'][] = [
  'tv/show', 'tv/rule', 'tv/rulePage', 'tv/statistics', 'tv/clear', 'tv/blank', 'music/play', 'music/toggle', 'music/stop', 'scene', 'settings/tv', 'settings/startingAbilities', 'settings/startingResolucion',
]

/** Undo never touches the TV image, the music or the settings: that could surprise the players. */
export const isUndoable = (action: Action): boolean => !STAGE.includes(action.type)

export function reduce(state: AppState, action: Action, d10: RollD10, clock: Clock): AppState {
  const next = change(state, action, d10, clock)
  const who = 'target' in action ? action.target : action.type === 'combat/form' ? action.combatant : undefined
  return who === undefined ? next : tallyChange(state, next, who)
}

function change(state: AppState, action: Action, d10: RollD10, clock: Clock): AppState {
  const { campaign, live } = state
  const { combat, calendar } = live
  const withLive = (patch: Partial<Live>): AppState => ({ ...state, live: { ...live, ...patch } })
  const withCampaign = (patch: Partial<Campaign>): AppState => ({ ...state, campaign: { ...campaign, ...patch } })
  const withCombat = (patch: Partial<Combat>): AppState =>
    combat ? withLive({ combat: { ...combat, ...patch } }) : state
  const withCombatant = (id: Id, change: (c: Combatant) => Partial<Combatant>): AppState => {
    const c = combat?.combatants[id]
    return c ? withCombat({ combatants: { ...combat.combatants, [id]: { ...c, ...change(c) } } }) : state
  }
  const withPlayer = (id: Id, change: (p: Player) => Partial<Player>): AppState => ({
    ...state,
    campaign: { ...campaign, players: campaign.players.map((p) => (p.id === id ? { ...p, ...change(p) } : p)) },
  })
  /** Keeps the sessions in order, without those that gave nothing. */
  const withAward = (award: XpAward): AppState => {
    const adjustments = Object.fromEntries(Object.entries(award.adjustments).filter(([, a]) => a.amount !== 0 || a.reason !== ''))
    const gives = award.general !== 0 || Object.keys(adjustments).length > 0
    const others = campaign.xp.filter((a) => a.session !== award.session)
    const xp = [...others, ...(gives ? [{ ...award, adjustments }] : [])].sort((a, b) => a.session - b.session)
    return { ...state, campaign: { ...campaign, xp } }
  }

  switch (action.type) {
    case 'tv/show':
      return showImage(state, action.image)
    case 'tv/rule':
      return hasRuleText(action.key)
        ? withLive({ tv: { image: live.tv.image, blank: false, rule: { key: action.key, page: 0 } } })
        : state
    case 'tv/rulePage':
      return live.tv.rule?.key === action.key && Number.isSafeInteger(action.page) && action.page >= 0
        ? withLive({ tv: { ...live.tv, rule: { key: action.key, page: action.page } } })
        : state
    case 'tv/statistics':
      return withLive({ tv: { image: live.tv.image, blank: false, statistics: { fight: action.fight, perTurn: action.perTurn } } })
    case 'tv/clear':
      if (live.tv.statistics || (live.tv.rule && hasRuleText(live.tv.rule.key))) {
        return withLive({ tv: { image: live.tv.image, blank: live.tv.blank } })
      }
      return combat?.image ? withCombat({ image: null }) : withLive({ tv: { image: null, blank: false } })
    case 'tv/blank':
      return withLive({ tv: { ...live.tv, blank: !live.tv.blank } })
    case 'music/play':
      return withLive({ music: { song: action.song, playing: true } })
    case 'music/toggle':
      return live.music.song ? withLive({ music: { ...live.music, playing: !live.music.playing } }) : state
    case 'music/stop':
      return withLive({ music: { song: null, playing: false } })
    case 'scene': {
      const shown = showImage(state, action.image)
      return { ...shown, live: { ...shown.live, music: { song: action.song, playing: true } } }
    }

    case 'wound': {
      const actor = getActor(state, action.target)
      let next = state
      let landed = 0
      for (let i = 0; i < (action.count ?? 1); i++) {
        next = changeVitals(next, action.target, (v, boxes) => {
          const harmed = actor?.kind === 'garou' ? woundGarou(v, action.wound, boxes) : { wounds: addWound(v.wounds, action.wound, boxes) }
          // Nothing is left to hurt in a track full of aggravated wounds.
          if (harmed.wounds && harmed.wounds.join('') !== v.wounds.join('')) landed++
          return harmed
        })
      }
      return tallyWounds(state, afterHarm(state, next, action.target), action.target, action.wound, landed)
    }
    case 'heal': {
      let next = state
      const actor = getActor(state, action.target)
      if (!actor) return state
      // The DM may heal past the blood and daily limits; the window only warns about them.
      for (let i = 0; i < (action.count ?? 1); i++) {
        next = changeVitals(next, action.target, (v) => {
          const healed = healWound(v, actor.kind, action.wound, calendar.today, { enforceLimits: false })
          // Whoever a wound too many had killed lives again without it.
          return healed.wounds && v.fallen === 'dead' ? { ...healed, fallen: undefined } : healed
        })
      }
      return alertBlood(state, next, action.target)
    }
    case 'blood': {
      const actor = getActor(state, action.target)
      if (!actor) return state
      const next = changeVitals(state, action.target, (v) => ({ blood: changeBlood(v.blood, action.delta, actor.stats) }))
      return alertBlood(state, next, action.target)
    }
    case 'resolucion':
      return changeVitals(state, action.target, (v) => ({ resolucion: changeResolucion(v.resolucion, action.delta) }))
    case 'pool': {
      const actor = getActor(state, action.target)
      if (!actor) return state
      return changeVitals(state, action.target, (v) => ({ [action.pool]: changeGarouPool(v, action.pool, action.delta, actor.stats) }))
    }
    case 'pay': {
      const actor = getActor(state, action.target)
      if (!actor || !canPay(actor.vitals, action.cost)) return state
      return alertBlood(state, changeVitals(state, action.target, (v) => paid(v, action.cost)), action.target)
    }
    case 'party/fillBlood':
      return campaign.players.reduce((next, { id }) => changeVitals(next, id, () => ({ blood: getActor(next, id)?.stats.blood ?? 0 })), state)

    case 'mini': {
      if (!campaign.players.some(({ id }) => id === action.target)) return state
      return changeVitals(state, action.target, (v) => addMiniResolucion(v, action.delta))
    }

    case 'combat/prepare': {
      const fight = campaign.fights[action.fight]
      if (!fight) return state
      let prepared: Combat = { ...emptyCombat(state), fight: fight.id, title: fight.title }
      for (const enemy of fight.enemies) {
        if (!enemy.reinforcement && campaign.npcs[enemy.npc]) prepared = enrol(state, prepared, enemy.npc, enemy.visibility ?? 3, enemy, enemy.form).combat
      }
      return withLive({ combat: prepared })
    }
    case 'combat/begin': {
      if (!combat) return state
      const order = Object.values(combat.combatants)
        .map((c) => ({ id: `t-${c.id}`, combatant: c.id, initiative: initiativeFor(state, c.id, action.dice[c.id], d10) }))
        .sort((a, b) => b.initiative - a.initiative)
      const tallies = Object.fromEntries(Object.values(combat.combatants).map((c) => [c.ref, NO_TALLY]))
      const ready: Combat = { ...combat, phase: 'running', order, began: clock(), tallies }
      const first = order.find((t) => !isSkipped(state, ready, t.combatant)) ?? order[0]
      const begun = begins({ ...ready, current: first?.id ?? '' }, first?.combatant, 1)
      // The fight is what the players have to see now.
      const { statistics: _, ...tv } = live.tv
      return withLive({ tv, combat: first ? regenerate(state, begun, first.combatant) : begun })
    }
    case 'combat/next':
      return combat ? withLive({ combat: step(state, combat, 1, clock()) }) : state
    case 'combat/previous':
      return combat ? withLive({ combat: step(state, combat, -1, clock()) }) : state
    case 'combat/move': {
      const from = combat?.order.findIndex((t) => t.id === action.turn) ?? -1
      if (!combat || from < 0) return state
      const order = [...combat.order]
      const [moved] = order.splice(from, 1)
      order.splice(clamp(action.to, 0, order.length), 0, moved!)
      return withCombat({ order })
    }
    case 'combat/add': {
      if (!campaign.npcs[action.npc]) return state
      const current = combat ?? emptyCombat(state)
      // Anyone who joins mid-fight stays off the TV until revealed.
      const { combat: joined, id } = enrol(state, current, action.npc, current.phase === 'running' ? 1 : 3, action.called)
      if (joined.phase !== 'running') return withLive({ combat: joined })
      const initiative = initiativeFor(withLive({ combat: joined }), id, undefined, d10)
      const order = [...joined.order]
      const at = order.findIndex((t) => t.initiative < initiative)
      order.splice(at < 0 ? order.length : at, 0, { id: `t-${id}`, combatant: id, initiative })
      return withLive({ combat: { ...joined, order } })
    }
    case 'combat/startForm':
      if (combat?.phase !== 'initiative') return state
      return withCombatant(action.combatant, () => ({ form: action.form }))
    case 'combat/withdraw': {
      if (combat?.phase !== 'initiative') return state
      const { [action.combatant]: _, ...combatants } = combat.combatants
      return withCombat({ combatants })
    }
    case 'combat/remove': {
      const turn = combat?.order.find((t) => t.id === action.turn)
      if (!combat || !turn || combat.order.length < 2) return state
      const base = combat.current === turn.id ? step(state, combat, 1, clock()) : combat
      const order = base.order.filter((t) => t.id !== turn.id)
      const combatants = { ...base.combatants }
      if (!order.some((t) => t.combatant === turn.combatant)) delete combatants[turn.combatant]
      return withLive({ combat: { ...base, order, combatants } })
    }
    case 'combat/visibility':
      return withCombatant(action.combatant, () => ({ visibility: action.visibility }))
    case 'combat/showHealth':
      return withCombatant(action.combatant, (c) => ({ showHealth: !c.showHealth }))
    case 'combat/form': {
      const actor = getActor(state, action.combatant)
      if (!actor?.combatant || actor.form?.key === action.form) return state
      const target = actor.forms.find((form) => form.key === action.form)
      if (action.form !== undefined && (!target || hasCost(actor.form?.returnCost))) return state
      // Between garou shapes, a roll the DM makes, a point of Rabia, or nothing to the breed form.
      const shift = actor.kind === 'garou' ? shiftOf(actor.form?.key, target?.key, actor.breed) : undefined
      const rolled = shift?.free === false
      if ((action.rage && !rolled) || (rolled && lostTheWolf(actor.vitals))) return state
      const cost = action.rage ? SHIFT_AT_ONCE : target ? target.activation?.cost : actor.form?.returnCost
      if (!canPay(actor.vitals, cost)) return state
      const next = withCombatant(actor.id, () => ({ form: target?.key }))
      if (!hasCost(cost)) return next
      return alertBlood(state, changeVitals(next, actor.id, (v) => paid(v, cost)), actor.id)
    }
    case 'combat/ignorePenalty':
      return withCombatant(action.combatant, (c) => ({ ignorePenalty: !c.ignorePenalty }))
    case 'garou/channel': {
      const actor = getActor(state, action.target)
      if (actor?.condition.collapse !== 'Incapacitado' || !Number.isInteger(action.successes) || action.successes < 0) return state
      const next = afterHarm(state, changeVitals(state, action.target, (v) => channelRage(v, action.successes)), action.target)
      if (action.successes === 0) return next
      return raise(next, { kind: 'channelled', name: actor.name, healed: Math.min(action.successes, actor.vitals.wounds.length) })
    }
    case 'garou/wake': {
      const actor = getActor(state, action.target)
      if (!actor?.condition.wakes || actor.vitals.wounds.length >= trackOf(actor.stats).length) return state
      return changeVitals(state, action.target, () => ({ fallen: undefined }))
    }
    case 'combat/condition': {
      const { combatant, text, turns } = action
      if (!combat?.combatants[combatant] || text.trim() === '' || turns < 1) return state
      const next = withCombatant(combatant, (c) => ({
        conditions: [...c.conditions, { id: `s${combat.nextId}`, text: text.trim(), until: c.turnsBegun + turns }],
      }))
      return { ...next, live: { ...next.live, combat: { ...next.live.combat!, nextId: combat.nextId + 1 } } }
    }
    case 'combat/endCondition':
      return withCombatant(action.combatant, (c) => ({ conditions: c.conditions.filter((s) => s.id !== action.condition) }))
    case 'combat/dismiss':
      return combat ? withCombat({ notices: combat.notices.filter((n) => n.id !== action.notice) }) : state
    case 'combat/end': {
      const over = withLive({ combat: null })
      if (combat?.phase !== 'running') return over
      const { title, tallies } = endTurn(combat, clock())
      return { ...over, campaign: { ...campaign, fought: [...campaign.fought, { session: currentSession(campaign), title, tallies }] } }
    }

    case 'statistics/reset':
      return resetStatistics(state)

    case 'calendar/goTo':
      return withLive({ calendar: { ...calendar, today: action.day } })
    case 'calendar/start':
      return withLive({ calendar: { ...calendar, startDay: action.day, today: calendar.today === calendar.startDay ? action.day : calendar.today } })
    case 'calendar/sentence':
      return withLive({ calendar: { ...calendar, sentences: { ...calendar.sentences, [action.day]: action.text } } })
    case 'calendar/festivity': {
      const { day, text, yearly } = action
      const festivities = { ...calendar.festivities }
      // Replaces the one that was showing, and no other.
      delete festivities[day in festivities ? day : yearlyKey(day)]
      if (text !== '') festivities[yearly ? yearlyKey(day) : day] = text
      return withLive({ calendar: { ...calendar, festivities } })
    }

    case 'page/edit': {
      const page = campaign.pages[action.page]
      const field = action.notes ? 'notes' : 'body'
      if (!page || (page[field] ?? '') === action.body || (action.notes && page.kind !== 'session')) return state
      return withCampaign({ pages: { ...campaign.pages, [page.id]: { ...page, [field]: action.body } } })
    }
    case 'page/create': {
      const { id, kind, title } = action
      if (campaign.pages[id]) return state
      const numbers = Object.values(campaign.pages).map((p) => p.number ?? 0)
      const page: Page = { id, kind, title, ...(kind === 'session' ? { number: Math.max(0, ...numbers) + 1 } : {}), body: '' }
      return withCampaign({ pages: { ...campaign.pages, [id]: page } })
    }
    case 'page/change': {
      const page = campaign.pages[action.page]
      return page ? withCampaign({ pages: { ...campaign.pages, [page.id]: { ...page, ...action.patch } } }) : state
    }
    case 'print/done': {
      const done = action.pages.flatMap((id) => {
        const page = campaign.pages[id]
        return page ? [[id, { ...page, print: { ...page.print, printed: action.printed || undefined } }]] : []
      })
      return withCampaign({ pages: { ...campaign.pages, ...Object.fromEntries(done) } })
    }
    case 'npc/create': {
      const { id, name } = action
      if (campaign.npcs[id]) return state
      return withCampaign({ npcs: { ...campaign.npcs, [id]: { id, name, aliases: [], kind: 'cainita', generation: rules.newCharacter.generation, notes: '' } } })
    }
    case 'npc/change': {
      const npc = campaign.npcs[action.npc]
      if (!npc || npc.summon) return state
      const updated = { ...npc, ...action.patch }
      if (updated.kind !== 'cainita') delete updated.generation
      return withCampaign({ npcs: { ...campaign.npcs, [npc.id]: updated } })
    }
    case 'npc/powerVisibility': {
      const npc = campaign.npcs[action.npc]
      if (!npc || npc.summon) return state
      return withCampaign({ npcs: { ...campaign.npcs, [npc.id]: { ...npc, hiddenCombatPowers: hiddenWith(npc.hiddenCombatPowers, action) } } })
    }
    case 'player/powerVisibility':
      return withPlayer(action.player, (p) => ({ hiddenCombatPowers: hiddenWith(p.hiddenCombatPowers, action) }))
    case 'player/create': {
      const { id, name } = action
      if (campaign.players.some((p) => p.id === id)) return state
      const stats = freshStats(true)
      const player: Player = { id, name, clan: '', generation: rules.newCharacter.generation, stats, start: stats.traits, expenses: [], grants: [] }
      return {
        campaign: { ...campaign, players: [...campaign.players, player] },
        live: { ...live, party: { ...live.party, [id]: freshVitals(playerStats(player, live.settings)) } },
      }
    }
    case 'player/change': {
      const player = campaign.players.find((p) => p.id === action.player)
      const next = withPlayer(action.player, () => action.patch)
      const vitals = live.party[action.player]
      if (!player || action.patch.generation === undefined) return next
      const [was, max] = [maxBlood(generationOf(player.generation)), maxBlood(action.patch.generation)]
      if (!vitals || max === was) return next
      const blood = bloodAtNewMaximum(vitals.blood, was, max)
      return { ...next, live: { ...live, party: { ...live.party, [action.player]: { ...vitals, blood } } } }
    }
    case 'media/change': {
      const media = campaign.media[action.media]
      return media ? withCampaign({ media: { ...campaign.media, [media.id]: { ...media, ...action.patch } } }) : state
    }
    case 'media/create': {
      const { id, title, url, tags = [] } = action
      return campaign.media[id] ? state : withCampaign({ media: { ...campaign.media, [id]: { id, kind: 'song', title, url, tags } } })
    }
    case 'media/tag': {
      const { tag, on } = action
      const change = ({ tags }: Media) => (on ? (tags.includes(tag) ? tags : [...tags, tag]) : tags.filter((t) => t !== tag))
      const changed = action.media.flatMap((id) => (campaign.media[id] ? [[id, { ...campaign.media[id], tags: change(campaign.media[id]) }]] : []))
      return withCampaign({ media: { ...campaign.media, ...Object.fromEntries(changed) } })
    }
    case 'fight/create': {
      const { id, title } = action
      return campaign.fights[id] ? state : withCampaign({ fights: { ...campaign.fights, [id]: { id, title, enemies: [] } } })
    }
    case 'fight/change': {
      const fight = campaign.fights[action.fight]
      return fight ? withCampaign({ fights: { ...campaign.fights, [fight.id]: { ...fight, ...action.patch } } }) : state
    }
    case 'remove': {
      const { what, id } = action
      const without = <T>({ [id]: _, ...rest }: Record<Id, T>) => rest
      switch (what) {
        case 'page':
          return reconcile(withCampaign({ pages: without(campaign.pages) }))
        case 'npc':
          return campaign.npcs[id]?.summon ? state : reconcile(withCampaign({ npcs: without(campaign.npcs) }))
        case 'player':
          return reconcile(withCampaign({ players: campaign.players.filter((p) => p.id !== id) }))
        case 'fight':
          return withCampaign({ fights: without(campaign.fights) })
      }
    }
    case 'session/play': {
      if (campaign.pages[action.page]?.kind !== 'session') return state
      const party = { ...live.party }
      for (const player of campaign.players) {
        const stats = playerStats(player, live.settings)
        party[player.id] = { ...(party[player.id] ?? freshVitals(stats)), resolucion: startingResolucion(stats) }
      }
      return { campaign: { ...campaign, currentSession: action.page }, live: { ...live, party } }
    }
    case 'xp': {
      const session = currentSession(campaign)
      const award = awardOf(campaign, session)
      const { player, amount } = action
      if (player === null) return withAward({ ...award, general: award.general + amount })
      const { amount: before, reason } = award.adjustments[player] ?? { amount: 0, reason: '' }
      return withAward({ ...award, adjustments: { ...award.adjustments, [player]: { amount: before + amount, reason } } })
    }
    case 'xp/general':
      return withAward({ ...awardOf(campaign, action.session), general: action.amount })
    case 'xp/adjust': {
      const award = awardOf(campaign, action.session)
      const { player, amount, reason } = action
      const before = award.adjustments[player] ?? { amount: 0, reason: '' }
      const after = { amount: amount ?? before.amount, reason: reason ?? before.reason }
      return withAward({ ...award, adjustments: { ...award.adjustments, [player]: after } })
    }
    case 'xp/spend':
      return withPlayer(action.player, (p) => ({
        expenses: [...p.expenses, { id: nextId(p.expenses), name: action.name, amount: action.amount }],
      }))
    case 'xp/unspend':
      return withPlayer(action.player, (p) => ({ expenses: p.expenses.filter((e) => e.id !== action.expense) }))
    case 'player/trait': {
      const to = clamp(action.to, 0, 10)
      return withPlayer(action.player, (p) => ({ stats: { ...p.stats, traits: { ...p.stats.traits, [action.trait]: to } } }))
    }
    case 'player/grant': {
      const { trait, comment } = action
      return withPlayer(action.player, (p) => {
        const from = p.stats.traits[trait] ?? 0
        if (from >= 10) return {}
        const grant = { id: nextId(p.grants), trait, from, to: from + 1, comment: comment.trim(), session: currentSession(campaign) }
        return { grants: [...p.grants, grant], stats: { ...p.stats, traits: { ...p.stats.traits, [trait]: from + 1 } } }
      })
    }
    case 'player/ungrant':
      return withPlayer(action.player, (p) => ({ grants: p.grants.filter((g) => g.id !== action.grant) }))
    case 'player/start': {
      const to = clamp(action.to, 0, 10)
      return withPlayer(action.player, (p) => {
        const from = p.start[action.trait] ?? 0
        const now = p.stats.traits[action.trait] ?? 0
        // What was never raised moves along; what was paid for stays where it is.
        const traits = { ...p.stats.traits, [action.trait]: now === from ? to : now }
        return { start: { ...p.start, [action.trait]: to }, stats: { ...p.stats, traits } }
      })
    }
    case 'settings/startingAbilities':
      return { ...state, live: { ...live, settings: { ...live.settings, limitStartingAbilities: action.enabled } } }
    case 'settings/startingResolucion': {
      const value = Math.max(0, Math.trunc(action.value))
      return { ...state, live: { ...live, settings: { ...live.settings, startingResolucion: value === rules.resolucion.start ? undefined : value } } }
    }
    case 'settings/tv': {
      const { settings } = live
      return withLive({
        settings:
          action.item === 'always'
            ? { ...settings, tvAlways: !settings.tvAlways }
            : { ...settings, tv: { ...settings.tv, [action.item]: !settings.tv[action.item] } },
      })
    }
  }
}

const awardOf = ({ xp }: Campaign, session: number): XpAward =>
  xp.find((a) => a.session === session) ?? { session, general: 0, adjustments: {} }

const nextId = (list: { id: Id }[]): Id => String(Math.max(0, ...list.map((item) => Number(item.id) || 0)) + 1)

/** The powers hidden from combat once this one is shown or hidden. */
function hiddenWith(before: string[] | undefined, { power, visible }: { power: string; visible: boolean }): string[] | undefined {
  const hidden = new Set(before)
  if (visible) hidden.delete(power)
  else hidden.add(power)
  return hidden.size ? [...hidden].sort() : undefined
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

function showImage(state: AppState, image: Id): AppState {
  const { live } = state
  const tv = { image: live.tv.image, blank: false }
  return live.combat?.phase === 'running'
    ? { ...state, live: { ...live, tv, combat: { ...live.combat, image } } }
    : { ...state, live: { ...live, tv: { ...tv, image } } }
}

function changeVitals(state: AppState, id: Id, change: (v: Vitals, boxes: number) => Partial<Vitals>): AppState {
  const actor = getActor(state, id)
  if (!actor) return state
  const { live } = state
  const vitals = { ...actor.vitals, ...change(actor.vitals, trackOf(actor.stats).length) }
  if (actor.player) {
    return { ...state, live: { ...live, party: { ...live.party, [actor.combatant?.ref ?? id]: vitals } } }
  }
  const combat = live.combat!
  const combatants = { ...combat.combatants, [id]: { ...combat.combatants[id]!, vitals } }
  return { ...state, live: { ...live, combat: { ...combat, combatants } } }
}

const aboutBlood = ({ kind }: Alert) => kind === 'frenzy' || kind === 'bloodless'

/** With less blood, the earlier warning about the same character no longer holds. */
const withAlert = (combat: Combat, alert: Alert): Combat => ({
  ...combat,
  notices: [...combat.notices.filter((n) => !(aboutBlood(alert) && aboutBlood(n) && n.name === alert.name)).slice(-2), { ...alert, id: combat.nextId }],
  nextId: combat.nextId + 1,
})

function raise(state: AppState, alert: Alert): AppState {
  const { combat } = state.live
  return combat?.phase === 'running' ? { ...state, live: { ...state.live, combat: withAlert(combat, alert) } } : state
}

function alertCollapse(before: AppState, after: AppState, id: Id): AppState {
  const actor = getActor(after, id)
  const now = actor?.condition.collapse
  if (!actor || !now || now === 'Tullido' || now === getActor(before, id)?.condition.collapse) return after
  if (now === 'Incapacitado') {
    return raise(after, { kind: 'channel', name: actor.name, dice: poolMaximum(actor.stats, 'rage'), difficulty: rules.garouHealth.channel })
  }
  return raise(after, { kind: 'collapse', name: actor.name, state: now })
}

/** After harm: a garou who falls unconscious from lethal damage goes back to their breed form, and the DM hears of any collapse. */
function afterHarm(before: AppState, after: AppState, id: Id): AppState {
  const actor = getActor(after, id)
  const combat = after.live.combat
  const who = combat?.combatants[id]
  if (!combat || !who || !actor?.condition.breedForm || getActor(before, id)?.condition.breedForm) return alertCollapse(before, after, id)
  const fallen = { ...after, live: { ...after.live, combat: { ...combat, combatants: { ...combat.combatants, [id]: { ...who, form: breedFormKey(actor.breed) } } } } }
  return alertCollapse(before, fallen, id)
}

function alertBlood(before: AppState, after: AppState, id: Id): AppState {
  const was = getActor(before, id)
  const actor = getActor(after, id)
  if (!was || !actor) return after
  const warning = bloodWarning(actor.kind, was.vitals.blood, actor.vitals.blood)
  if (!warning) return after
  const { kind } = warning
  return kind === 'bloodless'
    ? raise(after, { kind, name: actor.name })
    : raise(after, { kind, name: actor.name, difficulty: warning.difficulty, successes: warning.successes })
}

/** Every player and nobody to fight yet. */
function emptyCombat({ campaign, live }: AppState): Combat {
  const players = campaign.players.map((p): Combatant => ({
    id: p.id, name: p.name, player: true, ref: p.id, visibility: 3, showHealth: true, ignorePenalty: false, turnsBegun: 0, conditions: [],
    form: startingForm(formsOf(playerStats(p, live.settings), p.forms)),
  }))
  return {
    fight: null, title: '', phase: 'initiative', round: 1, combatants: Object.fromEntries(players.map((p) => [p.id, p])),
    order: [], current: '', began: 0, tallies: {}, image: null, notices: [], nextId: 1,
  }
}

function enrol(state: AppState, combat: Combat, npcId: Id, visibility: Visibility, { by, boost }: Called = {}, form?: string): { combat: Combat; id: Id } {
  const npc = state.campaign.npcs[npcId]!
  const stats = fightStats(state.campaign, npc, { by, boost })
  const id = `e${combat.nextId}`
  const same = Object.values(combat.combatants).filter((c) => c.ref === npcId)
  const combatants = { ...combat.combatants }
  if (same.length === 1 && same[0]!.name === npc.name) combatants[same[0]!.id] = { ...same[0]!, name: `${npc.name} 1` }
  const last = Math.max(same.length, ...same.map((c) => Number(/ (\d+)$/.exec(c.name)?.[1] ?? 1)))
  combatants[id] = {
    id, name: same.length > 0 ? `${npc.name} ${last + 1}` : npc.name, player: false, ref: npcId,
    vitals: freshVitals(stats), visibility, showHealth: false, ignorePenalty: false, turnsBegun: 0, conditions: [],
    form: startingForm(formsOf(stats, npc.forms), form), by, boost,
  }
  return { combat: { ...combat, combatants, nextId: combat.nextId + 1 }, id }
}

function initiativeFor(state: AppState, id: Id, die: number | undefined, d10: RollD10): number {
  const stats = getActor(state, id)!.stats
  return initiative(stats, die ?? d10())
}

/** Nobody waits for the fallen, nor for an enemy who has not appeared yet. A garou's turn still comes while it heals or may wake them. */
function isSkipped(state: AppState, combat: Combat, combatant: Id): boolean {
  const who = combat.combatants[combatant]
  if (who && !who.player && who.visibility === 1) return true
  const actor = getActor(state, combatant)
  if (!actor?.condition.out) return false
  return !(actor.condition.wakes || (actor.kind === 'garou' && regenerateGarou(actor.vitals, trackOf(actor.stats).length, actor.breed, actor.form?.key)))
}

/** Moves to the next or previous combatant who can still act. Whoever begins a turn has one less of each condition. */
function step(state: AppState, combat: Combat, direction: 1 | -1, now: number): Combat {
  const { order } = combat
  let at = order.findIndex((t) => t.id === combat.current)
  let { round } = combat
  for (let tries = 0; tries < order.length; tries++) {
    at += direction
    if (at >= order.length) {
      at = 0
      round++
    } else if (at < 0) {
      if (round === 1) return combat
      at = order.length - 1
      round--
    }
    if (!isSkipped(state, combat, order[at]!.combatant)) break
  }
  // Going back undoes the beginning of the turn that is left, so conditions recover theirs.
  const counted = direction === 1 ? order[at]!.combatant : order.find((t) => t.id === combat.current)?.combatant
  const timed = direction === 1 ? { ...endTurn(combat, now), began: now } : resumeTurn(combat, combat.combatants[order[at]!.combatant]?.ref, now)
  const moved = begins({ ...timed, round, current: order[at]!.id, notices: [] }, counted, direction)
  return direction === 1 ? regenerate(state, moved, order[at]!.combatant) : moved
}

/** One turn more, or one less, begun by somebody. */
function begins(combat: Combat, id: Id | undefined, direction: 1 | -1): Combat {
  const who = combat.combatants[id ?? '']
  if (!who) return combat
  return { ...combat, combatants: { ...combat.combatants, [who.id]: { ...who, turnsBegun: Math.max(0, who.turnsBegun + direction) } } }
}

/** A garou heals as their turn begins, once for each of their turns. */
function regenerate(state: AppState, combat: Combat, id: Id): Combat {
  const who = combat.combatants[id]
  const actor = getActor(state, id)
  if (!who?.vitals || actor?.kind !== 'garou' || who.turnsBegun <= (who.regenerated ?? 0)) return combat
  const wounds = regenerateGarou(who.vitals, trackOf(actor.stats).length, actor.breed, actor.form?.key)
  const vitals = wounds ? { ...who.vitals, wounds } : who.vitals
  return { ...combat, combatants: { ...combat.combatants, [id]: { ...who, vitals, regenerated: who.turnsBegun } } }
}
