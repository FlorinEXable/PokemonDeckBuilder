import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import type { CardDetails, CardListItem, EvolutionStep } from '../../shared/browse'
import type { Card, TypeModifier } from '../../shared/cards'
import { AddToDeck } from './AddToDeck'
import { CardPicture } from './CardPicture'
import { CardText, EnergyIcon } from './CardText'
import { CardTile } from './CardTile'
import { capitalize, formatDate, kindLabel, LEGALITY_LABELS, VARIANT_LABELS } from './labels'

interface Props {
  id: string
  /** Changes when the stored cards do. */
  dataVersion: string
  /** Whether this page is on screen. */
  active: boolean
  onOpen: (id: string) => void
  onBack: () => void
}

/** Everything about one card, with links to related cards. */
export function CardPage({ id, dataVersion, active, onOpen, onBack }: Props) {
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
    if (event.key === 'Escape' && active) onBack()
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
      {details && <Details details={details} onOpen={onOpen} />}
    </article>
  )
}

function Details({ details, onOpen }: { details: CardDetails; onOpen: (id: string) => void }) {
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
                  <Modifiers values={card.weaknesses} />
                </Fact>
                <Fact label="Resistance">
                  <Modifiers values={card.resistances} />
                </Fact>
                <Fact label="Retreat Cost">{card.retreat ?? 'Unknown'}</Fact>
              </>
            )}
            <Fact label="Standard">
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
            <Fact label="Variants">{describeVariants(card.variants)}</Fact>
            <Fact label="Artist">{card.artist ?? 'Unknown'}</Fact>
          </dl>
        </div>
      </div>
      {evolution.length > 0 && (
        <EvolutionLine card={card} details={details} steps={evolution} onOpen={onOpen} />
      )}
      <Cards title="Other printings" cards={printings} onOpen={onOpen} />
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
            <span>
              {attack.damage}
              {attack.damageSymbol}
            </span>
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

function Modifiers({ values }: { values: TypeModifier[] }) {
  if (!values.length) return 'None'
  return values.map(({ type, value }) => (
    <span key={type} className="modifier">
      <EnergyIcon type={type} /> {value}
    </span>
  ))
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
  onOpen: (id: string) => void
}

function Cards({ title, cards, onOpen }: CardsProps) {
  if (!cards.length) return null
  return (
    <section aria-label={title}>
      <h2>
        {title} ({cards.length})
      </h2>
      <ul className="tiles">
        {cards.map((card) => (
          <li key={card.id}>
            <CardTile card={card} onOpen={onOpen} />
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

function describeVariants(variants: string[]): string {
  const known = Object.keys(VARIANT_LABELS)
  const place = (variant: string) =>
    (known.indexOf(variant) + known.length + 1) % (known.length + 1)
  return (
    [...variants]
      .sort((a, b) => place(a) - place(b))
      .map((variant) => VARIANT_LABELS[variant] ?? capitalize(variant))
      .join(', ') || 'Unknown'
  )
}
