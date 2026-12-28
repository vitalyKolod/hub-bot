import test from 'node:test'
import assert from 'node:assert/strict'
import { packPatterns } from '../src/api/library.js'
import { libraryThemes, mergeThemes, themeKey, validTheme } from '../web/lib/library-themes.js'

test('library search keeps title words and literal source URLs independent of themes', () => {
  assert.ok(packPatterns('snow woods').every(pattern => pattern.test('Snow Woods')))
  const url = 'https://example.org/pack?a=1+b&c=2'
  const patterns = packPatterns(url)
  assert.equal(patterns.length, 1)
  assert.ok(patterns[0]?.test(url))
  assert.ok(!patterns[0]?.test(url.replace('+', '')))
  assert.deepEqual(libraryThemes, ['Природа', 'Рождество', 'Зима', 'Причастие', 'Весёлые'])
})

test('new themes reuse existing labels and reject invalid filter values', () => {
  assert.deepEqual(mergeThemes(['  веселые ', 'Весёлые', 'Море   и горы', 'море и горы']), ['Весёлые', 'Море и горы'])
  assert.deepEqual(mergeThemes(['НЕБО'], ['Небо']), ['Небо'])
  for (const name of ['', ' all ', '☁', 'а'.repeat(41), null, {}]) assert.equal(validTheme(name), false)
  assert.ok(validTheme('Небо'))
})

test('theme comparisons ignore whitespace, case and decomposed ё', () => {
  assert.equal(themeKey('  ВЕСЁЛЫЕ   Дни '), themeKey('Веселые дни'))
  assert.equal(mergeThemes(['Зима', ' зИМА ']).length, 1)
  assert.notEqual(themeKey('Зима'), themeKey('Зимний лес'))
})
