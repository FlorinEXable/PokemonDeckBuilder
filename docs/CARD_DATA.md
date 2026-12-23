# Card data: known problems and how to find new ones

Read this before changing the card download, adding a set, or investigating a wrong card.
Counts are from the download of 2026-12-22 (5,144 cards, 30 sets) and will change.

## Which source to trust

| Data | Trust | Evidence |
|---|---|---|
| Regulation mark | TCGdex; the second source only fills a missing mark | 7 conflicts checked against the printed cards: TCGdex was right on 6 |
| Stage | The second source, when TCGdex says Basic and it says Stage 1 or 2 | Mega Golurk ex, checked on the card; other printings of seven more Pokémon agree |
| Weakness, Resistance, "evolves from", effect text | TCGdex; gaps are filled from the second source | |
| Ancient, Future, Tera | The second source; TCGdex has none | |
| Basic or Special Energy | The card's name, never a source's own label | |
| Anything in `data/corrections.json` | Wins over both | Read from the printed card |

The second source is `pokemon-tcg-data`. **When the sources disagree, look at the printed card.**
Neither source is always right.

## Problems found and how they are handled

### Would have broken rules or odds

| Problem | Example | Handling |
|---|---|---|
| Special Energy labelled "Normal", like Basic Energy | Prism, Ignition and Growing Grass Energy | `basicEnergyName` recognises Basic Energy by name |
| Evolved Pokémon listed as Basic (23 repaired) | Mega Golurk ex, ME06 047 | Stage taken from the second source |
| Wrong regulation mark | Pikachu with Grey Felt Hat, SVP 085: TCGdex says H, the card says G | Correction |
| Wrong "evolves from" | Raichu, SV02 064 and 211: "Pikachu ex" instead of Pikachu | Correction |
| Free attack listed as an Ability | Azurill, ME06 080 and 115 | Correction |

### Missing data

| Problem | Handling |
|---|---|
| Black Bolt, White Flare and some SVP promos have no Weakness or Resistance (335 and 85 filled) | Second source, or the same card in another set |
| 10 SVP promos have no Weakness in either source | Corrections |
| Delta Reign Trainers and one Ultra Ball have no effect text (28 filled) | Second source, without the reminder text printed on every Trainer |
| Evolved Pokémon have no "evolves from" (96 filled) | Second source, then other printings if they all agree |
| Most Basic Energy has no type (44 filled) | Taken from the name |
| Most Special Energy has no type (29 cards) | Reported only. How to store Energy that provides several types is not decided |
| MEP promos, and SVP promos after 165, are not in the second source | Data copied from the same card in another set |

### Different spelling of the same thing

| Problem | Handling |
|---|---|
| "Grass Energy" and "Basic Grass Energy" | Stored as "Basic Grass Energy" |
| Mark `j`, or the text `None` | `J`, or no mark |
| Weakness `x2` and `×2` | Stored as `×2` |
| HTML inside card text | Removed; Energy icons become codes such as `{R}` |
| Icons written as words, mostly in Delta Reign and 30th Celebration: "Grass Energy", "ColorlessColorless less" | Stored as codes. The search index has the words instead |
| Icons written as `[R]` instead of `{R}`: Mega Charizard X ex, MEP 023 and 029 | `cleanText` stores them as `{R}` |
| A promo worded differently from the same card in a set, although both print the same text: Golduck, MEP 008 | Correction. Otherwise the app takes them for two different cards |
| `Nidoran ♀` and `Nidoran♀`, `Genesect-EX` and `Genesect EX` | `nameKey` ignores spaces and punctuation |
| "Professor's Research (Professor Sada)" in the second source | The part in brackets is dropped |

### Traps in the sources themselves

| Trap | Handling |
|---|---|
| Asking GraphQL for a set's cards fails | Cards are requested by id prefix |
| The prefix `30th-` also returns `30th-c-` cards | Cards from other sets are dropped |
| The second source has wrong numbers: Antique Cover Fossil has Escavalier's number | A match needs the number **and** the name |
| Promo sets repeat names: there are several Eevee in SVP | Never match by name alone; otherwise the name, HP and all attack and Ability names must match |
| My First Battle announces 48 cards but has 34 | `cards` in `data/card-sources.json` |
| 30th Celebration and its Classic Collection share the Live code `30C` and the numbers 001 to 030. Classic cards print their original number: Scizor ex is 108/115, not 025 | Import and export of decks compare the name too, and export warns about shared numbers. How Live numbers the classic cards is not confirmed |
| The fallback for images uses the printed numbers of the 30th Classic Collection: its 4 is Charizard, ours is 001 | `imageNumbers` in `data/card-sources.json` translates them. All 30 were checked by eye on 2026-12-22. The fallback is used only for sets with an `imageSource` there |
| The fallback answers with a card back for a card it lacks, such as `mep-Museum` and `svp-500` | Compared with the answer for a card that does not exist |
| TCGdex marks every Delta Reign ex card as `EX` in `suffix` | `suffix` is not used; ex is read from the name |

