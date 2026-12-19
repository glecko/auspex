import { mkdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { BrowserWindow, ipcMain } from 'electron'
import { printImages, printJobs, sizeName, type PrintItem, type PrintJob } from '../core/print'
import { unique } from '../core/text'
import type { PrintReady, PrintRequest, PrintResult } from '../preload/api'
import { es } from '../ui/strings'

/** Longer than this, something has gone wrong. */
const PATIENCE = 60_000
const MM_PER_INCH = 25.4

/** A name that Windows accepts. */
const fileName = (title: string): string => title.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').replace(/[. ]+$/, '').trim().slice(0, 100) || 'Auspex'

type Draft = PrintRequest extends infer R ? (R extends unknown ? Omit<R, 'id'> : never) : never

/** One line of the order: what to ask the shop for. */
function orderRow(file: string, { items, cards }: PrintJob, pages: number): string[] {
  const { width, height, bleed, mono, twoSided, copies, paper } = items[0]!.print
  const { order } = es.print
  const known = sizeName(width, height)
  const exact = `${width} × ${height} mm`
  const size = `${known?.startsWith('A') ? `${known} (${exact})` : exact}${bleed ? order.bleed : ''}`
  return [
    file, cards ? order.cards(sizeName(cards.width, cards.height) ?? `${cards.width} × ${cards.height} mm`, width, height) : size,
    order.pages(pages), mono ? order.mono : order.colour, order.sides(twoSided), String(cards ? 1 : copies), paper,
  ]
}

/** Writes one PDF for each job, and the order, in a new folder inside `parent`. */
export async function exportPrints(
  window: BrowserWindow, loaded: Promise<unknown>, parent: string, title: string, items: PrintItem[], imageUrl: (id: string) => string | undefined,
): Promise<PrintResult> {
  let next = 0
  const render = async (draft: Draft, width: number, height: number) => {
    const id = next++
    const ready = new Promise<PrintReady>((resolve, reject) => {
      const timer = setTimeout(() => done(() => reject(new Error('The page was never ready'))), PATIENCE)
      const closed = () => done(() => reject(new Error('The print window was closed')))
      const listen = (event: { sender: unknown }, result: PrintReady) => event.sender === window.webContents && done(() => resolve(result))
      const done = (then: () => void) => {
        clearTimeout(timer)
        ipcMain.off('print:ready', listen)
        window.off('closed', closed)
        then()
      }
      ipcMain.on('print:ready', listen)
      window.on('closed', closed)
    })
    window.webContents.send('print:job', { ...draft, id })
    const result = await ready
    const pdf = await window.webContents.printToPDF({
      pageSize: { width: width / MM_PER_INCH, height: height / MM_PER_INCH }, preferCSSPageSize: true, printBackground: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
    })
    return { ...result, pdf }
  }

  try {
    await loaded
    const folder = join(parent, unique(fileName(title), (name) => existsSync(join(parent, name))))
    await mkdir(folder, { recursive: true })
    const names = new Set<string>([es.print.order.file])
    const rows: string[][] = []
    const troubles: PrintResult['troubles'] = []
    for (const job of printJobs(items, es.print.cardsTitle)) {
      const images = Object.fromEntries(job.items.flatMap(printImages).flatMap((id) => (imageUrl(id) ? [[id, imageUrl(id)!]] : [])))
      const { pdf, pages, overflow, missing } = await render({ kind: 'job', job, images }, job.width, job.height)
      const name = unique(fileName(job.title), (n) => names.has(n.toLowerCase()))
      names.add(name.toLowerCase())
      await writeFile(join(folder, `${name}.pdf`), pdf)
      rows.push(orderRow(`${name}.pdf`, job, pages))
      if (overflow) troubles.push({ title: job.title, kind: 'overflow' })
      if (missing) troubles.push({ title: job.title, kind: 'missing' })
    }
    const order = await render({ kind: 'order', title, rows, images: {} }, 210, 297)
    await writeFile(join(folder, `${es.print.order.file}.pdf`), order.pdf)
    return { folder, files: rows.length, troubles }
  } finally {
    if (!window.isDestroyed()) window.destroy()
  }
}
