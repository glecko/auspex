import { parseTypedCheck } from './checks'
import type { Check } from '../../wod_system/src/dice'
import type { Wound } from '../../wod_system/src/health'
import { linksFrom, type NameFinder } from './markdown'
import type { AppState, Id, PageKind } from './model'
import type { Action } from './reducer'
import { fold, fuzzyScore, slug, unique } from './text'

export interface Entry {
  kind: PageKind | 'npc' | 'player' | 'image' | 'song' | 'fight'
  id: Id
  title: string
}

/** A change typed in the input, such as "gisela 2l". */
export interface Command {
  /** Null means every player. */
  who: string | null
  kind: 'wound' | 'heal' | 'blood' | 'resolucion' | 'mini' | 'xp'
  amount: number
  wound?: Wound
  action: Action
}

export interface InputResult {
  check?: Check
  command?: Command
  entries: Entry[]
}

const PRIORITY: Entry['kind'][] = ['npc', 'player', 'session', 'module', 'place', 'reference', 'fight', 'printable', 'image', 'song']

/** A readable id that nothing in the campaign has, because links are written with it. */
export const newId = ({ pages, npcs, fights, media, players }: AppState['campaign'], name: string): Id =>
  unique(slug(name), (id) => [pages, npcs, fights, media].some((all) => id in all) || players.some((p) => p.id === id))

export function allEntries({ campaign }: AppState): Entry[] {
  // A portrait is reached through its owner, so listing it again would only be noise.
  const portraits = new Set([...Object.values(campaign.npcs), ...campaign.players].map((p) => p.portrait))
  return [
    ...Object.values(campaign.npcs).map((n) => ({ kind: 'npc' as const, id: n.id, title: n.name })),
    ...campaign.players.map((p) => ({ kind: 'player' as const, id: p.id, title: p.name })),
    ...Object.values(campaign.pages).map((p) => ({ kind: p.kind, id: p.id, title: p.title })),
    ...Object.values(campaign.fights).map((f) => ({ kind: 'fight' as const, id: f.id, title: f.title })),
    ...Object.values(campaign.media).filter((m) => !portraits.has(m.id)).map((m) => ({ kind: m.kind, id: m.id, title: m.title })),
  ]
}

export function runInput(query: string, state: AppState, limit = 8): InputResult {
  const typed = parseTypedCheck(query)
  if (typed?.certain) return { check: typed.check, entries: [] }
  const entries = allEntries(state)
    .map((entry) => {
      const aliases =
        entry.kind === 'npc' ? (state.campaign.npcs[entry.id]?.aliases ?? [])
        : entry.kind === 'session' ? [`sesión ${state.campaign.pages[entry.id]?.number}`]
        : []
      return { entry, score: Math.max(...[entry.title, ...aliases].map((t) => fuzzyScore(query, t))) }
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || PRIORITY.indexOf(a.entry.kind) - PRIORITY.indexOf(b.entry.kind))
    .slice(0, limit)
    .map((s) => s.entry)
  // A lone "mar" could be Marcial or the start of a name: names win.
  return { check: entries.length === 0 ? typed?.check : undefined, command: parseCommand(query, state), entries }
}

const WOUND_WORDS: [RegExp, Wound][] = [
  [/^l(etal(es)?)?$/, 'l'],
  [/^c(ontundentes?)?$/, 'c'],
  [/^a(gravad[oa]s?)?$/, 'a'],
]

/** Understands "hróarr 2l", "gisela cura 1c", "ulrich sangre -3", "gisela res +1", "gisela mini" and "xp todos 5". */
export function parseCommand(query: string, state: AppState): Command | undefined {
  const tokens = fold(query)
    .replace(/(\d)\s*([lca])\b/g, '$1 $2')
    .replace(/([+-])\s+(?=\d)/g, '$1')
    .split(/\s+/)
    .filter(Boolean)
  const at = tokens.findIndex((t) => /^[+-]?\d+$/.test(t))
  // The only one that is always given one at a time.
  const one = at < 0 && tokens.includes('mini')
  if (at < 0 && !one) return undefined
  const amount = one ? 1 : Number(tokens[at])
  if (amount === 0) return undefined
  const words = one ? tokens : tokens.toSpliced(at, 1)
  const take = (pattern: RegExp): boolean => {
    const i = words.findIndex((w) => pattern.test(w))
    if (i >= 0) words.splice(i, 1)
    return i >= 0
  }

  const players = state.campaign.players.map(({ id, name }) => ({ id, name }))
  const enemies = Object.values(state.live.combat?.combatants ?? {}).filter((c) => !c.player)
  const find = (people: { id: Id; name: string }[]) => {
    const name = words.join(' ')
    return people
      .map((p) => ({ ...p, score: fuzzyScore(name, p.name) }))
      .filter((p) => p.score > 0)
      .sort((a, b) => b.score - a.score)[0]
  }

  if (take(/^(px|xp)$/)) {
    const everyone = take(/^todos$/) || words.length === 0
    const who = everyone ? undefined : find(players)
    if (!everyone && !who) return undefined
    return { who: who?.name ?? null, kind: 'xp', amount, action: { type: 'xp', player: who?.id ?? null, amount } }
  }

  if (take(/^mini$/)) {
    const who = words.length > 0 ? find(players) : undefined
    return who && { who: who.name, kind: 'mini', amount, action: { type: 'mini', target: who.id, delta: amount } }
  }

  for (const [kind, pattern] of [['blood', /^san(gre)?$/], ['resolucion', /^res(olucion)?$/]] as const) {
    if (!take(pattern)) continue
    const who = find([...players, ...enemies])
    return who && { who: who.name, kind, amount, action: { type: kind, target: who.id, delta: amount } }
  }

  const kind = take(/^curar?$/) ? 'heal' : 'wound'
  const wound = WOUND_WORDS.find(([pattern]) => take(pattern))?.[1]
  const who = wound && amount > 0 ? find([...players, ...enemies]) : undefined
  return who && wound && { who: who.name, kind, amount, wound, action: { type: kind, target: who.id, wound, count: amount } }
}

/** Media that belongs to a session: tagged for it, or linked from it or from the pages it links to. */
export function sessionMedia({ campaign }: AppState, sessionId: Id, findNames: NameFinder): Set<Id> {
  const media = new Set<Id>()
  const session = campaign.pages[sessionId]
  if (!session) return media
  for (const m of Object.values(campaign.media)) if (m.tags.includes(`sesión ${session.number}`)) media.add(m.id)

  const seen = new Set<Id>()
  const visit = (pageId: Id, followPages: boolean) => {
    const page = campaign.pages[pageId]
    if (!page || seen.has(pageId)) return
    seen.add(pageId)
    for (const { kind, id } of linksFrom(page.body, findNames)) {
      if (kind === 'image' || kind === 'song') media.add(id)
      else if (kind === 'scene') id.split('+').forEach((m) => media.add(m))
      else if (kind === 'npc') {
        const npc = campaign.npcs[id]
        for (const p of [npc?.portrait, ...(npc?.forms ?? []).map((f) => f.portrait)]) if (p) media.add(p)
      } else if (kind === 'page' && followPages) visit(id, false)
    }
  }
  visit(sessionId, true)
  return media
}
