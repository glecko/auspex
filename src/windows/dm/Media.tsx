import { useMemo, useRef, useState, type MouseEvent } from 'react'
import { isVideo, mediaWords, parseTime, startOf, timeText, youtubeOf } from '../../core/media'
import { PAGE_KINDS, type Id, type Media } from '../../core/model'
import { sessionMedia } from '../../core/search'
import { fuzzyScore } from '../../core/text'
import { imageOnTv } from '../../core/tvView'
import { es } from '../../ui/strings'
import { useApp } from './app'
import { AddByName, Chips, Field, FileButton, MEDIA_FILES, TextField, dropFiles, useAddMedia, type Option } from './Fields'
import { Icon } from './Icon'
import { SceneCard, SongButton, ToTv } from './Text'

const isLink = (text: string) => /^https?:\/\/\S+$/.test(text)

/** While planning: every image and song of the campaign. */
export function MediaScreen() {
  const { look, create, say } = useApp()
  const addMedia = useAddMedia()
  const show = (ids: Id[]) => ids.length > 1 ? look({ type: 'several', ids }) : undefined
  const add = async (files: File[]) => {
    const added = await addMedia(files)
    const [first] = added
    if (added.length > 1) show(added)
    else if (first) look({ type: files[0]!.type.startsWith('audio/') ? 'song' : 'image', id: first })
  }
  const addLink = (text: string) => {
    const url = text.trim()
    if (!isLink(url)) return say(es.edit.notALink)
    const { id, title } = create.song(url)
    void title.then(() => look({ type: 'song', id }))
  }
  return (
    <section
      className="pane media-screen" tabIndex={-1} {...dropFiles((files) => void add(files))}
      onPaste={(e) => {
        const files = [...e.clipboardData.files]
        const text = e.clipboardData.getData('text/plain').trim()
        if (files.length > 0) void add(files)
        else if (isLink(text) && !(e.target as HTMLElement).matches('input')) addLink(text)
      }}
    >
      <div className="media-add">
        <FileButton label={es.edit.addMedia} accept={MEDIA_FILES} onFiles={(files) => void add(files)} />
        <AddByName label={es.edit.addLink} placeholder={es.edit.linkHint} onCreate={addLink} />
      </div>
      <p className="hint media-hint">{es.edit.mediaHint}</p>
      <MediaBrowser all />
    </section>
  )
}

/** Music and TV image. During a session, only what belongs to it unless widened. */
export function MediaBrowser({ all = false }: { all?: boolean }) {
  const { state, findNames, look, looks, unlook, thumbUrl } = useApp()
  const { campaign } = state
  const [widened, setWidened] = useState(false)
  const [filter, setFilter] = useState('')
  const everywhere = all || widened
  const own = useMemo(() => sessionMedia(state, campaign.currentSession, findNames), [campaign, findNames])
  const words = filter.trim().split(/\s+/).filter(Boolean)
  const searching = words.length > 0
  const known = useMemo(() => (searching ? mediaWords(campaign, findNames) : undefined), [searching, campaign, findNames])
  const media = Object.values(campaign.media).filter(
    (m) => (everywhere || own.has(m.id)) && words.every((w) => known?.get(m.id)?.some((t) => fuzzyScore(w, t) > 0)),
  )
  const isPortrait = (tags: string[]) => tags.includes('retrato')
  const images = media.filter((m) => m.kind === 'image')
  const songs = media.filter((m) => m.kind === 'song')
  const groups = [images.filter((m) => !isPortrait(m.tags)), images.filter((m) => isPortrait(m.tags))]
  const onTv = imageOnTv(state)

  // Planning, several can be chosen to change their tags at once, as files are in Windows.
  const inOrder = [...songs, ...groups.flat()].map((m) => m.id)
  const item = all ? looks[0] : undefined
  const chosen: Id[] = item?.type === 'several' ? item.ids : item?.type === 'image' || item?.type === 'song' ? [item.id] : []
  const anchor = useRef<Id>(null)
  const show = (ids: Id[]) => {
    const [id] = ids
    if (!id) unlook()
    else if (ids.length > 1) look({ type: 'several', ids })
    else look({ type: campaign.media[id]!.kind, id })
  }
  const choose = (e: MouseEvent, id: Id) => {
    const from = inOrder.indexOf(anchor.current ?? chosen[0] ?? '')
    if (all && e.shiftKey && from >= 0) {
      const to = inOrder.indexOf(id)
      return show(inOrder.slice(Math.min(from, to), Math.max(from, to) + 1))
    }
    anchor.current = id
    if (all && e.ctrlKey) show(chosen.includes(id) ? chosen.filter((other) => other !== id) : [...chosen, id])
    else show([id])
  }

  return (
    <div className="scene">
      <div className="scene-filter">
        <input value={filter} placeholder={es.scene.filter} aria-label={es.scene.filter} spellCheck={false} onChange={(e) => setFilter(e.target.value)} />
        {!all && (
          <div className="segmented" role="group">
            <button data-mark aria-pressed={!widened} onClick={() => setWidened(false)}>
              {es.scene.here}
            </button>
            <button data-mark aria-pressed={widened} onClick={() => setWidened(true)}>
              {es.scene.everywhere}
            </button>
          </div>
        )}
        {all && searching && media.length > 1 && (
          <button className="quiet" data-mark onClick={() => show(inOrder)}>{es.scene.chooseAll(media.length)}</button>
        )}
      </div>
      {media.length === 0 && <p className="hint">{es.scene.empty}</p>}
      {songs.length > 0 && (
        <section className="songs" data-all={all} aria-label={es.scene.music}>
          {songs.map((s) => all ? (
            <span key={s.id} className="song-row" aria-current={chosen.includes(s.id)}>
              <SongButton id={s.id} label="" />
              <a data-mark role="link" tabIndex={0} title={s.title} onClick={(e) => choose(e, s.id)}>{s.title}</a>
            </span>
          ) : <SongButton key={s.id} id={s.id} label={s.title} />)}
        </section>
      )}
      {groups.map((group, i) => (
        <section key={i} className="images" data-portraits={i === 1} aria-label={es.scene.images}>
          {group.map((m) => (
            <figure key={m.id} data-live={onTv === m.id} aria-current={chosen.includes(m.id)}>
              <a data-mark role="link" tabIndex={0} title={m.title} onClick={(e) => choose(e, m.id)}>
                <img src={thumbUrl(m.id)} alt={m.title} loading="lazy" />
                {isVideo(m) && <span className="is-video"><Icon name="play" /></span>}
              </a>
              <figcaption>{m.title}</figcaption>
              <ToTv image={m.id} />
            </figure>
          ))}
        </section>
      ))}
    </div>
  )
}

