import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildCustomerConfirmation, buildCustomerDecline, buildOperatorEmail } from '../server/notifications.mjs'
import { buildConfirmationPdf } from '../server/confirmation-pdf.mjs'
import { confirmationPreview, sendQueuedConfirmation } from '../server/confirmation-delivery.mjs'
const sample={
  reference:'CH-TEST1234',name:'Guest <Team>',email:'guest@example.invalid',
  total:300000,taxIncluded:false,quoteRequired:false,paymentMethod:'on_site',
  updatedAt:'2026-11-25T00:00:00Z',options:[],
  journeys:[{date:'2026-12-31',time:'09:00',service:'airport',vehicle:'g90',pickup:'Incheon Airport',
    destination:'서울 Grand Hyatt',stops:[{location:'City Hall'}],flight:'KE123',total:300000}]
}
test('customer confirmation reuses branded template with real confirmed wording and safe escaping',()=>{
  const email=buildCustomerConfirmation(sample)
  assert.match(email.subject,/Booking Confirmed/)
  assert.match(email.html,/cid:chauffeur-email-header/)
  assert.match(email.html,/Your journey is confirmed/)
  assert.match(email.html,/Guest &lt;Team&gt;/)
  assert.match(email.html,/Payment on the day/)
  assert.match(email.html,/Pick-up Service/)
  assert.match(email.html,/Genesis G90L/)
  assert.doesNotMatch(email.html,/Pending confirmation|Reply to guest|pending request/)
  assert.match(buildOperatorEmail({reference:sample.reference,total:sample.total,details:{...sample}}).html,/Pending confirmation/)
  assert.match(buildCustomerConfirmation({...sample,paymentMethod:'separate',taxIncluded:true}).html,/Payment as agreed with our team/)
})
test('server-generated PDF has valid byte offsets, multi-page support and complete route content',()=>{
  const pdf=buildConfirmationPdf({...sample,journeys:Array.from({length:15},()=>sample.journeys[0])})
  const text=pdf.toString('latin1')
  assert.ok(text.startsWith('%PDF-1.4'))
  assert.match(text,/\/Type \/Pages \/Count [2-9]/)
  assert.ok(text.includes(Buffer.from('City Hall').toString('hex')))
  const match=text.match(/startxref\n(\d+)\n%%EOF/)
  assert.equal(text.slice(Number(match[1]),Number(match[1])+4),'xref')
  const xref=text.slice(Number(match[1])).split('\n')
  const n=Number(xref[1].split(' ')[1])
  for(let i=1;i<n;i++){
    const offset=Number(xref[i+2].slice(0,10))
    assert.ok(text.slice(offset).startsWith(i+' 0 obj\n'))
  }
  const preview=confirmationPreview(sample)
  assert.equal(preview.filename,sample.reference+'-Confirmation.pdf')
  assert.equal(preview.paymentMethod,'on_site')
  assert.ok(preview.html.includes('data:image/jpeg;base64,'))
  assert.ok(Buffer.from(preview.pdfBase64,'base64').subarray(0,5).equals(Buffer.from('%PDF-')))
  assert.throws(()=>confirmationPreview({...sample,quoteRequired:true}),/최종/)
  assert.throws(()=>confirmationPreview({...sample,email:'guest@example.invalid,other@example.invalid'}),/이메일/)
})
test('Gmail delivery attaches PDF, uses customer as sole recipient, and never silently repeats ambiguous sends',async()=>{
  const keys=['SUPABASE_URL','SUPABASE_SECRET_KEY','SMTP_USER','SMTP_APP_PASSWORD','SMTP_FROM_EMAIL']
  const before=Object.fromEntries(keys.map(k=>[k,process.env[k]]))
  Object.assign(process.env,{SUPABASE_URL:'https://example.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_TEST',SMTP_USER:'operator@example.invalid',SMTP_APP_PASSWORD:'fake-test-password',SMTP_FROM_EMAIL:'operator@example.invalid'})
  const original=globalThis.fetch
  const updates=[]
  let claimable=true
  const id='a3cf6400-d7b5-4056-b47b-e9d49ee8a0a3'
  globalThis.fetch=async(url,options)=>{
    if(String(url).includes('rpc/claim_confirmation_v1')){
      const response=claimable?{ok:true,snapshot:sample}:{ok:false,reason:'not_claimable'}
      claimable=false
      return {ok:true,text:async()=>JSON.stringify(response)}
    }
    if(String(url).includes('confirmation_deliveries?')){
      updates.push(JSON.parse(options.body));return {ok:true,text:async()=>''}
    }
    throw Error('Unexpected request')
  }
  try{
    let sent
    const status=await sendQueuedConfirmation(id,id,{configured:()=>true,prepare:async mail=>async()=>{sent=mail;return {id:'gmail-sent'}}})
    assert.equal(status,'sent')
    assert.equal(sent.to,sample.email)
    assert.ok(sent.attachments.some(a=>a.filename.endsWith('-Confirmation.pdf')&&a.content.subarray(0,5).equals(Buffer.from('%PDF-'))))
    assert.ok(updates.some(x=>x.status==='sent'))
    await assert.rejects(sendQueuedConfirmation(id,id,{configured:()=>true,prepare:async()=>{throw Error('duplicate')}}),/이미 발송/)
    claimable=true
    const uncertain=await sendQueuedConfirmation(id,id,{configured:()=>true,prepare:async()=>async()=>{throw new Error('Network')}})
    assert.equal(uncertain,'uncertain')
    assert.ok(updates.some(x=>x.status==='uncertain'))
  }finally{globalThis.fetch=original;for(const [k,v] of Object.entries(before)){if(v===undefined)delete process.env[k];else process.env[k]=v}}
})
test('reservation confirmation contact link opens a blank draft',()=>{
  const booking=readFileSync(new URL('../src/Booking.tsx',import.meta.url),'utf8')
  assert.match(booking,/href=\{customQuoteEmail\(\)\}/)
  assert.doesNotMatch(booking,/I have a question about my reservation request/)
})

