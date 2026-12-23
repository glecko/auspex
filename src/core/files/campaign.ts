import { NO_STATS, freshVitals, summonStats, trackOf } from '../../../wod_system/src/creatures'
import type { HealthLevel, Wound } from '../../../wod_system/src/health'
import type { CreatureKind, Power, Stats, Vitals, Weapon } from '../../../wod_system/src/model'
import { FieldError, Reader, compact, readPower, readStats } from '../../../wod_system/src/reader'
import { GAROU_POOLS, rules } from '../../../wod_system/src/rules'
import { otherTraits, sheetOrder } from '../../../wod_system/src/traits'
import { dateText, parseDateText, toDayNumber, type CalendarState } from '../calendar'
import { fightStats, playerStats } from '../creatures'
import {
  TV_PLAYER_ITEMS,
  type AppState, type Called, type Campaign, type CampaignForm, type Combat, type Combatant, type Expense, type Fight, type Fought, type Grant, type Id, type Live,
  type Media, type Npc, type Page, type Player, type Settings, type Tally, type Turn, type Visibility, type XpAward,
} from '../model'
import { PRINT_TYPES, type PrintSettings } from '../print'
import { imageOf, summonPortrait } from '../summons'
import { slug, unique } from '../text'
import { YamlError, isFields, parseYaml, patchYaml, renderYaml, same, type Fields, type Value } from './yaml'

/**
 * How a campaign is kept in its folder: which file holds what, and the way there and back.
 * Nothing here touches the disk. Paths are relative to the campaign folder, with forward slashes.
 */

export interface Doc {
  data: Fields
  /** Markdown files only. */
  body?: string
}

/** A file that could not be used. The app shows it as it is and never writes to it. */
export interface Problem {
  path: string
  kind: 'markers' | 'unreadable' | 'duplicate'
  line?: number
  /** The field that makes no sense, or the file that already has the same id. */
  detail?: string
}

/** Where each page, NPC, player and fight lives, by "page:id" and so on. */
export type Paths = ReadonlyMap<string, string>

export interface Read {
  state: AppState
  paths: Paths
  problems: Problem[]
}

const CAMPAIGN = 'campaign.yaml'
export const STATE = 'state.json'
export const CALENDAR = 'calendar.yaml'
const XP = 'xp.yaml'
const MEDIA = 'media/index.yaml'
const STATISTICS = 'statistics.yaml'
const SINGLE = [CAMPAIGN, STATE, CALENDAR, XP, MEDIA, STATISTICS]

const IMAGES = /\.(jpe?g|png|webp|gif|avif|bmp|svg|mp4)$/i
const SONGS = /\.(mp3|ogg|oga|opus|m4a|aac|wav|flac)$/i

type FileKind = Page['kind'] | 'notes' | 'npc' | 'creature' | 'player' | 'fight'
const FOLDERS: [RegExp, FileKind][] = [
  [/^sessions\/.+\.md$/, 'session'],
  [/^notes\/.+\.md$/, 'notes'],
  [/^modules\/.+\.md$/, 'module'],
  [/^places\/.+\.md$/, 'place'],
  [/^reference\/.+\.md$/, 'reference'],
  [/^printables\/.+\.md$/, 'printable'],
  [/^npcs\/.+\.md$/, 'npc'],
  [/^creatures\/.+\.md$/, 'creature'],
  [/^players\/.+\.md$/, 'player'],
  [/^encounters\/.+\.ya?ml$/, 'fight'],
]
const kindOf = (path: string): FileKind | undefined => FOLDERS.find(([pattern]) => pattern.test(path))?.[1]

/** Whether a file belongs to the campaign's texts. */
export const isCampaignFile = (path: string): boolean => SINGLE.includes(path) || kindOf(path) !== undefined
/** Whether it is only there while it has something to say, so that deleting that deletes the file. */
export const isOwnFile = (path: string): boolean => kindOf(path) !== undefined || path === STATISTICS
export const isMediaFile = (path: string): boolean => /^media\//.test(path) && (IMAGES.test(path) || SONGS.test(path))

export const hasConflictMarkers = (text: string): boolean => /^<{7}( |$)/m.test(text) && /^>{7}( |$)/m.test(text)

// --- Reading --------------------------------------------------------------------------------------

const normal = (text: string) => text.replace(/^﻿/, '').replaceAll('\r\n', '\n')

function splitFrontMatter(text: string): { head: string; rest: string; first: number } {
  const match = /^---[ \t]*\n((?:[^\n]*\n)*?)---[ \t]*(?:\n|$)/.exec(text)
  return match ? { head: match[1]!, rest: text.slice(match[0].length), first: 1 } : { head: '', rest: text, first: 0 }
}

const tidyBody = (rest: string) => rest.replace(/^(?:[ \t]*\n)+/, '').trimEnd()

