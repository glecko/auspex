import { useEffect, useRef, useState } from 'react'
import type { Player } from '../../core/model'
import { fuzzyScore } from '../../core/text'
import { grantWorth } from '../../core/xp'
import { rules } from '../../../wod_system/src/rules'
import { otherTraits, sheetOf, virtuesOf } from '../../../wod_system/src/traits'
import { clanDisciplinesOf } from '../../../wod_system/src/xp'
import { es } from '../../ui/strings'
import { useApp } from './app'

/** Gives one point of a trait for free: which one, and why. */
export function GrantDialog({ player, onClose }: { player: Player; onClose: () => void }) {
  const { state, dispatch, say } = useApp()
  const { campaign } = state
  const dialog = useRef<HTMLDialogElement>(null)
  const reason = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const [query, setQuery] = useState('')
  const [trait, setTrait] = useState<string | null>(null)
  const [at, setAt] = useState(0)
  const [comment, setComment] = useState('')
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [at])

  const { traits } = player.stats
  const disciplines = [...new Set([
    ...clanDisciplinesOf(player.clan), ...otherTraits(traits),
    ...campaign.players.flatMap((p) => [...clanDisciplinesOf(p.clan), ...otherTraits(p.stats.traits)]),
    ...Object.values(campaign.npcs).flatMap((n) => otherTraits(n.stats?.traits ?? {})),
  ])]
  const all = [...[...rules.attributes, ...sheetOf(false, player.clan, traits).abilities].flatMap(({ traits }) => traits), ...disciplines, ...virtuesOf(traits), rules.willpower].filter((t) => (traits[t] ?? 0) < 10)
  const found = query.trim()
    ? all.map((t) => ({ t, score: fuzzyScore(query, t) })).filter((f) => f.score > 0).sort((a, b) => b.score - a.score).map((f) => f.t)
    : all
  const step = (t: string) => {
    const from = traits[t] ?? 0
    return { from, to: from + 1, worth: grantWorth(player, { trait: t, from, to: from + 1 }) }
  }
  const choose = (t: string) => {
    setTrait(t)
    setQuery(t)
    reason.current?.focus()
  }

  return (
    <dialog
      ref={dialog} className="grant" aria-label={es.sheet.grantTo(player.name)} onClose={onClose}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!trait) return
          dispatch({ type: 'player/grant', player: player.id, trait, comment })
          say(es.sheet.granted(trait, step(trait).to))
          dialog.current?.close()
        }}
      >
        <h2>{es.sheet.grantTo(player.name)}</h2>
        <p className="hint">{es.sheet.grantHint}</p>
        <label>
          <small>{es.sheet.trait}</small>
          <input
            autoFocus value={query} role="combobox" aria-expanded={!trait} aria-controls="grant-traits" spellCheck={false}
            onChange={(e) => {
              setQuery(e.target.value)
              setTrait(null)
              setAt(0)
            }}
            onKeyDown={(e) => {
              const move = { ArrowDown: 1, ArrowUp: -1 }[e.key]
              if (move) setAt((at + move + found.length) % Math.max(1, found.length))
              else if (e.key === 'Enter' && !trait) {
                if (found[at]) choose(found[at])
              } else return
              e.preventDefault()
            }}
          />
        </label>
        {trait ? (
          <p className="grant-step">
            {es.sheet.step(step(trait).from, step(trait).to)} <b>{es.sheet.price(-step(trait).worth)}</b>
          </p>
        ) : (
          <ul id="grant-traits" role="listbox" ref={list}>
            {found.map((t, i) => (
              <li key={t} role="option" aria-selected={i === at} onPointerDown={(e) => e.preventDefault()} onClick={() => choose(t)}>
                {t} <small>{es.sheet.step(step(t).from, step(t).to)}</small>
              </li>
            ))}
            {found.length === 0 && <li>{es.sheet.noTrait}</li>}
          </ul>
        )}
        <label>
          <small>{es.sheet.comment}</small>
          <input ref={reason} value={comment} onChange={(e) => setComment(e.target.value)} />
        </label>
        <div className="grant-go">
          <button className="primary" disabled={!trait}>
            {es.sheet.give}
          </button>
          <button type="button" className="quiet" onClick={() => dialog.current?.close()}>
            {es.sheet.cancel}
          </button>
        </div>
      </form>
    </dialog>
  )
}
