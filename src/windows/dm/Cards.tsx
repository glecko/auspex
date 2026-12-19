import { useState } from 'react'
import { formPortrait, npcStats } from '../../core/creatures'
import { isVideo } from '../../core/media'
import { mentionsOf } from '../../core/mentions'
import type { Id } from '../../core/model'
import { appRules } from '../../core/rules'
import { activeForm, formStats, formsOf, ownedPowers, shieldOf, startingResolucion } from '../../../wod_system/src/creatures'
import type { FormKey } from '../../../wod_system/src/model'
import { rules } from '../../../wod_system/src/rules'
import { otherTraits, sheetOf, virtuesOf } from '../../../wod_system/src/traits'
import { es } from '../../ui/strings'
import { useApp, type Look } from './app'
import { TextField } from './Fields'
import { Icon } from './Icon'
import { SeveralCard, SongCard, Tags } from './Media'
import { Odds } from './Odds'
import { NpcEditor, kindOf } from './People'
import { Powers } from './Powers'
import { PowerReferenceCard } from './PowerReference'
import { ExportCard, PrintCard } from './Printing'
import { Blocks, ToTv, type TextHandlers } from './Text'
import { SheetBand } from './Traits'

/** What was looked up, on top of the tab underneath. */
export function LookCard({ item }: { item: Look }) {
  switch (item.type) {
    case 'power':
      return <PowerReferenceCard reference={item.key} />
    case 'npc':
      return <NpcCard key={item.id} id={item.id} />
    case 'image':
      return <ImageCard id={item.id} />
    case 'song':
      return <SongCard key={item.id} id={item.id} />
    case 'several':
      return <SeveralCard ids={item.ids} />
    case 'print':
      return <PrintCard key={item.id} id={item.id} />
    case 'export':
      return <ExportCard />
    case 'who':
      return <WhoCard item={item} />
    case 'odds':
      return (
        <div className="look-odds">
          <Odds check={item.check} />
        </div>
      )
    case 'rules':
      return <HouseRules />
  }
}

