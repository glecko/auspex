import type { ReactNode } from 'react'
import { powerReference } from '../../../wod_system/src/rules'
import { es } from '../../ui/strings'
import { useApp, type Look } from './app'
import { LookCard } from './Cards'
import { DayPlan } from './Calendar'
import { CombatPanel } from './Combat'
import { Icon } from './Icon'
import { Ledger } from './Ledger'
import { SessionNotes } from './Notes'
import { MediaBrowser } from './Media'
import { FightRecruit } from './Fights'
import { TextIndex } from './Index'
import { byName } from './People'
import { Sheet } from './Players'

/** The right side: what belongs to the screen, or whatever was looked up, on top of it until closed. */
export function Desk() {
  const { state, mode, screen, looks, unlook, player, ledger } = useApp()
  const { campaign } = state

  const own = (): { panel: ReactNode } | { first: Look | undefined } => {
    switch (screen) {
      case 'scene':
        return { panel: <MediaBrowser /> }
      case 'players':
        return { panel: ledger ? <Ledger /> : <Sheet key={player} /> }
      case 'combat':
        return { panel: <CombatPanel /> }
      case 'fights':
        return { panel: <FightRecruit /> }
      case 'statistics':
        return { panel: null }
      case 'texts':
        return { panel: <TextIndex /> }
      case 'calendar':
        return { panel: <DayPlan /> }
      case 'npcs': {
        const id = Object.values(campaign.npcs).toSorted(byName)[0]?.id
        return { first: id ? { type: 'npc', id } : undefined }
      }
      case 'media': {
        const image = Object.values(campaign.media).find((m) => m.kind === 'image')
        return { first: image && { type: 'image', id: image.id } }
      }
    }
  }
  const base = own()
  const reference = looks.at(-1)
  const power = reference?.type === 'power' ? reference : undefined
  const underlying = power ? looks.slice(0, -1) : looks
  const top = underlying.at(-1) ?? ('first' in base ? base.first : undefined)
  const canClose = underlying.length > 1 || (underlying.length === 1 && 'panel' in base)

  return (
    // Only the screen's own panel, such as the list of texts, with nothing looked at over it.
    <aside className="desk" data-own={!top && !power}>
      <div className="desk-body" hidden={Boolean(power)} key={top ? ('id' in top ? top.id : JSON.stringify(top)) : `${screen}-${ledger || player}`}>
        {canClose && (
          <button className="quiet look-back" onClick={unlook}>
            <Icon name="back" />
            <LookName item={underlying.at(-2)} />
          </button>
        )}
        {top ? <LookCard item={top} /> : 'panel' in base && base.panel}
      </div>
      {power && (
        <div className="desk-body" key={power.key}>
          <button className="quiet look-back" onClick={unlook}>
            <Icon name="back" />
            <LookName item={top} />
          </button>
          <LookCard item={power} />
        </div>
      )}
      {mode === 'session' && screen === 'scene' && <SessionNotes />}
    </aside>
  )
}

function LookName({ item }: { item: Look | undefined }) {
  const { state, screen, player, ledger } = useApp()
  const { campaign } = state
  if (!item) return screen === 'players' && !ledger ? campaign.players.find((p) => p.id === player)?.name : es.screens[screen]
  switch (item.type) {
    case 'power':
      return powerReference(item.key)?.power.name
    case 'npc':
      return campaign.npcs[item.id]?.name
    case 'image':
    case 'song':
      return campaign.media[item.id]?.title
    case 'print':
      return campaign.pages[item.id]?.title
    case 'export':
      return es.print.export
    case 'who':
      return item.label
    case 'several':
      return es.scene.chosen(item.ids.length)
    case 'odds':
      return item.check.traits.join(' + ')
    case 'rules':
      return es.settings.houseRules
  }
}
