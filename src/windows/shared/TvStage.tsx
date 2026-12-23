import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { TvPlayer, TvRow, TvView } from '../../core/tvView'
import { es, signed } from '../../ui/strings'
import { BookText } from './BookText'
import { StatisticsTable } from './StatisticsTable'
import { Track } from './Track'
import { TurnTimer } from './TurnTimer'
import './tv.css'

const url = (token: string) => `auspex://media/${token}`

/** Anything narrower than this gets taller instead, so that the turns always have room. */
const NARROWEST = 4 / 3

/** A stage 1080 high and as wide as the screen asks for, scaled to fill whatever box contains it. */
export function TvStage({ view, shape, sound = false, onRulePages }: { view: TvView; shape?: number; sound?: boolean; onRulePages?: (pages: number) => void }) {
  const frame = useRef<HTMLDivElement>(null)
  const [{ width, height, scale }, setSize] = useState({ width: 1920, height: 1080, scale: 0 })
  useLayoutEffect(() => {
    const el = frame.current!
    const fit = () => {
      if (!el.clientWidth || !el.clientHeight) return
      const ratio = shape ?? el.clientWidth / el.clientHeight
      const height = ratio >= NARROWEST ? 1080 : (1080 * NARROWEST) / ratio
      setSize({ width: height * ratio, height, scale: el.clientHeight / height })
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    return () => observer.disconnect()
  }, [shape])

  return (
    <div className="tv-frame" ref={frame}>
      <div className="tv-stage" style={{ width, height, transform: `translate(-50%, -50%) scale(${scale})` }}>
        <Picture token={view.mode === 'image' ? view.image : null} sound={sound} />
        <div className="tv-layer" data-on={view.mode === 'combat'}>
          {view.mode === 'combat' && <Combat rows={view.rows} round={view.round} image={view.image} height={height} sound={sound} turnTime={view.turnTime} />}
        </div>
        {view.mode === 'image' && view.party.length > 0 && <Party party={view.party} />}
        {view.mode === 'statistics' && <Statistics view={view} height={height} />}
        {view.mode === 'rule' && <RuleStage view={view} onPages={onRulePages} />}
      </div>
    </div>
  )
}

/** The players' figures, in letters as large as fit. */
function Statistics({ view: { perTurn, all, rows }, height }: { view: Extract<TvView, { mode: 'statistics' }>; height: number }) {
  return (
    <div className="tv-statistics" style={{ ['--letters' as string]: `${Math.min(48, (height - 260) / (rows.length * 2.1))}px` }}>
      <div className="tv-rule-title">{es.screens.statistics} <small>{es.statistics.onTv(perTurn, all)}</small></div>
      <StatisticsTable perTurn={perTurn} rows={rows.map((row) => ({ ...row, key: row.name, face: <Face token={row.portrait} /> }))} />
    </div>
  )
}

function RuleStage({ view, onPages }: { view: Extract<TvView, { mode: 'rule' }>; onPages?: (pages: number) => void }) {
  const viewport = useRef<HTMLDivElement>(null)
  const text = useRef<HTMLDivElement>(null)
  const { title, text: body, custom, page } = view
  useLayoutEffect(() => {
    const area = viewport.current!
    const measure = () => {
      // Overlap by two lines or a table row so a cut-off row is readable on the next page.
      const body = text.current!
      const line = parseFloat(getComputedStyle(body).lineHeight)
      const row = Math.max(0, ...Array.from(body.querySelectorAll('tr'), (row) => row.offsetHeight))
      const step = Math.max(1, area.clientHeight - Math.max(2 * line, Math.min(row, area.clientHeight / 2)))
      const remaining = Math.max(0, area.scrollHeight - area.clientHeight)
      area.scrollTop = Math.min(remaining, page * step)
      onPages?.(1 + Math.ceil(remaining / step))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(area)
    observer.observe(text.current!)
    return () => observer.disconnect()
  }, [title, body, custom, page, onPages])
  return (
    <div className="tv-rule">
      <div className="tv-rule-title">{title}</div>
      <div className="tv-rule-viewport" ref={viewport}>
        <div className="tv-rule-text" ref={text}>
          {custom && (
            <div className="tv-rule-custom">
              <b>{es.powerReference.customRules}</b>
              <BookText text={custom} />
            </div>
          )}
          {body && <BookText text={body} />}
        </div>
      </div>
    </div>
  )
}

const isVideo = (token: string) => token.endsWith('.mp4')

/** An image, or a video that repeats. Only the TV itself has its sound, which fades with it. */
function Visual({ token, className, sound, live = true }: { token: string; className: string; sound: boolean; live?: boolean }) {
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (live) return
    const timer = window.setInterval(() => {
      const el = video.current
      if (!el) return
      el.volume = Math.max(0, el.volume - 0.05)
      if (el.volume > 0) return
      el.pause()
      window.clearInterval(timer)
    }, 80)
    return () => window.clearInterval(timer)
  }, [live])
  return isVideo(token)
    ? <video ref={video} className={className} src={url(token)} autoPlay loop muted={!sound} />
    : <img className={className} src={url(token)} alt="" />
}