Matching by name alone was a real mistake during development. It paired SVP 197 Koraidon ex with a
different Koraidon ex, and only showed up as a strange mark conflict in the report. Treat an
unexpected conflict as a possible matching error before blaming the source.

## Variants

Counted on 2026-12-23. The app stores the three flags `normal`, `holo` and `reverse`. Every card has at
least one, and `npm run test:live` checks that. The source's fourth flag, `wPromo`, is never set: promos are
normal or holo.

The source also has a finer list, `variants_detailed`. The app downloads it only with the prices:

| Finding | Effect in the app |
|---|---|
| 511 cards have several foils of one variant, such as a plain, Poké Ball and Master Ball reverse holo. Most are in ME02.5, SV08.5, SV10.5b and SV10.5w | They are counted together, but the card page lists the price of each. See Prices |
| On 65 cards a flag comes only from a stamped or oversized copy, such as "normal" for Cinderace, ME01 028 | The variant is offered, although no booster has it |

## Prices

Counted on 2026-12-23, in the REST answers for all 5,144 cards. GraphQL has no prices. The app uses the
Cardmarket price trend in euros. `toPrices` in `src/main/cards/tcgdex.ts` reads it.

| Finding | Handling |
|---|---|
| A missing trend is written as `0`, not `null` | Stored as unknown |
| One Cardmarket product holds the normal or holo card and its plain reverse holo. The figures ending in `-holo`, such as `trend-holo`, are those of the reverse holo | A reverse holo uses `trend-holo`. It never gets the plain figure of a shared product |
| Each special foil has a product of its own. Most use `trend-holo`, but 10 reverse holos only have the plain figure | The plain figure is used when no other variant shares the product |
| A special version costs far more: the dearest is typically 22 times the plain price. Medians: Poké Ball €0.38, Master Ball €5.62 | Never used in place of a plain version |
| 629 variants with a price exist only as a special foil or stamped card, such as every reverse holo in ME02.5 | The cheapest one gives the price |
| All 258 cards of SV01 have figures only for the whole card, not in `variants_detailed` | Used for their plain versions |
| 14 variants have a plain version without a price, and a special foil with one: SV06.5 095 to 099, MEP 064 holo, and SVE 009 to 016 reverse holo | Unknown. SV06.5 095 to 099 may not exist without the gold foil; this was not checked on the cards |
| 65 of 8,177 variants are unknown, including those 14. 10 cards have no price at all: SVP 500 and nine MEP promos | Shown as unknown |
| The trend of a rarely sold promo can be far off: SVP 221 has €0.02, although the cheapest offer is €5 | Shown as it is |

`npm run test:live` checks a few cards of every set.

## Corrections made

All 25 are in `data/corrections.json`, each with its reason and
each checked against an image of that exact card.

| Cards | Correction |
|---|---|
| SVP 085 | Mark is G |
| SV05 022, 140, 149; SV06 161, 226; SV08 252 | Mark G confirmed; the second source says H |
| SV02 064, 211 | Evolves from Pikachu |
| ME06 080, 115 | Free attack instead of an Ability |
| SVP 178, 179, 180, 185, 186, 187, 188, 190, 197, 198 | Weakness and Resistance added |
| SVP 088; MEP 008, 082 | Text of an attack or Ability as printed, which is the same as in PAF 018, ASC 040 and PBL 028 |
| 30th-c 025 (Scizor ex) | Stage 1, evolves from Scyther, Poké-Body added |

Checked on the card and left unchanged: Adventure Lantern (ME06 090) is an Item, although the second
source says Tool. MEP 082, 099, 100 and 107 to 110 share a name with Tera or Future cards but show no
such tag.

## What the app detects, and what it does not

`npm run test:live` downloads everything and prints "things to look at".

| Reported | Stops the download |
|---|---|
| A set missing from `data/card-sources.json` | Data with an unexpected structure |
| Unknown mark, type, Trainer type or damage | The same card id twice |
| Conflicting mark or stage without a correction | A known set with no cards |
| Missing HP, type (also of Special Energy), stage, "evolves from" or effect text | Less than 95% of the expected cards |
| A playable Pokémon with no Weakness and nothing to confirm it | A mapped file missing from the second source |
| A correction for a card that no longer exists | |

