import { useEffect, useMemo, useState } from 'react'
import { es } from '../../ui/strings'

/** How long the current turn is taking. It counts on by itself from the milliseconds that it had when they were sent. */
export function TurnTimer({ time, className }: { time: number; className: string }) {
  const [, tick] = useState(0)
  const start = useMemo(() => performance.now() - time, [time])
  const elapsed = performance.now() - start
  useEffect(() => {
    const timer = window.setTimeout(() => tick((n) => n + 1), 1005 - (elapsed % 1000))
    return () => window.clearTimeout(timer)
  })
  return <span className={className} role="timer" aria-label={es.combat.turnTime}>{es.duration(elapsed / 1000)}</span>
}
