import { OVERTIME_RATE_BANDS, EXCESS_MILEAGE_RATE, overtimeVehicleLabel, vehicleTier } from './regional-pricing.mjs'
export const ADDITIONAL_PRICING_VERSION = 'overtime-v1'
const tiers = ['standard','premium']
const validAmount = n => Number.isSafeInteger(n) && n >= 0
const time = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
// Server constructs the rates; the only client input is the version shown in the notice.
export function captureAdditionalPricingPolicy(journeys, version, capturedAt = new Date().toISOString()) {
  const days = journeys.map(({date,service,vehicle}) => ({date,service,vehicle,tier:vehicleTier(vehicle)}))
  const groups = tiers.filter(tier=>days.some(day=>day.tier===tier)).map(tier=>({
    tier, bands: OVERTIME_RATE_BANDS.map(({start,end,...rates})=>({start,end,perHour:rates[tier]}))
  }))
  return {version:ADDITIONAL_PRICING_VERSION,capturedAt,acknowledged:version===ADDITIONAL_PRICING_VERSION,
    currency:'KRW',timeZone:'Asia/Seoul',taxIncluded:false,days,groups,mileage:{...EXCESS_MILEAGE_RATE}}
}
// Structural validation deliberately does not compare stored amounts to today's rates.
export function isAdditionalPricingPolicy(policy) {
  if (!policy || typeof policy.version!=='string' || !policy.version.startsWith('overtime-') ||
    typeof policy.capturedAt!=='string' || !Number.isFinite(Date.parse(policy.capturedAt)) ||
    typeof policy.acknowledged!=='boolean' || policy.currency!=='KRW' || policy.timeZone!=='Asia/Seoul' ||
    policy.taxIncluded!==false || !Array.isArray(policy.days) || !policy.days.length ||
    !Array.isArray(policy.groups) || !validAmount(policy.mileage?.thresholdKm) || !validAmount(policy.mileage?.perKm)) return false
  if (!policy.days.every(day=>day && typeof day.date==='string' && typeof day.service==='string' && typeof day.vehicle==='string' && (day.tier===null || tiers.includes(day.tier)))) return false
  const used = [...new Set(policy.days.map(day=>day.tier).filter(Boolean))]
  return policy.groups.length===used.length && used.every(tier=>policy.groups.filter(g=>g?.tier===tier).length===1) &&
    policy.groups.every(group=>Array.isArray(group.bands) && group.bands.length===3 &&
      group.bands.every(band=>band && time(band.start) && time(band.end) && band.start!==band.end && validAmount(band.perHour)))
}
export function additionalPolicyStatus(policy, journeys, snapshot) {
  if (policy==null) return 'missing'
  if (!isAdditionalPricingPolicy(policy)) return 'invalid'
  if (!Array.isArray(journeys) || journeys.length!==policy.days.length ||
    journeys.some((day,i)=>!day || day.vehicle!==policy.days[i].vehicle || day.service!==policy.days[i].service)) return 'changed'
  if (policy.acknowledgementMethod==='staff_recorded' && (!snapshot || !policy.reconfirmedTerms || JSON.stringify(reconfirmationTerms(policy.reconfirmedTerms))!==JSON.stringify(reconfirmationTerms(snapshot)))) return 'changed'
  return 'saved'
}
export function additionalPolicyRows(policy) {
  if (!isAdditionalPricingPolicy(policy)) return null
  const money = n=>Number(n).toLocaleString('en-US')
  return {groups:policy.groups.map(group=>({
    label:overtimeVehicleLabel(policy.days.filter(day=>day.tier===group.tier).map(day=>day.vehicle)),
    rows:group.bands.map(b=>({label:b.start+'–'+b.end+' KST',amount:'KRW '+money(b.perHour),unit:'/h'}))
  })), mileage:{label:'Mileage beyond',distance:policy.mileage.thresholdKm,amount:'KRW '+money(policy.mileage.perKm),unit:'/km'},
  unknown:policy.days.some(day=>day.tier===null),acknowledged:policy.acknowledged}
}

/** Bind a staff-recorded acknowledgement to the exact revised itinerary and quote. */
export function reconfirmationTerms(snapshot) {
 return {
  total:snapshot.total??null,taxIncluded:snapshot.taxIncluded??null,
  journeys:(snapshot.journeys||[]).map(d=>({date:d.date,time:String(d.time||'').slice(0,5),vehicle:d.vehicle,service:d.service,pickup:d.pickup||'',destination:d.destination||'',flight:d.flight||'',stops:(d.stops||[]).map(s=>typeof s==='string'?s:s.location||''),total:d.total??null}))
 }
}
