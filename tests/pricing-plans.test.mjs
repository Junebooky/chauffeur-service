import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import test from 'node:test'

const root = resolve(import.meta.dirname, '..')
const read = (path) => readFileSync(join(root, path), 'utf8')
const pricing = read('src/PricingSection.tsx')
const app = read('src/App.tsx')
const catalog = JSON.parse(read('src/catalog.json'))
const vehicle = (id) => catalog.vehicles.find((v) => v.id === id)
const service = (id) => catalog.services.find((s) => s.id === id)

test('Pricing Plans presents only the three requested services with their existing artwork', () => {
  const block = pricing.slice(
    pricing.indexOf('const PRICING_PLANS = ['),
    pricing.indexOf('const BEAM_GRADIENT', pricing.indexOf('const PRICING_PLANS = [')),
  )
  const ids = [...block.matchAll(/    id: '([^']+)'/g)].map((match) => match[1])
  assert.deepEqual(ids, ['pickup', 'schedule', 'custom'])
  assert.match(block, /lines: \['Pick-up', 'Service'\]/)
  assert.match(block, /lines: \['Schedule', 'Service'\]/)
  assert.match(block, /lines: \['Custom'\]/)
  assert.doesNotMatch(block, /hourly|By the|Hour|Full', 'Day/)
  for (const filename of ['price_airport.png', 'price_full.png', 'price_custom.png', 'bg_price.png']) {
    assert.ok(existsSync(join(root, 'public/media/price', filename)), `Missing image: ${filename}`)
  }
  assert.doesNotMatch(block, /price_hour\.png/)
  assert.match(pricing, /lg:grid-cols-3/)
  assert.match(pricing, /max-w-\[1380px\]/)
})

test('both vehicle groups show both regional rates from the shared engine', () => {
  assert.match(pricing, /Carnival · Staria/)
  assert.match(pricing, /Genesis G90L · Mercedes-Benz Sprinter/)
  assert.match(pricing, /PRICE_TIERS\.map/)
  assert.match(pricing, /SERVICE_REGIONS\[plan.serviceId!\]\.map/)
  assert.match(pricing, /regionalRate\(plan.serviceId, region, tier.representativeVehicleId\)/)
  assert.match(pricing, /KRW · TAX excluded/)
  assert.doesNotMatch(pricing, /service\.price \+ vehicle\.surcharge/)
})

