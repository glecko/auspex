import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { getActor } from '../../core/creatures'
import { createNameFinder, type NameFinder } from '../../core/markdown'
import { sameAddress, youtubeOf } from '../../core/media'
import type { AppState, Id, PageKind } from '../../core/model'
import type { Action } from '../../core/reducer'
import { newId } from '../../core/search'
import type { DmSnapshot, OpenSnapshot } from '../../preload/api'
import { es } from '../../ui/strings'
import type { Check } from '../../../wod_system/src/dice'
import { exceedsAggravatedLimit } from '../../../wod_system/src/health'

export type Mode = 'session' | 'plan'

/** What `editing` holds while the notes of a session are written. */
export const notesKey = (session: Id): string => `notes:${session}`
export type Screen = 'scene' | 'players' | 'combat' | 'texts' | 'npcs' | 'media' | 'calendar' | 'fights' | 'statistics'

/** The menu of each mode. The first screen is the one with the text. */
export const SCREENS: Record<Mode, Screen[]> = {
  session: ['scene', 'players', 'combat', 'statistics'],
  plan: ['texts', 'npcs', 'media', 'calendar', 'players', 'fights'],
}

/** Something looked up on the right while the rest stays where it was. */
export type Look =
  | { type: 'npc' | 'image' | 'song' | 'print'; id: Id }
  /** What goes to the print shop. */
  | { type: 'export' }
  /** Several images and songs, to change them together. */
  | { type: 'several'; ids: Id[] }
  | { type: 'power'; key: string }
  /** Who a name is, when it fits several. The answer is kept in the text it came from. */
  | { type: 'who'; label: string; among: Id[]; settle?: (npc: Id) => void }
  | { type: 'odds'; check: Check }
  /** The house rules, as a document. */
  | { type: 'rules' }

type Trail = { visits: Visit[]; at: number }

interface Visit {
  page: Id
  scroll: number
  /** Position of the link that was followed, to point at it on return. */
  link: number | null
}

export interface App {
  state: AppState
  snapshot: OpenSnapshot
  findNames: NameFinder
  mediaUrl(id: Id): string
  /** The same image, small and quick to show. */
  thumbUrl(id: Id): string
  /** Plays a song, with an image on the TV if there is one. What is on the web and not on YouTube opens in the browser. */
  play(song: Id, image?: Id): void
  volume: number
  setVolume(volume: number): void
  dispatch(action: Action): void
  undo(): void
  redo(): void

  mode: Mode
  setMode(mode: Mode): void
  screen: Screen
  go(screen: Screen): void

  /** Each mode keeps its own place in the texts. */
  visit: Visit
  /** Where `back` leads, in words. */
  backTo: string | undefined
  canGoForward: boolean
  open(page: Id, link?: number): void
  back(): void
  forward(): void
  /** The scrolling text. Its position is read at the moment of leaving, so the place is never lost. */
  leaf: RefObject<HTMLDivElement | null>

  looks: Look[]
  look(item: Look, onTop?: boolean): void
  unlook(): void

  /** Whose sheet is open. */
  player: Id
  openSheet(player: Id): void
  /** The experience of everybody, in place of one sheet. */
  ledger: boolean
  openLedger(): void

  /** The day being planned, which is not necessarily today. */
  day: number
  chooseDay(day: number): void

  selected: Id | null
  select(combatant: Id | null): void

  /** The fight being prepared. */
  fight: Id
  openFight(fight: Id): void

  /** While planning, a session shows what happened at the table instead of what was prepared. */
  notes: boolean
  readNotes(on: boolean): void

  /** The text or NPC being changed while planning. The notes of a session go by `notesKey`. */
  editing: Id | null
  edit(id: Id | null): void
  /** Each gives the id of what it makes. */
  create: {
    page(kind: PageKind, title: string): Id
    npc(name: string): Id
    player(name: string): Id
    fight(title: string): Id
    /** A song that is on the web. It is there once its title is known; if nobody tells it, it goes by its address. The tag is what it belongs to. */
    song(url: string, tag?: string): { id: Id; title: Promise<string> }
  }
  remove(what: 'page' | 'npc' | 'player' | 'fight', id: Id, name: string): void

