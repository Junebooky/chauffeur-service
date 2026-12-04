import { isAdditionalPricingPolicy } from './additional-pricing-policy.mjs'
const MINUTE=60000
const KST=9*60*MINUTE
const MAX_MINUTES=48*60
const hhmm=value=>Number(value.slice(0,2))*60+Number(value.slice(3,5))
// Treat inputs as explicit Korea local time, never the browser/server local zone.
function instant(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value))return null
 const n=Date.parse(value+':00+09:00')
 return Number.isFinite(n)&&new Date(n+KST).toISOString().slice(0,16)===value?n:null
}
function matches(minute,band){
 const start=hhmm(band.start),end=hhmm(band.end)
 return start<end?minute>=start&&minute<end:minute>=start||minute<end
}
// Preview only. No customer charge, reservation total, or persisted settlement is modified.
// Minute-proportional estimate is explicit; daytime and mileage eligibility are not guessed.
export function overtimePreview({policy,dayIndex,journey,actualStart,actualEnd,distanceKm,mileageApplies}){
 const fail=reason=>({ok:false,reason})
 if(!isAdditionalPricingPolicy(policy)||!policy.acknowledged)return fail('policy_unavailable')
 const day=policy.days[dayIndex]
 if(!day||!journey||day.vehicle!==journey.vehicle||day.service!==journey.service||!day.tier)return fail('policy_mismatch')
 const group=policy.groups.find(g=>g.tier===day.tier)
 if(!group)return fail('policy_unavailable')
 const duration=journey.service==='airport'?180:journey.service==='day'?540:null
 const booked=instant(journey.date+'T'+String(journey.time).slice(0,5))
 if(duration===null||booked===null)return fail('manual_service')
 const scheduledMinute=hhmm(String(journey.time))
 // Base prices outside 09:00–18:00 may already include separately negotiated overtime.
 if(scheduledMinute<540||scheduledMinute+duration>1080)return fail('manual_service')
 const start=instant(actualStart),end=instant(actualEnd)
 if(start===null||end===null||end<=start||(end-start)/MINUTE>MAX_MINUTES)return fail('invalid_time')
 if(distanceKm!==null&&(!Number.isSafeInteger(distanceKm)||distanceKm<0||distanceKm>100000))return fail('invalid_distance')
 if(typeof mileageApplies!=='boolean'&&mileageApplies!==null)return fail('invalid_mileage_scope')
 // Reject overlapping historical bands instead of silently double-counting.
 for(let minute=0;minute<1440;minute++)if(group.bands.filter(b=>matches(minute,b)).length>1)return fail('invalid_bands')
 const bookedEnd=booked+duration*MINUTE
 const buckets=group.bands.map(b=>({...b,minutes:0}))
 let includedMinutes=0,unpricedMinutes=0
 for(let tick=start;tick<end;tick+=MINUTE){
  if(tick>=booked&&tick<bookedEnd){includedMinutes++;continue}
  const minute=((Math.floor((tick+KST)/MINUTE)%1440)+1440)%1440
  const index=group.bands.findIndex(b=>matches(minute,b))
  if(index<0)unpricedMinutes++;else buckets[index].minutes++
 }
 const bands=buckets.map(b=>({...b,amountNumerator:b.minutes*b.perHour,estimate:b.minutes*b.perHour/60}))
 const overtimeNumerator=bands.reduce((n,b)=>n+b.amountNumerator,0)
 const excessKm=distanceKm===null?null:Math.max(0,distanceKm-policy.mileage.thresholdKm)
 const mileageEstimate=mileageApplies===true&&excessKm!==null?excessKm*policy.mileage.perKm:mileageApplies===false?0:null
 const unresolved=[]
 if(unpricedMinutes)unresolved.push('daytime_extension')
 if(mileageApplies===null)unresolved.push('mileage_scope')
 if(mileageApplies===true&&distanceKm===null)unresolved.push('distance_missing')
 const knownEstimate=Math.round((overtimeNumerator+(mileageEstimate??0)*60)/60)
 return {ok:true,bands,includedMinutes,unpricedMinutes,excessKm,mileageEstimate,knownEstimate,
  estimate:unresolved.length?null:knownEstimate,unresolved,policyVersion:policy.version}
}