test('fixed-rate pricing cards navigate to Booking while Custom opens email inquiry', () => {
  assert.match(pricing, /id: 'custom',\s*serviceId: null,/)
  assert.match(pricing, /const navigateToReservation = \(serviceId: 'airport' \| 'day' \| null\)/)
  assert.match(pricing, /if \(serviceId === null\) \{/)
  assert.match(pricing, /goTo\(3\)/)
  assert.equal((pricing.match(/onClick=\{\(\) => navigateToReservation\(plan\.serviceId\)\}/g) || []).length, 2)
  assert.match(pricing, /pointer-events-auto relative z-10 mt-auto/)
  assert.doesNotMatch(pricing, /pointer-events-none relative z-10 mt-auto/)
  assert.doesNotMatch(pricing, /after:absolute after:inset-0/)
  assert.match(pricing, /Plan your journey/)
  assert.match(pricing, /Email us for a custom quote/)
  assert.match(pricing, /Tailored Quote/)
  assert.doesNotMatch(pricing, /onRequestCustom/)
  // Booking still directs the Custom choice to the Concierge inquiry.
  assert.match(app, /onRequestCustom=\{\(\) => \{ window\.location\.href = customQuoteEmail\(\) \}\}/)
})

test('the existing photographic hover and Border Beam design is retained', () => {
  assert.match(pricing, /motion-safe:animate-border-beam/)
  assert.match(pricing, /BEAM_GRADIENT/)
  assert.match(pricing, /group-hover:translate-y-0/)
  assert.match(pricing, /group-focus-within:translate-y-0/)
  assert.match(pricing, /\[@media\(hover:none\)\]:opacity-100/)
  assert.match(pricing, /group-hover:scale-\[1\.04\]/)
})


test('custom quote email opens an empty draft with the recipient only', () => {
  const contact = read('src/contact.ts')
  assert.match(pricing, /window\.location\.href = customQuoteEmail\(\)/)
  assert.match(contact, /export const customQuoteEmail = \(\) => `mailto:\$\{OPERATOR_EMAIL\}`/)
  assert.doesNotMatch(contact, /Custom itinerary inquiry|I would like to ask about a custom journey/)
  assert.match(contact, /export function composeEmail\(subject: string, body = ''\)/)
})


test('the existing rate drawer shows the operating window beside the service duration only for fixed services', () => {
  assert.equal(service('airport').duration, 3)
  assert.equal(service('day').duration, 9)
  assert.match(pricing, /\{t\(plan\.eyebrow\)\}\s*\{plan\.serviceId !== null && \(\s*<span className="pricing-service-window[^"]*whitespace-nowrap[^"]*">\{t\('\(9 AM – 6 PM\)'\)\}<\/span>/)
  assert.match(pricing, /group-hover:translate-y-0/)
  assert.match(pricing, /\[@media\(hover:none\)\]:opacity-100/)
})

test('Custom shows four localized editorial examples without additional controls', () => {
  const examples = pricing.slice(
    pricing.indexOf('const CUSTOM_SERVICE_EXAMPLES = ['),
    pricing.indexOf('const PRICING_PLANS = ['),
  )
  assert.deepEqual([...examples.matchAll(/  '([^']+)',/g)].map((match) => match[1]), [
    'Executive Golf Tour',
    'Private Sightseeing Tour',
    'K-Beauty & Wellness Tour',
    'Corporate Roadshows Tour',
  ])
  const drawer = pricing.slice(pricing.indexOf('{t("Tailored Quote")}'), pricing.indexOf('aria-label={plan.serviceId === null'))
  assert.match(drawer, /<ul className="[^"]*!list-none[^"]*">/)
  assert.match(drawer, /CUSTOM_SERVICE_EXAMPLES\.map\(\(example\) => \(/)
  assert.match(drawer, /<li key=\{example\}>\{t\(example\)\}<\/li>/)
  assert.doesNotMatch(drawer.slice(0, drawer.indexOf('</ul>')), /<button|<a\s|onClick=/)
  const dictionary = read('src/i18n/ko.ts')
  for (const label of [...examples.matchAll(/  '([^']+)',/g)].map((match) => match[1])) {
    assert.ok(dictionary.includes(JSON.stringify(label) + ': '), `Missing Korean translation: ${label}`)
  }
})

import { OVERTIME_RATE_BANDS, EXCESS_MILEAGE_RATE } from '../src/regional-pricing.mjs'
test('one shared overtime disclosure follows the three-card carousel, with exact approved rates', () => {
  const component = read('src/components/ui/OvertimeRates.tsx')
  assert.equal((pricing.match(/<OvertimeRates\s*\/>/g)||[]).length,1)
  assert.ok(pricing.indexOf('<OvertimeRates />') > pricing.indexOf('pricing-carousel-markers'))
  assert.match(pricing,/overflow-y-auto/)
  assert.match(component,/useState\(false\)/)
  assert.match(component,/aria-expanded=\{expanded\}/)
  assert.match(component,/hidden=\{!expanded\}/)
  assert.match(component,/OVERTIME_RATE_BANDS\.map/)
  assert.deepEqual(OVERTIME_RATE_BANDS,[
    {start:'06:00',end:'09:00',standard:50000,premium:70000},
    {start:'18:00',end:'22:00',standard:50000,premium:70000},
    {start:'22:00',end:'06:00',standard:80000,premium:100000},
  ])
  assert.deepEqual(EXCESS_MILEAGE_RATE,{thresholdKm:125,perKm:500})
  for(const key of ['Overtime & Mileage Rates','View additional service charges','Time (KST)','Carnival / Staria','G90L / Sprinter','Excess Mileage','All vehicles'])
    assert.ok(read('src/i18n/ko.ts').includes(JSON.stringify(key)+': '))
})

test('mobile matrix uses shared heading and inline disclosure; desktop editorial remains',()=>{
  const component=read('src/components/ui/OvertimeRates.tsx')
  const css=read('src/styles.css')
  assert.match(pricing,/!mobilePricing && <div/)
  assert.match(pricing,/mobilePricing && \(/)
  assert.match(pricing,/className="pricing-matrix"/)
  assert.match(pricing,/scope="col"/)
  assert.match(pricing,/scope="row"/)
  assert.match(css,/@media \(max-width: 1023px\) \{\s*#services \{/)
  assert.match(pricing,/<DisplayHeading as="h3">\{t\(plan\.lines\.join\(' '\)\)\}<\/DisplayHeading>/)
  assert.doesNotMatch(component,/showModal|createPortal|mobileSheet/)
  assert.match(component,/\{ratePanel\}/)
  assert.match(css,/#services \.pricing-overtime \{ border: 0; border-block:/)
  assert.match(css,/#services \.pricing-overtime > button:focus-visible \{ outline: none/)
  assert.match(css,/#services \.pricing-overtime > button:focus-visible > span/)
})
