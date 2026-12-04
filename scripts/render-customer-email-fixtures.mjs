// Synthetic fixtures only; no customer records or outbound mail.
import {mkdirSync,writeFileSync} from 'node:fs'
import { buildCustomerConfirmation,buildCustomerDecline } from '../server/notifications.mjs'
import {captureAdditionalPricingPolicy} from '../src/additional-pricing-policy.mjs'
const out='test-results/customer-locale/email'
mkdirSync(out,{recursive:true})
for(const locale of ['en','ko'])for(const count of [1,3,7])for(const state of ['confirmed','declined']){
 const journeys=Array.from({length:count},(_,i)=>({date:'2027-01-'+String(12+i),time:'09:00',service:i?'day':'airport',vehicle:i%2?'staria':'g90',
  pickup:'272 Gonghang-ro, Jung-gu, Incheon, South Korea',
  pickupPlace:{name:locale==='ko'?'인천국제공항 제2여객터미널':'Incheon International Airport, Terminal 2'},
  destination:'97 Saemunan-ro, Jongno-gu, Seoul, South Korea',
  destinationPlace:{name:'Four Seasons Hotel Seoul'},
  flight:i?'':'KE 086',stops:i?[{location:'Long destination address '+i+' 513 Yeongdong-daero, Gangnam-gu, Seoul'},{location:'경유지 '+i+' 서울특별시 용산구 서빙고로 137'}]:[],total:i%2?480000:450000}))
 const snapshot={reference:'CH-DEMO-001',name:'Sample Guest',email:'guest@example.invalid',preferredLocale:locale,taxIncluded:false,paymentMethod:'on_site',options:['nameSign'],total:journeys.reduce((a,d)=>a+d.total,0),journeys,additionalPricingPolicy:captureAdditionalPricingPolicy(journeys,'overtime-v1')}
 const mail=(state==='declined'?buildCustomerDecline:buildCustomerConfirmation)(snapshot)
 const html=mail.attachments.reduce((h,a)=>a.cid?h.replaceAll('cid:'+a.cid,'data:'+a.contentType+';base64,'+a.content.toString('base64')):h,mail.html)
 writeFileSync(out+'/'+locale+'-'+count+'-'+state+'.html',html)
}
