import { getActor } from '../../core/creatures'
import { es } from '../../ui/strings'
import { useApp } from './app'
import { Icon } from './Icon'
import { Counter, MiniButton } from './Vitals'

/** Always in sight: each player's blood, resolución and mini-resolución, and blood back to the full for all. */
export function QuickBar() {
  const { state, dispatch, thumbUrl, openSheet } = useApp()
  const players = state.campaign.players.flatMap((player) => {
    const actor = getActor(state, player.id)
    return actor ? [{ player, actor }] : []
  })
  if (players.length === 0) return null
  const full = players.every(({ actor }) => actor.vitals.blood >= (actor.stats.blood ?? 0))
  return (
    <section className="quick" aria-label={es.quick.title}>
      <ul>
        {players.map(({ player, actor }) => (
          <li key={player.id}>
            <button className="face" title={player.name} aria-label={player.name} onClick={() => openSheet(player.id)}>
              {player.portrait ? <img src={thumbUrl(player.portrait)} alt="" /> : player.name.slice(0, 1)}
            </button>
            <Counter
              icon="drop" label={`${player.name}, ${es.vitals.blood.toLowerCase()}`} value={actor.vitals.blood} low={actor.vitals.blood <= 4}
              onChange={(delta) => dispatch({ type: 'blood', target: player.id, delta })}
            />
            <Counter
              icon="star" label={`${player.name}, ${es.vitals.resolucion.toLowerCase()}`} value={actor.vitals.resolucion}
              onChange={(delta) => dispatch({ type: 'resolucion', target: player.id, delta })}
            />
            <MiniButton actor={actor} />
          </li>
        ))}
      </ul>
      <button className="quiet quick-fill" data-mark disabled={full} title={es.quick.fillBloodHint} onClick={() => dispatch({ type: 'party/fillBlood' })}>
        <Icon name="drop" />
        {full ? es.quick.filled : es.quick.fillBlood}
      </button>
    </section>
  )
}
