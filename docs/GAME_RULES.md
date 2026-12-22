# Pokémon TCG rules reference

Working reference for building the deck builder. Facts checked on 2026-12-22.
It covers what the app must enforce or display; it is not a full rulebook.

**How reliable each part is**

| Part | Source |
|---|---|
| Gameplay and deck construction | Official rulebook, Ascended Heroes edition, updated February 2026. Read in full on 2026-12-22 |
| 60 cards, and 4 copies by English name except Basic Energy | Also in the official TCG Tournament Handbook, September 1, 2026, section 4 |
| ex, Mega Evolution ex, ACE SPEC wording | Rule text printed on current cards, from card data |
| Banned cards | Official pokemon.com list |
| Reprint rule, legal dates, tournament play | Official TCG Tournament Handbook, September 1, 2026, sections 3, 4.1 and 7 |
| Standard dates | Third-party guides citing official announcements; official pages not read directly |

## 1. Deck construction

These are the validator's rules. The rulebook states rules 1 to 6 ("Deck Building" and appendices 3, 8
and 17).

1. Exactly 60 cards.
2. At least one Basic Pokémon. Fossil Items do not count: they are Basic Pokémon only in play. Neither
   do V-UNION or Restored Pokémon, which are stages of their own.
3. At most 4 cards with the same **English name**, across all printings. Basic Energy is unlimited.
4. At most 1 ACE SPEC card in the whole deck, whatever its name.
5. At most 1 Radiant Pokémon in the whole deck (Expanded only today).
6. At most 1 of each Prism Star card by name (Expanded only).
7. Every card must be legal in the chosen format (section 2).

**What counts as the same name**

- Different attacks, art or set do not matter: the limit covers every card named "Pignite".
- `ex` is part of the name: 4 Miraidon and 4 Miraidon ex are allowed together.
- `ex` and the older `-EX` are different names.
- Owner and form are part of the name: Meowth, Alolan Meowth and Rocket's Meowth are three names.
- Regional names and "Radiant" are part of the name too: 4 Greninja and 1 Radiant Greninja are allowed.
- Symbols at the end of a name are part of it, such as those of older ★ and Prism Star cards. *The app
  ignores symbols when it compares names, so change that before adding older series.*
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

- **Legality belongs to a card, not a name.** Pikachu with Grey Felt Hat SVP 085 (mark G) is illegal
  in Standard; Pikachu SVP 190 (mark H) is legal. Pikachu SVP 101 (mark G) is legal too, but only
  because SVP 225 (I) and MEP 093 (J) are the same card. SVP 190 is not: it has less HP.
- **The mark belongs to the card, not its set.** Mega Evolution (MEG) has 186 I cards and 2 H cards.
- **Reprints:** any printing is legal if the same card has a printing with a legal mark. This covers
  Pokémon, Trainers and Special Energy. The name must be identical and the text must work the same,
  even if the wording changed. "Put 1 damage counter" and "does 10 damage" do not work the same.
