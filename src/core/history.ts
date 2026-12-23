import { same } from './files/yaml'
import type { AppState } from './model'
import { isUndoable, reduce, type Action, type Clock, type RollD10 } from './reducer'

const LIMIT = 100

/**
 * One value that changed. A missing `before` or `after` means that there was nothing there.
 * Items of a list that have an id are found by "#id", so that a step still fits after others are added.
 */
interface Change {
  at: string[]
  before?: unknown
  after?: unknown
}

type Step = Change[]

/** What can be kept between one run of the app and the next. */
export interface SavedHistory {
  past: Step[]
  future: Step[]
}

/** Undo never touches what the players see and hear. */
const STAGE = new Set(['live/tv', 'live/music', 'live/settings', 'live/combat/image'])

type Node = Record<string, unknown>
const isNode = (value: unknown): value is Node => typeof value === 'object' && value !== null && !Array.isArray(value)
const hasIds = (value: unknown): value is (Node & { id: string })[] =>
  Array.isArray(value) && value.length > 0 && value.every((item) => isNode(item) && typeof item['id'] === 'string')

function diff(before: unknown, after: unknown, at: string[], out: Step): void {
  if (before === after || STAGE.has(at.join('/'))) return
  if (isNode(before) && isNode(after)) {
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) diff(before[key], after[key], [...at, key], out)
  } else if (hasIds(before) && hasIds(after) && before.length === after.length && before.every((item, i) => item.id === after[i]!.id)) {
    before.forEach((item, i) => diff(item, after[i], [...at, `#${item.id}`], out))
  } else if (!same(before, after)) out.push({ at, before, after })
}

const child = (node: unknown, key: string): unknown =>
  Array.isArray(node) ? node.find((item: Node) => key === `#${String(item['id'])}`) : isNode(node) ? node[key] : undefined

/** The image of a fight may have changed since, and that is no obstacle. */
function fits(current: unknown, expected: unknown, at: string[]): boolean {
  if (at.join('/') !== 'live/combat' || !isNode(current) || !isNode(expected)) return same(current, expected)
  return same({ ...current, image: null }, { ...expected, image: null })
}

function put(node: unknown, at: string[], value: unknown): unknown {
  const [key, ...rest] = at
  if (key === undefined) return value
  if (Array.isArray(node)) return node.map((item: Node) => (key === `#${String(item['id'])}` ? put(item, rest, value) : item))
  const copy = { ...(node as Node) }
  const next = put(copy[key], rest, value)
  if (next === undefined) delete copy[key]
  else copy[key] = next
  return copy
}

/** Typing in one field is one undo step, not one per keystroke. */
function typingKey(action: Action): string | null {
  switch (action.type) {
    case 'calendar/sentence':
    case 'calendar/festivity':
      return `${action.type}:${action.day}`
    case 'xp/general':
      return `${action.type}:${action.session}`
    case 'xp/adjust':
      return `${action.type}:${action.session}:${action.player}`
    case 'page/edit':
      return action.typing ? `${action.type}:${action.page}:${action.notes ? 'notes' : 'body'}` : null
    case 'page/change':
    case 'npc/change':
    case 'player/change':
    case 'fight/change':
    case 'media/change': {
      const { type, typing, patch, ...which } = action
      return typing ? `${type}:${Object.values(which).join()}:${Object.keys(patch).join()}` : null
    }
    default:
      return null
  }
}

/** The application state with undo and redo. */
export class History {
  #past: Step[] = []
  #future: Step[] = []
  /** The field being typed in, and how everything was before. */
  #typing: { key: string; from: AppState } | null = null

  constructor(
    public state: AppState,
    private readonly d10: RollD10,
    private readonly clock: Clock,
  ) {}

  dispatch(action: Action): void {
    const next = reduce(this.state, action, this.d10, this.clock)
    if (next === this.state) return
    if (isUndoable(action)) this.#record(next, typingKey(action))
    this.state = next
  }

  #record(next: AppState, key: string | null): void {
    const goesOn = key !== null && this.#typing?.key === key
    const from = goesOn ? this.#typing!.from : this.state
    const step: Step = []
    diff(from, next, [], step)
    if (goesOn) this.#past.pop()
    // An empty step stays while typing, because the next letter replaces it.
    if (step.length > 0 || key !== null) this.#past = [...this.#past.slice(-LIMIT + 1), step]
    this.#typing = key === null ? null : { key, from }
    this.#future = []
  }

  undo(): boolean {
    return this.#travel(this.#past, this.#future, 'after', 'before')
  }

  redo(): boolean {
    return this.#travel(this.#future, this.#past, 'before', 'after')
  }

  #travel(from: Step[], to: Step[], now: 'before' | 'after', then: 'before' | 'after'): boolean {
    this.#typing = null
    let step = from.pop()
    while (step?.length === 0) step = from.pop()
    if (!step) return false
    // Something else changed the same thing, such as a file from another PC. That is never undone blindly.
    if (!step.every(({ at, [now]: value }) => fits(at.reduce<unknown>(child, this.state), value, at))) {
      this.clear()
      return false
    }
    let next: unknown = this.state
    for (const { at, [then]: value } of step) next = put(next, at, value)
    this.state = next as AppState
    to.push(step)
    return true
  }

  clear(): void {
    this.#past = []
    this.#future = []
    this.#typing = null
  }

  get saved(): SavedHistory {
    return { past: this.#past, future: this.#future }
  }

  restore({ past, future }: SavedHistory): void {
    this.#past = past
    this.#future = future
    this.#typing = null
  }
}
