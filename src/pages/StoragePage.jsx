import { useEffect, useState } from 'react'
import { daysBetween, formatDay, isISODate, today } from '../lib/plan.js'
import { parseQuantity } from '../lib/quantity.js'
import { capitalize } from '../lib/recipe.js'
import { navigate } from '../lib/route.js'
import { KNOWN_UNITS } from '../lib/units.js'

// Where things are kept: [location saved on the item, label, tab in the URL].
export const LOCATIONS = [
  ['fridge', 'Fridge', 'fridge'],
  ['freezer', 'Freezer', 'freezer'],
  ['pantry', 'Pantry', 'pantry'],
  ['', 'Other', 'other'],
]

/**
 * What's already in the house (data/inventory.json), one tab per place it's
 * kept. The grocery list uses it before buying more. An item without an
 * amount is just a reminder and counts as none, except for staples, which
 * have no amounts at all: listed means we have it.
 */
export default function StoragePage({ inventory, registry, tab, actions }) {
  const [name, setName] = useState('')
  const [qty, setQty] = useState('')
  const [unit, setUnit] = useState('')
  const [location, label] = LOCATIONS.find((l) => l[2] === tab) ?? LOCATIONS[0]
  const now = today()
  const byName = new Map(Object.entries(registry.ingredients).map(([id, info]) => [info.name.toLowerCase(), id]))
  const pickedId = byName.get(name.trim().toLowerCase())
  const all = inventory.items.map((item, index) => ({ item, index, info: registry.ingredients[item.ingredientId] ?? { name: item.ingredientId } }))
  const here = (item) => (item.location ?? '') === location
  const counts = Object.fromEntries(LOCATIONS.map(([loc]) => [loc, all.filter(({ item }) => (item.location ?? '') === loc).length]))
  const items = all.filter(({ item }) => here(item)).sort((a, b) => a.info.name.localeCompare(b.info.name))
  const isStaple = (id) => !!registry.ingredients[id]?.staple
  // Staples (had or not) go below the things we count.
  const groups = [items.filter(({ item }) => !isStaple(item.ingredientId)), items.filter(({ item }) => isStaple(item.ingredientId))]
  const staple = isStaple(pickedId)
  // A staple is had or not, so it's listed once.
  const already = staple && inventory.items.some((item) => item.ingredientId === pickedId)

  const setItems = (fn) => actions.updateInventory((inv) => ({ ...inv, items: fn(inv.items) }))
  const update = (index, patch) => setItems((all) => all.map((it, i) => (i === index ? { ...it, ...patch } : it)))
  const remove = (index) => {
    const removed = inventory.items[index]
    setItems((all) => all.filter((_, i) => i !== index))
    actions.notify(`Removed ${registry.ingredients[removed.ingredientId]?.name ?? removed.ingredientId}.`, {
      undo: () => setItems((all) => [...all.slice(0, index), removed, ...all.slice(index)]),
    })
  }

  function add(e) {
    e.preventDefault()
    if (!pickedId || already) return
    const item = staple ? { ingredientId: pickedId, location, added: now } : { ingredientId: pickedId, qty: qty.trim(), unit: unit.trim(), location, added: now }
    setItems((all) => [...all, item])
    setName('')
    setQty('')
    setUnit('')
  }

  return (
    <section className="storage">
      <nav className="subtabs" aria-label="Where it's kept">
        {LOCATIONS.map(([loc, text, slug]) => (
          <button
            key={slug}
            className={loc === location ? 'active' : ''}
            aria-current={loc === location ? 'page' : undefined}
            onClick={() => navigate(`/storage/${slug}`, { replace: true })}
          >
            {text} <span className="muted small">{counts[loc]}</span>
          </button>
        ))}
      </nav>
      <datalist id="storage-ingredients">
        {Object.values(registry.ingredients)
          .map((i) => i.name)
          .sort()
          .map((n) => (
            <option key={n} value={n} />
          ))}
      </datalist>
      <datalist id="storage-units">
        {KNOWN_UNITS.filter(Boolean).map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>
      <form className="toolbar storage-add" onSubmit={add}>
        <input list="storage-ingredients" placeholder={`Add to ${label.toLowerCase()}…`} aria-label="Ingredient" value={name} onChange={(e) => setName(e.target.value)} />
        {!staple && (
          <>
            <input className="num" placeholder="Amount" aria-label="Amount" title="Blank counts as none" value={qty} onChange={(e) => setQty(e.target.value)} />
            <input className="unit" list="storage-units" placeholder="each" aria-label="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} />
          </>
        )}
        <button className="primary" disabled={!pickedId || already}>
          Add
        </button>
        {name.trim() && !pickedId && <span className="field-warning">Pick an ingredient from the list (add new ones through a recipe).</span>}
      </form>

      {items.length === 0 ? (
        <p className="muted">Nothing here.</p>
      ) : (
        <table className="storage-table">
          <thead>
            <tr>
              <th>Ingredient</th>
              <th>Amount</th>
              <th>Move to</th>
              <th>Added</th>
              <th>Keeps</th>
              <th />
            </tr>
          </thead>
          {groups.map(
            (group, g) =>
              group.length > 0 && (
                <tbody key={g}>
                  {g === 1 && groups[0].length > 0 && (
                    <tr className="group">
                      <th colSpan={6}>Staples</th>
                    </tr>
                  )}
                  {group.map(({ item, index, info }) => (
                    <tr key={`${item.ingredientId}-${index}`}>
                      <td>
                        <a href={`/ingredients/${encodeURIComponent(item.ingredientId)}`}>{capitalize(info.name)}</a>
                      </td>
                      <td>
                        {isStaple(item.ingredientId) ? <span className="muted">have it</span> : <AmountInput item={item} onChange={(patch) => update(index, patch)} />}
                      </td>
                      <td>
                        <select aria-label={`Move ${info.name} to`} value={item.location ?? ''} onChange={(e) => update(index, { location: e.target.value })}>
                          {LOCATIONS.map(([v, text]) => (
                            <option key={v} value={v}>
                              {text}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input
                          type="date"
                          aria-label={`When ${info.name} was added`}
                          value={item.added ?? ''}
                          onChange={(e) => update(index, { added: isISODate(e.target.value) ? e.target.value : undefined })}
                        />
                      </td>
                      <td className="small">
                        <Freshness item={item} info={info} now={now} />
                      </td>
                      <td>
                        <button onClick={() => remove(index)}>Remove</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              ),
          )}
        </table>
      )}
    </section>
  )
}

/** Amount and unit, saved on blur so typing "1 1/2" doesn't save "1 1". */
export function AmountInput({ item, onChange }) {
  const [qty, setQty] = useState(item.qty ?? '')
  const [unit, setUnit] = useState(item.unit ?? '')
  useEffect(() => {
    setQty(item.qty ?? '')
    setUnit(item.unit ?? '')
  }, [item.qty, item.unit])
  const bad = String(qty).trim() && parseQuantity(qty) == null
  const commit = () => {
    if (bad) return
    if (qty.trim() !== (item.qty ?? '') || unit.trim() !== (item.unit ?? '')) onChange({ qty: qty.trim(), unit: unit.trim() })
  }
  return (
    <span className="amount-input" onBlur={commit}>
      <input className={`num ${bad ? 'invalid' : ''}`} aria-label="Amount" placeholder="?" value={qty} onChange={(e) => setQty(e.target.value)} />
      <input className="unit" list="storage-units" aria-label="Unit" placeholder="each" value={unit} onChange={(e) => setUnit(e.target.value)} />
      {!String(qty).trim() && <span className="muted small"> counts as none</span>}
    </span>
  )
}

function Freshness({ item, info, now }) {
  if (!info.shelfLifeDays) return <span className="muted">—</span>
  if (item.location === 'freezer') return <span className="muted">frozen</span>
  if (!item.added) return <span className="muted">{info.shelfLifeDays} days</span>
  const left = info.shelfLifeDays - daysBetween(item.added, now)
  if (left < 0)
    return (
      <span className="warn" title={`Added ${formatDay(item.added)}, keeps ${info.shelfLifeDays} days`}>
        ⚠ {-left} day{left === -1 ? '' : 's'} past
      </span>
    )
  return <span title={`Added ${formatDay(item.added)}, keeps ${info.shelfLifeDays} days`}>{left === 0 ? 'use today' : `${left} day${left === 1 ? '' : 's'} left`}</span>
}
