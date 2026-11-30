import test from 'node:test'
import assert from 'node:assert/strict'
import { codeCountdown, alertsLabel } from '../src/renderer/lib/phone'

test('codeCountdown formats minutes and seconds remaining', () => {
  assert.equal(codeCountdown(1_000_000 + 599_000, 1_000_000), '9:59')
  assert.equal(codeCountdown(1_000_000 + 600_000, 1_000_000), '10:00')
  assert.equal(codeCountdown(1_000_000 + 5_000, 1_000_000), '0:05')
})
test('codeCountdown is 0:00 once expired', () => {
  assert.equal(codeCountdown(5, 10), '0:00')
  assert.equal(codeCountdown(10, 10), '0:00')
})
test('alertsLabel pluralises', () => {
  assert.equal(alertsLabel(0), 'No phones receiving alerts yet')
  assert.equal(alertsLabel(1), '1 phone receiving alerts')
  assert.equal(alertsLabel(3), '3 phones receiving alerts')
})
