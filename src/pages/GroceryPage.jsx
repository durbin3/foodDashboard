import { useEffect, useState } from 'react'
import { buildGroceryList, groceryListText } from '../lib/grocery.js'
import { bySection, STORE_SECTIONS } from '../lib/ingredients.js'
import { computeNeeds, inventoryAfterShopping } from '../lib/needs.js'
import { addDays, CYCLE_DAYS, cycleStart, formatCycle, formatDay, mealsForCycle, today } from '../lib/plan.js'
import { mealName } from '../lib/meals.js'
import { formatQuantity } from '../lib/quantity.js'
import { navigate } from '../lib/route.js'
import { cycleDays, cycleWarnings } from '../lib/schedule.js'
import { AmountInput, LOCATIONS } from './StoragePage.jsx'

// Two views of the same list: what's left to buy, and every ingredient the
// meals use, where we mark what we already have (which goes to On hand).
const TABS = [
  ['buy', 'To buy'],
  ['ingredients', 'Ingredients'],
]

/** Where a newly kept ingredient goes on On hand: meat that thaws in the freezer, other perishables in the fridge, the rest in the pantry. */
const placeFor = (info) => (info?.thaw ? 'freezer' : info?.shelfLifeDays ? 'fridge' : 'pantry')
const placeHref = (location) => `/storage/${LOCATIONS.find((l) => l[0] === (location ?? ''))?.[2] ?? ''}`

/**
 * Ticks are kept in this browser only, per shopping cycle, as { ingredientId: amount }.
 * A tick counts only while the amount is unchanged, so adding a meal that
 * needs more of something un-ticks it.
 */
function useTicks(cycle) {
  const key = `grocery-ticks:${cycle}`
  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? {}
    } catch {
      return {}
    }
  }
  const [ticks, setTicks] = useState(read)
  useEffect(() => setTicks(read()), [key])
  const save = (next) => {
    setTicks(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      // Storage unavailable (private window); ticks just won't survive a reload.
    }
  }
  return [ticks, save]
}

