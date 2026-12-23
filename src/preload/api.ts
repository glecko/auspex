import type { Problem } from '../core/files/campaign'
import type { AppState, Id } from '../core/model'
import type { PrintJob } from '../core/print'
import type { Action } from '../core/reducer'
import type { AppRules } from '../core/rules'
import type { TvView } from '../core/tvView'

/** No campaign is open: the ones there are to choose from. */
export interface ClosedSnapshot {
  open: false
  campaigns: { folder: string; name: string }[]
}

export interface OpenSnapshot {
  open: true
  folder: string
  state: AppState
  /** Media id to the token that serves its file. */
  media: Record<Id, string>
  /** How long the current turn has taken, in milliseconds, at the moment of sending this. */
  turnTime?: number
  /** Exactly what the TV receives, for the monitor. */
  tvView: TvView
  tvConnected: boolean
  /** Width by height. */
  tvShape: number
  files: FilesState
}

/** What the DM has to know about the files. */
export interface FilesState {
  saveFailed: boolean
  /** Files that could not be read, with their raw text. */
  problems: (Problem & { text: string })[]
  /** Files that changed on disk while they had edits of mine. */
  conflicts: { path: string; mine: string; disk: string }[]
}

export type DmSnapshot = (ClosedSnapshot | OpenSnapshot) & { rules: AppRules }

export interface DmApi {
  get(): Promise<DmSnapshot>
  onSnapshot(listener: (snapshot: DmSnapshot) => void): void
  dispatch(action: Action): Promise<{ miniAward: number; name: string } | undefined>
  undo(): Promise<boolean>
  redo(): Promise<boolean>
  toggleTv(): Promise<void>
  /** Keeps one of the two versions of a file. */
  resolve(path: string, keepMine: boolean): Promise<void>
  open(folder: string): Promise<void>
  close(): Promise<void>
  create(name: string): Promise<void>
  /** Opens a web page in the browser. */
  openLink(url: string): Promise<void>
  /** What YouTube calls a video, or null when it cannot be known. */
  videoTitle(url: string): Promise<string | null>
  /** Copies the page body. Reports whether an image was unavailable. */
  copyText(id: Id): Promise<{ incomplete: boolean }>
  /** Keeps an image or a song in the campaign and gives its id, or null when it is not one that can be used. */
  addMedia(name: string, bytes: ArrayBuffer): Promise<Id | null>
  /** Asks for a folder and writes there what the print shop needs. Null when no folder was chosen. */
  print(title: string, pages: Id[]): Promise<PrintResult | null>
  /** Opens the folder that was written last. */
  openPrints(): Promise<void>
}

export interface PrintResult {
  folder: string
  files: number
  /** A text that does not fit on its side, or an image that is not there. */
  troubles: { title: string; kind: 'overflow' | 'missing' }[]
}

/** One PDF to draw. */
export type PrintRequest = { id: number; images: Record<Id, string> } & ({ kind: 'job'; job: PrintJob } | { kind: 'order'; title: string; rows: string[][] })

export interface PrintReady {
  pages: number
  overflow: boolean
  missing: boolean
}

/** The hidden window that draws what is printed. */
export interface PrintApi {
  onJob(listener: (request: PrintRequest) => void): void
  ready(result: PrintReady): void
}

/** The TV can only listen. */
export interface TvApi {
  get(): Promise<TvView>
  onView(listener: (view: TvView) => void): void
}

declare global {
  interface Window {
    auspex: DmApi
    auspexTv: TvApi
    auspexPrint: PrintApi
  }
}