export function readDoc(path: string, source: string): Doc {
  const text = normal(source)
  if (path.endsWith('.json')) {
    const data: unknown = JSON.parse(text)
    if (!isFields(data)) throw new FieldError('')
    return { data }
  }
  if (!path.endsWith('.md')) return { data: parseYaml(text) }
  const { head, rest, first } = splitFrontMatter(text)
  try {
    return { data: parseYaml(head), body: tidyBody(rest) }
  } catch (error) {
    if (error instanceof YamlError) throw new YamlError(error.line + first)
    throw error
  }
}

const CREATURES: readonly CreatureKind[] = ['cainita', 'mortal', 'garou', 'otro']
const VISIBILITIES = ['hidden', 'unknown', 'present', 'nameless'] as const

const pad = (n: number, length = 2) => String(n).padStart(length, '0')
function readDate(value: Value | undefined, field: string): number | undefined {
  if (value === undefined || value === null) return undefined
  const day = parseDateText(String(value))
  if (day === undefined) throw new FieldError(field)
  return day
}

const writePower = ({ name, traits, dice, difficulty, damage, cost, action, melee, combat, effect }: Power): Fields =>
  compact({ name, traits, dice, difficulty, damage, cost: cost && compact(cost), action, melee, combat, effect: effect || undefined }) as Fields

const writeWeapon = ({ name, kind, bonus, type, difficulty, penetration, reload, effect }: Weapon) =>
  compact({ name, kind, bonus, type, difficulty, penetration, reload, effect })

const writeTrack = (track: HealthLevel[] | undefined): Value | undefined =>
  track?.map(({ name, penalty }) => ({ [name]: penalty }))

const writeStats = (stats: Stats, traits: Fields): Fields =>
  ({
    blood: stats.blood,
    resolucion: stats.resolucion,
    initiativeBonus: stats.initiativeBonus,
    traits,
    track: writeTrack(stats.track),
    shield: stats.shield,
    weapons: stats.weapons?.length ? stats.weapons.map(writeWeapon) : undefined,
    powers: stats.powers.length > 0 ? stats.powers.map(writePower) : undefined,
  }) as Fields

/** In the order of the printed sheet. */
const inOrder = (traits: Record<string, number>): string[] =>
  sheetOrder(otherTraits(traits)).filter((t) => traits[t] !== undefined)

/** The NPCs of a campaign with the creatures of the rules, which every campaign has. One of its own with the same id takes their place. */
export function withSummons(npcs: Record<Id, Npc>): Record<Id, Npc> {
  const own = Object.entries(npcs).filter(([, npc]) => !npc.summon)
  const given = Object.values(rules.summons).map((s): [Id, Npc] => {
    const { name, kind, notes, forms } = s
    return [s.id, compact({ id: s.id, name, aliases: [], kind, summon: true as const, portrait: summonPortrait(s.id), notes, stats: summonStats(s), forms })]
  })
  return Object.fromEntries([...given, ...own])
}

function readNpc(id: Id, name: string, kind: FileKind, { data, body }: Doc): Npc {
  const r = new Reader(data)
  const creature = r.oneOf('kind', CREATURES) ?? (kind === 'creature' ? 'otro' : 'mortal')
  return compact({
    id, name, aliases: r.texts('aliases'),
    kind: creature,
    clan: r.text('clan'), generation: creature === 'cainita' ? r.number('generation') : undefined, sire: r.text('sire'), city: r.text('city'),
    faith: r.number('faith'), breed: r.text('breed'), tribe: r.text('tribe'), auspice: r.text('auspice'), rank: r.text('rank'), portrait: r.text('portrait'), notes: body ?? '',
    hiddenCombatPowers: 'hiddenCombatPowers' in data ? r.texts('hiddenCombatPowers') : undefined,
    companions: 'companions' in data ? r.texts('companions') : undefined,
    stats: 'traits' in data ? readStats(r, { ...olderPools(r), ...r.numbers('traits') }) : undefined,
    forms: readForms(r),
  })
}

/** Rabia and Gnosis were once written apart from the traits. */
const olderPools = (r: Reader): Record<string, number> =>
  Object.fromEntries(GAROU_POOLS.flatMap((pool) => (r.number(pool) === undefined ? [] : [[rules.garouSheet.pools[pool], r.number(pool)!]])))

const readForms = (r: Reader): CampaignForm[] | undefined =>
  'forms' in r.data
    ? r.items('forms').map((f): CampaignForm =>
        compact({
          name: f.text('name') ?? '', portrait: f.text('portrait'), faith: f.number('faith'), bonus: f.numbers('bonus'),
          powers: 'powers' in f.data ? f.items('powers').map(readPower) : undefined,
        }))
    : undefined

const writeForms = (forms?: CampaignForm[]) =>
  forms?.map((f) => compact({ name: f.name, portrait: f.portrait, faith: f.faith, bonus: Object.keys(f.bonus).length ? f.bonus : undefined, powers: f.powers?.map(writePower) }))

