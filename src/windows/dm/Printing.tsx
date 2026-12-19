import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Id, Page } from '../../core/model'
import { DEFAULT_FONT, PRINT_TYPES, SIZES, printItem, printOf, printablesFrom, sidesOf, sizeName, type PrintSettings, type PrintType } from '../../core/print'
import type { PrintResult } from '../../preload/api'
import { es } from '../../ui/strings'
import parchment from '../shared/parchment.jpg'
import printCss from '../shared/print.css?inline'
import { ItemPages } from '../shared/PrintPages'
import { useApp } from './app'
import { Field, ImageDialog, Segments, Stepper, TextField } from './Fields'
import { Icon } from './Icon'

/** Those that come with the app, so that they are on every PC. */
const OWN_FONTS = [DEFAULT_FONT, 'Grenze', 'Alegreya Sans']

let installed: string[] | undefined

/** Names of the fonts of this PC. Windows tells only after a click, which is what opens this. */
function useFonts(): string[] | undefined {
  const [fonts, setFonts] = useState(installed)
  useEffect(() => {
    if (fonts) return
    const { queryLocalFonts } = window as { queryLocalFonts?: () => Promise<{ family: string }[]> }
    void queryLocalFonts?.call(window).then((found) => {
      installed = [...new Set(found.map((f) => f.family))].sort((a, b) => a.localeCompare(b, 'es'))
      setFonts(installed)
    }, () => undefined)
  }, [])
  return fonts
}

/** Apart from the styles of the window, so that it looks like what will be printed. */
function Apart({ css, children }: { css: string; children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null)
  const [root, setRoot] = useState<ShadowRoot>()
  useLayoutEffect(() => setRoot(host.current!.shadowRoot ?? host.current!.attachShadow({ mode: 'open' })), [])
  return (
    <div ref={host}>
      {root && createPortal(<><style>{css}</style>{children}</>, root)}
    </div>
  )
}

const CUSTOM = 'custom'