**Not detected**, so compare the sources by hand for each new set:

- Different HP, Retreat Cost, types, attack costs or damage.
- An attack listed as an Ability, or the reverse.
- A different "evolves from" when both sources have one.
- A different Trainer type.
- One card worded in two ways, which splits it in two. Look for Pokémon with equal name, HP and attacks that
  `sameCardKey` keeps apart.
- A wrong value that both sources share, or that only one source has.

The report currently has 30 accepted entries: 29 Special Energy without a type, and the classic Misty
reprint (`30th-c-005`) without a Trainer type. Misty has no mark, so it is not Standard legal.

## Checking a new set

1. Run `npm run test:live`. A new set is reported as `unknown-set`.
2. Find its id in the second source's
   [set list](https://github.com/PokemonTCG/pokemon-tcg-data/blob/master/sets/en.json) and add it to
   `data/card-sources.json`. Use `null` if there is no file for it. Ids differ: `sv10.5b` is `zsv10pt5`.
3. Check its US release date, because the legal date is counted from it. If TCGdex is wrong, set
   `legalFrom` in the same file.
4. If it has a new regulation mark, confirm it on a card and add it to `marks` in the same file. It
   becomes legal only when it is also added to a period in `data/formats.json`.
5. If TCGdex has no images for it, look at several images from the fallback. Add its set id there as
   `imageSource` if every number shows the right card. If its numbers differ, add `imageNumbers` too.
6. Run `npm run test:live` again and look at every reported card.
7. Write a throwaway script, outside the repository, that compares the fields listed as not detected.
   Match by number and name. Also count the distinct values of each field in the set: odd ones such
   as `j`, `None` or `x2` stand out immediately.
8. Look for the same field missing across a whole set. That is how Black Bolt and Delta Reign were found.
9. Check disagreements on the printed card, then add corrections.
10. Look at the names with several words on the Pokémon screen. A form listed as a Pokémon of its own,
    such as "Bloodmoon Ursaluna", needs its Pokémon in `ONLY_LONGER_NAMES` in `src/core/cards/pokemon.ts`.
11. Read which texts of cards in play and of attacks the board does not recognise. `npm run test:live` names them. Add
    a rule for wording that is worth counting: to `src/core/board/effects.ts` for cards in play, or to
    `attackTexts.ts` beside it for attacks. Without one, the board says that the text is not counted, so nothing is
    wrong. The test fails when a text that seems to change damage is taken for harmless. Read it before changing the
    test.

New sets are the most likely to be wrong. Delta Reign, the newest here, had the most kinds of problem.

## Reading the printed card

- TCGdex: the card's `image` value plus `/high.png`, such as
  `https://assets.tcgdex.net/en/sv/sv05/022/high.png`.
- Promos without an image there: `https://images.scrydex.com/pokemon/svp-85/large`. Numbers have no
  leading zeros. Unknown cards return a card back instead of an error.
- The mark is in the bottom left corner beside the set code. The stage is top left. Weakness and
  Resistance are in the line under the attacks.

Do not commit the images.

## Adding a correction

```json
{
  "id": "svp-085",
  "set": { "mark": "G" },
  "reason": "Read from the printed card; TCGdex says H"
}
```

- `id` is the TCGdex id. `set` replaces whole fields, so give complete lists for `attacks` or
  `weaknesses`. Field names are checked against `src/main/cards/config.ts`.
- Setting a mark or stage also silences its conflict report, even when it confirms TCGdex's value.
- If the same problem affects many cards, fix the code instead and add a test.

## Where the code is

| File | Job |
|---|---|
| `src/core/cards/normalize.ts` | One spelling for names, marks, damage and text |
| `src/core/cards/enrich.ts` | Matching, filling gaps, corrections and tags |
| `src/core/cards/pokemon.ts`, `evolution.ts` | Which Pokémon a card shows, and its evolution line |
| `src/core/cards/check.ts` | What is reported and what stops a download |
| `src/main/cards/tcgdex.ts`, `tagSource.ts` | The only code that knows each source |
| `src/main/cards/images.ts`, `fallbackImages.ts` | Saving images, and the only code that knows the fallback |
| `src/main/cards/update.ts` | Comparing with the stored cards and saving |
| `tests/unit/cards.test.ts` | An example of most problems above |