test('branded A4 confirmation embeds the existing email banner and fits a standard three-day itinerary on one page',()=>{
 const airport={name:'Incheon Airport - Terminal 1',address:'272 Gonghang-ro, Jung-gu, Incheon, South Korea'}
 const hotel={name:'Hotel in Seoul Gangnam',address:'231 Teheran-ro, Gangnam-gu, Seoul, South Korea'}
 const route=(a,b)=>({pickup:a.address,destination:b.address,pickupPlace:{name:a.name},destinationPlace:{name:b.name}})
 const pdf=buildConfirmationPdf({...sample,total:930000,journeys:[
  {date:'2027-01-10',time:'10:00',service:'airport',vehicle:'carnival_limousine',...route(airport,hotel),flight:'KE123',total:200000},
  {date:'2027-01-11',time:'20:00',service:'day',vehicle:'sprinter_319',...route(hotel,hotel),stops:[{location:'Coex Mall'}],total:530000},
  {date:'2027-01-12',time:'06:30',service:'airport',vehicle:'staria',...route(hotel,airport),total:200000}
 ]})
 const raw=pdf.toString('latin1')
 assert.match(raw,/\/Type \/Pages \/Count 1\b/)
 assert.match(raw,/\/Subtype \/Image/)
 assert.match(raw,/\/Banner Do Q/)
 assert.match(raw,/\/BaseFont \/Symbol/)
 assert.ok(raw.includes(Buffer.from('GUEST DETAILS').toString('hex')))
 assert.ok(raw.includes(Buffer.from('KRW 930,000').toString('hex')))
 assert.ok(raw.includes(Buffer.from('Coex Mall').toString('hex')))
 assert.ok(raw.includes(Buffer.from('Tax excluded').toString('hex')))
 const match=raw.match(/startxref\n(\d+)\n%%EOF/)
 assert.equal(raw.slice(Number(match[1]),Number(match[1])+4),'xref')
})

 test('Korean customer confirmation preserves brand, escapes user values and renders Korean PDF labels',()=>{
  const ko={...sample,preferredLocale:'ko'}
  const email=buildCustomerConfirmation(ko)
  assert.match(email.subject,/예약 확정/)
  assert.match(email.html,/<html lang="ko">/)
  assert.match(email.html,/예약이 확정되었습니다/)
  assert.match(email.html,/Guest &lt;Team&gt;/)
  assert.match(email.html,/Genesis G90L/)
  assert.match(email.text,/확정 이용 금액/)
  const pdf=buildConfirmationPdf(ko).toString('latin1')
  assert.ok(pdf.includes(Buffer.from('예약 확정','utf16le').swap16().toString('hex')) || pdf.includes(Buffer.from('예약','utf16le').swap16().toString('hex')))
  assert.match(buildOperatorEmail({reference:sample.reference,total:sample.total,details:ko}).html,/<html lang="en">/)
 })

