import type { ReactNode } from 'react'
import type { Actor } from '../../core/creatures'
import { trackOf } from '../../../wod_system/src/creatures'
import type { Wound } from '../../../wod_system/src/health'
import { GAROU_POOLS, rules, type GarouPool } from '../../../wod_system/src/rules'
import { es, signed } from '../../ui/strings'
import { Track, WoundMark } from '../shared/Track'
import { useApp } from './app'
import { Icon, type IconName } from './Icon'

const WOUNDS: Wound[] = ['c', 'l', 'a']
const POOL_ICONS: Record<GarouPool, IconName> = { rage: 'rage', gnosis: 'gnosis' }

/** The track, the three ways to be hurt, and the name of the current level. `children` goes right before the track. */
export function Health({ actor, children }: { actor: Actor; children?: ReactNode }) {
  const { dispatch } = useApp()
  const { id, vitals, stats, condition, penalty } = actor
  return (
    <div className="health">
      {children}
      <Track
        wounds={vitals.wounds} boxes={trackOf(stats).length} healLabel={es.vitals.heal}
        onHeal={(wound) => dispatch({ type: 'heal', target: id, wound })}
      />
      <span className="hurt" role="group">
        {WOUNDS.map((wound) => (
          <button
            key={wound} title={es.vitals.wound[wound]} aria-label={es.vitals.wound[wound]}
            onClick={() => dispatch({ type: 'wound', target: id, wound })}
          >
            <WoundMark wound={wound} />
          </button>
        ))}
      </span>
      <span className="level" data-grave={condition.collapse !== undefined}>
        {condition.word}
        {penalty !== 0 && <b> {signed(penalty)}</b>}
      </span>
    </div>
  )
}

/** Health, blood and resolución in a turn, each changed with one click; mini-resolución too, unless `mini` is false. */
export function Vitals({ actor, mini = true, children }: { actor: Actor; mini?: boolean; children?: ReactNode }) {
  const { dispatch } = useApp()
  const { id, vitals, stats } = actor
  return (
    <>
      <Health actor={actor}>{children}</Health>
      {stats.blood !== undefined && (
        <Counter icon="drop" label={es.vitals.blood} value={vitals.blood} low={vitals.blood <= 4} onChange={(delta) => dispatch({ type: 'blood', target: id, delta })} />
      )}
      <Counter icon="star" label={es.vitals.resolucion} value={vitals.resolucion} onChange={(delta) => dispatch({ type: 'resolucion', target: id, delta })} />
      {stats.garou && GAROU_POOLS.map((pool) => (
        <Counter
          key={pool} icon={POOL_ICONS[pool]} label={rules.garouSheet.pools[pool]} value={vitals[pool] ?? 0}
          onChange={(delta) => dispatch({ type: 'pool', pool, target: id, delta })}
        />
      ))}
      {actor.player && mini && <MiniButton actor={actor} />}
    </>
  )
}

/** Each click is one more mini-resolución; enough of them become a point of resolución. */
export function MiniButton({ actor }: { actor: Pick<Actor, 'id' | 'vitals'> }) {
  const { dispatch } = useApp()
  const count = actor.vitals.mini ?? 0
  return (
    <button className="mini-button" data-mark title={es.vitals.mini(count, rules.resolucion.mini)} onClick={() => dispatch({ type: 'mini', target: actor.id, delta: 1 })}>
      <MiniMarks count={count} />
    </button>
  )
}

function MiniMarks({ count }: { count: number }) {
  const goal = rules.resolucion.mini
  const label = es.vitals.mini(count, goal)
  return <span className="mini-marks" role="img" title={label} aria-label={label}>
    {Array.from({ length: goal }, (_, index) => <i key={index} data-on={index < count} />)}
  </span>
}

interface CounterProps {
  icon: IconName
  label: string
  value: number
  low?: boolean
  /** Without it, the number is only shown. */
  onChange?: (delta: number) => void
}

/** A number; its − and + appear on approach. */
export const Counter = ({ icon, label, value, low, onChange }: CounterProps) => (
  <span className="counter" data-low={low} data-icon={icon} title={`${label}: ${value}`}>
    {onChange && (
      <button aria-label={`${label}: ${es.vitals.less}`} onClick={() => onChange(-1)}>
        −
      </button>
    )}
    <Icon name={icon} />
    <b>{value}</b>
    {onChange && (
      <button aria-label={`${label}: ${es.vitals.more}`} onClick={() => onChange(1)}>
        +
      </button>
    )}
  </span>
)
