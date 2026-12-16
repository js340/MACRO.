# Macros: notes for Claude

A personal food, calorie and weight tracker that replaces MacroFactor. One user, on an iPhone, opened from a home screen icon. Workouts are tracked elsewhere and are out of scope.

## Commands
- `npm install`, `npm run dev`
- `npm test`: trend, calorie and import maths (needs a Node version that supports `--experimental-strip-types`; built with Node 22)
- `npm run build`: type check, then build to `dist/`

There are no browser tests in the repo yet. Screens were checked with a Playwright script that depended on local files, so rebuild that with made-up data before any big UI change.

## Stack
React, TypeScript, Vite, Dexie (IndexedDB), Recharts, vite-plugin-pwa. No server and no login. Hosted on Cloudflare Pages by uploading `dist/` to the same project.

## Rules that matter
- **Never change the web address or the database name (`macro-tracker`).** The phone ties all data to them.
- **Never lose data.** A change to the tables needs a new Dexie `version()` with an upgrade. New optional fields don't. Old backups must still import.
- Keep it free: no paid services.
- Keep the user's MacroFactor export, backups and any personal details out of the repo.

## How things work
- **Weight trend** (`src/lib/trend.ts`): weighted straight-line fit around each day, with steep slopes damped until there's enough data.
- **Calorie target** (`src/lib/energy.ts`, `check.ts`): burn = average eaten minus weight change x 7700 kcal/kg. Checked weekly, needs 10 logged days and 5 weigh-ins, moves at most 200 kcal per check, and never auto-sets below 1,500. Partly logged days are ignored.
- **Barcodes** (`src/lib/scanner.ts`): iPhone Safari has no built-in reader, so this uses `barcode-detector`, bundled in `src/reader-wasm.ts`. It alternates plain and sharpened frames and needs two matching reads.
- **Food lookup** (`src/lib/off.ts`): foods saved on the phone first, then Open Food Facts. Brand search tries UK products first.
- **Basic foods** (`src/foods.json`): generated from `scripts/basics.txt`; don't edit the JSON by hand. Carbs exclude fibre, like UK labels. Keep the credits in Settings, the licences require them.
- **Missing nutrients** are `null`, never 0, and the app says when a total is incomplete.
- **Import** (`src/lib/importer.ts`, `macrofactor.ts`): MacroFactor `.xlsx` or an app backup. Importing twice must not create duplicates. MacroFactor lists recipes as weighing 100 g, which is wrong, so the recipe sheet wins.
- **Layout**: the page scrolls inside `.pane` and the tab bar sits below it, so the bar can't move. Don't go back to a fixed tab bar.

## Not yet confirmed on a real iPhone
- The tab bar staying put
- Brand search by name
- Saving a backup through the share sheet

## Preferences
- Keep replies short and to the point, and don't overengineer.
- Say what you're going to do before doing it.
- Working features first, looks second. Dark theme is the default.

## Ideas for later
- Import individual foods from MacroFactor's Granular Export, if it includes the food log
- More visual polish
