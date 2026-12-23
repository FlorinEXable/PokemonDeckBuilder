import { useContext } from 'react'
import {
  countFilters,
  NO_FILTERS,
  NO_VALUE,
  OWNED_CHOICES,
  type CardFilters as Filters,
  type FilterOptions,
} from '../../shared/browse'
import { FormatContext } from './formatContext'
import { capitalize, kindLabel, LEGALITY_LABELS, OWNED_LABELS } from './labels'

interface Props {
  options: FilterOptions
  query: Filters
  onChange: (changes: Partial<Filters>) => void
}

const LEGALITY = Object.entries(LEGALITY_LABELS).map(([value, label]) => ({
  value: value as keyof typeof LEGALITY_LABELS,
  label,
}))

export function CardFilters({ options, query, onChange }: Props) {
  const format = useContext(FormatContext)
  return (
    <>
      <div className="row filters-title">
        <h2>Filters</h2>
        <button
          type="button"
          disabled={countFilters(query) === 0}
          onClick={() => onChange(NO_FILTERS)}
        >
          Clear
        </button>
      </div>
      {query.pokemon !== null && (
        <fieldset>
          <legend>Pokémon</legend>
          <button
            type="button"
            aria-label={`Stop showing only ${query.pokemon}`}
            onClick={() => onChange({ pokemon: null })}
          >
            {query.pokemon} ✕
          </button>
        </fieldset>
      )}
      <Choices
        label={format}
        choices={LEGALITY}
        chosen={query.legality}
        onChange={(legality) => onChange({ legality })}
      />
      <Choices
        label="Collection"
        choices={OWNED_CHOICES.map((value) => ({ value, label: OWNED_LABELS[value] }))}
        chosen={query.owned}
        onChange={(owned) => onChange({ owned })}
      />
      <Choices
        label="Category"
        choices={options.kinds.map((value) => ({ value, label: kindLabel(value) }))}
        chosen={query.kinds}
        onChange={(kinds) => onChange({ kinds })}
      />
      <Choices
        label="Type"
        choices={plain(options.types)}
        chosen={query.types}
        onChange={(types) => onChange({ types })}
      />
      <Choices
        label="Stage"
        choices={plain(options.stages)}
        chosen={query.stages}
        onChange={(stages) => onChange({ stages })}
      />
      <Choices
        label="Tags"
        choices={plain(options.tags)}
        chosen={query.tags}
        onChange={(tags) => onChange({ tags })}
      />
      <Choices
        label="Set"
        choices={options.sets.map(({ id, name }) => ({ value: id, label: name }))}
        chosen={query.sets}
        onChange={(sets) => onChange({ sets })}
      />
      <Choices
        label="Regulation mark"
        choices={plain(options.marks)}
        chosen={query.marks}
        onChange={(marks) => onChange({ marks })}
      />
      <fieldset>
        <legend>HP</legend>
        <div className="row">
          <HpSelect
            label="Lowest HP"

            values={options.hp}
            value={query.hpMin}
            onChange={(hpMin) => onChange({ hpMin })}
          />
          to
          <HpSelect
            label="Highest HP"

            values={options.hp}
            value={query.hpMax}
            onChange={(hpMax) => onChange({ hpMax })}
          />
        </div>
      </fieldset>
      <Choices
        label="Retreat Cost"
        choices={options.retreats.map((value) => ({ value, label: String(value) }))}
        chosen={query.retreats}
        onChange={(retreats) => onChange({ retreats })}
      />
      <Choices
        label="Weakness"
        choices={plain(options.weaknesses)}
        chosen={query.weaknesses}
        onChange={(weaknesses) => onChange({ weaknesses })}
      />
      <Choices
        label="Rarity"
        choices={options.rarities.map((value) => ({ value, label: capitalize(value) || 'None' }))}
        chosen={query.rarities}
        onChange={(rarities) => onChange({ rarities })}
      />
    </>
  )
}

interface ChoicesProps<T> {
  label: string
  choices: { value: T; label: string }[]
  chosen: T[]
  onChange: (chosen: T[]) => void
}

function Choices<T extends string | number>({ label, choices, chosen, onChange }: ChoicesProps<T>) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="choices">
        {choices.map((choice) => (
          <label key={choice.value}>
            <input
              type="checkbox"
              checked={chosen.includes(choice.value)}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...chosen, choice.value]
                    : chosen.filter((value) => value !== choice.value),
                )
              }
            />
            {choice.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

interface HpSelectProps {
  label: string
  values: number[]
  value: number | null
  onChange: (value: number | null) => void
}

function HpSelect({ label, values, value, onChange }: HpSelectProps) {
  return (
    <select
      aria-label={label}
      value={value ?? ''}
      onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}
    >
      <option value="">Any</option>
      {values.map((hp) => (
        <option key={hp}>{hp}</option>
      ))}
    </select>
  )
}

const plain = (values: string[]) =>
  values.map((value) => ({ value, label: value === NO_VALUE ? 'None' : value }))