/** Asked once for each mention. */
function WhoCard({ item: { label, among, settle } }: { item: Look & { type: 'who' } }) {
  const { state, thumbUrl, look, say } = useApp()
  const { npcs } = state.campaign
  return (
    <div className="media-card">
      <h1>{es.npc.who(label)}</h1>
      <ul className="people">
        {among.flatMap((id) => npcs[id] ?? []).map((npc) => (
          <li key={npc.id}>
            <button
              data-mark
              onClick={() => {
                settle?.(npc.id)
                if (settle) say(es.npc.settled(npc.name), true)
                look({ type: 'npc', id: npc.id })
              }}
            >
              <span className="face">{npc.portrait && <img src={thumbUrl(npc.portrait)} alt="" />}</span>
              <span>
                <b>{npc.name}</b>
                <small>{kindOf(npc)}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The house rules, which are the same for every campaign. */
function HouseRules() {
  const handlers = useStackedHandlers()
  return (
    <div className="person-notes house-rules">
      <Blocks body={appRules.document} handlers={handlers} />
    </div>
  )
}

function useStackedHandlers(): TextHandlers {
  const { open, look } = useApp()
  return { stacked: true, onPage: (id) => open(id), onCheck: (check) => look({ type: 'odds', check }, true) }
}

function NpcCard({ id }: { id: Id }) {
  const { state, mediaUrl, mode, screen, editing, edit, look, open, dispatch, findNames } = useApp()
  const npc = state.campaign.npcs[id]
  const handlers: TextHandlers = {
    ...useStackedHandlers(), onChange: (change) => npc && dispatch({ type: 'npc/change', npc: id, patch: { notes: change(npc.notes) } }),
  }
  const [form, setForm] = useState<FormKey | undefined>()
  // While putting a fight together, what it can do matters more than who it is.
  const fighting = screen === 'fights'
  const [showStats, setShowStats] = useState(false)
  const [showNotes, setShowNotes] = useState(false)
  // One that was just made takes an instant to arrive.
  if (!npc) return null
  if (mode === 'plan' && editing === id) return <NpcEditor npc={npc} />
  const base = npcStats(npc)
  const forms = formsOf(base, npc.forms)
  const active = activeForm(forms, form)
  const portrait = formPortrait(active, npc.forms) ?? npc.portrait
  const stats = formStats(base, active)
  const facts = [
    npc.clan ?? npc.tribe ?? es.npc.creature[npc.kind], npc.kind === 'cainita' && npc.generation && es.npc.generation(npc.generation), npc.breed, npc.auspice, npc.rank,
    npc.sire && es.npc.sire(npc.sire), npc.city && es.npc.city(npc.city), stats.faith && es.npc.faith(stats.faith),
    shieldOf(stats) > 0 && es.npc.shield(shieldOf(stats)), typeof npc.members === 'number' && es.npc.members(npc.members),
  ].filter(Boolean)
  const all = state.campaign.npcs
  const links = (label: string, ids: Id[]) => {
    const known = ids.filter((other) => all[other])
    return known.length > 0 && (
      <p className="person-links">
        <span>{label}</span>
        {known.map((other) => (
          <a key={other} data-mark role="link" tabIndex={0} onClick={() => look({ type: 'npc', id: other }, true)}>{all[other]!.name}</a>
        ))}
      </p>
    )
  }
  const groups = Object.values(all).filter((other) => Array.isArray(other.members) && other.members.includes(id)).map((other) => other.id)
  const mentions = fighting ? [] : mentionsOf(id, state.campaign, findNames)
  const leaders = Object.values(all).filter((other) => other.companions?.includes(id)).map((other) => other.id)

  return (
    <div className="person">
      <div className="person-top">
        {portrait && (
          <figure className="portrait">
            <img src={mediaUrl(portrait)} alt={npc.name} />
            <ToTv image={portrait} withText />
          </figure>
        )}
        <div className="person-body">
          <div className="heading-line">
            <h1>{npc.name}</h1>
            {mode === 'plan' && (
              <button
                className="quiet" data-mark data-edit title="E"
                onClick={() => {
                  setForm(undefined)
                  edit(id)
                }}
              >
                <Icon name="pen" />
                {es.reading.edit}
              </button>
            )}
          </div>
          <p className="person-facts">
            {facts.length > 0 && <span>{facts.join(', ')}</span>}
          </p>
          {Array.isArray(npc.members) && links(es.npc.members(npc.members.length), npc.members)}
          {links(es.npc.memberOf, groups)}
          {links(es.npc.companions, npc.companions ?? [])}
          {links(es.npc.companionOf, leaders)}
          {forms.length > 0 && (
            <div className="segmented" role="group">
              <button data-mark aria-pressed={!active} onClick={() => setForm(undefined)}>{es.npc.ownForm}</button>
              {forms.map(({ key, name }) => (
                <button key={key} data-mark aria-pressed={active?.key === key} onClick={() => setForm(key)}>{name}</button>
              ))}
            </div>
          )}
          {!fighting && (
            <div className="person-notes">
              <Blocks body={npc.notes} handlers={handlers} />
            </div>
          )}
        </div>
      </div>
      {mentions.length > 0 && (
        <p className="person-links">
          <span>{es.npc.mentions}</span>
          {mentions.map(({ kind, id }) => (
            <a key={`${kind}:${id}`} data-mark role="link" tabIndex={0} onClick={() => (kind === 'page' ? open(id) : look({ type: 'npc', id }, true))}>
              {kind === 'page' ? state.campaign.pages[id]!.title : all[id]!.name}
            </a>
          ))}
        </p>
      )}
      {(npc.stats || active || stats.faith || ownedPowers(stats).length > 0) && (
        <div className="person-stats">
          {!fighting && (
            <button className="quiet disclosure" data-mark aria-expanded={showStats} onClick={() => setShowStats(!showStats)}>
              <Icon name={showStats ? 'up' : 'down'} />
              {es.npc.stats}
            </button>
          )}
          {(fighting || showStats) && (
            <>
              <Powers powers={ownedPowers(stats)} actor={{ stats, penalty: 0, form: active }} />
              <Traits traits={stats.traits} resolucion={startingResolucion(stats)} garou={npc.kind === 'garou'} />
            </>
          )}
        </div>
      )}
      {fighting && npc.notes.trim() && (
        <div className="person-stats">
          <button className="quiet disclosure" data-mark aria-expanded={showNotes} onClick={() => setShowNotes(!showNotes)}>
            <Icon name={showNotes ? 'up' : 'down'} />
            {es.npc.description}
          </button>
          {showNotes && (
            <div className="person-notes">
              <Blocks body={npc.notes} handlers={handlers} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** The same order as a player's sheet, in figures, without what is at zero. */
function Traits({ traits, resolucion, garou }: { traits: Record<string, number>; resolucion: number; garou: boolean }) {
  const sheet = sheetOf(garou, undefined, traits)
  const list = (names: readonly string[]) => (
    <dl>
      {names.filter((t) => traits[t]).map((t) => (
        <div key={t}>
          <dt>{t}</dt>
          <dd>{traits[t]}</dd>
        </div>
      ))}
    </dl>
  )
  const any = (names: readonly string[]) => names.some((t) => traits[t])
  const others = otherTraits(traits)
  return (
    <div className="npc-traits">
      <SheetBand title={es.sheet.attributes} headings={sheet.attributes.map(({ title }) => title)}>
        {sheet.attributes.map(({ traits }) => list(traits))}
      </SheetBand>
      {sheet.abilities.some(({ traits }) => any(traits)) && (
        <SheetBand title={es.sheet.abilities} headings={sheet.abilities.map(({ title }) => title)}>
          {sheet.abilities.map(({ traits }) => list(traits))}
        </SheetBand>
      )}
      <SheetBand
        title={es.sheet.advantages}
        headings={[sheet.disciplines ? es.sheet.disciplines : es.sheet.pools(sheet.pools), es.sheet.willpower, ...(sheet.virtues ? [es.sheet.virtues] : [])]}
      >
        {[
          list([...sheet.pools, ...others]),
          <>
            {list([rules.willpower])}
            <dl>
              <div>
                <dt>{es.npc.startingResolucion}</dt>
                <dd>{resolucion}</dd>
              </div>
            </dl>
          </>,
          ...(sheet.virtues ? [list(virtuesOf(traits))] : []),
        ]}
      </SheetBand>
    </div>
  )
}

function ImageCard({ id }: { id: Id }) {
  const { state, mediaUrl, mode, dispatch } = useApp()
  const image = state.campaign.media[id]
  if (!image) return <p className="hint">{es.missing}</p>
  return (
    <figure className="image-card">
      {isVideo(image) ? <video src={mediaUrl(id)} controls /> : <img src={mediaUrl(id)} alt={image.title} />}
      <figcaption>
        {mode === 'plan' ? (
          <TextField
            heading required label={es.plan.name} value={image.title}
            onChange={(title) => dispatch({ type: 'media/change', media: id, patch: { title }, typing: true })}
          />
        ) : <h1>{image.title}</h1>}
        <ToTv image={id} withText />
        {mode === 'plan' && (
          <Tags ids={[id]} />
        )}
      </figcaption>
    </figure>
  )
}
