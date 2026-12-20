import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type DragEvent, type ReactNode } from 'react'
import { isVideo } from '../../core/media'
import type { Id } from '../../core/model'
import { fuzzyScore } from '../../core/text'
import { es, signed } from '../../ui/strings'
import { useApp } from './app'
import { Icon } from './Icon'
import { useDraft } from './useDraft'

/** What every editor is made of. Everything is kept as it is written: there is nothing to save, and undo takes it back. */

/** A caption over a control that is not a single text. */
export const Field = ({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) => (
  <div className="field" data-wide={wide}>
    <small>{label}</small>
    {children}
  </div>
)

interface TextFieldProps {
  label: string
  value: string
  onChange: (text: string) => void
  placeholder?: string
  /** It cannot be left empty: what it had comes back. */
  required?: boolean
  /** Written like a heading, with the caption only for screen readers. */
  heading?: boolean
  lines?: boolean
  wide?: boolean
  autoFocus?: boolean
}

export function TextField({ label, value, onChange, placeholder, required, heading, lines, wide, autoFocus }: TextFieldProps) {
  const draft = useDraft(value)
  const write = (text: string) => {
    draft.set(text)
    if (text.trim() || !required) onChange(text.trim())
  }
  const shared = { 'data-mark': true, 'aria-label': label, placeholder, spellCheck: false, autoFocus, ...draft.field }
  return (
    <label className={heading ? 'heading-field' : 'field'} data-wide={wide}>
      {!heading && <small>{label}</small>}
      {lines ? (
        <textarea {...shared} rows={1} onChange={(e) => write(e.target.value)} />
      ) : (
        <input
          {...shared} onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== 'Escape') return
            e.stopPropagation()
            e.currentTarget.blur()
          }}
        />
      )}
    </label>
  )
}

interface StepperProps {
  label: string
  value: number | undefined
  min?: number
  max?: number
  /** Added to something else, so it shows its sign. */
  extra?: boolean
  /** What counts while nothing is written. Without it, there is always a number. */
  usual?: number
  onChange: (value: number | undefined) => void
}

/** A number between a − and a +, which can also be typed. */
export function Stepper({ label, value, min = 0, max = 99, extra, usual, onChange }: StepperProps) {
  const draft = useDraft(value === undefined ? '' : String(value))
  const set = (n: number) => onChange(Math.min(max, Math.max(min, n)))
  const step = (by: number) => {
    draft.close()
    set((value ?? usual ?? min) + by)
  }
  return (
    <span className="stepper" role="group" aria-label={label} data-usual={value === undefined}>
      <button type="button" tabIndex={-1} aria-label={`${label}: ${es.vitals.less}`} onClick={() => step(-1)}>−</button>
      <input
        data-mark inputMode="numeric" aria-label={label} placeholder={usual === undefined ? undefined : String(usual)} {...draft.field}
        value={draft.editing || !value || !extra ? draft.field.value : signed(value)}
        onChange={(e) => {
          const text = e.target.value.replace('−', '-').replace(/[^\d+-]/g, '')
          draft.set(text)
          if (text === '' && usual !== undefined) onChange(undefined)
          else if (/^[+-]?\d+$/.test(text) && Number(text) >= min && Number(text) <= max) set(Number(text))
        }}
        onKeyDown={(e) => {
          const by = { ArrowUp: 1, ArrowDown: -1 }[e.key]
          if (by) step(by)
          else if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
          else return
          e.preventDefault()
          e.stopPropagation()
        }}
      />
      <button type="button" tabIndex={-1} aria-label={`${label}: ${es.vitals.more}`} onClick={() => step(1)}>+</button>
    </span>
  )
}

interface SegmentsProps<T extends string> {
  label: string
  options: readonly (readonly [T, ReactNode])[]
  value: T
  onChange: (value: T) => void
}

/** One of a few, all in view. */
export const Segments = <T extends string>({ label, options, value, onChange }: SegmentsProps<T>) => (
  <span className="segmented" role="group" aria-label={label}>
    {options.map(([option, text]) => (
      <button key={option} type="button" data-mark aria-pressed={option === value} onClick={() => option !== value && onChange(option)}>
        {text}
      </button>
    ))}
  </span>
)

export interface Option {
  value: string
  /** Said beside it, in small. */
  hint?: string
}

interface ComboProps {
  label: string
  options: Option[]
  /** Anything written is accepted, whether it is in the list or not. */
  free?: boolean
  onPick: (value: string) => void
}

