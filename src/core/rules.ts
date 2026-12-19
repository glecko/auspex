import { fromRules, powerReferences, setRules, type Rules } from '../../wod_system/src/rules'
import { fold } from './text'

/** Everything Auspex loads alongside the shared mechanics. */
export interface AppRules {
  system: Rules
  spellings: [string, string][]
  shortcuts: Record<string, string>
  yearBegins: { month: number; day: number }
  document: string
}

export let appRules: AppRules

export function setAppRules(next: AppRules): void {
  appRules = next
  setRules(next.system)
}

/** How a power is written in a link: `[Caldero de Sangre](power:caldero-de-sangre)`. */
export const powerSlug = (name: string) => fold(name).replace(/[^a-z0-9ñ]+/g, '-').replace(/^-|-$/g, '')

const bySlug = fromRules(() => new Map(powerReferences().filter(({ kind }) => kind !== 'form').map((entry) => [powerSlug(entry.power.name), entry])))
export const sluggedPowerReference = (slug: string) => bySlug().get(slug)