test('regional multi-day confirmation preserves approved amounts and refuses missing or mismatched amounts',()=>{
 const journeys=[
  {...sample.journeys[0],date:'2026-12-30',total:400000},
  {...sample.journeys[0],date:'2026-12-31',service:'day',vehicle:'staria',total:430000},
  {...sample.journeys[0],date:'2027-01-01',service:'day',vehicle:'g90',total:900000},
 ]
 const snapshot={...sample,total:1730000,journeys}
 const preview=confirmationPreview(snapshot)
 assert.equal(preview.total,1730000)
 for(const amount of ['400,000','430,000','900,000','1,730,000'])assert.ok(preview.html.includes(amount))
 assert.throws(()=>confirmationPreview({...snapshot,total:1720000}),/일치/)
 assert.throws(()=>confirmationPreview({...snapshot,journeys:[...journeys.slice(0,2),{...journeys[2],total:null}]}),/일치/)
 assert.throws(()=>confirmationPreview({...snapshot,total:null,quoteRequired:true}),/최종/)
 // Staff may agree a different amount; do not recompute historical/approved rates.
 const agreed={...snapshot,total:1000000,journeys:[{...journeys[0],total:1000000}]}
 assert.equal(confirmationPreview(agreed).total,1000000)
})

test('name sign appears in operator and bilingual customer confirmation documents',()=>{
 const snapshot={...sample,options:['nameSign'],total:350000,journeys:[{...sample.journeys[0],total:350000}]}
 assert.match(buildOperatorEmail({reference:snapshot.reference,total:snapshot.total,details:snapshot}).html,/Picket Service/)
 assert.match(buildCustomerConfirmation(snapshot).html,/Picket Service/)
 assert.match(buildCustomerConfirmation({...snapshot,preferredLocale:'ko'}).html,/피켓 서비스/)
 assert.ok(buildConfirmationPdf(snapshot).toString('latin1').includes(Buffer.from('Picket Service').toString('hex')))
})

test('historical additional-stop selections remain readable on existing confirmations',()=>{
 const snapshot={...sample,options:['extraStop']}
 assert.match(buildCustomerConfirmation(snapshot).html,/Additional Stop/)
 assert.match(buildCustomerConfirmation({...snapshot,preferredLocale:'ko'}).html,/경유지 추가/)
 assert.ok(buildConfirmationPdf(snapshot).toString('latin1').includes(Buffer.from('Additional Stop').toString('hex')))
})

import { captureAdditionalPricingPolicy, additionalPolicyStatus, additionalPolicyRows } from '../src/additional-pricing-policy.mjs'
test('saved policy is independent of current rates and is shared by EN/KO email and PDF',()=>{
 const journeys=[sample.journeys[0],{...sample.journeys[0],date:'2027-01-01',vehicle:'staria',total:200000}]
 const policy=captureAdditionalPricingPolicy(journeys,'overtime-v1','2026-12-04T12:00:00Z')
 // Historical custom amounts deliberately differ from today's table.
 policy.groups[1].bands[0].perHour=61000
 policy.mileage.perKm=400
 const snapshot={...sample,total:500000,journeys,additionalPricingPolicy:policy}
 assert.equal(additionalPolicyStatus(policy,journeys),'saved')
 assert.equal(additionalPolicyRows(policy).acknowledged,true)
 const preview=confirmationPreview(snapshot)
 assert.equal(preview.total,500000)
 assert.match(preview.html,/ADDITIONAL CHARGES/)
 assert.match(preview.html,/61,000/)
 assert.match(preview.html,/KRW 400\/km/)
 assert.equal((preview.html.match(/ADDITIONAL CHARGES/g)||[]).length,1)
 assert.match(buildCustomerConfirmation(snapshot).text,/61,000/)
 assert.match(buildCustomerConfirmation({...snapshot,preferredLocale:'ko'}).html,/추가 이용 요금/)
 const pdf=buildConfirmationPdf(snapshot).toString('latin1')
 assert.ok(pdf.includes(Buffer.from('KRW 61,000/h').toString('hex')))
 assert.ok(pdf.includes(Buffer.from('KRW 400/km').toString('hex')))
 assert.doesNotMatch(buildCustomerConfirmation(sample).html,/ADDITIONAL CHARGES/)
 assert.equal(additionalPolicyStatus(undefined,journeys),'missing')
 assert.equal(captureAdditionalPricingPolicy(journeys,undefined).acknowledged,false)
 const changed={...snapshot,journeys:[{...journeys[0],vehicle:'staria'},journeys[1]]}
 assert.throws(()=>confirmationPreview(changed),/변경/)
 assert.throws(()=>confirmationPreview({...snapshot,additionalPricingPolicy:{version:'overtime-v1'}}),/정책/)
})
test('confirmation snapshot migration preserves locale, original policy and restricted grants',()=>{
 const sql=readFileSync(new URL('../docs/sql/additional-pricing-policy-v1.sql',import.meta.url),'utf8')
 assert.match(sql,/'additionalPricingPolicy',r\.request_payload->'additionalPricingPolicy'/)
 assert.match(sql,/preferredLocale/)
 assert.match(sql,/security invoker/)
 assert.match(sql,/from public,anon,authenticated/)
 assert.match(sql,/to service_role/)
 assert.doesNotMatch(sql,/update chauffeur\.reservations/i)
})

