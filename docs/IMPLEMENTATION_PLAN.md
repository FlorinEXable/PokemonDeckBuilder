# Implementation design

A Windows desktop app for browsing Pokémon TCG cards, building decks and planning strategy.
Game rules are in [GAME_RULES.md](GAME_RULES.md). Data facts here were tested on 2026-12-22.

## Status

| Phase | Result | Status |
|---|---|---|
| 0. Foundation | An empty app that starts, with tests and a working database | Done, 2026-12-22 |
| 1. Card database | All current cards on your PC, with an Update button | Done, 2026-12-22 |
| 2. Card browser | Search, filter and view cards | Done, 2026-12-22 |
| 3. Deck builder | Build, save and validate decks; manage rotation | Done, 2026-12-22 |
| 4. Import and export | Copy decks to and from Pokémon TCG Live | Done, 2026-12-22 |
| 5. Odds and test hands | Draw odds, deck statistics, practice draws | Done, 2026-12-23 |
| 6. Matchups and notes | Damage calculator, matchup plans, notes | Done, 2026-12-23 |
| 7. Collection and prices | Owned cards, missing cards, prices in euros | Done, 2026-12-23 |
| 9. One tile per card | A button that shows each card once, not once per rarity | Done, 2026-12-23 |
| 10. Deck as the main view | The open deck large or full screen, with the cards at the side | Done, 2026-12-23 |
| 11. Board and damage | Two decks on a board, with the damage of every attack; saved boards | Done, 2026-12-23 |
| 12. Custom rules | Tournaments with their own banlist, followed by the whole app | Done, 2026-12-23 |
| 8. Polish and sharing | An installer you can give to friends | Not started |

Phases 0 to 3 give a usable deck builder. Phases 4 to 7 can be reordered, except that the
"missing cards" export in phase 7 reuses phase 4.

Phases 9 to 11 were added on 2026-12-23. Do them before phase 8, so that friends get the finished app. Phases 9 and
10 are best in that order, because the narrow card list of phase 10 profits from phase 9. Phase 11 needs neither.

## 1. Decisions

| Topic | Decision |
|---|---|
| Format | Standard first; the model allows Expanded later |
| Strategy | Odds, test hands, matchups, damage and notes. Damage is calculated on a board. Full games are a future idea |
| Collection | Owned copies per printing and variant. They count for every deck, and Basic Energy is always owned |
| Import/export | Pokémon TCG Live text format |
| Prices | Euros, from the Cardmarket price trend supplied by TCGdex. Downloaded only with a button |
| Language | English; other languages are a future idea |
| Images | Saved as viewed, plus "Download all" |
| Users | One person per PC, no accounts; must be shareable with friends |
| Development | Claude writes all code; the owner directs and tests each phase |

## 2. Technology

| Part | Choice | Reason |
|---|---|---|
| Language | TypeScript, strict mode | One language everywhere |
| App shell | Electron (stable is 45.8.2, with Node.js 24.24.0) | Normal Windows app; no second language |
| Interface | React with Vite | Suits filters, grids and drag-and-drop |
| Database | SQLite | One local file, fast filtering, no server |
| Data checking | Zod | Rejects malformed downloads before they are saved |
| Tests | Vitest, plus Playwright for the running app | Rules are testable without the interface |
| Installer | electron-builder | Standard Windows installer |

**SQLite driver, settled in phase 0:** Node's built-in `node:sqlite`. Inside Electron 45.8.2 it passed
tests for full-text search that ignores accents, rollback, backup and file replacement, with no
compiled add-on. Only `src/main/db` may import it, so it can still be replaced.

## 3. Structure

```
src/
  core/       Pure rules: legality, validation, odds, damage, deck text. No Electron, no database.
  main/       Electron main process: database, downloads, image files
  preload/    The small, typed list of actions the interface may call
  renderer/   React interface
  shared/     Types used by all of the above
data/         Format rules and card corrections, as JSON
tests/        Tests and saved sample data
docs/
```

- **`core` stays pure.** This makes the rules easy to test and reusable if full games are ever built.
- **The interface has no direct access** to files, the network or the database. It uses `preload`,
  with Electron's context isolation and sandbox on.
- **Two database files**, in the app's user data folder:
  - `cards.db`: downloaded data. Can be deleted and rebuilt at any time.
  - `user.db`: decks, notes, collection, settings. Never touched by a card update, and backed up
    before any change to its structure.

## 4. Card data

### Sources