const writeNpc = (npc: Npc): Doc => {
  const { id, name, aliases, kind, stats, forms, notes, portrait, hiddenCombatPowers, companions } = npc
  const { clan, generation, sire, city, faith, breed, tribe, auspice, rank } = npc
  const data = {
    id, name, aliases: aliases.length > 0 ? aliases : undefined, kind, clan, generation: kind === 'cainita' ? generation : undefined,
    sire, city, faith, breed, tribe, auspice, rank, portrait,
    ...(stats && writeStats(stats, Object.fromEntries(inOrder(stats.traits).map((t) => [t, stats.traits[t]!])))),
    hiddenCombatPowers: hiddenCombatPowers?.length ? hiddenCombatPowers : undefined,
    companions: companions?.length ? companions : undefined,
    forms: writeForms(forms),
  }
  return { data: compact(data) as unknown as Fields, body: notes }
}

/** A trait is one number, or [start, now] once it has changed. */
function readPlayer(id: Id, name: string, { data, body }: Doc): Player {
  const r = new Reader(data)
  const start: Record<string, number> = {}
  const now: Record<string, number> = {}
  for (const [trait, value] of Object.entries(r.fields('traits'))) {
    const [from, to = from] = Array.isArray(value) ? value : [value]
    if (typeof from !== 'number' || typeof to !== 'number') throw new FieldError(`traits.${trait}`)
    start[trait] = from
    now[trait] = to
  }
  const given = (list: Reader[]) => list.map((item, i) => [item, item.text('id') ?? String(i + 1)] as const)
  // Blood follows from the generation, and resolución from the settings.
  const { blood: _blood, resolucion: _resolucion, ...stats } = readStats(r, now)
  return compact({
    id, name, fullName: r.text('fullName'), playedBy: r.text('playedBy'), clan: r.text('clan') ?? '', generation: r.number('generation'), portrait: r.text('portrait'),
    stats, start, notes: body || undefined, forms: readForms(r),
    hiddenCombatPowers: 'hiddenCombatPowers' in data ? r.texts('hiddenCombatPowers') : undefined,
    expenses: given(r.items('expenses')).map(([e, key]): Expense => ({ id: key, name: e.text('name') ?? '', amount: e.number('amount') ?? 0 })),
    grants: given(r.items('grants')).map(([g, key]): Grant => ({
      id: key, trait: g.text('trait') ?? '', from: g.number('from') ?? 0, to: g.number('to') ?? 0, comment: g.text('comment') ?? '', session: g.number('session') ?? 1,
    })),
  })
}

function writePlayer({ id, name, fullName, playedBy, clan, generation, portrait, stats, forms, hiddenCombatPowers, start, expenses, grants, notes }: Player): Doc {
  const traits = Object.fromEntries(
    inOrder({ ...start, ...stats.traits }).map((t): [string, Value] => {
      const [from, to] = [start[t] ?? 0, stats.traits[t] ?? 0]
      return [t, from === to ? to : [from, to]]
    }),
  )
  const data = {
    id, name, fullName, playedBy, clan, generation, portrait, ...writeStats({ ...stats, blood: undefined, resolucion: undefined }, traits),
    expenses: expenses.length > 0 ? expenses.map((e) => ({ id: e.id, name: e.name, amount: e.amount })) : undefined,
    grants: grants.length > 0
      ? grants.map((g) => compact({ id: g.id, trait: g.trait, from: g.from, to: g.to, session: g.session, comment: g.comment || undefined }))
      : undefined,
    hiddenCombatPowers: hiddenCombatPowers?.length ? hiddenCombatPowers : undefined,
    forms: writeForms(forms),
  }
  return { data: compact(data) as unknown as Fields, body: notes ?? '' }
}

const readCalled = (r: Reader): Called =>
  compact({ by: r.text('by'), boost: 'boost' in r.data ? r.numbers('boost') : undefined })

function readFight(id: Id, title: string, { data }: Doc): Fight {
  const enemies = new Reader(data).items('enemies').map((e) => {
    const seen = e.oneOf('visibility', VISIBILITIES)
    return compact({
      npc: e.text('npc') ?? '',
      ally: e.flag('ally') || undefined,
      visibility: seen && ((VISIBILITIES.indexOf(seen) + 1) as Visibility),
      reinforcement: e.flag('reinforcement') || undefined,
      form: e.text('form'), ...readCalled(e),
    })
  })
  return { id, title, enemies }
}

const writeFight = ({ id, title, enemies }: Fight): Doc => ({
  data: {
    id, title,
    enemies: enemies.map((e) => compact({ npc: e.npc, ally: e.ally, visibility: e.visibility && VISIBILITIES[e.visibility - 1], reinforcement: e.reinforcement, form: e.form, by: e.by, boost: e.boost }) as Fields),
  },
})

