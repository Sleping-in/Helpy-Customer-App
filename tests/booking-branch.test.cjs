const assert = require('node:assert/strict')
const test = require('node:test')
const { savedAddressCoordinates, selectBookingBranch } = require('../src/lib/distance.ts')

const origin = { latitude: 25.31, longitude: 51.52 }
const first = { id: 14, name: 'First branch', address: 'Al Wakrah', latitude: 25.16, longitude: 51.6, price_minor: 6000, duration_minutes: 30 }
const closest = { id: 22, name: 'Closest branch', address: 'West Bay', latitude: '25.3140', longitude: '51.5200', price_minor: 7000, duration_minutes: 45 }

test('defaults to the closest available branch and returns that branch’s rate and duration', () => {
  assert.equal(selectBookingBranch([first, closest], 0, origin), closest)
})

test('keeps a chosen branch as long as the cart is offered there', () => {
  assert.equal(selectBookingBranch([first, closest], first.id, origin), first)
  assert.equal(selectBookingBranch([closest], first.id, origin), closest)
})

test('skips invalid coordinates and keeps API order if distance is unavailable', () => {
  const unknown = { ...first, latitude: null, longitude: null }
  const placeholder = { ...first, latitude: 0, longitude: 0 }
  assert.equal(selectBookingBranch([unknown, placeholder, closest], 0, origin), closest)
  assert.equal(selectBookingBranch([unknown, placeholder], 0, origin), unknown)
  assert.equal(selectBookingBranch([first, closest], 0), first)
  assert.equal(selectBookingBranch([], first.id, origin), undefined)
})

test('accepts saved address coordinates from the older and nested response formats', () => {
  const address = { id: '1', title: 'Home', address: 'Doha', isDefault: true }
  assert.deepEqual(savedAddressCoordinates({ ...address, raw: { latitute: '25.31', longitude: '51.52' } }), origin)
  assert.deepEqual(savedAddressCoordinates({ ...address, raw: { location: { lat: 25.31, lng: 51.52 } } }), origin)
})