/** Writes a few letters and takes one of the list. It stays ready for the next. */
export function Combo({ label, options, free, onPick }: ComboProps) {
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const [open, setOpen] = useState(false)
  const list = useRef<HTMLUListElement>(null)
  const anchor = `--${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const text = query.trim()
  const found = text
    ? options.map((o) => ({ o, score: Math.max(fuzzyScore(text, o.value), o.hint ? fuzzyScore(text, o.hint) * 0.5 : 0) })).filter((f) => f.score > 0).sort((a, b) => b.score - a.score).map((f) => f.o)
    : options
  const own = free && text && !options.some((o) => o.value.toLowerCase() === text.toLowerCase()) ? text : undefined
  const shown: Option[] = own ? [...found, { value: own, hint: es.edit.asWritten }] : found

  useLayoutEffect(() => {
    if (open && shown.length > 0) list.current?.showPopover()
    else list.current?.hidePopover()
  }, [open, shown.length])
  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [at])

  const pick = (option: Option | undefined) => {
    if (!option) return
    onPick(option.value)
    setQuery('')
    setAt(0)
  }
  return (
    <span className="combo">
      <Icon name="plus" />
      <input
        data-mark value={query} placeholder={label} aria-label={label} role="combobox" aria-expanded={open} spellCheck={false}
        style={{ anchorName: anchor } as CSSProperties}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
        onBlur={() => {
          setOpen(false)
          setQuery('')
        }}
        onChange={(e) => {
          setQuery(e.target.value)
          setAt(0)
          setOpen(true)
        }}
        onKeyDown={(e) => {
          const move = { ArrowDown: 1, ArrowUp: -1 }[e.key]
          if (move) setAt((at + move + shown.length) % Math.max(1, shown.length))
          else if (e.key === 'Enter') pick(shown[at])
          else if (e.key === 'Escape') e.currentTarget.blur()
          else return
          e.preventDefault()
          e.stopPropagation()
        }}
      />
      <ul className="combo-list" popover="manual" ref={list} role="listbox" style={{ positionAnchor: anchor } as CSSProperties}>
        {shown.map((o, i) => (
          <li
            key={o.value} role="option" aria-selected={i === at} onPointerMove={() => i !== at && setAt(i)}
            onPointerDown={(e) => {
              // Keeps the writing in the field.
              e.preventDefault()
              pick(o)
            }}
          >
            {o.value}
            {o.hint && <small>{o.hint}</small>}
          </li>
        ))}
      </ul>
    </span>
  )
}

interface ChipsProps {
  values: readonly string[]
  options: Option[]
  add: string
  free?: boolean
  onChange: (values: string[]) => void
}

/** A few names, each with its ×, and room for one more. */
export const Chips = ({ values, options, add, free, onChange }: ChipsProps) => (
  <span className="chips">
    {values.map((value) => (
      <span key={value} className="name-chip">
        {value}
        <button type="button" title={es.edit.take(value)} aria-label={es.edit.take(value)} onClick={() => onChange(values.filter((v) => v !== value))}>
          <Icon name="close" />
        </button>
      </span>
    ))}
    <Combo label={add} free={free} options={options.filter((o) => !values.includes(o.value))} onPick={(value) => onChange([...values, value])} />
  </span>
)

/** Asks for the name and nothing else. */
export function AddByName({ label, placeholder = es.edit.nameOf(label), onCreate }: { label: string; placeholder?: string; onCreate: (name: string) => void }) {
  const [name, setName] = useState<string | null>(null)
  if (name === null) {
    return (
      <button className="add-by-name" data-mark onClick={() => setName('')}>
        <Icon name="plus" />
        {label}
      </button>
    )
  }
  return (
    <form
      className="add-by-name"
      onSubmit={(e) => {
        e.preventDefault()
        if (!name.trim()) return
        onCreate(name.trim())
        setName(null)
      }}
    >
      <Icon name="plus" />
      <input
        autoFocus value={name} placeholder={placeholder} aria-label={placeholder} spellCheck={false} onChange={(e) => setName(e.target.value)}
        onBlur={() => !name.trim() && setName(null)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return
          e.stopPropagation()
          setName(null)
        }}
      />
      {name.trim() && <kbd>↵</kbd>}
    </form>
  )
}

// --- Images ---------------------------------------------------------------------------------------

const filesIn = (data: DataTransfer) => [...data.files]

/** Keeps files in the campaign. With a name, they take it instead of their own. */
export function useAddMedia() {
  const { say } = useApp()
  return async (files: Iterable<File>, name?: string): Promise<Id[]> => {
    const added: Id[] = []
    for (const file of files) {
      const id = await window.auspex.addMedia(name ?? file.name.replace(/\.[^.]+$/, ''), await file.arrayBuffer()).catch(() => null)
      if (id) added.push(id)
      else say(es.edit.refused(file.name))
    }
    return added
  }
}

/** Makes something accept files that are dropped on it. */
export function dropFiles(onFiles: (files: File[]) => void) {
  const mark = (e: DragEvent<HTMLElement>, on: boolean) => {
    if (on) e.currentTarget.dataset['over'] = 'true'
    else delete e.currentTarget.dataset['over']
  }
  return {
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (!e.dataTransfer.types.includes('Files')) return
      e.preventDefault()
      mark(e, true)
    },
    onDragLeave: (e: DragEvent<HTMLElement>) => mark(e, false),
    onDrop: (e: DragEvent<HTMLElement>) => {
      mark(e, false)
      const files = filesIn(e.dataTransfer)
      if (files.length === 0) return
      e.preventDefault()
      e.stopPropagation()
      onFiles(files)
    },
  }
}

/** Everything that can be kept in a campaign. */
export const MEDIA_FILES = 'image/*,audio/*,video/mp4'

/** Opens the window that asks for files. Its input has to be somewhere in the page. */
export function useFileChooser(accept: string, onFiles: (files: File[]) => void) {
  const input = useRef<HTMLInputElement>(null)
  return {
    choose: () => input.current?.click(),
    input: (
      <input
        ref={input} type="file" hidden multiple accept={accept}
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
    ),
  }
}

export function FileButton({ label, accept, onFiles }: { label: string; accept: string; onFiles: (files: File[]) => void }) {
  const { choose, input } = useFileChooser(accept, onFiles)
  return (
    <>
      <button type="button" className="quiet add-files" data-mark onClick={choose}>
        <Icon name="plus" />
        {label}
      </button>
      {input}
    </>
  )
}

interface ImageDialogProps {
  title: string
  value: Id | undefined
  /** What an image that is added here is called. */
  name: string
  tags?: string[]
  /** Having none is also a choice, said like this. */
  none?: string
  onChoose: (image: Id | undefined) => void
  onClose: () => void
}

/** Every image of the campaign, to take one or to add another. Portraits go first when one is being chosen. */
export function ImageDialog({ title, value, name, tags = [], none, onChoose, onClose }: ImageDialogProps) {
  const { state, thumbUrl, dispatch } = useApp()
  const addMedia = useAddMedia()
  const [filter, setFilter] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const { npcs, players, media } = state.campaign
  useEffect(() => dialog.current?.showModal(), [])

  const take = async (files: File[]) => {
    const [id] = await addMedia(files.filter((f) => f.type.startsWith('image/')).slice(0, 1), name)
    if (!id) return
    dispatch({ type: 'media/change', media: id, patch: { title: name, tags } })
    choose(id)
  }
  const choose = (id: Id | undefined) => {
    onChoose(id)
    dialog.current?.close()
  }
  const files = useFileChooser('image/*', (chosen) => void take(chosen))
  const used = new Set([...Object.values(npcs), ...players].map((p) => p.portrait))
  const images = Object.values(media).filter((m) => m.kind === 'image' && !isVideo(m) && (!filter.trim() || [m.title, ...m.tags].some((t) => fuzzyScore(filter, t) > 0)))
  const isFirst = (m: (typeof images)[number]) => (used.has(m.id) || m.tags.includes('retrato')) === tags.includes('retrato')
  return (
    <dialog
      ref={dialog} className="image-picker" aria-label={title} onClose={onClose}
      onKeyDown={(e) => e.stopPropagation()} onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      onPaste={(e) => {
        const files = filesIn(e.clipboardData)
        if (files.length > 0) void take(files)
      }}
      {...dropFiles((files) => void take(files))}
    >
      <header>
        <h2>{title}</h2>
        <input autoFocus value={filter} placeholder={es.edit.filterImages} aria-label={es.edit.filterImages} spellCheck={false} onChange={(e) => setFilter(e.target.value)} />
        {files.input}
      </header>
      <div className="image-choices">
        {/* Always the first, also when nothing is found. */}
        <button type="button" className="import-image" onClick={files.choose}>
          <span><Icon name="plus" /></span>
          <small>{es.edit.importImage}</small>
        </button>
        {none && !filter.trim() && (
          <button type="button" aria-pressed={!value} onClick={() => choose(undefined)}>
            <span><Icon name="present" /></span>
            <small>{none}</small>
          </button>
        )}
        {[...images.filter(isFirst), ...images.filter((m) => !isFirst(m))].map((m) => (
          <button key={m.id} type="button" aria-pressed={m.id === value} onClick={() => choose(m.id)}>
            <span><img src={thumbUrl(m.id)} alt="" loading="lazy" /></span>
            <small>{m.title}</small>
          </button>
        ))}
      </div>
      <p className="hint">{es.edit.imageHint}</p>
    </dialog>
  )
}

/** The portrait itself is the control: touch it to choose another, or drop an image on it. */
export function PortraitPicker({ value, name, onChange }: { value?: Id; name: string; onChange: (image: Id | undefined) => void }) {
  const { state, thumbUrl, dispatch } = useApp()
  const addMedia = useAddMedia()
  const [open, setOpen] = useState(false)
  const drop = async (files: File[]) => {
    const [id] = await addMedia(files.filter((f) => f.type.startsWith('image/')).slice(0, 1), name)
    if (!id) return
    dispatch({ type: 'media/change', media: id, patch: { title: name, tags: ['retrato'] } })
    onChange(id)
  }
  return (
    <>
      <button type="button" className="portrait-pick" data-mark title={es.edit.changePortrait} aria-label={es.edit.changePortrait} onClick={() => setOpen(true)} {...dropFiles((files) => void drop(files))}>
        {value && state.campaign.media[value] ? <img src={thumbUrl(value)} alt="" /> : <Icon name="present" />}
        <span><Icon name="picture" /></span>
      </button>
      {open && (
        <ImageDialog title={es.edit.portraitOf(name)} value={value} name={name} tags={['retrato']} none={es.edit.noPortrait} onChoose={onChange} onClose={() => setOpen(false)} />
      )}
    </>
  )
}
