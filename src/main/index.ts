import { createHash, randomInt, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, watch, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { BrowserWindow, ClipboardItem, app, clipboard, dialog, ipcMain, nativeImage, net, powerSaveBlocker, protocol, screen, session, shell, type WebContents } from 'electron'
import { emptyCampaign, type Problem } from '../core/files/campaign'
import { readAppRules } from '../core/files/rules'
import { markdownClipboard } from '../core/markdownClipboard'
import { isVideo, youtubeOf } from '../core/media'
import type { Id } from '../core/model'
import { printItem } from '../core/print'
import type { Action } from '../core/reducer'
import { appRules, setAppRules } from '../core/rules'
import { imageOf, summonImages } from '../core/summons'
import { buildTvView, turnTime, type TvView } from '../core/tvView'
import type { DmSnapshot } from '../preload/api'
import { es } from '../ui/strings'
import { RulesError } from '../../wod_system/src/readRules'
import { exportPrints } from './printShop'
import { Store, createCampaign, listCampaigns, writeAtomically } from './store'

/** Both are part of the app's folder and nothing changes where they are. */
const CAMPAIGNS = join(app.getAppPath(), 'campaigns')
const RULES_PATH = 'wod_system/data'
const RULES = join(app.getAppPath(), RULES_PATH)
const ICON = join(app.getAppPath(), 'resources/icon.ico')

/** Otherwise Windows groups the windows under Electron, with its icon. */
app.setAppUserModelId('auspex')

/** Two copies of the app would fight over the same files. */
if (!app.requestSingleInstanceLock()) app.exit()

protocol.registerSchemesAsPrivileged([
  { scheme: 'auspex', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
])

let store: Store | null = null
let dm: BrowserWindow | null = null
let tv: BrowserWindow | null = null
let awake: number | null = null

/** Random names for media and turns, so that the TV never receives an id or a file name. Those of videos say that they are one. */
const tokens = new Map<string, string>()
const mediaByToken = new Map<string, string>()
function token(id: string): string {
  let t = tokens.get(id)
  if (!t) {
    const media = store?.state.campaign.media[id]
    t = media && isVideo(media) ? `${randomUUID()}.mp4` : randomUUID()
    tokens.set(id, t)
    mediaByToken.set(t, id)
  }
  return t
}

const tvView = (): TvView => (store ? buildTvView(store.state, token, store.clock()) : { mode: 'black' })

function snapshot(): DmSnapshot {
  if (!store) return { open: false, rules: appRules, campaigns: listCampaigns(CAMPAIGNS) }
  const { state, problems, conflicts, saveFailed, folder } = store
  const text = (path: string) => store!.text(path)
  return {
    open: true,
    rules: appRules,
    folder,
    state,
    media: Object.fromEntries([...Object.values(state.campaign.media).filter((m) => m.file), ...summonImages()].map(({ id }) => [id, token(id)])),
    turnTime: turnTime(state, store.clock()),
    tvView: tvView(),
    tvConnected: tv !== null,
    tvShape: tvShape(),
    files: {
      saveFailed,
      problems: [...(rulesProblem ? [rulesProblem] : []), ...problems.map((p) => ({ ...p, text: text(p.path) }))],
      conflicts: [...conflicts].map(([path, mine]) => ({ path, mine, disk: text(path) })),
    },
  }
}

function broadcast(): void {
  dm?.webContents.send('dm:snapshot', snapshot())
  tv?.webContents.send('tv:view', tvView())
}

// --- Rules --------------------------------------------------------------------------------------

/** A mistake made while editing the rules. The ones that worked stay in force. */
let rulesProblem: (Problem & { text: string }) | null = null

const ruleText = (file: string) => readFileSync(join(RULES, file), 'utf8')
const summonFiles = () => readdirSync(join(RULES, 'summons')).map((name) => `summons/${name}`)

/** Returns false, and says why, when the files make no sense. */
function loadRules(): boolean {
  try {
    setAppRules(readAppRules(ruleText, summonFiles()))
    rulesProblem = null
    return true
  } catch (error) {
    if (!(error instanceof RulesError)) throw error
    rulesProblem = { path: `${RULES_PATH}/${error.file}`, kind: 'unreadable', line: error.line, detail: error.field, text: ruleText(error.file) }
    return false
  }
}

function watchRules(): void {
  let timer: NodeJS.Timeout | undefined
  watch(RULES, { recursive: true }, () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      try {
        if (loadRules()) store?.renewSummons()
      } catch {
        // An editor is in the middle of replacing a file. It will be told again.
        return
      }
      broadcast()
    }, 200)
  })
}

