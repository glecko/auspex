import { useState } from 'react'
import { getActor } from '../../core/creatures'
import type { Player } from '../../core/model'
import { currentSession, xpAvailable } from '../../core/xp'
import { creationWarnings } from '../../../wod_system/src/creation'
import { CAINITE_DOTS, generationOf, maxBlood, ownedPowers, trackOf } from '../../../wod_system/src/creatures'
import { rules } from '../../../wod_system/src/rules'
import { clanDisciplinesOf, costKind, xpCost } from '../../../wod_system/src/xp'
import { es, signed } from '../../ui/strings'
import { Track } from '../shared/Track'
import { useApp } from './app'
import { AddByName, Field, PortraitPicker, Stepper, TextField } from './Fields'
import { GrantDialog } from './Grant'
import { Icon } from './Icon'
import { Powers, PowersEditor, WeaponsEditor, givenPowers } from './Powers'
import { ToTv } from './Text'
import { Learn, TraitBands, TraitRow } from './Traits'
import { Vitals } from './Vitals'

/** Everybody's state at a glance; choosing one opens the sheet. */
export function PlayerList() {
  const { state, mode, create, player, openSheet, ledger, openLedger, thumbUrl } = useApp()
  const { campaign } = state
  const session = currentSession(campaign)
  return (
    <section className="pane">
      {campaign.players.length === 0 && <p className="hint">{es.player.none}</p>}
      <ul className="party">
        {campaign.players.map((p) => {
          const { vitals, stats, condition } = getActor(state, p.id)!
          return (
            <li key={p.id}>
              <button data-mark aria-current={p.id === player && !ledger} onClick={() => openSheet(p.id)}>
                <span className="face">
                  {p.portrait && <img src={thumbUrl(p.portrait)} alt="" />}
                </span>
                <span className="party-who">
                  <b>{p.name}</b>
                  <small>{[p.clan, es.player.left(xpAvailable(campaign, p))].filter(Boolean).join(', ')}</small>
                </span>
                <span className="party-state">
                  <Track wounds={vitals.wounds} boxes={trackOf(stats).length} />
                  <span title={es.vitals.blood} data-icon="drop" data-low={vitals.blood <= 4}>
                    <Icon name="drop" />
                    {vitals.blood}
                  </span>
                  <span title={es.vitals.resolucion} data-icon="star">
                    <Icon name="star" />
                    {vitals.resolucion}
                  </span>
                </span>
                {condition.word && <span className="party-level">{condition.word}</span>}
              </button>
            </li>
          )
        })}
      </ul>
      {mode === 'plan' && <AddByName label={es.plan.newPlayer} onCreate={(name) => openSheet(create.player(name))} />}
      <button className="ledger-link" data-mark aria-current={ledger} onClick={openLedger}>
        <Icon name="scroll" />
        <span>
          <b>{es.ledger.title}</b>
          <small>{es.ledger.given(session, campaign.xp.find((a) => a.session === session)?.general ?? 0)}</small>
        </span>
      </button>
    </section>
  )
}

