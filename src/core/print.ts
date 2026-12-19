import { linksFrom, splitBlocks, type NameFinder } from './markdown'
import type { Campaign, Id, Page } from './model'

export const PRINT_TYPES = ['letter', 'poster', 'card', 'map', 'sheet'] as const
export type PrintType = (typeof PRINT_TYPES)[number]

/** In millimetres. Anything missing is what is usual for the type. */
export interface PrintSettings {
  type?: PrintType
  /** Name of a family, of the app or installed on the PC. */
  font?: string
  /** In points. Cards and posters take the largest that fits. */
  textSize?: number
  /** `none`, `parchment`, or the id of an image. */
  background?: string
  width?: number
  height?: number
  /** Black and white. */
  mono?: boolean
  twoSided?: boolean
  copies?: number
  /** What to ask the print shop for, in free text. */
  paper?: string
  /** The background goes past the edge, for whoever cuts it. */
  bleed?: boolean
  printed?: boolean
}

export interface Print extends Required<PrintSettings> {
  /** Millimetres on each side. */
  bleedWidth: number
}

export interface PrintItem {
  id: Id
  title: string
  body: string
  print: Print
}

export const BLEED = 3
export const DEFAULT_FONT = 'Alegreya'

const USUAL: Record<PrintType, Pick<Print, 'width' | 'height' | 'background'>> = {
  letter: { width: 148, height: 210, background: 'parchment' },
  poster: { width: 297, height: 420, background: 'parchment' },
  card: { width: 63, height: 88, background: 'parchment' },
  map: { width: 297, height: 420, background: 'none' },
  sheet: { width: 210, height: 297, background: 'none' },
}

/** Names of the sizes that a shop knows, upright. */
export const SIZES: Readonly<Record<string, readonly [number, number]>> = {
  A3: [297, 420], A4: [210, 297], A5: [148, 210], A6: [105, 148], '63 × 88': [63, 88], '70 × 120': [70, 120],
}

export const sizeName = (width: number, height: number): string | undefined =>
  Object.entries(SIZES).find(([, [w, h]]) => (w === width && h === height) || (w === height && h === width))?.[0]

const IMAGE = /^\[[^\]]+\]\(image:([^)\s]+)\)$/
const imageIn = (source: string): Id | undefined => IMAGE.exec(source.trim())?.[1]

const imagesOf = (body: string): Id[] => splitBlocks(body).flatMap((b) => imageIn(b.source) ?? [])

export function printOf({ print = {}, body }: Pick<Page, 'print' | 'body'>): Print {
  const type = print.type ?? (imagesOf(body).length > 0 ? 'sheet' : 'letter')
  const bleed = print.bleed ?? false
  return {
    font: DEFAULT_FONT, textSize: 12, ...USUAL[type], mono: false, twoSided: false, copies: 1, paper: '', printed: false,
    ...Object.fromEntries(Object.entries(print).filter(([, value]) => value !== undefined)), type, bleed, bleedWidth: bleed ? BLEED : 0,
  }
}

export const printItem = (page: Page): PrintItem => ({ id: page.id, title: page.title, body: page.body, print: printOf(page) })

/** What goes on one side: an image that fills it, or a text. */
export type Side = { image: Id } | { text: string }

/** A line of dashes goes on to the next side. A map or a sheet is its images, and whatever is written around them is for the DM. */
export function sidesOf({ body, print: { type, twoSided } }: Pick<PrintItem, 'body' | 'print'>): Side[] {
  const images = type === 'map' || type === 'sheet' ? imagesOf(body) : []
  if (images.length > 0) return images.map((image) => ({ image }))
  const parts: string[][] = [[]]
  for (const { source } of splitBlocks(body)) {
    if (/^-{3,}$/.test(source.trim())) parts.push([])
    else parts.at(-1)!.push(source)
  }
  const sides = parts.map((blocks): Side => {
    const image = blocks.length === 1 ? imageIn(blocks[0]!) : undefined
    return image ? { image } : { text: blocks.join('\n\n') }
  })
  return type === 'card' ? sides.slice(0, twoSided ? 2 : 1) : sides
}

/** Every image that a printable needs, its background included. */
export const printImages = (item: PrintItem): Id[] => [
  ...(item.print.background === 'none' || item.print.background === 'parchment' ? [] : [item.print.background]), ...imagesOf(item.body),
]

// --- Cards on a sheet -----------------------------------------------------------------------------

/** Room around the cards, where the cut marks go. */
const MARGIN = 10

export interface CardSheet {
  width: number
  height: number
  columns: number
  rows: number
  /** Of the first card, its bleed included. */
  left: number
  top: number
  /** From one card to the next. */
  stepX: number
  stepY: number
}

/** The smallest sheet they fit on. It stays upright, and centred, so that turning it over leaves each back behind its front. */
export function cardSheet({ width, height, bleedWidth }: Pick<Print, 'width' | 'height' | 'bleedWidth'>): CardSheet {
  const [stepX, stepY] = [width + 2 * bleedWidth, height + 2 * bleedWidth]
  const onto = (sheetWidth: number, sheetHeight: number): CardSheet => {
    const columns = Math.floor((sheetWidth - 2 * MARGIN) / stepX)
    const rows = Math.floor((sheetHeight - 2 * MARGIN) / stepY)
    return { width: sheetWidth, height: sheetHeight, columns, rows, left: (sheetWidth - columns * stepX) / 2, top: (sheetHeight - rows * stepY) / 2, stepX, stepY }
  }
  return [SIZES['A4']!, SIZES['A3']!].map(([w, h]) => onto(w, h)).find((s) => s.columns > 0 && s.rows > 0) ?? onto(stepX + 2 * MARGIN, stepY + 2 * MARGIN)
}

// --- What goes to the shop ------------------------------------------------------------------------

/** One PDF. Cards of the same kind share their sheets, with their copies already in them. */
export interface PrintJob {
  title: string
  items: PrintItem[]
  width: number
  height: number
  cards?: CardSheet
}

export function printJobs(items: readonly PrintItem[], cardsTitle: (size: string) => string): PrintJob[] {
  const jobs: PrintJob[] = []
  const packs = new Map<string, PrintJob>()
  for (const item of items) {
    const { type, width, height, bleedWidth, mono, twoSided, paper } = item.print
    if (type !== 'card') {
      jobs.push({ title: item.title, items: [item], width: width + 2 * bleedWidth, height: height + 2 * bleedWidth })
      continue
    }
    const key = JSON.stringify([width, height, bleedWidth, mono, twoSided, paper.trim().toLowerCase()])
    const pack = packs.get(key)
    if (pack) {
      pack.items.push(item)
      pack.title = cardsTitle(`${width} × ${height}`)
      continue
    }
    const cards = cardSheet(item.print)
    const job: PrintJob = { title: item.title, items: [item], width: cards.width, height: cards.height, cards }
    packs.set(key, job)
    jobs.push(job)
  }
  return jobs
}

/** The printables that a text links to, or that the texts it links to do. */
export function printablesFrom(start: Id, { pages }: Campaign, findNames: NameFinder): Set<Id> {
  const found = new Set<Id>()
  const visit = (id: Id, further: boolean) => {
    for (const link of linksFrom(pages[id]?.body ?? '', findNames)) {
      if (link.kind !== 'page') continue
      if (pages[link.id]?.kind === 'printable') found.add(link.id)
      else if (further) visit(link.id, false)
    }
  }
  visit(start, true)
  return found
}