// --- Campaign -----------------------------------------------------------------------------------

/** What this PC remembers. It never goes into the campaign folder. */
interface LocalSettings {
  /** Folder name of the campaign that was open last. */
  campaign: string | null
  /** Where the last folder for the print shop went. */
  prints?: string
}

const settingsFile = () => join(app.getPath('userData'), 'settings.json')

function readSettings(): LocalSettings {
  try {
    const { campaign, prints } = JSON.parse(readFileSync(settingsFile(), 'utf8')) as Partial<LocalSettings>
    return { campaign: campaign ? basename(campaign) : null, prints }
  } catch {
    return { campaign: null }
  }
}

const settings = readSettings()
function remember(change: Partial<LocalSettings>): void {
  Object.assign(settings, change)
  writeAtomically(settingsFile(), JSON.stringify(settings))
}

function closeCampaign(): void {
  store?.close()
  store = null
  tokens.clear()
  mediaByToken.clear()
}

function openCampaign(folder: string): void {
  closeCampaign()
  const own = createHash('sha256').update(folder.toLowerCase()).digest('hex').slice(0, 16)
  store = new Store(folder, join(app.getPath('userData'), 'campaigns', own), () => randomInt(1, 11), broadcast, (file) => void shell.trashItem(file).catch(() => store?.refresh()))
}

/** By what the file says it is, not by its name. */
function mediaType(bytes: Uint8Array): { kind: 'images' | 'videos' | 'music'; extension: string } | undefined {
  const start = Buffer.from(bytes.subarray(0, 12)).toString('latin1')
  const types: [RegExp, 'images' | 'videos' | 'music', string][] = [
    [/^\x89PNG/, 'images', 'png'], [/^\xff\xd8\xff/, 'images', 'jpg'], [/^GIF8/, 'images', 'gif'], [/^RIFF[^]{4}WEBP/, 'images', 'webp'],
    [/^[^]{4}ftypavif/, 'images', 'avif'],
    [/^(?:ID3|\xff[\xe2-\xff])/, 'music', 'mp3'], [/^OggS/, 'music', 'ogg'], [/^fLaC/, 'music', 'flac'], [/^RIFF[^]{4}WAVE/, 'music', 'wav'],
    [/^[^]{4}ftypM4A/, 'music', 'm4a'], [/^[^]{4}ftyp(?:iso|mp4|avc|M4V|MSNV|dash)/, 'videos', 'mp4'],
  ]
  const found = types.find(([pattern]) => pattern.test(start))
  return found && { kind: found[1], extension: found[2] }
}

const IMAGE_MIME: Readonly<Record<string, string | undefined>> = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif',
  '.webp': 'image/webp', '.avif': 'image/avif', '.bmp': 'image/bmp', '.svg': 'image/svg+xml',
}

/** Where the file of an image, a video or a song is: in the campaign or, for the creatures of the rules, with them. */
function mediaPath(campaign: Store, id: string): string | undefined {
  const own = campaign.state.campaign.media[id]
  const file = own ? own.file : imageOf(campaign.state.campaign, id)?.file
  return file && (own ? campaign.mediaFile(file) : join(RULES, file))
}

