import { fromRules, rules, type Column } from './rules'

export type TraitKind = 'attribute' | 'ability' | 'virtue' | 'willpower' | 'pool'

/** The columns and bands of a printed sheet. */
export interface Sheet {
  attributes: Column[]
  abilities: Column[]
  disciplines: boolean
  virtues: boolean
  /** Permanent scores spent during play, besides Fuerza de Voluntad. */
  pools: string[]
}

const usualSheet = fromRules((r): Sheet => ({ attributes: r.attributes, abilities: r.abilities, disciplines: true, virtues: true, pools: [] }))

const garouSheet = fromRules(({ attributes, abilities, garouSheet: g }): Sheet => ({
  attributes, abilities: withAbilities(abilities, g.abilities),
  disciplines: g.disciplines, virtues: g.virtues, pools: Object.values(g.pools),
}))

const withAbilities = (columns: Column[], added: Record<string, string[]>): Column[] =>
  columns.map((c) => ({ ...c, traits: [...c.traits, ...(added[c.title] ?? [])] }))

/** Column title to the abilities that only some clans have, in the order of the rules. */
export const clanAbilities = fromRules((r) => {
  const columns: Record<string, string[]> = {}
  for (const byColumn of Object.values(r.clanAbilities)) {
    for (const [title, traits] of Object.entries(byColumn)) columns[title] = [...new Set([...(columns[title] ?? []), ...traits])]
  }
  return columns
})

/** Every column with all it can hold, whatever the clan or the creature. */
const fullSheet = fromRules((): Sheet => ({ ...garouSheet(), abilities: withAbilities(garouSheet().abilities, clanAbilities()) }))

/** With the abilities of the clan, and those of other clans that this character has. */
export function sheetOf(garou?: boolean, clan?: string, traits: Record<string, number> = {}): Sheet {
  const sheet = garou ? garouSheet() : usualSheet()
  const own = rules.clanAbilities[clan ?? ''] ?? {}
  const added = Object.fromEntries(Object.entries(clanAbilities()).map(([title, list]) =>
    [title, list.filter((t) => own[title]?.includes(t) || traits[t])]))
  return { ...sheet, abilities: withAbilities(sheet.abilities, added) }
}

const kinds = fromRules((r) => new Map<string, TraitKind>([
  ...r.attributes.flatMap((c) => c.traits).map((t) => [t, 'attribute'] as const),
  ...fullSheet().abilities.flatMap((c) => c.traits).map((t) => [t, 'ability'] as const),
  ...r.virtues.flat().map((t) => [t, 'virtue'] as const),
  [r.willpower, 'willpower'],
  ...garouSheet().pools.map((t) => [t, 'pool'] as const),
]))

export const traitKind = (trait: string): TraitKind | undefined => kinds().get(trait)

/** Whatever is not in the fixed lists is a discipline or something of its own. */
export const otherTraits = (traits: Record<string, number>): string[] => Object.keys(traits).filter((t) => !kinds().has(t))

/** Of those that exclude each other, the one this character has. */
export const virtuesOf = (traits: Record<string, number>): string[] =>
  rules.virtues.map((options) => options.find((t) => traits[t]) ?? options[0]!)

/** In the order of the printed sheet, with the disciplines between the abilities and the virtues. */
export function sheetOrder(disciplines: readonly string[], virtues: readonly string[] = rules.virtues.flat()): string[] {
  const { attributes, abilities, pools } = fullSheet()
  const columns = [...attributes, ...abilities].flatMap((c) => c.traits)
  return [...new Set([...columns, ...disciplines, ...virtues, rules.willpower, ...pools])]
}

export const allTraits = fromRules((r) => [...kinds().keys(), ...r.disciplines.map((d) => d.name)])
