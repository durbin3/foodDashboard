# Food Dashboard: Handoff Spec

What the app does, written so it can be rebuilt on another site and framework with the same features. It describes behavior, data and rules, not the current React code. Written from the code as of November 2026 (`develop`, after commit `904c26d`). Where PLAN.md or README.md disagree with this file, this file follows the code.

---

## 1. What it is

A two-person household's dinner planner. It holds:

- a **recipe library** (mains, sides, breakfast, desserts, drinks),
- a **meal plan** in two-week shopping cycles, with suggested meals and suggested days,
- a **grocery list** per shopping trip that accounts for what's already in the house, pack sizes and leftovers,
- an **On hand** list (fridge, freezer, pantry),
- an **ingredient registry** that every recipe links to, so the same thing is never bought twice under two names,
- an optional **Google Calendar sync** so the other person can see the plan on their phone.

Today it runs locally: a Vite dev server whose small JSON API reads and writes files in the repo. There's no login and no database.

### Household facts (fixed; build them in, don't make them settings)

- Exactly two people rate meals: **Eric** and **Sarah**. Ratings are keyed by name, and the names never change. Don't build rename or migration logic for people.
- Every dinner eats **2 servings** (`SERVINGS_PER_DINNER = 2`).
- Shopping is **every other Sunday**. A plan **cycle** is the 14 days from the Monday after shopping through the Sunday two weeks later. There are no mid-cycle trips.
- Ratings combine by **plain average**.
- Recipe **effort** (1–5) is entered by hand by Eric. Never guess or auto-fill it.
- **US units only.** No metric in the built-in conversions.

---

## 2. Recommended porting approach

1. **Keep the data files as they are.** `recipes/*.json` and `data/*.json` are the real asset. The new site should read them unchanged on day one. Section 3 documents every field.
2. **Reuse `src/lib/` if the new stack runs JavaScript.** Every rule in sections 5–9 lives there as plain functions with no framework or DOM code (only `route.js` touches `window`). Copy the folder and its tests across.
3. **If the new stack isn't JS, port `src/lib/` to the new language and use the tests as acceptance tests.** There are 10 test files (`*.test.js`, run with `node --test`). Each test is a rule the port must keep.
4. **Rebuild the screens from section 10**, and follow the design rules in section 12 (DESIGN.md).

---

## 3. Data model

All files are pretty-printed JSON (2-space indent, trailing newline). Dates are always `YYYY-MM-DD` strings in local time. Quantities are **strings** written the way a person would ("1/3", "1 1/2", "2", "0.75", or free text like "to taste"), and are only turned into numbers for maths.

### 3.1 `recipes/<id>.json`, one file per recipe

```json
{
  "id": "pork-chops",
  "name": "Pork Chops",
  "source": "https://…",
  "servings": 2,
  "trueServings": 2,
  "category": "main",
  "effort": 2,
  "prepMinutes": 5,
  "cookMinutes": 25,
  "tags": ["pork", "quick"],
  "pairsWith": ["broccoli", "mashed-potatoes"],
  "ingredients": [
    {
      "id": "custom-mvu2lgey",
      "group": "",
      "original": { "quantity": "2", "unit": "", "ingredientId": "pork-chop", "note": "" },
      "modified": null
    }
  ],
  "steps": ["Cook the pork chops"],
  "stepIngredients": [[{ "id": "custom-mvu2lgey", "quantity": "1", "unit": "" }]],
  "notes": ""
}
```

