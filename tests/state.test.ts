import { expect, test } from 'vitest'
import { DEFAULT_DESIGN } from '../src/physics/types'
import { activeResult, createStore, onExternalChange, registerDesign, selectAsset, setMode, type Store } from '../src/state'
import { loadRecords, saveRecord } from '../src/storage/records'
import { createRecord, type Action } from '../src/twin/session'
import { memoryStorage } from './storage'

const open = (st: Storage | null = memoryStorage()) => createStore(st, () => 'now')
const act = (store: Store, ...actions: Action[]) => actions.forEach((a) => store.dispatch(a))
const tick: Action = { type: 'tick' }
function running(st: Storage = memoryStorage()) {
  const store = open(st)
  setMode(store, 'experimental'); act(store, { type: 'connect' }, tick, { type: 'start' })
  return store
}
const pause = (store: Store) => act(store, { type: 'disturb', loss: 35 }, tick)
const stored = (st: Storage, id = 'ANT-001') => loadRecords(st).records[id]!

test('Experimental then Modeling keeps the Modeling design, with a saved antenna of another design', () => {
  const st = memoryStorage()
  saveRecord(st, createRecord('ANT-001', { ...DEFAULT_DESIGN, gap: 30 }))
  const store = open(st)
  store.set({ design: { ...store.get().design, gap: 15 } })
  expect(activeResult(store.get()).effectiveGap).toBe(15)
  setMode(store, 'experimental')
  expect(activeResult(store.get()).effectiveGap).toBe(30)
  setMode(store, 'modeling')
  expect(store.get().design.gap).toBe(15)
  expect(open(st).get().design.gap).toBe(15)
})

test('activeResult is memoized and ignores wear in Experimental', () => {
  const store = open()
  expect(activeResult(store.get())).toBe(activeResult(store.get()))
  store.set({ scenario: { wear: 80, pulses: 9 } })
  expect(activeResult(store.get()).effectiveGap).toBeGreaterThan(10)
  setMode(store, 'experimental')
  expect(activeResult(store.get()).effectiveGap).toBe(10)
})

test('switching antenna stops and saves, and never carries a Safe Pause', () => {
  const st = memoryStorage()
  const store = running(st)
  act(store, tick, tick)
  selectAsset(store, 'ANT-002')
  expect(store.get().session.record.id).toBe('ANT-002'); expect(store.get().session.status).toBe('disconnected')
  expect(stored(st).events[0]!.kind).toBe('stop'); expect(stored(st).totalPulses).toBe(1.56e8)
  selectAsset(store, 'ANT-001'); act(store, { type: 'connect' }, tick, { type: 'start' }); pause(store)
  expect(store.get().session.status).toBe('safe-pause')
  selectAsset(store, 'ANT-002')
  expect(store.get().session.status).toBe('disconnected'); expect(store.get().session.record.safePause).toBe(false)
})

test('Safe Pause survives mode change, antenna change and a new store on the same storage', () => {
  const st = memoryStorage()
  const store = running(st); pause(store)
  setMode(store, 'modeling'); setMode(store, 'experimental')
  expect(store.get().session.status).toBe('safe-pause')
  selectAsset(store, 'ANT-002'); selectAsset(store, 'ANT-001')
  expect(store.get().session.status).toBe('safe-pause')
  const again = open(st); setMode(again, 'experimental')
  expect(again.get().session.status).toBe('safe-pause')
  act(again, { type: 'service' }, tick)
  expect(again.get().session.status).toBe('ready'); expect(stored(st).safePause).toBe(false)
})

test('Safe Pause survives without storage, inside the same page', () => {
  const store = open(null); expect(store.get().storageOk).toBe(false)
  setMode(store, 'experimental'); act(store, { type: 'connect' }, tick, { type: 'start' }); pause(store)
  setMode(store, 'modeling'); selectAsset(store, 'ANT-002'); setMode(store, 'experimental'); selectAsset(store, 'ANT-001')
  expect(store.get().session.status).toBe('safe-pause')
})

