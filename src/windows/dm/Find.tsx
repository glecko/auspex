import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { findText } from '../../core/text'
import { es } from '../../ui/strings'
import { Icon } from './Icon'

let wanted = false

/** Opens the search of the text, now or as soon as the text is shown. */
export function openFind(): void {
  wanted = true
  document.dispatchEvent(new Event('auspex:find'))
}

/** Whether the search is open. Asking for it again goes back to what was written in it. */
export function useFind(): { finding: boolean; close: () => void } {
  const [finding, setFinding] = useState(false)
  useEffect(() => {
    const open = () => {
      if (!wanted) return
      wanted = false
      setFinding(true)
      document.querySelector<HTMLInputElement>('.find input')?.select()
    }
    open()
    document.addEventListener('auspex:find', open)
    return () => document.removeEventListener('auspex:find', open)
  }, [])
  return { finding, close: () => setFinding(false) }
}

/** What can be searched: the title and the text, or the copy of what is being written that lies under it. */
const SEARCHED = '.heading-line h1, .block, .linked-shadow'
/** Words of two of these are never next to each other. */
const APART = 'p, li, td, th, pre, h1, h2, h3, h4, h5, h6, figcaption, button, .linked-shadow'

function rangesOf(leaf: HTMLElement, query: string): Range[] {
  const runs: { inside: Element | null; nodes: Text[] }[] = []
  for (const root of leaf.querySelectorAll(SEARCHED)) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const node = walker.currentNode as Text
      const inside = node.parentElement!.closest(APART)
      const last = runs.at(-1)
      if (last && last.inside === inside) last.nodes.push(node)
      else runs.push({ inside, nodes: [node] })
    }
  }
  return runs.flatMap(({ nodes }) => {
    const place = (at: number, end: boolean): [Text, number] => {
      let rest = at
      for (const node of nodes) {
        if (end ? rest <= node.length : rest < node.length) return [node, rest]
        rest -= node.length
      }
      throw new RangeError(`${at}`)
    }
    return findText(nodes.map((n) => n.data).join(''), query).map(([from, to]) => {
      const range = new Range()
      range.setStart(...place(from, false))
      range.setEnd(...place(to, true))
      return range
    })
  })
}

/** Finds words in the text being read or written, which stays where it was found. */
export function FindBar({ leaf, onClose }: { leaf: RefObject<HTMLDivElement | null>; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<Range[]>([])
  const [at, setAt] = useState(0)
  /** The search starts from here, however far the first letters led. */
  const from = useRef(0)

  useLayoutEffect(() => {
    from.current = leaf.current!.scrollTop
    input.current!.focus()
  }, [])

  // What is written, and what changes meanwhile, is searched again.
  useEffect(() => {
    const el = leaf.current!
    const search = () => setFound(rangesOf(el, query))
    search()
    const observer = new MutationObserver((changes) => {
      if (changes.some(({ target }) => !(target instanceof Element ? target : target.parentElement)?.closest('.find'))) search()
    })
    observer.observe(el, { childList: true, characterData: true, subtree: true })
    return () => observer.disconnect()
  }, [query])

  const now = Math.min(at, found.length - 1)
  useEffect(() => {
    CSS.highlights.set('found', new Highlight(...found))
    if (found[now]) CSS.highlights.set('found-now', Object.assign(new Highlight(found[now]), { priority: 1 }))
    else CSS.highlights.delete('found-now')
  }, [found, now])
  useEffect(() => () => {
    CSS.highlights.delete('found')
    CSS.highlights.delete('found-now')
  }, [])

  const show = (range: Range | undefined) => {
    const el = leaf.current!
    if (!range) return
    const { top, bottom } = range.getBoundingClientRect()
    const box = el.getBoundingClientRect()
    if (top < box.top + 60 || bottom > box.bottom - 60) el.scrollTop += top - box.top - box.height / 3
  }
  const write = (text: string) => {
    setQuery(text)
    const el = leaf.current!
    const ranges = rangesOf(el, text)
    const start = el.getBoundingClientRect().top - el.scrollTop + from.current
    const first = Math.max(0, ranges.findIndex((r) => r.getBoundingClientRect().bottom > start))
    setAt(first)
    show(ranges[first])
  }
  const move = (step: 1 | -1) => {
    if (found.length === 0) return
    const next = (now + step + found.length) % found.length
    setAt(next)
    show(found[next])
    from.current = leaf.current!.scrollTop
  }
  const close = () => {
    const range = found[now]
    const area = leaf.current!.querySelector<HTMLTextAreaElement>('.writer .linked-text textarea')
    onClose()
    // Whoever is writing goes on from what was found.
    if (!area) return
    area.focus({ preventScroll: true })
    if (range) area.setSelectionRange(range.startOffset, range.endOffset)
  }
  const closeNow = useRef(close)
  closeNow.current = close
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const elsewhere = e.target instanceof HTMLElement && e.target !== input.current && e.target.matches('input, textarea')
      if (e.key !== 'Escape' || elsewhere) return
      e.preventDefault()
      e.stopImmediatePropagation()
      closeNow.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  return (
    <div className="find" role="search">
      <div>
        <Icon name="search" />
        <input
          ref={input} value={query} placeholder={es.find.placeholder} aria-label={es.find.placeholder} spellCheck={false}
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            const step = e.key === 'Enter' ? (e.shiftKey ? -1 : 1) : e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : undefined
            if (!step) return
            e.preventDefault()
            move(step)
          }}
        />
        <small role="status">{query.trim() && es.find.count(now + 1, found.length)}</small>
        <button className="quiet" disabled={found.length === 0} title={`${es.find.previous} (Mayús ↵)`} aria-label={es.find.previous} onClick={() => move(-1)}><Icon name="up" /></button>
        <button className="quiet" disabled={found.length === 0} title={`${es.find.next} (↵)`} aria-label={es.find.next} onClick={() => move(1)}><Icon name="down" /></button>
        <button className="quiet" title={`${es.close} (Esc)`} aria-label={es.close} onClick={close}><Icon name="close" /></button>
      </div>
    </div>
  )
}
