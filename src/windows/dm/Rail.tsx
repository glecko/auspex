import { useEffect, useRef, useState } from 'react'
import { startOf } from '../../core/media'
import { actingIn } from '../../core/creatures'
import { TV_PLAYER_ITEMS } from '../../core/model'
import { imageOf } from '../../core/summons'
import { rules } from '../../../wod_system/src/rules'
import { es } from '../../ui/strings'
import { TvStage } from '../shared/TvStage'
import { SCREENS, useApp, type Mode, type Screen } from './app'
import { Stepper } from './Fields'
import { FilesNotice } from './Files'
import { Icon, type IconName } from './Icon'
import { useMusic } from './music'

const ICONS: Record<Screen, IconName> = {
  scene: 'book', players: 'people', combat: 'swords', texts: 'book', npcs: 'present', media: 'picture', calendar: 'calendar', fights: 'swords', statistics: 'bars',
}
const MODES: Mode[] = ['session', 'plan']

/** The menu, always in the same place: where to go, what the players see and hear, and the settings. */
export function Rail({ onHelp, onReview }: { onHelp: () => void; onReview: () => void }) {
  const { state, mode, setMode, screen, go } = useApp()
  const { combat } = state.live
  const acting = combat?.phase === 'running' ? actingIn(combat) : undefined
  return (
    <nav className="rail">
      <div className="segmented modes" role="group" title="Ctrl M">
        {MODES.map((m) => (
          <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>
            {es.modes[m]}
          </button>
        ))}
      </div>
      <ul className="screens">
        {SCREENS[mode].map((s, i) => (
          <li key={s}>
            <button aria-current={screen === s} data-live={s === 'combat' && combat !== null} title={`${i + 1}`} onClick={() => go(s)}>
              <Icon name={ICONS[s]} />
              <span>
                {es.screens[s]}
                {s === 'combat' && combat && acting && <small>{es.combat.round(combat.round)}, {acting.name}</small>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <FilesNotice onOpen={onReview} />
      <Stage />
      <Settings onHelp={onHelp} />
    </nav>
  )
}

/** Exactly what the players see, and what is playing. */
function Stage() {
  const { state, snapshot, dispatch, mediaUrl, look, mode, go, volume, setVolume } = useApp()
  const { tv, music, combat } = state.live
  const fighting = combat?.phase === 'running'
  const imageId = fighting ? combat.image : tv.image
  const image = imageId ? imageOf(state.campaign, imageId) : undefined
  const song = music.song ? state.campaign.media[music.song] : undefined
  const progress = useMusic(song?.file ? mediaUrl(song.id) : null, music.playing, song ? startOf(song) : 0, volume)
  const { tvView, tvConnected, tvShape } = snapshot
  const rule = tvView.mode === 'rule' ? tv.rule : undefined
  const [rulePages, setRulePages] = useState(1)
  const showing = tvView.mode === 'rule' ? tvView.title : tvView.mode === 'statistics' ? es.screens.statistics : tv.blank ? es.tv.black : fighting ? es.tv.order : (image?.title ?? es.tv.nothing)
  const page = rule && Math.min(rule.page, rulePages - 1)
  return (
    <div className="stage">
      <section className="stage-tv">
        <button
          className="monitor" data-live={tvConnected && tvView.mode !== 'black'} title={showing}
          onClick={() => tvView.mode === 'statistics' ? mode === 'session' && go('statistics') : rule ? look({ type: 'power', key: rule.key }, true) : imageId && look({ type: 'image', id: imageId })}
          style={{ aspectRatio: tvShape, maxWidth: `${9 * tvShape}rem` }}
        >
          <TvStage view={tvView} shape={tvShape} onRulePages={setRulePages} />
        </button>
        <small>{tvConnected ? es.tv.onTv : es.tv.off}</small>
        <b>{showing}</b>
        <span className="stage-actions">
          {rule && page !== undefined && rulePages > 1 && (
            <span className="stage-rule-pages">
              <button className="tool" disabled={page === 0} title={es.tv.rulePrevious} aria-label={es.tv.rulePrevious}
                onClick={() => dispatch({ type: 'tv/rulePage', key: rule.key, page: page - 1 })}>
                <Icon name="back" />
              </button>
              <small>{page + 1} / {rulePages}</small>
              <button className="tool" disabled={page >= rulePages - 1} title={es.tv.ruleNext} aria-label={es.tv.ruleNext}
                onClick={() => dispatch({ type: 'tv/rulePage', key: rule.key, page: page + 1 })}>
                <Icon name="forward" />
              </button>
            </span>
          )}
          {tvConnected ? (
            (tv.blank || tvView.mode !== 'black') && (
              <button className="quiet" onClick={() => dispatch({ type: 'tv/blank' })}>
                {tv.blank ? es.tv.unblank : es.tv.blank}
              </button>
            )
          ) : (
            <button className="quiet connect" onClick={() => void window.auspex.toggleTv()}>
              {es.tv.connect}
            </button>
          )}
          {(rule || tv.statistics || imageId) && !tv.blank && (
            <button className="quiet" onClick={() => dispatch({ type: 'tv/clear' })}>
              {es.tv.remove}
            </button>
          )}
        </span>
      </section>
      <section className="stage-music" data-live={music.playing}>
        <button
          className="stage-play" disabled={!song} title={music.playing ? es.music.pause : es.music.play} aria-label={music.playing ? es.music.pause : es.music.play}
          onClick={() => dispatch({ type: 'music/toggle' })}
        >
          <Icon name={music.playing ? 'pause' : 'play'} />
        </button>
        <b>{song?.title ?? es.music.none}</b>
        <span className="progress">
          <i style={{ transform: `scaleX(${song?.file ? progress : 0})` }} />
        </span>
        <input type="range" min="0" max="1" step="0.02" value={volume} aria-label={es.music.volume} title={es.music.volume} onChange={(e) => setVolume(Number(e.target.value))} />
      </section>
    </div>
  )
}

function Settings({ onHelp }: { onHelp: () => void }) {
  const { state, snapshot, dispatch, look } = useApp()
  const { tv, tvAlways, limitStartingAbilities, startingResolucion } = state.live.settings
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      setOpen(false)
    }
    const onPointer = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onPointer)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onPointer)
    }
  }, [open])

  return (
    <div className="rail-end" ref={box}>
      <button className="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="gear" />
        {es.settings.title}
      </button>
      <button className="quiet" title={es.keys.title} aria-label={es.keys.title} onClick={onHelp}>
        <Icon name="keyboard" />
      </button>
      {open && (
        <div className="popover settings" role="dialog" aria-label={es.settings.title}>
          <h2>{es.settings.players}</h2>
          {TV_PLAYER_ITEMS.map((item) => (
            <label key={item}>
              <input type="checkbox" checked={tv[item]} onChange={() => dispatch({ type: 'settings/tv', item })} />
              {es.settings.items[item]}
            </label>
          ))}
          <label className="apart">
            <input type="checkbox" checked={tvAlways} onChange={() => dispatch({ type: 'settings/tv', item: 'always' })} />
            {es.settings.always}
          </label>
          {snapshot.tvConnected && (
            <button className="quiet" onClick={() => void window.auspex.toggleTv()}>
              {es.tv.disconnect}
            </button>
          )}
          <h2 className="apart">{es.settings.rules}</h2>
          <div className="settings-row">
            <Stepper
              label={es.settings.startingResolucion} value={startingResolucion} usual={rules.resolucion.start}
              onChange={(value) => dispatch({ type: 'settings/startingResolucion', value: value ?? rules.resolucion.start })}
            />
            <span>{es.settings.startingResolucion}</span>
          </div>
          <label>
            <input type="checkbox" checked={limitStartingAbilities} onChange={(e) => dispatch({ type: 'settings/startingAbilities', enabled: e.target.checked })} />
            {es.settings.limitStartingAbilities(rules.creation.abilityBeforeFreebies)}
          </label>
          <button
            className="quiet settings-rules"
            onClick={() => {
              setOpen(false)
              look({ type: 'rules' }, true)
            }}
          >
            <Icon name="scroll" />
            {es.settings.houseRules}
          </button>
          <p className="apart settings-campaign">
            <b>{state.campaign.name}</b>
            <small>{snapshot.folder}</small>
            <button className="quiet" onClick={() => void window.auspex.close()}>
              {es.settings.campaign}
            </button>
          </p>
        </div>
      )}
    </div>
  )
}