const readPrint = (r: Reader): PrintSettings =>
  compact({
    type: r.oneOf('type', PRINT_TYPES), font: r.text('font'), textSize: r.number('textSize'), background: r.text('background'),
    width: r.number('width'), height: r.number('height'), mono: r.flag('mono'), twoSided: r.flag('twoSided'), bleed: r.flag('bleed'),
    copies: r.number('copies'), paper: r.text('paper'), printed: r.flag('printed'),
  })

function writePrint(print: PrintSettings = {}): Fields | undefined {
  const { type, font, textSize, background, width, height, mono, twoSided, bleed, copies, paper, printed } = print
  const data = compact({
    type, font, textSize, background, width, height, mono: mono || undefined, twoSided: twoSided || undefined, bleed: bleed || undefined, copies,
    paper: paper || undefined, printed: printed || undefined,
  })
  return Object.keys(data).length > 0 ? (data as Fields) : undefined
}

const writePage = ({ id, title, number, print, body }: Page): Doc => ({ data: compact({ id, title, number, print: writePrint(print) }) as Fields, body })

// --- The files there is only one of ---------------------------------------------------------------

function readSettings(data: Fields): { name?: string; order: Id[]; settings: Settings } {
  const r = new Reader(data)
  const tv = r.inside('tv')
  return {
    name: r.text('name'),
    order: r.texts('players'),
    settings: {
      tv: Object.fromEntries(TV_PLAYER_ITEMS.map((item) => [item, tv.flag(item) ?? true])) as Settings['tv'],
      tvAlways: tv.flag('always') ?? false,
      limitStartingAbilities: r.flag('limitStartingAbilities') ?? true,
      startingResolucion: r.number('startingResolucion'),
    },
  }
}

function readCalendar(data: Fields): Omit<CalendarState, 'today'> {
  const r = new Reader(data)
  const days = (key: string) => Object.entries(r.fields(key)).map(([day, text]) => [day, String(text ?? '')] as const).filter(([, text]) => text !== '')
  const newMoon = readDate(data['newMoon'], 'newMoon') ?? DAY_ONE
  return {
    newMoon,
    startDay: readDate(data['startDay'], 'startDay') ?? newMoon,
    sentences: Object.fromEntries(days('sentences').map(([day, text]) => [readDate(day, `sentences.${day}`)!, text])),
    festivities: Object.fromEntries(days('festivities').map(([day, text]) => {
      const yearly = /^(\d{1,2})-(\d{1,2})$/.exec(day)
      return [yearly ? `${Number(yearly[1])}-${Number(yearly[2])}` : readDate(day, `festivities.${day}`)!, text]
    })),
  }
}

const byKey = (entries: [string, string][]) => Object.fromEntries(entries.filter(([, text]) => text !== '').sort(([a], [b]) => (a < b ? -1 : 1)))

const writeCalendar = ({ startDay, newMoon, sentences, festivities }: CalendarState): Doc => ({
  data: {
    startDay: dateText(startDay),
    newMoon: dateText(newMoon),
    festivities: byKey(Object.entries(festivities).map(([day, text]) => [day.includes('-') ? day.split('-').map((n) => pad(Number(n))).join('-') : dateText(Number(day)), text])),
    sentences: byKey(Object.entries(sentences).map(([day, text]) => [dateText(Number(day)), text])),
  },
})

const readXp = (data: Fields): XpAward[] =>
  Object.keys(data)
    .map((key): XpAward => {
      const session = Number(key)
      if (!Number.isInteger(session)) throw new FieldError(key)
      const award = new Reader(data).inside(key)
      return {
        session,
        general: award.number('general') ?? 0,
        adjustments: Object.fromEntries(Object.keys(award.fields('adjustments')).map((player) => {
          const { amount, reason } = adjustment(award.fields('adjustments'), player)
          return [player, { amount, reason }]
        })),
      }
    })
    .sort((a, b) => a.session - b.session)

const adjustment = (all: Fields, player: Id) => {
  const r = new Reader(all).inside(player)
  return { amount: r.number('amount') ?? 0, reason: r.text('reason') ?? '' }
}

const writeXp = (xp: XpAward[]): Doc => ({
  data: Object.fromEntries(xp.map(({ session, general, adjustments }) => {
    const changes = Object.entries(adjustments).map(([id, { amount, reason }]) => [id, compact({ amount, reason: reason || undefined })])
    return [String(session), compact({ general, adjustments: changes.length > 0 ? Object.fromEntries(changes) : undefined })]
  })),
})

const writeTally = ({ times, blood, dealt, dealtBy, taken, kills, letargo }: Tally) =>
  compact({
    times: times.length > 0 ? times : undefined, blood: blood || undefined, dealt: dealt || undefined, dealtBy, taken: taken || undefined,
    kills: kills || undefined, letargo: letargo || undefined,
  })

