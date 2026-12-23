import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { Check } from '../../../wod_system/src/dice'
import { replaceBlock, splitBlocks } from '../../core/markdown'
import type { Id, Page } from '../../core/model'
import { es } from '../../ui/strings'
import { notesKey, useApp } from './app'
import { FindBar, useFind } from './Find'
import { Icon } from './Icon'
import { Odds } from './Odds'
import { BlockView, type TextHandlers } from './Text'
import { Writer } from './Writer'

export function Reader() {
  const { state, visit, mode, editing, leaf, notes: wantsNotes } = useApp()
  const page = state.campaign.pages[visit.page]
  /** Coming back from writing, the text stays where it was. */
  const written = useRef(false)
  const { finding, close } = useFind()
  if (!page) return <p className="leaf hint nothing">{es.reading.empty}</p>
  const notes = mode === 'plan' && wantsNotes && page.kind === 'session'
  const writing = mode === 'plan' && editing === (notes ? notesKey(page.id) : page.id)
  const key = `${notes ? 'notes' : 'page'}-${page.id}`
  return (
    <div className="leaf" ref={leaf}>
      {finding && <FindBar leaf={leaf} onClose={close} />}
      {writing
        ? <Writer key={key} page={page} notes={notes} finding={finding} onOpen={() => (written.current = true)} />
        : <PageView key={key} page={page} notes={notes} written={written} />}
    </div>
  )
}

/** A text, or the notes of a session while planning. */
function PageView({ page, notes, written }: { page: Page; notes: boolean; written: RefObject<boolean> }) {
  const article = useRef<HTMLElement>(null)
  const { state, mode, visit, leaf, open, dispatch, say, edit, look, readNotes } = useApp()
  const [asked, setAsked] = useState<{ check: Check; line: DOMRect } | null>(null)
  /** The text is held as it was when the editor opened, so that a file that changes meanwhile does not move it. */
  const [editing, setEditing] = useState<{ index: number; body: string } | null>(null)
  const body = notes ? (page.notes ?? '') : page.body
  const blocks = splitBlocks(editing?.body ?? body)
  const write = (to: string, from: string) => dispatch({ type: 'page/edit', page: page.id, body: to, from, ...(notes && { notes: true as const }) })
  const editAll = () => edit(notes ? notesKey(page.id) : page.id)

  // Return to the exact place, and point at the link that was followed.
  useLayoutEffect(() => {
    setAsked(null)
    setEditing(null)
    const el = article.current!.closest('.leaf')!
    if (written.current) return void (written.current = false)
    el.scrollTop = notes ? 0 : visit.scroll
    const link = visit.link === null ? undefined : el.querySelectorAll('.to-page')[visit.link]
    if (!link) return
    link.classList.add('came-from')
    const timer = window.setTimeout(() => link.classList.remove('came-from'), 2400)
    return () => window.clearTimeout(timer)
  }, [visit])

  useEffect(() => {
    if (!asked) return
    const close = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      setAsked(null)
    }
    window.addEventListener('keydown', close, true)
    return () => window.removeEventListener('keydown', close, true)
  }, [asked])

  const follow = (id: Id, link?: HTMLElement) => {
    const links = [...leaf.current!.querySelectorAll('.to-page')]
    open(id, link ? links.indexOf(link) : undefined)
  }
  const handlers: TextHandlers = {
    onPage: follow,
    onChange: (change) => write(change(body), body),
    onCheck: (check, at) => setAsked(asked?.check === check ? null : { check, line: at.getBoundingClientRect() }),
  }
  const save = (index: number, source: string) => {
    setEditing(null)
    const from = editing!.body
    if (source.trim() === (blocks[index]?.source.trim() ?? '')) return
    write(replaceBlock(from, index, source), from)
  }
  const play = () => {
    dispatch({ type: 'session/play', page: page.id })
    say(es.reading.played(page.number!))
  }

  return (
      <article ref={article} data-kind={page.kind}>
        <header>
          {page.kind === 'session' && <span className="over">{es.session(page.number!)}</span>}
          <div className="heading-line">
            <h1>{page.title}</h1>
            {mode === 'plan' && page.kind === 'printable' && (
              <button className="quiet" onClick={() => look({ type: 'print', id: page.id })}>
                <Icon name="print" />
                {es.print.open}
              </button>
            )}
            {mode === 'plan' && (
              <button className="quiet" data-edit title="E" onClick={editAll}>
                <Icon name="pen" />
                {es.reading.edit}
              </button>
            )}
          </div>
          {mode === 'plan' && page.kind === 'session' && (
            <div className="segmented notes-switch" role="group" title="Ctrl N">
              <button aria-pressed={!notes} onClick={() => readNotes(false)}>{es.notes.script}</button>
              <button aria-pressed={notes} onClick={() => readNotes(true)}>{es.notes.title}</button>
            </div>
          )}
          {!notes && page.kind === 'session' && page.id !== state.campaign.currentSession && (
            <button className="quiet play-session" onClick={play}>
              <Icon name="play" />
              {es.reading.play}
            </button>
          )}
        </header>

        {blocks.map((block, i) =>
          editing?.index === i ? (
            <BlockEditor key={`edit-${i}`} source={block.source} onDone={(source) => save(i, source)} />
          ) : (
            <section key={i} className="block">
              {mode === 'session' && <button className="edit" title={es.reading.edit} aria-label={es.reading.edit} tabIndex={-1} onClick={() => setEditing({ index: i, body })}>
                <Icon name="pen" />
              </button>}
              <BlockView block={block} handlers={handlers} />
            </section>
          ),
        )}

        {blocks.length === 0 &&
          (editing ? (
            <BlockEditor source="" onDone={(source) => save(0, source)} />
          ) : (
            <button className="quiet" data-edit onClick={() => (mode === 'plan' ? editAll() : setEditing({ index: 0, body }))}>
              <Icon name="pen" />
              {es.reading.write}
            </button>
          ))}

        {asked && (
          <OddsCard key={`${asked.line.top}-${asked.line.left}`} check={asked.check} line={asked.line} onClose={() => setAsked(null)} />
        )}
      </article>
  )
}

