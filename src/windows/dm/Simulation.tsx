import { useEffect, useMemo, useState } from 'react'
import { fightStats, playerStats } from '../../core/creatures'
import type { Fight } from '../../core/model'
import { formsOf, startingForm } from '../../../wod_system/src/creatures'
import { fighterSheet, type Entrant } from '../../../wod_system/src/fighter'
import { simulation, type Report, type Simulation } from '../../../wod_system/src/simulate'
import { es } from '../../ui/strings'
import { useApp } from './app'
import { Segments } from './Fields'

/** Enough for the chances to be right to within some three points. */
const FIGHTS = 1000
/** Milliseconds of work before letting the window breathe. */
const BATCH = 10
/** How many players falling are told apart. */
const MOST_FALLEN = 3
/** Up to this chance, what is not always shown is left out. */
const UNLIKELY = 0.01

interface Found {
  sim: Simulation
  report: Report
  /** Of what was asked before, until there is something new. */
  old: boolean
  busy: boolean
}

/** Fights it out a little at a time. Until there is something new to show, what was found before stays. */
function useSimulation(entrants: Entrant[], together: boolean): Found | undefined {
  // The state and the rules arrive anew with every change in the app. Only one that shows on the sheets starts it again.
  const asked = JSON.stringify(entrants.map(fighterSheet))
  const [found, setFound] = useState<Found>()
  useEffect(() => {
    const sim = simulation(entrants, together)
    // Unlike a timer, which would wait for some milliseconds every time.
    const { port1, port2 } = new MessageChannel()
    let done = 0
    /** Sides whose advice has been shown, once the chances have. */
    let shown = -1
    const step = () => {
      const until = performance.now() + BATCH
      let busy = true
      do {
        if (done < FIGHTS) {
          sim.run(1)
          done++
        } else busy = sim.seek()
      } while (busy && performance.now() < until)
      if (done === FIGHTS) {
        const report = sim.report()
        const advised = report.first.filter((f) => f.advice).length
        if (!busy || advised > shown) {
          shown = advised
          setFound({ sim, report, old: false, busy })
        }
      }
      if (busy) port2.postMessage(null)
    }
    setFound((before) => before && { ...before, old: true, busy: true })
    port1.onmessage = step
    port2.postMessage(null)
    return () => port1.close()
  }, [asked, together])
  return found
}

/** Who wins, who falls and whom to go for first, after fighting it many times. */
export function FightSimulation({ fight }: { fight: Fight }) {
  const { state } = useApp()
  const { players, npcs } = state.campaign
  const { settings } = state.live
  const [together, setTogether] = useState(false)
  const [reinforced, setReinforced] = useState(false)
  const reinforcements = fight.enemies.some((e) => e.reinforcement)
  const { entrants, sheetless } = useMemo(() => {
    const taking = fight.enemies.filter((e) => reinforced || !e.reinforcement).flatMap((e) => (npcs[e.npc] ? [{ ...e, npc: npcs[e.npc]! }] : []))
    const known = taking.filter(({ npc }) => Object.keys(npc.stats?.traits ?? {}).length > 0)
    return {
      sheetless: [...new Set(taking.filter((e) => !known.includes(e)).map(({ npc }) => npc.name))],
      entrants: [
        ...players.map((p): Entrant => {
          const stats = playerStats(p, settings)
          return { name: p.name, ours: true, player: true, kind: 'cainita', stats, forms: p.forms, form: startingForm(formsOf(stats, p.forms)), generation: p.generation, hidden: p.hiddenCombatPowers }
        }),
        ...known.map(({ npc, ally, form, by, boost }): Entrant => {
          const stats = fightStats({ players, npcs }, npc, { by, boost })
          return {
            name: npc.name, ours: !!ally, player: false, kind: npc.kind, stats, forms: npc.forms, form: startingForm(formsOf(stats, npc.forms), form),
            generation: npc.generation, breed: npc.breed, hidden: npc.hiddenCombatPowers,
          }
        }),
      ],
    }
  }, [fight.enemies, npcs, players, settings, reinforced])
  const found = useSimulation(entrants, together)
  if (players.length === 0 || fight.enemies.length === 0) return null

  const allies = entrants.some((e) => e.ours && !e.player)
  const able = entrants.some((e) => !e.ours)
  const undecided = (found?.report.undecided ?? 0) > UNLIKELY
  const { uncounted = [], missing = [], unknown = [], unarmed = [] } = found?.sim.omissions ?? {}
  return (
    <section className="simulation" aria-label={es.simulation.title} aria-busy={!found || found.busy}>
      <div className="simulation-options">
        <Segments label={es.simulation.targets} options={es.simulation.targeting} value={together ? 'together' : 'apart'} onChange={(v) => setTogether(v === 'together')} />
        {reinforcements && (
          <Segments label={es.simulation.reinforcements} options={es.simulation.reinforcing} value={reinforced ? 'with' : 'without'} onChange={(v) => setReinforced(v === 'with')} />
        )}
      </div>
      {!able ? <p className="hint">{es.simulation.noEnemies}</p> : !found ? <p className="hint">{es.simulation.working}</p> : (
        <div className="simulation-found" data-old={found.old}>
          <ul className="simulation-chances">
            <li><b>{es.simulation.chance(found.report.wins)}</b> {allies ? es.simulation.oursWin : es.simulation.playersWin}</li>
            {found.report.fallen.slice(0, MOST_FALLEN).map((chance, i) => (i === 0 || chance > UNLIKELY) && (
              <li key={i}><b>{es.simulation.chance(chance)}</b> {es.simulation.fall(i + 1)}</li>
            ))}
            <li><b>{es.simulation.chance(found.report.allDead)}</b> {es.simulation.allDead(allies)}</li>
          </ul>
          {found.report.first.length > 0 && (
            <div className="simulation-first">
              <h3>{es.simulation.first}</h3>
              <dl>
                {found.report.first.map(({ ours, advice }) => (
                  <div key={String(ours)}>
                    <dt>{ours ? es.simulation.ours(allies) : es.simulation.theirs}</dt>
                    {!advice ? <dd>{es.simulation.working}</dd> : advice.names.length === 0 ? <dd>{es.simulation.anyone}</dd> : (
                      <dd><b>{es.simulation.either(advice.names)}</b> {es.simulation.thatWay(ours, es.simulation.chance(advice.wins))}</dd>
                    )}
                  </div>
                ))}
              </dl>
            </div>
          )}
          {(undecided || sheetless.length + unarmed.length > 0) && (
            <ul className="simulation-notes">
              {undecided && <li>{es.simulation.undecided(found.report.undecided)}</li>}
              {sheetless.length > 0 && <li>{es.simulation.sheetless(sheetless)}</li>}
              {unarmed.length > 0 && <li>{es.simulation.unarmed(unarmed)}</li>}
            </ul>
          )}
          {uncounted.length + missing.length + unknown.length > 0 && (
            <details className="simulation-uncounted">
              <summary data-mark>{es.simulation.uncounted}</summary>
              <ul className="simulation-notes">
                {missing.map(({ name, traits }) => <li key={name}>{es.simulation.missing(name, traits)}</li>)}
                {unknown.map(({ name, traits }) => <li key={name}>{es.simulation.unknown(name, traits)}</li>)}
              </ul>
              <dl>
                {uncounted.map(({ name, powers }) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{powers.join(', ')}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
        </div>
      )}
    </section>
  )
}
