import test from 'node:test'
import assert from 'node:assert/strict'
import popular from '../server/popular-places.json' with { type: 'json' }
import { curatedLabels, curatedSearchTerms, curatedPlaceForLocale, searchCuratedPlaces } from '../src/i18n/curated-places.mjs'
import { searchPlaces, resolvePlace, validatePlaceSelection } from '../server/places-serverless.mjs'
const sessionToken='curated-locale-test-1234'
test('each curated place has bilingual labels and identical server-owned coordinates',()=>{
 for(const p of popular){
  const en=curatedPlaceForLocale(p.id,'en'),ko=curatedPlaceForLocale(p.id,'ko')
  assert.equal(en.name,p.name)
  assert.equal(en.address,p.address)
  assert.match(ko.name,/\p{Script=Hangul}/u)
  assert.match(ko.address,/\p{Script=Hangul}/u)
  assert.equal(ko.latitude,en.latitude)
  assert.equal(ko.longitude,en.longitude)
  assert.equal(ko.isStation,en.isStation)
  assert.ok(curatedSearchTerms(p).includes(p.addressKo))
  assert.deepEqual(validatePlaceSelection({id:p.id,address:'fake',latitude:0,longitude:0},'ko'),ko)
 }
 assert.equal(curatedLabels('unknown','ko'),null)
 assert.match(curatedLabels('curated:hyehwa-station','ko').displayAddress,/지하 120/)
})
test('serverless popular suggestions and resolution use locale, not query language',async()=>{
 for(const locale of ['en','ko']){
  const empty=await searchPlaces({query:'',sessionToken,locale})
  assert.equal(empty.status,200)
  assert.equal(empty.data.results.length,6)
  assert.equal(empty.data.results[0].name,curatedLabels(popular[0].id,locale).name)
  for(const query of ['ICN T1','인천공항 제1여객터미널','인천국제공항 제1여객터미널']){
   const response=await searchPlaces({query,sessionToken,locale})
   assert.equal(response.data.results[0].id,'curated:icn-t1')
   assert.equal(response.data.results[0].address,curatedLabels('curated:icn-t1',locale).address)
  }
  const selected=await resolvePlace({id:'curated:icn-t1',sessionToken,locale})
  assert.deepEqual(selected.data,curatedPlaceForLocale('curated:icn-t1',locale))
 }
})

test('bundled search works without network in both languages, including aliases',()=>{
 for(const locale of ['en','ko']){
  assert.equal(searchCuratedPlaces('',locale).length,6)
  assert.equal(searchCuratedPlaces('ICN T1',locale)[0].id,'curated:icn-t1')
  assert.equal(searchCuratedPlaces('포시즌',locale)[0].id,'curated:four-seasons')
  assert.equal(searchCuratedPlaces('Le Meridien',locale)[0].id,'curated:le-meridien-myeongdong')
  assert.equal(searchCuratedPlaces('혜화역',locale)[0].id,'curated:hyehwa-station')
  assert.deepEqual(searchCuratedPlaces('no-match-unique-xyz',locale),[])
 }
})

test('partial Incheon searches immediately include both airport terminals',()=>{
 for(const locale of ['en','ko'])for(const query of ['i','inc','incheon','INCHEON','인천']){
  const ids=searchCuratedPlaces(query,locale).map(p=>p.id)
  assert.ok(ids.includes('curated:icn-t1'),query)
  assert.ok(ids.includes('curated:icn-t2'),query)
 }
})