/** Crossfades from one picture to the next once the new one is ready. */
function Picture({ token, sound }: { token: string | null; sound: boolean }) {
  const [layers, setLayers] = useState<{ key: number; token: string | null }[]>([])
  const count = useRef(0)
  useEffect(() => {
    let stale = false
    const show = () => {
      if (!stale) setLayers((old) => [...old.slice(-1), { key: count.current++, token }])
    }
    if (token && !isVideo(token)) {
      const image = new Image()
      image.src = url(token)
      image.decode().then(show, show)
    } else show()
    return () => {
      stale = true
    }
  }, [token])
  return layers.map((layer, i) => (
    <div className="tv-picture" key={layer.key}>
      {layer.token && (
        <>
          {!isVideo(layer.token) && <img className="tv-surround" src={url(layer.token)} alt="" />}
          <Visual className="tv-image" token={layer.token} sound={sound} live={i === layers.length - 1} />
        </>
      )}
    </div>
  ))
}

function Combat({ rows, round, image, height, sound, turnTime }: { rows: TvRow[]; round: number; image: string | null; height: number; sound: boolean; turnTime?: number }) {
  const current = rows.find((r) => r.current)
  const portrait = current && current.kind !== 'unknown' ? current.portrait : null
  const players = rows.filter((r) => r.kind === 'player')
  const has = (item: 'wounds' | 'blood' | 'resolucion') => players.some((p) => p[item] !== undefined)
  // Rows shrink only as far as still reads from three metres.
  const row = Math.max(74, Math.min(116, (height - 130) / (rows.length + 0.35)))
  return (
    <div className="tv-combat">
      <div className="tv-order" style={{ ['--row' as string]: `${row}px` }}>
        <div className="tv-row tv-legend">
          <b className="tv-round">{es.combat.round(round)}</b>
          <span>{has('wounds') && es.tv.health}</span>
          <span />
          <span>{has('blood') && es.tv.blood}</span>
          <span>{has('resolucion') && es.tv.resolucion}</span>
        </div>
        {rows.map((row) => (
          <div className="tv-row" key={row.key} data-current={row.current} data-kind={row.kind} data-conditions={row.kind !== 'unknown' && row.conditions !== undefined}>
            <Face token={row.kind === 'unknown' ? null : row.portrait} />
            <RowName name={rowName(row)} />
            {row.kind === 'player' && <PlayerState player={row} />}
            {row.kind !== 'player' && row.word && <span className="tv-word">{row.word}</span>}
            {row.kind !== 'unknown' && row.conditions && (
              <span className="tv-conditions">
                {row.conditions.map(({ text, left }, i) => (
                  <span key={i}>
                    {text} <b>{es.combat.turnsLeft(left)}</b>
                  </span>
                ))}
              </span>
            )}
          </div>
        ))}
      </div>
      <div className="tv-acting" data-landscape={image !== null}>
        {image ? (
          <Visual className="tv-aside-image" token={image} sound={sound} />
        ) : (
          current && <div className="tv-portrait" key={current.key}>{portrait ? <img src={url(portrait)} alt="" /> : <Shade />}</div>
        )}
        {current && rowName(current) && (
          <div className="tv-acting-name" key={`${current.key}-name`}>
            {rowName(current)}
          </div>
        )}
        {current && turnTime !== undefined && <TurnTimer key={`${current.key}-${round}`} className="tv-turn-time" time={turnTime} />}
      </div>
    </div>
  )
}

