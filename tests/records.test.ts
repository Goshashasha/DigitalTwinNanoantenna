import { expect, test } from 'vitest'
import { DEFAULT_DESIGN as D, DEFAULT_SCENARIO as S } from '../src/physics/types'
import { designFile, loadPrefs, loadRecords, nextAssetId, parseDesign, parseRecord, savePrefs, saveRecord } from '../src/storage/records'
import { createRecord, createSession, reduce, type Action } from '../src/twin/session'
import { memoryStorage } from './storage'

const KEY = 'phz-assets-v2'
const usedRecord = (id = 'ANT-001') =>
  ([{ type: 'controls', patch: { targetCeo: 120, tolCep: 7 } }, { type: 'connect' }, { type: 'tick' }, { type: 'start' },
    { type: 'disturb', ceo: 8, loss: 20 }, { type: 'tick' }, { type: 'tick' }] as Action[])
    .reduce((s, a) => reduce(s, a, 'now'), createSession(createRecord(id, { ...D, gap: 14, material: 'Cu' }))).record

test('round trip of a record with events, history, controls and corrections', () => {
  const st = memoryStorage()
  const record = usedRecord()
  expect(record.corrections).toBe(1); expect(record.history.length).toBeGreaterThan(1)
  expect(saveRecord(st, record)).toBe(record)
  expect(loadRecords(st).records['ANT-001']).toEqual(record)
  expect(parseRecord(JSON.parse(JSON.stringify(record)))).toEqual({ ok: true, value: record })
})

test('ANT-001 and ANT-002 always exist', () => {
  const { records, ok } = loadRecords(memoryStorage())
  expect(ok).toBe(true); expect(Object.keys(records)).toEqual(['ANT-001', 'ANT-002'])
  expect(records['ANT-002']).toEqual(createRecord('ANT-002', D))
})

test.each(['{', 'null', '[]', '"text"', '42', '{"ANT-001":null}', '{"ANT-001":[]}', '{"ANT-001":{"id":"ANT-001"}}'])(
  'corrupt storage %s: startup works', (raw) => {
    const st = memoryStorage({ [KEY]: raw })
    const { records, ok } = loadRecords(st)
    expect(ok).toBe(true); expect(records['ANT-001']).toEqual(createRecord('ANT-001', D))
    expect(saveRecord(st, usedRecord())).not.toBeNull()
    expect(loadRecords(st).records['ANT-001']!.corrections).toBe(1)
  })

test('wrong types: good records survive, bad ones are dropped', () => {
  const good = usedRecord('ANT-007')
  const bad = [
    { sensitivity: '80' }, { sensitivity: null }, { safePause: 'no' }, { design: { ...D, gap: 'wide' } }, { controls: undefined },
    { controls: { ...good.controls, tolCep: 999 } }, { controls: { ...good.controls, warn: 50, critical: 20 } }, { history: {} }, { events: null }, { id: 'ANT-999' },
  ].map((patch, i) => [`ANT-0${10 + i}`, { ...good, id: `ANT-0${10 + i}`, ...patch }] as const)
  const st = memoryStorage({ [KEY]: JSON.stringify({ 'ANT-007': good, ...Object.fromEntries(bad), __proto__x: good }) })
  expect(Object.keys(loadRecords(st).records)).toEqual(['ANT-001', 'ANT-002', 'ANT-007'])
})

test('a damaged log entry is dropped without losing the record or its Safe Pause', () => {
  const record = { ...usedRecord(), safePause: true }
  const damaged = { ...record, events: [...record.events, null, { text: 3 }], history: [...record.history, 'x'] }
  const st = memoryStorage({ [KEY]: JSON.stringify({ 'ANT-001': damaged }) })
  expect(loadRecords(st).records['ANT-001']).toEqual(record)
})

test('a Safe Pause saved by another tab is not erased, except by service', () => {
  const st = memoryStorage()
  const paused = { ...createRecord('ANT-001', D), safePause: true, sensitivity: 60 }
  saveRecord(st, paused)
  const stale = createRecord('ANT-001', D)
  expect(saveRecord(st, stale)).toEqual(paused)
  expect(loadRecords(st).records['ANT-001']!.safePause).toBe(true)
  expect(saveRecord(st, stale, { serviced: true })).toBe(stale)
  expect(loadRecords(st).records['ANT-001']!.safePause).toBe(false)
})

test('storage that throws on get or set: ok false, saveRecord null, no exception', () => {
  const boom = () => { throw new Error('blocked') }
  for (const st of [{ ...memoryStorage(), getItem: boom }, { ...memoryStorage(), setItem: boom }, null]) {
    expect(loadRecords(st as Storage | null).ok).toBe(false)
    expect(loadRecords(st as Storage | null).records['ANT-001']).toBeDefined()
    expect(saveRecord(st as Storage | null, createRecord('ANT-001', D))).toBeNull()
    expect(() => savePrefs(st as Storage | null, loadPrefs(st as Storage | null))).not.toThrow()
  }
})

test('TRAINING is never written', () => {
  const st = memoryStorage()
  const training = { ...createRecord('TRAINING', D), safePause: true }
  expect(saveRecord(st, training)).toBe(training)
  expect(st.getItem(KEY)).toBeNull()
})