- **A new printing of a legal card** is legal from its release.
- **Basic Energy is always legal** and may have no mark. A new printing is legal from its release
  ([TCG Tournament Handbook](https://www.pokemon.com/static-assets/content-assets/cms2/pdf/play-pokemon/rules/play-pokemon-tcg-tournament-handbook-en.pdf),
  September 1, 2026, section 4.1.3).
- **My First Battle cards are not tournament legal**, not even its Basic Energy
  ([Bulbapedia](https://bulbapedia.bulbagarden.net/wiki/My_First_Battle_(TCG)); the handbook does not
  mention the set).
- **30th Classic Collection cards are not Standard legal.** They may be played only in formats that
  allow the original prints
  ([Pokémon media alert](https://press.pokemon.com/en-CA/releases/MEDIA-ALERT-Pokemon-Unveils-New-Pokemon-Trading-Card-Game-30th-Celebra),
  search summary only). The rest of 30th Celebration is legal by its marks.
- **No mark usually means not Standard legal.**
- **New cards** become tournament legal on the second Friday after their US release, so a card can
  be released but not yet legal.
- **Promo cards have their own legal dates**, listed on the official Promo Card Legality Status page
  and updated monthly. *Not handled yet: the app counts a promo from the date of its promo set, so a
  new promo shows as legal too early.*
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
won in more ways wins; otherwise they play a **tiebreaker game**.

A tiebreaker game is set up like a normal game, with 6 Prizes and a new coin flip. The first player
to be ahead on Prizes wins, or whoever wins in any other way. It replaced Sudden Death, a game with
1 Prize each, in the rulebook of February 2026. Tournaments already used it.

## 5. Setup

1. Flip a coin; the winner decides who goes first.
2. Shuffle and draw 7.
3. Place 1 Basic Pokémon in the Active Spot and up to 5 more on the Bench, face down.
4. Set aside the top 6 cards as Prizes, then reveal the Pokémon.

**Mulligan:** with no Basic Pokémon, reveal the hand, shuffle it back and draw 7 again. The
opponent may draw 1 card for each extra mulligan taken. They draw only after the player who took the
mulligans has placed an Active Pokémon, and say first how many they will draw. Basic Pokémon drawn
this way may go on the Bench, but the Active Pokémon stays.

**Other cards that can start:** Cinderace (ME01 028) may be put face down in the Active Spot when it is in the
hand during setup. With it and no Basic Pokémon, the player may keep the hand or take a mulligan. The
deck still needs a Basic Pokémon
([Bulbapedia](https://bulbapedia.bulbagarden.net/wiki/Cinderace_(Mega_Evolution_28)); no official text
found).

Snorlax Doll (PAR 175, an Item with mark G) may be put there too, or on the Bench, "as if it were" a Basic
Pokémon. Drawn for the opponent's mulligans it can only go on the Bench, because the Active Pokémon is
already placed ([TPCi Rules Team, 2023-11-09](https://compendium.pokegym.net/category/5-trainers/snorlax-doll)).
*Assumed, not confirmed: a hand with only the Doll can be kept, and the Doll is not the Basic Pokémon
that a deck needs.*

## 6. Turn

1. **Draw** a card.
2. **Main actions**, in any order:

| Action | Limit |
|---|---|
| Bench Basic Pokémon | Any number, Bench holds 5 |
| Evolve | Any number; not on a player's first turn, nor a Pokémon that came into play or evolved this turn |
| Attach Energy from hand | 1 |
| Items and Tools | Any number, but each Pokémon holds 1 Tool |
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

Attacks do no damage to a **Tera** Pokémon on the Bench, neither its owner's nor the opponent's (printed on
the cards, read from Teal Mask Ogerpon ex, PRE 012). The card data does not have this text.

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

## 10. Tournament play

- Matches are a single game (at least 30 minutes) or best of three (at least 50 minutes).
- In best of three, the loser of a game decides who goes first in the next one.
- When time is called, players get 3 more turns in total, within 15 minutes.
- **A Swiss match can end in a tie** when time runs out during a single game, during game 1, or after
  each player has won a game. If it runs out before game 2 ends, the winner of game 1 wins the match.
  Single elimination has no ties.
- Championship Series events require a deck list with the exact contents of the deck.

## Sources

- [TCG Tournament Handbook, September 1, 2026](https://www.pokemon.com/static-assets/content-assets/cms2/pdf/play-pokemon/rules/play-pokemon-tcg-tournament-handbook-en.pdf)
- [Tournament Rules Handbook, September 1, 2026](https://www.pokemon.com/static-assets/content-assets/cms2/pdf/play-pokemon/rules/play-pokemon-tournament-rules-handbook-en.pdf) (match times)
- [February 2026 rulebook changes, Professor Program](https://professorprogram.pokemon.com/news/11473085)
- [Official rulebook, Ascended Heroes edition, February 2026](https://www.pokemon.com/static-assets/content-assets/cms2/pdf/trading-card-game/rulebook/asc_rulebook_en.pdf). Too large for automatic
  download, so save it from a browser
- [Official rules page](https://www.pokemon.com/us/pokemon-tcg/rules)
- [Official banned list](https://www.pokemon.com/us/play-pokemon/about/pokemon-tcg-banned-card-list)
- [Rotation and regulation marks guide, DinosTCG](https://dinostcg.com/guides/pokemon-tcg-rotation-and-regulation-marks)
- [2026 rotation report, PokéGuardian](https://www.pokeguardian.com/2925613_pokemon-tcg-standard-format-rotation-announced-for-april-10-2026-cards-with-g-regulation-mark-no-longer-legal)
- [2026-27 Standard format, Bulbapedia](https://bulbapedia.bulbagarden.net/wiki/2026-27_Standard_format_(TCG)) (search summary only)
