import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { printImages } from '../../core/print'
import '../../preload/api'
import type { PrintRequest } from '../../preload/api'
import { es } from '../../ui/strings'
import '../shared/fonts.css'
import parchment from '../shared/parchment.jpg?inline'
import '../shared/print.css'
import { JobPages, type ImageUrl } from '../shared/PrintPages'
import './print.css'

const load = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(src))
    image.src = src
  })

/** The whole image in greys. A filter in the styles would make the PDF keep a picture of the page instead. */
async function grey(src: string): Promise<string> {
  const image = await load(src)
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d')!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.filter = 'grayscale(1)'
  context.drawImage(image, 0, 0)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.94))
  return blob ? URL.createObjectURL(blob) : src
}

interface Shown {
  request: PrintRequest
  imageUrl: ImageUrl
}

async function prepare(request: PrintRequest): Promise<Shown> {
  const greys = new Map<string, string>()
  const url = (image: string) => (image === 'parchment' ? parchment : (request.images[image] ?? ''))
  for (const item of request.kind === 'job' ? request.job.items.filter((i) => i.print.mono) : []) {
    for (const image of [item.print.background === 'parchment' ? ['parchment'] : [], printImages(item)].flat()) {
      if (!greys.has(image)) greys.set(image, await grey(url(image)).catch((error) => (console.error(error), url(image))))
    }
  }
  return { request, imageUrl: (image, mono) => (mono ? greys.get(image) : undefined) ?? url(image) }
}

/** Once everything is drawn, for good or ill. */
async function settled(): Promise<void> {
  document.body.getBoundingClientRect()
  await document.fonts.ready
  await Promise.all([...document.images].map((image) => image.decode().catch(() => undefined)))
  // Pages that were counted again after a font or an image arrived.
  await new Promise((resolve) => setTimeout(resolve, 80))
  await document.fonts.ready
  await Promise.all([...document.images].map((image) => image.decode().catch(() => undefined)))
}

function Print() {
  const [shown, setShown] = useState<Shown>()
  useEffect(() => window.auspexPrint.onJob((request) => void prepare(request).then(setShown)), [])
  useEffect(() => {
    if (!shown) return
    void settled().then(() => window.auspexPrint.ready({
      pages: document.querySelectorAll('#pages > *').length,
      overflow: document.querySelector('[data-overflow=true]') !== null,
      missing: [...document.images].some((image) => image.naturalWidth === 0),
    }))
  }, [shown])
  if (!shown) return null
  const { request, imageUrl } = shown
  const { width, height } = request.kind === 'job' ? request.job : { width: 210, height: 297 }
  return (
    <>
      <style>{`@page { size: ${width}mm ${height}mm; margin: 0 }`}</style>
      <div id="pages" key={request.id}>
        {request.kind === 'job' ? <JobPages job={request.job} imageUrl={imageUrl} /> : <Order request={request} />}
      </div>
    </>
  )
}

/** What to ask for, in one page. */
function Order({ request: { title, rows } }: { request: PrintRequest & { kind: 'order' } }) {
  const { columns } = es.print.order
  return (
    <section className="order" style={{ fontSize: `${Math.min(10.5, 220 / Math.max(1, rows.length))}pt` }}>
      <h1>{title}</h1>
      <table>
        <thead><tr>{columns.map((name) => <th key={name}>{name}</th>)}</tr></thead>
        <tbody>{rows.map((cells) => <tr key={cells[0]}>{cells.map((cell, i) => <td key={i}>{cell}</td>)}</tr>)}</tbody>
      </table>
    </section>
  )
}

createRoot(document.getElementById('root')!).render(<Print />)
