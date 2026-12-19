import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { parseInline, splitBlocks, type Inline } from '../../core/markdown'
import type { Id } from '../../core/model'
import { DEFAULT_FONT, sidesOf, type CardSheet, type Print, type PrintItem, type PrintJob, type Side } from '../../core/print'
import { TextList } from './TextList'
import { TextTable } from './TextTable'

/** `parchment` is also asked for here. */
export type ImageUrl = (image: Id, mono: boolean) => string

const mm = (n: number) => `${n}mm`

/** The app's own fonts go by another name in its styles. */
const FAMILIES: Readonly<Record<string, string>> = { [DEFAULT_FONT]: 'Alegreya Variable' }

// --- Text -----------------------------------------------------------------------------------------

const Words = ({ source }: { source: string }) => {
  const render = (nodes: Inline[]): ReactNode =>
    nodes.map((node, i) => {
      switch (node.type) {
        case 'text':
          return node.text
        case 'strong':
          return <strong key={i}>{render(node.children)}</strong>
        case 'em':
          return <em key={i}>{render(node.children)}</em>
        default:
          return node.label
      }
    })
  return render(parseInline(source, undefined, { links: true }))
}

function Text({ body, mono, imageUrl }: { body: string; mono: boolean; imageUrl: ImageUrl }) {
  const rich = (source: string) => <Words source={source} />
  return splitBlocks(body).map((block, i) => {
    switch (block.type) {
      case 'heading': {
        const Heading = (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const)[(block.level ?? 2) - 1] ?? 'h2'
        return <Heading key={i}>{rich(block.content[0]!)}</Heading>
      }
      case 'list':
        return <TextList key={i} block={block} rich={rich} />
      case 'readAloud':
        return <blockquote key={i}>{block.content.map((p, n) => <p key={n}>{rich(p)}</p>)}</blockquote>
      case 'table':
        return <TextTable key={i} rows={block.rows ?? []} renderCell={rich} />
      case 'code':
        return <pre key={i}>{block.content[0]}</pre>
      case 'paragraph': {
        const image = /^\[([^\]]+)\]\(image:([^)\s]+)\)$/.exec(block.source)
        return image ? <img key={i} src={imageUrl(image[2]!, mono)} alt={image[1]!} /> : <p key={i}>{rich(block.content[0]!)}</p>
      }
    }
  })
}

/** Measures now, and again whenever a font or an image arrives. */
function useMeasure(box: RefObject<HTMLElement | null>, measure: (el: HTMLElement) => void, deps: unknown[]): void {
  useLayoutEffect(() => {
    const el = box.current!
    const again = () => measure(el)
    again()
    void document.fonts.ready.then(again)
    document.fonts.addEventListener('loadingdone', again)
    el.addEventListener('load', again, true)
    return () => {
      document.fonts.removeEventListener('loadingdone', again)
      el.removeEventListener('load', again, true)
    }
  }, deps)
}

// --- Pages ----------------------------------------------------------------------------------------

/** One side of paper, as large as it is in reality. What is around decides at which scale it is seen. */
function Paper({ print, imageUrl, children, overflow }: { print: Print; imageUrl: ImageUrl; children: ReactNode; overflow?: boolean }) {
  const { type, width, height, bleedWidth, background, font, mono } = print
  const style = {
    '--width': mm(width + 2 * bleedWidth), '--height': mm(height + 2 * bleedWidth), '--bleed': mm(bleedWidth),
    fontFamily: `${JSON.stringify(FAMILIES[font] ?? font)}, "Alegreya Variable", serif`,
  } as CSSProperties
  return (
    <div className="paper" data-type={type} data-mono={mono} data-overflow={overflow} style={style}>
      <div className="paper-page">
        {background !== 'none' && <img className="paper-background" src={imageUrl(background, mono)} alt="" />}
        {children}
      </div>
      {bleedWidth > 0 && <div className="paper-trim" />}
    </div>
  )
}

const Filling = ({ image, print, imageUrl }: { image: Id; print: Print; imageUrl: ImageUrl }) => (
  <img className="paper-image" data-bleed={print.bleed} src={imageUrl(image, print.mono)} alt="" />
)

const marginOf = ({ type, width, height, bleedWidth }: Print): number =>
  bleedWidth + Math.min(width, height) * (type === 'card' ? 0.07 : type === 'poster' ? 0.09 : 0.12)

/** A text that goes on for as many pages as it needs. Each page is a window over the same row of columns. */
function Flow({ text, print, imageUrl }: { text: string; print: Print; imageUrl: ImageUrl }) {
  const columns = useRef<HTMLDivElement>(null)
  const [count, setCount] = useState(1)
  useMeasure(columns, (el) => setCount(Math.max(1, Math.round(el.scrollWidth / el.clientWidth))), [text, print])
  return Array.from({ length: count }, (_, i) => (
    <Paper key={i} print={print} imageUrl={imageUrl}>
      <div className="paper-box" style={{ inset: mm(marginOf(print)) }}>
        <div ref={i === 0 ? columns : undefined} className="paper-columns paper-text" style={{ fontSize: `${print.textSize}pt`, translate: `${-100 * i}%` }}>
          <Text body={text} mono={print.mono} imageUrl={imageUrl} />
        </div>
      </div>
    </Paper>
  ))
}

