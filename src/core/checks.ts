import { DEFAULT_DIFFICULTY, type Check, type Who } from '../../wod_system/src/dice'
import { fromRules } from '../../wod_system/src/rules'
import { allTraits } from '../../wod_system/src/traits'
import { appRules } from './rules'
import { fold, foldWithMap, isWordChar } from './text'

/** Longest first so that "Fuerza de Voluntad" beats "Fuerza". */
const traitSpellings = fromRules((): (readonly [string, string])[] =>
  [...allTraits().map((t) => [fold(t), t] as const), ...appRules.spellings.map(([written, t]) => [fold(written), t] as const)]
    .sort((a, b) => b[0].length - a[0].length))

/** Attributes win over abilities when resolving a typed prefix. */
function resolveTrait(token: string): string | undefined {
  const t = fold(token)
  const exact = appRules.shortcuts[t] ?? traitSpellings().find(([written]) => written === t)?.[1]
  if (exact) return exact
  if (t.length < 3) return undefined
  return allTraits().find((trait) => fold(trait).startsWith(t))
}

export interface FoundCheck {
  start: number
  end: number
  check: Check
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** What a check looks like in a text, with the traits that the rules have now. */
const patterns = fromRules(() => {
  const trait = `(?:${traitSpellings().map(([s]) => escape(s)).join('|')})`
  /** "jugador con más Política", "quien tenga menos dados", "PJ con Medicina más alta". */
  const who =
    `\\b(?:jugador|jugadora|pj|personaje|quien|el|la)\\s*\\(?\\s*(?:(?:que\\s+)?(?:tenga|tiene)|con)\\s+(?:el |la )?` +
    `(?:(mas|mayor|menos|menor)\\s+(?:puntuacion\\s+(?:de|en)\\s+)?(${trait}|dados)|(${trait})\\s+mas\\s+(alt|baj)[oa])\\b`
  const rolls = '(?:debe |tiene que )?(?:tirar|tira|hacer|hace)'
  return {
    trait: new RegExp(trait, 'g'),
    check: new RegExp(
      `${trait}(?:\\s*(?:\\+|\\by\\b)\\s*${trait})*\\s*,?\\s*\\(?\\s*(?:a\\s+)?(?:dificultad|dif\\.?|d)\\s*(\\d{1,2})\\s*\\)?` +
        `(?:[\\s,;(]*(?:(sin limitar(?: exitos)?)|limitad[oa]s? por (${trait}))\\)?)?`,
      'g',
    ),
    whoBefore: new RegExp(`${who}\\s*\\)?\\s*[,:]?\\s*(?:${rolls}\\s+)?(?:una\\s+)?(?:tirada\\s+)?(?:de\\s+)?$`),
    /** Unless the same words introduce the next check. */
    whoAfter: new RegExp(`^[\\s,;(]*(?:solo\\s+)?(?:(?:lo |la )?tira\\s+)?(?:solo\\s+)?(?:el |la )?${who}(?!\\s*\\)?\\s*${rolls}\\b)`),
    spelled: new Map(traitSpellings()),
  }
})

function findWho(before: string, after: string): Who | undefined {
  const { whoBefore, whoAfter, spelled } = patterns()
  const m = whoBefore.exec(before) ?? whoAfter.exec(after)
  if (!m) return undefined
  const [, amount, what, trait, height] = m
  if (trait) return { order: height === 'alt' ? 'most' : 'least', by: spelled.get(trait)! }
  return { order: amount === 'mas' || amount === 'mayor' ? 'most' : 'least', by: what === 'dados' ? null : spelled.get(what!)! }
}

/** Finds dice checks written in plain Spanish, such as "Percepcion + Investigación (D8)". */
export function findChecks(source: string): FoundCheck[] {
  const { text, map } = foldWithMap(source)
  const { trait, check, spelled } = patterns()
  return [...text.matchAll(check)].flatMap((m) => {
    const start = m.index
    const end = start + m[0].length
    if (isWordChar(text[start - 1])) return []
    const difficulty = Number(m[1])
    if (difficulty < 2 || difficulty > 10) return []
    const pool = text.slice(start, start + m[0].search(/(?:dificultad|dif\.?|d)\s*\d/))
    const traits = [...pool.matchAll(trait)].map((t) => spelled.get(t[0])!)
    const limit: Check['limit'] = m[2]
      ? { kind: 'none' }
      : m[3]
        ? { kind: 'trait', trait: spelled.get(m[3])! }
        : { kind: 'abilities' }
    const who = findWho(text.slice(0, start), text.slice(end))
    return [{ start: map[start]!, end: map[end]!, check: { traits, difficulty, limit, ...(who && { who }) } }]
  })
}

/** Understands shorthand typed in the input, such as "des sig 8" or "int pol 6 mas pol". Every word must be a trait or the difficulty. */
export function parseTypedCheck(query: string): { check: Check; certain: boolean } | undefined {
  const asked = /\s(m[aá]s|menos)\s+(\S+)\s*$/i.exec(query)
  const by = asked && (/^dados?$/i.test(asked[2]!) ? null : resolveTrait(asked[2]!))
  if (asked && by === undefined) return undefined
  const who: Who | undefined = asked ? { order: /^m/i.test(asked[1]!) && !/^menos$/i.test(asked[1]!) ? 'most' : 'least', by: by ?? null } : undefined
  const tokens = (asked ? query.slice(0, asked.index) : query).split(/[\s+]+/).filter(Boolean)
  const traits: string[] = []
  let difficulty: number | undefined
  for (const token of tokens) {
    const number = /^d?(\d{1,2})$/i.exec(token)
    if (number) {
      if (difficulty !== undefined) return undefined
      difficulty = Number(number[1])
      continue
    }
    const trait = resolveTrait(token)
    if (!trait) return undefined
    traits.push(trait)
  }
  if (traits.length === 0 || (difficulty !== undefined && (difficulty < 2 || difficulty > 10))) return undefined
  return {
    check: { traits, difficulty: difficulty ?? DEFAULT_DIFFICULTY, limit: { kind: 'abilities' }, ...(who && { who }) },
    certain: traits.length > 1 || difficulty !== undefined,
  }
}

export const checkLabel = (check: Check): string => check.traits.join(' + ')
