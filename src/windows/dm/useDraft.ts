import { useState } from 'react'

/** A field that shows the saved value, and while it is being edited, exactly what is typed. */
export function useDraft(saved: string) {
  const [draft, set] = useState<string | null>(null)
  return {
    set,
    /** Back to the saved value, without leaving the field. */
    close: () => set(null),
    editing: draft !== null,
    field: { value: draft ?? saved, onFocus: () => set(saved), onBlur: () => set(null) },
  }
}
