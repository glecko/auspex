import { useState } from 'react'
import type { StatisticsChoice } from '../../core/model'
import { statisticsChoices, statisticsOf } from '../../core/statistics'
import { es } from '../../ui/strings'
import { StatisticsTable } from '../shared/StatisticsTable'
import { useApp } from './app'
import { Icon } from './Icon'
import { TvButton } from './Text'

/** What everybody did in each fight of this session, and in the whole campaign. While it is on the TV, the TV shows whatever is chosen here. */
export function StatisticsScreen() {
  const { state, dispatch, say, thumbUrl } = useApp()
  const { tv } = state.live
  const onTv = tv.statistics !== undefined && !tv.blank
  const choices = statisticsChoices(state)
  const [chosen, choose] = useState<Partial<StatisticsChoice>>(tv.statistics ?? {})
  const { perTurn = false } = chosen
  // Unless another is chosen, the last fight of the session, or the whole campaign before there is any.
  const fight = (choices.find((c) => c.fight === chosen.fight) ?? choices.findLast((c) => c.fight !== 'all') ?? choices[0])?.fight ?? 'all'
  const change = (patch: Partial<StatisticsChoice>) => {
    choose({ ...chosen, ...patch })
    if (onTv) dispatch({ type: 'tv/statistics', fight, perTurn, ...patch })
  }
  const reset = () => {
    choose({ perTurn })
    dispatch({ type: 'statistics/reset' })
    say(es.statistics.wasReset, true)
  }
  const nameOf = ({ fight, title }: (typeof choices)[number]) => (fight === 'all' ? es.statistics.all : title || es.combat.improvised)
  return (
    <section className="pane statistics">
      <header>
        <h1>{es.screens.statistics}</h1>
        {choices.length === 1 && <small>{nameOf(choices[0]!)}</small>}
        {choices.length > 1 && (
          <select aria-label={es.statistics.which} value={fight} onChange={(e) => change({ fight: e.target.value === 'all' ? 'all' : Number(e.target.value) })}>
            {choices.map((c, i) => <option key={c.fight} value={c.fight}>{c.fight === 'all' ? nameOf(c) : es.statistics.fight(i + 1, nameOf(c))}</option>)}
          </select>
        )}
        {choices.length > 0 && (
          <>
            <div className="segmented" role="group">
              <button aria-pressed={!perTurn} onClick={() => change({ perTurn: false })}>{es.statistics.total}</button>
              <button aria-pressed={perTurn} onClick={() => change({ perTurn: true })}>{es.statistics.perTurn}</button>
            </div>
            <TvButton withText on={onTv} onClick={() => dispatch(onTv ? { type: 'tv/clear' } : { type: 'tv/statistics', fight, perTurn })} />
            <button className="quiet statistics-reset" title={es.statistics.resetHint} onClick={reset}>
              <Icon name="reset" />
              {es.statistics.reset}
            </button>
          </>
        )}
      </header>
      {choices.length === 0 ? <p className="hint">{es.statistics.none}</p> : (
        <StatisticsTable
          perTurn={perTurn}
          rows={statisticsOf(state, { fight, perTurn }).map(({ ref, player, portrait, ...rest }) => ({
            ...rest, key: ref, enemy: !player, face: <span className="face">{portrait && <img src={thumbUrl(portrait)} alt="" />}</span>,
          }))}
        />
      )}
    </section>
  )
}
