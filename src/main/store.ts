import { createHash } from 'node:crypto'
import {
  closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, watch, writeFileSync, writeSync, type FSWatcher,
} from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'
import {
  STATE, assignPaths, isCampaignFile, isMediaFile, isOwnFile, readCampaign, readDoc, reconcile, renderFile, sameDoc, withSummons, writeCampaign,
  type Doc, type Paths, type Problem, type Read,
} from '../core/files/campaign'
import { History, type SavedHistory } from '../core/history'
import type { AppState, Id } from '../core/model'
import type { Action, RollD10 } from '../core/reducer'
import { slug, unique } from '../core/text'

/** Changes are on disk this soon after they are made. */
const SAVE_AFTER = 300
/** A pull writes many files; this waits for it to be quiet. */
const READ_AFTER = 300
const RETRY_AFTER = 2000

const pause = new Int32Array(new SharedArrayBuffer(4))

/** Either the old contents or the new ones, never half a file. */
export function writeAtomically(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true })
  const temporary = join(dirname(file), `.${basename(file)}.${process.pid}.tmp`)
  const handle = openSync(temporary, 'w')
  try {
    writeSync(handle, text)
    fsyncSync(handle)
  } finally {
    closeSync(handle)
  }
  for (let tries = 1; ; tries++) {
    try {
      return renameSync(temporary, file)
    } catch (error) {
      // An antivirus or an editor may be holding the file for an instant.
      if (tries === 5) {
        rmSync(temporary, { force: true })
        throw error
      }
      Atomics.wait(pause, 0, 0, 20 * tries)
    }
  }
}

const readIfThere = (file: string): string | undefined => {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
}

const readJson = (file: string): unknown => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return undefined
  }
}

interface Scan {
  texts: Map<string, string>
  media: string[]
}

/** The campaign that is open: its state in memory, its files, and the way between both. */
export class Store {
  readonly history: History
  problems: Problem[] = []
  /** Files that changed on disk while I had edits of my own in them: path to my version. */
  readonly conflicts = new Map<string, string>()
  saveFailed = false

  /** Every text exactly as it is on disk. */
  #texts = new Map<string, string>()
  /** The last version that made sense of each file. */
  #good = new Map<string, string>()
  #media: string[] = []
  #paths: Paths = new Map()
  /** What the texts on disk say. */
  #saved = new Map<string, Doc>()
  #stamps = new Map<string, { stamp: string; text: string }>()
  #missing = new Set<string>()
  #watcher: FSWatcher | null = null
  #saveTimer: NodeJS.Timeout | null = null
  #readTimer: NodeJS.Timeout | null = null
  /** When the clock of the turns was at zero. */
  #zero = Date.now()

