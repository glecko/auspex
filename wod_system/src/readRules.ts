import type { Wound } from './health'
import { CREATURE_KINDS, WEAPON_KINDS, type Summon } from './model'
import { FieldError, Reader, compact, readPower, readStats, readTrack, readWeapon, type Fields } from './reader'
import { GAROU_POOLS, type Column, type Discipline, type DisciplinePower, type GarouForms, type GarouPool, type Rules } from './rules'
import type { CostKind, CostTable } from './xp'
import { parseYaml, YamlError } from './yaml'

/** The YAML files under `data`, relative to that folder. Besides these, every one of `summons` is a creature, and an image with the same name is its own. */
export const RULE_FILES = [
  'traits.yaml', 'system.yaml', 'faith.yaml', 'weapons.yaml',
  'cainites/disciplines.yaml', 'cainites/rituals.yaml', 'cainites/combinations.yaml', 'cainites/clans.yaml', 'cainites/bite.yaml',
  'garou/forms.yaml', 'garou/traits.yaml',
] as const
export type SummonFile = `summons/${string}.yaml`
const SUMMON_IMAGES = /\.(png|jpe?g|webp|avif)$/i
export type RuleFile = (typeof RULE_FILES)[number] | SummonFile

export class RulesError extends Error {
  constructor(
    readonly file: RuleFile,
    readonly line?: number,
    /** The field that makes no sense, or that is missing. */
    readonly field?: string,
  ) {
    super(`Rules not understood: ${file} ${line ?? field ?? ''}`)
  }
}

/** Adapts a caller's text source to parsed rule files, reading each one only once. */
export function ruleFieldsFromYaml(text: (file: RuleFile) => string): (file: RuleFile) => Fields {
  const parsed = new Map<RuleFile, Fields>()
  return (file) => {
    const previous = parsed.get(file)
    if (previous) return previous
    try {
      const data = parseYaml(text(file).replace(/^\uFEFF/, '').replaceAll('\r\n', '\n'))
      parsed.set(file, data)
      return data
    } catch (error) {
      if (error instanceof YamlError) throw new RulesError(file, error.line)
      throw error
    }
  }
}

const COSTS: CostKind[] = ['attribute', 'ability', 'clanDiscipline', 'discipline', 'virtue', 'willpower']

const need = <T>(value: T | undefined, field: string): T => {
  if (value === undefined) throw new FieldError(field)
  return value
}
const number = (r: Reader, key: string) => need(r.number(key), key)

const readColumns = (r: Reader, key: string): Column[] =>
  Object.keys(r.fields(key)).map((title) => ({ title, traits: r.inside(key).texts(title) }))

function readTraits(r: Reader) {
  return {
    attributes: readColumns(r, 'attributes'),
    abilities: readColumns(r, 'abilities'),
    virtues: r.texts('virtues').map((v) => v.split('/').map((name) => name.trim())),
    willpower: need(r.text('willpower'), 'willpower'),
    initiative: r.texts('initiative'),
  }
}

function readForm(p: Reader): DisciplinePower['form'] {
  if (!('form' in p.data)) return undefined
  const form = p.inside('form')
  const name = form.text('name')
  const upgrades = form.text('upgrades')
  if (Boolean(name) === Boolean(upgrades)) throw new FieldError('form.name or form.upgrades')
  return {
    ...(upgrades ? { upgrades } : { name: need(name, 'form.name') }),
    bonus: form.numbers('bonus'), set: form.numbers('set'), powers: form.items('powers').map(readRulePower),
    returnCost: 'returnCost' in form.data ? form.numbers('returnCost') : undefined,
    brawlDamage: form.number('brawlDamage'), hideDetails: form.flag('hideDetails'), start: form.flag('start'), shift: form.number('shift'),
  }
}

function readRulePower(p: Reader): DisciplinePower {
  const power = readPower(p)
  if (!power.name.trim()) throw new FieldError('power.name')
  return {
    ...power, level: p.number('level'),
    bookText: p.text('bookText')?.trim() || undefined,
    customRules: p.text('customRules')?.trim() || undefined,
    requires: 'requires' in p.data ? p.texts('requires') : undefined,
  }
}

