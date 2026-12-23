import { useRef, useState, type KeyboardEvent } from 'react'
import { PAGE_KINDS, type Id, type PageKind } from '../../core/model'
import { es } from '../../ui/strings'
import { useApp } from './app'
import { Icon } from './Icon'

/** Every text of the campaign, each kind with room for a new one. */
export function TextIndex() {
  const { state, visit, open, create, remove, say, look } = useApp()
  const [adding, setAdding] = useState<PageKind>()
  const menu = useRef<HTMLDivElement>(null)
  const target = useRef<{ id: Id; anchor: HTMLAnchorElement }>(null)
  const pages = Object.values(state.campaign.pages)
  const showMenu = (id: Id, anchor: HTMLAnchorElement, x: number, y: number) => {
    const popup = menu.current!
    if (popup.matches(':popover-open')) popup.hidePopover()
    anchor.focus({ preventScroll: true })
    target.current = { id, anchor }
    popup.showPopover()
    const { width, height } = popup.getBoundingClientRect()
    popup.style.left = `${Math.max(0, Math.min(x, window.innerWidth - width))}px`
    popup.style.top = `${Math.max(0, Math.min(y, window.innerHeight - height))}px`
    popup.querySelector('button')?.focus({ preventScroll: true })
  }
  const closeMenu = () => {
    menu.current?.hidePopover()
    target.current?.anchor.focus({ preventScroll: true })
  }
  const copy = async (id: Id) => {
    try {
      const { incomplete } = await window.auspex.copyText(id)
      say(incomplete ? es.reading.copiedWithoutImages : es.reading.copiedHtml)
    } catch (error) {
      console.error(error)
      say(es.reading.copyFailed)
    }
  }
  /** The arrows open the text before or after the one that has the focus, or that is being read. */
  const onArrow = (e: KeyboardEvent<HTMLElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (!step || e.defaultPrevented || e.altKey || e.ctrlKey || (e.target as HTMLElement).matches('input')) return
    e.preventDefault()
    const links = [...e.currentTarget.querySelectorAll<HTMLElement>('li a')]
    const focused = links.findIndex((a) => a === e.target)
    const next = links[(focused < 0 ? links.findIndex((a) => a.ariaCurrent === 'true') : focused) + step]
    next?.focus()
    next?.click()
  }
  return (
    <div className="index" tabIndex={-1} onKeyDown={onArrow}>
      {PAGE_KINDS.map((kind) => (
        <section key={kind}>
          <header>
            <h2>{es.input.index[kind]}</h2>
            {kind === 'printable' && pages.some((p) => p.kind === kind) && (
              <button className="tool" title={es.print.export} aria-label={es.print.export} onClick={() => look({ type: 'export' })}>
                <Icon name="print" />
              </button>
            )}
            <button className="tool" title={es.plan.createPage[kind]} aria-label={es.plan.createPage[kind]} onClick={() => setAdding(kind)}>
              <Icon name="plus" />
            </button>
          </header>
          {adding === kind && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const title = new FormData(e.currentTarget).get('title')!.toString().trim()
                if (!title) return
                setAdding(undefined)
                create.page(kind, title)
              }}
            >
              <input
                name="title" autoFocus placeholder={es.plan.title} aria-label={es.plan.createPage[kind]} spellCheck={false}
                onBlur={(e) => !e.currentTarget.value.trim() && setAdding(undefined)}
                onKeyDown={(e) => {
                  if (e.key !== 'Escape') return
                  e.stopPropagation()
                  setAdding(undefined)
                }}
              />
            </form>
          )}
          <ul>
            {pages.filter((p) => p.kind === kind).sort((a, b) => (b.number ?? 0) - (a.number ?? 0)).map((page) => (
              <li key={page.id}>
                <a
                  role="link" tabIndex={0} aria-current={visit.page === page.id} aria-haspopup="menu"
                  onClick={() => open(page.id)}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    showMenu(page.id, e.currentTarget, e.clientX, e.clientY)
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return
                    e.preventDefault()
                    if (e.repeat) return
                    const { left, bottom } = e.currentTarget.getBoundingClientRect()
                    showMenu(page.id, e.currentTarget, left, bottom)
                  }}
                >
                  {page.kind === 'session' && <small>{page.number}</small>}
                  {page.title}
                  {page.print?.printed && <small className="is-printed" title={es.print.states[1][1]}><Icon name="check" /></small>}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <div
        ref={menu} className="popover text-menu" popover="auto" role="menu" aria-label={es.reading.textActions}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === 'Escape' || e.key === 'Tab') {
            if (e.key === 'Escape') e.preventDefault()
            e.stopPropagation()
            closeMenu()
            return
          }
          const items = [...e.currentTarget.querySelectorAll('button')]
          const at = items.findIndex((item) => item === e.target)
          const next = e.key === 'Home' ? 0
            : e.key === 'End' ? items.length - 1
            : e.key === 'ArrowDown' ? (at + 1) % items.length
            : e.key === 'ArrowUp' ? (at + items.length - 1) % items.length
            : undefined
          if (next === undefined) return
          e.preventDefault()
          items[next]?.focus()
        }}
      >
        <button type="button" role="menuitem" tabIndex={-1} onClick={() => {
          const id = target.current?.id
          closeMenu()
          if (id !== undefined) void copy(id)
        }}>
          <Icon name="copy" />
          {es.reading.copyHtml}
        </button>
        <button type="button" role="menuitem" tabIndex={-1} className="remove" onClick={() => {
          const selected = target.current
          closeMenu()
          const page = selected && state.campaign.pages[selected.id]
          if (!page) return
          const row = selected.anchor.parentElement
          const next = row?.nextElementSibling ?? row?.previousElementSibling
          const focus = next?.querySelector('a') ?? row?.closest('section')?.querySelector('button')
          focus?.focus({ preventScroll: true })
          remove('page', page.id, page.title)
        }}>
          <Icon name="trash" />
          {es.edit.delete}
        </button>
      </div>
    </div>
  )
}
