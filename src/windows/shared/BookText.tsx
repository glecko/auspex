import type { ReactNode } from 'react'
import { parseInline, splitBlocks, type Inline } from '../../core/markdown'
import { TextTable } from './TextTable'
import './bookText.css'

const headings = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const

const renderInline = (nodes: Inline[]): ReactNode => nodes.map((node, i) => {
  if (node.type === 'text') return node.text
  if ('label' in node) return node.label
  const Tag = node.type === 'strong' ? 'strong' : 'em'
  return <Tag key={i}>{renderInline(node.children)}</Tag>
})

const typography = (source: string) => renderInline(parseInline(source))

export function BookText({ text }: { text: string }) {
  return (
    <div className="book-text">
      {splitBlocks(text).map((block, i) => {
        if (block.type === 'heading' && block.level !== undefined) {
          const Heading = headings[block.level - 1]!
          return <Heading key={i} className="book-text-heading">{typography(block.content[0]!)}</Heading>
        }
        if (block.rows && block.rows.length > 1) return <TextTable key={i} rows={block.rows} renderCell={typography} />
        if (block.type === 'list') {
          const List = block.items?.[0]?.numbered ? 'ol' : 'ul'
          return <List key={i} className="book-text-list">{block.content.map((item, j) => <li key={j}>{typography(item)}</li>)}</List>
        }
        return <p key={i} className="book-text-paragraph">{typography(block.type === 'paragraph' ? block.content[0]! : block.source)}</p>
      })}
    </div>
  )
}
