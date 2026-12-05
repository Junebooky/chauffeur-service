import catalog from '../src/catalog.json' with { type: 'json' }
import { readFileSync } from 'node:fs'

export const SILVER_CID = 'chauffeur-email-header'
export let silverHeader
try { silverHeader = readFileSync(new URL('./assets/liquid-silver-header.jpg', import.meta.url)) } catch { /* text-only fallback */ }

export function serviceDuration(service) {
  return catalog.services.find(s => s.id === service || s.name === service)?.duration ?? null
}
export function serviceTime(day) {
  const start = String(day.time || '').slice(0,5)
  const duration = serviceDuration(day.service)
  if (!duration || !/^\d{2}:\d{2}$/.test(start)) return start
  const [h,m] = start.split(':').map(Number)
  const end = (h*60+m+duration*60)%1440
  return start + ' – ' + String(Math.floor(end/60)).padStart(2,'0') + ':' + String(end%60).padStart(2,'0') + ' (' + duration + 'h)'
}
export function routePoints(day) {
  const point = (place,address) => ({name: String(place?.name || address || ''), address: String(place?.address || address || '')})
  return [point(day.pickupPlace,day.pickup),...(day.stops||[]).map(s=>typeof s==='string'?point(null,s):point(s.place,s.location)),point(day.destinationPlace,day.destination)]
}