/** How a printable goes to the print shop, and what will come back. */
export function PrintCard({ id }: { id: Id }) {
  const { state, mediaUrl, dispatch } = useApp()
  const page = state.campaign.pages[id]
  const fonts = useFonts()
  const [choosing, setChoosing] = useState(false)
  const [custom, setCustom] = useState(false)
  const item = useMemo(() => page && printItem(page), [page])
  if (!page || !item) return null
  const { print } = item
  const change = (patch: PrintSettings, typing?: boolean) => dispatch({ type: 'page/change', page: id, patch: { print: { ...page.print, ...patch } }, typing })
  const size = custom ? undefined : sizeName(print.width, print.height)
  const ground = print.background === 'none' || print.background === 'parchment' ? print.background : 'image'
  const flows = print.type !== 'card' && print.type !== 'poster'
  const sides = sidesOf({ ...item, print: { ...print, twoSided: true } })
  const others = (fonts ?? []).filter((f) => !OWN_FONTS.includes(f))
  const unknownFont = !OWN_FONTS.includes(print.font) && !others.includes(print.font)
  return (
    <div className="print-card">
      <div className="print-head">
        <h1>{page.title}</h1>
        <Segments<'pending' | 'printed'>
          label={es.print.state} value={print.printed ? 'printed' : 'pending'} options={es.print.states}
          onChange={(to) => dispatch({ type: 'print/done', pages: [id], printed: to === 'printed' })}
        />
      </div>
      <div className="fields">
        <Field label={es.plan.kind} wide>
          {/* Each has its own usual size and background. */}
          <Segments<PrintType>
            label={es.plan.kind} value={print.type} options={PRINT_TYPES.map((t) => [t, es.print.types[t]] as const)}
            onChange={(type) => {
              setCustom(false)
              change({ type, width: undefined, height: undefined, background: undefined })
            }}
          />
        </Field>
        <Field label={es.print.size} wide>
          <span className="print-size">
            <select
              data-mark aria-label={es.print.size} value={size ?? CUSTOM}
              onChange={(e) => {
                const known = SIZES[e.target.value]
                setCustom(!known)
                if (known) change({ width: known[0], height: known[1] })
              }}
            >
              {Object.keys(SIZES).map((name) => <option key={name}>{name}</option>)}
              <option value={CUSTOM}>{es.print.otherSize}</option>
            </select>
            {!size && (
              <>
                <Stepper label={es.print.width} value={print.width} min={20} max={1200} onChange={(width) => change({ width }, true)} />
                ×
                <Stepper label={es.print.height} value={print.height} min={20} max={1200} onChange={(height) => change({ height }, true)} />
                mm
              </>
            )}
            <button className="quiet" data-mark onClick={() => change({ width: print.height, height: print.width })}>{es.print.turn}</button>
          </span>
        </Field>
        <Field label={es.print.font} wide>
          <span className="print-size">
            <select data-mark aria-label={es.print.font} value={print.font} onChange={(e) => change({ font: e.target.value === DEFAULT_FONT ? undefined : e.target.value })}>
              {OWN_FONTS.map((f) => <option key={f}>{f}</option>)}
              {unknownFont && <option>{print.font}</option>}
              {others.length > 0 && <optgroup label={es.print.installed}>{others.map((f) => <option key={f}>{f}</option>)}</optgroup>}
            </select>
            {flows && (
              <>
                <Stepper label={es.print.textSize} value={page.print?.textSize} usual={12} min={5} max={99} onChange={(textSize) => change({ textSize }, true)} />
                pt
              </>
            )}
          </span>
        </Field>
        <Field label={es.print.background} wide>
          <span className="print-size">
            <Segments<'none' | 'parchment' | 'image'>
              label={es.print.background} value={ground} options={es.print.backgrounds}
              onChange={(to) => (to === 'image' ? setChoosing(true) : change({ background: to }))}
            />
            {ground === 'image' && (
              <button className="quiet" data-mark onClick={() => setChoosing(true)}>{state.campaign.media[print.background]?.title ?? es.missing}</button>
            )}
          </span>
        </Field>
        <Field label={es.print.colour}>
          <Segments<'colour' | 'mono'> label={es.print.colour} value={print.mono ? 'mono' : 'colour'} options={es.print.colours} onChange={(to) => change({ mono: to === 'mono' || undefined })} />
        </Field>
        <Field label={es.print.sides}>
          <Segments<'one' | 'two'> label={es.print.sides} value={print.twoSided ? 'two' : 'one'} options={es.print.sideChoices} onChange={(to) => change({ twoSided: to === 'two' || undefined })} />
        </Field>
        <Field label={es.print.bleed}>
          <Segments<'no' | 'yes'> label={es.print.bleed} value={print.bleed ? 'yes' : 'no'} options={es.print.bleeds} onChange={(to) => change({ bleed: to === 'yes' || undefined })} />
        </Field>
        <Field label={es.print.copies}>
          <Stepper label={es.print.copies} value={print.copies} min={1} max={500} onChange={(copies) => change({ copies: copies === 1 ? undefined : copies }, true)} />
        </Field>
        <TextField label={es.print.paper} wide value={print.paper} placeholder={es.print.paperHint} onChange={(paper) => change({ paper: paper || undefined }, true)} />
      </div>
      {fonts && unknownFont && <p className="hint">{es.print.missingFont(print.font)}</p>}
      {print.type === 'card' && !print.twoSided && sides.length > 1 && <p className="hint">{es.print.hiddenBack}</p>}
      <p className="hint">{es.print.hint}</p>
      <Apart css={printCss}>
        <div className="preview">
          <ItemPages item={item} imageUrl={(image) => (image === 'parchment' ? parchment : mediaUrl(image))} />
        </div>
      </Apart>
      {choosing && (
        <ImageDialog
          title={es.print.backgroundOf(page.title)} value={ground === 'image' ? print.background : undefined} name={es.print.backgroundOf(page.title)}
          onChoose={(background) => background && change({ background })} onClose={() => setChoosing(false)}
        />
      )}
    </div>
  )
}

/** In a few words: "Carta, A5, 2 copias". */
function summary(page: Page): string {
  const { type, width, height, copies, mono, twoSided } = printOf(page)
  return [
    es.print.types[type], sizeName(width, height) ?? `${width} × ${height} mm`, mono && es.print.order.mono.toLowerCase(), twoSided && es.print.twoSided,
    copies > 1 && es.print.copyCount(copies),
  ].filter(Boolean).join(', ')
}

