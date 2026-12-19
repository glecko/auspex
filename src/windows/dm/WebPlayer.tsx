import { useEffect, useRef, useState } from 'react'
import { startOf, youtubeOf } from '../../core/media'
import type { Id, Media } from '../../core/model'
import { es } from '../../ui/strings'
import { useApp } from './app'
import { FADE_MS, loudness } from './music'

const HOST = 'https://www.youtube-nocookie.com'
/** Without an answer after this long, there is no connection. */
const PATIENCE = 12_000
const ENDED = 0
const PLAYING = 1
const PAUSED = 2

/** The player of songs that are on YouTube, which asks for one that can be seen and that nothing covers. */
export function WebPlayer() {
  const { state } = useApp()
  const { song, playing } = state.live.music
  const { media } = state.campaign
  const wanted = song && media[song]?.url && youtubeOf(media[song].url) ? song : null
  const [shown, setShown] = useState<Id | null>(null)
  useEffect(() => {
    if (shown === null && wanted && playing) setShown(wanted)
  }, [shown, wanted, playing])
  const item = shown === null ? undefined : media[shown]
  useEffect(() => {
    if (shown !== null && !item) setShown(null)
  }, [shown, item])
  if (!item?.url) return null
  // The one that is leaving fades out before the next takes its place.
  return <Frame key={item.id} item={item} live={playing && wanted === shown} leaving={wanted !== shown} onSilent={() => setShown(null)} />
}

function Frame({ item, live, leaving, onSilent }: { item: Media; live: boolean; leaving: boolean; onSilent: () => void }) {
  const { dispatch, volume } = useApp()
  const frame = useRef<HTMLIFrameElement>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState<'refused' | 'offline' | null>(null)
  const { video } = youtubeOf(item.url!)!
  const start = startOf(item)
  const level = useRef(0)
  const now = useRef({ live, leaving, volume, onSilent, start, item })
  now.current = { live, leaving, volume, onSilent, start, item }

  const tell = (message: object) => frame.current?.contentWindow?.postMessage(JSON.stringify(message), HOST)
  const order = (func: string, ...args: unknown[]) => tell({ event: 'command', func, args })

  useEffect(() => {
    let last: number | undefined
    const listen = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || typeof e.data !== 'string') return
      const { event, info } = JSON.parse(e.data) as { event: string; info?: { playerState?: number; videoData?: { title?: string } } | null }
      if (event === 'onReady') setReady(true)
      if (event === 'onError') setFailed('refused')
      const { item, live, start } = now.current
      const title = info?.videoData?.title
      // Added by its address alone, it takes the name it has there.
      if (title && item.title === item.url) dispatch({ type: 'media/change', media: item.id, patch: { title }, typing: true })
      const state = info?.playerState
      if (state === undefined || state === last) return
      last = state
      if (state === ENDED) {
        order('seekTo', start, true)
        order('playVideo')
      }
      // Its own buttons also count.
      else if ((state === PAUSED && live) || (state === PLAYING && !live && level.current === 0)) dispatch({ type: 'music/toggle' })
    }
    /** A click on the player takes the keyboard with it. */
    const giveBack = () => window.setTimeout(() => {
      if (document.activeElement === frame.current) frame.current?.blur()
    }, 300)
    window.addEventListener('message', listen)
    window.addEventListener('blur', giveBack)
    return () => {
      window.removeEventListener('message', listen)
      window.removeEventListener('blur', giveBack)
    }
  }, [])

  useEffect(() => {
    if (ready) return setFailed((old) => (old === 'offline' ? null : old))
    const timer = window.setTimeout(() => setFailed((old) => old ?? 'offline'), PATIENCE)
    return () => window.clearTimeout(timer)
  }, [ready])

  useEffect(() => {
    if (ready && live) order('playVideo')
  }, [ready, live])

  useEffect(() => {
    if (!ready) {
      if (leaving) onSilent()
      return
    }
    let said = -1
    let before = performance.now()
    const timer = window.setInterval(() => {
      const { live, leaving, volume, onSilent } = now.current
      const at = performance.now()
      const step = (at - before) / FADE_MS
      before = at
      const was = level.current
      level.current = live ? Math.min(1, was + step) : Math.max(0, was - step)
      const loud = Math.round(loudness(level.current) * volume * 100)
      if (loud !== said) order('setVolume', (said = loud))
      if (level.current > 0) return
      if (was > 0) order('pauseVideo')
      if (leaving) onSilent()
    }, 60)
    return () => window.clearInterval(timer)
  }, [ready, leaving])

  return (
    <section className="web-player" aria-label={item.title}>
      <iframe
        ref={frame} title={item.title} allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin"
        src={`${HOST}/embed/${video}?enablejsapi=1&playsinline=1&rel=0&fs=0&start=${start}`}
        onLoad={() => tell({ event: 'listening', id: 1, channel: 'widget' })}
      />
      <div>
        <b>{item.title}</b>
        {failed && <p className="hint">{es.music.failed[failed]}</p>}
        <button className="quiet" data-mark onClick={() => void window.auspex.openLink(item.url!)}>{es.music.openOutside}</button>
        <button className="quiet" data-mark onClick={() => dispatch({ type: 'music/stop' })}>{es.music.stop}</button>
      </div>
    </section>
  )
}
