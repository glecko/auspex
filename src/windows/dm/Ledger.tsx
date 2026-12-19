import { useState, type CSSProperties } from 'react'
import type { Campaign, Player } from '../../core/model'
import { currentSession, grantWorth, purchases, xpAvailable, xpEarned, xpSpent } from '../../core/xp'
import { es, signed } from '../../ui/strings'
import { useApp } from './app'
import { Icon } from './Icon'
import { useDraft } from './useDraft'

/** Every session that gave experience or could have, the latest first. */
function sessionsOf(campaign: Campaign): number[] {
  const { pages, xp, players } = campaign
  const now = currentSession(campaign)
  const played = Object.values(pages).flatMap((p) => (p.kind === 'session' && p.number && p.number <= now ? [p.number] : []))
  return [...new Set([now, ...played, ...xp.map((a) => a.session), ...players.flatMap((p) => p.grants.map((g) => g.session))])].sort((a, b) => b - a)
}

/** Where the experience of each player comes from and where it went. Each column adds up to what is available. */
export function Ledger() {
  const { state, openSheet, dispatch } = useApp()
  const { campaign } = state
  const { players } = campaign
  const now = currentSession(campaign)
  return (
    <table className="ledger" style={{ '--players': players.length } as CSSProperties}>
      <colgroup><col className="ledger-label" /><col className="ledger-general" />{players.map(({ id }) => <col key={id} />)}</colgroup>
      <thead>
        <tr>
          <th colSpan={2} />
          {players.map((p) => (
              <th key={p.id} scope="col" data-player={p.id}>
                <button data-mark onClick={() => openSheet(p.id)}>
                  {p.name}
                </button>
              </th>
          ))}
        </tr>
        {[
          { label: es.player.available, amount: (p: Player) => xpAvailable(campaign, p) },
          { label: es.ledger.total, amount: (p: Player) => xpEarned(campaign, p) },
          { label: es.ledger.used, amount: xpSpent },
        ].map(({ label, amount }) => (
          <tr key={label} className="ledger-summary">
            <th scope="row" colSpan={2}>{label}</th>
            {players.map((p) => {
              const value = amount(p)
              return <td key={p.id}><b data-low={value < 0}>{value}</b></td>
            })}
          </tr>
        ))}
      </thead>
      <tbody>
        <tr className="ledger-part">
          <th>{es.ledger.received}</th>
          <th scope="col">{es.ledger.everybody}</th>
          {players.length > 0 && <td colSpan={players.length} />}
        </tr>
        {sessionsOf(campaign).map((session) => {
          const award = campaign.xp.find((a) => a.session === session)
          const title = Object.values(campaign.pages).find((p) => p.kind === 'session' && p.number === session)?.title
          return (
            <tr key={session} data-session={session} data-now={session === now}>
              <th scope="row" title={title}>
                {es.session(session)}
              </th>
              <td>
                <Amount
                  value={award?.general ?? 0} label={es.ledger.general(session)}
                  onChange={(amount) => dispatch({ type: 'xp/general', session, amount })}
                />
              </td>
              {players.map((p) => {
                const { amount, reason } = award?.adjustments[p.id] ?? { amount: 0, reason: '' }
                return (
                  <td key={p.id}>
                    <Amount
                      extra value={amount} label={es.ledger.extra(p.name, session)}
                      onChange={(next) => dispatch({ type: 'xp/adjust', session, player: p.id, amount: next })}
                    />
                    <Reason
                      value={reason} label={es.ledger.reasonFor(p.name, session)}
                      onChange={(next) => dispatch({ type: 'xp/adjust', session, player: p.id, reason: next })}
                    />
                    {p.grants.filter((g) => g.session === session).map((g) => (
                      <div key={g.id} className="ledger-grant">
                        <b>{signed(grantWorth(p, g))}</b> {g.trait} <small>{es.sheet.step(g.from, g.to)}</small>{' '}
                        <button className="quiet" title={es.ledger.ungrant} aria-label={es.ledger.ungrant} onClick={() => dispatch({ type: 'player/ungrant', player: p.id, grant: g.id })}>
                          <Icon name="close" />
                        </button>
                        {g.comment && <p>{g.comment}</p>}
                      </div>
                    ))}
                  </td>
                )
              })}
            </tr>
          )
        })}
        <tr className="ledger-part">
          <th colSpan={players.length + 2}>{es.ledger.spent}</th>
        </tr>
        <tr className="ledger-spent">
          <td colSpan={2} />
          {players.map((p) => (
            <td key={p.id}>
              <Spent player={p} />
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  )
}

interface AmountProps {
  value: number
  label: string
  /** Added to the general amount, so it shows its sign. */
  extra?: boolean
  onChange: (amount: number) => void
}

function Amount({ value, label, extra = false, onChange }: AmountProps) {
  const draft = useDraft(value === 0 ? '' : String(value))
  return (
    <input
      className="amount" inputMode="numeric" aria-label={label} title={label} data-extra={extra} {...draft.field}
      value={draft.editing || value === 0 ? draft.field.value : extra ? signed(value) : value}
      onChange={(e) => {
        const text = e.target.value.replace('−', '-').replace(/[^\d+-]/g, '')
        draft.set(text)
        const amount = Number(text)
        if (Number.isInteger(amount)) onChange(amount)
      }}
    />
  )
}

function Reason({ value, label, onChange }: { value: string; label: string; onChange: (reason: string) => void }) {
  const draft = useDraft(value)
  return (
    <textarea
      className="reason" rows={1} aria-label={label} placeholder={es.ledger.why} spellCheck={false} {...draft.field}
      onChange={(e) => {
        const text = e.target.value.replaceAll('\n', ' ')
        draft.set(text)
        onChange(text)
      }}
    />
  )
}

/** The difference between the first sheet and the current one, priced, plus whatever is not a trait. */
function Spent({ player }: { player: Player }) {
  const { dispatch } = useApp()
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const price = Number(amount)
  const ready = name.trim() !== '' && amount !== '' && Number.isInteger(price) && price !== 0
  return (
    <>
      <ul className="ledger-traits">
        {purchases(player).map(({ trait, from, to, cost }) => (
          <li key={trait}>
            <span>
              {trait}{' '}
              <small>
                {from} → {to}
              </small>
            </span>
            <b>{cost}</b>
          </li>
        ))}
      </ul>
      {/* What was written by hand, apart from what the sheet says by itself. */}
      <ul className="ledger-manual">
        {player.expenses.map((e) => (
          <li key={e.id}>
            <span>
              {e.name}{' '}
              <button className="quiet" title={es.ledger.remove(e.name)} aria-label={es.ledger.remove(e.name)} onClick={() => dispatch({ type: 'xp/unspend', player: player.id, expense: e.id })}>
                <Icon name="close" />
              </button>
            </span>
            <b>{e.amount}</b>
          </li>
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!ready) return
          dispatch({ type: 'xp/spend', player: player.id, name: name.trim(), amount: price })
          setName('')
          setAmount('')
        }}
      >
        <input value={name} placeholder={es.ledger.other} aria-label={es.ledger.otherOf(player.name)} spellCheck={false} onChange={(e) => setName(e.target.value)} />
        <input value={amount} inputMode="numeric" placeholder={es.player.xp} aria-label={es.ledger.priceOf(player.name)} onChange={(e) => setAmount(e.target.value)} />
        <button hidden disabled={!ready} />
      </form>
    </>
  )
}