/** In points. Nobody reads anything smaller. */
const SMALLEST = 5

/** A text on a single side, as large as it can be there. */
function Fitted({ text, print, imageUrl }: { text: string; print: Print; imageUrl: ImageUrl }) {
  const box = useRef<HTMLDivElement>(null)
  const [overflow, setOverflow] = useState(false)
  useMeasure(box, (el) => {
    const inner = el.firstElementChild as HTMLElement
    const fits = (size: number) => {
      inner.style.fontSize = `${size}pt`
      return inner.scrollHeight <= el.clientHeight && inner.scrollWidth <= el.clientWidth
    }
    let [small, large] = [SMALLEST, Math.max(SMALLEST, Math.min(print.width, print.height) * (print.type === 'card' ? 0.16 : 0.3))]
    if (!fits(large)) {
      while (large - small > 0.1) {
        const middle = (small + large) / 2
        if (fits(middle)) small = middle
        else large = middle
      }
      setOverflow(!fits(small))
    } else setOverflow(false)
  }, [text, print])
  return (
    <Paper print={print} imageUrl={imageUrl} overflow={overflow}>
      <div ref={box} className="paper-box paper-fitted" style={{ inset: mm(marginOf(print)) }}>
        <div className="paper-text"><Text body={text} mono={print.mono} imageUrl={imageUrl} /></div>
      </div>
    </Paper>
  )
}

function SideView({ side, print, imageUrl }: { side: Side; print: Print; imageUrl: ImageUrl }) {
  if ('image' in side) return <Paper print={print} imageUrl={imageUrl}><Filling image={side.image} print={print} imageUrl={imageUrl} /></Paper>
  const View = print.type === 'card' || print.type === 'poster' ? Fitted : Flow
  return <View text={side.text} print={print} imageUrl={imageUrl} />
}

/** Every side of a printable, in order. */
export const ItemPages = ({ item, imageUrl }: { item: PrintItem; imageUrl: ImageUrl }) =>
  sidesOf(item).map((side, i) => <SideView key={i} side={side} print={item.print} imageUrl={imageUrl} />)

// --- Sheets of cards ------------------------------------------------------------------------------

/** Two short lines at each end of every cut, off the cards. */
function CutMarks({ sheet, bleed }: { sheet: CardSheet; bleed: number }) {
  const { columns, rows, left, top, stepX, stepY } = sheet
  const cuts = (from: number, step: number, n: number) =>
    [...new Set(Array.from({ length: n }, (_, i) => [from + i * step + bleed, from + (i + 1) * step - bleed]).flat().map((at) => Math.round(at * 100) / 100))]
  const [right, bottom] = [left + columns * stepX, top + rows * stepY]
  return (
    <>
      {cuts(left, stepX, columns).flatMap((x) => [top - 6, bottom + 1].map((y) => <i key={`x${x}-${y}`} className="cut" data-down style={{ left: mm(x), top: mm(y) }} />))}
      {cuts(top, stepY, rows).flatMap((y) => [left - 6, right + 1].map((x) => <i key={`y${y}-${x}`} className="cut" style={{ left: mm(x), top: mm(y) }} />))}
    </>
  )
}

function CardSheets({ job, sheet, imageUrl }: { job: PrintJob; sheet: CardSheet; imageUrl: ImageUrl }) {
  const cards = job.items.flatMap((item) => Array<PrintItem>(item.print.copies).fill(item))
  const each = sheet.columns * sheet.rows
  const { twoSided, bleedWidth } = job.items[0]!.print
  const face = (first: number, back: boolean) => (
    <div key={`${first}-${back}`} className="card-sheet" style={{ width: mm(sheet.width), height: mm(sheet.height) }}>
      {cards.slice(first, first + each).map((item, i) => {
        const column = i % sheet.columns
        const side = sidesOf(item)[back ? 1 : 0] ?? { text: '' }
        return (
          <div
            key={i} className="card-place"
            style={{ left: mm(sheet.left + (back ? sheet.columns - 1 - column : column) * sheet.stepX), top: mm(sheet.top + Math.floor(i / sheet.columns) * sheet.stepY) }}
          >
            <SideView side={side} print={item.print} imageUrl={imageUrl} />
          </div>
        )
      })}
      <CutMarks sheet={sheet} bleed={bleedWidth} />
    </div>
  )
  return Array.from({ length: Math.ceil(cards.length / each) }, (_, n) => [face(n * each, false), ...(twoSided ? [face(n * each, true)] : [])])
}

/** Everything that goes into one PDF. */
export const JobPages = ({ job, imageUrl }: { job: PrintJob; imageUrl: ImageUrl }) =>
  job.cards ? <CardSheets job={job} sheet={job.cards} imageUrl={imageUrl} /> : job.items.map((item) => <ItemPages key={item.id} item={item} imageUrl={imageUrl} />)
