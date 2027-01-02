# Macros: notes for Claude

A personal food, calorie and weight tracker that replaces MacroFactor. One user, on an iPhone, opened from a home screen icon. Workouts are tracked elsewhere and are out of scope.

## Commands
- `npm install`, `npm run dev`
- `npm test`: trend, calorie and import maths (needs a Node version that supports `--experimental-strip-types`; built with Node 22)
- `npm run build`: type check, then build to `dist/`

- `node scripts/screens.mjs [url] [folder]`: imports a made-up backup through the app and screenshots every main screen. Run `npx vite preview --port 4173` first. Run it before and after any big UI change.
- `node scripts/data-check.mjs [url]`: exports a backup from the app and imports it on a fresh phone, checks nothing is lost or doubled, and imports a made-up MacroFactor .xlsx twice. Run it after any change to backups, import or the tables.

## Stack
React, TypeScript, Vite, Dexie (IndexedDB), Recharts, vite-plugin-pwa. No server and no login. Hosted as the Cloudflare Worker `macro`, linked to this GitHub repo: every push to `main` builds and goes live (`wrangler.jsonc` runs `npm run build` and serves `dist/`). Its result shows as a "Workers Builds: macro" check on the commit. Builds of other branches only upload a test version and currently fail; that doesn't affect the live app.

## Rules that matter
- **Never change the web address or the database name (`macro-tracker`).** The phone ties all data to them.
- **Never lose data.** A change to the tables needs a new Dexie `version()` with an upgrade. New optional fields don't. Old backups must still import.
- Keep it free: no paid services.
- Keep the user's MacroFactor export, backups and any personal details out of the repo.

## How things work
- **Weight trend** (`src/lib/trend.ts`): weighted straight-line fit around each day (mostly the last 10 days), with steep slopes damped until there's enough data. The weekly change is a straight line through the last 4 weeks; the dashboard tile says "4 wks".
- **Calorie target** (`src/lib/energy.ts`, `check.ts`): burn = average eaten minus weight change x 7700 kcal/kg. Checked weekly, needs 10 logged days and 5 weigh-ins, moves at most 200 kcal per check, and never auto-sets below 1,500. Partly logged days are ignored. Days with nothing logged are untracked, not zero: only logged days are averaged, with no rules about gaps. A fasting day is an entry with `fast: true` and 0 kcal ("Mark as a fasting day" on an empty day), so it counts as a real zero; logging food that day removes it. Each check is saved in the `checkins` table (Dexie version 2) for the check-in report.
- **Burn chart** (`burnSeries`): the same measurement for each past day, with an 80% range. Its latest value is what the weekly check moves the target towards.
- **Goal by date** (`src/lib/goal.ts`): with `goalKg` and `goalDate`, each check re-works the weekly speed from the trend weight, capped at 1% of body weight a week for loss and 0.5% for gain. The speed in use is always `goal` and `rate` in settings.
- **Macros** (`src/lib/macros.ts`): protein is set; carbs and fat split the calories left by diet style.
- **Food log hours**: entries have an optional `hour`, set by the + that was tapped. Older entries go by when they were added; imported day totals have none. Hours come from `startHour`/`endHour` in settings. Food can be logged up to 60 days ahead; weigh-ins can't.
- **Quick add** entries have `quick: true` and `foodId: 'quick'`. **Recipes** are foods with `source: 'recipe'` that keep their `ingredients` and `servings`.
- **Barcodes** (`src/lib/scanner.ts`): iPhone Safari has no built-in reader, so this uses `barcode-detector`, bundled in `src/reader-wasm.ts`. It alternates plain and sharpened frames and needs two matching reads.
- **Food lookup** (`src/lib/off.ts`): foods saved on the phone first, then Open Food Facts. Brand search tries UK products first.
- **Basic foods** (`src/foods.json`): generated from `scripts/basics.txt`; don't edit the JSON by hand. Carbs exclude fibre, like UK labels. Keep the credits in Settings, the licences require them.
- **Missing nutrients** are `null`, never 0, and the app says when a total is incomplete.
- **Import** (`src/lib/importer.ts`, `macrofactor.ts`): MacroFactor `.xlsx` or an app backup. Importing twice must not create duplicates. MacroFactor lists recipes as weighing 100 g, which is wrong, so the recipe sheet wins.
- **Colours**: blue (`--accent`) for everything except macros: protein red (`--p`), carbs green (`--c`), fat yellow (`--f`). Greys for the rest; red (`--bad`) only for errors and Delete. No other colours, so nothing reads as a macro by mistake: warnings are blue, "kcal over" is plain text. There's no colour picker. Over-target bars keep their colour and get stripes.
- **Food log look**: based on the user's MacroFactor screenshot: big date, week strip with calorie rings (the picked day a lighter grey (`--pick`), days with anything logged dark grey, empty days an outline, calorie rings blue; swipe sideways to change week; a dot under today), one row of macro totals, then a timeline of "12:00" pills with + buttons. Tapping an hour's pill selects its foods.
- **Selecting foods**: tap a food's icon or press and hold the food; after that, taps add or remove foods. A bar at the bottom offers Copy to today (same hours), Copy to…, Move to… (a day, and the same hours or one hour) and Delete. "Select all" picks the whole day. Imported day totals can't be picked.
- **Units**: food is in g and drinks in ml. Basic drinks and oils are converted with a density in `basics.ts`; Open Food Facts products count as drinks from their per-100 ml data or pack size. A new amount starts in g or ml, at the usual portion's size.
- **Adding food**: tapping + opens the search ready to type. iPhones only show the keyboard during a tap, so `holdKeyboard()` focuses a hidden stand-in input in the tap, and the search box takes the keyboard over when it appears.
- **Less text**: the user wants no filler hints on the main screens, just the numbers.
- **Layout**: the page scrolls inside `.pane` and the tab bar sits below it, so the bar can't move. Don't go back to a fixed tab bar. `#root` is pinned with `inset:0`, not `100vh`, which was taller than the screen on the user's iPhone and cut off the tab labels. There's no room under the tab labels (`--foot` is 0, labels at the bottom of the bar): the user asked for this after 34px and then 10px both looked like too much. On the user's phone the home-screen app seems to start below the status bar, which is why `100vh` was about 47px too tall.

## Not yet confirmed on a real iPhone
- The v1.2 screens: dashboard weigh-in, hour-by-hour food log, charts, recipes
- The tab bar staying put
- Brand search by name
- Saving a backup through the share sheet
- Swiping the week strip, and the tab labels no longer being cut off
- Press and hold to select a food
- No space under the tab labels
- The keyboard coming up straight away after tapping +

## Preferences
- Keep replies short and to the point, and don't overengineer.
- Say what you're going to do before doing it.
- Working features first, looks second. Dark theme is the default.
- Push each finished version to `main` once `npm test`, the build and the check scripts pass, so it goes live. Then check the "Workers Builds: macro" result on the commit.

## Ideas for later
- Import individual foods from MacroFactor's Granular Export, if it includes the food log
- Morning weigh-in reminders (would need a push server)
- More visual polish
