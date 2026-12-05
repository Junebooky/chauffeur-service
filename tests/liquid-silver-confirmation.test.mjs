import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCustomerConfirmation } from '../server/notifications.mjs'
import { buildConfirmationPdf } from '../server/confirmation-pdf.mjs'
import { captureAdditionalPricingPolicy } from '../src/additional-pricing-policy.mjs'
import { serviceTime,routePoints,silverHeader } from '../server/confirmation-layout.mjs'
test('Liquid Silver confirmation keeps approved route, contact and rates',()=>{
 const journeys=[{date:'2026-12-14',time:'09:00',service:'airport',vehicle:'g90',pickup:'Airport address',pickupPlace:{name:'Airport',address:'Airport address'},destination:'Hotel address',destinationPlace:{name:'Hotel',address:'Hotel address'},stops:[{location:'Stop address',place:{name:'Stop',address:'Stop address'}}],flight:'KE 902',total:400000},{date:'2026-12-15',time:'09:00',service:'day',vehicle:'carnival_limousine',pickup:'Hotel',destination:'COEX',stops:[],total:430000}]
 const snapshot={reference:'CH-DEMO',name:'Guest <Test>',email:'guest@example.invalid',phone:'+821000000000',contactMethod:'email',total:830000,taxIncluded:false,paymentMethod:'on_site',journeys,options:[],additionalPricingPolicy:captureAdditionalPricingPolicy(journeys,'overtime-v1')}
 assert.equal(serviceTime(journeys[0]),'09:00 – 12:00 (3h)')
 assert.deepEqual(routePoints(journeys[0]).map(p=>p.name),['Airport','Stop','Hotel'])
 assert.ok(silverHeader?.length>100)
 const msg=buildCustomerConfirmation(snapshot)
 for(const value of ['Guest &lt;Test&gt;','KE 902','Stop address','09:00 – 12:00','430,000','830,000','50,000','100,000','500/km','+821000000000'])assert.ok(msg.html.includes(value),value)
 assert.match(msg.text,/KE 902/)
 assert.match(msg.html,/liquid|#f5f5f7/i)
 assert.equal(msg.attachments[0].filename,'liquid-silver-header.jpg')
 const raw=buildConfirmationPdf(snapshot).toString('latin1')
 for(const value of ['KE 902','Stop address','KRW 830,000','KRW 100,000/h'])assert.ok(raw.includes(Buffer.from(value).toString('hex')),value)
})
