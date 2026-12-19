import { parseInline, splitBlocks, type Block, type Inline } from './markdown'

interface ClipboardContent {
  html: string
  text: string
}

const escapeHtml = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

function join(parts: ClipboardContent[], textSeparator = ''): ClipboardContent {
  return { html: parts.map((part) => part.html).join(''), text: parts.map((part) => part.text).join(textSeparator) }
}

type ImageSource = (id: string) => string | undefined
type Prose = (source: string) => ClipboardContent

function wrap(tag: string, content: ClipboardContent): ClipboardContent {
  return { html: `<${tag}>${content.html}</${tag}>`, text: content.text }
}

function renderInline(nodes: Inline[], imageSource: ImageSource): ClipboardContent {
  return join(nodes.map((node) => {
    if ('children' in node) return wrap(node.type, renderInline(node.children, imageSource))
    if (node.type === 'link' && (node.kind === 'image' || node.kind === 'scene')) {
      const source = imageSource(node.kind === 'image' ? node.id : node.id.split('+')[0]!)
      return {
        html: source ? `<img src="${escapeHtml(source)}" alt="" style="max-width:100%;height:auto">` : '',
        text: '',
      }
    }
    const text = node.type === 'text' ? node.text : node.label
    const html = escapeHtml(text)
    if (node.type === 'web' && /^https?:\/\//.test(node.url) && URL.canParse(node.url)) {
      return {
        html: `<a href="${escapeHtml(node.url)}">${html}</a>`,
        text: text === node.url ? text : `${text} (${node.url})`,
      }
    }
    return { html, text }
  }))
}

function renderList({ items, content }: Block, prose: Prose): ClipboardContent {
  if (!items) return { html: '', text: '' }
  let at = 0
  const groups = (depth: number): ClipboardContent => {
    const lists: ClipboardContent[] = []
    while (items[at]?.depth === depth) {
      const { numbered } = items[at]!
      const entries: ClipboardContent[] = []
      while (items[at]?.depth === depth && items[at]?.numbered === numbered) {
        const label = prose(content[at++]!)
        const nested = items[at] && items[at]!.depth > depth ? groups(depth + 1) : undefined
        const marker = numbered ? `${entries.length + 1}.` : '-'
        entries.push({
          html: `<li>${label.html}${nested?.html ?? ''}</li>`,
          text: `${'  '.repeat(depth)}${marker} ${label.text}${nested ? `\n${nested.text}` : ''}`,
        })
      }
      lists.push(wrap(numbered ? 'ol' : 'ul', join(entries, '\n')))
    }
    return join(lists, '\n')
  }
  return groups(0)
}

function renderBlock(block: Block, prose: Prose): ClipboardContent {
  const first = block.content[0]!
  switch (block.type) {
    case 'heading':
      return wrap(`h${block.level}`, prose(first))
    case 'paragraph': {
      const content = prose(first)
      return content.html.trim() ? wrap('p', content) : content
    }
    case 'readAloud':
      return wrap('blockquote', join(block.content.map((line) => wrap('p', prose(line))), '\n\n'))
    case 'list':
      return renderList(block, prose)
    case 'table': {
      const [header, ...rows] = block.rows ?? []
      const row = (cells: string[], tag: 'th' | 'td') => wrap('tr', join(cells.map((cell) => wrap(tag, prose(cell))), '\t'))
      const parts = [
        ...(header?.some(Boolean) ? [wrap('thead', row(header, 'th'))] : []),
        ...(rows.length ? [wrap('tbody', join(rows.map((cells) => row(cells, 'td')), '\n'))] : []),
      ]
      return wrap('table', join(parts, '\n'))
    }
    case 'code':
      return wrap('pre', wrap('code', { html: escapeHtml(first), text: first }))
  }
}

/** Portable rich text, with image data in place of Auspex links and no captions. */
export function markdownClipboard(body: string, imageSource: ImageSource): ClipboardContent {
  const prose = (source: string) => renderInline(parseInline(source, undefined, { links: true }), imageSource)
  const blocks = splitBlocks(body).map((block) => renderBlock(block, prose))
  return {
    html: blocks.map((block) => block.html).join(''),
    text: blocks.map((block) => block.text).filter((text) => text.trim()).join('\n\n'),
  }
}
