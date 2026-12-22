# Pokémon TCG rules reference

Working reference for building the deck builder. Facts checked on 2026-12-22.
It covers what the app must enforce or display; it is not a full rulebook.

**How reliable each part is**

| Part | Source |
|---|---|
| Gameplay and deck construction | Official rulebook, Surging Sparks edition (Nov 2024), the newest one that could be read. **Recheck against the current rulebook**, linked from pokemon.com. |
| ex, Mega Evolution ex, ACE SPEC wording | Rule text printed on current cards, from card data |
| Banned cards | Official pokemon.com list |
| Standard dates, reprint rule, two-week rule | Third-party guides citing official announcements; official pages not read directly |

## 1. Deck construction

These are the validator's rules.

1. Exactly 60 cards.
2. At least one Basic Pokémon.
3. At most 4 cards with the same **name**, across all printings. Basic Energy is unlimited.
4. At most 1 ACE SPEC card in the whole deck, whatever its name.
5. At most 1 Radiant Pokémon in the whole deck (Expanded only today).
6. At most 1 of each Prism Star card by name (Expanded only).
7. Every card must be legal in the chosen format (section 2).

**What counts as the same name**

- Different attacks, art or set do not matter: the limit covers every card named "Pignite".
- `ex` is part of the name: 4 Miraidon and 4 Miraidon ex are allowed together.
- `ex` and the older `-EX` are different names.
- Owner and form are part of the name: Meowth, Alolan Meowth and Rocket's Meowth are three names.
- Old level markers (LV. 43, LV.X) and the δ Delta Species symbol are not part of the name.
- V-UNION: 4 cards total per V-UNION name. It has further rules of its own (Expanded only).

## 2. Formats and legality

### Standard (now)

- Legal regulation marks: **H, I, J**. G rotated out.
- In force since 2026-03-26 on Pokémon TCG Live and 2026-04-10 at in-person events.
- No cards are banned in Standard.
- No 2027 rotation announcement was found. The recent pattern suggests a January
  announcement and an April change removing H. This is a projection, not a fact.

### Expanded

