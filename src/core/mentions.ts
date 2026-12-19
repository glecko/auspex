import { linksFrom, type NameFinder } from './markdown'
import { PAGE_KINDS, type Campaign, type Id } from './model'

export interface Mention {
  kind: 'page' | 'npc'
  id: Id
}

const known = new WeakMap<NameFinder, Map<string, { body: string; ids: Set<Id> }>>()

/** The texts and the people whose notes speak of an NPC. Each text is read again only when it changes. */
export function mentionsOf(npc: Id, { pages, npcs }: Campaign, findNames: NameFinder): Mention[] {
  const read = known.get(findNames) ?? new Map<string, { body: string; ids: Set<Id> }>()
  known.set(findNames, read)
  const speaks = (key: string, body: string) => {
    const before = read.get(key)
    if (before?.body === body) return before.ids.has(npc)
    const ids = new Set(linksFrom(body, findNames).flatMap((l) => (l.kind === 'npc' ? [l.id] : [])))
    read.set(key, { body, ids })
    return ids.has(npc)
  }
  return [
    ...Object.values(pages)
      .filter((p) => speaks(`page:${p.id}`, p.body))
      .sort((a, b) => PAGE_KINDS.indexOf(a.kind) - PAGE_KINDS.indexOf(b.kind) || (a.number ?? 0) - (b.number ?? 0) || a.title.localeCompare(b.title, 'es'))
      .map((p): Mention => ({ kind: 'page', id: p.id })),
    ...Object.values(npcs)
      .filter((other) => other.id !== npc && speaks(`npc:${other.id}`, other.notes))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
      .map((other): Mention => ({ kind: 'npc', id: other.id })),
  ]
}
