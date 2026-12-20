import { linksFrom, type NameFinder } from './markdown'
import type { Campaign, Id, Media } from './model'

/** A video is shown wherever an image is. */
export const isVideo = ({ file }: Pick<Media, 'file'>): boolean => /\.mp4$/i.test(file ?? '')

/** "1:23", "1:02:03", "83" or "1m23s", in seconds. */
export function parseTime(text: string): number | undefined {
  const clock = /^(?:(?:(\d+):)?(\d{1,2}):)?(\d+)$/.exec(text.trim())
  const words = clock ? null : /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(text.trim())
  const parts = clock ?? (words?.[0] ? words : null)
  return parts ? Number(parts[1] ?? 0) * 3600 + Number(parts[2] ?? 0) * 60 + Number(parts[3] ?? 0) : undefined
}

export function timeText(seconds: number): string {
  const [hours, minutes] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60]
  const tail = String(seconds % 60).padStart(2, '0')
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${tail}` : `${minutes}:${tail}`
}

/** The video a YouTube address leads to, and the second it asks to start at. */
export function youtubeOf(url: string): { video: string; start?: number } | undefined {
  if (!URL.canParse(url)) return undefined
  const { hostname, pathname, searchParams } = new URL(url)
  const host = hostname.replace(/^(www|m|music)\./, '')
  const [, first = '', second = ''] = pathname.split('/')
  const video =
    host === 'youtu.be' ? first
    : host !== 'youtube.com' && host !== 'youtube-nocookie.com' ? ''
    : first === 'watch' ? (searchParams.get('v') ?? '')
    : ['embed', 'shorts', 'live', 'v'].includes(first) ? second : ''
  if (!/^[\w-]{11}$/.test(video)) return undefined
  return { video, start: parseTime(searchParams.get('t') ?? searchParams.get('start') ?? '') }
}

/** Whether two addresses lead to the same: those that YouTube shares carry things of their own. */
export function sameAddress(a: string, b: string): boolean {
  const [one, other] = [youtubeOf(a), youtubeOf(b)]
  return one && other ? one.video === other.video && (one.start ?? 0) === (other.start ?? 0) : a === b
}

/** Where a song begins: what is written for it, or else what its address says. */
export const startOf = ({ start, url }: Media): number => start ?? (url ? youtubeOf(url)?.start : undefined) ?? 0

/** Everything an image or a song can be found by: title, file name, tags, and whoever and wherever it belongs to. */
export function mediaWords({ media, npcs, players, pages }: Campaign, findNames: NameFinder): Map<Id, string[]> {
  const words = new Map(Object.values(media).map((m) => [m.id, [m.title, ...m.tags, ...(m.file ? [m.file.split('/').at(-1)!] : [])]]))
  const add = (id: Id | undefined, names: string[]) => void (id && words.get(id)?.push(...names))
  const fromText = (body: string, names: string[]) => {
    for (const { kind, id } of linksFrom(body, findNames)) {
      if (kind === 'image' || kind === 'song') add(id, names)
      else if (kind === 'scene') id.split('+').forEach((m) => add(m, names))
    }
  }
  for (const npc of Object.values(npcs)) {
    const names = [npc.name, ...npc.aliases]
    for (const portrait of [npc.portrait, ...(npc.forms ?? []).map((f) => f.portrait)]) add(portrait, names)
    fromText(npc.notes, names)
  }
  for (const player of players) for (const portrait of [player.portrait, ...(player.forms ?? []).map((f) => f.portrait)]) add(portrait, [player.name])
  for (const page of Object.values(pages)) if (page.kind === 'place') fromText(page.body, [page.title])
  return words
}
