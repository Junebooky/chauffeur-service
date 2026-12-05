import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync,writeFileSync } from 'node:fs'
import { buildConfirmationPdf } from '../server/confirmation-pdf.mjs'
import { renderConfirmationPng } from '../server/confirmation-png.mjs'
import { confirmationLinks,validateDownloadToken,issuedDownload } from '../server/confirmation-download.mjs'
import { confirmationPreview } from '../server/confirmation-delivery.mjs'
import { captureAdditionalPricingPolicy } from '../src/additional-pricing-policy.mjs'
const id='a3cf6400-d7b5-4056-b47b-e9d49ee8a0a3'
const journeys=[{date:'2026-12-14',time:'09:00',service:'airport',vehicle:'g90',pickup:'Incheon Airport',destination:'Grand Hyatt Seoul',flight:'KE 902',total:400000,stops:[]},{date:'2026-12-15',time:'09:00',service:'day',vehicle:'carnival_limousine',pickup:'Grand Hyatt Seoul',destination:'COEX',total:530000,stops:[{location:'서울 강남구'}]}]
const snapshot={reference:'CH-DEMO',name:'Alex Morgan',email:'guest@example.invalid',phone:'+821000000000',contactMethod:'email',total:930000,taxIncluded:false,paymentMethod:'on_site',journeys,options:['englishDriver'],additionalPricingPolicy:captureAdditionalPricingPolicy(journeys,'overtime-v1')}
test('issued PDF renders as PNG in EN and KO; fixture artifacts contain only fictional data',async()=>{
 for(const locale of ['en','ko']){
  const sample={...snapshot,preferredLocale:locale}
  const pdf=buildConfirmationPdf(sample),png=await renderConfirmationPng(pdf)
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  assert.ok(png.readUInt32BE(16)>800);assert.ok(png.readUInt32BE(20)>1000);assert.ok(png.length>10000)
  const dir='test-results/customer-locale/liquid-silver';mkdirSync(dir,{recursive:true})
  writeFileSync(dir+'/confirmation-'+locale+'.pdf',pdf);writeFileSync(dir+'/confirmation-'+locale+'.png',png);writeFileSync(dir+'/confirmation-'+locale+'.html',confirmationPreview(sample).html)
 }
 const pdf=buildConfirmationPdf({...snapshot,journeys:Array.from({length:8},()=>journeys[0])})
 const png=await renderConfirmationPng(pdf);assert.ok(png.readUInt32BE(20)>3000)
})
test('download tokens expire, resist tampering, and reject invalid tokens before reading private data',async()=>{
 const previous=process.env.CONFIRMATION_DOWNLOAD_SECRET
 process.env.CONFIRMATION_DOWNLOAD_SECRET='test-only-key'
 try{
  const now=Date.now(),links=confirmationLinks(id,now),token=new URL(links.pdf).searchParams.get('token')
  assert.equal(validateDownloadToken(token,now),id)
  assert.equal(validateDownloadToken(token,now+31*86400000),null)
  assert.equal(validateDownloadToken(token.replace(id,id.replace('a3cf','b3cf')),now),null)
  assert.equal(validateDownloadToken(token+'.junk',now),null)
  await assert.rejects(issuedDownload('invalid','pdf'),e=>e.status===404)
 }finally{if(previous===undefined)delete process.env.CONFIRMATION_DOWNLOAD_SECRET;else process.env.CONFIRMATION_DOWNLOAD_SECRET=previous}
})
