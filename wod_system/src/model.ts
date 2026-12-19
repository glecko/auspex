import type { HealthLevel, Wound } from './health'

export type FormKey = number | string
export type CreatureKind = 'cainita' | 'mortal' | 'garou' | 'otro'

/** What using a power takes: the main action of the turn, the additional one, nothing because it is always on, nothing even out of turn, or several turns. */
export const POWER_ACTIONS = ['main', 'additional', 'passive', 'reflex', 'ritual'] as const
export type PowerAction = (typeof POWER_ACTIONS)[number]

export interface Power {
  name: string
  reference?: string
  /** Traits or disciplines added together… */
  traits?: string[]
  /** …or a fixed number of dice. */
  dice?: number
  /** A number, or what it depends on, such as FDV. */
  difficulty?: number | string
  damage?: PowerDamage
  cost?: PowerCost
  /** Missing for the main one. */
  action?: PowerAction
  /** Of a weapon: the turns that go by, reloading or taking aim, between one attack and the next. */
  reload?: number
  effect: string
}

export type PowerDamage = {
  type: Wound
  traits?: string[]
  bonus?: number
  /** Points of armour it ignores. */
  penetration?: number
}

export const WEAPON_KINDS = ['brawl', 'melee', 'distance', 'thrown'] as const
export type WeaponKind = (typeof WEAPON_KINDS)[number]

/** An attack whose pool and damage the rules give for its kind. Anything missing is that of the kind. */
export interface Weapon {
  name: string
  kind: WeaponKind
  bonus?: number
  type?: Wound
  difficulty?: number
  penetration?: number
  /** Turns that go by, reloading or taking aim, between one attack and the next. */
  reload?: number
  effect?: string
}

export type PowerCost = {
  blood?: number
  resolucion?: number
  rage?: number
  gnosis?: number
}

export interface Stats {
  traits: Record<string, number>
  /** Missing for the usual one. */
  track?: HealthLevel[]
  blood?: number
  /** Cainites only: the most they can spend in one turn, which their generation gives. */
  bloodPerTurn?: number
  resolucion?: number
  faith?: number
  initiativeBonus?: number
  powers: Power[]
  weapons?: Weapon[]
  /** Dice of defence of a shield, before the limit of the rules. */
  shield?: number
  cainite?: boolean
  garou?: boolean
}

export interface Form {
  name: string
  /** Added to the base traits while in this form. */
  bonus: Record<string, number>
  powers?: Power[]
  /** A version of a mortal with another level of Fe Verdadera. */
  faith?: number
}

export interface Vitals {
  wounds: Wound[]
  blood: number
  /** Temporary willpower. The permanent one is the trait Fuerza de Voluntad. */
  resolucion: number
  /** Garou only: temporary Rabia and Gnosis. The permanent ones are traits. */
  rage?: number
  gnosis?: number
  /** Garou only: knocked out by bashing damage until they wake, or dead. */
  fallen?: 'knockedOut' | 'dead'
  /** Garou only: they have already channelled their Rabia to stay up, which they can do once a scene. */
  channelled?: boolean
  /** Caller-supplied day marker, compared for equality when healing aggravated damage. */
  aggravatedHealed?: number
  /** Players only: small merits that become a point of resolución. */
  mini?: number
}
