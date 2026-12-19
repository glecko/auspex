import type { Wound } from '../../../wod_system/src/health'

const FLANGES = Array.from({ length: 16 }, (_, i) => {
  const angle = (i * Math.PI) / 8
  const reach = i % 2 === 0 ? 7.4 : 4.9
  return `${(12 + reach * Math.sin(angle)).toFixed(1)} ${(6 - reach * Math.cos(angle)).toFixed(1)}`
}).join('L')

/** A mace, a sword and an A. Shape tells them apart, not only colour. The weapons are drawn upright and then leaned. */
const MARKS: Record<Wound, string> = {
  c: `M${FLANGES}zM10.5 10h3v13.5h-3z`,
  l: 'M12-1.5 14.7 3v11.5H19v3h-5.3V22h-3.4v-4.5H5v-3h4.3V3z',
  a: 'M9 2h6l7 20h-5l-1.4-4.4H8.4L7 22H2zM9.6 13.7h4.8L12 6.2z',
}

export const WoundMark = ({ wound }: { wound: Wound }) => (
  <svg className={`wound wound-${wound}`} viewBox="0 0 24 24" aria-hidden>
    <path d={MARKS[wound]} fillRule="evenodd" transform={wound === 'a' ? undefined : 'rotate(45 12 12) translate(-0.4 0.5) scale(1.03)'} />
  </svg>
)

interface TrackProps {
  wounds: readonly Wound[]
  boxes: number
  onHeal?: (wound: Wound) => void
  healLabel?: (wound: Wound) => string
}

export const Track = ({ wounds, boxes, onHeal, healLabel }: TrackProps) => (
  <span className="track" style={{ ['--boxes' as string]: boxes }}>
    {Array.from({ length: boxes }, (_, i) => {
      const wound = wounds[i]
      if (!wound) return <span key={i} className="box" />
      return onHeal ? (
        <button key={i} className="box" title={healLabel?.(wound)} aria-label={healLabel?.(wound)} onClick={() => onHeal(wound)}>
          <WoundMark wound={wound} />
        </button>
      ) : (
        <span key={i} className="box">
          <WoundMark wound={wound} />
        </span>
      )
    })}
  </span>
)
