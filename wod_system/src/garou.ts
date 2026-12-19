import { addWound, leastSevere, removeWound, SEVERITY, type Wound } from './health'
import type { FormKey, PowerCost, Vitals } from './model'
import { fromRules, rules } from './rules'

/** The shapes in the order a change passes through them. Undefined is the natural one. */
export const garouShapes = fromRules((r): (string | undefined)[] => [undefined, ...r.garouForms.powers.map((p) => p.name)])

const breedOf = (breed?: string) => {
  const { breeds } = rules.garouForms
  return breeds[breed ?? ''] ?? Object.values(breeds)[0]!
}

/** Breeds by name; the first is the usual one. */
export const garouBreeds = (): string[] => Object.keys(rules.garouForms.breeds)

/** The form a garou of this breed is born in. Undefined is the natural shape. */
export const breedFormKey = (breed?: string): FormKey | undefined =>
  rules.garouForms.powers.find((p) => p.form?.name === breedOf(breed).form)?.name

export type Shift = { free: true } | { free: false; successes: number; difficulty: number }

/**
 * What changing between two shapes asks for: nothing to the breed form; otherwise a roll with one success
 * for each shape on the way, at the difficulty of the one left. Undefined if either is no garou shape.
 * One point of Rabia also changes to any shape at once.
 */
export function shiftOf(from: FormKey | undefined, to: FormKey | undefined, breed?: string): Shift | undefined {
  const shapes = garouShapes()
  const at = shapes.indexOf(from as string | undefined)
  const goal = shapes.indexOf(to as string | undefined)
  if (at < 0 || goal < 0 || at === goal) return undefined
  if (to === breedFormKey(breed)) return { free: true }
  const left = rules.garouForms.powers.find((p) => p.name === from)
  return { free: false, successes: Math.abs(goal - at), difficulty: left?.form?.shift ?? rules.garouForms.natural.shift }
}

/** Without Rabia or resolución left, a garou has lost the wolf and changes only to their breed form. */
export const lostTheWolf = ({ rage, resolucion }: Pick<Vitals, 'rage' | 'resolucion'>): boolean => !rage && !resolucion

/** What changing at once, without a roll, costs. */
export const SHIFT_AT_ONCE: PowerCost = { rage: 1 }

/** One more wound. Once Incapacitado, lethal or aggravated damage kills, and so does any damage once the last level is not bashing. */
export function woundGarou(vitals: Vitals, wound: Wound, boxes: number): Partial<Vitals> {
  const { wounds, fallen } = vitals
  if (fallen === 'dead') return {}
  if (wounds.length >= boxes) {
    return wound === 'c' && leastSevere(wounds) === 'c' ? { wounds: addWound(wounds, wound, boxes) } : { fallen: 'dead' }
  }
  const next = addWound(wounds, wound, boxes)
  return { wounds: next, ...(next.length >= boxes && leastSevere(next) === 'c' && { fallen: 'knockedOut' as const }) }
}

/** Channelling Rabia, each success heals a level, the worst first; with none, the full track has its way. */
export function channelRage(vitals: Vitals, successes: number): Partial<Vitals> {
  if (successes <= 0) return { channelled: true }
  const wounds = [...vitals.wounds].sort((x, y) => SEVERITY[y] - SEVERITY[x]).slice(successes)
  return { wounds, fallen: undefined, channelled: true }
}

/** Difficulty to wake, knocked out: more with every level marked. Above 10, they cannot. */
export const wakeDifficulty = (wounds: readonly Wound[]): number => rules.garouHealth.wake.difficulty + wounds.length

/**
 * The wounds once a garou's turn begins, or undefined when nothing heals: one bashing or lethal level, the lowest first.
 * Not while Incapacitado by lethal or aggravated damage until it is settled, nor in the breed form of those who heal there as humans.
 */
export function regenerateGarou(vitals: Vitals, boxes: number, breed: string | undefined, form: FormKey | undefined): Wound[] | undefined {
  const { wounds, fallen, channelled } = vitals
  if (fallen === 'dead') return undefined
  if (wounds.length >= boxes && !channelled && leastSevere(wounds) !== 'c') return undefined
  if (form === breedFormKey(breed) && !breedOf(breed).regenerates) return undefined
  const healing = wounds.includes('c') ? 'c' : wounds.includes('l') ? 'l' : undefined
  return healing && removeWound(wounds, healing)
}