- Black & White (2011) onward, minus the banned list.
- Banned cards. Bans apply to specific printings, so the app needs set and number from the
  [official list](https://www.pokemon.com/us/play-pokemon/about/pokemon-tcg-banned-card-list):
  Archeops, Chip-Chip Ice Axe, Delinquent, Duskull, Flabébé, Flapple, Forest of Giant Plants,
  Ghetsis, Hex Maniac, Island Challenge Amulet, Jessie & James, Lt. Surge's Strategy,
  Lysandre's Trump Card, Marshadow, Maxie's Hidden Ball Trick, Medicham V, Milotic, Mismagius,
  Oranguru, Puzzle of Time, Red Card, Reset Stamp, Sableye, Scoop Up Net, Shaymin-EX, Unown (two).

### Rules the app must model

- **Legality belongs to a printing, not a name.** Pikachu SVP 101 (mark G) is illegal in
  Standard; Pikachu SVP 190 (mark H) is legal.
- **The mark belongs to the card, not its set.** Mega Evolution (MEG) has 186 I cards and 2 H cards.
- **Trainer reprints:** an older Trainer printing is legal if the same card has a printing with
  a legal mark. A Pokémon needs a legal mark on its own printing.
  *Open point: confirm how this applies to Special Energy and to reprints with changed wording.*
- **Basic Energy is always legal** and may have no mark.
- **No mark usually means not Standard legal**, such as the 30th Classic Collection reprints.
- **New sets** become tournament legal about two weeks after release, so a card can be
  released but not yet legal.
- **Rotation changes settings, not code.** Store legal marks with start dates, bans and
  exceptions as data.

## 3. Card anatomy

| Kind | Fields |
|---|---|
| Pokémon | name, stage (Basic, Stage 1, Stage 2), evolves from, HP, type, Abilities, attacks (cost, damage, text), Weakness, Resistance, Retreat Cost, rule box, tags (Tera, Ancient, Future, Mega) |
| Trainer | Item, Supporter, Stadium or Pokémon Tool; effect text; ACE SPEC flag |
| Energy | Basic or Special; types provided; effect text; ACE SPEC flag |
| Every printing | set, number, regulation mark, rarity, artist, image, variants (normal, reverse, holo, promo) |

Types: Grass, Fire, Water, Lightning, Psychic, Fighting, Darkness, Metal, Dragon, Colorless.
Fairy appears only on older cards.

**Prizes for a Knock Out:** normally 1, Pokémon ex 2, Mega Evolution Pokémon ex 3.

**Rule Box** covers ex, V, Radiant and similar cards. Many effects exclude Pokémon with a Rule
Box, so it should be a searchable flag.

The rule on current Mega Evolution ex cards only mentions the 3 Prizes. The "your turn ends"
rule belonged to the older M Pokémon-EX cards.

## 4. Winning

A player wins by taking all their Prize cards, by the opponent having no Pokémon left in play,
or when the opponent cannot draw at the start of their turn. If both win at once, the player who
won in more ways wins; otherwise play Sudden Death, a new game with 1 Prize each.

## 5. Setup

1. Flip a coin; the winner decides who goes first.
2. Shuffle and draw 7.
3. Place 1 Basic Pokémon in the Active Spot and up to 5 more on the Bench, face down.
4. Set aside the top 6 cards as Prizes, then reveal the Pokémon.

**Mulligan:** with no Basic Pokémon, reveal the hand, shuffle it back and draw 7 again. The
opponent may draw 1 card for each extra mulligan taken.

## 6. Turn

1. **Draw** a card.
2. **Main actions**, in any order:

| Action | Limit |
|---|---|
| Bench Basic Pokémon | Any number, Bench holds 5 |
| Evolve | Any number; not on a player's first turn, nor a Pokémon that came into play or evolved this turn |
| Attach Energy from hand | 1 |
| Items and Tools | Any number |
| Supporter | 1 |
| Stadium | 1; not if one with the same name is in play |
| Retreat | 1, discarding Energy equal to the Retreat Cost |
| Abilities | Any number, subject to their text |

3. **Attack**, which ends the turn.

**The player going first cannot play a Supporter or attack on their first turn.** Card text can
override any of these limits.

## 7. Damage order

1. Base damage, with any modifiers in the attack's own text.
2. Effects on the attacker. Stop if base damage is 0.
3. Weakness (×2 on current cards).
4. Resistance (−30 on current cards).
5. Effects on the defender.
6. Place 1 damage counter per 10 damage.

Weakness and Resistance do not apply to Benched Pokémon. Attacks that *place damage counters*
skip this calculation entirely.

## 8. Special Conditions and Pokémon Checkup

These affect only the Active Pokémon and end when it evolves or moves to the Bench. Between
turns, resolve in this order:

| Order | Condition | Effect |
|---|---|---|
| 1 | Poisoned | 1 damage counter |
| 2 | Burned | 2 damage counters, then flip: heads recovers |
| 3 | Asleep | Cannot attack or retreat; flip: heads recovers |
| 4 | Paralyzed | Cannot attack or retreat; recovers after its owner's next turn |

**Confused** is checked on attacking: on tails the attack fails and the Pokémon takes 3 damage
counters. Asleep, Confused and Paralyzed replace one another; Poisoned and Burned can stack with
anything.

## 9. Strategy measures the app can calculate

- Chance of opening with a Basic Pokémon, and so the mulligan rate.
- Chance of seeing a given card in the opening hand or by turn N.
- Chance that copies are stuck in the Prizes.
- Counts of Pokémon, Trainers and Energy; Supporters, search and draw cards.
- Energy types supplied compared with attack costs.
- Evolution lines with missing or unbalanced stages.
- Attack damage against a target's HP, with Weakness and Resistance.

## Sources

- [Official rulebook, Surging Sparks edition (mirror)](https://media.pocketmonsters.net/pdf/TCG/ssp_rulebook_en.pdf)
- [Official rules page](https://www.pokemon.com/us/pokemon-tcg/rules)
- [Official banned list](https://www.pokemon.com/us/play-pokemon/about/pokemon-tcg-banned-card-list)
- [Rotation and regulation marks guide, DinosTCG](https://dinostcg.com/guides/pokemon-tcg-rotation-and-regulation-marks)
- [2026 rotation report, PokéGuardian](https://www.pokeguardian.com/2925613_pokemon-tcg-standard-format-rotation-announced-for-april-10-2026-cards-with-g-regulation-mark-no-longer-legal)
- [2026-27 Standard format, Bulbapedia](https://bulbapedia.bulbagarden.net/wiki/2026-27_Standard_format_(TCG)) (search summary only)