test('compact continuous journey ledger retains every day, flight, stop and address with one rate reference',()=>{
 const journeys=Array.from({length:7},(_,i)=>({...sample.journeys[0],date:'2027-01-0'+(i+1),pickup:'Full address '+i,pickupPlace:{name:'Hotel '+i,address:'Verified address '+i},flight:'KE'+i,stops:[{location:'Stop <'+i+'>'}],total:300000}))
 const snapshot={...sample,journeys,total:2100000,additionalPricingPolicy:captureAdditionalPricingPolicy(journeys,'overtime-v1')}
 const mail=buildCustomerConfirmation(snapshot)
 assert.match(mail.html,/JOURNEY DETAILS/)
 assert.match(mail.html,/#eceae7/)
 assert.match(mail.html,/bg_reservation\.png/)
 assert.doesNotMatch(mail.html,/#899766|#b8c6a6/)
 assert.equal((mail.html.match(/>●</g)||[]).length,21)
 for(let i=0;i<7;i++){
  assert.ok(mail.html.includes('DAY 0'+(i+1)))
  assert.ok(mail.html.includes('Full address '+i))
  assert.ok(mail.html.includes('Verified address '+i))
  assert.ok(mail.html.includes('KE'+i))
  assert.ok(mail.html.includes('Stop &lt;'+i+'&gt;'))
  assert.ok(mail.text.includes('KE'+i))
 }
 assert.equal((mail.html.match(/ADDITIONAL CHARGES/g)||[]).length,1)
 assert.match(mail.html,/06:00–09:00 \/ 18:00–22:00/)
 assert.doesNotMatch(mail.html,/Carnival \/ Staria|G90L \/ Sprinter/)
 assert.ok(mail.html.indexOf('SERVICE INFORMATION')<mail.html.indexOf('ADDITIONAL CHARGES'))
 assert.match(mail.html,/2,100,000/)
 const single=buildCustomerConfirmation(sample)
 assert.doesNotMatch(single.html,/JOURNEY DETAILS/)
 assert.match(single.html,/Flight no\./)
 assert.match(single.html,/City Hall/)
})
test('decline is a render-only customer template with matching itinerary and no confirmed charges or PDF promises',()=>{
 const snapshot={...sample,options:['nameSign'],additionalPricingPolicy:captureAdditionalPricingPolicy(sample.journeys,'overtime-v1')}
 for(const preferredLocale of ['en','ko']){
  const mail=buildCustomerDecline({...snapshot,preferredLocale})
  assert.match(mail.subject,preferredLocale==='ko'?/예약 요청 안내/:/Booking Request Update/)
  assert.match(mail.html,/City Hall/)
  assert.match(mail.html,/KE123/)
  assert.doesNotMatch(mail.html,/300,000|ADDITIONAL CHARGES|추가 이용 요금|Payment on the day|예약 확정서를 첨부|reservation confirmation is attached|RESERVATION CONFIRMED/)
  assert.doesNotMatch(mail.text,/300,000|70,000/)
  assert.ok(mail.attachments.every(a=>a.contentType==='image/jpeg'))
 }
})
