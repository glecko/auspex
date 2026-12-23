import { useLayoutEffect, useRef } from 'react'
import type { Page } from '../../core/model'
import { es } from '../../ui/strings'
import { useApp } from './app'
import { TextField } from './Fields'
import { LinkedText } from './LinkedText'

/**
 * The text as it is kept, filling the leaf. It is saved while writing.
 * The main process compares every version with the one it was written over, so a change made outside is never lost.
 */
export function Writer({ page, notes = false, finding, onOpen }: { page: Page; notes?: boolean; finding: boolean; onOpen: () => void }) {
  const { dispatch, edit } = useApp()
  const area = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    onOpen()
    const el = area.current!
    el.focus({ preventScroll: true })
    // Opening the text must not lose the place where it was being read.
    const top = Math.max(0, el.closest('.leaf')!.scrollTop - el.offsetTop)
    const text = el.value
    const line = Math.round((top / Math.max(1, el.scrollHeight)) * text.length)
    const start = line === 0 ? 0 : text.lastIndexOf('\n', line) + 1
    el.setSelectionRange(start, start)
  }, [])

  return (
    <div className="writer">
      <div className="heading-line">
        {notes ? <h1>{es.notes.title}<small>{page.title}</small></h1> : (
          <TextField
            heading required label={es.plan.title} value={page.title}
            onChange={(title) => dispatch({ type: 'page/change', page: page.id, patch: { title }, typing: true })}
          />
        )}
        <button className="primary" onClick={() => edit(null)}>{es.edit.done}</button>
      </div>
      <LinkedText
        label={notes ? es.notes.label : es.reading.markdown} placeholder={notes ? es.notes.placeholder : es.edit.writeHere}
        value={notes ? (page.notes ?? '') : page.body} area={area} onLeave={() => edit(null)} mirrored={finding}
        tag={page.kind === 'session' ? es.sessionTag(page.number!) : page.title}
        onWrite={(body, from) => dispatch({ type: 'page/edit', page: page.id, body, from, typing: true, ...(notes && { notes: true as const }) })}
      />
      <footer>
        <p className="hint">{es.edit.writerHint}</p>
      </footer>
    </div>
  )
}
