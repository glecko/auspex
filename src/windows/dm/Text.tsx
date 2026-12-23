import type { ReactNode } from 'react'
import type { Check } from '../../../wod_system/src/dice'
import { parseInline, settleName, splitBlocks, type Block, type Inline } from '../../core/markdown'
import type { Id } from '../../core/model'
import { sluggedPowerReference } from '../../core/rules'
import { imageOnTv } from '../../core/tvView'
import { es } from '../../ui/strings'
import { TextList } from '../shared/TextList'
import { TextTable } from '../shared/TextTable'
import { useApp } from './app'
import { Icon } from './Icon'
import { CheckLabel } from './Odds'

export interface TextHandlers {
  /** Follows a chapter, module, session or place. */
  onPage(id: Id, link: HTMLElement): void
  onCheck(check: Check, at: HTMLElement): void
  /** True when the text itself is a lookup, so that the next one stacks on top of it. */
  stacked?: boolean
  /** Keeps a change in the text that is being shown. Missing when it cannot be changed. */
  onChange?(change: (body: string) => string): void
}

/** Renders inline Markdown where every link can be used in place. */
export function Rich({ source, handlers }: { source: string; handlers: TextHandlers }) {
  const { findNames } = useApp()
  const render = (nodes: Inline[]): ReactNode =>
    nodes.map((node, i) => {
      switch (node.type) {
        case 'text':
          return node.text
        case 'strong':
          return <strong key={i}>{render(node.children)}</strong>
        case 'em':
          return <em key={i}>{render(node.children)}</em>
        case 'check':
          return (
            <button key={i} className="check" onClick={(e) => handlers.onCheck(node.check, e.currentTarget)}>
              <CheckLabel label={node.label} />
            </button>
          )
        case 'web':
          return (
            <a key={i} className="to-web" role="link" tabIndex={0} title={node.url} onClick={() => void window.auspex.openLink(node.url)}>
              {node.label}
            </a>
          )
        case 'link':
          return <Link key={i} node={node} source={source} handlers={handlers} />
      }
    })
  return render(parseInline(source, findNames))
}

function Link({ node, source, handlers }: { node: Inline & { type: 'link' }; source: string; handlers: TextHandlers }) {
  const { state, look, dispatch, setMode, go, mode, openFight, thumbUrl } = useApp()
  const { kind, id, label, unsure } = node
  switch (kind) {
    case 'page':
      return (
        <a className="to-page" role="link" tabIndex={0} onClick={(e) => handlers.onPage(id, e.currentTarget)}>
          {label}
        </a>
      )
    case 'npc':
      if (unsure) {
        const { onChange } = handlers
        const settle = onChange && ((npc: Id) => onChange((body) => settleName(body, source, unsure, label, npc)))
        return (
          <a className="to-npc unsure" role="link" tabIndex={0} onClick={() => look({ type: 'who', label, among: unsure.among, settle }, handlers.stacked)}>
            {label}
          </a>
        )
      }
      return (
        <a className="to-npc" role="link" tabIndex={0} onClick={() => look({ type: 'npc', id }, handlers.stacked)}>
          {label}
        </a>
      )
    case 'image':
      return (
        <span className="media-chip">
          <a role="link" tabIndex={0} onClick={() => look({ type: 'image', id }, handlers.stacked)}>
            <img src={thumbUrl(id)} alt="" />
            {label}
          </a>
          <ToTv image={id} />
        </span>
      )
    case 'song':
      return <SongButton id={id} label={label} />
    case 'fight': {
      const running = state.live.combat?.fight === id
      return (
        <button className="chip" onClick={() => (mode === 'plan' && !running ? openFight(id) : !state.live.combat ? dispatch({ type: 'combat/prepare', fight: id }) : mode === 'session' ? go('combat') : setMode('session'))}>
          <Icon name="swords" />
          {label}
          {running && <small>{es.reading.ongoing}</small>}
        </button>
      )
    }
    case 'scene':
      return <SceneCard id={id} label={label} handlers={handlers} />
    case 'power': {
      const entry = sluggedPowerReference(id)
      return entry ? (
        <a className="to-power" role="link" tabIndex={0} onClick={() => look({ type: 'power', key: entry.key }, true)}>{label}</a>
      ) : <>{label}</>
    }
  }
}

