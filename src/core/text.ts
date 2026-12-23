import { fold, foldCharacter } from '../../wod_system/src/names'

export { fold }

export interface Folded {
  text: string
  /** map[i] is the index in the original string that produced folded character i. */
  map: number[]
}

/** Accent-insensitive folding that keeps a map back to the original string. */
export function foldWithMap(input: string): Folded {
  let text = ''
  const map: number[] = []
  let i = 0
  for (const char of input) {
    for (const c of foldCharacter(char)) {
      text += c
      map.push(i)
    }
    i += char.length
  }
  map.push(input.length)
  return { text, map }
}

/** Every place where a text says something, whatever its accents, capitals and line breaks. */
export function findText(text: string, query: string): [from: number, to: number][] {
  const wanted = fold(query).replace(/\s+/g, ' ')
  if (wanted.trim() === '') return []
  const { text: folded, map } = foldWithMap(text.replace(/\s/g, ' '))
  const found: [number, number][] = []
  for (let at = folded.indexOf(wanted); at >= 0; at = folded.indexOf(wanted, at + wanted.length)) found.push([map[at]!, map[at + wanted.length]!])
  return found
}

export const isWordChar = (c: string | undefined): boolean => c !== undefined && /[\p{L}\p{N}]/u.test(c)

/**
 * Fuzzy score of `query` against `candidate`: 0 is no match, higher is better.
 * Every word of the query must match; word starts beat substrings, which beat scattered letters.
 */
export function fuzzyScore(query: string, candidate: string): number {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return 0
  const target = fold(candidate)
  const targetWords = target.split(/[^\p{L}\p{N}]+/u)
  let total = 0
  for (const word of words) {
    let best = 0
    if (target.startsWith(word)) best = 100
    else if (targetWords.some((t) => t.startsWith(word))) best = 80
    else if (word.length > 1 && target.includes(word)) best = 50
    else if (word.length > 3 && targetWords.some((t) => withinOneEdit(word, t.slice(0, word.length + 1)))) best = 30
    else if (word.length > 2 && targetWords.some((t) => t[0] === word[0] && isSubsequence(word, t))) best = 20
    if (best === 0) return 0
    total += best
  }
  return total / words.length - Math.min(target.length, 60) / 60
}

function isSubsequence(needle: string, haystack: string): boolean {
  let i = 0
  for (const c of haystack) if (c === needle[i]) i++
  return i === needle.length
}

/** One typo: a changed, missing, extra or swapped letter, against a prefix of the target word. */
function withinOneEdit(a: string, b: string): boolean {
  const limit = Math.min(a.length, b.length)
  let i = 0
  while (i < limit && a[i] === b[i]) i++
  if (i === a.length) return true
  const restA = a.slice(i)
  const matches = (x: string, y: string) => y.startsWith(x)
  return (
    matches(restA.slice(1), b.slice(i + 1)) ||
    matches(restA.slice(1), b.slice(i)) ||
    matches(restA, b.slice(i + 1)) ||
    (restA[0] === b[i + 1] && restA[1] === b[i] && matches(restA.slice(2), b.slice(i + 2)))
  )
}

/** Letters, digits and dashes: fit for a file name and for an id. */
export const slug = (text: string): string => fold(text).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'sin-nombre'

/** The wanted name, or the same with a number when it is taken. */
export function unique(wanted: string, taken: (name: string) => boolean): string {
  let name = wanted
  for (let n = 2; taken(name); n++) name = `${wanted}-${n}`
  return name
}
