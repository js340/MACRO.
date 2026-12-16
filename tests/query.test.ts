import test from 'node:test'
import assert from 'node:assert/strict'
import { brandQuery } from '../src/lib/query.ts'

test('each word can match the name or the brand, for any brand', () => {
  assert.equal(brandQuery('Tesco chicken sandwich'),
    '("Tesco"^4 OR brands:"xx:tesco") ("chicken"^4 OR brands:"xx:chicken") ("sandwich"^4 OR brands:"xx:sandwich")')
  assert.equal(brandQuery("Sainsbury's wrap"), `("Sainsbury's"^4 OR brands:"xx:sainsbury-s") ("wrap"^4 OR brands:"xx:wrap")`)
  assert.equal(brandQuery('M&S  crisps!'), '("M&S"^4 OR brands:"xx:m-s") ("crisps"^4 OR brands:"xx:crisps")')
  assert.equal(brandQuery('Müller "corner"'), '("Müller"^4 OR brands:"xx:muller") ("corner"^4 OR brands:"xx:corner")')
  assert.equal(brandQuery('  '), '')
})