function readRitual(p: Reader): DisciplinePower {
  const power = readRulePower(p)
  return { ...power, action: power.action ?? 'ritual' }
}

function readDisciplines(r: Reader): Discipline[] {
  const disciplines = Object.keys(r.data).map((name) => ({
    name,
    powers: r.items(name).map((p) => ({ ...readRulePower(p), chosen: p.flag('chosen'), form: readForm(p) })),
  }))
  const powers = disciplines.flatMap((d) => d.powers)
  const names = new Set(powers.filter((p) => p.form?.name).map((p) => p.name))
  for (const { name, form } of powers) {
    if (form?.upgrades && !names.has(form.upgrades)) throw new FieldError(`${name}.form.upgrades`)
  }
  return disciplines
}

function readGarouForms(r: Reader): GarouForms {
  const natural = r.inside('natural')
  const breeds = r.inside('breeds')
  const powers = r.items('forms').map((p) => ({ ...readRulePower(p), form: readForm(p) }))
  for (const { name, form } of powers) {
    if (!form?.name) throw new FieldError(`${name}.form.name`)
    if (form.shift === undefined) throw new FieldError(`${name}.form.shift`)
  }
  const naturalName = need(natural.text('name'), 'natural.name')
  const shapes = new Set([naturalName, ...powers.map((p) => p.form!.name)])
  if (Object.keys(breeds.data).length === 0) throw new FieldError('breeds')
  return {
    name: need(r.text('name'), 'name'), natural: { name: naturalName, shift: number(natural, 'shift') }, powers,
    breeds: Object.fromEntries(Object.keys(breeds.data).map((breed) => {
      const b = breeds.inside(breed)
      const form = need(b.text('form'), `breeds.${breed}.form`)
      if (!shapes.has(form)) throw new FieldError(`breeds.${breed}.form`)
      return [breed, { form, regenerates: b.flag('regenerates') ?? false }]
    })),
  }
}

function readClans(r: Reader) {
  const disciplines = r.inside('disciplines')
  const abilities = r.inside('abilities')
  const fallbacks = r.inside('fallbacks')
  return {
    clans: Object.fromEntries(Object.keys(disciplines.data).map((clan) => [clan, disciplines.texts(clan)])),
    clanAbilities: Object.fromEntries(Object.keys(abilities.data).map((clan) => {
      const columns = abilities.inside(clan)
      return [clan, Object.fromEntries(Object.keys(columns.data).map((title) => [title, columns.texts(title)]))]
    })),
    fallbacks: Object.fromEntries(Object.keys(fallbacks.data).map((ability) => {
      const fallback = fallbacks.inside(ability)
      return [ability, { trait: need(fallback.text('trait'), `fallbacks.${ability}.trait`), difficulty: number(fallback, 'difficulty') }]
    })),
  }
}

