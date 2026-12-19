import { useEffect, useRef, useState } from 'react'

export const FADE_MS = 2600

/** Equal power, so that the crossfade has no dip in the middle. */
export const loudness = (level: number): number => Math.sin((level * Math.PI) / 2)

interface Deck {
  url: string
  audio: HTMLAudioElement
  /** 0 to 1, multiplied by the volume. */
  level: number
  target: number
}

/** Plays one of the campaign's own songs at a time, looping it and fading into the next. Without one, whatever sounded fades out. */
export function useMusic(url: string | null, playing: boolean, start: number, volume: number): number {
  const decks = useRef<Deck[]>([])
  const volumeRef = useRef(volume)
  volumeRef.current = volume
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    let last = performance.now()
    const timer = window.setInterval(() => {
      const now = performance.now()
      const step = (now - last) / FADE_MS
      last = now
      decks.current = decks.current.filter((deck, i) => {
        const gap = deck.target - deck.level
        deck.level += Math.sign(gap) * Math.min(Math.abs(gap), step)
        deck.audio.volume = loudness(deck.level) * volumeRef.current
        if (deck.level === 0 && deck.target === 0) {
          deck.audio.pause()
          if (i < decks.current.length - 1) {
            deck.audio.src = ''
            return false
          }
        }
        return true
      })
      const audio = decks.current.at(-1)?.audio
      setProgress(audio && audio.duration > 0 ? audio.currentTime / audio.duration : 0)
    }, 50)
    return () => {
      window.clearInterval(timer)
      // Another campaign is being opened: nothing of this one keeps sounding.
      for (const { audio } of decks.current) audio.pause()
      decks.current = []
    }
  }, [])

  useEffect(() => {
    if (url && decks.current.at(-1)?.url !== url) {
      const audio = new Audio(url)
      audio.volume = 0
      // It comes back to where it begins, which is not always its first second.
      audio.loop = start === 0
      if (start > 0) {
        audio.addEventListener('loadedmetadata', () => (audio.currentTime = start), { once: true })
        audio.addEventListener('ended', () => {
          audio.currentTime = start
          void audio.play()
        })
      }
      decks.current.push({ url, audio, level: 0, target: 0 })
    }
    decks.current.forEach((deck, i) => {
      const live = url !== null && playing && i === decks.current.length - 1
      deck.target = live ? 1 : 0
      if (live) void deck.audio.play()
    })
  }, [url, playing])

  return progress
}