/** What a row is called: an enemy whose name is hidden may go by what they are. */
const rowName = (row: TvRow): string =>
  row.kind === 'unknown' ? es.tv.unknown : row.kind === 'enemy' ? (row.name ?? (row.race ? es.npc.creature[row.race] : '')) : row.name

/** A long name takes two smaller lines rather than losing its end. */
const RowName = ({ name }: { name: string }) => (
  <span className="tv-name" data-long={name.length > 18}>
    {name}
  </span>
)

const Face = ({ token }: { token: string | null }) => (
  <span className="tv-face">{token ? <img src={url(token)} alt="" /> : <Shade />}</span>
)

/** Somebody is there, and that is all anyone knows. */
const Shade = () => (
  <svg viewBox="0 0 90 120" preserveAspectRatio="xMidYMid slice" aria-hidden>
    <rect width="90" height="120" fill="#1b2320" />
    <path d="M45 24c14 0 21 11 20 25-1 12-6 20-10 25 14 4 27 13 29 46H6c2-33 15-42 29-46-4-5-9-13-10-25-1-14 6-25 20-25z" fill="#080b0a" />
  </svg>
)

/** The name of the level of health over its penalty: "Herido" over "−2". */
const Hurt = ({ player }: { player: TvPlayer }) => (
  <span className="tv-hurt">
    {player.word && <span className="tv-word-level">{player.word}</span>}
    {player.penalty ? <span className="tv-penalty">{signed(player.penalty)}</span> : null}
  </span>
)

function PlayerState({ player }: { player: TvPlayer }) {
  return (
    <>
      <span className="tv-health">{player.wounds && <Track wounds={player.wounds} boxes={player.boxes ?? 0} />}</span>
      <Hurt player={player} />
      <span className="tv-blood">{player.blood}</span>
      <span className="tv-resolucion">{player.resolucion}</span>
    </>
  )
}

const DROP = (
  <svg viewBox="0 0 24 24" aria-label={es.tv.blood}>
    <path fill="#c04632" d="M12 2c4.5 5.5 7 9 7 12.5a7 7 0 0 1-14 0C5 11 7.5 7.5 12 2z" />
  </svg>
)
const STAR = (
  <svg viewBox="0 0 24 24" aria-label={es.tv.resolucion}>
    <path fill="var(--star)" d="M12 2l3 7 7.5.6-5.7 4.9 1.8 7.4L12 18l-6.6 3.9 1.8-7.4L1.5 9.6 9 9z" />
  </svg>
)

const Party = ({ party }: { party: TvPlayer[] }) => (
  <div className="tv-party" style={{ ['--members' as string]: Math.max(4, party.length) }}>
    {party.map((player) => (
      <div key={player.name} className="tv-member">
        <Face token={player.portrait} />
        <div>
          <span className="tv-name">{player.name}</span>
          <div className="tv-member-state">
            {player.wounds && <Track wounds={player.wounds} boxes={player.boxes ?? 0} />}
            {(player.word || player.penalty) ? <Hurt player={player} /> : null}
          </div>
          <div className="tv-member-state">
            {player.blood !== undefined && <span className="tv-blood">{DROP}{player.blood}</span>}
            {player.resolucion !== undefined && <span className="tv-resolucion">{STAR}{player.resolucion}</span>}
          </div>
        </div>
      </div>
    ))}
  </div>
)