| Field | Meaning |
| --- | --- |
| `id` | Kebab-case slug of the name, matching `^[a-z0-9-]+$`. When it's taken, add `-2`, `-3`, and so on. It never changes after creation. |
| `name` | Display name. |
| `source` | URL of the original recipe, or `""`. |
| `servings` | Servings as the recipe states them. Often wrong. |
| `trueServings` | Optional: what a batch really makes at our portions. It wins over `servings` everywhere. |
| `category` | `main`, `side`, `breakfast`, `dessert` or `drink`. A missing or unknown value is treated as `main`. |
| `effort` | 1–5 or null. Labels: 1 Dump and go, 2 Easy, 3 Some work, 4 Involved, 5 Project. |
| `prepMinutes`, `cookMinutes` | Whole minutes or null. Total time is prep + cook (null only when both are null). |
| `tags` | Lowercase strings. Protein tags (`chicken`, `beef`, `pork`, `turkey`, `fish`, `seafood`, `shrimp`, `salmon`, `lamb`, `vegetarian`) drive the variety rules. |
| `pairsWith` | Mains only: ids of side recipes that go with it. The link is stored only on the main. A side finds "goes with" by searching the mains. |
| `ingredients[]` | See below. |
| `steps[]` | Step text strings. |
| `stepIngredients` | Optional, lined up one-to-one with `steps`: for each step, the ingredients it uses. Each use has `id` (the recipe ingredient's `id`, **not** the registry id), plus optional `quantity`, `unit` and `note`. A use with no quantity means "all that's left". It's only valid when its length equals `steps.length`. Otherwise the app guesses (section 8.3). |
| `notes` | Free text: our own notes on the recipe. |

**Ingredient rows.** Each row keeps the imported line next to our edit:

- `original`: the line as imported (`{ quantity, unit, ingredientId, note }`), or `null` for a row we added by hand.
- `modified`: our override, or `null` when unchanged. The **effective** line is `modified ?? original`.
- `group`: a heading such as "Sauce", or `""` for none.
- A recipe with no `original` on any row is **hand-made**.
- A row edited back to match its original sets `modified` back to `null`.

**On the wire, names and ids.** Stored recipes reference the registry by `ingredientId`. The UI works with names: before showing a recipe, each version gets `item` = the registry name for its id. When a recipe is saved, the server links each `item` back to an id (section 4.2), so typing a different name picks a different ingredient. It never renames one.

### 3.2 `data/ingredients.json`, the ingredient registry

```json
{ "ingredients": {
  "butter": {
    "name": "butter",
    "aliases": ["salted butter"],
    "section": "dairy",
    "staple": true,
    "notListed": false,
    "purchase": { "qty": "1", "unit": "lb" },
    "conversions": [{ "qty": "1", "unit": "stick", "equals": "1/2", "toUnit": "cup" }],
    "showAs": [{ "unit": "stick", "from": { "qty": "1/2", "unit": "cup" } }, { "unit": "tbsp" }],
    "shelfLifeDays": 30,
    "thaw": false,
    "separateFrom": ["peanut-butter"]
  }
}}
```

Keys are kept sorted by id when written. Every field except `name` is optional, and fields are dropped rather than stored as `false` or empty.

| Field | Meaning |
| --- | --- |
| `name` | Display name, keeping the capitals it was typed with. Renaming changes only this, and the old name is added to `aliases`. |
| `aliases` | Other names it goes by (lowercase). Any recipe or import using one links here. An alias can't be another ingredient's name or alias. |
| `section` | Store section: one of `produce`, `meat`, `dairy`, `bakery`, `frozen`, `canned`, `dry`, `baking`, `spices`, `condiments`, `snacks`, `drinks`, `other`, in that walking order (labels: Produce, Meat & seafood, Dairy & eggs, Bakery, Frozen, Canned & jarred, Pasta rice & grains, Baking, Spices, Oils sauces & condiments, Snacks, Drinks, Other). Missing means Other. |
| `staple` | Had-or-not. No amounts are tracked. Listed under Staples (check before buying). |
| `notListed` | "Hide": left off the grocery list (water, "taco toppings"). Hide wins over Staple. |
| `purchase` | How it's sold. `{ qty, unit }` means whole packs of that size. `{ unit }` alone means any amount, totalled in that unit. Missing means as the recipes add up. **Legacy:** an old `buyUnit: "lb"` field is read as `{ purchase: { unit: "lb" } }`. |
| `conversions` | Ingredient-specific unit equalities: `"<qty> <unit> = <equals> <toUnit>"`, e.g. 1 (each) chicken breast = 1/2 lb. `unit: ""` means "each" (a count). |
| `showAs` | The units amounts read in. See section 7.4. |
| `shelfLifeDays` | Days it keeps after shopping. Missing means it doesn't go off (non-perishable, or bought frozen). |
| `thaw` | Only meaningful with a shelf life. Bought fresh but frozen if not used within its shelf life (meat), so a meal after that needs it thawed the day before. A thaw ingredient is never flagged as going off. |
| `separateFrom` | Ingredient ids confirmed to be different things, stored on **both** sides, so the pair isn't flagged as a duplicate. |

An id a recipe uses that isn't in the registry is "not registered". It's still listed on the Ingredients page so it can be fixed.

### 3.3 `data/plan.json`, the meal plan (and meal history)

```json
{
  "meals": [
    {
      "id": "uuid",
      "recipeId": "crockpot-taco-meat",
      "cycle": "2026-10-19",
      "date": "2026-10-31",
      "scale": 1,
      "sides": [{ "recipeId": "rice", "scale": 1 }],
      "leftovers": ["2026-11-01", "2026-11-03"],
      "ratings": { "Eric": 5, "Sarah": 5 },
      "ratingNote": "Great with extra lime"
    },
    { "id": "uuid", "takeout": "Thai", "cycle": "2026-10-19", "date": "2026-10-24", "scale": 1 }
  ],
  "recommendations": { "2026-10-19": { "settings": "…", "meals": {}, "placed": {}, "days": { "<mealId>": "2026-10-22" } } },
  "days": { "2026-10-28": { "effort": 5, "cook": false } }
}
```

| Field | Meaning |
| --- | --- |
| `meals[].id` | UUID. |
| `recipeId` | The main recipe. Absent for takeout. |
| `takeout` | A takeout night's name (default "Takeout"). It has no recipe, buys nothing, isn't rated and isn't scheduled. |
| `cycle` | The first Monday of the cycle it was picked for. |
| `date` | The day it's cooked, or `null` for "picked for the cycle but not on a day yet". |
| `scale` | Positive number. It multiplies every ingredient amount and ignores servings. |
| `sides` | `[{ recipeId, scale }]`. A side added to a meal starts at the meal's scale. |
| `leftovers` | Dates **after** `date` on which its extra servings are eaten. |
| `ratings` | `{ [person]: 1–5 }`, only once the date has passed. |
| `ratingNote` | Short text. |
| `recommendations[cycle]` | The scheduler's saved day suggestion and what it was based on (section 6.3). |
| `days[date]` | That date's changes from its weekday's usual: `effort` and/or `cook: false/true`. |

Past meals stay in the file forever. They are the history behind "Last made" and ratings.

**Normalizing on load** (`normalizePlan`). This must be ported, because old files exist:

- Accept `meals` or the legacy `entries` list. Legacy entries with `day: "Mon"…"Sun"` become dates in the current week.
- A dated meal's `cycle` is **always recomputed from its date**. An undated meal's cycle is snapped to a cycle start, and with no cycle at all it joins the current cycle. So changing `cycleStart` in Settings moves everything consistently.
- `scale` defaults to 1 if missing or not positive.
- `leftovers` keeps only valid dates after `date`, sorted. They're dropped if the meal has no date.

### 3.4 `data/inventory.json`, On hand

```json
{
  "items": [
    { "ingredientId": "chicken-breast", "qty": "2", "unit": "", "location": "freezer", "added": "2026-11-01" },
    { "ingredientId": "black-pepper", "location": "pantry", "added": "2026-11-01" }
  ],
  "shopped": ["2026-10-19"]
}
```

- `location`: `fridge`, `freezer`, `pantry`, or `""` (Other). It's a label for finding things, and it matters for freshness (freezer = frozen).
- `qty`/`unit`: a blank or non-numeric qty **counts as none**. It's a reminder, not stock.
- A **staple** item has no qty. Being listed means "we have it". A staple is listed only once overall.
- An ingredient can have several items (e.g. pork chops in the fridge and the freezer).
- `shopped`: cycles whose "Done shopping" has been applied (so it runs once per trip).

### 3.5 `data/settings.json`

```json
{
  "people": ["Eric", "Sarah"],
  "cycleStart": "2026-10-19",
  "dayEffort": { "mon": 3, "tue": 3, "wed": 3, "thu": 3, "fri": 1, "sat": 4, "sun": 4 },
  "noCookDays": [],
  "weights": { "effort": 1, "freshness": 1, "variety": 1, "cost": 1, "recency": 1 },
  "calendarId": "…@group.calendar.google.com"
}
```

- `cycleStart`: **any** Monday that begins a cycle (an anchor). Cycles repeat every 14 days from it, in both directions.
- `dayEffort`: the most effort (1–5) we're up for on each weekday. It's the same for both weeks.
- `noCookDays`: weekday keys we never cook.
- `weights`: 0–3 in steps of 0.5. `effort`, `freshness` and `variety` steer which **day** a meal is suggested for. `cost`, `variety` and `recency` steer which **meals** are suggested.
- `calendarId`: the Google Calendar the plan is copied to. Empty means sync is off.
- Load with defaults filled in for anything missing (`normalizeSettings`). The defaults are the values shown, with `dayEffort` Mon–Fri 3 and Sat–Sun 4.

### 3.6 Secrets

`secrets/google-service-account.json`: a Google service-account JSON key. It's gitignored and must never be committed or put in client code.

---

## 4. Server and API

A small JSON API under `/api`. Every write replaces the whole file. There's no partial update except recipe merge.

| Method and path | Behavior |
| --- | --- |
| `GET /api/recipes` | All recipes, sorted by name. |
| `POST /api/recipes` | Create. Rejects a bad id (400) and an existing id (409). Links ingredient names (4.2), then returns `{ recipe, ingredients: registry }`. |
| `GET /api/recipes/:id` | One recipe. |
| `PUT /api/recipes/:id` | Save. The body's id must match the URL. Links names, then returns `{ recipe, ingredients }`. |
| `DELETE /api/recipes/:id` | Deletes the file. (The client then removes the recipe's meals and strips it from other meals' sides.) |
| `GET/PUT /api/ingredients` | The whole registry. Reads normalize legacy `buyUnit`. Writes sort the keys. |
| `POST /api/ingredients/merge` `{ from, into }` | Merge (4.3). Returns `{ recipesChanged, ingredients }`. |
| `GET/PUT /api/plan` | The plan. A PUT triggers a calendar sync. |
| `GET/PUT /api/settings` | Settings. A PUT that changes `calendarId` triggers a sync. |
| `GET/PUT /api/inventory` | On hand. |
| `GET /api/calendar` | Sync status: `{ state: off\|syncing\|ok\|error, reason?, error?, at?, email?, changes? }`. |

Missing files read as defaults (`{ meals: [] }`, `{ items: [] }`, default settings, `{ ingredients: {} }`). Errors return `{ error: message }` with 400, 404, 409 or 500.

### 4.1 Client save behavior

- Plan, settings, inventory and registry are **saved on every change** (no Save buttons). Saves go out one at a time, in order, and each update is built from the latest value, not the last render, so quick successive edits can't overwrite each other.
- The header shows "Saving…" while any save is pending.
- Errors show as a toast.
- **Only one writer at a time.** Two servers or tabs writing the same files will overwrite each other. A hosted version needs real concurrency handling (e.g. a database or version checks).

### 4.2 Linking ingredient names on save

For every `original` and `modified` version that has an `item` name:

1. **Match** it to the registry (section 8.1).
2. If nothing matches, **create** an entry: id = slug of the name (adding `-2`, `-3` if taken), `name` = the name as typed.
3. Store `{ quantity, unit, ingredientId, note }` and drop `item`.

Versions that already carry only an `ingredientId` are left alone. After linking, **standard conversions are filled in** (section 7.3) for any ingredient now used in more than one related unit. The registry is saved if anything changed.

### 4.3 Merge two ingredients

Merging `from` into `into`:

- Repoints every recipe's `original` and `modified` versions, and every On hand item, from `from` to `into`.
- Combines registry fields. `into` wins on conflicts. Staple and thaw are OR'd. `section`, `shelfLifeDays` and `purchase` fall back to `from`'s values. Conversions are concatenated.
- Adds `from`'s name and aliases to `into`'s aliases (minus `into`'s own name).
- Unions the `separateFrom` lists, and repoints other ingredients' marks from `from` to `into`.
- Deletes `from`, fills in standard conversions again, then saves.

The UI offers **Undo**, which restores the registry, the inventory and every touched recipe as they were before.

---

## 5. Cycles, days and meals

### 5.1 Dates and cycles

- `cycleStart(anchor, date)` = the Monday starting the 14-day cycle that contains `date`, counted in 14-day steps from the anchor's Monday.
- The shopping trip for a cycle is the day before it starts (Sunday).
- **Days since shopping** ("age") runs from 1 (first Monday) to 14 (last Sunday).
- The current cycle is the one containing today.

### 5.2 The 14 days of a cycle

Each day has an `effort` (the override, else the weekday's `dayEffort`) and `cook` (the override, else not in `noCookDays`). Its **budget** is the effort, or null when we don't cook. It's **custom** when an override differs from the weekday's usual.

### 5.3 Meal effort

A meal's effort = its main's effort, **+1 if any side has effort ≥ 3**, capped at 5. It's null if the main has no effort, and then there's no effort cost.

### 5.4 Servings, dinners and leftovers

- **Batch** = `trueServings ?? servings`. When neither is known, nothing about servings is shown.
- Meal servings = batch × scale.
- **Nights** = `max(1, floor(servings / 2))`. **Leftovers** = nights − 1. **Spare** = servings beyond whole dinners (lunch).
- It's **guessed** when working from the stated `servings` (shown with "~", e.g. "~3 dinners").
- **Desserts** are always one night, however many they make.
- Leftovers are eaten on later dates (`meal.leftovers`). Cooked leftovers keep **4 days** (`LEFTOVER_DAYS`).
- **Moving a meal** to another day moves its leftovers by the same number of days, keeping only those that land after the new date and inside its cycle. Taking a meal off its day drops its leftovers.

### 5.5 Ratings

- A rating is 1–5 per person on a plan meal whose date has passed. Clicking the current star clears it.
- A recipe's **rating** = the plain average of every score it has received across all meals. It also has a per-person average, a count of times rated, and a history list (date, scores, note, newest first).
- **Rating from the recipe page:** it goes onto the recipe's most recent plan meal from the last 7 days (up to today). If there isn't one, a new meal dated today is created with the rating (it counts as made today).
- Shown as "★ 4.5" (one decimal).

---

## 6. Day suggestions (scheduler)

The rules for which day each unplaced meal should go on. Lives in `schedule.js` and is tested in `schedule.test.js`.

### 6.1 What can be suggested where

- **Free days** are cookable (budget not null), today or later, with no meal and no leftovers on them.
- Meals already on a day were placed by us and **stay put**.
- Takeout is never scheduled.
- If there are more meals than free days, the extras get "no free day".

### 6.2 Cost of meal *m* on day *d*

- **Effort:** over budget costs `over²`. Under budget costs `0.25 × under`, so hard meals don't all end up on easy days.
- **Freshness:** checked for each perishable (non-thaw) ingredient of the main and its sides. Past its shelf life (age > shelf) costs `20 + 3 × daysPast`. Within its last 2 good days, the cost rises to 1 (`0.5 × (past + 2)`), so perishable meals drift early.
- **Tie-break:** `+0.001 × age`, so ties fill from the front.
- Effort and freshness are multiplied by their weights.
- **Variety** (pairs of meals on the same day or adjacent days): same recipe +2, shared protein tag +1, doubled when on the same day, multiplied by the variety weight.
- Leaving a meal with no day costs 1000.

**Solver:** Hungarian algorithm on the meal × (free days + one "no day" column per meal) matrix for effort and freshness. Then up to 50 rounds of improving swaps (swap two meals, or move one to an unused free day) using the full cost, including variety against placed meals. Unplaced meals are sorted by name, then id, so the same inputs always give the same answer.

### 6.3 Saved suggestion (it must not jump around)

The result is saved in `plan.recommendations[cycle]` along with a fingerprint of what it was based on:

- each day's budget, plus the effort, freshness and variety weights,
- each meal's recipe, side ids and effort,
- where the placed meals were.

It's **reused** until something other than following it changes. Accepting a suggestion (clicking the dashed card, "Place all", or dropping a meal on its suggested day) keeps the rest. Re-solving happens when:

- a meal is dropped on a different day,
- a placed meal is taken off its day,
- a meal is added or removed,
- sides or effort change,
- a day's effort or cooking changes, or the relevant weights change.

### 6.4 Leftover suggestions

After the meal suggestions, each placed meal's unplaced leftover nights go on the earliest day that's after cooking, within 4 days, today or later, with nothing on it and no meal suggested. **No-cook days are preferred**, since that's what leftovers are for.

### 6.5 Warnings on placed meals

- **Freshness:** "Cilantro: 9 days old, keeps 7" for each perishable past its shelf life on that day.
- **Leftovers:** "Leftovers: 3 nights planned, makes 2" when there are more than the batch makes, and "Leftovers on …: over 4 days old".
- **Thaw:** if a meal uses a `thaw` ingredient on a day past its shelf life (so it went in the freezer), the day **before** gets "Thaw chicken breast for Honey Garlic Chicken". Within the shelf life it's still in the fridge, so there's no reminder.
- A meal on a no-cook day is marked "no-cook day".
- The scheduler avoids these problems. It never stops us from placing a meal anywhere.

---

## 7. Units, amounts and conversions

### 7.1 Quantities and units

- **Parsing:** "2", "1/3", "1 1/2", "0.75" become numbers. Anything else ("to taste", "lil bit") is not a number. It's flagged in the editor ("not a number") and can't be added up.
- **Formatting:** prefer kitchen fractions (1/8, 1/4, 1/3, 3/8, 1/2, 5/8, 2/3, 3/4, 7/8) within ±0.02. Otherwise show 2 decimal places.
- **Unit aliases:** tablespoon(s)/tbs → tbsp, teaspoon(s) → tsp, cups/c → cup, pound(s)/lbs → lb, ounce(s) → oz, fluid ounce(s) → fl oz, pint(s)/pt, quart(s)/qt, gallon(s)/gal, gram(s) → g, clove(s), can(s), pinch(es), stick(s). `each`/`ea` → `""` (a count). Unknown units are lowercased and passed through.

### 7.2 Conversion graph

Built-in conversions (US only):

- 1 tbsp = 3 tsp
- 1 cup = 16 tbsp
- 1 fl oz = 2 tbsp
- 1 pint = 2 cup
- 1 quart = 2 pint
- 1 gallon = 4 quart
- 1 lb = 16 oz
- 1 tsp = 16 pinch

The built-ins plus each ingredient's own `conversions` form an undirected graph, and conversions **chain** (tsp + cup combine through tbsp). An ingredient **needs conversion** when the units recipes use it in fall into more than one unconnected group.

### 7.3 Auto-filled standard conversions

When recipes use an ingredient in several units that the built-in table relates, and its own list can't connect them yet, add "1 ⟨largest unit⟩ = n ⟨unit⟩" to that ingredient (e.g. 1 cup = 16 tbsp). This happens on every recipe save and every merge.

### 7.4 Combining and displaying totals

`combineAmounts` turns per-unit totals into as few amounts as the graph allows, in this order of preference:

1. **Sold-as unit:** if the ingredient's `purchase.unit` is reachable, use it, rounded **up** to 1/8.
2. **Show-in rules** (`showAs`): the rule whose `from` threshold the total reaches, picking the largest threshold, wins. A rule without `from` covers everything below. Butter with `stick from 1/2 cup` and `tbsp` reads 1 cup as "2 stick" and 1/4 cup as "4 tbsp".
3. **Kitchen-friendly:**
   - Candidate units are the ones the recipes used, then tsp, tbsp and cup if reachable.
   - Use a single unit if one gives a nice amount in its natural range (tsp 1/8–3, tbsp 1–4, others 1/4–12; cups only in quarters or thirds).
   - Otherwise use two parts, a whole or quarter amount plus a nice remainder ("1/2 cup + 1 tbsp").
   - Otherwise round up in the first unit that reads naturally.
   - Plain counts round up to whole numbers.
4. Amounts that can't convert are listed side by side: "garlic: 1 + 8 clove".

---

## 8. Ingredient matching and duplicates

### 8.1 Matching a name to the registry (`match.js`)

In order:

1. Exact name (case-insensitive).
2. Exact alias.
3. **Normalized** match: lowercase, accents and parentheses removed, punctuation dropped, plurals made singular, prep and size words removed. The word list: chopped, minced, diced, sliced, grated, peeled, trimmed, cubed, halved, quartered, julienned, boneless, skinless, finely, roughly, coarsely, thinly, freshly, lightly, packed, large, small, medium, softened, melted, divided, optional, rinsed, drained, beaten, room, temperature. So "Boneless Skinless Chicken Breasts" → "chicken breast".

Words that change what you'd buy (fresh, dried, ground, shredded, canned) are **kept**. If two ingredients normalize alike, nothing is linked automatically. That's a question for a person.

**Suggestions** for unmatched names are ranked by:

- shared words (allowing a one-letter typo in words of 5+ letters),
- one name contained in the other,
- spelling similarity of 0.8 or more.

They show the top 2–3 with a score ≥ 0.5.

### 8.2 Possible duplicates

A pair of registry entries is flagged when:

- they read the same with spaces removed, or normalize alike,
- one name is inside the other with a single size or qualifier word extra (double, single, large, small, medium, fresh, whole, extra, big),
- one name is inside the other with ≤2 extra words and they **end in the same word** ("salted butter" / "butter", "yellow onion" / "onion", but not "garlic powder" / "garlic"),
- or the edit distance is ≤1 for names of 6+ letters.

Pairs marked `separateFrom` are skipped.

### 8.3 Which ingredients each step uses

This uses the recipe's `stepIngredients` when it's complete. Otherwise it's a **guess** from the step text:

- An ingredient matches by its name, registry name or aliases, allowing plurals and any spacing.
- The last word alone also counts if it's ≥4 letters, unique in the recipe and not generic (oil, sauce, powder, cheese, water, pepper, salt, sugar, seasoning, mix, stock, juice).
- A longer match wins over one inside it ("seasoning salt" isn't also salt).
- Several rows with the same name (butter for dough, filling and frosting) are used in order of mention.
- An amount written just before the name ("1 tablespoon of olive oil") becomes the use's quantity.

When shown, each step lists what it uses at the chosen scale. A use with no amount takes whatever is left. Partial uses show "(2 tbsp remaining)".

---

## 9. What to buy, suggestions and shopping

### 9.1 `computeNeeds(meals, recipes, registry, inventory)`

For each ingredient used by the cycle's meals and their sides (amount × part scale; takeout excluded):

- **used**: the total as text (section 7.4), plus `usedAs`, the same as one `{ qty, unit }` when everything converts ("1 cup + 2 tbsp" as 18 tbsp).
- **sources**: recipe names, with "×1.5" where scaled.
- **Staple on hand:** any On hand item for a staple covers it fully, whatever its amount or location. Nothing else is computed.
- **Maths** runs only when there's a pack size or a counted stored amount, and every amount converts:
  - base unit = the pack unit, else the sold-as unit if reachable, else the first recipe unit,
  - `used`, `have` (stored items with qty > 0 that convert; non-converting ones are noted as "doesn't convert, so isn't counted"),
  - `short = max(0, used − have)`,
  - `packs = ceil(short / packQty)`,
  - `buy = packs × packQty` (or `short` without packs),
  - `leftover = buy + have − used`.

### 9.2 Grocery list lines

- **To buy:** non-staples that aren't covered, grouped by store section in walking order. Each shows the buy amount ("4 lb (2 packs)"), and underneath, when it differs: "use 3 lb, have 1 lb in storage, 2 lb left over".
- **Staples:** staples not on hand, in a "Staples — check before buying" group.
- **Covered:** a staple on hand, or `buy ≤ 0`. These aren't on To buy.
- **Not listed:** hidden ingredients, mentioned in one muted line.
- **Copy as text:** a plain-text list grouped by section, then "Staples (check before buying)", skipping ticked lines.

### 9.3 Meal suggestions (`suggest.js`)

They rank **mains not already in the cycle** (a repeat would cost nothing and crowd out everything else; one can still be added by hand):

```
score = rating (unrated = 3)
      − cost    × extra things to buy
      − variety × 0.5 × picked meals sharing a protein tag
      − recency × 2 × recent
```

- **Extra things to buy** = for each ingredient, the increase in units bought when this recipe is added (1 per new ingredient, or 1 per extra pack). Staples, hidden ingredients, staples on hand, storage, and leftovers from packs already being bought cost nothing.
- **Recent** = 1 if made within 14 days, fading linearly to 0 at 28 days.
- Ties are broken by name.
- Only the **top 3** are shown, with a short reason: "★ 4.5 · shares chicken, rice · made 9 days ago".
- **Fill the N open days:** N = free days minus the dinners already covered by unplaced meals (counting their leftovers) and leftovers still to place. It adds meals one at a time, each the best given those before it, counting each pick's leftover nights, with one Undo.

### 9.4 Done shopping

Run from the grocery list once per trip. It sets On hand to what will be **left once the cycle's meals are made** (projected now; the meals aren't cooked yet):

- Every counted ingredient's convertible stored items are replaced by one item of `leftover` in the base unit.
- The location is kept, or set to the freezer for thaw meat.
- `added` = the shopping date if anything was bought, else the old date.
- Staples, items without amounts, non-converting units and unused ingredients are left alone.
- The cycle is added to `inventory.shopped`, and there's an Undo.

---

## 10. Screens

Top navigation: **Recipes · Meal plan · Grocery list · On hand · Ingredients · Settings**, with "Saving…" at the right. The page title is "⟨Page⟩ · Food Dashboard". Toasts (at most 2 at once, 6 s, or 10 s for errors) carry messages, an optional link and an optional **Undo**.

### URLs

| URL | Screen |
| --- | --- |
| `/` | Recipes. Query: `cat`, `q`, `tags`, `attention=1`, `sort`, `dir=desc`, `new=<id>` (highlight and scroll to it) |
| `/new` | New recipe editor |
| `/recipe/:id` | Recipe view |
| `/recipe/:id/edit` | Recipe editor |
| `/plan/:cycleStart?` | Meal plan for a cycle |
| `/grocery/:cycleStart?` | Grocery list. `?tab=ingredients` for the second tab |
| `/storage/:tab?` | On hand: `fridge` (default), `freezer`, `pantry`, `other` |
| `/ingredients/:id?` | Ingredients list and selected ingredient |
| `/settings` | Settings |

Old `#/…` hash links redirect to the path form. The plan and grocery pages share one "cycle being planned", which is remembered across tabs. Recipe pages highlight the Recipes tab.

### 10.1 Recipes (library)

- **Subtabs** by category, each with its count: Mains, Sides, Breakfast, Desserts, Drinks. A tab is shown only if it has recipes, except Mains and the current tab, which always show.
- **Search** covers names, ingredient names, tags and notes. **Tag chips** filter to recipes having all chosen tags. A **"needs attention (N)"** chip filters to recipes with issues.
- **Table columns:** Recipe, Rating, Effort, Time, Last made, Plan. All sort except Plan, and clicking a header again reverses it. Unrated, unset and never-made recipes sort last. Ties sort by name.
- Under each name: the source site, then "your recipe" (hand-made) or "N changes" (edited imported rows), then a ⚠ badge listing issues: no steps, no servings, no effort, unclear amounts.
- Rating tooltip: "Eric 4.0 · Sarah 5.0 (rated 3 times)".
- **Plan column:** "+ Add" (not for sides) adds the recipe to the cycle being planned, with a toast offering Undo and "Pick a day". Below it is the next upcoming planned date (or "not on a day", "+N" for more), linking to that cycle. The line always takes space so the button doesn't move.
- **"+ New recipe"**. A count "N of M · Clear" appears only while filtering. The filter state lives in the URL, so it survives opening a recipe and coming back.

### 10.2 Recipe view (for cooking)

- **Header:** "← Recipes" (back to the right subtab), name, "+ Add to plan" (at the chosen scale; not for sides), "Edit".
- **Meta line:**
  - "Original recipe ↗"
  - an issues badge linking to the editor
  - "Effort 2/5 (Easy)"
  - total time with "(15 prep + 20 cook)"
  - tags
  - the rating with per-person scores, or "☆ Rate it", jumping to Ratings
  - for sides, "Goes with …" (mains linking to it)
  - "Planned: …" dates
- **Makes [N] servings = K dinners**, edited in place and saved straight to the recipe (`trueServings`). It's blank when using the stated count.
- The **notes** callout appears if there are notes.
- **Two columns:** Ingredients (grouped, with a **Make ×0.5/1/1.5/2/3** picker showing servings) and Steps.
  - Every numeric amount, in the ingredient list and inside step text, can be **clicked to show it in another unit** it converts to. This is per cook, not saved. The choices are sensible amounts only: kitchen units need a nice fraction between 1/8 and 100, and pinch only up to 8.
  - Ingredient amounts start in the ingredient's show-in unit.
  - Each step lists "For this step" uses with amounts and "(… remaining)".
  - Step text amounts are **not** scaled, with a note saying so when the scale isn't ×1.
- **Paired sides** for a main follow underneath, each under a rule, with their own ingredients and steps at the same scale.
- **Ratings:** a rate form (date of this week's meal of it, or "Today"; stars per person; note; Save rating) and the history list.

### 10.3 Recipe editor (new and edit)

- **Header:** name (autofocus for new), save bar with "Unsaved changes" / "Saving…" / "Saved", "Discard changes" (or Cancel for new), and **Create recipe / Save changes** (Ctrl/Cmd+S). This is the one place with an explicit Save, because recipe edits are bigger.
- **Unsaved-changes guard** on in-app navigation and tab close.
- **Fields:**
  - Source link (with Open)
  - Servings (stated)
  - Really makes (`trueServings`)
  - Tags: chips, with existing tags suggested; a comma or Enter adds one, Backspace removes the last
  - Kind (category)
  - Effort (Not set, or 1–5 with labels)
  - Prep and Cook minutes
  - **Goes with** (mains only): side chips plus a menu of the other sides
- **Ingredients**, per group:
  - The group name is edited in place. Renaming to an existing group asks to merge. Clearing it asks first.
  - A table with an **Original** column when the recipe has imported lines: the original text, muted with a "changed" pill when edited, or "added by you".
  - Editable Qty, Unit, Item and Note. Item and unit suggest known values. The unit placeholder is "each".
  - Row styles: changed rows use the `--changed` color, added rows use `--added`.
  - The Item cell shows a "new" pill when the name isn't a known ingredient (saving creates it), "= pepper" when it links through an alias or other wording, and "Did you mean X or Y?" buttons for close names.
  - A bad qty gets a "not a number" warning.
  - Row actions: move to group, Undo edit (back to original), Delete. "+ Add ingredient" (focuses the new row's qty) and "+ Add group".
- **Notes:** an auto-growing textarea.
- **Steps:** auto-growing textareas with ↑ ↓ × (delete has Undo). Under each step, its **Uses** chips: ingredient, an amount box (blank = "all"; text like "zest" becomes a note), × to remove, and "+ ingredient…". A "guessed" pill shows until any use is edited, and editing one saves all steps' uses. Steps and their uses move together.
- On save, blank steps and never-filled rows are dropped, along with step uses of deleted ingredients.
- **Create** gives the recipe an id from its name, then returns to the library with the new recipe highlighted.
- **Delete recipe** (confirm) removes the file, its plan meals, and its appearances as a side.

### 10.4 Meal plan

The main screen. It shows one cycle.

- **Top bar:** ‹ › to move by cycle, "Oct 26 – Nov 8", "Shopping Sun, Oct 25", a "Current cycle" link when elsewhere, and **Grocery list →**.
- **Layout:** two columns, the Meals list on the left and the calendar on the right. On narrow screens the list sits above the calendar.

**Meals list (left):**

- **Heading:** "Meals · 6 picked · 9 dinners · 2 to place".
- **Add a meal…** search (non-side recipes) + **Add**, and **🥡 Takeout**, which adds a takeout night named by what's typed, or opens it to be named. Adding a main that has pairings opens its panel so sides can be picked.
- **Suggested:**
  - the top 3 meal suggestions, which can be **dragged straight onto a day** (adding the meal there),
  - **Fill the N open days**,
  - **Tune**: 5 sliders from 0 to 3× (Shared ingredients, Variety, Not made lately, Effort fit, Freshness), saved to settings.
  - It's shown only while free days remain.
- **Leftovers:** unplaced leftover cards, plus **Place all**.
- **To place:** unplaced meal cards, plus **Place all / Place N** (put each on its suggested day).
- The whole list is a drop target, so dragging a meal there takes it off its day.

**Calendar (right):**

- One row per weekday (named once), holding week 1's and week 2's date side by side, with rows separated by a bar. The headings read "Week 1 Oct 26 – Nov 1".
- **Each day square:**
  - the date,
  - a **cook** checkbox and an **effort ≤ N** menu (disabled when not cooking), with ↺ to reset a custom day,
  - ❄ thaw notes,
  - the meal(s) on it,
  - leftover cards (dotted, "↺ Name, leftovers from Mon 26"),
  - or, when empty, a **dashed suggested card** (meal or leftovers). Click it to accept, or drag it elsewhere.
  - Past days are styled as past, and today and no-cook days are styled distinctly.

**Meal card:**

- Name (🥡 for takeout), "+ sides", and a meta line: effort N (turns caution-colored when over the day's budget), time, ×scale, "~3 dinners", "suggested Wed 28", "no free day", "no-cook day", "⚠ freshness", and a **rate** pill once past and not fully rated.
- Unplaced cards have × to remove.
- Cards are **draggable from wherever they appear**: list → day, day → day, day → list. Leftovers drag the same way but must land after the cooking day, or a toast explains why.
- Clicking a card opens the panel. Enter and Space work too, and Escape closes it.

**Meal panel** (docked at the bottom):

- Name (linked; editable for takeout), **Day** menu with each day's budget ("Not on a day"), "Place on Wed (suggested)", **Scale ×** (0.25 steps, saved on blur, with a servings readout), **Remove** (with Undo), ×.
- ⚠ warnings.
- **Sides:** attached chips ×, the main's pairings as "+ Side" one-click buttons, and an "Other side…" menu.
- **Servings:** the "Makes N servings" editor (highlighted for attention after cooking if still guessed), scaled servings and dinners, "+N spare", and **Leftovers** day chips × with a "+ Thu 29" suggestion and a "+ N more…" day menu.
- **How was it?** (once the date has passed): 1–5 stars per person and a Note.

**Footer:** "Clear these two weeks" (with Undo).

### 10.5 Grocery list

- **Top bar:** ‹ › by trip, "Shopping on Sun, Oct 25 for Oct 26 – Nov 8", and "Current cycle".
- An **empty state** links to the plan.
- **This cycle** notice: ❄ thaw days and ⚠ freshness problems, so they're seen while shopping.
- **From N meals** (collapsed): date, recipe, scale and sides of each.
- **Two tabs** (in the URL; they carry over between trips):
  - **To buy (N):** sections in store order, then Staples. Each line has a tick, the name, the amount (muted for staples, "as needed" if blank), the detail line, and the source recipes. **Ticks are per browser and per cycle** (local storage). A tick is stored with the amount and clears itself if the amount changes. Toolbar: **Copy as text / Copy what's left** ("Copied!"), "N of M checked", "Uncheck all", **Done shopping** (or "Storage updated for this trip").
  - **Ingredients (N):** every listed ingredient, by section. The tick means **"we have it"**. Ticking writes an On hand item: a staple as yes/no, otherwise the full used amount (`usedAs`), placed in the freezer (thaw), fridge (has a shelf life) or pantry. The amount can then be **edited right on the line**, and To buy shows the rest. Unticking removes its On hand items, with Undo. Covered lines are muted. A staple on hand shows "have it", linking to its On hand tab.
- **Edit list** mode on each line: store section menu, Staple and Hide toggles, and a "Settings" (or "Add conversion") link to the ingredient. A "Not listed: …" line has a "Change" link that opens Edit mode, which shows the hidden ones.

### 10.6 On hand

- **Subtabs:** Fridge, Freezer, Pantry, Other, each with its count.
- **Add to fridge…** (registry ingredients only; new ones come in through recipes) + Amount (blank counts as none) + Unit + Add. For a staple there's no amount, and it's blocked if the staple is already listed anywhere.
- **Table:** Ingredient (links to its settings), Amount (an inline editor saved on blur, red when it's not a number, "counts as none" when blank; staples show "have it"), Move to (location menu), Added (date picker), Keeps, Remove (with Undo).
- **Keeps:** "—" (no shelf life), "frozen" (in the freezer), "N days" (no added date), "N days left" / "use today", or a caution "⚠ N days past".
- Counted items come first, then a **Staples** heading and the staples.

### 10.7 Ingredients

A **list and a panel**, not a wide table. On phones they're separate screens with "‹ Ingredients" to go back.

- **List:** search over name, id and aliases ("Filter 140 ingredients…"), and filter chips with counts (shown only when non-zero): All, No section, Staples, Hidden, Needs conversion, Possible duplicates, Not registered, Unused. The attention chips are caution-colored. Names are A–Z. Hidden ones are muted. Ones needing attention (needs conversion, duplicate, not registered) are caution yellow. The "Possible duplicates" filter lists pairs, "a / b".
- **Panel** (the selection is the URL):
  - **Name**, edited in place. On commit the old name becomes an alias. A name clash says "exists: merge instead".
  - The id, muted and unchanging. A "not registered" pill when applicable.
  - **Same as X?** for each look-alike: **Keep "this"**, **Keep "X"** (both merges, confirmed), **Separate**.
  - **Grocery list:** Section, **Sold as** (pack amount + unit; "any" placeholder; saved when focus leaves the pair), Staple and Hide toggles (Hide disables Staple).
  - **Storage:** Keeps N days, and **Freezes after that** (enabled only with a shelf life).
  - **Units:** **Converts** rows "1 each = 1/2 lb" (a new row is prefilled from the recipe units; saved when focus leaves and all rows are valid; removal saves at once; problems say "Amounts must be numbers" / "The two units must differ"). **Show in** rows "stick from 1/2 cup" (a unit the recipes can't convert to is flagged). The group is flagged when it needs a conversion.
  - **Other names:** alias chips, plus an input that validates (`Already used by "X"`).
  - **Not the same as:** separate marks with × to undo.
  - **Footer:** "Merge into…" (name search + Merge, confirmed, with Undo) and **Delete** (only when unused).
- One-time migration: old browser-stored "not duplicates" pairs (`localStorage['ingredients:not-duplicates']`) move into `separateFrom`. This can be dropped from a port if nobody has that browser data.

### 10.8 Settings

- **Shopping:** "Last trip" date picker (sets `cycleStart` to the Monday after) and "Next trip Sun, Nov 8".
- **Usual week:** per weekday, a Cook checkbox and "Effort up to" (1–5 with labels). No-cook rows are muted.
- **Shared calendar:** a Calendar ID input (saved on blur or Enter) and a status polled every 3 s: "Syncing…", "Synced 3:12 PM" (tooltip: the service-account email), or a caution "Can't sync" (tooltip: the error) or "No key".
- **People:** the current code has an editor, but the household facts say the names never change. A port can show them read-only or leave this out.

---

## 11. Shared Google Calendar

**What's written.** All-day events, marked free (`transparency: transparent`), for dates from the start of the **previous** cycle onward. Older events are left alone.

| Event | Summary | Description | Key |
| --- | --- | --- | --- |
| Dinner | "Pork Chops + Mashed Potatoes" | "Prep 5 min · Cook 25 min", plus "1.5× batch" if scaled | `meal:<id>` |
| Takeout | "Takeout" or "Takeout: Thai" | — | `meal:<id>` |
| Leftover night | "Leftovers: Pork Chops" | — | `leftovers:<id>:<n>` |
| Thaw reminder | "Thaw chicken breast for …" (joined with "; ") | — | `thaw:<date>` |

Each event carries the private extended properties `app=food-dashboard` and `key=<key>`.

**Sync.** It lists our events (filtered by the private property) and diffs them by key:

- **Insert** missing keys.
- **Update** events whose summary, description or date changed.
- **Delete** keys we no longer want, and any duplicate keys (left by an interrupted sync).

It never touches events without our tag.

**When it runs.** Event-based, with no timer:

- on server start,
- on every plan save,
- when `calendarId` changes.

Requests within 1.5 s are combined, and only one sync runs at a time (a request during one queues another run). A failed sync waits for the next trigger. Recipe, ingredient and On hand edits don't trigger a sync, so a renamed recipe shows up with the next plan save.

**Auth.** A Google Cloud service account, using a JWT bearer token signed with RS256 from the key, scope `calendar.events`. The calendar is shared with the service account ("Make changes to events") and with Sarah (read-only). The setup steps are in PLAN.md, Phase 8. On a hosted site this belongs on the server or in a scheduled job, and the key goes in a secret store.

---

## 12. Design rules (from DESIGN.md; apply to every screen)

- **Let the design say it.** Before adding explanatory text, try layout, grouping, placement, icons, color or control state.
  - **Show state on the thing itself.** An over-budget "effort 2" turns caution yellow; it doesn't say "over".
  - **Layout over labels.** A rule separates a main from its sides. A weekday is named once per row.
  - **Controls over instructions.** A checkbox and a menu on a day say what it can be.
  - **Show the few that matter.** Three suggestions, not a long list.
  - **A list and a panel, not a wide table,** when each item has many settings that never need comparing (Ingredients).
  - **Group settings by what they answer** (Grocery list, Storage, Units), in a label–control grid.
- **Text:** one idea, a few words. Detail goes in tooltips. No help paragraphs. Trim redundant copy when touching a page.
- **Interaction:**
  - Direct manipulation: anything draggable is draggable from wherever it shows.
  - Changes save on their own (except the recipe editor), with Undo for easy mistakes.
  - One clean line, never a separator stacked on a border.
- **Color tokens** (light / dark). Use tokens, never raw colors:

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--bg` | #f7f5f0 | #1b1a18 | Page |
| `--surface` | #ffffff | #252320 | Cards, panels |
| `--text` | #24221e | #ece8e1 | Body |
| `--muted` | #6f6a62 | #a39d93 | Secondary info |
| `--border` | #e2ddd3 | #3a3732 | Lines |
| `--accent` / `--accent-text` | #c2562b / #fff | #e0774a / #1b1a18 | Primary actions, links, current page |
| `--warn` / `--warn-bg` | #9a5a00 / #fff1d6 | #f0b45a / #3d3420 | Caution: over budget, needs attention, guessed |
| `--danger` | #b3261e | #f2877e | Destructive |
| `--changed`, `--highlight` | #fff4d6 | #3d3420 | Edited row, just-created recipe |
| `--added` | #e6f4e6 | #22362a | New row |
| `--error` | #fde2e0 | #4a2422 | Error toasts |

- Dark mode follows the system setting. The layout works down to phone width (breakpoints around 860, 700 and 520 px). Native HTML5 drag and drop doesn't work on touch, so every drag has a click equivalent (the meal panel's Day menu, the leftover menus, clicking suggestions).

---

## 13. Outside the app: recipe import

New recipes mostly arrive through a Claude Code skill, `.claude/skills/import-recipe/`, not through the UI. Given a URL, image or PDF, it:

- extracts the recipe (schema.org JSON-LD or WP Recipe Maker HTML; with a browser user agent and a Wayback Machine fallback for sites that block requests),
- writes `recipes/<id>.json` with `item` names,
- links the names to the registry with the same matcher (`link-ingredients.mjs`, which lists close matches for every new ingredient),
- and has `merge-ingredient.mjs` to fold in a mistaken new one.

A port should keep the recipe file format so this skill keeps working, or rebuild import as an in-app feature. The planned in-app import review screen (Accept / Choose another / New ingredient per line) and the Discover tab (PLAN.md Phase 6) are **not built yet**.

---

## 14. Known gaps (as built)

- Stored perishables (On hand items with an `added` date) aren't part of the scheduler's freshness checks. They're flagged on the On hand tab only.
- Day suggestions don't reserve room for the leftovers of meals not yet on a day.
- The calendar syncs only while the server runs.
- Grocery ticks live in one browser only.
- No auth and no multi-writer safety.

---

## 15. Acceptance checklist

**Data**
- [ ] Reads the existing `recipes/*.json` and `data/*.json` unchanged, including legacy plan `entries`/`day` and registry `buyUnit`.
- [ ] Writes the same shapes back: pretty-printed, registry keys sorted, empty optional fields dropped.
- [ ] A dated meal's cycle is derived from its date. Changing `cycleStart` keeps everything consistent.

**Recipes**
- [ ] Library subtabs, search (name, ingredients, tags, notes), tag and attention filters, five sortable columns, filter state in the URL.
- [ ] Issues badge: no steps, no servings, no effort, unclear amounts.
- [ ] Recipe view: scale picker; click-to-convert amounts in the list and step text; show-in units; per-step uses with remaining amounts; paired sides inline; ratings form and history.
- [ ] Real-servings editor saved straight to the recipe, from the view and the plan panel.
- [ ] Editor: original vs modified per row with Undo edit; groups; new/alias/did-you-mean hints; step uses with a guessed pill; Goes with; Ctrl+S; unsaved-changes guard; delete cleans up the plan.
- [ ] Saving links names to the registry, creates new entries and fills standard conversions.

**Plan**
- [ ] 14-day cycles with ‹ › navigation, the shopping date, and Current cycle.
- [ ] Per-day cook and effort overrides with ↺.
- [ ] Drag and drop for meals, leftovers and suggested recipes, plus click equivalents.
- [ ] Day suggestions (Hungarian + swaps), saved and only re-solved on real changes; Place all.
- [ ] Meal suggestions (top 3, with reasons), Fill the N open days, Tune sliders.
- [ ] Sides: pairing suggestions and any side; effort +1 for a hard side.
- [ ] Servings, dinners and leftover nights: placement, suggestions, moving with the meal, warnings.
- [ ] Takeout nights.
- [ ] Thaw reminders, freshness warnings, no-cook marker, over-budget styling.
- [ ] Ratings once past; the "rate" pill.
- [ ] Clear these two weeks, with Undo.

**Grocery**
- [ ] Needs maths: storage, packs, leftovers; staples on hand covered.
- [ ] To buy by store section, then Staples; detail lines; per-cycle local ticks that clear when the amount changes; Copy.
- [ ] Ingredients tab: tick to put on On hand, amounts editable on the line.
- [ ] Edit list mode: section, Staple, Hide.
- [ ] Done shopping, once per trip, with Undo.
- [ ] This cycle notes.

**On hand**
- [ ] Location tabs; add, edit, move and remove (with Undo); staples as have-it, listed once and shown last; Keeps column.

**Ingredients**
- [ ] List and panel with filters and search over aliases.
- [ ] Rename keeps the alias.
- [ ] Duplicates with Keep/Separate; merge with Undo; delete when unused.
- [ ] Sold as, section, staple, hide, shelf life, freezes, conversions, show in, other names, not the same as.

**Settings and calendar**
- [ ] Last trip, usual week, calendar ID with live status.
- [ ] Calendar sync: tagged events, keyed diff, debounced, only our events touched.

**Everywhere**
- [ ] Autosave with ordered saves, "Saving…", error toasts, and Undo toasts.
- [ ] Light and dark tokens, phone layouts, keyboard access to cards and menus.

**Tests**
- [ ] All `src/lib/*.test.js` rules pass in the port.