test('v1 key untouched', () => {
  const st = memoryStorage({ 'phz-assets-v1': '{"ANT-001":{"health":1}}' })
  loadRecords(st); saveRecord(st, usedRecord()); savePrefs(st, loadPrefs(st))
  expect(st.getItem('phz-assets-v1')).toBe('{"ANT-001":{"health":1}}')
})

test('preferences round trip, bad parts fall back to defaults', () => {
  const st = memoryStorage()
  expect(loadPrefs(st)).toEqual({ design: D, scenario: S, panel: 'tutorial', folded: [], tutorialsDone: [], moreOpen: [], introSeen: false })
  const prefs = { design: { ...D, gap: 25 }, scenario: { wear: 40, pulses: 12 }, panel: null, folded: ['scene' as const], tutorialsDone: ['basics' as const], moreOpen: ['modeling-laser'], introSeen: true }
  savePrefs(st, prefs); expect(loadPrefs(st)).toEqual(prefs)
  st.setItem('phz-prefs-v1', JSON.stringify({ design: { gap: null }, scenario: prefs.scenario, panel: 'nowhere', folded: ['all', 3, 'charts', 'loop'], tutorialsDone: ['drift', 4, 'x'], moreOpen: [3, 'a'], introSeen: 'yes' }))
  expect(loadPrefs(st)).toEqual({ design: D, scenario: prefs.scenario, panel: 'tutorial', folded: ['loop', 'charts'], tutorialsDone: ['drift'], moreOpen: ['a'], introSeen: false })
  st.setItem('phz-prefs-v1', 'null'); expect(loadPrefs(st).design).toEqual(D)
})

const refused: [unknown, string][] = [
  [[], 'design'], [null, 'design'], ['x', 'design'], [{ design: { gap: 'NaN' } }, 'design.gap'], [{ design: { ...D, gap: 2 } }, 'design.gap'],
  [{ design: { ...D, material: 'Fe' } }, 'design.material'],
  [{ design: { ...D, thickness: 2 } }, 'design.thickness'], [{ design: { ...D, thickness: null } }, 'design.thickness'], [createRecord('ANT-001', D), 'This file is an antenna record'],
]
test.each(refused)('parseDesign refuses %o with the faulty field in the reason', (input, expected) => {
  const result = parseDesign(input)
  expect(result.ok).toBe(false)
  if (!result.ok) expect(result.reason).toContain(expected)
})

test('parseDesign names a faulty scenario field', () => {
  const result = parseDesign({ design: D, scenario: { wear: 120, pulses: 1e9 } })
  expect(!result.ok && result.reason).toContain('scenario.wear')
  const pulses = parseDesign({ design: D, scenario: { wear: 0, pulses: 'many' } })
  expect(!pulses.ok && pulses.reason).toContain('scenario.pulses')
})

test('parseDesign reads an exported design file back', () => {
  const design = { ...D, gap: 17, cep: -90, material: 'Al' as const }, scenario = { wear: 40, pulses: 9.3 }
  const file = designFile(design, scenario)
  expect(file).toEqual({ design, scenario: { wear: 40, pulses: 10 ** 9.3 }, prototype: true })
  expect(parseDesign(JSON.parse(JSON.stringify(file)))).toEqual({ ok: true, value: { design, scenario } })
})

test('stage A record and design file without thickness load with 20', () => {
  const { thickness: _t, ...old } = { ...D, gap: 14 }
  const record = { ...usedRecord(), design: old }
  const st = memoryStorage({ [KEY]: JSON.stringify({ 'ANT-001': record }), 'phz-prefs-v1': JSON.stringify({ design: old }) })
  expect(loadRecords(st).records['ANT-001']!.design).toEqual({ ...old, thickness: 20 })
  expect(loadRecords(st).records['ANT-001']!.corrections).toBe(1)
  expect(loadPrefs(st).design).toEqual({ ...old, thickness: 20 })
  expect(parseDesign({ design: old, scenario: { wear: 0, pulses: 1e9 } })).toMatchObject({ ok: true, value: { design: { gap: 14, thickness: 20 } } })
})

test('records and design files without an index load with 1.27, and a wrong one is refused', () => {
  const { index: _i, ...old } = { ...D, gap: 14 }
  const record = { ...usedRecord(), design: old }
  const st = memoryStorage({ [KEY]: JSON.stringify({ 'ANT-001': record }), 'phz-prefs-v1': JSON.stringify({ design: old }) })
  expect(loadRecords(st).records['ANT-001']!.design).toEqual({ ...old, index: 1.27 })
  expect(loadPrefs(st).design).toEqual({ ...old, index: 1.27 })
  expect(parseDesign({ design: old, scenario: { wear: 0, pulses: 1e9 } })).toMatchObject({ ok: true, value: { design: { gap: 14, index: 1.27 } } })
  const wrong = parseDesign({ design: { ...D, index: 0.5 }, scenario: { wear: 0, pulses: 1e9 } })
  expect(!wrong.ok && wrong.reason).toContain('design.index')
  expect(parseDesign({ design: { ...D, index: 1.8 }, scenario: { wear: 0, pulses: 1e9 } })).toMatchObject({ ok: true, value: { design: { index: 1.8 } } })
})

test('nextAssetId', () => {
  expect(nextAssetId(['ANT-001', 'ANT-002'])).toBe('ANT-003')
  expect(nextAssetId(['ANT-009', 'x'])).toBe('ANT-010')
})
