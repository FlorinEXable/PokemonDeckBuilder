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
| 8. Polish and sharing | An installer you can give to friends | Not started |

Phases 0 to 3 give a usable deck builder. Phases 4 to 7 can be reordered, except that the
"missing cards" export in phase 7 reuses phase 4.

## 1. Decisions

| Topic | Decision |
|---|---|
| Format | Standard first; the model allows Expanded later |
| Strategy | Odds, test hands, matchups, damage and notes. Full games are a future idea |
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
- `opponents`, `opponent_cards`: opposing decks, with an optional card list in the same columns
- `matchups`: the plan and notes of one deck against one opposing deck
- `games`: deck, opposing deck, date, result, who went first if entered, and a note
- `collection`: owned copies per card id and variant, with the same card columns as `deck_cards`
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
- "Other printings" uses the same comparison as the reprint rule in section 5. Different Pokémon with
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
   session letter where there is one.
2. The session builds only that part, runs the tests and shows you the result.
3. It updates the status table and records any changed decision here.
4. You try it, then decide on corrections before the next phase.
