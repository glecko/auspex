import { isFields, type Fields, type Value } from '../../../wod_system/src/reader'
import { parseYamlDocument, YamlError, type YamlNode } from '../../../wod_system/src/yaml'

export { isFields, type Fields, type Value }
export { parseYaml, YamlError } from '../../../wod_system/src/yaml'

/** Equal in content: a missing key and an undefined one are the same. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, i) => same(item, b[i]))
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>]
  for (const key in x) if (!same(x[key], y[key])) return false
  for (const key in y) if (y[key] !== undefined && x[key] === undefined) return false
  return true
}

/** Words that some readers of YAML take for something else than text. */
const AMBIGUOUS = /^(y|n|yes|no|on|off|null|true|false|~|[-+]?[\d.][\d_.,]*(e[-+]?\d+)?|[-+]?0[xo].*|[-+]?\.(inf|nan))$/i

function quote(text: string, inline: boolean): string {
  const plain =
    text !== '' && text === text.trim() && !AMBIGUOUS.test(text) && !/^[-?:](\s|$)|^[[\]{},#&*!|>'"%@`]|: |:$| #|[\p{Cc}\p{Zl}\p{Zp}]/u.test(text) &&
    !(inline && /[,[\]{}:]/.test(text))
  return plain ? text : JSON.stringify(text)
}

const inlineValue = (value: Value): string => {
  if (Array.isArray(value)) return `[${value.map(inlineValue).join(', ')}]`
  if (isFields(value)) {
    const pairs = defined(value).map(([k, v]) => `${quote(k, true)}: ${inlineValue(v)}`)
    return pairs.length > 0 ? `{ ${pairs.join(', ')} }` : '{}'
  }
  return typeof value === 'string' ? quote(value, true) : String(value)
}

const defined = (fields: Fields): [string, Value][] => Object.entries(fields).filter(([, v]) => v !== undefined)
const isSimple = (value: Value) => typeof value !== 'object' || value === null

function fitsInline(value: Value[] | Fields): boolean {
  if (Array.isArray(value)) return value.every(isSimple) && inlineValue(value).length <= 90
  const pairs = defined(value)
  return pairs.length === 0 || (pairs.length <= 2 && pairs.every(([, v]) => typeof v === 'number'))
}

/** Lines of `key: value`, or of `- value` when the key is null. */
function renderEntry(key: string | null, value: Value, indent: number): string[] {
  const pad = ' '.repeat(indent)
  const head = key === null ? `${pad}-` : `${pad}${quote(key, false)}:`
  if (typeof value === 'string') {
    if (value.includes('\n') && /^\S/.test(value) && /\S$/.test(value) && !/[^\P{Cc}\n]/u.test(value)) {
      return [`${head} |-`, ...value.split('\n').map((row) => (row === '' ? '' : `${pad}  ${row}`))]
    }
    return [`${head} ${quote(value, false)}`]
  }
  if (typeof value !== 'object' || value === null) return [`${head} ${String(value)}`]
  if (fitsInline(value)) return [`${head} ${inlineValue(value)}`]
  if (Array.isArray(value)) return [head, ...value.flatMap((item) => renderEntry(null, item, indent + 2))]
  const rows = defined(value).flatMap(([k, v]) => renderEntry(k, v, indent + 2))
  return key === null ? [`${pad}- ${rows[0]!.slice(indent + 2)}`, ...rows.slice(1)] : [head, ...rows]
}

export const renderYaml = (fields: Fields): string =>
  defined(fields).flatMap(([key, value]) => renderEntry(key, value, 0)).map((row) => `${row}\n`).join('')

/**
 * Writes into `text` only what is different between `before` and `after`. Everything else stays as it was written:
 * comments, order, quotes, and keys that the app knows nothing about.
 */
export function patchYaml(text: string, before: Fields, after: Fields): string {
  const { raw, node } = parseYamlDocument(text)
  if (text.trim() === '') return renderYaml(after)
  if (!node.entries) throw new YamlError(1)
  const edits: { from: number; to: number; rows: string[] }[] = []
  patchMap(node, before, after, edits)
  // From the bottom up, so that the line numbers above stay right. Insertions at one point keep their order.
  const ordered = edits.map((edit, i) => ({ ...edit, i })).sort((a, b) => b.from - a.from || b.i - a.i)
  for (const { from, to, rows } of ordered) raw.splice(from, to - from, ...rows)
  const out = raw.join('\n')
  return out.endsWith('\n') ? out : `${out}\n`
}

function patchMap(node: YamlNode, before: Fields, after: Fields, edits: { from: number; to: number; rows: string[] }[]): void {
  const entries = node.entries!
  const indent = node.indent!
  const find = (key: string) => entries.find((e) => e.key === key)
  for (const [key] of defined(before)) {
    const entry = find(key)
    if (after[key] === undefined && entry) edits.push({ from: entry.from, to: entry.to, rows: [] })
  }
  let previous: (typeof entries)[number] | undefined
  for (const [key, value] of defined(after)) {
    const entry = find(key)
    const was = before[key]
    if (!same(was, value)) {
      if (!entry) {
        const at = previous ? previous.to : (entries[0]?.from ?? 0)
        edits.push({ from: at, to: at, rows: renderEntry(key, value, indent) })
      } else if (entry.node.entries && isFields(value) && isFields(was) && defined(value).length > 0) {
        patchMap(entry.node, was, value, edits)
      } else {
        const rows = renderEntry(key, value, indent)
        if (rows.length === 1 && entry.node.comment) rows[0] += entry.node.comment
        edits.push({ from: entry.from, to: entry.to, rows })
      }
    }
    if (entry) previous = entry
  }
}