/** Sits under the check, or above it when it would fall off the screen. */
function OddsCard({ check, line, onClose }: { check: Check; line: DOMRect; onClose: () => void }) {
  const card = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState<number>()
  useLayoutEffect(() => {
    const el = card.current!
    const below = line.bottom + 6 + el.offsetHeight < window.innerHeight - 8
    const column = el.offsetParent!.getBoundingClientRect()
    setTop((below ? line.bottom + 6 : line.top - 6 - el.offsetHeight) - column.top)
  }, [line])
  // A click anywhere else closes it; on another check, that one opens instead.
  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!card.current?.contains(e.target as Node)) onClose()
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [onClose])
  return (
    <div className="odds-card" ref={card} style={top === undefined ? { top: 0, visibility: 'hidden' } : { top }}>
      <button className="quiet odds-close" title={es.close} aria-label={es.close} onClick={onClose}>
        <Icon name="close" />
      </button>
      <Odds check={check} />
    </div>
  )
}

function BlockEditor({ source, onDone }: { source: string; onDone: (source: string) => void }) {
  const area = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = area.current!
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [])
  return (
    <textarea
      ref={area}
      className="block-editor"
      defaultValue={source}
      spellCheck={false}
      onBlur={(e) => onDone(e.currentTarget.value)}
      onKeyDown={(e) => {
        // Leaving always keeps the text; undo brings the old one back.
        if (e.key === 'Escape' || (e.key === 'Enter' && e.ctrlKey)) {
          e.preventDefault()
          e.stopPropagation()
          e.currentTarget.blur()
        }
      }}
    />
  )
}