test('leaving during calibration: the new session does not become ready by itself', () => {
  const store = open(); setMode(store, 'experimental'); act(store, { type: 'connect' })
  setMode(store, 'modeling'); setMode(store, 'experimental'); act(store, tick, tick)
  expect(store.get().session.status).toBe('disconnected')
  expect(store.get().session.record.history).toHaveLength(0)
})

test('selectAsset is refused while calibrating', () => {
  const store = open(); setMode(store, 'experimental'); act(store, { type: 'connect' })
  selectAsset(store, 'ANT-002')
  expect(store.get().session.record.id).toBe('ANT-001'); expect(store.get().session.status).toBe('calibrating')
})

test('event log, corrections, targets and tolerances come back with the antenna', () => {
  const st = memoryStorage()
  const store = running(st)
  act(store, { type: 'controls', patch: { targetCeo: 120, tolCep: 9 } }, tick)
  const before = store.get().session.record
  expect(before.corrections).toBe(1)
  selectAsset(store, 'ANT-002'); selectAsset(store, 'ANT-001')
  const back = store.get().session.record
  expect(back.controls).toEqual(before.controls); expect(back.corrections).toBe(1)
  expect(back.events.map((e) => e.kind)).toEqual(['stop', ...before.events.map((e) => e.kind)])
})

test('changed targets are in storage right away', () => {
  const st = memoryStorage()
  const store = open(st); setMode(store, 'experimental')
  act(store, { type: 'controls', patch: { targetCep: 45 } })
  expect(stored(st).controls.targetCep).toBe(45)
})

test('running pulses are saved at least every 10 ticks', () => {
  const st = memoryStorage()
  const store = running(st)
  for (let i = 0; i < 10; i++) act(store, tick)
  expect(stored(st).totalPulses).toBe(7.8e8)
})

test('a Safe Pause from another tab wins over a later save', () => {
  const st = memoryStorage()
  const first = running(st)
  const second = running(st); pause(second)
  act(first, { type: 'stop' })
  expect(first.get().session.status).toBe('safe-pause'); expect(stored(st).safePause).toBe(true)
  expect(first.get().notice).toContain('another tab')
})

test('a change of the active antenna in another tab resets the session, other antennas do not', () => {
  const st = memoryStorage()
  const store = running(st); act(store, tick, tick)
  saveRecord(st, { ...createRecord('ANT-002', DEFAULT_DESIGN), corrections: 4 })
  onExternalChange(store, loadRecords(st).records)
  expect(store.get().session.status).toBe('running'); expect(store.get().notice).toBeNull()
  expect(store.get().records['ANT-002']!.corrections).toBe(4)
  saveRecord(st, { ...stored(st), corrections: 7 })
  onExternalChange(store, loadRecords(st).records)
  expect(store.get().session.status).toBe('disconnected'); expect(store.get().session.record.corrections).toBe(7)
  expect(store.get().notice).toBe('This antenna was changed in another tab. Connect again.')
})

test('registerDesign creates ANT-003 with the Modeling design and opens it', () => {
  const st = memoryStorage()
  const store = open(st)
  store.set({ design: { ...store.get().design, gap: 22 } })
  expect(registerDesign(store)).toBe('ANT-003')
  expect(store.get().mode).toBe('experimental'); expect(store.get().session.record.id).toBe('ANT-003')
  expect(stored(st, 'ANT-003').design.gap).toBe(22); expect(store.get().records['ANT-003']).toBeDefined()
})

test('loss is in storage right after disturb', () => {
  const st = memoryStorage()
  const store = running(st); act(store, { type: 'disturb', loss: 12 })
  expect(stored(st).sensitivity).toBe(88)
})

test('preferences are saved as they change', () => {
  const st = memoryStorage()
  open(st).set({ moreOpen: ['modeling-laser'], introSeen: true })
  const again = open(st).get()
  expect(again.moreOpen).toEqual(['modeling-laser']); expect(again.introSeen).toBe(true); expect(again.introOpen).toBe(false)
})