const readTallies = (r: Reader): Record<Id, Tally> =>
  Object.fromEntries(Object.keys(r.data).map((who) => {
    const t = r.inside(who)
    const by = t.inside('dealtBy')
    const dealtBy = compact({ c: by.number('c'), l: by.number('l'), a: by.number('a') })
    return [who, {
      times: t.list('times').map(Number).filter(Number.isFinite), blood: t.number('blood') ?? 0, dealt: t.number('dealt') ?? 0, taken: t.number('taken') ?? 0,
      letargo: t.number('letargo') ?? 0, ...compact({ dealtBy: Object.keys(dealtBy).length > 0 ? dealtBy : undefined, kills: t.number('kills') }),
    }]
  }))

const readFought = (data: Fields): Fought[] =>
  Object.keys(data)
    .flatMap((key) => {
      const session = Number(key)
      if (!Number.isInteger(session)) throw new FieldError(key)
      return new Reader(data).items(key).map((f): Fought => ({ session, title: f.text('title') ?? '', tallies: readTallies(f.inside('who')) }))
    })
    .sort((a, b) => a.session - b.session)

/** The fights of each session, by its number. */
const writeFought = (fought: Fought[]): Doc => ({
  data: Object.fromEntries([...new Set(fought.map((f) => f.session))].sort((a, b) => a - b).map((session) => [
    String(session),
    fought.filter((f) => f.session === session).map(({ title, tallies }) => compact({
      title: title || undefined, who: Object.fromEntries(Object.entries(tallies).map(([who, t]) => [who, writeTally(t)])),
    })),
  ])) as Fields,
})

function readMedia(data: Fields, files: readonly string[]): Record<Id, Media> {
  const media: Record<Id, Media> = {}
  for (const id of Object.keys(data)) {
    const r = new Reader(data).inside(id)
    const file = r.text('file')
    const url = r.text('url')
    if (!file && url) {
      media[id] = compact({ id, kind: 'song' as const, title: r.text('title') ?? url, url, start: r.number('start'), tags: r.texts('tags') })
      continue
    }
    if (!file || !(IMAGES.test(file) || SONGS.test(file))) continue
    media[id] = compact({ id, kind: IMAGES.test(file) ? 'image' as const : 'song' as const, title: r.text('title') ?? titleOf(file), file, start: r.number('start'), tags: r.texts('tags') })
  }
  // Whatever was dropped into the folder is usable at once, even before it is written in the index.
  const listed = new Set(Object.values(media).map((m) => m.file))
  for (const path of [...files].sort()) {
    const file = path.slice('media/'.length)
    if (listed.has(file)) continue
    const kind = IMAGES.test(file) ? 'image' : 'song'
    const id = unique(`${kind === 'image' ? 'img' : 'song'}-${slug(titleOf(file))}`, (x) => x in media || x in data)
    media[id] = { id, kind, title: titleOf(file), file, tags: [] }
  }
  return media
}

const writeMedia = (media: Campaign['media']): Doc => ({
  data: Object.fromEntries(Object.values(media).map(({ id, file, url, start, title, tags }) => [id, compact({ file, url, start, title, tags }) as Fields])),
})

// --- Live state -----------------------------------------------------------------------------------

const writeVitals = ({ wounds, blood, resolucion, rage, gnosis, fallen, channelled, mini, aggravatedHealed }: Vitals): Fields =>
  compact({
    wounds: wounds.join(''), blood, resolucion, rage, gnosis, fallen, channelled: channelled || undefined, mini: mini || undefined,
    aggravatedHealed: aggravatedHealed === undefined ? undefined : dateText(aggravatedHealed),
  }) as Fields

const writeState = ({ campaign, live }: AppState): Doc => ({
  data: {
    session: campaign.currentSession,
    today: dateText(live.calendar.today),
    party: Object.fromEntries(campaign.players.flatMap((p) => (live.party[p.id] ? [[p.id, writeVitals(live.party[p.id]!)]] : []))),
    image: live.tv.image,
    song: live.music.song,
    combat: live.combat && (JSON.parse(JSON.stringify({
      ...live.combat,
      combatants: Object.fromEntries(Object.entries(live.combat.combatants).map(([id, c]) => [id, { ...c, ...(c.vitals ? { vitals: writeVitals(c.vitals) } : {}) }])),
    })) as Fields),
  },
})

function readVitals(r: Reader, stats: Stats): Vitals {
  const fresh = freshVitals(stats)
  const wounds = [...(r.text('wounds') ?? '')].filter((w): w is Wound => w === 'a' || w === 'l' || w === 'c').slice(0, trackOf(stats).length)
  return compact({
    wounds, blood: r.number('blood') ?? fresh.blood, resolucion: r.number('resolucion') ?? fresh.resolucion, mini: r.number('mini'),
    rage: r.number('rage') ?? fresh.rage, gnosis: r.number('gnosis') ?? fresh.gnosis,
    fallen: r.oneOf('fallen', ['knockedOut', 'dead'] as const), channelled: r.flag('channelled'),
    aggravatedHealed: readDate(r.data['aggravatedHealed'], 'aggravatedHealed'),
  })
}

