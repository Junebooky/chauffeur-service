import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import handler from '../api/admin.js'

const staffId='825d4a2d-b0e7-40d2-9e26-36d2e52a4b7e'
const bookingId='a3cf6400-d7b5-4056-b47b-e9d49ee8a0a3'
const approvalSnapshot={email:'guest@example.invalid',total:400000,taxIncluded:false,quoteRequired:false,paymentMethod:'on_site',updatedAt:'2026-11-25T00:00:00Z',journeys:[{total:400000}]}
const response=()=>({
  statusCode:200,data:null,headers:{},
  setHeader(k,v){this.headers[k]=v},status(s){this.statusCode=s;return this},
  json(body){this.data=body;return this}
})
const json=(data,status=200)=>({ok:status>=200&&status<300,status,text:async()=>JSON.stringify(data),json:async()=>data})
const withEnv=(fn)=>{
  const before=Object.fromEntries(['SUPABASE_URL','SUPABASE_SECRET_KEY','SUPABASE_SERVICE_ROLE_KEY','VITE_SUPABASE_PUBLISHABLE_KEY'].map(k=>[k,process.env[k]]))
  process.env.SUPABASE_URL='https://example.supabase.co'
  process.env.SUPABASE_SECRET_KEY='sb_secret_TEST_ONLY'
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY='sb_publishable_TEST_ONLY'
  delete process.env.SUPABASE_SERVICE_ROLE_KEY
  return Promise.resolve().then(fn).finally(()=>{for(const [k,v] of Object.entries(before)){if(v===undefined)delete process.env[k];else process.env[k]=v}})
}
test('public cannot perform booking approval without a staff session',async()=>withEnv(async()=>{
  const original=globalThis.fetch
  let called=0
  globalThis.fetch=async()=>{called++;throw Error('Must never fetch')}
  try{
    const res=response()
    await handler({method:'POST',headers:{},body:{action:'advance',reservation_id:bookingId,expected_status:'requested',status:'confirmed'}},res)
    assert.equal(res.statusCode,401)
    assert.equal(called,0)
  }finally{globalThis.fetch=original}
}))
test('owner can confirm a booking without supplier and driver assignment, even if mail is unavailable',async()=>withEnv(async()=>{
  const original=globalThis.fetch
  const savedUser=process.env.GOOGLE_OAUTH_CLIENT_ID
  delete process.env.GOOGLE_OAUTH_CLIENT_ID
  const calls=[]
  globalThis.fetch=async(url,options)=>{
    calls.push({url:String(url),body:options?.body?JSON.parse(options.body):null})
    if(String(url).includes('/auth/v1/user'))return json({id:staffId})
    if(String(url).includes('staff_members?'))return json([{active:true,role:'owner'}])
    if(String(url).includes('rpc/confirmation_snapshot_v1'))return json(approvalSnapshot)
    if(String(url).includes('rpc/confirm_and_queue_v1'))return json({ok:true,status:'confirmed'})
    if(String(url).includes('rpc/claim_confirmation_v1'))return json({ok:true,snapshot:{}})
    if(String(url).includes('confirmation_deliveries?'))return json(null)
    throw Error('Unexpected request')
  }
  try{
    const res=response()
    await handler({
      method:'POST',headers:{authorization:'Bearer STUB_SESSION'},
      body:{action:'confirm_and_send',reservation_id:bookingId,expected_status:'requested',
        expected_updated_at:'2026-11-25T00:00:00Z',payment_method:'on_site'},
    },res)
    assert.equal(res.statusCode,200)
    assert.equal(res.data.ok,true)
    assert.equal(res.data.data.status,'confirmed')
    assert.equal(res.data.data.delivery,'failed')
    const rpc=calls.find(call=>call.url.includes('rpc/confirm_and_queue_v1'))
    assert.ok(rpc)
    assert.equal(rpc.body.p_expected_status,'requested')
    assert.equal(rpc.body.p_payment_method,'on_site')
    assert.equal(rpc.body.p_actor_user_id,staffId)
    assert.equal(rpc.body.p_reservation_id,bookingId)
    assert.ok(!calls.some(call=>call.url.includes('assignments')))
    assert.ok(calls.some(call=>call.body?.status==='failed'))
  }finally{globalThis.fetch=original;if(savedUser===undefined)delete process.env.GOOGLE_OAUTH_CLIENT_ID;else process.env.GOOGLE_OAUTH_CLIENT_ID=savedUser}
}))
test('stale booking approval is rejected instead of overwriting latest state',async()=>withEnv(async()=>{
  const original=globalThis.fetch
  globalThis.fetch=async(url)=>{
    if(String(url).includes('/auth/v1/user'))return json({id:staffId})
    if(String(url).includes('staff_members?'))return json([{active:true,role:'operator'}])
    if(String(url).includes('rpc/confirmation_snapshot_v1'))return json(approvalSnapshot)
    if(String(url).includes('rpc/confirm_and_queue_v1'))return json({ok:false,reason:'stale',status:'completed'})
    throw Error('Unexpected request')
  }
  try{
    const res=response()
    await handler({method:'POST',headers:{authorization:'Bearer TOKEN'},body:{
      action:'confirm_and_send',reservation_id:bookingId,expected_status:'requested',expected_updated_at:'2026-11-25T00:00:00Z',payment_method:'on_site'
    }},res)
    assert.equal(res.statusCode,409)
    assert.match(res.data.error,/새로고침/)
  }finally{globalThis.fetch=original}
}))
test('Korean dashboard exposes explicit booking approval but no unverified mutations',()=>{
  const source=readFileSync(new URL('../src/Admin.tsx',import.meta.url),'utf8')
  const overview=readFileSync(new URL('../src/AdminOverview.tsx',import.meta.url),'utf8')
  const labels=readFileSync(new URL('../src/admin-locale.ts',import.meta.url),'utf8')
  assert.match(source,/요청 확인했어요|nextActions/)
  assert.match(source,/expected_status:current.status/)
  assert.match(source,/관리자 이메일/)
  assert.match(source,/예약 확정하고 이메일 보내기/)
  assert.doesNotMatch(source,/입금 대기|결제 확인|예약금/)
  assert.doesNotMatch(overview,/입금 대기/)
  assert.match(source,/sandbox=""/)
  assert.match(overview,/예약 처리하기/)
  assert.match(overview,/import Admin from '.\/Admin'/)
  assert.doesNotMatch(overview,/\/api\/admin',\s*\{\s*method:'POST'/)
  assert.match(labels,/차량·기사 배정 없이 확정/)
  assert.match(labels,/requested:'새 예약'/)
})

test('authenticated operator can edit a day only through the version-checked RPC',async()=>withEnv(async()=>{
  const original=globalThis.fetch
  const calls=[]
  globalThis.fetch=async(url,options)=>{
    calls.push({url:String(url),body:options?.body?JSON.parse(options.body):null})
    if(String(url).includes('/auth/v1/user'))return json({id:staffId})
    if(String(url).includes('staff_members?'))return json([{active:true,role:'operator'}])
    if(String(url).includes('rpc/edit_booking_v1'))return json({ok:true})
    throw Error('Unexpected request')
  }
  try{
    const res=response()
    await handler({method:'POST',headers:{authorization:'Bearer TEST'},body:{
      action:'edit_booking',reservation_id:bookingId,expected_updated_at:'2026-11-25T00:00:00Z',
      patch:{kind:'day',day_id:bookingId,date:'2026-12-01',time:'09:00',amount:300000,tax_included:false}
    }},res)
    assert.equal(res.statusCode,200)
    const rpc=calls.find(c=>c.url.includes('rpc/edit_booking_v1'))
    assert.equal(rpc.body.p_actor_user_id,staffId)
    assert.equal(rpc.body.p_patch.amount,300000)
    assert.equal(rpc.body.p_expected_updated_at,'2026-11-25T00:00:00Z')
    const invalid=response()
    await handler({method:'POST',headers:{authorization:'Bearer TEST'},body:{
      action:'edit_booking',reservation_id:bookingId,expected_updated_at:'2026-11-25T00:00:00Z',
      patch:{kind:'day',day_id:bookingId,date:'2026-12-01',time:'99:00',amount:300000,tax_included:false}
    }},invalid)
    assert.equal(invalid.statusCode,400)
    assert.equal(calls.filter(c=>c.url.includes('rpc/edit_booking_v1')).length,1)
  }finally{globalThis.fetch=original}
}))
test('minimal operations workspace uses real reservation data and keeps dispatch sharing free of contact and price fields',()=>{
  const source=readFileSync(new URL('../src/Admin.tsx',import.meta.url),'utf8')
  const schedule=readFileSync(new URL('../src/AdminSchedule.tsx',import.meta.url),'utf8')
  const tools=readFileSync(new URL('../src/AdminBookingTools.tsx',import.meta.url),'utf8')
  const migration=readFileSync(new URL('../docs/sql/booking-edit-v1.sql',import.meta.url),'utf8')
  assert.match(source,/AdminSchedule mode=\{tab\} reservations=\{reservations\}/)
  assert.match(source,/expected_updated_at:current.updated_at/)
  assert.match(source,/navigator\.clipboard\.writeText\(dispatchSummary\(current\.reference,days,current\.options\?\?current\.request_payload\?\.options\?\?\[\],picketServiceDate\)\)/)
  assert.match(source,/days\.find\(d=>d\.position===current\?\.request_payload\?\.picketServicePosition\)\?\.service_date/)
  assert.match(tools,/bookingOptionLabels\(options,'ko',picketServiceDate\)/)
  assert.match(schedule,/timeZone:'Asia\/Seoul'/)
  assert.match(schedule,/openBooking\(r.id\)/)
  assert.match(tools,/관리자만 볼 수 있어요/)
  assert.doesNotMatch(tools.slice(tools.indexOf('export function dispatchSummary')),/customer_email|customer_phone|quoted_amount|internal_note/)
  assert.match(migration,/for update/)
  assert.match(migration,/confirmation_deliveries/)
  assert.match(migration,/revoke all on function chauffeur.edit_booking_v1/)
})

test('calendar requests query their actual date range instead of the recent booking list',async()=>withEnv(async()=>{
 const original=globalThis.fetch
 const calls=[]
 globalThis.fetch=async(url,options)=>{
  calls.push(String(url))
  if(String(url).includes('/auth/v1/user'))return json({id:staffId})
  if(String(url).includes('staff_members?'))return json([{active:true,role:'operator'}])
  if(String(url).includes('reservation_days?'))return json(String(url).includes('offset=0')?Array.from({length:500},()=>({id:bookingId})):[])
  throw Error('Unexpected request')
 }
 try{
  const res=response()
  await handler({method:'POST',headers:{authorization:'Bearer TEST'},body:{action:'schedule_window',from:'2026-12-01',to:'2026-12-31'}},res)
  assert.equal(res.statusCode,200)
  assert.equal(res.data.data.length,500)
  assert.ok(calls.some(c=>c.includes('reservations!inner')&&c.includes('offset=500')))
  const invalid=response()
  await handler({method:'POST',headers:{authorization:'Bearer TEST'},body:{action:'schedule_window',from:'2026-12-01',to:'2027-04-01'}},invalid)
  assert.equal(invalid.statusCode,400)
 }finally{globalThis.fetch=original}
}))

test('a mismatched daily amount cannot queue or send a confirmation',async()=>withEnv(async()=>{
  const original=globalThis.fetch
  let queued=false
  globalThis.fetch=async(url)=>{
    if(String(url).includes('/auth/v1/user'))return json({id:staffId})
    if(String(url).includes('staff_members?'))return json([{active:true,role:'owner'}])
    if(String(url).includes('rpc/confirmation_snapshot_v1'))return json({...approvalSnapshot,total:350000})
    if(String(url).includes('rpc/confirm_and_queue_v1'))queued=true
    throw Error('Unexpected request')
  }
  try{
    const res=response()
    await handler({method:'POST',headers:{authorization:'Bearer TEST'},body:{action:'confirm_and_send',reservation_id:bookingId,expected_status:'requested',expected_updated_at:'2026-11-25T00:00:00Z',payment_method:'on_site'}},res)
    assert.equal(res.statusCode,409)
    assert.equal(queued,false)
  }finally{globalThis.fetch=original}
}))

import { captureAdditionalPricingPolicy } from '../src/additional-pricing-policy.mjs'
test('edited vehicle cannot queue confirmation against the original customer policy',async()=>withEnv(async()=>{
 const original=globalThis.fetch
 let queued=false
 const policy=captureAdditionalPricingPolicy(approvalSnapshot.journeys,'overtime-v1')
 globalThis.fetch=async(url)=>{
  if(String(url).includes('/auth/v1/user'))return json({id:staffId})
  if(String(url).includes('staff_members?'))return json([{active:true,role:'owner'}])
  if(String(url).includes('rpc/confirmation_snapshot_v1'))return json({...approvalSnapshot,additionalPricingPolicy:policy,journeys:approvalSnapshot.journeys.map(d=>({...d,vehicle:d.vehicle==='g90'?'staria':'g90'}))})
  if(String(url).includes('rpc/confirm_and_queue_v1'))queued=true
  throw Error('Unexpected request')
 }
 try {
  const res=response()
  await handler({method:'POST',headers:{authorization:'Bearer TEST'},body:{action:'confirm_and_send',reservation_id:bookingId,expected_status:'requested',expected_updated_at:'2026-11-25T00:00:00Z',payment_method:'on_site'}},res)
  assert.equal(res.statusCode,409)
  assert.equal(queued,false)
 } finally {globalThis.fetch=original}
}))

import { makeReconfirmationProposal } from '../server/pricing-reconfirmation.mjs'
import { additionalPolicyStatus, reconfirmationTerms } from '../src/additional-pricing-policy.mjs'
test('reconfirmation preview shows old and new terms and binds them to current reservation',()=>{
 const old=[{date:'2027-01-02',vehicle:'g90',service:'day',total:800000}]
 const snapshot={...approvalSnapshot,reference:'CH-TEST',journeys:[{...old[0],vehicle:'staria',total:430000,time:'09:00',pickup:'A',destination:'B',stops:[{location:'C'}]}],total:430000,additionalPricingPolicy:captureAdditionalPricingPolicy(old,'overtime-v1')}
 const draft=makeReconfirmationProposal(snapshot)
 for(const value of ['Genesis G90L','Staria Limousine','70,000','50,000','430,000'])assert.ok(draft.message.includes(value))
 assert.equal(draft.policy.acknowledged,false)
 assert.equal(draft.draftId,makeReconfirmationProposal(snapshot).draftId)
 const changed={...snapshot,journeys:[{...snapshot.journeys[0],time:'10:00'}]}
 assert.notEqual(draft.draftId,makeReconfirmationProposal(changed).draftId)
 const recorded={...draft.policy,acknowledged:true,acknowledgementMethod:'staff_recorded',reconfirmedTerms:reconfirmationTerms(snapshot)}
 assert.equal(additionalPolicyStatus(recorded,snapshot.journeys,snapshot),'saved')
 assert.equal(additionalPolicyStatus(recorded,changed.journeys,changed),'changed')
 assert.throws(()=>makeReconfirmationProposal({...snapshot,total:null}),/금액/)
 assert.throws(()=>makeReconfirmationProposal({...snapshot,additionalPricingPolicy:null}),/조건/)
})
test('staff reconfirmation requires attestation, evidence and a matching current draft before writing',async()=>withEnv(async()=>{
 const original=globalThis.fetch
 const old=[{date:'2027-01-02',vehicle:'g90',service:'day',total:800000}]
 const snapshot={...approvalSnapshot,reference:'CH-TEST',journeys:[{...old[0],vehicle:'staria',total:430000,time:'09:00',pickup:'A',destination:'B'}],total:430000,additionalPricingPolicy:captureAdditionalPricingPolicy(old,'overtime-v1')}
 const recorded=[]
 globalThis.fetch=async(url,opts)=>{
  if(String(url).includes('/auth/v1/user'))return json({id:staffId})
  if(String(url).includes('staff_members?'))return json([{active:true,role:'owner'}])
  if(String(url).includes('reservations?select=status'))return json([{status:'requested'}])
  if(String(url).includes('rpc/confirmation_snapshot_v1'))return json(snapshot)
  if(String(url).includes('rpc/record_pricing_reconfirmation_v1')){recorded.push(JSON.parse(opts.body));return json({ok:true})}
  throw Error('Unexpected request')
 }
 const call=async(body)=>{const res=response();await handler({method:'POST',headers:{authorization:'Bearer TEST'},body:{reservation_id:bookingId,...body}},res);return res}
 try {
  const preview=await call({action:'pricing_reconfirmation_preview'})
  assert.equal(preview.statusCode,200)
  const d=preview.data.data
  const input={action:'pricing_reconfirmation_record',draftId:d.draftId,updatedAt:d.updatedAt,channel:'email',evidence:'Customer reply 2026-12-05',acknowledged:true}
  assert.equal((await call({...input,acknowledged:false})).statusCode,400)
  assert.equal((await call({...input,draftId:'a'.repeat(64)})).statusCode,409)
  assert.equal(recorded.length,0)
  assert.equal((await call({...input,policy:{mileage:{perKm:1}}})).statusCode,200)
  assert.equal(recorded.length,1)
  assert.equal(recorded[0].p_policy.acknowledgementMethod,'staff_recorded')
  assert.equal(recorded[0].p_policy.mileage.perKm,500)
  assert.equal(recorded[0].p_expected_updated_at,snapshot.updatedAt)
 }finally{globalThis.fetch=original}
}))
test('reconfirmation SQL retains original policy and previous revisions with server-only grants',()=>{
 const sql=readFileSync(new URL('../docs/sql/pricing-reconfirmation-v1.sql',import.meta.url),'utf8')
 for(const pattern of [/for update/,/previousPolicy/,/previousRevision/,/pricingReconfirmation/,/p_expected_updated_at/,/security invoker/,/from public,anon,authenticated/,/to service_role/])assert.match(sql,pattern)
})
