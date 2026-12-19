import type { ReactNode } from 'react'

export function TextTable({ rows, renderCell = (cell) => cell }: {
  rows: string[][]
  renderCell?: (cell: string) => ReactNode
}) {
  const [header, ...body] = rows
  return (
    <table>
      {header?.some(Boolean) && (
        <thead>
          <tr>{header.map((cell, i) => <th key={i} scope="col">{renderCell(cell)}</th>)}</tr>
        </thead>
      )}
      <tbody>
        {body.map((row, r) => (
          <tr key={r}>{row.map((cell, i) => <td key={i}>{renderCell(cell)}</td>)}</tr>
        ))}
      </tbody>
    </table>
  )
}
