import type { CreatureKind, Vitals } from './model'
import { rules } from './rules'

export type Wound = 'a' | 'l' | 'c'

export interface HealthLevel {
  name: string
  /** Null means the creature cannot act at this level. */
  penalty: number | null
}

export const SEVERITY: Record<Wound, number> = { c: 0, l: 1, a: 2 }
const BY_SEVERITY: Wound[] = ['c', 'l', 'a']

const sortWounds = (wounds: readonly Wound[]): Wound[] => [...wounds].sort((x, y) => SEVERITY[y] - SEVERITY[x])

/** Adds one wound. On a full track it upgrades the least severe box instead. */
export function addWound(wounds: readonly Wound[], wound: Wound, boxes: number): Wound[] {
  if (wounds.length < boxes) return sortWounds([...wounds, wound])
  const sorted = sortWounds(wounds)
  const least = sorted.at(-1)
  if (least === undefined || least === 'a') return sorted
  const upgraded = BY_SEVERITY[Math.max(SEVERITY[least] + 1, SEVERITY[wound])]!
  return sortWounds([...sorted.slice(0, -1), upgraded])
}

export function removeWound(wounds: readonly Wound[], wound: Wound): Wound[] {
  const at = wounds.indexOf(wound)
  return at < 0 ? [...wounds] : wounds.filter((_, i) => i !== at)
}

export type Collapse = 'Muerte definitiva' | 'Muerto' | 'Letargo' | 'Tullido' | 'Inconsciente' | 'Incapacitado'

export interface Condition {
  /** Name of the current level, or the collapse state; undefined when unhurt. */
  word?: string
  penalty: number
  collapse?: Collapse
  /** Out of the turn order until healed. */
  out: boolean
  /** Garou knocked out by bashing damage: their turn still comes, to heal and maybe wake. */
  wakes?: boolean
  /** Garou unconscious from lethal damage, who lie in their breed form. */
  breedForm?: boolean
}

/** The wound in the lowest box, which is the least severe. */
export const leastSevere = (wounds: readonly Wound[]): Wound | undefined =>
  wounds.reduce<Wound | undefined>((least, w) => (least === undefined || SEVERITY[w] < SEVERITY[least] ? w : least), undefined)

export function condition(
  wounds: readonly Wound[], track: readonly HealthLevel[], kind: CreatureKind, garou: Pick<Vitals, 'fallen' | 'channelled'> = {},
): Condition {
  if (kind === 'garou') return garouCondition(wounds, track, garou)
  if (wounds.length === 0) return { penalty: 0, out: false }
  if (wounds.length >= track.length) {
    const grave = wounds.every((w) => w !== 'c')
    // Mortals and others die of a track full of lethal or aggravated wounds; bashing ones knock them out.
    if (kind !== 'cainita') return grave ? DIED : { word: 'Inconsciente', collapse: 'Inconsciente', penalty: 0, out: true }
    if (wounds.every((w) => w === 'a')) return DEAD
    return grave ? { word: 'Letargo', collapse: 'Letargo', penalty: 0, out: true } : { word: 'Tullido', collapse: 'Tullido', penalty: -5, out: false }
  }
  return levelOf(wounds, track)
}

const levelOf = (wounds: readonly Wound[], track: readonly HealthLevel[]): Condition => {
  const level = track[wounds.length - 1]!
  return { word: level.name, penalty: level.penalty ?? -5, out: false }
}

const DEAD: Condition = { word: 'Muerte definitiva', collapse: 'Muerte definitiva', penalty: 0, out: true }

const DIED: Condition = { word: 'Muerto', collapse: 'Muerto', penalty: 0, out: true }
const KNOCKED_OUT: Condition = { word: 'Inconsciente', collapse: 'Inconsciente', penalty: 0, out: true, wakes: true }

/**
 * Incapacitado by bashing damage, a garou is knocked out in their form until they wake. By lethal or aggravated damage,
 * they may channel their Rabia once a scene to stay up; otherwise lethal damage leaves them unconscious in their breed form,
 * and aggravated damage kills them. `fallen` keeps whatever the wounds alone no longer tell.
 */
function garouCondition(wounds: readonly Wound[], track: readonly HealthLevel[], { fallen, channelled }: Pick<Vitals, 'fallen' | 'channelled'>): Condition {
  if (fallen === 'dead') return DIED
  if (wounds.length >= track.length) {
    const lowest = leastSevere(wounds)
    if (lowest === 'c') return KNOCKED_OUT
    if (!channelled) return { word: 'Incapacitado', collapse: 'Incapacitado', penalty: 0, out: true }
    return lowest === 'l' ? { word: 'Inconsciente', collapse: 'Inconsciente', penalty: 0, out: true, breedForm: true } : DIED
  }
  if (fallen === 'knockedOut') return KNOCKED_OUT
  return wounds.length === 0 ? { penalty: 0, out: false } : levelOf(wounds, track)
}

export const healingCost = (kind: CreatureKind, wound: Wound): number => kind === 'cainita' ? rules.healing[wound] : 0

/** Heals one wound. Unless `enforceLimits` is false, a cainite needs the blood it costs and heals one aggravated a day at most. */
export function healWound(
  vitals: Vitals, kind: CreatureKind, wound: Wound, day: number, { enforceLimits = true }: { enforceLimits?: boolean } = {},
): Partial<Vitals> {
  if (!vitals.wounds.includes(wound)) return {}
  const cost = healingCost(kind, wound)
  if (enforceLimits && (vitals.blood < cost || exceedsAggravatedLimit(vitals, kind, day, wound === 'a' ? 1 : 0))) return {}
  return {
    wounds: removeWound(vitals.wounds, wound),
    blood: Math.max(0, vitals.blood - cost),
    ...(wound === 'a' ? { aggravatedHealed: day } : {}),
  }
}

/** Whether healing `count` more aggravated wounds today goes past one a day. */
export const exceedsAggravatedLimit = (vitals: Vitals, kind: CreatureKind, day: number, count: number): boolean =>
  kind === 'cainita' && vitals.wounds.includes('a') && (count > 1 || (count === 1 && vitals.aggravatedHealed === day))
