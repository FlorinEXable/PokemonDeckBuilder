import { useEffect, useState } from 'react'
import { nameKey } from '../../core/cards/normalize'
import type { CardFilters, Catalog as CatalogData, SetSummary } from '../../shared/browse'
import { formatDate } from './labels'

interface Props {
  show: 'pokemon' | 'sets'
  /** Changes when the stored cards do. */
  dataVersion: string
  onChoose: (filters: Partial<CardFilters>) => void
}

/** Lists every Pokémon or every set, each leading to its cards. */
export function Catalog({ show, dataVersion, onChoose }: Props) {
  const [catalog, setCatalog] = useState<CatalogData>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    window.api.getCatalog().then(setCatalog, (reason: unknown) => setError(String(reason)))
  }, [dataVersion])

  if (error) return <p role="alert">{error}</p>
  if (!catalog) return null
  return show === 'pokemon' ? (
    <PokemonList pokemon={catalog.pokemon} onChoose={(pokemon) => onChoose({ pokemon })} />
  ) : (
    <SetList sets={catalog.sets} onChoose={(id) => onChoose({ sets: [id] })} />
  )
}

interface PokemonListProps {
  pokemon: CatalogData['pokemon']
  onChoose: (name: string) => void
}

function PokemonList({ pokemon, onChoose }: PokemonListProps) {
  const [text, setText] = useState('')
  const found = pokemon.filter(({ name }) => nameKey(name).includes(nameKey(text)))
  return (
    <>
      <div className="row toolbar">
        <input
          type="search"
          aria-label="Find a Pokémon"
          placeholder="Find a Pokémon"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <span role="status">{found.length.toLocaleString('en')} Pokémon</span>
      </div>
      {found.length === 0 && <p>No Pokémon has that name.</p>}
      <ul className="catalog" aria-label="Pokémon">
        {found.map(({ name, cards }) => (
          <li key={name}>
            <button type="button" onClick={() => onChoose(name)}>
              <strong>{name}</strong>
              <span>{countCards(cards)}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

function SetList({ sets, onChoose }: { sets: SetSummary[]; onChoose: (id: string) => void }) {
  const series = [...new Set(sets.map((set) => set.seriesName))]
  return series.map((name) => (
    <section key={name}>
      <h2>{name}</h2>
      <ul className="catalog sets" aria-label={name}>
        {sets
          .filter((set) => set.seriesName === name)
          .map((set) => (
            <li key={set.id}>
              <button type="button" onClick={() => onChoose(set.id)}>
                <strong>
                  {set.name}
                  {set.liveCode && ` (${set.liveCode})`}
                </strong>
                <span>
                  {formatDate(set.releaseDate)} · {countCards(set.cards)}
                </span>
              </button>
            </li>
          ))}
      </ul>
    </section>
  ))
}

const countCards = (count: number) => `${count} ${count === 1 ? 'card' : 'cards'}`
