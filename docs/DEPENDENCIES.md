# Dependency check

Do this about **once a month**, and before giving anyone a new installer.

**Last check: 2026-12-22**

You can do it yourself with the steps below, or tell Claude: "do the dependency check".

## 1. Look (changes nothing)

| Command | Shows |
|---|---|
| `npm audit` | Known vulnerabilities |
| `npm outdated` | Packages with newer versions |

How urgent a vulnerability is depends on the package:

- **`electron`, `react`, `react-dom`, `scheduler`, `zod`:** these are inside the app people run. Fix
  them soon.
- **Everything else:** only used on this computer to build and test. Usually less urgent, but a
  malicious package or one that attacks during install is always urgent.

## 2. Update

1. Commit your work first, so the update can be undone.
2. Run `npm update`. It installs only the updates `package.json` allows, normally without big version
   jumps.
3. For a new major version (the first number changes, such as Electron 45 to 46), update one package
   at a time and read its release notes. Electron supports only its newest few major versions with
   security fixes, so do not fall far behind.

**Never run `npm audit fix --force`** without checking what it will do. It can install breaking
changes and even older versions.

## 3. Test

1. `npm run typecheck`, `npm run lint` and `npm test`
2. `npm run build`, then `npm run test:e2e`
3. `npm run package:dir`, then open the app in `release/win-unpacked` and try it

If all is well, commit `package.json` and `package-lock.json`, then update the date and the notes in
this file.

## Held back on purpose

| Package | Stay on | Until |
|---|---|---|
| `typescript` | 6.0 | `typescript-eslint` supports 7. Version 8.77.0 needs TypeScript below 6.1 |
| `@types/node` | 24 | The minimum Node.js version in `package.json` (`engines`) goes up |

## Known warnings

| Found | Warning | Decision |
|---|---|---|
| 2026-12-22 | 10 from `npm audit` (5 high, 5 moderate), in `tar`, `plist`, `minimatch` and `semver` | All come from `electron-builder`, which is not inside the app. Wait for a newer `electron-builder`; `--force` would downgrade it |