export default function GroceryPage({ plan, cycle, settings, recipesById, registry, inventory, query, actions }) {
  const tab = query?.get('tab') === 'ingredients' ? 'ingredients' : 'buy'
  const href = (c, t = tab) => `/grocery/${c}${t === 'buy' ? '' : `?tab=${t}`}`
  const anchor = settings.cycleStart
  const [copied, setCopied] = useState(false)
  const [editing, setEditing] = useState(false)
  const [ticks, setTicks] = useTicks(cycle)
  // Takeout buys nothing, so it isn't one of the meals the list is from.
  const entries = mealsForCycle(plan, cycle).filter((m) => !m.takeout).sort((a, b) => (a.date ?? '~').localeCompare(b.date ?? '~'))
  const list = buildGroceryList(entries, recipesById, registry, inventory)
  const shopped = (inventory.shopped ?? []).includes(cycle)
  const shoppingDate = addDays(cycle, -1)
  const isTicked = (l) => ticks[l.id] === l.amount
  const all = [...list.groceries, ...list.pantry]
  // Every listed ingredient the meals use, whether or not there's any left to buy.
  const uses = [...all, ...list.stored]
  const tickedCount = all.filter(isTicked).length

  // What's on hand for an ingredient, with each item's place in the inventory list.
  const stored = (id) => inventory.items.map((item, index) => ({ item, index })).filter((s) => s.item.ingredientId === id)
  const setItems = (fn) => actions.updateInventory((inv) => ({ ...inv, items: fn(inv.items) }))

  /** We have it: a staple just is; anything else is kept as the full amount the meals use, to correct if it's less. */
  function keep(l) {
    const location = placeFor(registry.ingredients[l.id])
    const item = l.staple
      ? { ingredientId: l.id, location, added: today() }
      : {
          ingredientId: l.id,
          qty: l.usedAs ? formatQuantity(l.usedAs.qty) : '',
          unit: l.usedAs?.unit ?? '',
          location,
          added: today(),
        }
    setItems((items) => [...items, item])
  }

  /** We don't have it after all: its On hand items go, with an Undo. */
  function forget(l) {
    const before = inventory.items
    setItems((items) => items.filter((s) => s.ingredientId !== l.id))
    actions.notify(`Took ${l.name.toLowerCase()} off On hand.`, { undo: () => setItems(() => before) })
  }

  const toggle = (l) => {
    const { [l.id]: _, ...rest } = ticks
    setTicks(isTicked(l) ? rest : { ...rest, [l.id]: l.amount })
  }

  // Storage becomes what will be left once this cycle's meals are made: leftovers from packs, minus what the meals use.
  function doneShopping() {
    const before = inventory
    actions.updateInventory((inv) => ({
      ...inventoryAfterShopping(computeNeeds(entries, recipesById, registry, inv), inv, shoppingDate),
      shopped: [...(inv.shopped ?? []), cycle],
    }))
    actions.notify("Storage updated to what's left after this cycle's meals.", {
      undo: () => actions.updateInventory(() => before),
      link: { href: '/storage', label: 'See it' },
    })
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(groceryListText(list, isTicked))
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      actions.notify("Couldn't copy to the clipboard.", { kind: 'error' })
    }
  }

  const weekNav = (
    <div className="week-nav">
      <a className="button" href={href(addDays(cycle, -CYCLE_DAYS))} aria-label="Previous shopping trip">
        ‹
      </a>
      <h2>Shopping on {formatDay(addDays(cycle, -1))}</h2>
      <a className="button" href={href(addDays(cycle, CYCLE_DAYS))} aria-label="Next shopping trip">
        ›
      </a>
      <span className="muted small">for {formatCycle(cycle)}</span>
      {cycle !== cycleStart(anchor) && (
        <a className="small" href={href(cycleStart(anchor))}>
          Current cycle
        </a>
      )}
    </div>
  )

  if (!entries.length)
    return (
      <section>
        {weekNav}
        <p className="muted">
          Nothing planned for these two weeks. <a href={`/plan/${cycle}`}>Plan some meals</a> to build a grocery list.
        </p>
      </section>
    )

  const editControls = (l) => {
    if (!editing) return null
    const registered = !!registry.ingredients[l.id]
    return (
      <span className="g-edit small">
        <select
          aria-label={`Store section for ${l.name}`}
          value={l.section ?? ''}
          onChange={(e) => actions.updateIngredient(l.id, { section: e.target.value || undefined })}
          disabled={!registered}
        >
          <option value="">Section…</option>
          {STORE_SECTIONS.map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
        <label title="Had or not, no amounts; listed under Staples to check before buying">
          <input type="checkbox" checked={l.staple} disabled={!registered || l.notListed} onChange={(e) => actions.updateIngredient(l.id, { staple: e.target.checked || undefined })} /> Staple
        </label>
        <label title="Leave it off the grocery list">
          <input type="checkbox" checked={l.notListed} disabled={!registered} onChange={(e) => actions.updateIngredient(l.id, { notListed: e.target.checked || undefined })} /> Hide
        </label>
        <a href={`/ingredients/${encodeURIComponent(l.id)}`}>{l.unconverted ? 'Add conversion' : 'Settings'}</a>
      </span>
    )
  }

  /** A line to buy, ticked off in the store. */
  const buyLine = (l) => (
    <li key={l.id} className={isTicked(l) ? 'done' : ''}>
      <label className="g-check">
        <input type="checkbox" checked={isTicked(l)} onChange={() => toggle(l)} />
        <span className="g-name">{l.name}</span>
      </label>
      <span className={`g-amount ${l.staple ? 'muted' : ''}`}>
        {l.amount || <span className="muted">as needed</span>}
        {l.detail && <span className="g-detail muted small">{l.detail}</span>}
      </span>
      <span className="muted small g-sources">{l.sources.join(', ')}</span>
      {editControls(l)}
    </li>
  )

  /** An ingredient the meals use, ticked when we have some; how much we have is edited right here. */
  const haveLine = (l) => {
    const items = stored(l.id)
    const counted = l.staple ? [] : items
    return (
      <li key={l.id} className={l.covered ? 'have' : ''}>
        <label className="g-check">
          <input type="checkbox" checked={items.length > 0} onChange={() => (items.length ? forget(l) : keep(l))} />
          <span className="g-name">{l.name}</span>
        </label>
        <span className="g-amount">{l.used || <span className="muted">as needed</span>}</span>
        <span className="g-have small">
          {l.staple && items.length ? (
            <a className="muted" href={placeHref(items[0].item.location)}>
              have it
            </a>
          ) : counted.length === 1 ? (
            <>
              <span className="muted">have </span>
              <AmountInput item={counted[0].item} onChange={(patch) => setItems((all) => all.map((it, i) => (i === counted[0].index ? { ...it, ...patch } : it)))} />
            </>
          ) : counted.length > 1 ? (
            <a className="muted" href="/storage">
              have {counted.map((s) => `${s.item.qty || '?'} ${s.item.unit ?? ''}`.trim()).join(' + ')}
            </a>
          ) : null}
        </span>
        <span className="muted small g-sources">{l.sources.join(', ')}</span>
        {editControls(l)}
      </li>
    )
  }

  const render = tab === 'buy' ? buyLine : haveLine
  const lineList = (lines) => <ul className={`grocery ${tab === 'buy' ? '' : 'have-list'} ${editing ? 'editing' : ''}`}>{lines.map(render)}</ul>
  const sections = (lines) => (
    <div className="grocery-section">
      {bySection(lines).map((g) => (
        <div key={g.key} className="store-section">
          <h3>{g.label}</h3>
          {lineList(g.lines)}
        </div>
      ))}
    </div>
  )
  const section = (title, lines, hint) => (
    <div className="grocery-section">
      <h3>
        {title} {hint && <span className="muted small">{hint}</span>}
      </h3>
      {lineList(lines)}
    </div>
  )

  return (
    <section>
      {weekNav}
      <CycleNotes meals={entries} days={cycleDays(cycle, settings, plan.days)} recipesById={recipesById} registry={registry} settings={settings} />
      <details className="small muted meals-included">
        <summary>
          From {entries.length} meal{entries.length === 1 ? '' : 's'}
        </summary>
        <ul>
          {entries.map((e) => (
            <li key={e.id}>
              {e.date ? formatDay(e.date) : 'Not on a day'}: {recipesById[e.recipeId]?.name ?? e.recipeId}
              {e.scale !== 1 && ` ×${e.scale}`}
              {e.sides?.length > 0 && ` with ${e.sides.map((s) => recipesById[s.recipeId]?.name ?? s.recipeId).join(', ')}`}
            </li>
          ))}
        </ul>
      </details>
      <nav className="subtabs" aria-label="Grocery list">
        {TABS.map(([t, label]) => (
          <button key={t} className={t === tab ? 'active' : ''} aria-current={t === tab ? 'page' : undefined} onClick={() => navigate(href(cycle, t), { replace: true })}>
            {label} <span className="muted small">{t === 'buy' ? all.length : uses.length}</span>
          </button>
        ))}
      </nav>
      <div className="toolbar">
        {tab === 'buy' && (
          <>
            <button className="primary" onClick={copy}>
              {copied ? 'Copied!' : tickedCount ? "Copy what's left" : 'Copy as text'}
            </button>
            <span className="muted small">
              {tickedCount} of {all.length} checked
            </span>
            {tickedCount > 0 && (
              <button className="link small" onClick={() => setTicks({})}>
                Uncheck all
              </button>
            )}
          </>
        )}
        <span className="spacer" />
        {tab === 'buy' &&
          (shopped ? (
            <span className="muted small">Storage updated for this trip</span>
          ) : (
            <button title="Set storage to what will be left over after this cycle's meals" onClick={doneShopping}>
              Done shopping
            </button>
          ))}
        <button aria-pressed={editing} className={editing ? 'on' : ''} onClick={() => setEditing((x) => !x)}>
          {editing ? 'Done editing' : 'Edit list'}
        </button>
      </div>
      {tab === 'buy' ? (
        <>
          {all.length === 0 && <p className="muted">Nothing to buy.</p>}
          {sections(list.groceries)}
          {list.pantry.length > 0 && section('Staples', list.pantry, '— check before buying')}
        </>
      ) : (
        sections(uses)
      )}
      {list.notListed.length > 0 && (
        <p className="muted small">
          Not listed: {list.notListed.map((l) => l.name).join(', ')}.{' '}
          {!editing && (
            <button className="link small" onClick={() => setEditing(true)}>
              Change
            </button>
          )}
        </p>
      )}
      {editing && list.notListed.length > 0 && section('Not listed', list.notListed)}
    </section>
  )
}

/** Thawing reminders and freshness problems for the cycle, so they're seen when shopping. */
function CycleNotes({ meals, days, recipesById, registry, settings }) {
  const { byMeal, thaw } = cycleWarnings({ meals, days, recipesById, registry, settings })
  const thawDays = Object.keys(thaw).sort()
  const stale = meals.filter((m) => byMeal[m.id])
  if (!thawDays.length && !stale.length) return null
  return (
    <div className="notice small cycle-notes">
      <strong>This cycle</strong>
      <ul>
        {thawDays.map((d) => (
          <li key={d}>
            ❄ {formatDay(d)}: {thaw[d].join('; ')}
          </li>
        ))}
        {stale.map((m) => (
          <li key={m.id}>
            ⚠ {mealName(m, recipesById)}: {byMeal[m.id].join(' ')}
          </li>
        ))}
      </ul>
    </div>
  )
}
