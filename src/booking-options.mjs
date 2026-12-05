import catalog from './catalog.json' with { type: 'json' }
import { airportOf } from './regional-pricing.mjs'
import { documentCopy } from './i18n/document-copy.mjs'
// Retired add-ons may still appear on saved historical reservations.
// Never use this display lookup to validate or price new bookings.
export function bookingOptionName(id) {
  return catalog.options.find(option => option.id === id)?.name
    ?? (id === 'extraStop' ? 'Additional Stop' : undefined)
}
export function bookingOptionLabels(ids, locale='en', picketServiceDate) {
  if (!Array.isArray(ids)) return []
  return [...new Set(ids)].flatMap(id => {const name=bookingOptionName(id);if(!name)return [];const label=documentCopy(locale,name);return [id==='nameSign'&&picketServiceDate?`${label} (${picketServiceDate} · KRW ${catalog.options.find(o=>o.id==='nameSign').price.toLocaleString('en-US')})`:label]})
}

export function picketEligibleDates(journeys) {
  return journeys.filter(day=>airportOf(day.pickupPlace)).map(day=>day.date)
}
export function resolvePicketDate(options, journeys, requested) {
  if (!options.includes('nameSign')) {
    if(requested!=null)throw new Error('Please select Picket Service before choosing an arrival date.')
    return null
  }
  const eligible=picketEligibleDates(journeys)
  if(requested==null&&eligible.length===1)return eligible[0]
  if(typeof requested==='string'&&eligible.includes(requested))return requested
  throw new Error('Please select one airport pickup date for Picket Service.')
}
export function bookingExtrasForDate(options,date,picketDate) {
  return catalog.options.filter(o=>options.includes(o.id)&&(o.id!=='nameSign'||date===picketDate)).reduce((sum,o)=>sum+o.price,0)
}
