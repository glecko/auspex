import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { youtubeOf } from '../../core/media'
import type { Id } from '../../core/model'
import { allEntries, type Entry } from '../../core/search'
import { fuzzyScore } from '../../core/text'
import { es } from '../../ui/strings'
import { useApp } from './app'
import { MEDIA_FILES, dropFiles, useAddMedia, useFileChooser } from './Fields'
import { Icon } from './Icon'

/** A pause this long keeps what is written. */
const PAUSE = 300

interface LinkedTextProps {
  label: string
  placeholder: string
  /** The text as it is kept. */
  value: string
  /** Keeps what is written, and says over what it was written. */
  onWrite: (text: string, from: string) => void
  /** What an image or a song that is added here belongs to. */
  tag: string
  /** With Escape. Otherwise it only leaves the field. */
  onLeave?: () => void
  /** While something is searched in it, the copy underneath has all of the text and shows what was found. */
  mirrored?: boolean
  area?: RefObject<HTMLTextAreaElement | null>
}

/** A text in Markdown, saved while writing, where links are found by name and images and songs are added in place. */
export function LinkedText({ label, placeholder, value: kept, onWrite, tag, onLeave, mirrored = false, area: given }: LinkedTextProps) {
  const { state, snapshot, dispatch, edit, create } = useApp()
  const addMedia = useAddMedia()
  const [draft, setDraft] = useState(kept)
  const [caret, setCaret] = useState<number | null>(null)
  const [choice, setChoice] = useState<number | null>(null)
  const self = useRef<HTMLTextAreaElement>(null)
  const area = given ?? self
  const list = useRef<HTMLUListElement>(null)
  /** What was sent and has not come back yet, after the last one that did. */
  const sent = useRef([kept])
  const pending = useRef<{ text: string; timer: number } | null>(null)

  const flush = () => {
    if (!pending.current) return
    const { timer } = pending.current
    // The files do not keep the empty lines at the end either.
    const text = pending.current.text.trimEnd()
    const from = sent.current.at(-1)!
    window.clearTimeout(timer)
    pending.current = null
    if (text === from) return
    onWrite(text, from)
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
    const at = sent.current.indexOf(kept)
    if (at >= 0) sent.current.splice(0, at)
    else if (!pending.current && conflicts === 0) {
      // Undone, or changed on disk while nothing was being written.
      sent.current = [kept]
      setDraft(kept)
    }
  }, [kept, conflicts])

  const insert = (text: string, start: number, end: number) => {
    const el = area.current!
    el.focus()
    el.setSelectionRange(start, end)
    // Through the browser, so that Ctrl+Z inside the text also takes it back.
    document.execCommand('insertText', false, text)
  }

  // --- Links: after a [ come the names of everything there is ---
  const match = caret === null ? null : OPEN_LINK.exec(draft.slice(0, caret))
  const query = match?.[1] ?? ''
  const suggestions = match
    ? allEntries(state).filter((e) => e.kind !== 'player')
      .map((entry) => ({ entry, score: query.trim() ? fuzzyScore(query, entry.title) : 1 }))
      .filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).slice(0, 8).map(({ entry }) => entry)
    : []
  // Importing comes after them. It is never chosen by itself, so that Enter is still Enter when nothing has that name.
  const options = match ? suggestions.length + 1 : 0
  const at = Math.min(choice ?? (suggestions.length > 0 ? 0 : -1), options - 1)
  useLayoutEffect(() => {
    if (match) list.current?.showPopover()
    else list.current?.hidePopover()
  }, [match !== null])
  const choose = (entry: Entry) => {
    const kind = entry.kind in es.input.index ? 'page' : entry.kind
    insert(link(entry.title, kind, entry.id), match!.index, caret!)
    setCaret(null)
  }

  // --- What is added from here: files, and songs of YouTube ---
  /** Where a new link goes. An open [ is part of it, and what follows it, or what is selected, is its name. */
  const target = () => {
    const { value, selectionStart: start, selectionEnd: end } = area.current!
    const open = start === end ? OPEN_LINK.exec(value.slice(0, start)) : null
    return { start: open?.index ?? start, end, name: (open?.[1] ?? value.slice(start, end)).trim().replace(/\s+/g, ' ') }
  }
  const drop = async (files: File[], { start, end, name } = target()) => {
    const links: string[] = []
    const own = files.length === 1 && name ? name : undefined
    for (const file of files) {
      const [id] = await addMedia([file], own)
      if (!id) continue
      dispatch({ type: 'media/change', media: id, patch: { ...(own && { title: own }), tags: [tag] } })
      links.push(link(own ?? file.name.replace(/\.[^.]+$/, ''), file.type.startsWith('audio/') ? 'song' : 'image', id))
    }
    if (links.length > 0) insert(links.join('\n\n'), start, end)
  }
  const importing = useRef<ReturnType<typeof target>>(undefined)
  const files = useFileChooser(MEDIA_FILES, (chosen) => void drop(chosen, importing.current))
  const importHere = () => {
    importing.current = target()
    files.choose()
  }
  const pick = (index: number) => (suggestions[index] ? choose(suggestions[index]) : importHere())

  const addSong = async (url: string) => {
    const { value, selectionStart, selectionEnd } = area.current!
    const { id, title } = create.song(url, tag)
    // The address of a link that is being written by hand.
    if (value.slice(0, selectionStart).endsWith('](')) return insert(`song:${id}${value[selectionEnd] === ')' ? '' : ')'}`, selectionStart, selectionEnd)
    const { start, end, name } = target()
    const unnamed = link(es.kinds.song, 'song', id)
    insert(name ? link(name, 'song', id) : unnamed, start, end)
    if (name) return
    const found = await title
    if (found !== url) replace(unnamed, link(found, 'song', id))
  }
  /** Changes what was put in the text before, without moving whoever goes on writing. */
  const replace = (before: string, after: string) => {
    const el = area.current
    const from = el?.value.indexOf(before) ?? -1
    if (!el || from < 0) return
    const to = from + before.length
    if (document.activeElement !== el) return write(el.value.slice(0, from) + after + el.value.slice(to))
    const moved = (n: number) => (n <= from ? n : Math.max(n, to) + after.length - before.length)
    const [start, end] = [moved(el.selectionStart), moved(el.selectionEnd)]
    insert(after, from, to)
    el.setSelectionRange(start, end)
  }

  return (
    <div className="linked-text" data-mirrored={mirrored}>
      {/* The same text underneath, unseen: it tells where the caret is. */}
      <div className="linked-shadow" aria-hidden>
        {mirrored ? draft : match && <>{draft.slice(0, match.index)}<span style={{ anchorName: '--caret' } as CSSProperties}>[</span></>}
      </div>
      <textarea
        ref={area} spellCheck={false} aria-label={label} placeholder={placeholder} value={draft}
        onChange={(e) => {
          write(e.target.value)
          setCaret(e.target.selectionStart)
          setChoice(null)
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
          else if (match && move) setChoice(at < 0 ? 0 : (at + move + options) % options)
          else if (match && at >= 0 && (e.key === 'Enter' || e.key === 'Tab')) pick(at)
          else if (e.key === 'Escape') match ? setCaret(null) : onLeave ? onLeave() : e.currentTarget.blur()
          else return
          e.preventDefault()
          e.stopPropagation()
        }}
        onPaste={(e) => {
          const pasted = [...e.clipboardData.files]
          const text = e.clipboardData.getData('text/plain').trim()
          if (pasted.length > 0) void drop(pasted)
          else if (/^\S+$/.test(text) && youtubeOf(text)) void addSong(text)
          else return
          e.preventDefault()
        }}
        {...dropFiles((dropped) => void drop(dropped))}
      />
      {files.input}
      <ul className="combo-list linked-names" popover="manual" ref={list} role="listbox" aria-label={es.reading.links}>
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
        <li
          className="import-here" role="option" aria-selected={at === suggestions.length} onPointerMove={() => at !== suggestions.length && setChoice(suggestions.length)}
          onPointerDown={(e) => e.preventDefault()} onClick={importHere}
        >
          <Icon name="plus" />
          {es.edit.importHere}
        </li>
      </ul>
    </div>
  )
}

/** A [ that is still open, and what is written after it. */
const OPEN_LINK = /\[([^\[\]\n]{0,40})$/

const link = (label: string, kind: string, id: Id) => `[${label.replace(/[\[\]\n]/g, ' ')}](${kind}:${id})`
