import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { Id, Page } from '../../core/model'
import { allEntries, type Entry } from '../../core/search'
import { fuzzyScore } from '../../core/text'
import { es } from '../../ui/strings'
import { useApp } from './app'
import { TextField, dropFiles, useAddMedia } from './Fields'

/** A pause this long keeps what is written. */
const PAUSE = 300

/**
 * The text as it is kept, filling the leaf. It is saved while writing.
 * The main process compares every version with the one it was written over, so a change made outside is never lost.
 */
export function Writer({ page, onOpen }: { page: Page; onOpen: () => void }) {
  const { state, snapshot, dispatch, edit } = useApp()
  const addMedia = useAddMedia()
  const [draft, setDraft] = useState(page.body)
  const [caret, setCaret] = useState<number | null>(null)
  const [choice, setChoice] = useState(0)
  const area = useRef<HTMLTextAreaElement>(null)
  const list = useRef<HTMLUListElement>(null)
  /** What was sent and has not come back yet, after the last one that did. */
  const sent = useRef([page.body])
  const pending = useRef<{ text: string; timer: number } | null>(null)

  const flush = () => {
    if (!pending.current) return
    const { text, timer } = pending.current
    window.clearTimeout(timer)
    pending.current = null
    dispatch({ type: 'page/edit', page: page.id, body: text, from: sent.current.at(-1), typing: true })
    sent.current.push(text)
  }
  const flushNow = useRef(flush)
  flushNow.current = flush
  useEffect(() => () => flushNow.current(), [])

  const write = (text: string) => {
    setDraft(text)
    if (pending.current) window.clearTimeout(pending.current.timer)
    pending.current = { text, timer: window.setTimeout(() => flushNow.current(), PAUSE) }
  }

  const conflicts = snapshot.files.conflicts.length
  useEffect(() => {
    const at = sent.current.indexOf(page.body)
    if (at >= 0) sent.current.splice(0, at)
    else if (!pending.current && conflicts === 0) {
      // Undone, or changed on disk while nothing was being written.
      sent.current = [page.body]
      setDraft(page.body)
    }
  }, [page.body, conflicts])

  useLayoutEffect(() => {
    onOpen()
    const el = area.current!
    el.focus({ preventScroll: true })
    // Opening the text must not lose the place where it was being read.
    const top = Math.max(0, el.closest('.leaf')!.scrollTop - el.offsetTop)
    const line = Math.round((top / Math.max(1, el.scrollHeight)) * page.body.length)
    const start = line === 0 ? 0 : page.body.lastIndexOf('\n', line) + 1
    el.setSelectionRange(start, start)
  }, [])

  const insert = (text: string, start: number, end: number) => {
    const el = area.current!
    el.focus()
    el.setSelectionRange(start, end)
    // Through the browser, so that Ctrl+Z inside the text also takes it back.
    document.execCommand('insertText', false, text)
  }

  // --- Links: after a [ come the names of everything there is ---
  const match = caret === null ? null : /\[([^\[\]\n]{0,40})$/.exec(draft.slice(0, caret))
  const query = match?.[1] ?? ''
  const suggestions = match
    ? allEntries(state).filter((e) => e.kind !== 'player')
      .map((entry) => ({ entry, score: query.trim() ? fuzzyScore(query, entry.title) : 1 }))
      .filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).slice(0, 8).map(({ entry }) => entry)
    : []
  const at = Math.min(choice, suggestions.length - 1)
  useLayoutEffect(() => {
    if (suggestions.length > 0) list.current?.showPopover()
    else list.current?.hidePopover()
  }, [suggestions.length > 0])
  const choose = (entry: Entry) => {
    const kind = entry.kind in es.input.index ? 'page' : entry.kind
    insert(link(entry.title, kind, entry.id), match!.index, caret!)
    setCaret(null)
  }
  const drop = async (files: File[]) => {
    const { selectionStart, selectionEnd } = area.current!
    const { media } = state.campaign
    const links: string[] = []
    for (const file of files) {
      const [id] = await addMedia([file])
      if (id) links.push(link(media[id]?.title ?? file.name.replace(/\.[^.]+$/, ''), file.type.startsWith('audio/') ? 'song' : 'image', id))
    }
    if (links.length > 0) insert(links.join('\n\n'), selectionStart, selectionEnd)
  }

  return (
    <div className="writer">
      <div className="heading-line">
        <TextField
          heading required label={es.plan.title} value={page.title}
          onChange={(title) => dispatch({ type: 'page/change', page: page.id, patch: { title }, typing: true })}
        />
        <button className="primary" data-mark onClick={() => edit(null)}>{es.edit.done}</button>
      </div>
      <div className="writer-text">
        {/* The same text underneath, unseen: it tells where the caret is. */}
        <div className="writer-shadow" aria-hidden>
          {match && <>{draft.slice(0, match.index)}<span style={{ anchorName: '--caret' } as CSSProperties}>[</span></>}
        </div>
        <textarea
          ref={area} spellCheck={false} aria-label={es.reading.markdown} placeholder={es.edit.writeHere} value={draft}
          onChange={(e) => {
            write(e.target.value)
            setCaret(e.target.selectionStart)
            setChoice(0)
          }}
          onSelect={(e) => {
            const { selectionStart, selectionEnd } = e.currentTarget
            if (caret !== null && (selectionStart !== selectionEnd || selectionStart !== caret)) setCaret(null)
          }}
          onBlur={() => {
            flush()
            setCaret(null)
          }}
          onKeyDown={(e) => {
            const move = { ArrowDown: 1, ArrowUp: -1 }[e.key]
            if (e.key === 'Enter' && e.ctrlKey) edit(null)
            else if (suggestions.length > 0 && move) setChoice((at + move + suggestions.length) % suggestions.length)
            else if (suggestions.length > 0 && (e.key === 'Enter' || e.key === 'Tab')) choose(suggestions[at]!)
            else if (e.key === 'Escape') suggestions.length > 0 ? setCaret(null) : edit(null)
            else return
            e.preventDefault()
            e.stopPropagation()
          }}
          onPaste={(e) => {
            const files = [...e.clipboardData.files]
            if (files.length === 0) return
            e.preventDefault()
            void drop(files)
          }}
          {...dropFiles((files) => void drop(files))}
        />
      </div>
      <ul className="combo-list writer-links" popover="manual" ref={list} role="listbox" aria-label={es.reading.links}>
        {suggestions.map((entry, i) => (
          <li
            key={`${entry.kind}:${entry.id}`} role="option" aria-selected={i === at} onPointerMove={() => i !== at && setChoice(i)}
            onPointerDown={(e) => {
              e.preventDefault()
              choose(entry)
            }}
          >
            {entry.title}
            <small>{es.kinds[entry.kind]}</small>
          </li>
        ))}
      </ul>
      <footer>
        <p className="hint">{es.edit.writerHint}</p>
      </footer>
    </div>
  )
}

const link = (label: string, kind: string, id: Id) => `[${label.replace(/[\[\]\n]/g, ' ')}](${kind}:${id})`
