import { useCallback, useEffect, useState, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import type { Wound } from '../../../wod_system/src/health'
import type { Visibility } from '../../core/model'
import { setAppRules } from '../../core/rules'
import '../../preload/api'
import type { DmSnapshot } from '../../preload/api'
import { es } from '../../ui/strings'
import '../shared/fonts.css'
import { AppProvider, SCREENS, useApp, useCreateApp, useSnapshot, type Screen } from './app'
import { CalendarCorner, CalendarScreen } from './Calendar'
import { CombatScreen } from './Combat'
import { Desk } from './Desk'
import './dm.css'
import { FilesReview } from './Files'
import { Icon } from './Icon'
import { InputBox } from './InputBox'
import { Marks } from './Marks'
import { MediaScreen } from './Media'
import { FightScreen } from './Fights'
import { focusNotes } from './Notes'
import { NpcScreen } from './People'
import { PlayerList } from './Players'
import { QuickBar } from './Quick'
import { Rail } from './Rail'
import { Reader } from './Reader'
import { WebPlayer } from './WebPlayer'
import { Welcome } from './Welcome'

/** The left side of each screen. Whatever is looked up opens on the right, in the desk. */
const MAIN: Record<Screen, ComponentType> = {
  scene: Reader, texts: Reader, players: PlayerList, combat: CombatScreen, npcs: NpcScreen, media: MediaScreen,
  calendar: CalendarScreen, fights: FightScreen,
}

function Root() {
  const snapshot = useSnapshot()
  if (!snapshot) return null
  return snapshot.open ? <Dm key={snapshot.folder} snapshot={snapshot} /> : <Welcome {...snapshot} />
}

function Dm({ snapshot }: { snapshot: Extract<DmSnapshot, { open: true }> }) {
  setAppRules(snapshot.rules)
  const app = useCreateApp(snapshot)
  return (
    <AppProvider value={app}>
      <Table />
    </AppProvider>
  )
}

function Table() {
  const app = useApp()
  const { screen, visit, backTo, canGoForward, back, forward, toast } = app
  const [marks, setMarks] = useState<'mark' | 'edit' | null>(null)
  const [help, setHelp] = useState(false)
  const [wantsReview, setReview] = useState(false)
  const { problems, conflicts } = app.snapshot.files
  const review = wantsReview && problems.length + conflicts.length > 0
  const closeMarks = useCallback(() => setMarks(null), [])
  useKeyboard({ showMarks: setMarks, toggleHelp: () => setHelp((h) => !h), help, closeReview: review ? () => setReview(false) : null })
  const Main = MAIN[screen]
  return (
    <div className="table">
      <Rail onHelp={() => setHelp(!help)} onReview={() => setReview(!review)} />
      <div className="bar">
        <div className="bar-back">
          <button className="quiet" disabled={!backTo} title={`${es.back} (Alt ←)`} aria-label={es.back} onClick={back}>
            <Icon name="back" />
            <span>{backTo}</span>
          </button>
          {canGoForward && (
            <button className="quiet" title={`${es.forward} (Alt →)`} aria-label={es.forward} onClick={forward}>
              <Icon name="forward" />
            </button>
          )}
        </div>
        <InputBox />
        <CalendarCorner />
      </div>
      <main className="screen" data-screen={screen}>
        <Main key={screen === 'scene' || screen === 'texts' ? `${screen}-${visit.page}` : screen} />
        <Desk />
        <WebPlayer />
        {review && <FilesReview onClose={() => setReview(false)} />}
      </main>
      <QuickBar />
      {marks && <Marks kind={marks} onDone={closeMarks} />}
      {help && (
        <div className="help" onClick={() => setHelp(false)}>
          <div>
            <h1>{es.keys.title}</h1>
            <dl>
              {es.keys.list.map(([keys, what]) => (
                <div key={keys}>
                  <dt>
                    <kbd>{keys}</kbd>
                  </dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
      <div className="toast" role="status" data-on={toast !== null}>
        {toast?.text}
        {toast?.undoable && <button data-mark onClick={app.undo}>{es.edit.undo}</button>}
      </div>
      {app.miniNotices.length > 0 && <div className="mini-notices" aria-live="polite">
        {app.miniNotices.map(({ id, text }) => <div className="notice" key={id}>
          <Icon name="star" /><span>{text}</span><button className="tool" data-mark aria-label={es.close} title={es.close} onClick={() => app.dismissMini(id)}><Icon name="close" /></button>
        </div>)}
      </div>}
    </div>
  )
}

interface Commands {
  showMarks: (kind: 'mark' | 'edit' | null) => void
  toggleHelp: () => void
  help: boolean
  /** Only while the files are being reviewed. */
  closeReview: (() => void) | null
}

function useKeyboard({ showMarks, toggleHelp, help, closeReview }: Commands) {
  const app = useApp()

  /** While playing, to the scene and into the notes, and out again. While planning, the notes of the session being read, or of the current one. */
  const toggleNotes = () => {
    if (app.mode === 'session') {
      const area = document.querySelector<HTMLTextAreaElement>('.notes textarea')
      if (area && document.activeElement === area) return area.blur()
      focusNotes()
      if (app.screen !== 'scene') app.go('scene')
      return
    }
    const { pages, currentSession } = app.state.campaign
    const page = pages[app.visit.page]
    const session = page?.kind === 'session' ? page.id : currentSession
    if (app.screen === 'texts' && session === page?.id) return app.readNotes(!app.notes)
    app.open(session)
    app.readNotes(true)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { state, dispatch } = app
      const combat = state.live.combat?.phase === 'running' ? state.live.combat : null
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
      const typing = e.target instanceof HTMLElement && e.target.matches('input:not([type=range], [type=checkbox]), textarea')
      const done = () => e.preventDefault()

      if (e.ctrlKey && !e.altKey) {
        if (key === 'z' && !typing) return done(), e.shiftKey ? app.redo() : app.undo()
        if (key === 'y' && !typing) return done(), app.redo()
        const screen = SCREENS[app.mode][Number(key) - 1]
        if (screen) return done(), app.go(screen)
        if (key === 'm') return done(), app.setMode(app.mode === 'session' ? 'plan' : 'session')
        if (key === '0') return done(), dispatch({ type: 'tv/blank' })
        if (key === 'p') return done(), dispatch({ type: 'music/toggle' })
        if (key === 'n') return done(), toggleNotes()
        return
      }
      if (e.altKey) {
        if (key === 'ArrowLeft') return done(), app.back()
        if (key === 'ArrowRight') return done(), app.forward()
        return
      }
      if (typing) return
      if (key === 'Escape') return help ? toggleHelp() : closeReview ? closeReview() : app.unlook()
      if (key === 'e') {
        // While planning there is a single thing to edit: the whole text, or the NPC.
        return done(), app.mode === 'session' ? showMarks('edit') : document.querySelector<HTMLElement>('[data-edit]')?.click()
      }
      if (key === '?') return done(), toggleHelp()
      if (key === 't') {
        // Whatever is open decides, so that a second form sends its own portrait.
        return done(), document.querySelector<HTMLElement>('.desk-body .to-tv[data-text=true][data-live=false]')?.click()
      }
      if (!combat || app.screen !== 'combat') return
      if (key === ' ') return done(), dispatch({ type: e.shiftKey ? 'combat/previous' : 'combat/next' })
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        const ids = [...new Set(combat.order.map((t) => t.combatant))]
        const at = app.selected ? ids.indexOf(app.selected) : -1
        const step = key === 'ArrowDown' ? 1 : -1
        return done(), app.select(ids[(at + step + ids.length + (at < 0 && step < 0 ? 1 : 0)) % ids.length]!)
      }
      if (key === 'n') {
        // Whoever was chosen comes after whoever is acting.
        return done(), [...document.querySelectorAll<HTMLElement>('.add-condition input:first-child')].at(-1)?.focus()
      }
      const chosen = app.selected ? combat.combatants[app.selected] : undefined
      if (!chosen) return
      if (key === 'c' || key === 'l' || key === 'a') {
        return done(), dispatch({ type: e.shiftKey ? 'heal' : 'wound', target: chosen.id, wound: key as Wound })
      }
      if (chosen.player) return
      if (/^[1-4]$/.test(key)) return done(), dispatch({ type: 'combat/visibility', combatant: chosen.id, visibility: Number(key) as Visibility })
      if (key === 's') return done(), dispatch({ type: 'combat/showHealth', combatant: chosen.id })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Holding Alt puts a letter on everything that can be used. The pause spares Alt ← and Alt Tab the flicker.
  useEffect(() => {
    let timer: number | undefined
    const hide = () => {
      window.clearTimeout(timer)
      showMarks(null)
    }
    const onDown = (e: KeyboardEvent) => {
      if (e.key !== 'Alt') return window.clearTimeout(timer)
      e.preventDefault()
      if (!e.repeat && !e.ctrlKey) timer = window.setTimeout(() => showMarks('mark'), 120)
    }
    const onUp = (e: KeyboardEvent) => {
      if (e.key !== 'Alt') return
      e.preventDefault()
      hide()
    }
    window.addEventListener('keydown', onDown, true)
    window.addEventListener('keyup', onUp, true)
    window.addEventListener('blur', hide)
    return () => {
      window.removeEventListener('keydown', onDown, true)
      window.removeEventListener('keyup', onUp, true)
      window.removeEventListener('blur', hide)
    }
  }, [showMarks])

  // Links are not buttons: Enter follows the focused one.
  useEffect(() => {
    const onEnter = (e: KeyboardEvent) => {
      const { key, target, ctrlKey, shiftKey } = e
      if (key === 'Enter' && target instanceof HTMLElement && target.matches('a[role=link]')) {
        target.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey, shiftKey }))
      }
    }
    window.addEventListener('keydown', onEnter)
    return () => window.removeEventListener('keydown', onEnter)
  }, [])
}

createRoot(document.getElementById('root')!).render(<Root />)
