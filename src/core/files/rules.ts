import { es } from '../../ui/strings'
import { readRuleFile, readRules, ruleFieldsFromYaml, type RuleFile } from '../../../wod_system/src/readRules'
import { FieldError } from '../../../wod_system/src/reader'
import type { DisciplinePower } from '../../../wod_system/src/rules'
import { powerSlug, type AppRules } from '../rules'
import { fold } from '../text'

/** The house rules, then those of each power that has its own, grouped where they are the same. */
function houseRules(document: string, groups: { title: string; powers: Pick<DisciplinePower, 'name' | 'customRules'>[] }[]): string {
  const sections = groups.flatMap(({ title, powers }) => {
    const byText = new Map<string, string[]>()
    for (const { name, customRules } of powers) if (customRules) byText.set(customRules, [...(byText.get(customRules) ?? []), name])
    if (byText.size === 0) return []
    const link = (name: string) => `[${name}](power:${powerSlug(name)})`
    return [`### ${title}`, ...[...byText].map(([text, names]) => `**${names.map(link).join(' · ')}**\n\n${text}`)]
  })
  return sections.length === 0 ? document : [document.trimEnd(), `## ${es.ruleDocument.powers}`, ...sections].join('\n\n') + '\n'
}

/** `summons`: the files there are in that folder, with their images. */
export function readAppRules(text: (file: RuleFile | 'house-rules.md') => string, summons: readonly string[]): AppRules {
  const fields = ruleFieldsFromYaml(text)
  const system = readRules(fields, summons)
  const { spellings, shortcuts } = readRuleFile('traits.yaml', fields, (r) => {
    const also = r.inside('alsoWritten')
    const shortcuts = r.inside('shortcuts')
    return {
      spellings: Object.keys(also.data).flatMap((trait) => also.texts(trait).map((written): [string, string] => [written, trait])),
      shortcuts: Object.fromEntries(Object.keys(shortcuts.data).map((key) => [fold(key), shortcuts.text(key) ?? ''])),
    }
  })
  const yearBegins = readRuleFile('system.yaml', fields, (r) => {
    const year = r.inside('yearBegins')
    const month = year.number('month')
    if (month === undefined) throw new FieldError('month')
    const day = year.number('day')
    if (day === undefined) throw new FieldError('day')
    return { month, day }
  })
  const { bite } = system.weapons
  const document = houseRules(text('house-rules.md').replace(/^\uFEFF/, '').replaceAll('\r\n', '\n'), [
    { title: es.ruleDocument.attacks, powers: [bite, ...system.weapons.rules] },
    ...system.disciplines.map((d) => ({ title: d.name, powers: d.powers.flatMap((p) => [p, ...(p.form?.powers ?? [])]) })),
    { title: es.ruleDocument.faith, powers: system.faith },
    ...system.rituals.map((d) => ({ title: es.ruleDocument.rituals(d.name), powers: d.powers })),
    { title: es.ruleDocument.combinations, powers: system.combinations },
    { title: system.garouForms.name, powers: system.garouForms.powers.flatMap((p) => [p, ...(p.form?.powers ?? [])]) },
  ])
  return { system, spellings, shortcuts, yearBegins, document }
}