function clipboardImage(campaign: Store, id: string): string {
  const image = imageOf(campaign.state.campaign, id)
  const file = image?.kind === 'image' && !isVideo(image) && mediaPath(campaign, id)
  const mime = file && IMAGE_MIME[extname(file).toLowerCase()]
  if (!file || !mime) throw new Error(`Image is no longer available: ${id}`)
  const bytes = readFileSync(file)
  if (!bytes.length) throw new Error(`Image is empty: ${id}`)
  return `data:${mime};base64,${bytes.toString('base64')}`
}

/** Longest side of the small copies, in pixels. */
const SMALL = 640

/** A small copy of an image, made once and kept on this PC; the image itself when there is no way to make one. */
async function thumbnail(file: string): Promise<string> {
  const { mtimeMs, size } = statSync(file)
  if (size < 150_000 || /\.(svg|gif)$/i.test(file)) return file
  const name = createHash('sha256').update(`${file.toLowerCase()} ${mtimeMs} ${size} ${SMALL}`).digest('hex').slice(0, 32)
  const small = join(app.getPath('userData'), 'thumbnails', `${name}.jpg`)
  if (existsSync(small)) return small
  try {
    const image = await nativeImage.createThumbnailFromPath(file, { width: SMALL, height: SMALL })
    if (image.isEmpty()) return file
    mkdirSync(dirname(small), { recursive: true })
    writeFileSync(small, image.toJPEG(86))
    return small
  } catch {
    return file
  }
}

/** The only thing the app ever asks the web for: the player of songs that are there. */
const YOUTUBE = 'https://www.youtube-nocookie.com'

const windowDefaults = (preload: string) => ({
  show: false,
  icon: ICON,
  backgroundColor: '#000000',
  webPreferences: {
    preload: join(import.meta.dirname, '../preload', preload),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
  },
})