  constructor(
    readonly folder: string,
    /** Where undo and unsolved conflicts are kept, outside the campaign. */
    private readonly privateFolder: string,
    d10: RollD10,
    private readonly onChange: () => void,
    /** Takes a file out of the campaign in a way that can be recovered by hand. */
    private readonly discard: (file: string) => void,
  ) {
    this.#removeLeftovers(folder)
    const { texts, media } = this.#scan()
    this.#texts = texts
    this.#media = media
    const read = this.#read(texts)
    this.#paths = read.paths
    this.#saved = writeCampaign(read.state, read.paths)
    this.history = new History(read.state, d10, () => Math.floor(this.clock() / 1000))
    this.#resumeClock()

    const undo = readJson(join(privateFolder, 'undo.json')) as (SavedHistory & { hash: string }) | undefined
    if (undo?.hash === this.#hash()) this.history.restore(undo)
    const conflicts = readJson(join(privateFolder, 'conflicts.json')) as Record<string, string> | undefined
    for (const [path, mine] of Object.entries(conflicts ?? {})) if (texts.get(path) !== mine) this.conflicts.set(path, mine)

    try {
      this.#watcher = watch(folder, { recursive: true }, (_event, name) => {
        if (!name || !/^\.git([\\/]|$)/.test(name)) this.#readSoon()
      })
      this.#watcher.on('error', () => this.#watcher?.close())
    } catch {
      // Some network folders cannot be watched. They are still read whenever the window is focused.
    }
  }

  get state(): AppState {
    return this.history.state
  }

  /** Milliseconds of the clock that times the turns. A turn left halfway by closing the app starts to count again. */
  clock(): number {
    if (Date.now() - this.#zero < this.#began) this.#resumeClock()
    return Date.now() - this.#zero
  }

  get #began(): number {
    return (this.state.live.combat?.began ?? 0) * 1000
  }

  #resumeClock(): void {
    this.#zero = Date.now() - this.#began
  }

  /** The text of a file as it is on disk. */
  text(path: string): string {
    return this.#texts.get(path) ?? ''
  }

  /** The rules have changed, and with them the creatures that they give to every campaign. */
  renewSummons(): void {
    const { campaign, live } = this.state
    this.history.state = reconcile({ campaign: { ...campaign, npcs: withSummons(campaign.npcs) }, live })
  }

  mediaFile(file: string): string | undefined {
    const root = join(this.folder, 'media')
    const full = resolve(root, file)
    return full.startsWith(root + sep) ? full : undefined
  }

  /** Adds an image, a video or a song to the campaign and returns its id. */
  addMedia(kind: 'images' | 'videos' | 'music', name: string, extension: string, bytes: Uint8Array): Id | undefined {
    const folder = join(this.folder, 'media', kind)
    const file = `${unique(slug(name), (n) => existsSync(join(folder, `${n}.${extension}`)))}.${extension}`
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, file), bytes)
    this.refresh()
    return Object.values(this.state.campaign.media).find((m) => m.file === `${kind}/${file}`)?.id
  }

  dispatch(action: Action): void {
    if (action.type === 'page/edit' && action.from !== undefined) {
      const page = this.state.campaign.pages[action.page]
      const now = page && (action.notes ? (page.notes ?? '') : page.body)
      // The paragraph was open while its file changed: my version waits until one of both is chosen.
      if (page && now !== action.from && now !== action.body) {
        const path = this.#paths.get(`${action.notes ? 'notes' : 'page'}:${page.id}`)
        const saved = path === undefined ? undefined : this.#saved.get(path)
        if (path !== undefined && saved) this.#conflict(path, renderFile(path, this.#good.get(path), saved, { data: saved.data, body: action.body }))
        return
      }
    }
    const before = this.state
    this.history.dispatch(action)
    if (this.state !== before) this.#saveSoon()
  }

  undo(): boolean {
    return this.#travel(() => this.history.undo())
  }

  redo(): boolean {
    return this.#travel(() => this.history.redo())
  }

  #travel(go: () => boolean): boolean {
    const done = go()
    if (done) this.#saveSoon()
    return done
  }

  resolveConflict(path: string, keepMine: boolean): void {
    const mine = this.conflicts.get(path)
    if (mine === undefined) return
    this.save()
    if (keepMine) writeAtomically(join(this.folder, path), mine)
    this.conflicts.delete(path)
    this.#keepConflicts()
    this.refresh()
  }

  close(): void {
    this.#watcher?.close()
    this.save()
    if (this.#saveTimer) clearTimeout(this.#saveTimer)
    if (this.#readTimer) clearTimeout(this.#readTimer)
    this.#saveTimer = this.#readTimer = null
  }

  // --- Saving -------------------------------------------------------------------------------------

  #saveSoon(after = SAVE_AFTER): void {
    this.#saveTimer ??= setTimeout(() => {
      this.#saveTimer = null
      this.save()
    }, after)
  }

  /** Files whose contents are not what the state says, with what they should say. */
  #pending(): [string, Doc][] {
    this.#paths = assignPaths(this.state, this.#paths, this.#texts.keys())
    return [...writeCampaign(this.state, this.#paths)].filter(([path, doc]) => !sameDoc(this.#saved.get(path), doc))
  }

  /** Files of something that was deleted here and has not been touched since. */
  #deleted(): string[] {
    const wanted = new Set(writeCampaign(this.state, this.#paths).keys())
    const spared = new Set([...this.problems.map((p) => p.path), ...this.conflicts.keys()])
    return [...this.#saved.keys()].filter((path) => isOwnFile(path) && !wanted.has(path) && !spared.has(path))
  }

  /** Writes what changed. A file that could not be read is never written. */
  save(): void {
    const locked = new Set(this.problems.map((p) => p.path))
    const pending = this.#pending().filter(([path]) => !locked.has(path))
    // Somebody wrote in one of these files and nobody has told us yet.
    const deleted = this.#deleted()
    if ([...pending.map(([path]) => path), ...deleted].some((path) => readIfThere(join(this.folder, path)) !== this.#texts.get(path))) return this.refresh()
    const failedBefore = this.saveFailed
    this.saveFailed = false
    for (const [path, doc] of pending) {
      try {
        const text = renderFile(path, this.#texts.get(path), this.#saved.get(path), doc)
        writeAtomically(join(this.folder, path), text)
        this.#texts.set(path, text)
        this.#good.set(path, text)
        this.#saved.set(path, doc)
      } catch {
        this.saveFailed = true
      }
    }
    for (const path of deleted) {
      this.discard(join(this.folder, path))
      this.#texts.delete(path)
      this.#saved.delete(path)
    }
    if (this.saveFailed) this.#saveSoon(RETRY_AFTER)
    else if (pending.length + deleted.length > 0) this.#keepPrivately('undo.json', { hash: this.#hash(), ...this.history.saved })
    if (this.saveFailed !== failedBefore) this.onChange()
  }

  #hash(): string {
    const hash = createHash('sha256')
    for (const path of [...this.#texts.keys()].sort()) hash.update(`${path}\0${this.#texts.get(path)}\0`)
    return hash.digest('hex')
  }

  #keepPrivately(name: string, data: unknown): void {
    try {
      writeAtomically(join(this.privateFolder, name), JSON.stringify(data))
    } catch {
      // Losing the undo history is not worth interrupting a session.
    }
  }

  #conflict(path: string, mine: string): void {
    this.conflicts.set(path, mine)
    this.#keepConflicts()
    this.onChange()
  }

  #keepConflicts(): void {
    this.#keepPrivately('conflicts.json', Object.fromEntries(this.conflicts))
  }

  // --- Reading ------------------------------------------------------------------------------------

  #readSoon(after = READ_AFTER): void {
    if (this.#readTimer) clearTimeout(this.#readTimer)
    this.#readTimer = setTimeout(() => {
      this.#readTimer = null
      this.refresh()
    }, after)
  }

  #scan(): Scan {
    const texts = new Map<string, string>()
    const media: string[] = []
    const walk = (folder: string) => {
      for (const entry of readdirSync(join(this.folder, folder), { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue
        const path = folder + entry.name
        if (entry.isDirectory()) walk(`${path}/`)
        else if (isMediaFile(path)) media.push(path)
        else if (isCampaignFile(path)) {
          const text = this.#textOf(path)
          if (text !== undefined) texts.set(path, text)
        }
      }
    }
    try {
      walk('')
    } catch {
      // The folder itself is gone, or a part of it is being replaced: what is known stays.
      return { texts: new Map(this.#texts), media: this.#media }
    }
    return { texts, media: media.sort() }
  }

  #textOf(path: string): string | undefined {
    const file = join(this.folder, path)
    try {
      const { mtimeMs, size } = statSync(file)
      const stamp = `${mtimeMs}-${size}`
      const known = this.#stamps.get(path)
      if (known?.stamp === stamp) return known.text
      const text = readFileSync(file, 'utf8')
      this.#stamps.set(path, { stamp, text })
      return text
    } catch {
      return undefined
    }
  }

  /** Reads the texts. Whatever cannot be read now keeps the last version that could, so that a session goes on. */
  #read(texts: Map<string, string>, mine?: Map<string, string>): Read {
    const name = basename(this.folder)
    const first = readCampaign(texts, this.#media, name)
    const broken = new Set(first.problems.map((p) => p.path))
    for (const [path, text] of texts) if (!broken.has(path)) this.#good.set(path, text)
    this.problems = first.problems
    const usable = new Map([...texts, ...(mine ?? [])])
    for (const { path, kind } of first.problems) {
      const good = this.#good.get(path)
      if (kind !== 'duplicate' && good !== undefined && !mine?.has(path)) usable.set(path, good)
    }
    return broken.size > 0 || mine ? readCampaign(usable, this.#media, name) : first
  }

  /** Looks at the folder and takes in whatever changed there, keeping the edits that are not saved yet. */
  refresh(): void {
    const { texts, media } = this.#scan()
    // Git deletes a file before writing it anew. It is only taken for deleted if it is still missing a moment later.
    const gone = [...this.#texts.keys()].filter((path) => !texts.has(path))
    const unsure = gone.filter((path) => !this.#missing.has(path))
    for (const path of unsure) texts.set(path, this.#texts.get(path)!)
    this.#missing = new Set(gone)
    if (unsure.length > 0) this.#readSoon(1000)

    const changed = new Set([...this.#texts.keys(), ...texts.keys()].filter((path) => this.#texts.get(path) !== texts.get(path)))
    const mediaChanged = media.join('\n') !== this.#media.join('\n')
    if (changed.size === 0 && !mediaChanged) return

    const mine = new Map<string, string>()
    for (const [path, doc] of this.#pending()) {
      const text = renderFile(path, this.#good.get(path), this.#saved.get(path), doc)
      const theirs = texts.get(path)
      if (!changed.has(path) || theirs === undefined) mine.set(path, text)
      else if (theirs !== text) this.conflicts.set(path, text)
    }
    for (const [path, text] of this.conflicts) if (texts.get(path) === text) this.conflicts.delete(path)
    /** What was deleted here stays deleted, unless somebody has just written in it. */
    const deleted = this.#deleted().filter((path) => !changed.has(path))

    this.#texts = texts
    this.#media = media
    const onDisk = this.#read(texts)
    const { state, paths } = mine.size + deleted.length > 0 ? this.#withMine(new Map([...texts].filter(([path]) => !deleted.includes(path))), mine) : onDisk
    this.#saved = writeCampaign(onDisk.state, onDisk.paths)
    this.#paths = paths

    // What the players see and hear is not decided by a file that changed.
    const { tv, music, combat } = this.state.live
    const image = combat?.image ?? null
    const live = { ...state.live, tv, music, combat: state.live.combat && { ...state.live.combat, image } }
    if (changed.has(STATE)) this.history.clear()
    this.history.state = reconcile({ campaign: state.campaign, live })
    if (changed.has(STATE)) this.#resumeClock()

    this.#keepConflicts()
    this.#saveSoon()
    this.onChange()
  }

  #withMine(texts: Map<string, string>, mine: Map<string, string>): Read {
    const { problems } = this
    const read = this.#read(texts, mine)
    this.problems = problems
    return read
  }

  /** Unfinished writes of a run that ended badly. */
  #removeLeftovers(folder: string): void {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.isDirectory() && !entry.name.startsWith('.')) this.#removeLeftovers(join(folder, entry.name))
      else if (entry.isFile() && /^\..+\.(md|ya?ml|json)\.\d+\.tmp$/.test(entry.name)) rmSync(join(folder, entry.name), { force: true })
    }
  }
}

// --- Campaign folders -----------------------------------------------------------------------------

const GIT_ATTRIBUTES = `* text=auto eol=lf

${['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'bmp', 'mp3', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'wav', 'flac', 'mp4', 'pdf']
  .map((extension) => `*.${extension} filter=lfs diff=lfs merge=lfs -text\n`)
  .join('')}`

export interface CampaignFolder {
  folder: string
  name: string
}

/** The campaigns inside a folder: those with a campaign.yaml. */
export function listCampaigns(root: string): CampaignFolder[] {
  if (!existsSync(root)) return []
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const folder = join(root, entry.name)
    const text = entry.isDirectory() ? readIfThere(join(folder, 'campaign.yaml')) : undefined
    if (text === undefined) return []
    try {
      return [{ folder, name: String(readDoc('campaign.yaml', text).data['name'] ?? entry.name) }]
    } catch {
      return [{ folder, name: entry.name }]
    }
  })
}

/** Writes a campaign in a new folder inside `root`, and returns it. */
export function createCampaign(root: string, state: AppState): string {
  const folder = join(root, unique(slug(state.campaign.name), (name) => existsSync(join(root, name))))
  const paths = assignPaths(state, new Map())
  for (const [path, doc] of writeCampaign(state, paths)) writeAtomically(join(folder, path), renderFile(path, undefined, undefined, doc))
  for (const part of ['images', 'music']) mkdirSync(join(folder, 'media', part), { recursive: true })
  const attributes = join(root, '.gitattributes')
  if (!existsSync(attributes)) writeAtomically(attributes, GIT_ATTRIBUTES)
  return folder
}