  toast: { text: string; undoable: boolean } | null
  say(text: string, undoable?: boolean): void
  miniNotices: { id: number; text: string }[]
  dismissMini(id: number): void
}

const Context = createContext<App | null>(null)
export const AppProvider = Context.Provider
export const useApp = (): App => useContext(Context)!

export function useSnapshot(): DmSnapshot | null {
  const [snapshot, setSnapshot] = useState<DmSnapshot | null>(null)
  useEffect(() => {
    window.auspex.onSnapshot(setSnapshot)
    void window.auspex.get().then(setSnapshot)
  }, [])
  return snapshot
}

export function useCreateApp(snapshot: OpenSnapshot): App {
  const { state, media } = snapshot
  const { campaign, live } = state
  const leaf = useRef<HTMLDivElement>(null)
  const [trails, setTrails] = useState<Record<Mode, Trail>>(() => {
    const start: Trail = { visits: [{ page: campaign.currentSession, scroll: 0, link: null }], at: 0 }
    return { session: start, plan: start }
  })
  const [place, setPlace] = useState<{ mode: Mode; screens: Record<Mode, Screen>; from: Screen | null }>(() => ({
    mode: 'session',
    screens: { session: live.combat ? 'combat' : 'scene', plan: 'texts' },
    from: null,
  }))
  const { mode, from } = place
  const screen = place.screens[mode]
  const home = SCREENS[mode][0]!
  const trail = trails[mode]
  const [allLooks, setAllLooks] = useState<Partial<Record<Screen, Look[]>>>({})
  const setLooks = (change: (old: Look[]) => Look[], on = screen) => setAllLooks((old) => ({ ...old, [on]: change(old[on] ?? []) }))
  const [chosenPlayer, setPlayer] = useState<Id>()
  const player = campaign.players.find((p) => p.id === chosenPlayer)?.id ?? campaign.players[0]?.id ?? ''
  const [ledger, setLedger] = useState(false)
  const [day, chooseDay] = useState(live.calendar.today)
  const [selected, select] = useState<Id | null>(null)
  const [chosenFight, setFight] = useState<Id>()
  const fight = campaign.fights[chosenFight ?? '']?.id ?? Object.keys(campaign.fights)[0] ?? ''
  const [editing, edit] = useState<Id | null>(null)
  const [notes, readNotes] = useState(false)
  // An NPC is edited where it was opened: once something else is shown there, or elsewhere, it opens again as a card.
  const top = allLooks[screen]?.at(-1)
  const shown = `${mode} ${screen} ${top?.type === 'npc' ? top.id : top?.type ?? ''}`
  const lastShown = useRef(shown)
  useEffect(() => {
    if (lastShown.current === shown) return
    lastShown.current = shown
    if (editing && campaign.npcs[editing] && !(top?.type === 'npc' && top.id === editing)) edit(null)
  }, [shown, editing, top, campaign.npcs])
  const [volume, setVolume] = useState(() => Number(localStorage.getItem('volume') ?? 0.7))
  const [toast, setToast] = useState<App['toast']>(null)
  const [miniNotices, setMiniNotices] = useState<App['miniNotices']>([])
  const nextMiniNotice = useRef(0)
  // Pages change at every keystroke; only the names of places matter here.
  const places = Object.values(campaign.pages).flatMap((p) => (p.kind === 'place' ? [`${p.id}\u0000${p.title}`] : [])).join('\u0001')
  const findNames = useMemo(() => createNameFinder(campaign.npcs, campaign.pages), [campaign.npcs, places])

  /** Remembers the exact place in the text, and keeps a paragraph that was being edited. */
  const leaveText = () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    const scroll = leaf.current?.scrollTop
    if (scroll === undefined) return
    setTrails((old) => {
      const { visits, at } = old[mode]
      return { ...old, [mode]: { visits: visits.with(at, { ...visits[at]!, scroll, link: null }), at } }
    })
  }

  const show = (next: Screen, inMode: Mode, cameFrom: Screen | null) => {
    if (next === screen && inMode === mode) return
    leaveText()
    setPlace((old) => ({ mode: inMode, screens: { ...old.screens, [inMode]: next }, from: cameFrom }))
  }
  const go = (next: Screen) => show(next, mode, screen)

  const open = (page: Id, link: number | null = null) => {
    if (!campaign.pages[page]) return say(es.missing)
    edit(null)
    readNotes(false)
    const scroll = leaf.current?.scrollTop
    setTrails((old) => {
      const { visits, at } = old[mode]
      const here = visits[at]!
      if (here.page === page) return old
      const kept = [...visits.slice(0, at), { ...here, scroll: scroll ?? here.scroll, link }]
      return { ...old, [mode]: { visits: [...kept, { page, scroll: 0, link: null }], at: at + 1 } }
    })
    if (screen !== home) {
      setPlace((old) => ({ ...old, screens: { ...old.screens, [mode]: home }, from: null }))
    }
  }

  const travel = (step: 1 | -1) => {
    const scroll = leaf.current?.scrollTop ?? 0
    setTrails((old) => {
      const { visits, at } = old[mode]
      if (!visits[at + step]) return old
      const here = visits[at]!
      const saved = visits.with(at, { ...here, scroll, link: step === 1 ? here.link : null })
      return { ...old, [mode]: { visits: saved, at: at + step } }
    })
  }

  // Starting a fight brings it into view; ending it gives the place in the text back.
  const fighting = live.combat !== null
  const wasFighting = useRef(fighting)
  useEffect(() => {
    if (fighting === wasFighting.current) return
    wasFighting.current = fighting
    if (fighting) show('combat', 'session', null)
    else if (screen === 'combat') show('scene', 'session', null)
  })
  // Whoever was chosen belongs to the turn that ended.
  const turn = live.combat?.current
  useEffect(() => select(null), [turn])

  const toastTimer = useRef<number>(undefined)
  const say = useCallback((text: string, undoable = false) => {
    setToast({ text, undoable })
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), undoable ? 8000 : 2400)
  }, [])

  const dispatch = (action: Action) => {
    if (action.type === 'heal' && action.wound === 'a') {
      const actor = getActor(state, action.target)
      if (actor && exceedsAggravatedLimit(actor.vitals, actor.kind, live.calendar.today, action.count ?? 1)) say(es.vitals.secondAggravated)
    }
    void window.auspex.dispatch(action).then((result) => {
      if (!result) return
      const id = nextMiniNotice.current++
      setMiniNotices((old) => [...old, { id, text: es.vitals.miniAward(result.name, result.miniAward) }])
    })
  }

  // A new text opens as soon as it exists, ready to be written.
  const [created, setCreated] = useState<Id>()
  useEffect(() => {
    if (!created || !campaign.pages[created]) return
    setCreated(undefined)
    open(created)
    edit(created)
  }, [created, campaign.pages])

  const pageTitle = (visit: Visit | undefined) => visit && campaign.pages[visit.page]?.title
  return {
    state, snapshot, findNames, dispatch,
    mediaUrl: (id) => `auspex://media/${media[id] ?? ''}`,
    thumbUrl: (id) => `auspex://media/${media[id] ?? ''}?small`,
    play: (song, image) => {
      const url = campaign.media[song]?.url
      const outside = url !== undefined && !youtubeOf(url)
      if (outside) void window.auspex.openLink(url)
      if (image) dispatch(outside ? { type: 'tv/show', image } : { type: 'scene', image, song })
      else if (!outside) dispatch({ type: 'music/play', song })
    },
    volume,
    setVolume: (next) => {
      setVolume(next)
      localStorage.setItem('volume', String(next))
    },
    undo: () => void window.auspex.undo().then((done) => say(done ? es.undone : es.nothingToUndo)),
    redo: () => void window.auspex.redo().then((done) => done && say(es.redone)),
    mode,
    setMode: (next) => show(place.screens[next], next, null),
    screen, go,
    visit: trail.visits[trail.at]!,
    backTo: screen === home ? pageTitle(trail.visits[trail.at - 1]) : from && from !== home ? es.screens[from] : pageTitle(trail.visits[trail.at]),
    canGoForward: screen === home && trail.at < trail.visits.length - 1,
    open, leaf,
    back: () => (screen === home ? travel(-1) : show(from ?? home, mode, null)),
    forward: () => screen === home && travel(1),
    looks: allLooks[screen] ?? [],
    look: (item, onTop = false) => setLooks((old) => {
      if (item.type === 'power' && old.at(-1)?.type === 'power') return [...old.slice(0, -1), item]
      return onTop ? [...old, item] : [item]
    }),
    unlook: () => setLooks((old) => old.slice(0, -1)),
    player,
    openSheet: (id) => {
      setPlayer(id)
      setLedger(false)
      setLooks(() => [], 'players')
      go('players')
    },
    ledger,
    openLedger: () => {
      setLedger(true)
      setLooks(() => [], 'players')
      go('players')
    },
    day, chooseDay,
    selected, select, toast, say,
    fight,
    openFight: (id) => {
      setFight(id)
      setLooks(() => [], 'fights')
      go('fights')
    },
    notes,
    readNotes: (on) => {
      // The place in what was prepared is kept for the way back; the notes always open at the top.
      if (on && !notes) leaveText()
      edit(null)
      readNotes(on)
    },
    editing, edit,
    create: {
      page: (kind, title) => {
        const id = newId(campaign, title)
        dispatch({ type: 'page/create', id, kind, title })
        setCreated(id)
        return id
      },
      npc: (name) => {
        const id = newId(campaign, name)
        dispatch({ type: 'npc/create', id, name })
        return id
      },
      player: (name) => {
        const id = newId(campaign, name)
        dispatch({ type: 'player/create', id, name })
        return id
      },
      fight: (title) => {
        const id = newId(campaign, title)
        dispatch({ type: 'fight/create', id, title })
        return id
      },
      song: (url, tag) => {
        const known = Object.values(campaign.media).find((m) => m.url && sameAddress(m.url, url))
        if (known) {
          if (tag && !known.tags.includes(tag)) dispatch({ type: 'media/tag', media: [known.id], tag, on: true })
          return { id: known.id, title: Promise.resolve(known.title) }
        }
        const id = newId(campaign, `song ${youtubeOf(url)?.video ?? new URL(url).hostname}`)
        const title = window.auspex.videoTitle(url).catch(() => null).then((found) => {
          dispatch({ type: 'media/create', id, title: found ?? url, url, tags: tag ? [tag] : [] })
          return found ?? url
        })
        return { id, title }
      },
    },
    remove: (what, id, name) => {
      if (what !== 'page' || editing === id) edit(null)
      if (what === 'npc') setLooks((old) => old.filter((item) => item.type !== 'npc' || item.id !== id))
      if (what === 'page' && id === trail.visits[trail.at]!.page) {
        // Back to where the reader came from, or to the session.
        if (trail.at > 0) travel(-1)
        else if (id !== campaign.currentSession) open(campaign.currentSession)
      }
      dispatch({ type: 'remove', what, id })
      say(es.edit.removed(name), true)
    },
    miniNotices,
    dismissMini: (id) => setMiniNotices((old) => old.filter((notice) => notice.id !== id)),
  }
}
