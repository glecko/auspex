import { useState } from 'react'
import type { ClosedSnapshot } from '../../preload/api'
import { es } from '../../ui/strings'

/** Nothing is open: which campaign to take, or a new one. */
export function Welcome({ campaigns }: ClosedSnapshot) {
  const [name, setName] = useState('')
  return (
    <div className="welcome">
      <div className="welcome-body">
        <h1>{es.welcome.title}</h1>
        {campaigns.length > 0 ? (
          <ul>
            {campaigns.map(({ folder, name: title }, i) => (
              <li key={folder}>
                <button autoFocus={i === 0} onClick={() => void window.auspex.open(folder)}>
                  <b>{title}</b>
                  <small>{folder.split(/[\\/]/).at(-1)}</small>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="hint">{es.welcome.none}</p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim()) void window.auspex.create(name.trim())
          }}
        >
          <label htmlFor="campaign-name">{es.welcome.create}</label>
          <input id="campaign-name" value={name} placeholder={es.welcome.name} spellCheck={false} onChange={(e) => setName(e.target.value)} />
          <button className="primary" disabled={!name.trim()}>
            {es.welcome.go}
          </button>
        </form>
      </div>
    </div>
  )
}
