import { useEffect, useMemo, useRef, useState } from 'react'
import { PAGE_KINDS } from '../../core/model'
import { runInput, type Entry } from '../../core/search'
import { es } from '../../ui/strings'
import { useApp } from './app'
import { Icon, type IconName } from './Icon'
import { Odds } from './Odds'

const ICONS: Record<Entry['kind'], IconName | null> = {
  npc: null, player: null, image: null, song: 'note', fight: 'swords', session: 'scroll', module: 'scroll', place: 'scroll', reference: 'scroll', printable: 'scroll',
}

/** The one input: finds anything, gives odds and applies wounds, blood and XP. */
export function InputBox() {
  const app = useApp()
  const { state, thumbUrl } = app
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const focus = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.matches('input, textarea')
      if ((e.ctrlKey && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing)) {
        e.preventDefault()
        input.current?.focus()
        input.current?.select()
      }
    }
    window.addEventListener('keydown', focus)
    return () => window.removeEventListener('keydown', focus)
  }, [])

  const result = useMemo(() => (query.trim() ? runInput(query, state) : null), [query, state])
  const index = useMemo(() => {
    const pages = Object.values(state.campaign.pages)
    return PAGE_KINDS.map((kind) => ({
      kind,
      entries: pages
        .filter((p) => p.kind === kind)
        .sort((a, b) => (b.number ?? 0) - (a.number ?? 0))
        .map((p): Entry => ({ kind, id: p.id, title: p.title })),
    }))
  }, [state.campaign.pages])
  const entries = result?.entries ?? index.flatMap((g) => g.entries)
  const command = result?.command

  const close = () => {
    setOpen(false)
    setQuery('')
    setAt(0)
    input.current?.blur()
  }
  const choose = (entry: Entry, toTv: boolean) => {
    const { kind, id } = entry
    if (kind === 'image' && toTv) app.dispatch({ type: 'tv/show', image: id })
    else if (kind === 'npc' && toTv) {
      const portrait = state.campaign.npcs[id]?.portrait
      if (portrait) app.dispatch({ type: 'tv/show', image: portrait })
    } else if (kind === 'npc' || kind === 'image') app.look({ type: kind, id })
    else if (kind === 'player') app.openSheet(id)
    else if (kind === 'song') app.play(id)
    else if (kind === 'fight') {
      if (app.mode === 'plan') app.openFight(id)
      else if (state.live.combat) app.go('combat')
      else app.dispatch({ type: 'combat/prepare', fight: id })
    } else app.open(id)
    close()
  }
  const submit = (toTv: boolean) => {
    if (result?.check) {
      app.look({ type: 'odds', check: result.check })
      close()
    } else if (command) {
      const { who, what } = es.input.command(command)
      app.dispatch(command.action)
      app.say(`${who}: ${what}`)
      close()
    } else if (entries[at]) choose(entries[at], toTv)
  }
  const move = (step: number) => {
    const next = Math.min(entries.length - 1, Math.max(0, at + step))
    setAt(next)
    list.current?.querySelectorAll('[role=option]')[next]?.scrollIntoView({ block: 'nearest' })
  }

  const thumb = (e: Entry) => {
    const image =
      e.kind === 'image' ? e.id : e.kind === 'npc' ? state.campaign.npcs[e.id]?.portrait : e.kind === 'player' ? state.campaign.players.find((p) => p.id === e.id)?.portrait : undefined
    const icon = ICONS[e.kind]
    return image ? <img src={thumbUrl(image)} alt="" /> : <span className="option-icon">{icon && <Icon name={icon} />}</span>
  }
  const option = (e: Entry) => {
    const i = entries.indexOf(e)
    const canShow = e.kind === 'image' || (e.kind === 'npc' && state.campaign.npcs[e.id]?.portrait)
    return (
      <div
        key={`${e.kind}-${e.id}`} role="option" aria-selected={i === at}
        onMouseMove={() => i !== at && setAt(i)}
        onMouseDown={(ev) => {
          ev.preventDefault()
          choose(e, ev.ctrlKey)
        }}
      >
        {result && thumb(e)}
        <span className="option-title">{e.title}</span>
        <span className="option-kind">
          {i === at && canShow ? (
            <>
              <kbd>Ctrl ↵</kbd> {es.input.showOnTv}
            </>
          ) : (
            (result || e.kind === 'session') && (e.kind === 'session' ? es.session(state.campaign.pages[e.id]!.number!) : es.kinds[e.kind])
          )}
        </span>
      </div>
    )
  }

  return (
    <div className="input-box" data-open={open}>
      <label>
        <Icon name="search" />
        <input
          ref={input} value={query} placeholder={es.input.placeholder} spellCheck={false}
          role="combobox" aria-expanded={open} aria-label={es.input.placeholder}
          onChange={(e) => {
            setQuery(e.target.value)
            setAt(0)
          }}
          onFocus={() => setOpen(true)}
          onBlur={(e) => {
            if (!e.relatedTarget?.closest('.input-results')) setOpen(false)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') move(1)
            else if (e.key === 'ArrowUp') move(-1)
            else if (e.key === 'Enter') submit(e.ctrlKey)
            else if (e.key === 'Escape') close()
            else return
            e.preventDefault()
            e.stopPropagation()
          }}
        />
        {!open && <kbd>Ctrl K</kbd>}
      </label>
      {open && (
        <div
          className="input-results" ref={list} tabIndex={-1}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return
            e.stopPropagation()
            close()
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget) && e.relatedTarget !== input.current) setOpen(false)
          }}
        >
          {result?.check && (
            <div className="input-odds">
              <Odds check={result.check} />
              <p className="hint">
                <kbd>↵</kbd> {es.input.pin}
              </p>
            </div>
          )}
          {command && (
            <div
              className="input-command"
              onMouseDown={(e) => {
                e.preventDefault()
                submit(false)
              }}
            >
              <b>{es.input.command(command).who}</b> {es.input.command(command).what}
              <span>
                <kbd>↵</kbd> {es.input.apply}
              </span>
            </div>
          )}
          {!command && result && result.entries.map(option)}
          {result && !result.check && !command && entries.length === 0 && <p className="hint">{es.input.nothing}</p>}
          {!result &&
            index.map(
              (group) =>
                group.entries.length > 0 && (
                  <div key={group.kind} className="option-group">
                    <h3>{es.input.index[group.kind]}</h3>
                    {group.entries.map(option)}
                  </div>
                ),
            )}
        </div>
      )}
    </div>
  )
}
