import {
  memo,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import type { CardListItem, GroupedCard } from '../../shared/browse'
import { CardTile } from './CardTile'
import { CollectionContext } from './collectionContext'
import type { DeckLayout } from './deckLayout'

const MIN_TILE_WIDTH = 170
const GAP = 16
const CAPTION_HEIGHT = 72
/** One more line, for the number of printings. */
const PRINTINGS_HEIGHT = 21
/** The same as in the styles of OwnedCounts. */
const VARIANT_HEIGHT = 28
const PICTURE_RATIO = 88 / 63
/** Rows drawn above and below the visible ones, so pictures are ready before they appear. */
const EXTRA_ROWS = 2

interface Props {
  cards: CardListItem[] | GroupedCard[]
  /** Whether each card is shown once, for all its printings. */
  grouped: boolean
  /** Different for every search. Pictures that failed are tried again when it changes. */
  search: number
  /** The grid can lose its scroll position when this changes. */
  layout: DeckLayout
  /** Must stay the same function, or every tile is drawn again. */
  onOpen: (id: string) => void
}

/** Draws only the rows near the visible part, so thousands of cards scroll smoothly. */
export function CardGrid({ cards, grouped, search, layout, onOpen }: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  /** The first card of the top row, and how much of that row is scrolled past. */
  const [place, setPlace] = useState({ card: 0, part: 0 })
  /** Increases when the grid is on screen again. */
  const [shown, setShown] = useState(0)

  useEffect(() => {
    let hidden = false
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect
      // Zero while something else is on screen.
      if (width > 0) setSize({ width, height })
      if (width > 0 && hidden) setShown((last) => last + 1)
      hidden = width === 0
    })
    observer.observe(scroller.current!)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    scroller.current!.scrollTop = 0
  }, [search])

  const columns = Math.max(1, Math.floor((size.width + GAP) / (MIN_TILE_WIDTH + GAP)))
  const width = (size.width - GAP * (columns - 1)) / columns
  const collection = useContext(CollectionContext)
  // Every tile has room for the card with the most variants, because all rows have one height.
  const countsHeight = collection?.counting ? collection.maxVariants * VARIANT_HEIGHT : 0
  const printingsHeight = grouped ? PRINTINGS_HEIGHT : 0
  const height = width * PICTURE_RATIO + CAPTION_HEIGHT + printingsHeight + countsHeight
  const rowHeight = height + GAP
  const rows = Math.ceil(cards.length / columns)

  // After a search the old position can lie beyond the end until the scroll event arrives.
  const placeTop = (Math.floor(place.card / columns) + place.part) * rowHeight
  const top = Math.min(placeTop, Math.max(0, rows * rowHeight - size.height))
  const firstRow = Math.max(0, Math.floor(top / rowHeight) - EXTRA_ROWS)
  const endRow = Math.ceil((top + size.height) / rowHeight) + EXTRA_ROWS
  const first = firstRow * columns
  const visible = size.width > 0 ? cards.slice(first, endRow * columns) : []

  // A new size moves every card, so scroll to where the same ones are now. Another layout can move the
  // grid in the page, which scrolls it to the top, and a hidden grid cannot be scrolled back.
  const keepPlace = useEffectEvent(() => {
    scroller.current!.scrollTop = top
  })
  useLayoutEffect(() => keepPlace(), [columns, rowHeight, layout, shown])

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
              onOpen={onOpen}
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
  card: CardListItem | GroupedCard
  search: number
  onOpen: (id: string) => void
  position: number
  total: number
  left: number
  top: number
  width: number
  height: number
}

const Tile = memo(function Tile({ card, search, onOpen, position, total, ...box }: TileProps) {
  return (
    <li style={box} data-testid={card.id} aria-posinset={position} aria-setsize={total}>
      <CardTile card={card} attempt={search} onOpen={onOpen} />
    </li>
  )
})
