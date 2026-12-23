import type { ReactNode } from 'react'
import type { ByType, Figures } from '../../core/statistics'
import { es } from '../../ui/strings'
import './statistics.css'

const EACH_TURN = ['time', 'blood', 'dealt', 'taken'] as const
/** What happens too seldom to share it out among the turns goes only with the totals. */
const TOTALS = [...EACH_TURN, 'kills', 'letargo'] as const
type Column = (typeof TOTALS)[number]

const TYPES = ['c', 'l', 'a', 'unknown'] as const

export interface StatisticsRow extends Figures {
  key: string
  name: string
  face: ReactNode
  /** Nobody competes with an enemy for the highest figure. */
  enemy?: boolean
  /** Shown on hovering the damage done. */
  dealtBy?: ByType
}

/** Everybody's figures. The highest of the players in each column stands out. Its sizes follow the size of the letters around it. */
export function StatisticsTable({ rows, perTurn }: { rows: StatisticsRow[]; perTurn: boolean }) {
  const players = rows.filter((r) => !r.enemy)
  const columns: readonly Column[] = perTurn ? EACH_TURN : TOTALS
  const text = (row: StatisticsRow, column: Column) => (column === 'time' ? es.duration(row[column]) : es.statistics.amount(row[column]))
  const most = Object.fromEntries(columns.map((column) => [column, Math.max(...players.map((r) => r[column]))]))
  const stands = (row: StatisticsRow, column: Column) =>
    !row.enemy && row[column] > 0 && row[column] === most[column] && players.some((r) => r[column] < row[column])
  return (
    <table className="statistics-table">
      <thead>
        <tr>
          <th colSpan={2} />
          {columns.map((column) => <th key={column} scope="col">{es.statistics.columns[column]}</th>)}
        </tr>
      </thead>
      {[players, rows.filter((r) => r.enemy)].map((group, i) => group.length > 0 && (
        <tbody key={i} data-enemies={i === 1}>
          {group.map((row) => (
            <tr key={row.key}>
              <td className="statistics-face">{row.face}</td>
              <th scope="row">{row.name}</th>
              {columns.map((column) => (
                <td key={column} data-most={stands(row, column)} data-none={row[column] === 0}>
                  {text(row, column)}
                  {column === 'dealt' && row.dealt > 0 && row.dealtBy && <Types of={row.dealtBy} />}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  )
}

/** The damage of each type. That of older fights, which did not keep it, only when there is some. */
function Types({ of }: { of: ByType }) {
  return (
    <dl className="statistics-types" role="tooltip">
      {TYPES.filter((type) => type !== 'unknown' || of.unknown > 0).map((type) => (
        <div key={type} data-none={of[type] === 0}>
          <dt>{type === 'unknown' ? es.statistics.unknown : es.vitals.wound[type]}</dt>
          <dd>{es.statistics.amount(of[type])}</dd>
        </div>
      ))}
    </dl>
  )
}