/** Chooses what goes to the print shop and writes it in a folder. */
export function ExportCard() {
  const { state, findNames, say, dispatch, look } = useApp()
  const { campaign } = state
  const pages = Object.values(campaign.pages)
  const printables = pages.filter((p) => p.kind === 'printable').sort((a, b) => a.title.localeCompare(b.title, 'es'))
  const pending = printables.filter((p) => !p.print?.printed)
  const [from, setFrom] = useState('')
  const [left, setLeft] = useState<ReadonlySet<Id>>(new Set())
  const [working, setWorking] = useState(false)
  const [done, setDone] = useState<{ result: PrintResult; pages: Id[] }>()
  const result = useRef<HTMLElement>(null)
  // In braces: scrolling gives a promise, which React would take for the clean-up.
  useEffect(() => {
    result.current?.scrollIntoView({ block: 'nearest' })
  }, [done])
  const sources = useMemo(() => pages
    .filter((p) => p.kind === 'session' || p.kind === 'module')
    .map((page) => ({ page, has: printablesFrom(page.id, campaign, findNames) }))
    .filter(({ has }) => has.size > 0)
    .sort((a, b) => (b.page.number ?? 0) - (a.page.number ?? 0) || a.page.title.localeCompare(b.page.title, 'es')), [campaign.pages, findNames])
  const source = sources.find(({ page }) => page.id === from)
  const offered = source ? pending.filter((p) => source.has.has(p.id)) : pending
  const chosen = offered.filter((p) => !left.has(p.id))
  const nameOf = (page: Page) => (page.kind === 'session' ? `${es.session(page.number!)}: ${page.title}` : page.title)

  const send = async () => {
    setWorking(true)
    setDone(undefined)
    const ids = chosen.map((p) => p.id)
    try {
      const result = await window.auspex.print(es.print.folder(source ? nameOf(source.page) : campaign.name), ids)
      if (result) setDone({ result, pages: ids })
    } catch (error) {
      console.error(error)
      say(es.print.failed)
    } finally {
      setWorking(false)
    }
  }
  return (
    <div className="print-card">
      <h1>{es.print.export}</h1>
      {sources.length > 0 && (
        <label className="field">
          <small>{es.print.which}</small>
          <select data-mark value={from} onChange={(e) => setFrom(e.target.value)}>
            <option value="">{es.print.everything}</option>
            {sources.map(({ page }) => <option key={page.id} value={page.id}>{nameOf(page)}</option>)}
          </select>
        </label>
      )}
      {offered.length === 0 && <p className="hint">{es.print.nothing}</p>}
      <ul className="print-list">
        {offered.map((page) => (
          <li key={page.id}>
            <input
              type="checkbox" data-mark aria-label={page.title} checked={!left.has(page.id)}
              onChange={(e) => {
                const next = new Set(left)
                if (e.target.checked) next.delete(page.id)
                else next.add(page.id)
                setLeft(next)
              }}
            />
            <a data-mark role="link" tabIndex={0} onClick={() => look({ type: 'print', id: page.id }, true)}>
              {page.title}
              <small>{summary(page)}</small>
            </a>
          </li>
        ))}
      </ul>
      {printables.length > pending.length && <p className="hint">{es.print.already(printables.length - pending.length)}</p>}
      {offered.length > 0 && (
        <button className="primary" data-mark disabled={working || chosen.length === 0} onClick={() => void send()}>
          {working ? es.print.working : es.print.send(chosen.length)}
        </button>
      )}
      {done && (
        <section className="print-done" ref={result}>
          <p>{es.print.done(done.result.files, done.result.folder)}</p>
          {done.result.troubles.map(({ title, kind }) => <p key={`${title}-${kind}`} className="print-trouble">{es.print.trouble[kind](title)}</p>)}
          <button className="quiet" data-mark onClick={() => void window.auspex.openPrints()}>{es.print.openFolder}</button>
          {done.pages.some((id) => !campaign.pages[id]?.print?.printed) && (
            <button className="quiet" data-mark onClick={() => dispatch({ type: 'print/done', pages: done.pages, printed: true })}>
              <Icon name="check" />
              {es.print.markPrinted}
            </button>
          )}
        </section>
      )}
    </div>
  )
}