function readCombat(r: Reader, campaign: Campaign): Combat {
  const combatants: Record<Id, Combatant> = {}
  for (const id of Object.keys(r.fields('combatants'))) {
    const c = r.inside('combatants').inside(id)
    const player = c.flag('player') ?? false
    const ref = c.text('ref') ?? ''
    const seen = c.number('visibility')
    const called = readCalled(c)
    combatants[id] = compact({
      id, name: c.text('name') ?? ref, player, ref,
      vitals: player ? undefined : readVitals(c.inside('vitals'), campaign.npcs[ref] ? fightStats(campaign, campaign.npcs[ref], called) : NO_STATS),
      visibility: seen === 1 || seen === 2 || seen === 4 ? seen : 3,
      showHealth: c.flag('showHealth') ?? player, ignorePenalty: c.flag('ignorePenalty') ?? false,
      form: typeof c.data['form'] === 'number' ? c.number('form') : c.text('form'),
      ...called,
      turnsBegun: c.number('turnsBegun') ?? c.number('turnsTaken') ?? 0, regenerated: c.number('regenerated'),
      conditions: c.items('conditions').map((s) => ({ id: s.text('id') ?? '', text: s.text('text') ?? '', until: s.number('until') ?? 0 })),
    })
  }
  return {
    fight: r.text('fight') ?? null, title: r.text('title') ?? '', phase: r.oneOf('phase', ['initiative', 'running']) ?? 'initiative',
    round: r.number('round') ?? 1, combatants,
    order: r.items('order').map((t): Turn => ({ id: t.text('id') ?? '', combatant: t.text('combatant') ?? '', initiative: t.number('initiative') ?? 0 })),
    current: r.text('current') ?? '', began: r.number('began') ?? 0, tallies: readTallies(r.inside('tallies')), image: r.text('image') ?? null,
    notices: r.list('notices') as unknown as Combat['notices'], nextId: r.number('nextId') ?? 1,
  }
}

/** Takes away whatever points at something that is no longer in the campaign. */
export function reconcile({ campaign, live }: AppState): AppState {
  const { pages, players, npcs, media } = campaign
  const sessions = Object.values(pages).filter((p) => p.kind === 'session').sort((a, b) => b.number! - a.number!)
  const currentSession = pages[campaign.currentSession] ? campaign.currentSession : (sessions[0]?.id ?? Object.keys(pages)[0] ?? '')
  const image = (id: Id | null) => (id !== null && imageOf(campaign, id) ? id : null)
  const song = live.music.song !== null && media[live.music.song] ? live.music.song : null
  const party = Object.fromEntries(players.map((p) => {
    const vitals = live.party[p.id] ?? freshVitals(playerStats(p, live.settings))
    return [p.id, { ...vitals, wounds: vitals.wounds.slice(0, trackOf(p.stats).length) }]
  }))

  let { combat } = live
  if (combat) {
    const combatants = Object.fromEntries(
      Object.entries(combat.combatants).filter(([, c]) => (c.player ? players.some((p) => p.id === c.ref) : npcs[c.ref] !== undefined)),
    )
    const order = combat.order.filter((t) => combatants[t.combatant])
    const current = order.some((t) => t.id === combat!.current) ? combat.current : (order[0]?.id ?? '')
    const empty = combat.phase === 'running' ? order.length === 0 : Object.keys(combatants).length === 0
    combat = empty ? null : { ...combat, combatants, order, current, image: image(combat.image) }
  }
  return {
    campaign: { ...campaign, currentSession },
    live: { ...live, party, combat, tv: { ...live.tv, image: image(live.tv.image) }, music: song ? live.music : { song: null, playing: false } },
  }
}

// --- The whole campaign ---------------------------------------------------------------------------

const DAY_ONE = toDayNumber({ year: 1230, month: 1, day: 1 })

