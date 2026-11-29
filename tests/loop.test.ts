import { expect, test } from 'vitest'
import { createStore, setMode, type Store } from '../src/state'
import type { Action } from '../src/twin/session'
import { loopModel } from '../src/ui/loop'
import { memoryStorage } from './storage'

const open = () => createStore(memoryStorage(), () => 'now')
const act = (store: Store, ...actions: Action[]) => actions.forEach((a) => store.dispatch(a))
const links = (store: Store) => Object.fromEntries(loopModel(store.get()).links.map((l) => [`${l.from}>${l.to}`, l.state]))
const tick: Action = { type: 'tick' }

test('Modeling: current→twin, twin→decision and decision→laser are broken; twin and decision inactive', () => {
  const m = loopModel(open().get())
  expect(links(open())).toMatchObject({ 'current>twin': 'broken', 'twin>decision': 'broken', 'decision>laser': 'broken', 'laser>antenna': 'idle', 'antenna>current': 'idle' })
  expect(m.steps.map((s) => [s.id, s.inactive])).toEqual([['laser', false], ['antenna', false], ['current', false], ['twin', true], ['decision', true]])
  expect(m.steps.map((s) => s.label)).toEqual(['Laser', 'Antenna', 'Photocurrent', 'Twin model', 'Decision'])
  expect(m.steps[0]!.value).toContain('1177 nm'); expect(m.steps[1]!.value).toContain('10 nm')
  expect(m.message).toBe('No physical antenna connected. This is a digital model.')
})

test('Experimental disconnected: broken; running: active; after a correction: decision→laser active on that tick only', () => {
  const store = open(); setMode(store, 'experimental')
  expect(Object.values(links(store))).toEqual(Array(5).fill('broken'))
  expect(loopModel(store.get()).message).toContain('Mock hardware')
  act(store, { type: 'connect' }, tick, { type: 'start' }, tick)
  expect(links(store)).toEqual({ 'laser>antenna': 'active', 'antenna>current': 'active', 'current>twin': 'active', 'twin>decision': 'active', 'decision>laser': 'idle' })
  act(store, { type: 'disturb', ceo: 8 }, tick)
  expect(links(store)['decision>laser']).toBe('active')
  act(store, tick)
  expect(links(store)['decision>laser']).toBe('idle')
})

test('Safe Pause: decision→laser blocked', () => {
  const store = open(); setMode(store, 'experimental')
  act(store, { type: 'connect' }, tick, { type: 'start' }, { type: 'disturb', loss: 35 }, tick)
  expect(links(store)['decision>laser']).toBe('blocked')
  expect(loopModel(store.get()).steps[4]!.value).toBe('Safe Pause')
})

test('no NaN or empty value in any state', () => {
  const store = open()
  const check = () => loopModel(store.get()).steps.forEach((s) => { expect(s.value).toBeTruthy(); expect(`${s.value} ${s.status}`).not.toMatch(/NaN|undefined/) })
  check(); setMode(store, 'experimental'); check()
  for (const a of [{ type: 'connect' }, tick, { type: 'start' }, { type: 'disturb', loss: 100 }, tick] as Action[]) { act(store, a); check() }
})
