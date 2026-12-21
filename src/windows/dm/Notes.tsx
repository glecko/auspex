import { useEffect, useRef } from 'react'
import { es } from '../../ui/strings'
import { useApp } from './app'
import { LinkedText } from './LinkedText'

let wanted = false

/** Puts the caret at the end of the notes, now or as soon as they are shown. */
export function focusNotes(): void {
  wanted = true
  document.dispatchEvent(new Event('auspex:notes'))
}

/** What happens at the table, written as it happens, under whatever the scene shows. */
export function SessionNotes() {
  const { state, dispatch } = useApp()
  const area = useRef<HTMLTextAreaElement>(null)
  const page = state.campaign.pages[state.campaign.currentSession]

  useEffect(() => {
    const focus = () => {
      const el = area.current
      if (!wanted || !el) return
      wanted = false
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
      el.closest('.linked-text')!.scrollTop = el.scrollHeight
    }
    focus()
    document.addEventListener('auspex:notes', focus)
    return () => document.removeEventListener('auspex:notes', focus)
  }, [])

  if (page?.kind !== 'session') return null
  return (
    <section className="notes" aria-label={es.notes.label}>
      <header>
        <h2>{es.notes.title}</h2>
        <small>{es.session(page.number!)}</small>
      </header>
      <LinkedText
        key={page.id} area={area} label={es.notes.label} placeholder={es.notes.placeholder} value={page.notes ?? ''} tag={es.sessionTag(page.number!)}
        onWrite={(body, from) => dispatch({ type: 'page/edit', page: page.id, body, from, typing: true, notes: true })}
      />
    </section>
  )
}
