import { findChecks } from './checks'
import type { Check } from '../../wod_system/src/dice'
import type { Campaign, Id } from './model'
import { fold, foldWithMap, isWordChar } from './text'

const LINK_KINDS = ['page', 'npc', 'image', 'song', 'scene', 'fight', 'power'] as const
export type LinkKind = (typeof LINK_KINDS)[number]

/** A name that fits several NPCs, and where in the source it is. */
export interface Unsure {
  among: Id[]
  at: number
}

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'strong' | 'em'; children: Inline[] }
  | { type: 'link'; kind: LinkKind; id: Id; label: string; unsure?: Unsure }
  | { type: 'web'; url: string; label: string }
  | { type: 'check'; check: Check; label: string }

export interface Block {
  type: 'heading' | 'paragraph' | 'list' | 'readAloud' | 'table' | 'code'
  /** Exact Markdown source of the block, so that editing one never touches the others. */
  source: string
  /** One entry per list item, read-aloud paragraph or table cell; otherwise a single entry. */
  content: string[]
  level?: number
  /** Of each list item: how far in it is, and whether it has a number. */
  items?: { depth: number; numbered: boolean }[]
  /** The cells of a table, row by row. The first row is its header. */
  rows?: string[][]
}

const heading = /^(#{1,6})[ \t]+/
const bullet = /^([ \t]*)([-*+]|\d+[.)])[ \t]+/
const fence = /^```/
const lineType = (line: string): Block['type'] =>
  heading.test(line) ? 'heading' : bullet.test(line) ? 'list' : line.startsWith('>') ? 'readAloud' : line.startsWith('|') ? 'table' : 'paragraph'

function spans(body: string) {
  const found: { start: number; end: number; type: Block['type'] }[] = []
  let current: (typeof found)[number] | undefined
  for (const match of body.matchAll(/[^\n]+|\n/g)) {
    const line = match[0]
    if (current?.type === 'code') {
      // Everything up to the closing fence, empty lines included.
      current.end = match.index + line.length
      if (fence.test(line)) current = undefined
      continue
    }
    if (line === '\n') {
      if (current?.end !== match.index) current = undefined
      continue
    }
    if (!line.trim()) {
      current = undefined
      continue
    }
    const type = fence.test(line) ? 'code' : lineType(line)
    const end = match.index + line.length
    if (current && current.type === type && type !== 'heading') current.end = end
    else {
      current = { start: match.index, end, type }
      found.push(current)
    }
  }
  return found
}

const cellsOf = (line: string): string[] => line.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map((cell) => cell.trim())

/** How deep each item is, whatever the number of spaces used for each step. */
function depths(indents: number[]): number[] {
  const open: number[] = []
  return indents.map((indent) => {
    while (open.length > 0 && open.at(-1)! > indent) open.pop()
    if (open.at(-1) !== indent) open.push(indent)
    return open.length - 1
  })
}

export function splitBlocks(body: string): Block[] {
  return spans(body).map(({ start, end, type }) => {
    const source = body.slice(start, end)
    const lines = source.split('\n')
    if (type === 'heading') return { type, source, level: heading.exec(source)![1]!.length, content: [source.replace(heading, '')] }
    if (type === 'list') {
      const marks = lines.map((line) => bullet.exec(line)!)
      return {
        type, source, content: lines.map((line) => line.replace(bullet, '')), items: depths(marks.map((m) => m[1]!.replaceAll('\t', '  ').length))
          .map((depth, i) => ({ depth, numbered: /\d/.test(marks[i]![2]!) })),
      }
    }
    if (type === 'table') {
      const rows = lines.filter((line) => !/^\|[\s|:-]*$/.test(line) || !line.includes('-')).map(cellsOf)
      return { type, source, rows, content: rows.flat() }
    }
    if (type === 'code') return { type, source, content: [lines.slice(1, fence.test(lines.at(-1)!) && lines.length > 1 ? -1 : undefined).join('\n')] }
    if (type === 'readAloud') {
      const text = lines.map((line) => line.replace(/^> ?/, '')).join('\n')
      return { type, source, content: text.split(/\n{2,}/).map((part) => part.replaceAll('\n', ' ')) }
    }
    return { type, source, content: [lines.join(' ')] }
  })
}

/** The same text with one block changed, or removed when it is left empty. Nothing else moves. */
export function replaceBlock(body: string, index: number, source: string): string {
  const blocks = spans(body)
  const at = blocks[index]
  const text = source.trim()
  if (!at) return [body.trimEnd(), text].filter(Boolean).join('\n\n')
  if (text) return body.slice(0, at.start) + text + body.slice(at.end)
  if (index === 0) return body.slice(blocks[1]?.start ?? body.length)
  return body.slice(0, blocks[index - 1]!.end) + body.slice(at.end)
}

/** `among`: everybody the name fits, when it is not only one. */
export type NameFinder = (text: string) => { start: number; end: number; id: Id; kind: 'npc' | 'page'; among?: Id[] }[]

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Finds the names of NPCs, with their aliases, and of places in plain text, ignoring accents and case. An NPC wins over a place of the same name. */
export function createNameFinder(npcs: Campaign['npcs'], pages: Campaign['pages'] = {}): NameFinder {
  const names = [
    ...Object.values(pages).filter((p) => p.kind === 'place').map((p) => ({ id: p.id, kind: 'page' as const, name: fold(p.title) })),
    ...Object.values(npcs).flatMap((n) => [n.name, ...n.aliases].map((name) => ({ id: n.id, kind: 'npc' as const, name: fold(name) }))),
  ]
    .filter((n) => n.name.length > 2)
    .sort((a, b) => b.name.length - a.name.length)
  if (names.length === 0) return () => []
  const ids = new Map<string, { kind: 'npc' | 'page'; ids: Id[] }>()
  for (const { name, id, kind } of names) {
    const known = ids.get(name)
    if (!known || (kind === 'npc' && known.kind === 'page')) ids.set(name, { kind, ids: [id] })
    else if (kind === known.kind && kind === 'npc' && !known.ids.includes(id)) known.ids.push(id)
  }
  const pattern = new RegExp(names.map((n) => escape(n.name)).join('|'), 'g')
  return (text) => {
    const folded = foldWithMap(text)
    const found: ReturnType<NameFinder> = []
    for (const m of folded.text.matchAll(pattern)) {
      const end = m.index + m[0].length
      if (isWordChar(folded.text[m.index - 1]) || isWordChar(folded.text[end])) continue
      const { ids: fits, kind } = ids.get(m[0])!
      const name = { start: folded.map[m.index]!, end: folded.map[end]!, id: fits[0]!, kind, among: fits.length > 1 ? fits : undefined }
      const last = found.at(-1)
      // "el abad" followed by "Eiríkr" is one mention, not two, and is whoever goes by both.
      const both = last?.kind === kind && text.slice(last.end, name.start).trim() === '' ? (last.among ?? [last.id]).filter((id) => fits.includes(id)) : []
      if (last && both[0]) Object.assign(last, { end: name.end, id: both[0], among: both.length > 1 ? both : undefined })
      else found.push(name)
    }
    return found
  }
}

const MARKUP = /\\([\\`*_[\]()#+\-.!|>])|\*\*\*((?:\\.|[^\\])+?)\*\*\*|\*\*((?:\\.|[^\\])+?)\*\*|\*((?:\\.|[^\\])+?)\*|\[([^\]]+)\]\((\w+):([^)\s]+)\)/g
const isLinkKind = (kind: string): kind is LinkKind => (LINK_KINDS as readonly string[]).includes(kind)