| Source | Used for | Notes |
|---|---|---|
| [TCGdex](https://tcgdex.dev) | Cards, sets, images, variants, prices | Main source. MIT-licensed project |
| [pokemon-tcg-data](https://github.com/PokemonTCG/pokemon-tcg-data) | Ancient, Future and Tera tags | No licence stated, so download it and never bundle it |
| images.scrydex.com | Images TCGdex lacks | Fallback only |
| `data/` in this repository | Legal marks, bans, corrections | Maintained by us, wins over the others |

### What testing showed

Details, corrections and the steps for checking a new set are in [CARD_DATA.md](CARD_DATA.md).

| Finding | What the app must do |
|---|---|
| All 3,382 H, I and J cards download through GraphQL in about 2 seconds | Download by group, not one card at a time |
| GraphQL has no "last updated" field | Compare content to detect changes |
| Basic Energy has no regulation mark | Download energy sets SVE and MEE as whole sets |
| Pokémon TCG Pocket cards are mixed in | Exclude the `tcgp` series everywhere |
| 144 H, I and J cards have no image: 118 MEP and 26 SVP promos. Nor do Basic Energy, My First Battle and the 30th Classic Collection | Use the fallback source for all of these except My First Battle, which stays without images |
| The fallback numbers some sets differently, so it can return the wrong card | Use it only for sets with an `imageSource` in `data/card-sources.json`, and translate the numbers with `imageNumbers` where they differ |
| The fallback returns a **card back**, not an error, for unknown cards | Detect that image and treat it as missing |
| Ancient, Future and Tera tags are missing | Add them from the second source |
| The second source has no file for MEP promos | Copy tags from a matching printing, or use a correction |
| Set IDs differ: `sv05` and `sv5` | Keep a mapping table; report sets that do not match |
| 63 evolved Pokémon lack "evolves from" | Fill from other printings or corrections |
| Set-level "legal" says Delta Reign is not Standard legal, but its cards say they are | Ignore it; calculate legality ourselves |
| Damage can be a number or text such as `70×` | Store the number and the symbol separately |
| GraphQL cannot list the cards of a set, and its id filter also finds similar ids | Ask for cards by id prefix, then drop other sets |
| GraphQL has no release date, Live code or prices | Get set details through REST; prices need one REST request per card |
| Some Special Energy, such as Prism Energy, is labelled "Normal" like Basic Energy | Recognise Basic Energy by its name only |
| 23 evolved Pokémon, mostly in Delta Reign and 30th Celebration, are listed as Basic | Take the stage from the second source |
| Black Bolt and White Flare have no Weakness or Resistance; Delta Reign Trainers have no text | Fill from the second source |
| Sources disagree on 7 regulation marks. The printed cards agree with TCGdex on 6; SVP 085 is G | TCGdex wins, the second source only fills gaps, and corrections settle conflicts |
| The second source has wrong numbers, and promo sets repeat names | Match by number and name, or by identical attacks; never by name alone |

### Main tables

**`cards.db`**

- `sets`: id, name, series, Live code, release date, legal-from date
- `cards`: one row per printing: id, set, number, name, category, HP, stage, evolves from, retreat,
  regulation mark, rarity, artist, Trainer or Energy type, effect, image address, content hash
- `attacks`, `abilities`, `card_types`, `weaknesses`, `resistances`
- `card_tags`: ex, Mega, Tera, Ancient, Future, ACE SPEC, Rule Box
- `variants`: normal, reverse, holo
- `prices`: card, variant, foil, stamp, euro cents and date. Not linked to `cards`, so a card update keeps them
- `price_checks`: when each card's prices were last downloaded
- `card_search`: full-text index over names, attacks, Abilities and effects
- `update_log`: when each successful update ran and what changed

**`user.db`**

- `decks`: name, format, created and changed dates. Notes and a cover card are added when a screen
  uses them
- `deck_cards`: deck, card id, count, plus a copy of name, set name, set code and number, so a deck
  stays readable even if a card id changes
- `deck_versions`, `deck_version_cards`: saved snapshots of a deck, with the same card columns
- `format_overrides`: the user's own rule changes: format, date and legal marks
- `rule_sets`: the user's own tournament rules: name, banlist as it was written, and whether it is in use
- `opponents`, `opponent_cards`: opposing decks, with an optional card list in the same columns
- `matchups`: the plan and notes of one deck against one opposing deck
- `games`: deck, opposing deck, date, result, who went first if entered, and a note
- `collection`: owned copies per card id and variant, with the same card columns as `deck_cards`
- `boards`: name, created and changed dates, and the state of the board as JSON with its version number
- `settings`

### Updating

1. Download everything into memory.
2. Apply tags and corrections, then check it: valid structure, no missing cards, no unknown marks or
   set IDs.
3. Compare with the current data. Losing more than 5% of the stored cards stops the update.
4. Replace the contents of `cards.db` in one transaction. If anything fails, the old data stays. This
   gives the same safety as swapping a temporary database file, without closing the database.
5. Show a summary: new sets, sets with a new date, new, changed and removed cards, and things to
   look at. Below it, until the app closes, the saved decks with cards that the update changed.

A malformed answer, an empty known set or a large gap in the card count stops the update. New sets,
unknown marks and single odd cards are reported instead, so they never block a new release.

First version scope: the Scarlet & Violet and Mega Evolution series, including promos and energy.
Older series arrive with Expanded.

### Images

- The interface asks for `card-image://card/<card id>`. The main process answers from the pictures
  folder, or downloads the image first.
- The folder is `images` in the user data folder until the user picks another with the Browse button on
  the Card data screen. The app then uses a `Pokemon card pictures` folder inside the chosen one and
  moves the saved pictures there. The databases always stay in the user data folder.
- Pictures that could not be moved are still shown from the old folder, and the move continues at the
  next start.
- One size is saved, 600 × 825 pixels: about 90 KB per card, or roughly 500 MB for all cards. Fallback
  images are larger PNG files.
- A card back from the fallback is recognised by asking for a card that does not exist and comparing.
- Saved images are not downloaded again if the source replaces them.
- "Download all pictures" saves the missing ones, six at a time, newest sets first. It can be stopped and
  continues where it was. It gives up when a picture cannot be saved, or after 10 failures of the main
  source without a success. After 10 of the fallback, only the cards that need it are skipped and
  counted as failed. Single failures are only counted.

## 5. Legality and rotation

`data/formats.json` holds a list of formats, so rotation is a data change:

```json
{
  "id": "standard",
  "name": "Standard",
  "periods": [
    { "from": "2026-04-10", "marks": ["H", "I", "J"], "banned": [] }
  ],
  "basicEnergyAlwaysLegal": true,
  "reprintsLegal": true,
  "setLegalFriday": 2,
  "excludedSets": ["mfb", "30th-c"]
}
```

The rules follow the official TCG Tournament Handbook of September 1, 2026, sections 4.1.2 and 4.1.3.
For a printing on a given date, stop at the first rule that applies:

1. Banned, or from an excluded set, such as My First Battle or the 30th Classic Collection: not legal.
2. Set not yet tournament legal: not legal yet, showing the date. If the card will not be legal on
   that date either, it is not legal. Basic Energy and new printings of a legal card wait only for
   their release.
3. Basic Energy: legal.
4. The card's own mark is legal: legal.
5. Another printing of the same card is legal under rules 1, 2 and 4: legal as a reprint.
6. Otherwise: not legal.

Every result includes its reason. A new set is legal on the second Friday after its release;
a set's own date can replace that.
Checking by date allows a **rotation preview**: "which of my decks break if H leaves in April?"
The user can add rule changes on the Rotation screen. They are kept in `user.db` and win over a period of
`data/formats.json` with the same date.
A mark the app does not recognise raises a notice and is never assumed legal.

For rule 5, Trainers and Energy are matched by name. Pokémon must be the same in everything that
matters in play, because different Pokémon share names. A reprint with new wording is therefore missed
for a Pokémon, and accepted for a Trainer or Energy even if its effect changed.

Bans list card ids. A set without a release date is not legal. A card added later to an old set, such
as a promo, counts from the date of that set, although promos really have their own legal dates.

## 6. Phases

Every phase ends with passing tests, a working app you can try, and the status table updated.
Session counts are rough guides.

### Phase 0: Foundation (1 session)

- Install Node.js (needs your approval), then set up the project, checks and tests.
- Settle the SQLite driver.
- Create both databases, with versioned structure changes.
- Write `CLAUDE.md` with the commands and conventions future sessions need.

**Done when:** the app opens, reads and writes a test value, and a packaged build does the same.

### Phase 1: Card database (2 sessions)

- *Session A:* downloading, checking, storing, tags and corrections.
- *Session B:* updating and comparing, image saving, legality rules, a plain update screen.

**Done when:**
- Every H, I and J card is stored, plus Basic Energy, with no Pocket cards.
- Pikachu SVP 085 is illegal and SVP 190 legal; SVP 101 and an older Rare Candy are legal as reprints.
- An interrupted update leaves the old data working.
- The app works offline after the first download.

### Phase 2: Card browser (2 sessions)

- *Session A:* fast image grid, text search, sorting, and filters for set, type, category, stage,
  mark, rarity, HP, retreat, weakness, tags and legality.
- *Session B:* card page with full details, variants, other printings and evolution line; browsing
  by Pokémon and by set; "Download all images" with progress.

**Done when:** filters combine correctly, results appear within about 100 ms, and scrolling the
whole pool stays smooth.

Decided in session A:

- Searching runs in SQLite and returns every match at once, about 5,000 small rows. Legality depends on
  the date, so it is calculated once per day and update, kept in memory and filtered afterwards.
- A card must pass every filter; within one filter, any chosen value is enough. So choosing the tags
  ex and Tera shows cards with either.
- Category covers Pokémon, each kind of Trainer, and Basic and Special Energy in one filter, so
  "Pokémon or Supporter" is possible.
- Search looks in names, and in attacks, Abilities and effects only when asked.
- Filter choices come from the stored cards, so new sets, marks and rarities appear by themselves.
- The grid draws only the rows near the visible part, without an extra package. A picture is
  requested only after its card has stayed for a moment, so fast scrolling does not download everything.
- The browser starts with all cards, legal or not.

Decided in session B:

- The card page replaces the grid, which keeps its place. Back and Escape return one card at a time.
- "Other printings", called "Printings" since phase 9, uses the same comparison as the reprint rule in section 5. Different Pokémon with
  the same name are listed apart, because they share the limit of 4 in a deck.
- The evolution line follows names: everything the card evolves from and into, but not other branches.
  Each name shows a legal printing if there is one, otherwise the newest with a picture.
- Browsing by Pokémon groups every form and owner: Charizard includes Mega Charizard X ex. The app
  stores no Pokédex number, so the Pokémon is read from the card name in `src/core/cards/pokemon.ts`.
- Choosing a Pokémon or a set clears the search and opens the card browser with that one filter.

### Phase 3: Deck builder (2 to 3 sessions)

- *Session A:* create, copy, rename and delete decks; add cards by click or drag; list and image views.
- *Session B:* live validation with clear reasons, undo, saved versions, swapping printings.
- *Session C:* format settings, rotation preview, warnings on affected decks.

**Done when:** each construction rule in GAME_RULES.md section 1 that applies to Standard has
passing and failing tests, unfinished decks can be saved, and changing the legal marks updates
every deck without a code change.

Decided in session A:

- The open deck is a panel beside the card browser and the card page, so searching and building happen
  on one screen. Every card shown there gets a + button and can be dragged to the panel.
- Every change is saved at once; there is no Save button.
- Any card can be added, up to 60 copies of a printing. The panel marks cards that are not legal, but
  the other construction rules wait for session B.
- The interface sends "one more" or "one less", not a new count, so quick clicks are never lost.
- A deck is grouped by kind of card, then sorted by name, so changing a count never moves a card.
  A card reduced to 0 stays listed until the pointer and the keyboard focus leave the panel, so quick
  clicks on − never reach the next card.
- A card that left the card data stays in the deck under "Not in the card data", and can only be
  removed.
- Deleting a deck asks first and cannot be undone. Two decks may have the same name.

Decided in session B:

- The rules are in `src/core/deckRules.ts`. The main process checks the deck after every change and
  sends the problems with it. The rules for Radiant and Prism Star cards wait for Expanded.
- A card that left the card data counts for the size and the name limit, and is reported. The app does
  not guess whether it was a Basic Pokémon or an ACE SPEC card.
- The list of problems has a fixed height, and labels in the image view lie on the pictures, so that
  nothing moves under the pointer while clicking.
- Undo, also with Ctrl+Z, takes back changes of the cards: adding, removing, swapping and restoring a
  version. It keeps the last 100 for each deck until the app closes. It does not cover names, and
  there is no redo, so holding Ctrl+Z takes back only one change.
- A version is a named snapshot of the cards. Restoring one replaces the cards in the deck and can be
  undone. Copying a deck does not copy its versions, and deleting a deck deletes them.
- Swapping replaces all copies of a printing. It offers only printings of the same card, by the
  comparison in section 5. Mixed printings are made with + and −.

Decided in session C:

- The Rotation screen lists the rules by date and tries out others: a date and the marks legal from then
  on. It shows at once which decks lose which cards, and changes nothing until the change is saved.
- A preview compares with today. For a date that has passed, it uses the new marks on today's date.
- Only marks and dates can be entered. Bans and the other rules stay in `data/formats.json`, and a rule
  change by the user keeps the bans in force on its date.
- The app suggests the current marks and the next anniversary of the current rules. That date is a guess,
  and the screen says so.
- The deck list and the check of the open deck warn about coming changes. A card is listed only at the
  first change that takes it. These warnings do not make a deck "not ready", because it can still be played.
- A user's change stays after an app update brings official rules for the same date or an earlier one,
  until it is removed. The Rotation screen then says that it overrides them, and shows their marks.

### Phase 4: Import and export (1 session)

- Paste or copy Pokémon TCG Live text, with a preview before saving.
- Match by set code, number and name, then by name. Two sets share the code `30C`, so code and number
  alone can find the wrong card. List unmatched lines; never drop them silently.
- Handle the special `ALT` promo codes that Live can export.

I found no official description of the format. Four decks that the owner exported from Live on
2026-12-22 are the test samples, in `tests/samples/liveDecks.ts`.

**Done when:** those decks import correctly, and exported decks are accepted by Live.

What the exports show:

- Three parts, `Pokémon: 11`, `Trainer: 16` and `Energy: 1`, with an empty line between them, then
  `Total Cards: 60`. The number of a part counts its **lines**, not its cards.
- A card is `4 N's Zorua JTG 97`: count, name, set code, and number without leading zeros.
- Energy types in names are icons: `Basic {D} Energy MEE 7`, `Voltaic {L} Energy PBL 84`.
- The same printing can be on two lines. The exports do not say why.
- MEP promos use the code `MEP`, but SVP promos use `PR-SV`: `1 N's Zorua PR-SV 189`. The app writes
  `PR-SV` and reads both. 30th Celebration uses `30C`.

The owner imported two decks exported by the app into Live on 2026-12-22, and Live accepted both. So
the order of the cards does not matter, and equal lines can be added up.

Not confirmed, because the exports do not show it:

- How Live writes the 30th Classic Collection, and Mew 30C R, G and B, and whether it tells apart two
  cards that share a code and number.
- Which `ALT` codes exist. Only `SWSHALT 127` for Boss's Orders is known, from the
  [Limitless guide](https://docs.limitlesstcg.com/player/decklists).
- Special Energy with a type in its name, other than Voltaic. The app writes them all in the same way.
- What Live writes for a part without cards. The app leaves it out.
- Endings after the number, such as `PH` in the
  [sample of another tool](https://github.com/IceMaD/ptcgl-decklist-parser/blob/main/tests/data/decklist.fr.txt).
  The app ignores one word after a set code it knows and a number.
- Exports in other languages, and older exports.

Decided:

- An import always makes a new deck. Nothing is saved before the preview.
- A line matches only when set code, number and name all agree. Every other line is listed with the
  reason, and with every card of that name to choose from.
- A Trainer or Energy found by name gets a suggestion, the newest legal printing, because the name is
  enough for it to be the same card. That is how ALT codes and sets the app does not have are handled.
- A Pokémon gets a suggestion only when all cards with its name, in that set if the app has it, are the
  same card. Otherwise, or if the app does not have the set, nothing is chosen until the user does.
- Lines without a card are left out, and the preview says how many. It also says when the lines do not
  add up to the totals in the text. A part may count its cards instead, as Limitless does.
- Equal lines are added up, because the app does not store which variant a copy is.
- The text to export is beside the open deck, sorted like the deck. It warns about cards that left the
  card data, which it leaves out, and about a set code and number that two cards share.
- `npm run test:live` exports and imports every stored card.

Other places that read or write deck text, tried on 2026-12-22 with the first three decks as the app
exports them:

| Place | Result |
|---|---|
| [Limitless deck builder](https://my.limitlesstcg.com/builder) | Imports all three with 60 cards, and copies the same cards back. Its text counts cards in the headings, writes `Darkness Energy MEE 15` and has no total. The app imports it |
| [RK9 deck list creator](https://www.rk9.gg/decklist/), for official events | Imports two decks completely. In the third it refuses `Basic {D} Energy MEE 15` and `SVE 23`, also when the lines come from Live itself. `MEE 7` and `SVE 15` work. It was tried without an account, and no way to copy a list as text was found |
| Pokémon TCG Online, the old game | Not tried. It writes `##Pokémon - 13`, then `* 1 Oranguru SUM 113`. The app shows such lines as not readable |

Limitless and RK9 also import the fourth deck, as Live exports it, with all 60 cards. Both find the promo
`PR-SV 189`. Limitless copies it back as `PR-SV`, and RK9 shows it as `SVP-189`.

### Phase 5: Odds and test hands (2 sessions)

- *Session A:* mulligan chance, chance of a card by turn N, chance of copies being in the Prizes;
  charts for card mix, energy and evolution lines.
- *Session B:* practice draws: opening hand, mulligans, Prizes, next draws.

**Done when:** calculated odds match known values, such as a 25.9% mulligan chance with 10 Basic
Pokémon and a 39.9% chance of opening with at least one of 4 copies, and agree with simulation.

Odds cover plain draws. Search and draw cards make real decks more consistent, and the screen says so.

Decided in session A:

- Odds is a screen of its own, for the open deck. The calculations are in `src/core/odds.ts` and
  `src/core/deckCharts.ts`.
- The odds follow the real setup: a hand without a Basic Pokémon is drawn again. So 4 copies of a Basic
  Pokémon, in a deck with 10, are in the opening hand in 53.9% of games, not 39.9%. The screen also
  shows the chance in any 7 random cards, which is the 39.9%.
- A hand that can only start with a card such as Cinderace or Snorlax Doll counts as kept. The screen
  says so. Such cards are found by their text.
- Turn N is the player's own turn N, up to 10. Going first or second gives the same chance, because both
  players draw at the start of each of their turns, also the first. The screen says so instead of
  offering a choice that changes nothing.
- Not counted: cards drawn for the opponent's mulligans, and Prizes taken. The screen says so.
- Copies are counted by the same name comparison as the limit of 4.
- There are no odds, only the reasons, for a deck that does not have 60 cards, has no Basic Pokémon, or
  has a card that left the card data or a Pokémon without a stage, because it could be a Basic Pokémon.
  Basic Energy that left the card data is known by its name, so it does not matter. Cards that are
  not legal do not matter either. The charts are shown for every deck that is not empty.
- A chance is never rounded to 0% or 100%: the screen shows "< 0.1%" and "> 99.9%".
- The Energy chart compares Basic Energy cards with the Pokémon that have an attack needing that type.
  Special Energy is only listed, because the app does not work out what it provides.
- Evolution lines follow names, start at the first card, which can be a Fossil Item, and show the
  steps that the deck lacks. Cards that left the card data can make the Energy and evolution charts
  incomplete, and the screen then says so.
- The simulation in the tests uses a fixed seed, so it gives the same result every time.

Decided in session B:

- Practice is a screen of its own, for the open deck. The shuffling and drawing are in
  `src/core/practice.ts`, with the random source passed in.
- The rules for which hands can be kept, and which decks are refused and why, are in `src/core/odds.ts`
  and shared by both screens.
- A hand that cannot start stays on screen as a mulligan until the player draws again. A hand with a
  Basic Pokémon is kept at once, because there is nothing to choose, and the Prizes are set aside.
- A hand that can only start with a card such as Cinderace or Snorlax Doll waits for the player to keep
  it or take a mulligan. A chosen mulligan counts too. The odds assume that such hands are kept, so
  practice agrees with them only when the player does so.
- When the deck changes, the game continues with the cards it started with, and the screen says so. A new
  hand uses the changed deck, and is refused while that deck has no odds. Opening another deck, or
  closing the deck, ends the game.
- A game is only kept in memory. It never reaches the saved deck or `user.db`.
- Drawn cards are shown newest first, each with its turn. When the deck is empty, the screen says that a
  player who cannot draw loses.
- Not included: playing cards, search effects, and the cards drawn for either player's mulligans. The
  screen says so.
- The action buttons keep their places and are dimmed when they do not apply, so that a double click
  never reaches another action.

### Phase 6: Matchups and notes (2 sessions)

- *Session A:* damage calculator with Weakness, Resistance, modifiers and hits needed to Knock Out.
- *Session B:* opposing decks, a plan and notes per matchup, a simple record of wins, losses and ties.

**Done when:** the damage order in GAME_RULES.md section 7 is covered by tests.

Card effects are written as text, so the calculator uses printed damage plus modifiers you enter.
It does not work out effects automatically.

*Phase 11 replaced the Damage screen of session A with the board.* Only the order of the calculation stays, in
`src/core/damage.ts`. What follows says how the old screen worked.

Decided in session A:

- Damage is a screen of its own. The calculation is in `src/core/damage.ts`. Nothing is saved.
- Both Pokémon are found by name. Before anything is typed, the Pokémon of the open deck are offered as
  attacker. The search lists only Pokémon cards, so not Fossil Items or Snorlax Doll.
- One attack at a time, with the damage after every step of the damage order.
- The base damage is filled in only when the card prints a plain number, and can be changed. For `30×`,
  `50+`, `100-` or no number, the user enters the total, and there is no result until then.
- For those attacks, an optional helper does the arithmetic: the user enters the damage for each thing
  counted and how many there are. Only the amount of a `30×` attack is filled in, because the card prints it.
  Effects of other cards are not coded, because one that is missed would give a wrong number unnoticed.
- When the text counts attached Energy, the helper reminds the user to count the Energy provided, not the
  cards. Wild Growth of Meganium (MEG 010) counts double there, by a TPCi ruling of 2025-10-23 quoted by the
  [Compendium](https://compendium.pokegym.net/category/3-attacks/myriad-leaf-shower/) (search summary only).
- When the text flips a coin for each Energy, the reminder says to enter the number of heads.
- Effects are two sums, one on the attacker before Weakness and one on the target after Resistance.
  Amounts must be multiples of 10. Anything else is refused, not rounded.
- The user ticks what an attack ignores: Weakness, Resistance or effects on the target. The app never
  ticks a box, but shows a reminder when the text says "damage isn't affected by".
- An attack that places damage counters has a box of its own, which skips every step.
- The hits to Knock Out count from the HP that is left, with the same damage every time and no healing.
- Weakness and Resistance use the value on the card. There is no result when it cannot be read, or when
  a target has two Weaknesses that both match an attacker with two types.
- The user can replace the printed Weakness with none, ×2, ×3 or ×4, for cards that change it, such as
  Lillie's Clefairy ex (SV09 056). An amount counts for the chosen attacker, so another attacker resets it.
- Damage that reaches 0 stays 0, also when an effect on the target would add damage. *Assumed, not
  confirmed: the rules only say to stop when the base damage is 0.*
- The card data lacks the Tera rule about the Bench, so the screen shows a reminder for a Tera target there.
- The screen says what is not calculated: the text of attacks, Abilities, Trainers and Special Energy,
  Special Conditions, and changes between hits.

Decided in session B:

- Matchups is a screen of its own, for the open deck. All decks of the user share the opposing decks. The
  plan, notes and games belong to one deck against one opposing deck.
- An opposing deck needs only a name. Its card list is optional, is pasted as Pokémon TCG Live text with
  the preview of phase 4, and is replaced as a whole. Opposing decks are not in the list of decks, and are
  not checked for construction rules or rotation.
- The record is a list of games, each with a result and a date, and optionally who went first and a note.
  Totals are calculated in `src/core/record.ts`. A best-of-three match is entered as separate games.
- The share of games won counts a tie as a game that was not won. The number of games is always beside it.
- One click on Win, Loss or Tie records a game, and a double click records only one. The date is today,
  unless an earlier one is entered, which stays for the next game. A game can be changed or deleted
  afterwards.
- The plan and notes are saved with every key, and have no undo after leaving the screen.
- Copying a deck copies its plans and notes, but not its games, because the original played them. Deleting a
  deck deletes its plans, notes and games. Deleting an opposing deck does so for all decks. Both
  questions say how much is lost.
- Restoring a version and undo change only the cards, never a matchup.
- The Damage screen can offer the Pokémon of one opposing deck with a card list. They and those of the open
  deck are then offered as attacker and as target, to calculate in both directions.

### Phase 7: Collection and prices (2 sessions)

- *Session A:* owned count per printing and variant, with quick entry while browsing; missing cards per
  deck, counting any printing with the same name and text.
- *Session B:* euro prices for cards, decks and missing cards, with their date. A missing price shows as
  unknown, never as zero.

**Done when:** deck totals (session B) and missing lists (session A) are correct for decks that mix owned
and unowned cards.

Decided in session A:

- The owner decided: owned copies count for every deck, Basic Energy always counts as owned, and only the
  three stored variants can be counted.
- Because copies are not reserved, the Missing view notes when a card is in several decks and there are too
  few copies to have all of them built at once.
- Basic Energy can be counted, but is never missing. Special Energy is treated like any other card.
- Special foils, such as a Master Ball reverse holo, count as their variant. CARD_DATA.md has the numbers,
  and session B decided what this means for prices. Telling them apart later needs another download field,
  and the user would have to enter those copies again.
- "Count my cards" in the card browser shows − and + for every variant below each card, so the app never
  guesses a variant. The card page always shows them. A count goes up to 999 and has no undo.
- "Any printing with the same name and text" is the comparison of section 5, as for swapping printings.
  The exception is a printing that the format refuses, because it is banned or from an excluded set such as
  My First Battle. A copy of it counts only for that same printing in a deck.
- The Missing view is beside the open deck and follows the deck and the collection. When a deck mixes
  printings of a card, the text to copy names those the user lacks. Any other printing would do as well.
- The filter "Owned" or "Not owned" looks at the printing, not at other printings of the same card. A card
  that stops matching after a click stays until the next search, so that nothing moves under the pointer.
- Copies of a card that left the card data are kept and listed above the grid while counting. They still
  count for a deck with that exact printing. They can be removed, but not added again.
- The rules are in `src/core/collection.ts`. Importing a list of owned cards is not included.

Decided in session B, after downloading the prices of all 5,144 cards on 2026-12-23:

- The owner decided: the price is the Cardmarket price trend; decks and missing cards show two totals;
  prices are downloaded only with a button; and special foils are listed with their own price.
- The two totals are the printings in the deck, and the cheapest printing of the same cards by the comparison
  of section 5. The Umbreon sample deck costs €315.30 and €8.96. A printing that the format refuses is never
  the cheapest, unless it is the one in the deck and no other has a price.
- A deck does not store variants, so each printing counts in its cheapest variant with a price. Basic Energy
  is part of the price of a deck, but not of the missing cards.
- A variant has the price of its plain version. When it exists only as special foils or stamped cards, it has
  the price of the cheapest one. When the plain version has no price, the variant is unknown, even if a
  special foil has one. Oversized cards are left out.
- An unknown price is never counted as zero. A total says how many copies have no price, and names the cards
  when the pointer rests on it. When no copy has a price, the total is "Unknown".
- Prices are stored in whole cents. The date is that of the source's figure, and a total shows the oldest and
  newest date when they differ.
- One request per card, six at a time, took 70 to 85 seconds. Prices less than 12 hours old are not
  downloaded again, because the source has new figures about once a day.
- Prices are saved in steps of 50 cards. A download that stops, fails or is cut off by closing the app keeps
  what it has, and the next one continues with the rest. It gives up after 10 connection or server failures
  in a row. A card that the source does not have, or sends in an unexpected form, is only counted as failed.
- Without a connection, the saved prices stay. When the source no longer has a price, the last known one stays
  with its own date.
- The deck price has a fixed height above the cards, so that nothing moves under the pointer.
- The rules are in `src/core/prices.ts`. Not included: the value of the collection, prices in the card grid,
  and price history.

### Phase 8: Polish and sharing (1 to 2 sessions)

- Windows installer, icon, first-run download screen, backup and restore of your data.
- Share a deck as a file or image, or print it as a tournament deck list.
- Update format rules from the project's repository, so friends do not edit them by hand.

**Done when:** it installs and runs on a PC with no developer tools.

The installer contains no card data or images; each person's app downloads its own. Without a paid
signing certificate, Windows will show an "unknown publisher" warning. Before sharing beyond
friends, review the data sources' terms and Pokémon's rules for fan projects.

### Phase 9: One tile per card (1 session)

**What the owner asked for (2026-12-23):** when looking for new cards to play, the same card should not appear
several times because of its rarities. A button shows each card once, and opening it shows its rarities.

The stored data has 5,144 printings of about 3,250 different cards. The Pokémon ex of Twilight Masquerade are 37
printings of 14 cards.

*Which printings belong together*

- "The same card" is the comparison of section 5 (`sameCardKey`, already in `Prepared.sameCard` of
  `src/main/cards/browse.ts`). Different Pokémon that share a name stay apart.
- Every filter works on printings first, and the matching ones are then grouped. So the filter "Ultra Rare"
  still finds a card, and shows its Ultra Rare printing.
- "Owned" and "Not owned" are the exception: with grouping they look at the whole card. Otherwise a card would be
  "Not owned" because one of its rarities is. A refused printing counts only for itself, as in phase 7.
- A group takes the place of its first legal printing in the sorted results, or of its first printing when none is
  legal. It is shown as the most ordinary of those matching printings: see `rarityRank` in
  `src/core/cards/rarity.ts`. Otherwise 36 cards, such as Energy Switch, would be shown and added to the deck as
  an Ultra Rare or the like, because the newest set has no ordinary version of them.
- The owner decided (2026-12-23): with "Newest first", a reprint of an old card appears among the newest cards.
  The tile names the set of the printing shown, which can be an older one.
- Grouping must be a separate step, not part of every search: `listPrintings` uses `search` for deck import and
  must keep getting every printing.

*The card browser*

- A checkbox "One per card" in the toolbar, beside "Count my cards". It is off at first and remembered in
  `settings`. It is not part of the filters: "Clear", and choosing a Pokémon or a set, must not reset it.
- The count says "14 cards (37 printings)". A tile with more printings says how many, for example
  "3 printings". It counts all stored printings, because opening the card shows them all.
- With an open deck, + adds the printing shown, and the number of copies is that of all printings of the card.
  Otherwise a card would look absent while the deck holds another printing.
- While "Count my cards" is on, every printing is shown, because each is counted apart. The checkbox is then
  dimmed and says why.

*The card page*

- "Other printings" becomes "Printings", directly below the card's details and above the evolution line. It
  includes the open one, marked, and shows the rarity, set and number of each. `CardListItem` has no rarity yet.
- Choosing a printing there replaces the open one, so Back returns to the grid in one step and not through every
  rarity. Other cards on the page still open as a new step.

**Done when:**
- With the filters of the owner's screenshot (Twilight Masquerade, Pokémon ex), the grid shows 14 cards, not 37,
  and each opens a page with all its rarities.
- Tests cover grouping with a rarity filter, both owned filters, a reprint in another set, two different Pokémon
  with one name, and a group whose first printing is not legal.
- Results still appear within about 100 ms.

Decided while building:

- Grouping is an action of its own, `searchGroups`, beside `searchCards`. Grouping all 5,144 printings into 3,247
  cards takes about 20 ms in the main process. `npm run test:live` checks this, and the 14 cards above.
- "Printings" is left out for a card with only one. The rarity is then with the other facts of the card.
- Turning "Count my cards" on or off starts at the top of the results when "One per card" is on, because the list
  changes.

### Phase 10: Deck as the main view (2 sessions)

**What the owner asked for (2026-12-23):** an open deck should be able to fill the screen, not only a narrow
panel. Adding and removing cards should work both ways: all cards large with the deck at the side, or the deck
large with all cards, search and filters at the side.

*Three layouts, one control*

| Layout | Main area | Side, on the right | For |
|---|---|---|---|
| Cards | Card browser, as today | Deck panel, as today | Looking for cards |
| Deck | The deck, large | Card browser, narrow | Tuning a deck |
| Deck only | The deck, over the full width | Nothing | Looking at the whole deck |

```
 Cards                         Deck                          Deck only
+-------+------------+------+  +------------------+--------+  +---------------------------+
|Filters| all cards  | deck |  | deck, large      | search |  | deck, large               |
|       |            | list |  | pictures by kind | cards  |  | pictures by kind          |
+-------+------------+------+  +------------------+--------+  +---------------------------+
```

- One control with the three names stays in the same place at the top right of the workspace, in every layout. It
  is shown only while a deck is open. The chosen layout is remembered in `settings`.
- The main area is always left and the side always right, so "large" and "left" mean the same thing.
- Opening a deck from the Decks screen uses the remembered layout, and "Deck" the first time. Closing the deck
  leaves the card browser alone, as today.
- **A card page always takes the place of the card list**, wherever that list is. In "Deck only" the side opens
  for the card page, and closes again with Back. So the deck never disappears because a card was clicked.

*The deck when it is large (session A)*

- Pictures are the default, grouped by kind, with the count on the card and −, + and ⇄ always visible, not only
  under the pointer. The list view stays available and uses several columns.
- One bar above the cards has the name, the number of cards, the check ("Ready" or the number of problems), the
  price, Undo and Close. It has a fixed height, because nothing may move under the pointer.
- Missing, Versions, Export, the list of problems and the choice of another printing open in a column beside the
  cards. In the narrow panel they still replace the cards.
- The rules of phase 3 stay: a card reduced to 0 stays listed until the pointer and focus leave, Ctrl+Z undoes,
  and a picture never changes place when its count changes.

*The card browser when it is narrow (session B)*

- About 26rem wide, with two cards beside each other. The search field, "One per card" and the sort order stay
  visible.
- The filters open over the card list with a button "Filters (2)", which shows how many are used. They close with
  the same button or Escape, which then must not also close the card page.
- + and dragging add a card, as today. Dragging a card out of the deck onto the card list removes one copy.
- The card page uses one column there.

*For the code*

- `App.tsx` has the browser, card page and `DeckPanel` side by side in `.workspace`. Changing the layout must not
  create them again: search, filters, scroll position, open card and the deck's undo must survive. Children with
  fixed keys can change order and keep their state, but moving one in the page can lose its scroll position, so
  restore that. Changing only the order in CSS would leave the Tab key going in the wrong order.
- `CardGrid` already follows its width. `CardPage` and `CardFilters` need a narrow form that depends on their own
  width (container queries), not on that of the window.
- The smallest window is 900 × 600, and every layout must work there.

**Done when:**
- A deck can be built from empty to 60 cards in "Cards" and in "Deck", by click and by dragging, and by keyboard.
- Changing the layout keeps the search, the scroll position and the open card.
- End-to-end tests cover the three layouts, the card page in each, and the smallest window.

Decided in session A:

- The owner decided: small groups of cards share a row; a detail replaces the deck's cards when there is no room
  beside them; and choosing a Pokémon or a set in "Deck only" switches to "Deck".
- The layout control is a thin row above the workspace. The layout is one setting, `deckLayout`, for all decks.
- The bar of the large deck shows all three price lines, so that a total never hides that a price is unknown. It is
  two or three rows high, depending on its width, but never changes because of the deck.
- The check is a button, "Ready" or "3 problems", that opens the details. It adds "rotation" when a coming rule
  change takes cards.
- The large deck and the narrow panel each remember their own view, pictures or list, while the deck is open.
- The number of copies is in the lower corner of the picture, where it hides neither the name nor the HP.
- Pictures are 9.25rem wide, so five fit beside each other in a window of the usual size. They are smaller in a low
  window, so that a whole card with its buttons is visible at 900 × 600.
- The owner decided: a card reduced to 0 is faded and labelled "Removed" until it disappears, in every view.
- When the last copy of a card is removed while its printings are shown, they stay until the pointer leaves the
  deck, because closing them would move the cards.
- The card grid scrolls back to its own position. The card page and the deck return to the same part of their height.

Decided in session B:

- "Attacks and text too" and "Count my cards" are at the top of the open filters, because the narrow toolbar has no
  room for them. While the first is on, the empty search field says "Search cards and their text".
- The number of cards stays visible above the open filters, and has a line of its own, so that nothing moves when it
  changes.
- Escape closes one thing at a time: what is open in the deck when the focus is there, then the card page, then the
  filters. In the search field it closes open filters and keeps the text.
- Changing the layout, or choosing a Pokémon or a set on another screen, closes the filters, so that they never cover
  the cards the user asked for.
- Dragging a card out of the deck removes a copy in "Cards" too. It works on the whole card browser, also on open
  filters, but not on a card page. A card dragged from the deck and dropped on the deck changes nothing.
- A card without card data cannot be dragged, only removed with −.
- In a narrow card page, the evolution line goes from top to bottom.

### Phase 11: Board and damage (4 sessions)

**What the owner asked for (2026-12-23):** the Damage screen is not very useful. Instead, choose two decks and set
up a board: both Active Pokémon, Benches, the Stadium, discard piles, attached Energy, damage counters, Special
Conditions, and the Abilities and Stadiums that affect them, such as Meganium. The app shows how much each attack of
the Active Pokémon does to the other one on that board. Boards can be saved.

This replaces the Damage screen. It is a calculator for a situation, **not a game**: the user sets up any board, and
the app does not enforce turns, play effects or shuffle decks. Full games stay a future idea.

**The changed decision.** Phase 6 did not code card effects, "because one that is missed would give a wrong number
unnoticed". That risk stays. The answer is now to recognise effects by their wording, and to **name every text that
was not recognised beside the result**:

- Every text in play that could matter is in one of three groups: *counted*, *does not change damage*, or *not
  counted*. A text that no rule recognises completely is always "not counted".
- With a text that is not counted, the number is marked as incomplete, with the text and a field to enter its effect
  by hand. It is never shown as a finished answer.

*What the card data shows.* Counted on 2026-12-23 over the H, I and J cards; the same text on another Pokémon counts
again. "May matter" is a rough search for words such as "damage", "HP" and "Weakness", so it is an upper limit.

| Texts | Number | Meaning |
|---|---|---|
| Attacks | 2,832 | |
| – plain number, no text | 997 | Work at once |
| – plain number with text | 849 | The number is right unless the text changes it, for example by ignoring Weakness |
| – `+`, `×` or `-` | 496 | The text must be worked out. About 130 flip coins, 64 count Energy, 59 mention damage counters |
| – no damage | 490 | Some place damage counters |
| Abilities | 320 | 126 may matter |
| Stadiums | 34 | 16 may matter |
| Tools | 37 | 25 may matter |
| Special Energy | 17 | All, at least for the Energy they provide |
| Items and Supporters | 170 | 6 change the damage of attacks |

The wording is regular: "do 30 more damage to your opponent's Active Pokémon (before applying Weakness and
Resistance)" appears on Abilities, Tools, a Stadium and Supporters. So rules follow sentence patterns, not card
names, and also work for new sets.

*The board*

```
+--------------------------------------------------+---------------------------+
| Opponent: [deck]     Prizes 6   Hand 7   Discard | Attacks of your Active    |
|     [Bench] [Bench] [Bench] [Bench] [Bench]      |  Myriad Leaf Shower  210  |
|                    [ACTIVE]                      |   30 + 30 × 6 Energy      |
|  Stadium: [card]                      [turn: you]|   Knocks Out (210 HP)     |
|                    [ACTIVE]                      |  ! 1 text not counted     |
|     [Bench] [Bench] [Bench] [Bench] [Bench]      |---------------------------|
| You: [deck]          Prizes 6   Hand 7   Discard | Attacks of the opponent   |
+--------------------------------------------------+---------------------------+
```

- Each side takes one of the user's decks, an opposing deck with a card list, or no deck. Both sides can use the
  same deck.
- Choosing a place offers the cards of that deck that fit there, with a search for any other card below them. More
  copies than the deck has are allowed, with a note.
- Clicking a Pokémon opens its details: evolve, attach or remove Energy and Tools, damage counters, Special
  Conditions, move to the Active Spot, remove. Common steps need no menu: + and − for damage, dragging a Pokémon
  to swap it with the Active one, and dragging Energy from the side's card list onto a Pokémon.
- Energy, Tool, damage and conditions are visible on the Pokémon without opening it.
- The board keeps to the rules that describe a state: one Active Pokémon, a Bench of 5 unless the user raises it,
  conditions only on the Active Pokémon, removed when it evolves or moves to the Bench, and the conditions that
  replace each other (GAME_RULES.md section 8). Any stage can be placed directly.
- Each side also has numbers and lists that texts count: Prizes left, cards in hand, the discard pile, and the
  Trainers played this turn, such as Black Belt's Training.
- "Turn" says whose turn it is, because some effects count only then. Undo takes back the last change.

*The result*

- All attacks of both Active Pokémon are shown at once and change with the board. Each has the damage, the HP
  left, whether it Knocks Out, and the hits needed.
- Opening an attack shows every step of the damage order, with the card behind each change: "+30 Postwick".
- Coin flips show the lowest and the highest damage, and a field for the number of heads. A fact the board does
  not hold is asked at the attack, for example "Was one of your Pokémon Knocked Out last turn?".
- An attack is calculated even if it cannot be used now, with the reason beside it: not enough Energy, Asleep,
  Paralyzed, or the first turn. Confused shows a reminder to flip.
- The target is the opposing Active Pokémon, and can be changed to a Benched one, without Weakness and Resistance.
- "Apply" puts the damage on the target and changes nothing else. The user does what else the text says.

*For the code*

- `src/core/board/`: the state and its changes, as pure functions that return a new state, like
  `src/core/practice.ts`. The effect rules are in their own files there.
- Damage goes through `calculateDamage` in `src/core/damage.ts`, which gets a list of named changes instead of one
  sum, and a step for "prevent all damage". No second version of the damage order.
- One attack is worked out in this order: which Abilities work (Team Rocket's Watchtower and Flutter Mane remove
  some), HP, Weakness and types, the Energy provided, the base damage, then the damage order of GAME_RULES.md
  section 7. Two effects that remove each other are reported, not guessed.
- Count the Energy provided, not the cards. Meganium's Wild Growth doubles Basic Grass Energy, and a second
  Meganium changes nothing. Its text and the ruling in phase 6 are the test case.
- A rule must recognise a whole text. The sentences it leaves over are "not counted", unless they are on a list of
  sentences that never change damage.
- The board needs the full `Card` of up to about 50 cards: add one request for a list of ids.
- `boards` in `user.db`: name, dates, and the state as JSON with a version number, checked with Zod. It holds a
  copy of both card lists with names, so a board stays readable when a deck changes or is deleted, or a card
  leaves the card data.

*Sessions*

| Session | Result |
|---|---|
| A. Board | The screen, both decks, all places and markers, undo. All attacks with printed damage, Weakness and Resistance. Every other text is listed as not counted, with a field to enter its effect |
| B. Saved boards | Save, save as new, open, rename, copy and delete. Dragging, "Apply", swapping the two sides, and filling both decks from a matchup |
| C. Cards in play | Abilities, Tools, Stadiums, Special Energy and Trainers played this turn: more or less damage, HP, Weakness, prevented damage, removed Abilities, Energy provided, attack costs |
| D. Attack texts | Attacks that count Energy, damage counters, Pokémon, Prizes, cards in hand or the discard pile; coin flips; conditions such as "if a Stadium is in play"; ignoring Weakness or effects; placed damage counters. Then the old Damage screen is removed |

- The old Damage screen stayed until session D, which removed it.
- A board is saved only with the Save button, unlike a deck: it is a snapshot, and trying something out must not
  change it. Opening another board asks first when there are unsaved changes.
- Sessions C and D start by listing the real texts from the card data, grouped by wording, and take the most common
  first. `npm run test:live` then reports how many texts are recognised, and names the ones that are not, so that a
  new set shows what is missing. Add that step to "Checking a new set" in CARD_DATA.md.

**Done when:**
- The owner can set up a real position from two decks, read the damage of all attacks, save it and open it again.
- Tests with real card texts cover Teal Mask Ogerpon ex with and without Meganium, one or two Meganium, Postwick,
  Full Metal Lab, Gravity Mountain, Lillie's Clefairy ex, Maximum Belt, Team Rocket's Watchtower, and a coin flip.
- No board shows a finished number while a text in play is neither recognised nor entered by hand. A test checks this
  for every stored card.

Decided in session A:

- Board is a screen of its own, beside Damage. The state is in `src/core/board/state.ts`, Undo in `history.ts`, the
  list of texts in `texts.ts` and the results in `attacks.ts`. The state holds only what JSON can hold, and every card
  in it has its name, set and number, for session B.
- The Active Spot is beside the Bench instead of above it, so that both sides fit in a window. The details of a Pokémon
  open at the right, above the results. Both columns scroll apart.
- The texts are listed once per Active Pokémon, not with each attack, because they are the same for all its attacks. Each
  gets a choice of what it does: nothing, damage before Weakness or after Resistance, HP or Weakness of the target, or
  preventing all damage. "Never changes damage" counts for that text on the whole board.
- What is entered counts for one attacker, one target and one number of copies. With another one, the text is not
  counted again, so that an old amount is never used unnoticed. An amount does not follow other changes of the board,
  such as another Energy, and the screen says so.
- For the text of an attack, the user enters the base damage, damage counters on the target and what the attack ignores,
  and then ticks that this is all. Until then the number has a question mark. These entries do not follow the board
  either, so a note stays beside the number.
- An attack without text only hits the Active Pokémon, so it shows no damage for a Benched target. With text, a warning
  says that the printed damage may be only for the Active Pokémon.
- Already counted without an entry: no damage to a Tera Pokémon on the Bench, and the text of an Antique Fossil, which
  only makes it a Pokémon. Snorlax Doll and Fossils can be placed as Pokémon.
- An attack that a Tool gives, such as Core Memory, is listed with those of the Pokémon.
- The warning about Energy compares only Basic Energy with the printed cost, and says so when there is Special Energy.
  The turn is only a marker. A warning for the first turn, and costs that cards change, are for session C.
- A board keeps a copy of each card list. When the deck changes, a button offers the new list. Changing or removing a
  deck leaves the cards on the board.
- Several Tools on one Pokémon are allowed, with a note, because of cards such as Rotom ex.
- Moving with a button is there. Dragging came in session B.

Decided in session B:

- The name of the open board is above the board, with "Not saved" when it differs from what was saved. Undoing back to
  the saved position counts as saved.
- "Save" asks for a name the first time, and offers "[deck] against [deck]" when both sides have one. "Save as new" is
  there once a board is saved. The other actions are in a list at the right, under "Saved boards".
- "New board" now asks too when there are unsaved changes, because it closes the saved board. Otherwise the next "Save"
  would replace that board with an empty one. Undo does not go back past "New board" or opening another board.
- Deleting the open board leaves its cards on the screen, as a board that was never saved.
- Closing the app does not ask, so changes that are not saved are lost then.
- A board knows its deck by the id and the creation date, because a new deck can get the id of a deleted one.
- The state is checked with Zod in `src/main/boards.ts`, when saving and when opening. A damaged board, or one from a
  newer version of the app, is refused with a message, and the others still open. **When a later session changes
  `Board` in `state.ts`, it must increase `BOARD_VERSION` there and convert older boards.**
- Dragging works in both directions between the Active Spot and the Bench, and to an empty place. A Pokémon cannot be
  dragged to the other side, and the order of the Bench cannot be changed.
- Each side has an "Energy" button, which opens the Energy of its deck to drag onto its Pokémon. A click attaches it to
  the Active Pokémon. The list in the details of a Pokémon can be dragged from too.
- "Apply" is at every attack with a known damage above 0, also when a text is not counted, because the warning is
  beside it. It includes the damage counters that the user entered. A Pokémon without HP left stays in play. A double
  click applies the damage once.
- Swapping the sides also swaps the turn and the chosen targets. What was entered for texts and attacks moves along, so
  its keys in `attacks.ts` must start with the side.
- A matchup is put on the board with a button on its own page, once both decks have cards. It chooses both decks and
  leaves the rest of the board as it is, as one step for Undo.

Decided in session C:

- The texts are read in `src/core/board/effects.ts`, sentence by sentence, with rules that follow the wording. The
  Pokémon with what the cards make of them (Abilities that work, types, Energy, HP) are in `view.ts`. Of the 531
  different texts of H, I and J cards in play, 526 are recognised.
- The five others: Kieran (which of its two effects was chosen), Feraligatr (whether its Ability was used), Acerola's
  Mischief (which Pokémon was chosen), and the two that prevent the effects of Abilities (Mega Clefable ex; Shuppet and
  others). The user enters what they do.
- A sentence never changes damage when it is on a list, or when it only says what a player does and has no word such as
  "damage", "HP", "attack" or "Ability". Anything else is not counted. When a text has a part that is not recognised, the
  rest of it still counts, and the user enters only that part.
- What a recognised text does cannot be changed by hand, and older entries for it are ignored. The base damage of the
  attack can still be entered.
- "Other texts in play" has three groups: those to enter, those counted with what each does now, and those that never
  change damage.
- "During this turn" on a played Trainer counts only in the turn of that player, so the "Turn" marker matters. "During your
  opponent's next turn" always counts against the opponent's attacks.
- A coin that prevents damage or a Knock Out is a reminder at the attack. The number is that of tails.
- "It is not Knocked Out, and its remaining HP becomes 10" counts, with full HP only. Damage counters placed by the
  attack still Knock it Out. "Apply" leaves the 10 HP too. *Assumed, not confirmed: it also works against an attack
  that ignores effects.*
- A text that prevents effects of attacks also prevents the damage counters that the user entered for the attack.
- Costs show with what cards change. Special Energy counts for them, and the warning looks for the best way to pay.
- "First turn of the game" is a new marker on the board, so saved boards have version 2. Older ones still open.
- Mew ex lists the attacks of its Bench. Relicanth only shows a note, because the board does not know the earlier stages.
- The HP on a Pokémon on the board includes what the cards in play change, but not what the user entered.
- Two Abilities that remove each other give no damage. No H, I or J cards do this; Klefki (G) and Flutter Mane do.

Decided in session D:

- The texts of attacks are read in `src/core/board/attackTexts.ts`, in the same way as those of the cards in play. Of the
  942 different texts of H, I and J cards, 935 are recognised.
- The seven others use the attack or effect of a card that the board does not know (Slowking, Ninetales, Mr. Mime, Team
  Rocket's Persian ex), use another attack only under a condition (Thievul, Ethan's Sudowoodo), or Knock Out the
  Pokémon with the least HP (Inteleon). The user enters what they do, as before.
- What the board does not hold is asked at the attack, above "Text and steps": heads, cards discarded or revealed, damage
  counters moved, what happened last turn, and choices such as "You may do 120 more damage". Until every question that
  matters is answered, the attack shows the lowest and the highest damage, such as "30–120", and has no "Apply".
- Coins flipped until tails have no highest damage, so the result says "10 or more".
- The answers are saved with the board, which has version 3 now. Older boards still open. Like the other entries, they
  count for one attacker and one target.
- For a recognised text, only the base damage can still be entered. Older entries of damage counters, or of what the
  attack ignores, do not count.
- An attack that Knocks Out by its text shows "KO". One that brings the target down to an amount of HP, such as "until
  its remaining HP is 50", counts the damage counters for that.
- An attack that changes the board before its damage is calculated on the changed board: without the discarded Tools, or
  with the chosen Benched Pokémon as the Active one. The board on the screen stays as it is.
- An attack that uses another one, such as Night Joker, lists the attacks it can use, for its own cost. Copies of a
  Pokémon are listed once.
- The hits to Knock Out of an attack that mentions damage counters are counted one by one, because each hit can change the
  next. The answers stay the same for every hit. Other attacks do the same damage every time.
- **What an attack of the last turn still does is not in the number.** An example is "During your next turn, attacks used
  by this Pokémon do 100 more damage". The board does not know which attack was used, so a note says so and the user can
  enter the effect under "Attacks of the last turn". The number has no question mark without it. Only the
  attacks of the two Pokémon in the calculation are looked at.
- "Special Energy attached" counts cards, because the text means the card. "Basic Energy attached" counts the Energy
  provided, like other Energy. *Assumed, not confirmed by a ruling.*
- An attack that counts the Retreat Cost of the target asks for it when a card in play may change it.
- The live test checks every stored attack: a text that is not recognised always marks the number, and a sentence that
  the reader calls harmless must not have wording that changes damage.

### Phase 12: Custom rules (1 session)

Asked for by the owner on 2026-12-23, for a local tournament that bans the strongest cards of Standard.

- The Custom rules screen keeps any number of rule sets. Each one is Standard with a banlist on top. One of them, or
  Standard, is in use, and every screen follows it. The header then has a menu to switch.
- "Show legal cards" uses the rules and opens the card list with only the legal cards.
- The banlist is the text that the organisers wrote, one card per line. It is saved as it is and read again after each
  card update, so new printings of a banned card are banned too.
- A name bans every card with exactly that name. "Latias" does not ban Latias ex. The screen points out an "ex" that is
  still allowed, and offers to ban it.
- An Ability or attack in brackets bans only the cards that have it, as in "Banette (Hide 'n' Sneak)". When a name bans
  several different cards, the screen offers this for each of them that has a move of its own among the playable ones.
- A name that is not found bans nothing. The app suggests names with an owner, such as Marnie's Grimmsnarl ex, and names
  with a typing error. It never bans a suggestion by itself.
- Bans of a rule set do not change which printings count as owned, or are offered as missing cards.
- The Rotation screen shows the official rules without the rule set. Its preview of decks does take the bans into account.
- Only bans can be entered. Other marks, extra allowed cards and other limits on copies are not possible yet.

### Choices to confirm for phases 9 to 11

A session uses the choice below unless the owner decides otherwise before it starts.

| Phase | Question | Choice for now |
|---|---|---|
| 9 | Is "One per card" on or off the first time? | Off, then as it was left |
| 10 | Which layout does a deck open in the first time? | "Deck", then the last one used |
| 11 | May the board hold positions that the rules do not allow, such as a Stage 2 without its earlier stages? | Yes, it is for trying things out |
| 11 | Is damage to the opposing Active Pokémon enough, with one Benched target at a time? | Yes. Attacks that hit several Pokémon show their text |

## 7. Future ideas

| Idea | What today's design leaves open |
|---|---|
| Expanded format | Formats are data; needs older sets, the ban list by printing, and Radiant, Prism Star and V-UNION rules |
| Other languages | TCGdex serves them under the same card ids; needs a translations table |
| Full games | `core` is reusable, but every card effect needs its own code; a separate, much larger project |
| Tournament deck lists | Would build on phase 4 |

## 8. Risks

| Risk | Answer |
|---|---|
| TCGdex changes or closes | Only one module talks to it; existing data keeps working offline |
| New cards arrive late or with errors | Corrections file and update checks |
| New card types or marks appear | Unknown values are reported, not guessed |
| Rule changes | GAME_RULES.md was checked against the February 2026 rulebook on 2026-12-22. Check again when a new edition appears |

## 9. Working across sessions

1. Start a new session with: *"Read docs/IMPLEMENTATION_PLAN.md and do phase N"*, adding the
   session letter where there is one. For example: *"Read docs/IMPLEMENTATION_PLAN.md and do phase 11, session A"*.
2. The session builds only that part, runs the tests and shows you the result.
3. It updates the status table and records any changed decision here.
4. You try it, then decide on corrections before the next phase.
