import { useState } from 'react'
import { checkLabel } from '../../core/checks'
import { getActor } from '../../core/creatures'
import { checkOdds, type Check, type Limit } from '../../../wod_system/src/dice'
import { es } from '../../ui/strings'
import { useApp } from './app'
import { Icon } from './Icon'

const percent = (chance: number) => `${chance === 1 ? 100 : Math.min(99, Math.max(1, Math.round(chance * 100)))}%`

/** Answers one question: how likely the players are to get 1, 2 and 3 successes, each of them and between them all. */
export function Odds({ check: asked }: { check: Check }) {
  const { state } = useApp()
  const [check, setCheck] = useState(asked)
  const [source, setSource] = useState(asked)
  if (source !== asked) {
    setSource(asked)
    setCheck(asked)
  }

  const rollers = state.campaign.players.map((p) => {
    const actor = getActor(state, p.id)!
    return { id: p.id, name: p.name, traits: actor.stats.traits, penalty: actor.penalty }
  })
  const odds = checkOdds(check, rollers)
  const limited = check.limit.kind !== 'none'
  const originalLimit: Limit = asked.limit.kind === 'none' ? { kind: 'abilities' } : asked.limit
  const setDifficulty = (difficulty: number) => setCheck({ ...check, difficulty: Math.min(10, Math.max(2, difficulty)) })

  return (
    <div className="odds">
      <div className="odds-ask">
        <strong>{checkLabel(check)}</strong>
        <span className="odds-difficulty">
          <button className="quiet" title={es.odds.easier} aria-label={es.odds.easier} onClick={() => setDifficulty(check.difficulty - 1)}>
            −
          </button>
          <b>D{check.difficulty}</b>
          <button className="quiet" title={es.odds.harder} aria-label={es.odds.harder} onClick={() => setDifficulty(check.difficulty + 1)}>
            +
          </button>
        </span>
        <button
          className="quiet odds-limit"
          aria-pressed={limited}
          onClick={() => setCheck({ ...check, limit: limited ? { kind: 'none' } : originalLimit })}
        >
          {limited ? es.odds.limited : es.odds.unlimited}
        </button>
        <button
          className="quiet odds-limit" data-resolucion aria-pressed={!!check.resolucion} title={es.odds.resolucionHint} aria-label={es.odds.resolucionHint}
          onClick={() => setCheck({ ...check, resolucion: check.resolucion ? undefined : 1 })}
        >
          <Icon name="star" />
          +1
        </button>
        {asked.who && (
          <button className="quiet odds-limit" aria-pressed={check.who !== undefined} onClick={() => setCheck({ ...check, who: check.who ? undefined : asked.who })}>
            {check.who ? es.odds.who(check.who) : es.odds.everybody}
          </button>
        )}
      </div>
      {odds.lines.length === 0 && (
        <p className="odds-nobody">{odds.everyoneLacks ? es.odds.everyoneLacks(odds.everyoneLacks) : es.odds.nobody}</p>
      )}
      {odds.lines.map(({ successes, chances, somebody }) => (
        <div key={successes} className="odds-line">
          <span className="odds-count">{es.odds.atLeast(successes)}</span>
          <span className="odds-chances">
            {chances.map(({ id, name, chance }) => (
              <span key={id}>
                {name} <b>{percent(chance)}</b>
              </span>
            ))}
            {somebody !== undefined && (
              <span className="odds-somebody">
                {es.odds.somebody} <b>{percent(somebody)}</b>
              </span>
            )}
          </span>
        </div>
      ))}
    </div>
  )
}

export const CheckLabel = ({ label }: { label: string }) => (
  <>
    <Icon name="die" />
    {label}
  </>
)
