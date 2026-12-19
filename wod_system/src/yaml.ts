/**
 * The YAML subset used by the rules data: nested maps and lists, flow collections, quoted strings,
 * block scalars, and comments. Unsupported syntax is rejected rather than guessed at.
 */

import { isFields, type Fields, type Value } from './reader'

export class YamlError extends Error {
  constructor(public readonly line: number) {
    super(`YAML not understood at line ${line}`)
  }
}

interface Line {
  indent: number
  text: string
  /** Index among the lines of the file. */
  at: number
}

interface Entry {
  key: string
  node: YamlNode
  /** Lines it takes, the key's own included. */
  from: number
  to: number
}

export interface YamlNode {
  value: Value
  /** Line after the last one it takes. */
  end: number
  /** Only for maps written one key per line. */
  entries?: Entry[]
  indent?: number
  /** At the end of a one-line value. */
  comment?: string
}

const KEY = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s#[\]{},&*!|>'"%@`-][^#]*?|-[^\s#][^#]*?)\s*:(?=\s|$)/

class Parser {
  readonly #lines: Line[]
  readonly #raw: string[]

  constructor(raw: string[]) {
    this.#raw = raw
    this.#lines = raw.flatMap((source, at): Line[] => {
      const text = source.trimStart()
      if (text === '' || text.startsWith('#')) return []
      const indent = source.length - text.length
      if (source.slice(0, indent).includes('\t')) return [{ indent: -1, text, at }]
      return [{ indent, text: text.trimEnd(), at }]
    })
  }

  document(): YamlNode {
    if (this.#lines.length === 0) return { value: {}, end: this.#raw.length, entries: [], indent: 0 }
    const first = this.#lines[0]!
    if (first.indent !== 0) throw new YamlError(first.at + 1)
    const node = this.#block(0)
    const rest = this.#lines.find((l) => l.at >= node.end)
    if (rest) throw new YamlError(rest.at + 1)
    return node
  }

  #block(i: number): YamlNode {
    const line = this.#lines[i]!
    if (/^-(\s|$)/.test(line.text)) return this.#list(i)
    if (KEY.test(line.text)) return this.#map(i)
    throw new YamlError(line.at + 1)
  }

  #next(end: number): number {
    const i = this.#lines.findIndex((l) => l.at >= end)
    return i < 0 ? this.#lines.length : i
  }

  #map(i: number): YamlNode {
    const { indent } = this.#lines[i]!
    const entries: Entry[] = []
    const value: Fields = {}
    let end = this.#lines[i]!.at
    for (;;) {
      const line = this.#lines[i]
      if (!line || line.indent < indent) break
      const match = line.indent === indent ? KEY.exec(line.text) : null
      if (!match) throw new YamlError(line.at + 1)
      const key = unquote(match[1]!, line.at)
      if (Object.hasOwn(value, key) || key === '__proto__') throw new YamlError(line.at + 1)
      const node = this.#value(i, line.text.slice(match[0].length).trimStart(), indent, true)
      entries.push({ key, node, from: line.at, to: node.end })
      value[key] = node.value
      end = node.end
      i = this.#next(end)
    }
    return { value, end, entries, indent }
  }

  #list(i: number): YamlNode {
    const { indent } = this.#lines[i]!
    const value: Value[] = []
    let end = this.#lines[i]!.at
    for (;;) {
      const line = this.#lines[i]
      if (!line || line.indent < indent || (line.indent === indent && !/^-(\s|$)/.test(line.text))) break
      if (line.indent !== indent) throw new YamlError(line.at + 1)
      const rest = line.text.slice(1).trimStart()
      let node: YamlNode
      if (rest !== '' && !/^[["'{|>#]/.test(rest) && (KEY.test(rest) || /^-\s/.test(rest))) {
        // "- name: x" is a map, or a list, that begins on the line of the dash.
        this.#lines[i] = { ...line, indent: indent + line.text.length - rest.length, text: rest }
        node = this.#block(i)
      } else if (/^["']/.test(rest) && KEY.test(rest)) {
        this.#lines[i] = { ...line, indent: indent + line.text.length - rest.length, text: rest }
        node = this.#map(i)
      } else node = this.#value(i, rest, indent, false)
      value.push(node.value)
      end = node.end
      i = this.#next(end)
    }
    return { value, end }
  }

  /** What follows a key or a dash. */
  #value(i: number, rest: string, indent: number, isEntry: boolean): YamlNode {
    const line = this.#lines[i]!
    const next = this.#lines[i + 1]
    if (rest === '' || rest.startsWith('#')) {
      const nested = next && (next.indent > indent || (isEntry && next.indent === indent && /^-(\s|$)/.test(next.text)))
      return nested ? this.#block(i + 1) : { value: null, end: line.at + 1 }
    }
    if (/^[|>]/.test(rest)) return this.#text(line, rest, indent)

    // A one-line value may go on in the lines below, further in.
    let source = rest
    let last = i
    const goesOn = () => this.#lines[last + 1] !== undefined && this.#lines[last + 1]!.indent > indent
    if (/^[[{]/.test(rest)) {
      let parsed = parseFlow(source, line.at)
      const closes = () => this.#lines[last + 1]?.indent === indent && /^[\]}]/.test(this.#lines[last + 1]!.text)
      while (!parsed && (goesOn() || closes())) source += ` ${this.#lines[++last]!.text}`, (parsed = parseFlow(source, line.at))
      if (!parsed) throw new YamlError(line.at + 1)
      return { value: parsed.value, end: this.#lines[last]!.at + 1, ...commentAfter(source.slice(parsed.end), line.at) }
    }
    if (/^["']/.test(rest)) {
      const quoted = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*')/.exec(source)
      if (!quoted || goesOn()) throw new YamlError(line.at + 1)
      return { value: unquote(quoted[0], line.at), end: line.at + 1, ...commentAfter(source.slice(quoted[0].length), line.at) }
    }
    if (/^[&*!%@`\]},]/.test(rest) || /^[?:-](\s|$)/.test(rest)) throw new YamlError(line.at + 1)
    const plain = /^(.*?)(\s+#.*)?$/.exec(source)!
    let text = plain[1]!
    while (goesOn() && plain[2] === undefined) text += ` ${this.#lines[++last]!.text}`
    if (goesOn() || /:(\s|$)/.test(text) || (last > i && / #/.test(text))) throw new YamlError(line.at + 1)
    return { value: scalar(text), end: this.#lines[last]!.at + 1, ...(plain[2] ? { comment: plain[2] } : {}) }
  }

  #text(line: Line, header: string, indent: number): YamlNode {
    const style = /^([|>])([-+]?)(\s+#.*)?$/.exec(header)
    if (!style) throw new YamlError(line.at + 1)
    const rows: string[] = []
    let end = line.at + 1
    let inner: number | undefined
    for (let at = end; at < this.#raw.length; at++) {
      const row = this.#raw[at]!
      if (row.trim() === '') {
        rows.push('')
        continue
      }
      const depth = row.length - row.trimStart().length
      if (depth <= indent && !(indent === 0 && depth > 0)) break
      inner ??= depth
      if (depth < inner) throw new YamlError(at + 1)
      rows.push(row.slice(inner))
      end = at + 1
    }
    const trailing = rows.length - (end - line.at - 1)
    const kept = trailing > 0 ? rows.slice(0, -trailing) : rows
    const text = style[1] === '|' ? kept.join('\n') : fold(kept)
    if (style[2] === '+') return { value: `${text}\n${'\n'.repeat(trailing)}`, end: end + trailing }
    return { value: style[2] === '-' || text === '' ? text : `${text}\n`, end }
  }
}

function fold(rows: string[]): string {
  let text = rows[0] ?? ''
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i]!
    if (row === '') text += '\n'
    else text += text.endsWith('\n') || text === '' ? row : ` ${row}`
  }
  return text
}

function commentAfter(rest: string, at: number): { comment?: string } {
  if (rest.trim() === '') return {}
  if (!/^\s+#/.test(rest)) throw new YamlError(at + 1)
  return { comment: rest }
}

const NUMBER = /^[-+]?(0|[1-9]\d*)(\.\d+)?$/

function scalar(text: string): Value {
  if (text === '' || text === '~' || /^null$/i.test(text)) return null
  if (/^true$/i.test(text)) return true
  if (/^false$/i.test(text)) return false
  return NUMBER.test(text) ? Number(text) : text
}

const ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\', '/': '/', '0': '\0', ' ': ' ', b: '\b', f: '\f' }

function unquote(text: string, at: number): string {
  if (text.startsWith("'")) return text.slice(1, -1).replaceAll("''", "'")
  if (!text.startsWith('"')) return text
  return text.slice(1, -1).replace(/\\(u[\da-fA-F]{4}|x[\da-fA-F]{2}|.)/g, (_, code: string) => {
    if (code.length > 1) return String.fromCharCode(parseInt(code.slice(1), 16))
    const char = ESCAPES[code]
    if (char === undefined) throw new YamlError(at + 1)
    return char
  })
}

/** Reads [..] or {..} at the start of `source`; undefined when it is not closed yet. */
function parseFlow(source: string, at: number): { value: Value; end: number } | undefined {
  let i = 0
  const fail = (): never => {
    throw new YamlError(at + 1)
  }
  const space = () => {
    while (source[i] === ' ') i++
  }
  const OPEN = Symbol()
  const word = (stop: RegExp): { text: string; quoted: boolean } => {
    const quoted = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*')/.exec(source.slice(i))
    if (quoted) {
      i += quoted[0].length
      return { text: unquote(quoted[0], at), quoted: true }
    }
    if (/["'&*!%@`|>#]/.test(source[i] ?? '')) {
      if (/["']/.test(source[i]!)) throw OPEN
      fail()
    }
    const from = i
    while (i < source.length && !stop.test(source.slice(i, i + 2))) i++
    const text = source.slice(from, i).trim()
    if (/ #/.test(text)) fail()
    return { text, quoted: false }
  }
  const value = (): Value => {
    space()
    if (source[i] === '[') {
      i++
      const list: Value[] = []
      for (;;) {
        space()
        if (i >= source.length) throw OPEN
        if (source[i] === ']') return i++, list
        list.push(value())
        space()
        if (source[i] === ',') i++
        else if (i < source.length && source[i] !== ']') fail()
      }
    }
    if (source[i] === '{') {
      i++
      const map: Fields = {}
      for (;;) {
        space()
        if (i >= source.length) throw OPEN
        if (source[i] === '}') return i++, map
        const { text: key } = word(/^(:(\s|$)|[,[\]{}])/)
        space()
        if (i >= source.length) throw OPEN
        if (source[i] !== ':' || key === '' || key === '__proto__' || Object.hasOwn(map, key)) fail()
        i++
        space()
        map[key] = source[i] === ',' || source[i] === '}' ? null : value()
        space()
        if (source[i] === ',') i++
        else if (i < source.length && source[i] !== '}') fail()
      }
    }
    const { text, quoted } = word(/^([,[\]{}]|:(\s|$))/)
    if (!quoted && (text === '' || source[i] === ':')) fail()
    return quoted ? text : scalar(text)
  }
  try {
    return { value: value(), end: i }
  } catch (error) {
    if (error === OPEN) return undefined
    throw error
  }
}

export const parseYamlDocument = (text: string): { raw: string[]; node: YamlNode } => {
  const raw = text.split('\n')
  return { raw, node: new Parser(raw).document() }
}

export function parseYaml(text: string): Fields {
  const { value } = parseYamlDocument(text).node
  if (!isFields(value)) throw new YamlError(1)
  return value
}
