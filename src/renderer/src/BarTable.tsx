import type { ReactNode } from 'react'

interface Props {
  caption: string
  /** Heads the names, then each column of bars. */
  headings: [string, ...string[]]
  rows: { key: string; name: ReactNode; cells: BarCell[] }[]
}

export interface BarCell {
  /** The length of the bar, from 0 to 1. */
  share: number
  /** What the bar says, in words or as a number. */
  text: string
}

/** Horizontal bars with their values. A real table, so a screen reader can read it too. */
export function BarTable({ caption, headings, rows }: Props) {
  return (
    <table className="bars">
      <caption>{caption}</caption>
      <thead>
        <tr>
          {headings.map((heading) => (
            <th key={heading} scope="col">
              {heading}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ key, name, cells }) => (
          <tr key={key}>
            <th scope="row">{name}</th>
            {cells.map(({ share, text }, index) => (
              <td key={index}>
                <div className="bar-cell">
                  {share > 0 && (
                    <div
                      className="bar"
                      style={{ width: `calc(${share} * (100% - var(--bar-label)))` }}
                    />
                  )}
                  <span>{text}</span>
                </div>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