/** The printed sheet. While planning, who the character is can be changed in its own place. */
export function Sheet() {
  const { state, mode, player: id, openLedger, thumbUrl, dispatch, say, remove } = useApp()
  const [initial, setInitial] = useState(false)
  const [granting, setGranting] = useState(false)
  const player = state.campaign.players.find((p) => p.id === id)
  const actor = getActor(state, id)
  if (!player || !actor) return null
  const planning = mode === 'plan'
  const traits = initial ? player.start : player.stats.traits
  const available = xpAvailable(state.campaign, player)
  const generation = generationOf(player.generation)
  const clan = clanDisciplinesOf(player.clan)
  const cost = (trait: string, to: number) => xpCost(costKind(player.clan, trait), traits[trait] ?? 0, to)
  const set = (trait: string, to: number) => {
    dispatch({ type: initial ? 'player/start' : 'player/trait', player: player.id, trait, to })
    if (!initial) say(es.sheet.changed(trait, to, available - cost(trait, to)))
  }
  const powers = ownedPowers(actor.stats)
  return (
    <div className="sheet">
      <header className="sheet-head" data-planning={planning}>
        {planning ? <Identity player={player} generation={generation} /> : (
          <>
            <span className="face">
              {player.portrait && <img src={thumbUrl(player.portrait)} alt="" />}
            </span>
            <div className="sheet-name">
              <h1 title={player.fullName ?? player.name}>{player.fullName ?? player.name}</h1>
              <p>{[player.clan, es.npc.generation(generation), player.playedBy && es.player.playedBy(player.playedBy)].filter(Boolean).join(', ')}</p>
            </div>
            <Vitals actor={actor} />
          </>
        )}
        <div className="sheet-side">
          <button className="sheet-xp" data-mark data-low={available < 0} title={es.player.available} onClick={openLedger}>
            <b>{available < 0 ? signed(available) : available}</b> {es.player.xp}
          </button>
          <div className="segmented" role="group">
            {[false, true].map((start) => (
              <button key={String(start)} data-mark aria-pressed={initial === start} onClick={() => setInitial(start)}>
                {start ? es.sheet.start : es.sheet.current}
              </button>
            ))}
          </div>
          {player.portrait && !planning && <ToTv image={player.portrait} withText />}
        </div>
      </header>
      {initial && <p className="sheet-hint">{es.sheet.startHint}</p>}

      <TraitBands
        traits={traits} clan={player.clan}
        row={(trait, max = CAINITE_DOTS) => (
          <TraitRow
            key={trait} trait={trait} score={traits[trait] ?? 0} max={max}
            price={initial ? undefined : (to) => es.sheet.price(cost(trait, to))} onSet={(to) => set(trait, to)}
          />
        )}
        learn={
          <Learn
            traits={traits} clan={clan} onLearn={(trait) => set(trait, 1)}
            hint={initial ? undefined : (trait) => es.sheet.price(xpCost(costKind(player.clan, trait), 0, 1))}
          />
        }
      />

      {initial ? <InitialWarnings player={player} /> : (
        <>
          {(planning || powers.length > 0) && (
            <section className="sheet-powers">
              <h2 className="band-title">{es.sheet.powers}</h2>
              {planning ? (
                <>
                  <WeaponsEditor
                    key={`w-${player.id}`} stats={player.stats} actor={actor}
                    onChange={(patch, typing) => dispatch({ type: 'player/change', player: player.id, patch: { stats: { ...player.stats, ...patch } }, typing })}
                  />
                  <PowersEditor
                    key={player.id} powers={player.stats.powers} given={givenPowers(actor.stats)} actor={actor}
                    onChange={(next, typing) => dispatch({ type: 'player/change', player: player.id, patch: { stats: { ...player.stats, powers: next } }, typing })}
                    hidden={player.hiddenCombatPowers ?? []} onHide={(power, hide) => dispatch({ type: 'player/powerVisibility', player: player.id, power, visible: !hide })}
                  />
                </>
              ) : <Powers powers={powers} actor={actor} />}
            </section>
          )}
          <section className="sheet-notes" key={player.id}>
            <h2 className="band-title">{es.plan.notes}</h2>
            <TextField
              lines label={es.edit.onlyYou} placeholder={es.edit.playerNotes} value={player.notes ?? ''}
              onChange={(notes) => dispatch({ type: 'player/change', player: player.id, patch: { notes }, typing: true })}
            />
          </section>
          <footer className="sheet-foot">
            <button className="quiet" data-mark onClick={() => setGranting(true)}>
              <Icon name="plus" />
              {es.sheet.grant}
            </button>
            {planning && (
              <button className="quiet remove" data-mark onClick={() => remove('player', player.id, player.name)}>
                <Icon name="trash" />
                {es.edit.remove(player.name)}
              </button>
            )}
          </footer>
        </>
      )}
      {granting && <GrantDialog player={player} onClose={() => setGranting(false)} />}
    </div>
  )
}

/** Who the character is, changed in the same place where it is read. */
function Identity({ player, generation }: { player: Player; generation: number }) {
  const { dispatch } = useApp()
  const change = (patch: Partial<Omit<Player, 'id' | 'start' | 'expenses' | 'grants'>>, typing?: boolean) =>
    dispatch({ type: 'player/change', player: player.id, patch, typing })
  const clans = [...new Set([player.clan, ...Object.keys(rules.clans)])].filter(Boolean)
  return (
    <div className="identity" key={player.id}>
      <PortraitPicker value={player.portrait} name={player.name} onChange={(portrait) => change({ portrait })} />
      <TextField heading required label={es.edit.alias} value={player.name} onChange={(name) => change({ name }, true)} />
      <div className="fields">
        <TextField wide label={es.edit.fullName} value={player.fullName ?? ''} onChange={(fullName) => change({ fullName: fullName || undefined }, true)} />
        <TextField label={es.edit.playedBy} value={player.playedBy ?? ''} onChange={(playedBy) => change({ playedBy: playedBy || undefined }, true)} />
        <label className="field">
          <small>{es.plan.clan}</small>
          <select data-mark value={player.clan} onChange={(e) => change({ clan: e.target.value })}>
            <option value="">{es.plan.noClan}</option>
            {clans.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <Field label={es.plan.generation}>
          <Stepper label={es.plan.generation} value={generation} min={3} max={15} onChange={(n) => change({ generation: n })} />
        </Field>
        <Field label={es.edit.maxBlood}>
          <span className="derived">{maxBlood(generation)}</span>
        </Field>
      </div>
    </div>
  )
}

function InitialWarnings({ player }: { player: Player }) {
  const { state } = useApp()
  const warnings = creationWarnings(player, state.live.settings.limitStartingAbilities)
  if (!warnings.length) return null
  return <section className="sheet-warnings" aria-labelledby="creation-warnings">
    <h2 className="band-title" id="creation-warnings">{es.creation.title}</h2>
    <ul>
      {warnings.map((warning) => <li key={warning.kind === 'range' ? warning.trait : warning.kind}>
        <Icon name="alert" /><span>{es.creation.warning(warning)}</span>
      </li>)}
    </ul>
  </section>
}
