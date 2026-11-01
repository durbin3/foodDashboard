import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leftoversToPlace, mealServings } from './meals.js'

test('a main that makes more than a dinner has leftover nights', () => {
  const s = mealServings({ scale: 1 }, { servings: 6 })
  assert.equal(s.nights, 3)
  assert.equal(s.leftovers, 2)
})

test('desserts make no leftover nights, however many they make', () => {
  const cookies = { category: 'dessert', servings: 36 }
  const s = mealServings({ scale: 1 }, cookies)
  assert.equal(s.nights, 1)
  assert.equal(s.leftovers, 0)
  assert.equal(s.spare, 0)
  assert.equal(leftoversToPlace({ scale: 2 }, cookies), 0)
})