/** Without words when they are already beside it. */
export function SongButton({ id, label }: { id: Id; label: string }) {
  const { state, dispatch, play } = useApp()
  const { song, playing } = state.live.music
  const on = song === id && playing
  return (
    <button className="chip song-chip" data-live={on} onClick={() => (song === id ? dispatch({ type: 'music/toggle' }) : play(id))}>
      <Icon name={on ? 'pause' : 'play'} />
      {label}
    </button>
  )
}

/** The only control that ever sends something to the TV. It looks the same everywhere. */
export function TvButton({ on, withText = false, onClick }: { on: boolean; withText?: boolean; onClick: () => void }) {
  const label = on ? es.tv.onTv : es.tv.toTv
  return (
    <button className="to-tv" data-live={on} data-text={withText} title={label} aria-label={label} onClick={onClick}>
      <Icon name="tv" />
      {withText && label}
    </button>
  )
}

export function ToTv({ image, withText = false }: { image: Id; withText?: boolean }) {
  const { state, dispatch } = useApp()
  const on = imageOnTv(state) === image
  return <TvButton on={on} withText={withText} onClick={() => dispatch(on ? { type: 'tv/clear' } : { type: 'tv/show', image })} />
}

/** An image on a line of its own. */
function Picture({ id, label, handlers }: { id: Id; label: string; handlers: TextHandlers }) {
  const { look, thumbUrl } = useApp()
  return (
    <figure className="picture">
      <a role="link" tabIndex={0} title={label} onClick={() => look({ type: 'image', id }, handlers.stacked)}>
        <img src={thumbUrl(id)} alt={label} />
      </a>
      <figcaption>
        {label}
        <ToTv image={id} />
      </figcaption>
    </figure>
  )
}

/** An image and a song that belong together, written as [título](scene:imagen+canción). */
export function SceneCard({ id, label, handlers }: { id: string; label: string; handlers: TextHandlers }) {
  const { state, play, look, thumbUrl } = useApp()
  const [image = '', song = ''] = id.split('+')
  const { music } = state.live
  const on = imageOnTv(state) === image && music.song === song && music.playing
  const title = state.campaign.media[song]?.title ?? ''
  return (
    <span className="scene-card" data-live={on}>
      <a className="scene-image" role="link" tabIndex={0} onClick={() => look({ type: 'image', id: image }, handlers.stacked)}>
        <img src={thumbUrl(image)} alt={label} />
      </a>
      <button className="scene-go" onClick={() => play(song, image)}>
        <Icon name="tv" />
        <span>
          <b>{label}</b>
          <small>
            <Icon name="note" />
            {title}
          </small>
        </span>
      </button>
    </span>
  )
}

export function BlockView({ block, handlers }: { block: Block; handlers: TextHandlers }) {
  const rich = (source: string) => <Rich source={source} handlers={handlers} />
  switch (block.type) {
    case 'heading': {
      const Heading = (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const)[(block.level ?? 2) - 1] ?? 'h2'
      return <Heading>{rich(block.content[0]!)}</Heading>
    }
    case 'list':
      return <TextList block={block} rich={rich} />
    case 'readAloud':
      return (
        <blockquote lang="ca">
          {block.content.map((p, i) => (
            <p key={i}>{rich(p)}</p>
          ))}
        </blockquote>
      )
    case 'table':
      return <TextTable rows={block.rows ?? []} renderCell={rich} />
    case 'code':
      return <pre>{block.content[0]}</pre>
    case 'paragraph': {
      const image = /^\[([^\]]+)\]\(image:([^)\s]+)\)$/.exec(block.source)
      if (/^-{3,}$/.test(block.source.trim())) return <hr />
      if (image) return <Picture id={image[2]!} label={image[1]!} handlers={handlers} />
      return <p>{rich(block.content[0]!)}</p>
    }
  }
}

export const Blocks = ({ body, handlers }: { body: string; handlers: TextHandlers }) =>
  splitBlocks(body).map((block, i) => <BlockView key={i} block={block} handlers={handlers} />)
