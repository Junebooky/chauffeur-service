import { test } from 'node:test'
import assert from 'node:assert/strict'
import bookingHandler from '../api/reservations.js'
import adminHandler from '../api/admin.js'
import availabilityHandler from '../api/availability.js'
import { readFileSync } from 'node:fs'

function fakeResponse() {
  return {
    statusCode: 200, headers: {}, payload: null,
    setHeader(key, value) { this.headers[key] = value },
    status(code) { this.statusCode = code; return this },
    json(data) { this.payload = data; return this },
  }
}
function availabilityRequest() {
  const date=new Date(Date.now()+20*86400000).toISOString().slice(0,10)
  return {method:'GET',url:'/api/availability?date='+date+'&time=20:00&service=airport'}
}
test('booking API has safe method and no-database behavior', async () => {
  const res=fakeResponse()
  await bookingHandler({method:'GET',headers:{}},res)
  assert.equal(res.statusCode,405)
  const missing=fakeResponse()
  await bookingHandler({method:'POST',headers:{},body:{}},missing)
  assert.equal(missing.statusCode,503)
  assert.equal(missing.headers['Cache-Control'],'no-store')
})
test('admin API rejects unsafe method or missing database', async () => {
  const res=fakeResponse()
  await adminHandler({method:'DELETE'},res)
  assert.equal(res.statusCode,405)
  const missing=fakeResponse()
  await adminHandler({method:'GET',headers:{}},missing)
  assert.equal(missing.statusCode,503)
})
test('availability readiness reflects server persistence configuration only', () => {
  const previousUrl=process.env.SUPABASE_URL
  const previousKey=process.env.SUPABASE_SERVICE_ROLE_KEY
  try {
    delete process.env.SUPABASE_URL
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    let r=fakeResponse()
    availabilityHandler(availabilityRequest(),r)
    assert.equal(r.payload.bookingSubmissionReady,false)
    process.env.SUPABASE_URL='https://example.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY='SERVER_TEST_ONLY'
    r=fakeResponse()
    availabilityHandler(availabilityRequest(),r)
    assert.equal(r.payload.bookingSubmissionReady,true)
  } finally {
    if(previousUrl===undefined)delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL=previousUrl
    if(previousKey===undefined)delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY=previousKey
  }
})
test('operations UI route and server-only isolation remain explicit', () => {
  const main=readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8')
  const helper=readFileSync(new URL('../server/chauffeur-supabase.mjs',import.meta.url),'utf8')
  assert.match(main,/window\.location\.pathname/)
  assert.match(main,/lazy\(\(\) => import\('\.\/Admin'\)\)/)
  assert.doesNotMatch(helper,/process\.env\.VITE_SUPABASE_PUBLISHABLE_KEY.*service_role/i)
  assert.match(helper,/requireStaff/)
})

test('production booking RPC receives exact daily rates and null total for mixed quote requests',async()=>{
 const keys=['SUPABASE_URL','SUPABASE_SECRET_KEY','SUPABASE_SERVICE_ROLE_KEY']
 const before=Object.fromEntries(keys.map(k=>[k,process.env[k]]))
 const original=globalThis.fetch
 Object.assign(process.env,{SUPABASE_URL:'https://example.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_TEST'})
 const calls=[]
 const json=data=>({ok:true,text:async()=>JSON.stringify(data)})
 globalThis.fetch=async(url,opts)=>{
   if(String(url).includes('rpc/check_booking_submission_limit_v1'))return json(true)
   if(String(url).includes('rpc/create_booking_request_v1')){calls.push(JSON.parse(opts.body));return json({id:'a3cf6400-d7b5-4056-b47b-e9d49ee8a0a3',reference:'CH-TEST',created:true})}
   if(String(url).includes('notification_outbox?'))return json([])
   throw Error('Unexpected request')
 }
 const date=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10)
 const first={date:date(20),time:'09:00',service:'airport',vehicle:'g90',pickupPlace:{id:'curated:icn-t2'},destinationPlace:{id:'curated:four-seasons'}}
 const second={...first,date:date(21),service:'day',vehicle:'staria'}
 const submit=async(journeys,options=[])=>{
   const r=fakeResponse()
   await bookingHandler({method:'POST',headers:{'idempotency-key':'test-booking-'+calls.length+'-123456'},body:{...journeys[0],journeys,name:'Test Guest',email:'guest@example.invalid',phone:'01000000000',consent:true,options,total:1}},r)
   assert.equal(r.statusCode,201,JSON.stringify(r.payload))
   return r.payload
 }
 try{
   const fixed=await submit([first,second])
   assert.equal(fixed.total,830000)
   assert.deepEqual(calls[0].p_days.map(d=>d.total),[400000,430000])
   assert.equal(calls[0].p_customer.total,830000)
   assert.deepEqual(calls[0].p_customer.request_payload.journeys.map(d=>d.pricingRegion),['incheon','metro'])
   const mixed=await submit([first,{...second,time:'10:00'}])
   assert.equal(mixed.total,null)
   assert.equal(mixed.quoteRequired,true)
   assert.equal(calls[1].p_customer.total,null)
   assert.deepEqual(calls[1].p_days.map(d=>d.total),[400000,null])
   const sign=await submit([first],['nameSign'])
   assert.equal(sign.total,450000)
   assert.deepEqual(calls[2].p_customer.options,['nameSign'])
   const both=await submit([first,second],['englishDriver','nameSign'])
   assert.equal(both.total,1130000)
   assert.deepEqual(calls[3].p_days.map(d=>d.total),[550000,580000])
 }finally{globalThis.fetch=original;for(const k of keys){if(before[k]===undefined)delete process.env[k];else process.env[k]=before[k]}}
})
