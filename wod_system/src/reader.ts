import type { HealthLevel } from './health'
import { POWER_ACTIONS, WEAPON_KINDS, type Power, type Weapon } from './model'

export type Value = string | number | boolean | null | Value[] | { [key: string]: Value }
export type Fields = { [key: string]: Value }
export const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value)

export class FieldError extends Error {
  constructor(public readonly field: string) {
    super(`Field not understood: ${field}`)
  }
}

/** Reads the fields of one file, and complains about those that make no sense. */
export class Reader {
  constructor(
    readonly data: Fields,
    private readonly where = '',
  ) {}

  #fail(key: string): never {
    throw new FieldError(this.where ? `${this.where}.${key}` : key)
  }
  text(key: string): string | undefined {
    const value = this.data[key] ?? undefined
    if (value === undefined) return undefined
    return typeof value === 'object' ? this.#fail(key) : String(value)
  }
  number(key: string): number | undefined {
    const value = this.data[key] ?? undefined
    if (value === undefined) return undefined
    return typeof value === 'number' ? value : this.#fail(key)
  }
  flag(key: string): boolean | undefined {
    const value = this.data[key] ?? undefined
    if (value === undefined) return undefined
    return typeof value === 'boolean' ? value : this.#fail(key)
  }
  oneOf<T extends string>(key: string, options: readonly T[]): T | undefined {
    const value = this.text(key)
    if (value === undefined) return undefined
    return options.find((o) => o === value) ?? this.#fail(key)
  }
  list(key: string): Value[] {
    const value = this.data[key] ?? []
    return Array.isArray(value) ? value : typeof value === 'object' ? this.#fail(key) : [value]
  }
  texts(key: string): string[] {
    return this.list(key).map((item) => (typeof item === 'object' ? this.#fail(key) : String(item)))
  }
  fields(key: string): Fields {
    const value = this.data[key] ?? {}
    return isFields(value) ? value : this.#fail(key)
  }
  inside(key: string): Reader {
    return new Reader(this.fields(key), key)
  }
  numbers(key: string): Record<string, number> {
    return Object.fromEntries(Object.entries(this.fields(key)).map(([k, v]) => [k, typeof v === 'number' ? v : this.#fail(`${key}.${k}`)]))
  }
  items(key: string): Reader[] {
    return this.list(key).map((item) => (isFields(item) ? new Reader(item, key) : this.#fail(key)))
  }
}

export const compact = <T extends object>(fields: T): T => Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as T

/** A difficulty may also be something that depends on the victim, such as FDV. */
const readDifficulty = (r: Reader): Power['difficulty'] =>
  typeof r.data['difficulty'] === 'number' ? r.number('difficulty') : r.text('difficulty')

function readDamage(r: Reader): Power['damage'] {
  if (!('damage' in r.data)) return undefined
  const damage = r.inside('damage')
  const type = damage.oneOf('type', ['c', 'l', 'a'] as const)
  const traits = 'traits' in damage.data ? damage.texts('traits') : undefined
  const bonus = damage.number('bonus')
  if (!type) throw new FieldError('damage.type')
  if (!traits?.length && bonus === undefined) throw new FieldError('damage.traits or damage.bonus')
  return compact({ type, traits, bonus, penetration: damage.number('penetration') })
}

export const readWeapon = (r: Reader): Weapon => {
  const name = r.text('name')
  const kind = r.oneOf('kind', WEAPON_KINDS)
  if (!name?.trim() || !kind) throw new FieldError(name ? `${name}.kind` : 'weapon.name')
  return compact({
    name, kind, bonus: r.number('bonus'), type: r.oneOf('type', ['c', 'l', 'a'] as const), difficulty: r.number('difficulty'),
    penetration: r.number('penetration'), reload: r.number('reload'), effect: r.text('effect') || undefined,
  })
}

export const readPower = (r: Reader): Power =>
  compact({
    name: r.text('name') ?? '',
    traits: 'traits' in r.data ? r.texts('traits') : undefined,
    dice: r.number('dice'),
    difficulty: readDifficulty(r),
    damage: readDamage(r),
    cost: 'cost' in r.data ? r.numbers('cost') : undefined,
    action: r.oneOf('action', POWER_ACTIONS),
    effect: r.text('effect') ?? '',
  })

/** Each level is written "- Malherido: -1", and with no penalty when nobody can act at it. */
export const readTrack = (r: Reader): HealthLevel[] | undefined =>
  'track' in r.data
    ? r.items('track').map(({ data }) => {
        const [level, ...rest] = Object.entries(data)
        if (!level || rest.length > 0 || (level[1] !== null && typeof level[1] !== 'number')) throw new FieldError('track')
        return { name: level[0], penalty: level[1] }
      })
    : undefined
