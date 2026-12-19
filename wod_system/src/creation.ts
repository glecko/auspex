import { rules, type Column } from './rules'
import { otherTraits, sheetOf, virtuesOf } from './traits'
import { clanDisciplinesOf } from './xp'

/** A column of the sheet and the points of the creation it can hold. */
export interface ColumnPoints {
  title: string
  points: number
  /** Matched with this column in the best possible way. */
  budget: number
}

export type CreationWarning =
  | { kind: 'range'; trait: string; score: number; min: number; max: number }
  | {
      kind: 'attributes' | 'abilities'
      columns: ColumnPoints[]
      expected: number[]
      /** Scores above the most that the creation can give, with that most. Only the rest counts. */
      capped: { trait: string; score: number }[]
      cap: number
      /** The usual free point of each trait. */
      base: number
    }
  | { kind: 'disciplines' | 'virtues' | 'freebies'; actual: number; expected: number }
  | { kind: 'clan' | 'willpower' }

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
const descending = (values: number[]) => values.toSorted((left, right) => right - left)

export const generationLimit = (generation: number) => rules.traitMaximumByGeneration[Math.min(8, Math.max(3, Math.trunc(generation)))]!

interface StartingSheet {
  generation?: number
  clan: string
  start: Record<string, number>
}

export function creationWarnings({ generation, clan: clanName, start }: StartingSheet, limitStartingAbilities = true): CreationWarning[] {
  const { creation, newCharacter } = rules
  const { freebieCost, disciplineAfterFreebies, virtueMaximum } = creation
  const cap = generationLimit(generation ?? newCharacter.generation)
  const warnings: CreationWarning[] = []
  const checked = new Set<string>()
  const score = (trait: string) => start[trait] ?? 0
  const range = (trait: string, min: number, max: number) => {
    checked.add(trait)
    const value = score(trait)
    if (value < min || value > max) warnings.push({ kind: 'range', trait, score: value, min, max })
  }
  const columns = (kind: 'attributes' | 'abilities', groups: Column[], base: (trait: string) => number, cap: number) => {
    const expected = descending(creation[kind])
    // The fullest column takes the largest share, and so on: if that does not fit, nothing does.
    const found = groups
      .map(({ title, traits }) => ({ title, points: sum(traits.map((trait) => Math.max(0, Math.min(score(trait), cap) - base(trait)))) }))
      .sort((left, right) => right.points - left.points)
      .map((column, index) => ({ ...column, budget: expected[index] ?? 0 }))
    if (found.some(({ points, budget }) => points < budget)) {
      const capped = groups.flatMap(({ traits }) => traits.filter((trait) => score(trait) > cap).map((trait) => ({ trait, score: score(trait) })))
      warnings.push({ kind, columns: found, expected, capped, cap, base: kind === 'attributes' ? newCharacter.attributes : 0 })
    }
    const covered = sum(found.map(({ points, budget }) => Math.min(budget, points)))
    return sum(groups.flatMap(({ traits }) => traits.map((trait) => Math.max(0, score(trait) - base(trait))))) - covered
  }
  const clanAttributes = newCharacter.clanAttributes[clanName] ?? {}
  const freeAttribute = (trait: string) => clanAttributes[trait] ?? newCharacter.attributes
  const abilities = sheetOf(false, clanName, start).abilities
  for (const { traits } of rules.attributes) for (const trait of traits) range(trait, freeAttribute(trait), cap)
  for (const { traits } of abilities) for (const trait of traits) range(trait, 0, cap)
  const extraAttributes = columns('attributes', rules.attributes, freeAttribute, cap)
  const extraAbilities = columns('abilities', abilities, () => 0, limitStartingAbilities ? Math.min(cap, creation.abilityBeforeFreebies) : cap)

  const clan = clanDisciplinesOf(clanName)
  const disciplines = [...new Set([...clan, ...otherTraits(start)])]
  const disciplineCap = Math.min(cap, disciplineAfterFreebies)
  for (const trait of disciplines) range(trait, 0, disciplineCap)
  const clanDots = sum(clan.map((trait) => Math.max(0, Math.min(score(trait), disciplineCap))))
  if (!clan.length) warnings.push({ kind: 'clan' })
  else if (clanDots < creation.clanDisciplines) warnings.push({ kind: 'disciplines', actual: clanDots, expected: creation.clanDisciplines })
  const extraDisciplines = sum(disciplines.map((trait) => Math.max(0, score(trait)))) - Math.min(clanDots, creation.clanDisciplines)

  const virtues = virtuesOf(start)
  for (const trait of virtues) range(trait, newCharacter.virtues, Math.min(cap, virtueMaximum))
  for (const trait of Object.keys(start)) if (!checked.has(trait) && score(trait) > cap) range(trait, 0, cap)
  const virtueDots = (trait: string) => Math.max(0, Math.min(score(trait), virtueMaximum))
  const allocated = sum(virtues.map(virtueDots))
  if (allocated < creation.virtues) warnings.push({ kind: 'virtues', actual: allocated, expected: creation.virtues })

  range(rules.willpower, newCharacter.willpower, rules.willpowerMaximum)
  const courage = creation.willpowerFrom
  const minCourage = Math.max(newCharacter.virtues, creation.virtues - sum(virtues.filter((trait) => trait !== courage).map(virtueDots)))
  const willpower = score(rules.willpower)
  const maxCourage = Math.min(virtueMaximum, score(courage), creation.virtues - (virtues.length - 1) * newCharacter.virtues)
  if (allocated >= creation.virtues && willpower < minCourage) warnings.push({ kind: 'willpower' })
  const extraWillpower = Math.max(0, willpower - maxCourage)
  const spent = extraAttributes * freebieCost.attribute + extraAbilities * freebieCost.ability
    + extraDisciplines * freebieCost.discipline + Math.max(0, allocated - creation.virtues) * freebieCost.virtue
    + extraWillpower * freebieCost.willpower
  if (spent > creation.freebies) warnings.push({ kind: 'freebies', actual: spent, expected: creation.freebies })
  return warnings
}