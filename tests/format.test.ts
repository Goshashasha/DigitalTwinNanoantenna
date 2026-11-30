import { expect, test } from 'vitest'
import { formatCurrent, formatNumber, formatPower, formatShare } from '../src/ui/format'

test.each([[865.04, '865 pA'], [0.0948, '94.8 fA'], [0.000279, '279 aA'], [5e-7, 'below 1 aA'], [0, '0 pA'], [1840, '1.84 nA'], [-0.0948, '−94.8 fA']])(
  '%f pA reads %s', (value, text) => expect(formatCurrent(value)).toBe(text))

test('the unit follows the rounded value', () => {
  expect(formatCurrent(999.96)).toBe('1 nA')
  expect(formatCurrent(0.99996)).toBe('1 pA')
  expect(formatCurrent(-5e-7)).toBe('below 1 aA')
  expect(formatCurrent(1e-6)).toBe('1 aA')
})

test('shares: percent, or a power of ten beside the literature', () => {
  expect([formatShare(0.19), formatShare(1.087e-4), formatShare(1e-9), formatShare(0)]).toEqual(['19 %', '0.011 %', 'below 0.001 %', '0 %'])
  expect([formatPower(1.087e-4), formatPower(0.19), formatPower(9.99e-6), formatPower(0)]).toEqual(['1.1 × 10⁻⁴', '1.9 × 10⁻¹', '1.0 × 10⁻⁵', '0'])
})

test('plain numbers keep any size', () => {
  expect([formatNumber(0), formatNumber(-0), formatNumber(4970), formatNumber(-12345), formatNumber(2.5e-30)])
    .toEqual(['0', '0', '4970', '-1.2e+4', '2.5e-30'])
})
