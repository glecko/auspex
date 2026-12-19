import { useEffect, useLayoutEffect, useState } from 'react'

const LETTERS = 'asdfghjklqwertyuiopzxcvbnm'

interface Mark {
  element: HTMLElement
  letters: string
  top: number
  left: number
}

/** Puts a letter beside everything that can be used, so that the keyboard reaches all of it. Shown while Alt is held. */
export function Marks({ kind, onDone }: { kind: 'mark' | 'edit'; onDone: () => void }) {
  const [marks, setMarks] = useState<Mark[]>([])
  const [typed, setTyped] = useState('')

  useLayoutEffect(() => {
    const visible = [...document.querySelectorAll<HTMLElement>(`[data-${kind}]`)].filter((el) => {
      const { top, bottom, left, right, width } = el.getBoundingClientRect()
      if (width === 0 || top < 0 || bottom > window.innerHeight) return false
      const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
      // A wrapped link's centre can fall outside it, so its first line also counts.
      const line = el.getClientRects()[0]!
      const first = document.elementFromPoint(line.left + 4, line.top + line.height / 2)
      return el.contains(hit) || el.contains(first)
    })
    // The text comes first and gets single letters; what does not fit takes two.
    const inText = (el: HTMLElement) => el.closest('.leaf') !== null
    const ordered = [...visible.filter(inText), ...visible.filter((el) => !inText(el))]
    const prefixes = Math.max(0, Math.ceil((ordered.length - LETTERS.length) / (LETTERS.length - 1)))
    const singles = LETTERS.length - prefixes
    setMarks(
      ordered.slice(0, singles + prefixes * LETTERS.length).map((element, i) => {
        const { top, left } = element.getClientRects()[0]!
        const rest = i - singles
        const letters = rest < 0 ? LETTERS[i]! : LETTERS[singles + Math.floor(rest / LETTERS.length)]! + LETTERS[rest % LETTERS.length]!
        return { element, letters, top, left }
      }),
    )
  }, [kind])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['Shift', 'Control', 'Alt'].includes(e.key)) return
      if (e.key.startsWith('Arrow')) return onDone()
      e.preventDefault()
      e.stopImmediatePropagation()
      const next = typed + e.key.toLowerCase()
      const exact = marks.find((m) => m.letters === next)
      if (exact) {
        onDone()
        exact.element.click()
      } else if (marks.some((m) => m.letters.startsWith(next))) setTyped(next)
      else onDone()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onDone)
    window.addEventListener('wheel', onDone)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onDone)
      window.removeEventListener('wheel', onDone)
    }
  }, [marks, typed, onDone])

  return (
    <div className="marks">
      {marks
        .filter((m) => m.letters.startsWith(typed))
        .map((m) => (
          <kbd key={m.letters} style={{ top: m.top, left: m.left }}>
            {m.letters.slice(typed.length)}
          </kbd>
        ))}
    </div>
  )
}