function readSystem(r: Reader) {
  const xp = r.inside('xp')
  const resolucion = r.inside('resolucion')
  const health = r.inside('health')
  const healing = health.inside('healing')
  const garou = health.inside('garou')
  const wake = garou.inside('wake')
  const frenzy = r.inside('frenzy')
  const fresh = r.inside('newCharacter')
  const clanAttributes = fresh.inside('clanAttributes')
  const maximum = r.inside('traitMaximumByGeneration')
  const byGeneration = (key: string) => {
    const table = r.inside(key)
    const generations = Object.keys(table.data)
    if (generations.length === 0) throw new FieldError(key)
    return Object.fromEntries(generations.map((generation) => [Number(generation), number(table, generation)]))
  }
  const boosts = r.inside('boosts')
  const creation = r.inside('creation')
  const freebieCost = creation.inside('freebieCost')
  const distribution = (key: string) => {
    const values = creation.list(key)
    if (values.length !== 3 || !values.every((value) => typeof value === 'number' && Number.isInteger(value) && value >= 0)) throw new FieldError(`creation.${key}`)
    return values as number[]
  }
  return {
    xp: Object.fromEntries(COSTS.map((kind) => [kind, { first: number(xp.inside(kind), 'first'), factor: number(xp.inside(kind), 'factor') }])) as CostTable,
    resolucion: { start: number(resolucion, 'start'), mini: number(resolucion, 'mini') },
    track: need(readTrack(health), 'track'),
    healing: { c: number(healing, 'contundente'), l: number(healing, 'letal'), a: number(healing, 'agravado') } satisfies Record<Wound, number>,
    garouHealth: { channel: number(garou, 'channel'), wake: { traits: wake.texts('traits'), difficulty: number(wake, 'difficulty') } },
    frenzy: Object.fromEntries(Object.keys(frenzy.data).map((blood) => {
      const check = frenzy.inside(blood)
      return [Number(blood), { difficulty: number(check, 'difficulty'), successes: number(check, 'successes') }]
    })),
    newCharacter: {
      attributes: number(fresh, 'attributes'), virtues: number(fresh, 'virtues'), willpower: number(fresh, 'willpower'),
      generation: number(fresh, 'generation'),
      clanAttributes: Object.fromEntries(Object.keys(clanAttributes.data).map((clan) => [clan, clanAttributes.numbers(clan)])),
    },
    traitMaximumByGeneration: Object.fromEntries([3, 4, 5, 6, 7, 8].map((generation) => [generation, number(maximum, String(generation))])),
    bloodByGeneration: byGeneration('bloodByGeneration'),
    bloodPerTurnByGeneration: byGeneration('bloodPerTurnByGeneration'),
    willpowerMaximum: number(r, 'willpowerMaximum'),
    boosts: Object.fromEntries(Object.keys(boosts.data).map((trait) => [trait, need(boosts.text(trait), `boosts.${trait}`)])),
    creation: {
      attributes: distribution('attributes'), abilities: distribution('abilities'),
      clanDisciplines: number(creation, 'clanDisciplines'), virtues: number(creation, 'virtues'),
      abilityBeforeFreebies: number(creation, 'abilityBeforeFreebies'), disciplineAfterFreebies: number(creation, 'disciplineAfterFreebies'),
      virtueMaximum: number(creation, 'virtueMaximum'), willpowerFrom: need(creation.text('willpowerFrom'), 'creation.willpowerFrom'),
      freebies: number(creation, 'freebies'),
      freebieCost: {
        attribute: number(freebieCost, 'attribute'), ability: number(freebieCost, 'ability'), discipline: number(freebieCost, 'discipline'),
        virtue: number(freebieCost, 'virtue'), willpower: number(freebieCost, 'willpower'), path: number(freebieCost, 'path'),
      },
    },
  }
}

function readWeapons(r: Reader, bite: Reader): Rules['weapons'] {
  const kinds = r.inside('kinds')
  const shield = r.inside('shield')
  return {
    kinds: Object.fromEntries(WEAPON_KINDS.map((name) => {
      const kind = kinds.inside(name)
      return [name, {
        pool: kind.texts('pool'), damage: kind.texts('damage'), bonus: number(kind, 'bonus'),
        type: need(kind.oneOf('type', ['c', 'l', 'a'] as const), `kinds.${name}.type`),
        rules: need(kind.text('rules'), `kinds.${name}.rules`),
      }]
    })) as Rules['weapons']['kinds'],
    rules: r.items('rules').map((a) => ({
      name: need(a.text('name'), 'rules.name'),
      bookText: a.text('bookText')?.trim() || undefined, customRules: a.text('customRules')?.trim() || undefined,
    })),
    difficulty: number(r, 'difficulty'),
    shield: { usual: number(shield, 'usual'), limit: need(shield.text('limit'), 'shield.limit') },
    bite: {
      ...readWeapon(bite), needs: need(bite.text('needs'), 'bite.needs'),
      bookText: bite.text('bookText')?.trim() || undefined, customRules: bite.text('customRules')?.trim() || undefined,
    },
  }
}

const stemOf = (file: string) => file.replace(/^summons\/|\.\w+$/g, '')

const SUMMON = ['name', 'kind', 'traits', 'track', 'blood', 'resolucion', 'initiativeBonus', 'shield', 'weapons', 'powers', 'follows', 'times', 'boosts', 'grows', 'typical', 'forms', 'notes']

