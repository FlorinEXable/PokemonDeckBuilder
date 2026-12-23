import { useContext, useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { sortVariants } from '../../core/collection'
import { formatDamage } from '../../core/damage'
import type { CardDetails, CardListItem, EvolutionStep } from '../../shared/browse'
import type { Card } from '../../shared/cards'
import { AddToDeck } from './AddToDeck'
import { CardPicture } from './CardPicture'
import { CardPrices } from './CardPrices'
import { CardText, EnergyIcon } from './CardText'
import { CardTile } from './CardTile'
import { FormatContext } from './formatContext'
import { capitalize, formatDate, kindLabel, LEGALITY_LABELS, variantLabel } from './labels'
import { OwnedCounts } from './OwnedCounts'
import { TypeModifiers } from './TypeModifiers'

interface Props {
  id: string
  /** Changes when the stored cards do. */
  dataVersion: string
  /** Whether this page is on screen. */
  active: boolean
  onOpen: (id: string) => void
  /** Shows another printing in place of this one, so that Back skips this one. */
  onReplace: (id: string) => void
  onBack: () => void
}

/** Everything about one card, with links to related cards. */
export function CardPage({ id, dataVersion, active, onOpen, onReplace, onBack }: Props) {
  /** Null when the card is not stored. */
  const [details, setDetails] = useState<CardDetails | null>()
  const [error, setError] = useState<string>()
  const back = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let current = true
    window.api.getCard(id).then(
      (next) => {
        if (!current) return
        setDetails(next)
        setError(undefined)
      },
      (reason: unknown) => current && setError(String(reason)),
    )
    return () => {
      current = false
    }
  }, [id, dataVersion])

  useEffect(() => back.current?.focus(), [])

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    // Used already when it closed the filters.
    if (event.key !== 'Escape' || !active || event.defaultPrevented) return
    event.preventDefault()
    onBack()
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  return (
    <article className="card-page" aria-label="Card">
      <button ref={back} type="button" onClick={onBack}>
        ← Back
      </button>
      {error && <p role="alert">{error}</p>}
      {details === null && <p>This card is no longer in the card data.</p>}
      {details && <Details details={details} onOpen={onOpen} onReplace={onReplace} />}
    </article>
  )
}

interface DetailsProps extends Pick<Props, 'onOpen' | 'onReplace'> {
  details: CardDetails
}

function Details({ details, onOpen, onReplace }: DetailsProps) {
  const format = useContext(FormatContext)
  const { card, set, legality, printings, sameName, evolution } = details
  return (
    <>
      <div className="card-details">
        <div className="card-picture">
          <CardPicture card={{ ...card, setName: set.name }} />
        </div>
        <div>
          <div className="row card-title">
            <h2>{card.name}</h2>
            {card.hp !== null && <strong>{card.hp} HP</strong>}
            {card.types.map((type) => (
              <EnergyIcon key={type} type={type} />
            ))}
          </div>
          <AddToDeck card={{ ...card, setName: set.name }} label="Add to deck" />
          <OwnedCounts card={{ ...card, setName: set.name }} title="In your collection" />
          <CardPrices id={card.id} />
          <p>{describeKind(card)}</p>
          {card.tags.length > 0 && (
            <ul className="row tags" aria-label="Tags">
              {card.tags.map((tag) => (
                <li key={tag}>{tag}</li>
              ))}
            </ul>
          )}
          <Moves card={card} />
          <dl>
            {card.category === 'Pokemon' && (
              <>
                <Fact label="Weakness">
                  <TypeModifiers values={card.weaknesses} />
                </Fact>
                <Fact label="Resistance">
                  <TypeModifiers values={card.resistances} />
                </Fact>
                <Fact label="Retreat Cost">{card.retreat ?? 'Unknown'}</Fact>
              </>
            )}
            <Fact label={format}>
              <span className={legality.status}>{LEGALITY_LABELS[legality.status]}</span>.{' '}
              {legality.reason}.
            </Fact>
            <Fact label="Set">
              {set.name}
              {set.liveCode && ` (${set.liveCode})`}
            </Fact>
            <Fact label="Number">{card.number}</Fact>
            <Fact label="Released">{formatDate(set.releaseDate)}</Fact>
            <Fact label="Regulation mark">{card.mark ?? 'None'}</Fact>
            <Fact label="Rarity">{card.rarity ? capitalize(card.rarity) : 'None'}</Fact>
            <Fact label="Variants">
              {sortVariants(card.variants).map(variantLabel).join(', ') || 'Unknown'}
            </Fact>
            <Fact label="Artist">{card.artist ?? 'Unknown'}</Fact>
          </dl>
        </div>
      </div>
      {printings.length > 1 && (
        <Cards title="Printings" cards={printings} shown={card.id} onOpen={onReplace} />
      )}
      {evolution.length > 0 && (
        <EvolutionLine card={card} details={details} steps={evolution} onOpen={onOpen} />
      )}
      <Cards title={`Other cards named ${card.name}`} cards={sameName} onOpen={onOpen} />
    </>
  )
}