const fileName = (path: string) => path.split('/').at(-1)!.replace(/\.[^.]+$/, '')
const titleOf = (path: string) => {
  const words = fileName(path).replace(/^\d+[-_ ]+(?=\D)/, '').replace(/[-_]+/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** Builds the state from the texts of the files. A file that cannot be used is left out and reported. */
export function readCampaign(texts: ReadonlyMap<string, string>, mediaFiles: readonly string[], fallbackName = ''): Read {
  const problems: Problem[] = []
  const paths = new Map<string, string>()
  /** Runs `use` with the contents of a file, if it makes sense. */
  const open = <T>(path: string, use: (doc: Doc) => T): T | undefined => {
    const text = texts.get(path)
    if (text === undefined) return undefined
    if (hasConflictMarkers(text)) return void problems.push({ path, kind: 'markers' })
    try {
      return use(readDoc(path, text))
    } catch (error) {
      if (error instanceof YamlError) problems.push({ path, kind: 'unreadable', line: error.line })
      else if (error instanceof FieldError) problems.push({ path, kind: 'unreadable', detail: error.field })
      else if (error instanceof SyntaxError) problems.push({ path, kind: 'unreadable' })
      else throw error
    }
  }

  const pages: Record<Id, Page> = {}
  const npcs: Record<Id, Npc> = {}
  const players: Player[] = []
  const fights: Record<Id, Fight> = {}
  /** By session, which may come later. */
  const notes: Record<Id, string> = {}

  for (const path of [...texts.keys()].sort()) {
    const kind = kindOf(path)
    if (!kind) continue
    open(path, (doc) => {
      const group = kind === 'npc' || kind === 'creature' ? 'npc' : kind === 'player' || kind === 'fight' || kind === 'notes' ? kind : 'page'
      const r = new Reader(doc.data)
      const id = (kind === 'notes' ? r.text('session') : r.text('id')) ?? slug(titleOf(path))
      const name = r.text('name') ?? r.text('title') ?? titleOf(path)
      const key = `${group}:${id}`
      const other = paths.get(key)
      if (other) return problems.push({ path, kind: 'duplicate', detail: other })
      if (group === 'npc') npcs[id] = readNpc(id, r.text('name') ?? titleOf(path), kind, doc)
      else if (group === 'player') players.push(readPlayer(id, name, doc))
      else if (group === 'fight') fights[id] = readFight(id, name, doc)
      else if (group === 'notes') notes[id] = doc.body ?? ''
      else {
        const page: Page = { id, kind: kind as Page['kind'], title: r.text('title') ?? titleOf(path), body: doc.body ?? '' }
        if (kind === 'session') page.number = r.number('number') ?? Number(/^\d+/.exec(fileName(path))?.[0] ?? 1)
        if (kind === 'printable' && 'print' in doc.data) page.print = readPrint(r.inside('print'))
        pages[id] = page
      }
      paths.set(key, path)
    })
  }
  // Notes of a session that is not there are left alone in their file.
  for (const [id, body] of Object.entries(notes)) if (pages[id]?.kind === 'session' && body) pages[id].notes = body

  const { name = fallbackName, order, settings } = open(CAMPAIGN, (d) => readSettings(d.data)) ?? { ...readSettings({}), name: undefined }
  const seat = ({ id }: Player) => (order.includes(id) ? order.indexOf(id) : order.length)
  const media = open(MEDIA, (d) => readMedia(d.data, mediaFiles)) ?? readMedia({}, mediaFiles)
  const campaign: Campaign = {
    name, currentSession: '', pages, npcs: withSummons(npcs),
    players: players.sort((a, b) => seat(a) - seat(b) || a.name.localeCompare(b.name, 'es')),
    media, fights,
    xp: open(XP, (d) => readXp(d.data)) ?? [],
    fought: open(STATISTICS, (d) => readFought(d.data)) ?? [],
  }
  const calendar = open(CALENDAR, (d) => readCalendar(d.data)) ?? readCalendar({})
  const saved = open(STATE, ({ data }) => {
    const r = new Reader(data)
    const party = r.inside('party')
    return {
      session: r.text('session') ?? '',
      today: readDate(data['today'], 'today'),
      party: Object.fromEntries(players.map((p) => [p.id, readVitals(party.inside(p.id), playerStats(p, settings))])),
      image: r.text('image') ?? null,
      song: r.text('song') ?? null,
      combat: r.data['combat'] ? readCombat(r.inside('combat'), campaign) : null,
    }
  })
  const live: Live = {
    party: saved?.party ?? {},
    tv: { image: saved?.image ?? null, blank: false },
    music: { song: saved?.song ?? null, playing: false },
    combat: saved?.combat ?? null,
    calendar: { ...calendar, today: saved?.today ?? calendar.startDay },
    settings,
  }
  return { state: reconcile({ campaign: { ...campaign, currentSession: saved?.session ?? '' }, live }), paths, problems }
}

/** Those that have a file in the campaign. */
const ownNpcs = ({ npcs }: Campaign): Npc[] => Object.values(npcs).filter((npc) => !npc.summon)

/** Gives a readable file name to whatever has none yet. The others keep theirs, even when they are renamed. */
export function assignPaths({ campaign }: AppState, known: Paths, taken: Iterable<string> = []): Paths {
  const paths = new Map(known)
  const used = new Set([...known.values(), ...taken].map((p) => p.toLowerCase()))
  const give = (key: string, stem: string, extension = '.md') => {
    if (paths.has(key)) return
    const path = unique(stem, (s) => used.has(`${s}${extension}`.toLowerCase())) + extension
    paths.set(key, path)
    used.add(path.toLowerCase())
  }
  for (const page of Object.values(campaign.pages)) {
    const name = slug(page.title)
    if (page.notes) give(`notes:${page.id}`, `notes/${pad(page.number ?? 0)}-${name}`)
    if (page.kind === 'session') give(`page:${page.id}`, `sessions/${pad(page.number ?? 0)}-${name}`)
    else give(`page:${page.id}`, `${{ place: 'places', reference: 'reference', module: 'modules', printable: 'printables' }[page.kind]}/${name}`)
  }
  for (const npc of ownNpcs(campaign)) give(`npc:${npc.id}`, `${npc.kind === 'otro' ? 'creatures' : 'npcs'}/${slug(npc.name)}`)
  for (const player of campaign.players) give(`player:${player.id}`, `players/${slug(player.name)}`)
  for (const fight of Object.values(campaign.fights)) give(`fight:${fight.id}`, `encounters/${slug(fight.title)}`, '.yaml')
  return paths
}

/** The same object always gives the same document, so comparing two states only looks at what changed. */
const made = new WeakMap<object, Doc>()
const once = <T extends object>(source: T, write: (source: T) => Doc): Doc => {
  const known = made.get(source)
  if (known) return known
  const doc = write(source)
  made.set(source, doc)
  return doc
}

/** What every file should say. */
export function writeCampaign(state: AppState, paths: Paths): Map<string, Doc> {
  const { campaign, live } = state
  const docs = new Map<string, Doc>()
  const add = (key: string, doc: Doc) => docs.set(paths.get(key)!, doc)
  const { tv, tvAlways, limitStartingAbilities, startingResolucion } = live.settings
  docs.set(CAMPAIGN, { data: compact({
    name: campaign.name, players: campaign.players.map((p) => p.id), tv: { ...tv, always: tvAlways },
    limitStartingAbilities: limitStartingAbilities ? undefined : false, startingResolucion,
  }) as Fields })
  docs.set(STATE, writeState(state))
  docs.set(CALENDAR, writeCalendar(live.calendar))
  docs.set(XP, once(campaign.xp, writeXp))
  if (campaign.fought.length > 0) docs.set(STATISTICS, once(campaign.fought, writeFought))
  docs.set(MEDIA, once(campaign.media, writeMedia))
  for (const page of Object.values(campaign.pages)) add(`page:${page.id}`, once(page, writePage))
  // A file only once something is written in it.
  for (const page of Object.values(campaign.pages)) if (page.notes) add(`notes:${page.id}`, { data: { session: page.id }, body: page.notes })
  for (const npc of ownNpcs(campaign)) add(`npc:${npc.id}`, once(npc, writeNpc))
  for (const player of campaign.players) add(`player:${player.id}`, once(player, writePlayer))
  for (const fight of Object.values(campaign.fights)) add(`fight:${fight.id}`, once(fight, writeFight))
  return docs
}

export const sameDoc = (a: Doc | undefined, b: Doc | undefined): boolean =>
  a === b || (a !== undefined && b !== undefined && a.body === b.body && same(a.data, b.data))

/**
 * The new text of a file. Only what differs between `before` and `after` is written; everything else keeps
 * the exact form it has in `text`, unknown fields included.
 */
export function renderFile(path: string, text: string | undefined, before: Doc | undefined, after: Doc): string {
  const current = text === undefined ? undefined : normal(text)
  if (path.endsWith('.json')) {
    const kept = current === undefined ? {} : (JSON.parse(current) as Fields)
    return `${JSON.stringify({ ...kept, ...after.data }, null, 2)}\n`
  }
  if (!path.endsWith('.md')) {
    return current === undefined ? renderYaml(after.data) : patchYaml(current, before?.data ?? {}, after.data)
  }
  const { head, rest } = splitFrontMatter(current ?? '')
  // A file written by hand may have no id yet. From now on it is permanent.
  const hasId = head !== '' && parseYaml(head)['id'] !== undefined
  const was = { ...before?.data }
  if (!hasId) delete was['id']
  const data = head === '' ? renderYaml(after.data) : patchYaml(head, was, after.data)
  const sameBody = after.body === undefined || after.body === before?.body
  const body = current !== undefined && sameBody ? rest : `${/^(?:[ \t]*\n)*/.exec(rest)![0] || '\n'}${after.body ? `${after.body}\n` : ''}`
  return `---\n${data}---\n${body}`
}

/** A campaign with nothing in it but a first session to write in. */
export const emptyCampaign = (name: string, firstSession: string): AppState => ({
  campaign: {
    name, currentSession: 'sesion-1',
    pages: { 'sesion-1': { id: 'sesion-1', kind: 'session', number: 1, title: firstSession, body: '' } },
    npcs: {}, players: [], media: {}, fights: {}, xp: [], fought: [],
  },
  live: {
    party: {}, tv: { image: null, blank: false }, music: { song: null, playing: false }, combat: null,
    calendar: { today: DAY_ONE, startDay: DAY_ONE, newMoon: DAY_ONE, sentences: {}, festivities: {} },
    settings: readSettings({}).settings,
  },
})
