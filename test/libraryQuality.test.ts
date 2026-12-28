import test from 'node:test'
import assert from 'node:assert/strict'
import { qualityMatch } from '../src/api/library.js'
import { packAvailability, packQualities } from '../web/lib/request-formats.js'

test('quality preview counts resolutions once across codecs and puts common sizes first', () => {
  assert.deepEqual(packQualities(['H.265 · Double Wide', 'H.265 · 4K', 'H.264 · FullHD', 'H.265 · FullHD', 'H.264 · Triple Wide']),
    ['Full HD', '4K', 'Double Wide', 'Triple Wide'])
  assert.deepEqual(packQualities(['ProRes · 4K', 'Кадры · 4K JPEG']), ['4K'])
  assert.deepEqual(packQualities(), [])
})

test('quality filter includes both codecs and only uses legacy labels when formats are missing', () => {
  const match = qualityMatch('Full HD').$or.find(item => item.product === 'procontent')
  assert.deepEqual(match?.$or[0]?.formats?.$in, ['H.265 · FullHD', 'H.264 · FullHD'])
  const legacy = match?.$or[1]
  assert.equal(legacy?.formats, null)
  const links = [{ label: ' h.264 · fullhd ' }]
  assert.ok(legacy?.['links.label']?.$in.some(pattern => pattern.test(links[0]!.label)))
  assert.deepEqual(packQualities(packAvailability({product:'procontent', links}).formats), ['Full HD'])
  assert.deepEqual(packQualities(packAvailability({product:'procontent', links, formats:[]}).formats), [])
  assert.throws(() => qualityMatch('.*'), /Проверь качество/)
})
