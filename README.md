# Macros

Food, calorie and weight tracker. Runs as a home screen app; all data stays on the phone.

- `npm install`, then `npm run dev` to work on it, `npm test` to check the maths
- `npm run build` makes the `dist` folder. Upload that to the **same** Cloudflare Pages project to update the app
- Everyday foods and their portion sizes: `scripts/basics.txt`, compiled into `src/foods.json` by `scripts/build-foods.py` (needs the `tempo-food-db` npm package's JSON file)

Keep the web address the same. The phone ties your data to it.
