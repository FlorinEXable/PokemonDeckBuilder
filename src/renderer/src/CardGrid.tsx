import { memo, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { cardImageUrl } from '../../shared/api'
import type { CardListItem } from '../../shared/browse'
import { LEGALITY_LABELS } from './labels'

const MIN_TILE_WIDTH = 170
const GAP = 16
const CAPTION_HEIGHT = 72
const PICTURE_RATIO = 88 / 63
/** Rows drawn above and below the visible ones, so pictures are ready before they appear. */
const EXTRA_ROWS = 2
/** Cards that fly past while scrolling fast are gone before their picture is requested. */
const PICTURE_DELAY_MS = 100

interface Props {
  cards: CardListItem[]
  /** Different for every search. Pictures that failed are tried again when it changes. */
  search: number
}

/** Draws only the rows near the visible part, so thousands of cards scroll smoothly. */
export function CardGrid({ cards, search }: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  /** The first card of the top row, and how much of that row is scrolled past. */
  const [place, setPlace] = useState({ card: 0, part: 0 })

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect
      // Zero while another screen is open.
      if (width > 0) setSize({ width, height })
    })
    observer.observe(scroller.current!)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    scroller.current!.scrollTop = 0
  }, [search])

  const columns = Math.max(1, Math.floor((size.width + GAP) / (MIN_TILE_WIDTH + GAP)))
  const width = (size.width - GAP * (columns - 1)) / columns
  const height = width * PICTURE_RATIO + CAPTION_HEIGHT
  const rowHeight = height + GAP
  const rows = Math.ceil(cards.length / columns)

  // After a search the old position can lie beyond the end until the scroll event arrives.
  const placeTop = (Math.floor(place.card / columns) + place.part) * rowHeight
  const top = Math.min(placeTop, Math.max(0, rows * rowHeight - size.height))
  const firstRow = Math.max(0, Math.floor(top / rowHeight) - EXTRA_ROWS)
  const endRow = Math.ceil((top + size.height) / rowHeight) + EXTRA_ROWS
  const first = firstRow * columns
  const visible = size.width > 0 ? cards.slice(first, endRow * columns) : []

  // A new window size moves every card, so scroll to where the same ones are now.
  const keepPlace = useEffectEvent(() => {
    scroller.current!.scrollTop = top
  })
  useLayoutEffect(() => keepPlace(), [columns, rowHeight])

  function onScroll(scrollTop: number) {
    // Not a move by the user. Browsers round the position.
    if (Math.abs(scrollTop - placeTop) <= 1) return
    const row = scrollTop / rowHeight
    setPlace({ card: Math.floor(row) * columns, part: row % 1 })
  }

  return (
    <div
      ref={scroller}
      className="card-scroller"
      role="region"
      aria-label="Cards"
      tabIndex={0}
      onScroll={(event) => onScroll(event.currentTarget.scrollTop)}
    >
      <ul style={{ height: rows * rowHeight }}>
        {visible.map((card, offset) => {
          const index = first + offset
          return (
            <Tile
              key={card.id}
              card={card}
              search={search}
              position={index + 1}
              total={cards.length}
              left={(index % columns) * (width + GAP)}
              top={Math.floor(index / columns) * rowHeight}
              width={width}
              height={height}
            />
          )
        })}
      </ul>
    </div>
  )
}

interface TileProps {
  card: CardListItem
  search: number
  position: number
  total: number
  left: number
  top: number
  width: number
  height: number
}

const Tile = memo(function Tile({ card, search, position, total, ...box }: TileProps) {
  const { status, reason } = card.legality
  return (
    <li style={box} data-testid={card.id} aria-posinset={position} aria-setsize={total}>
      <Picture card={card} search={search} />
      <strong title={card.name}>{card.name}</strong>
      <span title={`${card.setName} ${card.number}`}>
        {card.setCode ?? card.setName} {card.number}
        {card.mark && ` · ${card.mark}`}
      </span>
      <span className={status} title={reason}>
        {LEGALITY_LABELS[status]}
      </span>
    </li>
  )
})

function Picture({ card, search }: { card: CardListItem; search: number }) {
  const [wanted, setWanted] = useState(false)
  const [failedSearch, setFailedSearch] = useState<number>()

  useEffect(() => {
    const timer = setTimeout(() => setWanted(true), PICTURE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [])

  if (!wanted) return <div className="picture" />
  if (failedSearch === search) return <div className="picture missing">No picture available</div>
  return (
    <img
      className="picture"
      src={cardImageUrl(card.id)}
      alt={`${card.name}, ${card.setName} ${card.number}`}
      decoding="async"
      onError={() => setFailedSearch(search)}
    />
  )
}
