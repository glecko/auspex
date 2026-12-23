import { useEffect, useState, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import type { Wound } from '../../../wod_system/src/health'
import { actingIn } from '../../core/creatures'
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
import { openFind } from './Find'
import { Icon } from './Icon'
import { InputBox } from './InputBox'
import { MediaScreen } from './Media'
import { FightScreen } from './Fights'
import { focusNotes } from './Notes'
import { NpcScreen } from './People'
import { PlayerList } from './Players'
import { QuickBar } from './Quick'
import { Rail } from './Rail'
import { Reader } from './Reader'
import { StatisticsScreen } from './Statistics'
import { WebPlayer } from './WebPlayer'
import { Welcome } from './Welcome'

/** The left side of each screen. Whatever is looked up opens on the right, in the desk. */
const MAIN: Record<Screen, ComponentType> = {
  scene: Reader, texts: Reader, players: PlayerList, combat: CombatScreen, npcs: NpcScreen, media: MediaScreen,
  calendar: CalendarScreen, fights: FightScreen, statistics: StatisticsScreen,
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
  const [help, setHelp] = useState(false)
  const [wantsReview, setReview] = useState(false)
  const { problems, conflicts } = app.snapshot.files
  const review = wantsReview && problems.length + conflicts.length > 0
  useKeyboard({ toggleHelp: () => setHelp((h) => !h), help, closeReview: review ? () => setReview(false) : null })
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
      {help && (
        <div className="help" onClick={() => setHelp(false)}>
          <div>
            <h1>{es.keys.title}</h1>
            <dl>
              {es.keys.list.map(([keys, what]) => (
                <div key={what}>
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
        {toast?.undoable && <button onClick={app.undo}>{es.edit.undo}</button>}
      </div>
      {app.miniNotices.length > 0 && <div className="mini-notices" aria-live="polite">
        {app.miniNotices.map(({ id, text }) => <div className="notice" key={id}>
          <Icon name="star" /><span>{text}</span><button className="tool" aria-label={es.close} title={es.close} onClick={() => app.dismissMini(id)}><Icon name="close" /></button>
        </div>)}
      </div>}
    </div>
  )
}

/** Where Tab goes through the fields, as in any form. Anywhere else it goes to the next screen. */
const FORMS = 'form, dialog, .popover, .fields, .identity, .npc-editor, .fight-plan'

interface Commands {
  toggleHelp: () => void
  help: boolean
  /** Only while the files are being reviewed. */
  closeReview: (() => void) | null
}

function useKeyboard({ toggleHelp, help, closeReview }: Commands) {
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
      const screens = SCREENS[app.mode]

      if (e.ctrlKey && !e.altKey) {
        if (key === 'z' && !typing) return done(), e.shiftKey ? app.redo() : app.undo()
        if (key === 'y' && !typing) return done(), app.redo()
        const screen = screens[Number(key) - 1]
        if (screen) return done(), app.go(screen)
        if (key === 'm') return done(), app.setMode(app.mode === 'session' ? 'plan' : 'session')
        if (key === '0') return done(), dispatch({ type: 'tv/blank' })
        if (key === 'p') return done(), dispatch({ type: 'music/toggle' })
        if (key === 'n') return done(), toggleNotes()
        if (key === 'f') {
          const home = SCREENS[app.mode][0]!
          if (app.screen !== home) app.go(home)
          return done(), openFind()
        }
        return
      }
      if (e.altKey) {
        if (key === 'ArrowLeft') return done(), app.back()
        if (key === 'ArrowRight') return done(), app.forward()
        return
      }
      if (typing) return
      if (key === 'Tab') {
        if (e.defaultPrevented || (e.target instanceof HTMLElement && e.target.closest(FORMS))) return
        return done(), app.go(screens.at((screens.indexOf(app.screen) + (e.shiftKey ? -1 : 1)) % screens.length)!)
      }
      const screen = e.shiftKey || e.defaultPrevented ? undefined : screens[Number(key) - 1]
      if (screen) return done(), app.go(screen)
      if (key === 'Escape') return help ? toggleHelp() : closeReview ? closeReview() : app.unlook()
      // While planning there is a single thing to edit: the whole text, or the NPC.
      if (key === 'e' && app.mode === 'plan') return done(), document.querySelector<HTMLElement>('[data-edit]')?.click()
      if (key === '?') return done(), toggleHelp()
      if (key === 't') {
        // Whatever is open decides, so that a second form sends its own portrait.
        const send = (inside: string) => document.querySelector<HTMLElement>(`${inside} .to-tv[data-text=true][data-live=false]`)
        return done(), (send('.desk-body') ?? send('.statistics'))?.click()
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
      const acting = actingIn(combat)
      if (acting && key === 's') return done(), dispatch({ type: 'blood', target: acting.id, delta: e.shiftKey ? 1 : -1 })
      if (acting && key === 'r') return done(), dispatch({ type: 'resolucion', target: acting.id, delta: e.shiftKey ? 1 : -1 })
      const chosen = app.selected ? combat.combatants[app.selected] : undefined
      if (!chosen) return
      if (key === 'c' || key === 'l' || key === 'a') {
        return done(), dispatch({ type: e.shiftKey ? 'heal' : 'wound', target: chosen.id, wound: key as Wound })
      }
      if (chosen.player) return
      // With Shift the key gives a sign, which depends on the keyboard.
      const digit = e.shiftKey && /^Digit([1-4])$/.exec(e.code)?.[1]
      if (digit) return done(), dispatch({ type: 'combat/visibility', combatant: chosen.id, visibility: Number(digit) as Visibility })
      if (key === 'v') return done(), dispatch({ type: 'combat/showHealth', combatant: chosen.id })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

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
