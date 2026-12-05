import {test} from 'node:test'
import assert from 'node:assert/strict'
import {picketEligibleDates,resolvePicketDate,bookingExtrasForDate,bookingOptionLabels} from '../src/booking-options.mjs'
const hotel={id:'curated:four-seasons',name:'Four Seasons Hotel'}
const icn={id:'curated:icn-t1'},gimpo={id:'curated:gimpo'}
const days=[{date:'2026-12-10',pickupPlace:icn,destinationPlace:hotel},{date:'2026-12-11',pickupPlace:hotel,destinationPlace:icn},{date:'2026-12-12',pickupPlace:hotel,destinationPlace:hotel}]
test('one arrival auto-selects, charges once, excludes departure',()=>{
 assert.deepEqual(picketEligibleDates(days),['2026-12-10'])
 const options=['nameSign','englishDriver'],date=resolvePicketDate(options,days,null)
 assert.equal(date,days[0].date)
 assert.deepEqual(days.map(d=>bookingExtrasForDate(options,d.date,date)),[150000,100000,100000])
 assert.throws(()=>resolvePicketDate(options,days,days[1].date))
 assert.throws(()=>resolvePicketDate(options,days,['2026-12-10']))
 assert.throws(()=>resolvePicketDate(options,days.slice(1),null))
 assert.equal(resolvePicketDate([],days,null),null)
 assert.throws(()=>resolvePicketDate([],days,days[0].date))
})
test('multiple airport arrivals require exactly one explicit date',()=>{
 const two=[...days,{date:'2026-12-13',pickupPlace:gimpo}]
 assert.throws(()=>resolvePicketDate(['nameSign'],two,null))
 const date=resolvePicketDate(['nameSign'],two,two[3].date)
 assert.deepEqual(two.map(d=>bookingExtrasForDate(['nameSign'],d.date,date)),[0,0,0,50000])
 assert.match(bookingOptionLabels(['nameSign'],'ko',date)[0],/2026-12-13.*50,000/)
 assert.deepEqual(bookingOptionLabels(['nameSign'],'ko'),['피켓 서비스'])
})