/** Abilities, card text and attacks, in the order of the printed card. */
function Moves({ card }: { card: Card }) {
  return (
    <>
      {card.abilities.map((ability, index) => (
        <section key={index}>
          <h3>
            <span className="ability">{ability.type}</span> {ability.name}
          </h3>
          {ability.effect && <CardText text={ability.effect} />}
        </section>
      ))}
      {card.effect && <CardText text={card.effect} />}
      {card.attacks.map((attack, index) => (
        <section key={index}>
          <h3 className="row">
            <span className="cost">
              {attack.cost.length
                ? attack.cost.map((type, position) => <EnergyIcon key={position} type={type} />)
                : 'Free'}
            </span>
            <span className="attack-name">{attack.name}</span>
            <span>{formatDamage(attack)}</span>
          </h3>
          {attack.effect && <CardText text={attack.effect} />}
        </section>
      ))}
    </>
  )
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </>
  )
}

interface EvolutionLineProps {
  card: Card
  details: CardDetails
  steps: EvolutionStep[][]
  onOpen: (id: string) => void
}

function EvolutionLine({ card, details, steps, onOpen }: EvolutionLineProps) {
  return (
    <section>
      <h2>Evolution line</h2>
      <ol className="evolution">
        {steps.map((names, index) => (
          <li key={index}>
            <ul className="tiles">
              {names.map(({ name, card: example }) => (
                <li key={name} aria-current={name === card.name ? 'true' : undefined}>
                  {example ? (
                    <CardTile card={example} onOpen={onOpen} />
                  ) : name === card.name ? (
                    <>
                      <CardPicture card={{ ...card, setName: details.set.name }} />
                      <strong>{name}</strong>
                      <span>This card</span>
                    </>
                  ) : (
                    <>
                      <div className="picture missing">Not in the card data</div>
                      <strong>{name}</strong>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  )
}

interface CardsProps {
  title: string
  cards: CardListItem[]
  /** For printings of one card: the one on this page. Shows the rarity of each. */
  shown?: string
  onOpen: (id: string) => void
}

function Cards({ title, cards, shown, onOpen }: CardsProps) {
  if (!cards.length) return null
  return (
    <section aria-label={title}>
      <h2>
        {title} ({cards.length})
      </h2>
      <ul className="tiles">
        {cards.map((card) => (
          <li key={card.id} aria-current={card.id === shown ? 'true' : undefined}>
            <CardTile card={card} showRarity={shown !== undefined} onOpen={onOpen} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function describeKind(card: Card): string {
  if (card.category === 'Trainer') return kindLabel(card.trainerType ?? 'Trainer')
  if (card.category === 'Energy') return card.energyType ? `${card.energyType} Energy` : 'Energy'
  const stage = card.stage ? `${card.stage} Pokémon` : 'Pokémon'
  return card.evolvesFrom ? `${stage}, evolves from ${card.evolvesFrom}` : stage
}
