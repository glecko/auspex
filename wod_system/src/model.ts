import type { HealthLevel, Wound } from './health'

export type FormKey = number | string
export const CREATURE_KINDS = ['cainita', 'mortal', 'garou', 'otro'] as const
export type CreatureKind = (typeof CREATURE_KINDS)[number]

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
  combat?: PowerCombat
  effect: string
}

export type PowerDamage = {
  type: Wound
  traits?: string[]
  bonus?: number
  /** Points of armour it ignores. */
  penetration?: number
}

/** What a power takes from its victim, for working out fights. Dice and blood are written as what they change, such as -1. */
export type PowerToll = {
  wounds?: Wound
  /** How many wounds, 1 if missing. A list gives one for each score of the discipline. */
  amount?: number | number[]
  /** Dice of every roll. */
  dice?: number
  /** Dice of the rolls with a physical attribute. */
  physicalDice?: number
  blood?: number
  /** Blood that goes from the victim to whoever uses the power. */
  stolenBlood?: number
  /** Turns without the dice, added to those of the power. */
  turns?: number
  /** Turns in which the victim does nothing for their own side: controlled, paralysed or running away. */
  lostTurns?: number
}

/** How the roll of the victim works: one success avoids it all, each takes one from those of the power, or one ends it, rolling every lost turn. */
export const RESIST_ROLLS = ['once', 'opposed', 'eachTurn'] as const

export type PowerResist = {
  traits: string[]
  /** In words, such as "Intimidación + 3", the traits are those of whoever uses the power. */
  difficulty: number | string
  /** Missing for "once". */
  roll?: (typeof RESIST_ROLLS)[number]
  /** What the roll costs the victim. */
  cost?: Record<string, number>
}

export type PowerCombat = {
  /** Once for each success… */
  perSuccess?: PowerToll
  /** …and once however many there are. */
  onSuccess?: PowerToll
  /** Turns lost with one success, with two… and, with more than the list has, the last of them. */
  bySuccesses?: { lostTurns: number[] }
  /** Successes beyond this one add nothing. */
  max?: number
  /** The wounds, the lost dice and the lost turns, not the blood or how long the dice are lost, are multiplied by this for each kind of victim, rounding down. */
  multipliers?: Partial<Record<CreatureKind, number>>
  /** Difficulty of absorbing the wounds, with a list giving one for each score of the discipline, or "none" if nothing does. */
  soak?: number | number[] | 'none'
  /** Turns that the lost dice last. 99 for the whole fight. */
  turns?: number
  /** What the victim can roll to avoid it. */
  resist?: PowerResist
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