function load(window: BrowserWindow, page: 'dm' | 'tv' | 'print'): Promise<void> {
  const devServer = process.env['ELECTRON_RENDERER_URL']
  const loaded = devServer ? window.loadURL(`${devServer}/${page}/index.html`) : window.loadFile(join(import.meta.dirname, '../renderer', page, 'index.html'))
  // No window ever leaves its own page.
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.webContents.on('will-frame-navigate', (event) => {
    if (!event.isMainFrame && !event.url.startsWith(`${YOUTUBE}/embed/`)) event.preventDefault()
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  return loaded
}

function openDm(): void {
  dm = new BrowserWindow({
    ...windowDefaults('dm.cjs'),
    width: 1366, height: 768, minWidth: 900, minHeight: 540,
    useContentSize: true,
    title: 'Auspex',
    backgroundColor: '#141b18',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#101614', symbolColor: '#8d968a', height: 47 },
  })
  dm.removeMenu()
  dm.once('ready-to-show', () => dm?.maximize())
  // In case the folder cannot be watched, as on some network drives.
  dm.on('focus', () => store?.refresh())
  dm.on('closed', () => {
    dm = null
    tv?.close()
    printing?.close()
  })
  void load(dm, 'dm')
}

// --- TV window ----------------------------------------------------------------------------------

const tvFile = () => join(app.getPath('userData'), 'tv.json')

function chooseTvDisplay() {
  const own = dm ? screen.getDisplayMatching(dm.getBounds()).id : -1
  const others = screen.getAllDisplays().filter((d) => d.id !== own)
  let remembered: unknown
  if (existsSync(tvFile())) {
    try {
      remembered = (JSON.parse(readFileSync(tvFile(), 'utf8')) as { display?: unknown }).display
    } catch {
      remembered = undefined
    }
  }
  return others.find((d) => d.id === remembered) ?? others[0]
}

/** Width by height, so that the monitor of the DM has the shape of the real screen. */
function tvShape(): number {
  const { width, height } = tv?.getContentBounds() ?? chooseTvDisplay()?.bounds ?? { width: 16, height: 9 }
  return width / Math.max(1, height)
}

function openTv(): void {
  const display = chooseTvDisplay()
  tv = new BrowserWindow({
    ...windowDefaults('tv.cjs'),
    ...(display ? display.bounds : { width: 960, height: 540 }),
    useContentSize: true,
    frame: !display,
    title: 'Auspex',
  })
  tv.removeMenu()
  tv.once('ready-to-show', () => {
    tv?.showInactive()
    if (display) tv?.setFullScreen(true)
  })
  tv.on('resize', broadcast)
  tv.on('closed', () => {
    tv = null
    if (awake !== null) powerSaveBlocker.stop(awake)
    awake = null
    broadcast()
  })
  awake = powerSaveBlocker.start('prevent-display-sleep')
  if (display) writeAtomically(tvFile(), JSON.stringify({ display: display.id }))
  void load(tv, 'tv')
}

// --- IPC ------------------------------------------------------------------------------------------

/** Only the DM window may ask for anything other than the TV view. */
function onDm<Args extends unknown[], Result>(channel: string, handler: (...args: Args) => Result): void {
  ipcMain.handle(channel, (event: { sender: WebContents }, ...args: unknown[]) => {
    if (event.sender !== dm?.webContents) throw new Error(`${channel} refused`)
    return handler(...(args as Args))
  })
}

onDm('dm:get', snapshot)
onDm('dm:dispatch', (action: Action) => {
  const before = action.type === 'mini' ? store?.state.live.party[action.target]?.resolucion : undefined
  store?.dispatch(action)
  broadcast()
  if (action.type === 'mini' && store) {
    const player = store.state.campaign.players.find(({ id }) => id === action.target)
    const after = store.state.live.party[action.target]?.resolucion
    if (player && before !== undefined && after !== undefined && after > before) return { miniAward: after - before, name: player.name }
  }
})
onDm('dm:undo', () => {
  const done = store?.undo() ?? false
  broadcast()
  return done
})
onDm('dm:redo', () => {
  const done = store?.redo() ?? false
  broadcast()
  return done
})
onDm('dm:toggleTv', () => {
  if (tv) tv.close()
  else openTv()
  broadcast()
})
onDm('dm:resolve', (path: string, keepMine: boolean) => {
  store?.resolveConflict(path, keepMine)
  broadcast()
})
onDm('dm:open', (folder: string) => {
  // Only one of those that were offered.
  if (!listCampaigns(CAMPAIGNS).some((c) => c.folder === folder)) return
  openCampaign(folder)
  remember({ campaign: basename(folder) })
  broadcast()
})
onDm('dm:close', () => {
  closeCampaign()
  remember({ campaign: null })
  broadcast()
})
onDm('dm:create', (name: string) => {
  const folder = createCampaign(CAMPAIGNS, emptyCampaign(name, es.welcome.firstSession))
  openCampaign(folder)
  remember({ campaign: basename(folder) })
  broadcast()
})
onDm('dm:openLink', async (url: string) => {
  if (/^https?:\/\//.test(url)) await shell.openExternal(url)
})
onDm('dm:videoTitle', async (url: string) => {
  const video = youtubeOf(url)?.video
  if (!video) return null
  try {
    const about = encodeURIComponent(`https://www.youtube.com/watch?v=${video}`)
    const response = await net.fetch(`https://www.youtube.com/oembed?format=json&url=${about}`, { credentials: 'omit', signal: AbortSignal.timeout(3000) })
    const { title } = (await response.json()) as { title?: unknown }
    return typeof title === 'string' && title.trim() ? title.trim() : null
  } catch {
    // Without a connection, or a video that YouTube says nothing about.
    return null
  }
})
onDm('dm:copyText', async (id: string) => {
  const campaignStore = store
  const pages = campaignStore?.state.campaign.pages
  if (!campaignStore || !pages || !Object.hasOwn(pages, id)) throw new Error('Text is no longer available')
  const images = new Map<string, string | undefined>()
  let incomplete = false
  const { html, text } = markdownClipboard(pages[id]!.body, (image) => {
    if (!images.has(image)) {
      try {
        images.set(image, clipboardImage(campaignStore, image))
      } catch (error) {
        console.error('Could not copy image', image, error)
        images.set(image, undefined)
        incomplete = true
      }
    }
    return images.get(image)
  })
  if (incomplete && !html.trim()) throw new Error('No content could be copied')
  await clipboard.write([new ClipboardItem({ 'text/html': html, 'text/plain': text })])
  return { incomplete }
})
onDm('dm:addMedia', (name: string, data: ArrayBuffer) => {
  const bytes = new Uint8Array(data)
  const type = mediaType(bytes)
  const id = type && store?.addMedia(type.kind, name, type.extension, bytes)
  broadcast()
  return id ?? null
})
let printing: BrowserWindow | null = null
let lastPrints: string | undefined
onDm('dm:print', async (title: string, ids: Id[]) => {
  if (!store || !dm || printing) return null
  const { media, pages } = store.state.campaign
  const items = ids.flatMap((id) => (pages[id]?.kind === 'printable' ? [printItem(pages[id])] : []))
  const { filePaths: [parent] } = await dialog.showOpenDialog(dm, {
    title: es.print.choose, buttonLabel: es.print.here, properties: ['openDirectory', 'createDirectory'],
    defaultPath: settings.prints && existsSync(settings.prints) ? settings.prints : app.getPath('documents'),
  })
  if (!parent) return null
  remember({ prints: parent })
  printing = new BrowserWindow(windowDefaults('print.cjs'))
  printing.webContents.setBackgroundThrottling(false)
  try {
    const result = await exportPrints(printing, load(printing, 'print'), parent, title, items, (id) => media[id]?.file && `auspex://media/${token(id)}?print`)
    lastPrints = result.folder
    return result
  } finally {
    printing = null
  }
})
onDm('dm:openPrints', async () => {
  if (lastPrints) await shell.openPath(lastPrints)
})
ipcMain.handle('tv:get', tvView)

void app.whenReady().then(() => {
  // YouTube only plays for whoever says who they are, and a page that is a file says nothing.
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: [`${YOUTUBE}/*`] }, ({ requestHeaders }, send) =>
    send({ requestHeaders: { ...requestHeaders, Referer: requestHeaders['Referer'] ?? 'https://auspex.desktop/' } }))
  protocol.handle('auspex', async (request) => {
    const url = new URL(request.url)
    const id = mediaByToken.get(url.pathname.slice(1))
    const file = id === undefined || !store ? undefined : mediaPath(store, id)
    if (!file) return new Response(null, { status: 404 })
    if (url.search === '?small') return net.fetch(pathToFileURL(await thumbnail(file)).href)
    const response = await net.fetch(pathToFileURL(file).href, { headers: request.headers })
    if (url.search !== '?print') return response
    // So that it can be turned to greys.
    return new Response(response.body, { headers: { 'Content-Type': response.headers.get('Content-Type') ?? '', 'Access-Control-Allow-Origin': '*' } })
  })
  if (!loadRules()) {
    const { path, line, detail } = rulesProblem!
    dialog.showErrorBox(es.app, [path, es.files.unreadable, line && es.files.line(line), detail && es.files.field(detail)].filter(Boolean).join('\n'))
    return app.exit(1)
  }
  watchRules()
  const last = settings.campaign && join(CAMPAIGNS, settings.campaign)
  if (last && existsSync(join(last, 'campaign.yaml'))) {
    try {
      openCampaign(last)
    } catch {
      // It can still be chosen again by hand.
      closeCampaign()
    }
  }
  openDm()
})

app.on('second-instance', () => {
  if (dm?.isMinimized()) dm.restore()
  dm?.focus()
})
app.on('before-quit', () => store?.close())

app.on('window-all-closed', () => app.quit())
