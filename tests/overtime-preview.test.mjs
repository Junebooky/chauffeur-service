import test from 'node:test'
import assert from 'node:assert/strict'
import { captureAdditionalPricingPolicy } from '../src/additional-pricing-policy.mjs'
import { overtimePreview } from '../src/overtime-preview.mjs'
const day={date:'2027-01-02',time:'09:00',vehicle:'g90',service:'day'}
const policy=captureAdditionalPricingPolicy([day],'overtime-v1')
const input={policy,dayIndex:0,journey:day,actualStart:'2027-01-02T09:00',actualEnd:'2027-01-02T23:00',distanceKm:180,mileageApplies:true}
test('premium overtime splits at 18 and 22; base service is not double charged',()=>{
 const r=overtimePreview(input)
 assert.equal(r.ok,true)
 assert.deepEqual(r.bands.map(b=>b.minutes),[0,240,60])
 assert.equal(r.includedMinutes,540)
 assert.equal(r.excessKm,55)
 assert.equal(r.mileageEstimate,27500)
 assert.equal(r.estimate,407500)
})
test('standard rates and midnight rollover with minute-proportional preview',()=>{
 const journey={...day,vehicle:'staria'}
 const r=overtimePreview({...input,journey,policy:captureAdditionalPricingPolicy([journey],'overtime-v1'),actualStart:'2027-01-02T08:30',actualEnd:'2027-01-03T06:30',distanceKm:125})
 assert.deepEqual(r.bands.map(b=>b.minutes),[60,240,480])
 assert.equal(r.estimate,890000)
 assert.equal(r.mileageEstimate,0)
})
test('daytime airport extension and unknown mileage scope withhold final total',()=>{
 const journey={...day,service:'airport'}
 const r=overtimePreview({...input,journey,policy:captureAdditionalPricingPolicy([journey],'overtime-v1'),actualEnd:'2027-01-02T19:00',mileageApplies:null})
 assert.equal(r.unpricedMinutes,360)
 assert.deepEqual(r.unresolved,['daytime_extension','mileage_scope'])
 assert.equal(r.estimate,null)
 assert.equal(r.knownEstimate,70000)
})
test('saved historical rates, not current catalog, are used for each day',()=>{
 const other={...day,date:'2027-01-03',vehicle:'staria'}
 const p=captureAdditionalPricingPolicy([day,other],'overtime-v1')
 p.groups.find(g=>g.tier==='standard').bands[1].perHour=60000
 p.mileage.perKm=400
 const r=overtimePreview({...input,policy:p,dayIndex:1,journey:other,actualStart:'2027-01-03T09:00',actualEnd:'2027-01-03T19:30',distanceKm:150})
 assert.equal(r.estimate,100000)
 assert.equal(overtimePreview({...input,policy:p,dayIndex:1}).reason,'policy_mismatch')
})
test('unknown policy, invalid dates, ambiguous scheduled hours and overlapping bands fail closed',()=>{
 assert.equal(overtimePreview({...input,policy:null}).reason,'policy_unavailable')
 assert.equal(overtimePreview({...input,policy:{...policy,acknowledged:false}}).reason,'policy_unavailable')
 for(const actualStart of ['2027-02-30T09:00','2027-01-02T24:00','2027-01-03T09:00'])assert.equal(overtimePreview({...input,actualStart}).reason,'invalid_time')
 assert.equal(overtimePreview({...input,journey:{...day,time:'10:00'}}).reason,'manual_service')
 assert.equal(overtimePreview({...input,distanceKm:-1}).reason,'invalid_distance')
 const p=structuredClone(policy);p.groups[0].bands[1].start='08:00'
 assert.equal(overtimePreview({...input,policy:p}).reason,'invalid_bands')
})
test('exact thresholds, no mileage scope assumption, and one-minute rounding',()=>{
 const r=overtimePreview({...input,actualEnd:'2027-01-02T18:01',distanceKm:125})
 assert.equal(r.estimate,1167)
 assert.equal(r.bands[1].amountNumerator,70000)
 assert.equal(overtimePreview({...input,actualEnd:'2027-01-02T18:00',distanceKm:124}).estimate,0)
 assert.equal(overtimePreview({...input,distanceKm:null}).estimate,null)
 assert.equal(overtimePreview({...input,mileageApplies:false,distanceKm:null}).estimate,380000)
})