function readSummon(file: SummonFile, image: string | undefined, r: Reader): Summon {
  const wrong = Object.keys(r.data).find((key) => !SUMMON.includes(key))
  if (wrong) throw new FieldError(wrong)
  const follows = r.inside('follows')
  const boosts = r.texts('boosts')
  return compact({
    id: stemOf(file), name: need(r.text('name'), 'name'), kind: r.oneOf('kind', CREATURE_KINDS) ?? 'otro', stats: readStats(r), image,
    follows: 'follows' in r.data
      ? { traits: Object.fromEntries(Object.keys(follows.data).map((t) => [t, follows.texts(t)])), times: r.number('times') ?? 1 } : undefined,
    boosts, grows: 'grows' in r.data ? r.texts('grows') : boosts.slice(0, 1), typical: r.number('typical'),
    forms: 'forms' in r.data ? r.items('forms').map((f) => ({ name: need(f.text('name'), 'forms.name'), bonus: f.numbers('bonus') })) : undefined, notes: r.text('notes')?.trim() ?? '',
  })
}

export function readRuleFile<T>(file: RuleFile, fields: (file: RuleFile) => Fields, read: (r: Reader) => T): T {
  try {
    return read(new Reader(fields(file)))
  } catch (error) {
    if (error instanceof FieldError) throw new RulesError(file, undefined, error.field)
    throw error
  }
}

/** Validates the parsed rule files. Throws a RulesError with the offending file and field. `summons`: the files there are in that folder, with their images. */
export function readRules(fields: (file: RuleFile) => Fields, summons: readonly string[]): Rules {
  const open = <T>(file: RuleFile, read: (r: Reader) => T): T => readRuleFile(file, fields, read)
  const read: Rules = {
    ...open('traits.yaml', readTraits),
    disciplines: open('cainites/disciplines.yaml', readDisciplines),
    rituals: open('cainites/rituals.yaml', (r) => Object.keys(r.data).map((name) => ({ name, powers: r.items(name).map(readRitual) }))),
    combinations: open('cainites/combinations.yaml', (r) => r.items('powers').map(readRulePower)),
    ...open('cainites/clans.yaml', readClans),
    ...open('system.yaml', readSystem),
    faith: open('faith.yaml', (r) => readDisciplines(r)[0]?.powers ?? []),
    summons: Object.fromEntries(
      summons.filter((file): file is SummonFile => file.endsWith('.yaml'))
        .map((file) => open(file, (r) => readSummon(file, summons.find((f) => SUMMON_IMAGES.test(f) && stemOf(f) === stemOf(file)), r))).map((s) => [s.id, s]),
    ),
    weapons: open('weapons.yaml', (r) => readWeapons(r, open('cainites/bite.yaml', (b) => b))),
    garouForms: open('garou/forms.yaml', readGarouForms),
    garouSheet: open('garou/traits.yaml', (r) => ({
      abilities: Object.fromEntries(Object.keys(r.fields('abilities')).map((title) => [title, r.inside('abilities').texts(title)])),
      disciplines: r.flag('disciplines') ?? true, virtues: r.flag('virtues') ?? true,
      pools: Object.fromEntries(GAROU_POOLS.map((pool) => [pool, need(r.inside('pools').text(pool), `pools.${pool}`)])) as Record<GarouPool, string>,
    })),
  }
  const columns = new Set(read.abilities.map(({ title }) => title))
  for (const [clan, abilities] of Object.entries(read.clanAbilities)) {
    for (const title of Object.keys(abilities)) if (!columns.has(title)) throw new RulesError('cainites/clans.yaml', undefined, `abilities.${clan}.${title}`)
  }
  for (const { name, combat } of read.disciplines.flatMap((d) => d.powers)) {
    if (!combat?.summon) continue
    const creature = read.summons[combat.summon.creature]
    if (!creature) throw new RulesError('cainites/disciplines.yaml', undefined, `${name}.combat.summon.creature`)
    if ((combat.summon.points || combat.summon.boost) && !creature.boosts.length) throw new RulesError(`summons/${creature.id}.yaml`, undefined, 'boosts')
  }
  return read
}