/** The tags that all of them have. Whatever is added or taken off changes in every one. */
export function Tags({ ids }: { ids: Id[] }) {
  const { state, dispatch } = useApp()
  const { media, pages } = state.campaign
  const all = ids.flatMap((id) => (media[id] ? [media[id]] : []))
  const options = useMemo((): Option[] => {
    const found = new Map<string, string | undefined>()
    for (const { tags } of Object.values(media)) for (const tag of tags) found.set(tag, undefined)
    for (const page of Object.values(pages).sort((a, b) => PAGE_KINDS.indexOf(a.kind) - PAGE_KINDS.indexOf(b.kind) || (b.number ?? 0) - (a.number ?? 0))) {
      if (page.kind === 'session') found.set(es.sessionTag(page.number!), page.title)
      else if (page.kind === 'module' || page.kind === 'place') found.set(page.title, es.kinds[page.kind])
    }
    return [...found].map(([value, hint]) => ({ value, hint }))
  }, [media, pages])
  const shared = all[0]?.tags.filter((tag) => all.every((m) => m.tags.includes(tag))) ?? []
  const some = [...new Set(all.flatMap((m) => m.tags))].filter((tag) => !shared.includes(tag))
  return (
    <Field label={es.edit.tags} wide>
      <Chips
        values={shared} options={options} add={es.edit.addTag} free
        onChange={(tags) => {
          const tag = tags.find((t) => !shared.includes(t)) ?? shared.find((t) => !tags.includes(t))
          if (tag) dispatch({ type: 'media/tag', media: ids, tag, on: tags.includes(tag) })
        }}
      />
      {some.length > 0 && <p className="hint">{es.edit.someTags(some)}</p>}
    </Field>
  )
}

/** A song while planning: its name, where it begins and what it belongs to. */
export function SongCard({ id }: { id: Id }) {
  const { state, dispatch } = useApp()
  const { music } = state.live
  const song = state.campaign.media[id]
  if (!song) return null
  const change = (patch: Partial<Pick<Media, 'title' | 'start'>>) => dispatch({ type: 'media/change', media: id, patch, typing: true })
  return (
    <div className="media-card">
      <div className="heading-line">
        <TextField heading required label={es.plan.name} value={song.title} onChange={(title) => change({ title })} />
        <SongButton id={id} label={music.song === id && music.playing ? es.music.pause : es.music.play} />
      </div>
      {song.url && (
        <p><a className="to-web" data-mark role="link" tabIndex={0} onClick={() => void window.auspex.openLink(song.url!)}>{song.url}</a></p>
      )}
      {song.url && !youtubeOf(song.url) && <p className="hint">{es.edit.notYoutube}</p>}
      <div className="fields">
        <TextField
          label={es.edit.start} value={startOf(song) ? timeText(startOf(song)) : ''} placeholder="0:00"
          onChange={(text) => {
            const start = text ? parseTime(text) : 0
            // Zero is only worth writing when the address itself says something else.
            if (start !== undefined) change({ start: start || (song.url && youtubeOf(song.url)?.start ? 0 : undefined) })
          }}
        />
        <Tags ids={[id]} />
      </div>
    </div>
  )
}

/** Several at once: only what can be the same for all of them. */
export function SeveralCard({ ids }: { ids: Id[] }) {
  const { state, thumbUrl, say } = useApp()
  const { media } = state.campaign
  const all = ids.flatMap((id) => (media[id] ? [media[id]] : []))
  const images = all.filter((m) => m.kind === 'image')
  const songs = all.filter((m) => m.kind === 'song')
  const [image, song] = [images[0], songs[0]]
  const scene = all.length === 2 && image && song ? `${image.id}+${song.id}` : undefined
  return (
    <div className="media-card">
      <h1>{es.scene.chosen(all.length)}</h1>
      <ul className="chosen-media">
        {images.map((m) => <li key={m.id}><img src={thumbUrl(m.id)} alt={m.title} title={m.title} loading="lazy" /></li>)}
        {songs.map((m) => <li key={m.id}><span title={m.title}><Icon name="note" />{m.title}</span></li>)}
      </ul>
      <div className="fields"><Tags ids={ids} /></div>
      {scene && image && (
        <section className="as-scene">
          <h2 className="band-title">{es.scene.together}</h2>
          <SceneCard id={scene} label={image.title} handlers={{ stacked: true, onPage: () => {}, onCheck: () => {} }} />
          <button
            className="quiet" data-mark
            onClick={() => void navigator.clipboard.writeText(`[${image.title.replace(/[\[\]\n]/g, ' ')}](scene:${scene})`).then(() => say(es.scene.copied))}
          >
            <Icon name="copy" />
            {es.scene.copyLink}
          </button>
        </section>
      )}
    </div>
  )
}
