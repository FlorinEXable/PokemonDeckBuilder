# Pokemon Deck Builder

Windows desktop app for browsing Pokémon TCG cards, building decks and planning strategy.
The owner directs and tests; Claude writes all the code.

- `docs/IMPLEMENTATION_PLAN.md`: design, phases and status. Read it before starting a phase. Do only
  the requested phase or session, then update the status table and any decision that changed.
- `docs/GAME_RULES.md`: the rules the app must follow.
- `docs/CARD_DATA.md`: known card data errors and how to find new ones. Read it before changing the
  card download, adding a set or fixing a wrong card, and add any new kind of problem to it.
- `docs/DEPENDENCIES.md`: how to check and update packages. At the start of a session, read its "Last
  check" date; if it is over a month old, remind the owner in one line. Update only when asked.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Run the app with hot reload |
| `npm run typecheck`, `npm run lint`, `npm test` | Checks and unit tests; independent, so run them in parallel |
| `npm run test:live` | Download the real cards into a temporary database and check them. Needs internet |
| `npm run build` | Build into `out/` |
| `npm run test:e2e` | Test the real app. Uses `out/`, so **build first** |
| `npm run package:dir` | Packaged app in `release/win-unpacked`. Also needs a build first |
| `npm run package` | Build and create the Windows installer |
| `npm run format` | Format the code |

To run the end-to-end tests on the packaged app, set `DECK_BUILDER_EXE` to the full path of its exe.
They are independent, so `npx playwright test --fully-parallel --workers=4` is faster than `npm run test:e2e`.
Their windows open out of sight and never take the focus, so that the owner can keep using the PC. Keep it so.
Set `DECK_BUILDER_SHOW=1` only when the owner wants to watch.

If `node_modules/electron/dist` is missing after `npm install`, run `node node_modules/electron/install.js`.

## Architecture rules

- `src/core`: pure game rules. No Electron, Node or database imports.
- `src/main`: Electron main process. Only `src/main/db` may import `node:sqlite`.
- `src/preload`: exposes the typed API from `src/shared/api.ts`. The interface has no other access.
- `src/renderer`: React interface.
- ESLint enforces these import limits.
- To add an action: declare it in `src/shared/api.ts`, expose it in the preload, and handle it in
  `src/main/ipc.ts`, checking its arguments with Zod.
- Everything is a dev dependency because the build bundles it. A package that cannot be bundled
  must go in `dependencies`.

## Data rules

- `cards.db` holds downloaded data and can be rebuilt. `user.db` holds the user's own data; card
  updates must never write to it.
- Prices are in `cards.db` too, but a card update keeps them. An unknown price is never shown or added up as
  zero.
- Change database structure only by appending to `src/main/db/migrations.ts`. `user.db` is backed up
  automatically before an upgrade.
- Development uses a separate `(dev)` data folder. Tests set `DECK_BUILDER_DATA` to a temporary one.
- `data/card-sources.json` maps set ids between the two card sources; add each new set there.
  `data/corrections.json` overrides both sources: read the value from the printed card and say so in
  `reason`.
- `data/formats.json` holds the legal marks by date, bans and other format rules. Rotation is a change
  there, not in code. The user's own changes are in `format_overrides` in `user.db`; get the rules
  through `src/main/formatRules.ts`, which joins both, and adds the banlist of the tournament rules in
  use (`rule_sets` in `user.db`).
- Do not commit or bundle downloaded card data or images, apart from small test samples.

## Environment

- Windows, with an old Git Bash (Git 2.21) that fails on long commands. Prefer PowerShell.
- A terminal opened before Node.js was installed needs `C:\Program Files\nodejs` added to its PATH.
