import test from 'node:test'
import assert from 'node:assert/strict'
import { REGIONAL_RATES, regionalRate, routeRegion, journeyRate, withinOperatingWindow, bookingRate, areaOf } from '../src/regional-pricing.mjs'
const seoul = {id:'hotel',address:'Jongno-gu, Seoul, South Korea'}
const gyeonggi = {address:'대한민국 경기도 수원시'}
const gangwon = {address:'대한민국 강원특별자치도 춘천시'}
const icn = {id:'curated:icn-t2',address:'인천광역시 중구'}
const gimpo = {id:'curated:gimpo',address:'서울특별시 강서구'}
const day = {service:'day',time:'09:00',vehicle:'g90',pickupPlace:seoul,destinationPlace:gyeonggi}
test('all eight approved KRW rates are exact',()=>{
  assert.deepEqual(REGIONAL_RATES,{gimpo:{standard:200000,premium:350000},incheon:{standard:220000,premium:400000},metro:{standard:430000,premium:800000},outside:{standard:480000,premium:900000}})
  for(const [region,rates] of Object.entries(REGIONAL_RATES)){
    const service=['gimpo','incheon'].includes(region)?'airport':'day'
    for(const v of ['staria','carnival_limousine'])assert.equal(regionalRate(service,region,v),rates.standard)
    for(const v of ['g90','sprinter_319'])assert.equal(regionalRate(service,region,v),rates.premium)
  }
  assert.equal(regionalRate('day','metro','sprinter_519'),null)
})
test('daily route classification includes every stop',()=>{
  assert.equal(routeRegion(day),'metro')
  assert.equal(routeRegion({...day,stops:[{place:gangwon}]}),'outside')
  assert.equal(routeRegion({...day,destinationPlace:{address:'unknown'}}),null)
  assert.equal(journeyRate(day,20000).total,820000)
  assert.equal(journeyRate({...day,time:'10:00'}).quoteRequired,true)
})
test('airport transfers work both ways and ambiguous routes require quotes',()=>{
  const airport={...day,service:'airport',time:'15:00',pickupPlace:icn,destinationPlace:seoul}
  assert.equal(journeyRate(airport).total,400000)
  assert.equal(journeyRate({...airport,pickupPlace:seoul,destinationPlace:gimpo}).total,350000)
  assert.equal(journeyRate({...airport,destinationPlace:gimpo}).total,null)
  assert.equal(journeyRate({...airport,destinationPlace:gangwon}).total,null)
  assert.equal(journeyRate({...airport,pickupPlace:seoul}).total,null)
  assert.equal(withinOperatingWindow('15:01',3),false)
  assert.equal(withinOperatingWindow('09:00',9),true)
})

test('trusted region metadata handles formatted address variation and never uses hotel names',()=>{
  assert.equal(areaOf({address:'unknown',administrativeArea:'경기도'}),'metro')
  assert.equal(areaOf({address:'unknown',administrativeArea:'Gangwon State'}),'outside')
  assert.equal(areaOf({address:'unknown',name:'Seoul Hotel'}),null)
  assert.equal(bookingRate({...day,vehicle:'sprinter_519'}).quoteRequired,true)
  assert.equal(bookingRate({...day,service:'hourly'}).total,380000)
})

import { overtimeTiers } from '../src/regional-pricing.mjs'
test('overtime disclosure groups follow the selected vehicles, deduplicate and never guess unknown rates',()=>{
  assert.deepEqual(overtimeTiers(['staria','carnival_limousine']),['standard'])
  assert.deepEqual(overtimeTiers(['g90','sprinter_319','g90']),['premium'])
  assert.deepEqual(overtimeTiers(['g90','staria','carnival_limousine']),['standard','premium'])
  assert.deepEqual(overtimeTiers(['sprinter_519','unknown']),[])
  assert.deepEqual(overtimeTiers([]),[])
  assert.equal(bookingRate({...day,vehicle:'g90'}).total,800000)
  assert.equal(bookingRate({...day,time:'10:00'}).quoteRequired,true)
})

import { selectedVehicleLabel, overtimeVehicleLabel, vehicleBaseRows } from '../src/regional-pricing.mjs'
test('selected vehicle labels do not expose unselected peers or require modern Object.hasOwn',()=>{
 for(const [id,label] of [['g90','G90L'],['sprinter_319','Sprinter'],['staria','Staria'],['carnival_limousine','Carnival']]) {assert.equal(selectedVehicleLabel(id),label);assert.equal(overtimeVehicleLabel([id]),label)}
 assert.equal(overtimeVehicleLabel(['g90','g90','sprinter_319']),'G90L / Sprinter')
})
test('multi-day actual base charges stay separate from add-ons and preserve quote-required values',()=>{
 const rated=[{day:{vehicle:'staria'},rate:{base:220000,total:370000}},{day:{vehicle:'g90'},rate:{base:800000,total:900000}},{day:{vehicle:'staria'},rate:{base:220000,total:320000}}]
 const rows=vehicleBaseRows(rated)
 assert.deepEqual(rows,[{vehicle:'staria',count:2,base:440000},{vehicle:'g90',count:1,base:800000}])
 assert.equal(rows.reduce((sum,row)=>sum+row.base,0)+350000,1590000)
 assert.equal(vehicleBaseRows([...rated,{day:{vehicle:'g90'},rate:{base:null,total:null}}])[1].base,null)
})
