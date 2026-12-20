import type { HealthLevel, Wound } from './health'
import type { Form, Power, PowerCost, Summon, Weapon, WeaponKind } from './model'
import { fold } from './names'
import type { CostTable } from './xp'

/** The shared World of Darkness house rules. */
export interface Rules {
  attributes: Column[]
  abilities: Column[]
  /** Each virtue with the ones that may take its place; the first is the usual one. */
  virtues: string[][]
  willpower: string
  initiative: string[]
  disciplines: Discipline[]
  rituals: Discipline[]
  combinations: DisciplinePower[]
  /** Clan to its disciplines. */
  clans: Record<string, string[]>
  /** Clan to the abilities only its members have on their sheets, by column title. */
  clanAbilities: Record<string, Record<string, string[]>>
  /** An ability to what whoever has none of it rolls instead. */
  fallbacks: Record<string, Fallback>
  xp: CostTable
  resolucion: { start: number; mini: number }
  /** For whoever has no track of their own. */
  track: HealthLevel[]
  healing: Record<Wound, number>
  /** What a garou rolls when the track is full, as the book says. */
  garouHealth: {
    /** Difficulty of the roll of permanent Rabia to stay up, Incapacitado by lethal or aggravated damage. */
    channel: number
    /** Roll to wake, knocked out by bashing damage, at `difficulty` plus the levels marked. */
    wake: { traits: string[]; difficulty: number }
  }
  /** By points of blood. */
  frenzy: Record<number, FrenzyCheck>
  newCharacter: {
    attributes: number
    virtues: number
    willpower: number
    generation: number
    /** Clan to the attributes its new characters have instead of `attributes`. */
    clanAttributes: Record<string, Record<string, number>>
  }
  traitMaximumByGeneration: Record<number, number>
  bloodByGeneration: Record<number, number>
  /** Most blood spent in one turn, on everything together. Also most points that blood adds to attributes in a fight. */
  bloodPerTurnByGeneration: Record<number, number>
  willpowerMaximum: number
  /** Trait to the discipline that adds to every pool with it. */
  boosts: Record<string, string>
  /** What each level of Fe Verdadera gives. */
  faith: DisciplinePower[]
  /** What powers can summon, by id. */
  summons: Record<string, Summon>
  /** What every garou can change into. */
  garouForms: GarouForms
  /** How the sheet of a garou differs from the usual one. */
  garouSheet: {
    /** Column title to the traits added at its end. */
    abilities: Record<string, string[]>
    disciplines: boolean
    virtues: boolean
    /** Permanent trait of each pool that a garou spends. */
    pools: Record<GarouPool, string>
  }
  weapons: {
    /** Pool, damage and what a weapon of each kind has unless it says otherwise. */
    kinds: Record<WeaponKind, { pool: string[]; damage: string[]; bonus: number; type: Wound; rules: string }>
    /** The rules of each kind of attack, by name: what the card of any weapon of that kind shows. */
    rules: { name: string; bookText?: string; customRules?: string }[]
    difficulty: number
    shield: { usual: number; limit: string }
    /** The attack of every cainite with a point in `needs`. */
    bite: Weapon & { needs: string; bookText?: string; customRules?: string }
  }
  creation: {
    attributes: number[]
    abilities: number[]
    clanDisciplines: number
    virtues: number
    abilityBeforeFreebies: number
    disciplineAfterFreebies: number
    virtueMaximum: number
    willpowerFrom: string
    freebies: number
    freebieCost: Record<'attribute' | 'ability' | 'discipline' | 'virtue' | 'willpower' | 'path', number>
  }
}

export const GAROU_POOLS = ['rage', 'gnosis'] as const
export type GarouPool = (typeof GAROU_POOLS)[number]

/** One column of the printed sheet. */
export interface Column {
  title: string
  traits: string[]
}

export interface Discipline {
  name: string
  powers: DisciplinePower[]
}

/** The forms of a garou, in the order a change passes through them after the natural shape. */
export interface GarouForms extends Discipline {
  /** The shape the sheet describes, which is no form of its own, and the difficulty of changing from it. */
  natural: { name: string; shift: number }
  /** Each breed with the form it is born in, and whether it regenerates there too. The first is the usual one. */
  breeds: Record<string, { form: string; regenerates: boolean }>
}

