import { useLayoutEffect, useRef, useState } from 'react'
import type { FilesState } from '../../preload/api'
import { es } from '../../ui/strings'
import { useApp } from './app'
import { Icon } from './Icon'

/** Appears in the menu only when a file needs a decision, and opens the review. */
export function FilesNotice({ onOpen }: { onOpen: () => void }) {
  const { problems, conflicts, saveFailed } = useApp().snapshot.files
  const count = problems.length + conflicts.length
  return (
    <>
      {saveFailed && (
        <p className="files-notice" role="alert" title={es.files.failedHint}>
          <Icon name="alert" />
          {es.files.failed}
        </p>
      )}
      {count > 0 && (
        <button className="files-notice" data-mark onClick={onOpen}>
          <Icon name="alert" />
          {es.files.pending(count)}
        </button>
      )}
    </>
  )
}

const why = ({ kind, line, detail }: FilesState['problems'][number]): string => {
  if (kind === 'markers') return es.files.markers
  if (kind === 'duplicate') return es.files.duplicate(detail!)
  return [line && es.files.line(line), detail && es.files.field(detail), es.files.unreadable].filter(Boolean).join(' ')
}

/** Both versions of what changed twice, and the raw text of what could not be read. */
export function FilesReview({ onClose }: { onClose: () => void }) {
  const { problems, conflicts } = useApp().snapshot.files
  const [chosen, setChosen] = useState<string | null>(null)
  const paths = [...conflicts.map((c) => c.path), ...problems.map((p) => p.path)]
  const path = chosen && paths.includes(chosen) ? chosen : paths[0]
  const conflict = conflicts.find((c) => c.path === path)
  const problem = problems.find((p) => p.path === path)
  return (
    <section className="files" aria-label={es.files.title}>
      <header>
        <h1>{es.files.title}</h1>
        <button className="quiet" data-mark title={es.close} aria-label={es.close} onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      {paths.length > 1 && (
        <ul className="files-list">
          {paths.map((p) => (
            <li key={p}>
              <button data-mark aria-current={p === path} onClick={() => setChosen(p)}>
                {p}
              </button>
            </li>
          ))}
        </ul>
      )}
      {conflict ? (
        <>
          <p>
            <b>{conflict.path}</b> {es.files.both}
          </p>
          <div className="files-both">
            <Version title={es.files.mine} action={es.files.keepMine} text={conflict.mine} other={conflict.disk} onKeep={() => void window.auspex.resolve(conflict.path, true)} />
            <Version title={es.files.disk} action={es.files.keepDisk} text={conflict.disk} other={conflict.mine} onKeep={() => void window.auspex.resolve(conflict.path, false)} />
          </div>
        </>
      ) : (
        problem && (
          <>
            <p>
              <b>{problem.path}</b> {why(problem)}
            </p>
            <Raw text={problem.text} marked={(row, i) => i + 1 === problem.line || (problem.kind === 'markers' && /^(<{7}|={7}|>{7})( |$)/.test(row))} />
          </>
        )
      )}
    </section>
  )
}

interface VersionProps {
  title: string
  action: string
  text: string
  other: string
  onKeep: () => void
}

function Version({ title, action, text, other, onKeep }: VersionProps) {
  const theirs = new Set(other.split(/\r?\n/))
  return (
    <div>
      <div className="files-version">
        <h2>{title}</h2>
        <button className="primary" data-mark onClick={onKeep}>
          {action}
        </button>
      </div>
      <Raw text={text} marked={(row) => row.trim() !== '' && !theirs.has(row)} />
    </div>
  )
}

/** The text as it is in the file, opened at the first line that matters. */
function Raw({ text, marked }: { text: string; marked: (row: string, index: number) => boolean }) {
  const box = useRef<HTMLPreElement>(null)
  useLayoutEffect(() => {
    const first = box.current?.querySelector<HTMLElement>('[data-marked=true]')
    if (first) box.current!.scrollTop = first.offsetTop - box.current!.clientHeight / 3
  }, [text])
  return (
    <pre className="raw" ref={box}>
      {text.split(/\r?\n/).map((row, i) => (
        <span key={i} data-marked={marked(row, i)}>
          {row || ' '}
        </span>
      ))}
    </pre>
  )
}
