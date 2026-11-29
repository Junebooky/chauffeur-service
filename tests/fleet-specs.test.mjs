import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import test from 'node:test'

const root = resolve(import.meta.dirname, '..')
const read = (path) => readFileSync(join(root, path), 'utf8')
const fleet = read('src/FleetSection.tsx')
const css = read('src/styles.css')
const beam = read('src/components/ui/BorderBeam.tsx')

test('Specs is a three-row guest-focused card with no engine or amenity rows', () => {
  for (const label of ['MODEL YEAR', 'SEATING', 'LUGGAGE']) {
    assert.ok(fleet.includes(`label: '${label}'`), `Missing Specs field: ${label}`)
  }
  assert.equal((fleet.match(/className="fleet-specs-row"/g) || []).length, 1)
  assert.match(fleet, /className="fleet-specs-facts"/)
  assert.match(fleet, /To be confirmed/)
  assert.match(fleet, /modelYear\?: string/)
  assert.doesNotMatch(fleet, /\{activeVehicle\.specs\.powertrain\}/)
  assert.doesNotMatch(fleet, /\{activeVehicle\.specs\.amenities\}/)
  assert.doesNotMatch(fleet, /className="fleet-spec-box"/)
})

test('each vehicle has a Specs-only summary at least 50% shorter than its full copy', () => {
  const copies = [...fleet.matchAll(
    /shortDescription: '([^']+)',\s*description:\s*'([^']+)'/g,
  )]
  assert.equal(copies.length, 4)
  for (const [, short, full] of copies) {
    assert.ok(short.length <= full.length * 0.5, `Description is too long: ${short}`)
  }
  assert.match(fleet, /\{t\(activeVehicle\.shortDescription\)\}/)
})

test('Specs title is light sans-serif and avoids silver text', () => {
  assert.match(
    css,
    /\.fleet-specs-vehicle-title\s*\{[^}]*font-family:\s*var\(--sans\);[^}]*font-weight:\s*100;/,
  )
  assert.match(
    css,
    /\.fleet-specs-badge\s*\{[^}]*color:\s*rgba\(255, 255, 255, 0\.72\);/,
  )
  assert.match(css, /\.fleet-slide-item\.slide-specs\s*\{/)
  assert.match(css, /\.fleet-specs-row\s*\{/)
})

test('the exact Fleet Border Beam is reused on both the dock and Specs card', () => {
  assert.match(fleet, /<BorderBeam duration="4\.4s" \/>/)
  assert.match(fleet, /<BorderBeam duration="14s" \/>/)
  assert.match(beam, /className="fleet-card-beam-halo"/)
  assert.match(beam, /className="fleet-card-beam-ring"/)
  assert.match(beam, /className="fleet-card-beam-spinner"/)
  assert.match(css, /rotateBeam var\(--fleet-border-beam-duration\) linear infinite/)
  assert.match(beam, /--fleet-border-beam-duration/)
  assert.match(css, /\.fleet-specs-slide-card:hover > \.fleet-card-beam-halo/)
  assert.match(css, /\.fleet-specs-slide-card:hover > \.fleet-card-beam-ring/)
  assert.match(fleet, /onClick=\{\(\) => handleReserve\(activeVehicle\.catalogId\)\}/)
  assert.match(fleet, /<ReservationButton/)
  assert.match(fleet, /<DisplayHeading as="h3"/)
  assert.match(css, /\.fleet-specs-cta-row \.booking-cta-pill/)
})


test('Fleet Seating and Booking use the same guest capacity, excluding the chauffeur', () => {
  const catalog = JSON.parse(read('src/catalog.json'))
  const expected = {g90:3,carnival_limousine:5,staria:8,sprinter_319:8}
  for (const [id, capacity] of Object.entries(expected)) {
    assert.equal(catalog.vehicles.find(vehicle => vehicle.id === id).passengers, capacity)
    assert.match(read('src/i18n/ko.ts'), new RegExp('"Up to '+capacity+' Guests": "최대 '+capacity+'명"'))
  }
  assert.match(fleet, /catalog\.vehicles\.find\(\(vehicle\) => vehicle\.id === activeVehicle\.catalogId\)!\.passengers/)
  assert.ok(fleet.includes('value: `Up to ${activeGuestCapacity} Guests`'))
  assert.ok(read('src/VehicleCarousel.tsx').includes('t(`Up to ${current.passengers} Guests`)'))
  assert.doesNotMatch(fleet, /passengers: '/)
})