export interface DisciplinePower extends Power {
  bookText?: string
  /** A house rule about this power, in Markdown. */
  customRules?: string
  requires?: string[]
  level?: number
  /** A power acquired individually, even when its level is known. */
  chosen?: boolean
  form?: Pick<Form, 'bonus'> & {
    powers?: DisciplinePower[]
    set?: Record<string, number>
    returnCost?: PowerCost
    brawlDamage?: number
    hideDetails?: boolean
    /** Whoever has it starts every fight in it, unless the fight says otherwise. */
    start?: boolean
    /** Garou forms: the difficulty of changing from this one. */
    shift?: number
  } & ({ name: string; upgrades?: never } | { upgrades: string; name?: never })
}

export interface FrenzyCheck {
  difficulty: number
  successes: number
}

export interface Fallback {
  trait: string
  /** Added to the difficulty. */
  difficulty: number
}

/** The rules in force. Set these before using the mechanics. */
export let rules: Rules

export function setRules(next: Rules): void {
  rules = next
}

export const FAITH = 'Fe Verdadera'

/** Something worked out from the rules, until they change. */
export function fromRules<T>(work: (rules: Rules) => T): () => T {
  let known: { from: Rules; value: T } | undefined
  return () => {
    if (known?.from !== rules) known = { from: rules, value: work(rules) }
    return known!.value
  }
}

export interface PowerReference {
  key: string
  kind: 'discipline' | 'faith' | 'ritual' | 'combination' | 'form' | 'attack' | 'garou'
  group: string
  power: DisciplinePower
}

export const powerKey = (kind: PowerReference['kind'], group: string, name: string) => JSON.stringify([kind, group, name])
export const formPowerKey = (parent: string, name: string) => powerKey('form', parent, name)

export const powerReferences = fromRules((r): PowerReference[] => {
  const entries = (kind: PowerReference['kind'], { name, powers }: Discipline): PowerReference[] =>
    powers.map((power) => ({ key: powerKey(kind, name, power.name), kind, group: name, power }))
  const withForms = (entry: PowerReference): PowerReference[] => [
    entry,
    // One without a text of its own takes that of the power that gives it.
    ...(entry.power.form?.powers ?? []).map((power): PowerReference => ({
      key: formPowerKey(entry.key, power.name), kind: 'form', group: entry.power.name,
      power: power.bookText || power.customRules ? power : { ...power, bookText: entry.power.bookText, customRules: entry.power.customRules },
    })),
  ]
  return [
    ...r.disciplines.flatMap((d) => entries('discipline', d).flatMap(withForms)),
    ...entries('garou', r.garouForms).flatMap(withForms),
    ...entries('faith', { name: FAITH, powers: r.faith }),
    ...r.rituals.flatMap((d) => entries('ritual', d)),
    ...entries('combination', { name: '', powers: r.combinations }),
    ...entries('attack', { name: '', powers: [biteOf(r), ...r.weapons.rules.map((a) => ({ ...a, traits: [], effect: '' }))] }),
  ]
})

/** The bite as a power, with the pool and damage of its kind. */
export function biteOf({ weapons }: Rules): DisciplinePower {
  const { bite } = weapons
  const kind = weapons.kinds[bite.kind]
  const general = weapons.rules.find((a) => a.name === kind.rules)
  return {
    name: bite.name, traits: kind.pool, difficulty: bite.difficulty ?? weapons.difficulty,
    damage: { type: bite.type ?? kind.type, traits: kind.damage, bonus: bite.bonus ?? kind.bonus, penetration: bite.penetration },
    effect: bite.effect ?? '',
    bookText: [bite.bookText, general?.bookText].filter(Boolean).join('\n\n') || undefined,
    customRules: [bite.customRules, general?.customRules].filter(Boolean).join('\n\n') || undefined,
  }
}

/** Where the rules of a weapon's kind of attack are read. */
export const weaponRulesKey = (kind: WeaponKind) => powerKey('attack', '', rules.weapons.kinds[kind].rules)

const byKey = fromRules(() => new Map(powerReferences().map((entry) => [entry.key, entry])))
const byName = fromRules(() => new Map(powerReferences().filter(({ kind }) => kind !== 'form').map((entry) => [fold(entry.power.name), entry])))
export const powerReference = (key: string) => byKey().get(key)
/** Capitals and accents aside, as a sheet may write it. */
export const namedPowerReference = (name: string) => byName().get(fold(name))
