import type { ReactNode } from 'react'
import type { Block } from '../../core/markdown'

interface TextListProps {
  block: Block
  rich: (source: string) => ReactNode
  from?: number
  to?: number
  depth?: number
}

/** The items of a list between two of them, each with the ones that hang from it. */
export function TextList({ block, rich, from = 0, to = block.content.length, depth = 0 }: TextListProps) {
  const items = block.items!
  const own = items.flatMap((item, i) => (i >= from && i < to && item.depth === depth ? [i] : []))
  const Kind = items[own[0]!]!.numbered ? 'ol' : 'ul'
  return (
    <Kind>
      {own.map((i, n) => {
        const end = own[n + 1] ?? to
        return (
          <li key={i}>
            {rich(block.content[i]!)}
            {i + 1 < end && <TextList from={i + 1} to={end} depth={depth + 1} block={block} rich={rich} />}
          </li>
        )
      })}
    </Kind>
  )
}