/** Without a name finder, parse typography and optionally explicit links, but not checks or automatic links. */
export function parseInline(source: string, findNames?: NameFinder, options?: { links: boolean }, at = 0): Inline[] {
  const out: Inline[] = []
  let last = 0
  for (const m of source.matchAll(MARKUP)) {
    const [whole, escaped, both, strong, em, label, kind, id] = m
    let node: Inline
    if (escaped) node = { type: 'text', text: escaped }
    else if (both) node = { type: 'strong', children: [{ type: 'em', children: parseInline(both, findNames, options, at + m.index + 3) }] }
    else if (strong) node = { type: 'strong', children: parseInline(strong, findNames, options, at + m.index + 2) }
    else if (em) node = { type: 'em', children: parseInline(em, findNames, options, at + m.index + 1) }
    else if (!(options?.links ?? Boolean(findNames))) continue
    else if (kind && isLinkKind(kind)) node = { type: 'link', kind, id: id!, label: label! }
    else if (kind === 'https' || kind === 'http') node = { type: 'web', url: `${kind}:${id}`, label: label! }
    else continue
    out.push(...parsePlain(source.slice(last, m.index), findNames, at + last), node)
    last = m.index + whole.length
  }
  out.push(...parsePlain(source.slice(last), findNames, at + last))
  return out
}

/** The same text with one mention written as a link to somebody. `content` is the piece of a block that it is in. */
export function settleName(body: string, content: string, { at }: Unsure, label: string, npc: Id): string {
  // A piece of a block is the source itself, except for its line breaks and the marks of what is read aloud.
  const loose = (text: string) => escape(text).replace(/\s/g, '(?:[ \\t]|\\n(?:> ?)?)')
  const found = new RegExp(`(${loose(content.slice(0, at))})(${loose(label)})(?=${loose(content.slice(at + label.length))})`).exec(body)
  if (!found) return body
  const start = found.index + found[1]!.length
  return `${body.slice(0, start)}[${found[2]}](npc:${npc})${body.slice(start + found[2]!.length)}`
}

function parsePlain(text: string, findNames?: NameFinder, at = 0): Inline[] {
  if (!findNames) return text ? [{ type: 'text', text }] : []
  const checks = findChecks(text).map(({ start, end, check }) => ({
    start, end, node: { type: 'check', check, label: text.slice(start, end) } as Inline,
  }))
  const names = findNames(text)
    .filter((n) => !checks.some((c) => n.start < c.end && c.start < n.end))
    .map(({ start, end, id, kind, among }) => ({
      start, end, node: { type: 'link', kind, id, label: text.slice(start, end), unsure: among && { among, at: at + start } } as Inline,
    }))
  const out: Inline[] = []
  let last = 0
  for (const { start, end, node } of [...checks, ...names].sort((a, b) => a.start - b.start)) {
    if (start > last) out.push({ type: 'text', text: text.slice(last, start) })
    out.push(node)
    last = end
  }
  if (last < text.length) out.push({ type: 'text', text: text.slice(last) })
  return out
}

/** Everything a page links to, names in the text included. A name that fits several counts for all of them. */
export function linksFrom(body: string, findNames: NameFinder): { kind: LinkKind; id: Id }[] {
  const walk = (nodes: Inline[]): { kind: LinkKind; id: Id }[] =>
    nodes.flatMap((n) => (n.type === 'link' ? (n.unsure?.among ?? [n.id]).map((id) => ({ kind: n.kind, id })) : 'children' in n ? walk(n.children) : []))
  return splitBlocks(body).flatMap((b) => b.content.flatMap((c) => walk(parseInline(c, findNames))))
}
