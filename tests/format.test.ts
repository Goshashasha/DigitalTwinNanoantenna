import { expect, test } from 'vitest'
import { formatCurrent } from '../src/ui/format'

test.each([[865.04, '865 pA'], [0.0948, '94.8 fA'], [0.000279, '279 aA'], [5e-7, 'below 1 aA'], [0, '0 pA'], [1840, '1.84 nA'], [-0.0948, '−94.8 fA']])(
  '%f pA reads %s', (value, text) => expect(formatCurrent(value)).toBe(text))

test('the unit follows the rounded value', () => {
  expect(formatCurrent(999.96)).toBe('1 nA')
  expect(formatCurrent(0.99996)).toBe('1 pA')
  expect(formatCurrent(-5e-7)).toBe('below 1 aA')
  expect(formatCurrent(1e-6)).toBe('1 aA')
})
