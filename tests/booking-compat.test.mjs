import test from 'node:test'
import assert from 'node:assert/strict'
import { newBookingId, withBookingTimeout, seoulIsoDate } from '../src/booking-compat.mjs'
import { bookingOptionLabels } from '../src/booking-options.mjs'
import catalog from '../src/catalog.json' with { type: 'json' }
test('legacy browsers generate valid secure v4 identifiers without randomUUID',()=>{
 const legacy={getRandomValues:bytes=>crypto.getRandomValues(bytes)}
 const ids=Array.from({length:20},()=>newBookingId(legacy))
 assert.equal(new Set(ids).size,20)
 assert.ok(ids.every(id=>/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id)))
})
test('portable timeout aborts the request and clears completed timers',async()=>{
 assert.equal(await withBookingTimeout(100,async()=>42),42)
 await assert.rejects(withBookingTimeout(5,signal=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new Error('aborted'))))),/aborted/)
})
test('Seoul dates are ISO regardless of locale-specific separator or order',()=>{
 assert.equal(seoulIsoDate(new Date('2026-12-31T14:59:59Z')),'2026-12-31')
 assert.equal(seoulIsoDate(new Date('2026-12-31T15:00:00Z')),'2027-01-01')
})
test('name sign is an additive per-day option without changing existing fees',()=>{
 assert.equal(catalog.options.find(x=>x.id==='nameSign').price,50000)
 assert.equal(catalog.options.find(x=>x.id==='englishDriver').price,100000)
 assert.deepEqual(catalog.options.map(x=>x.id),['englishDriver','nameSign'])
 assert.deepEqual(bookingOptionLabels(['extraStop'],'ko'),['경유지 추가'])
 assert.deepEqual(bookingOptionLabels(['extraStop']),['Additional Stop'])
 assert.deepEqual(bookingOptionLabels(['englishDriver','nameSign'],'ko'),['영어 가능 의전기사','피켓 서비스'])
 assert.deepEqual(bookingOptionLabels(['nameSign','nameSign','invalid']),['Picket Service'])
})
