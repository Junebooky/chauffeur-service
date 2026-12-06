import catalog from './catalog.json' with { type: 'json' }

// Shared rate table for fixed-price services. Values are KRW, tax excluded.
export const REGIONAL_RATES = Object.freeze({
  gimpo: Object.freeze({ standard: 200000, premium: 350000 }),
  incheon: Object.freeze({ standard: 220000, premium: 400000 }),
  metro: Object.freeze({ standard: 430000, premium: 800000 }),
  outside: Object.freeze({ standard: 480000, premium: 900000 }),
})
export const SERVICE_REGIONS = Object.freeze({
  airport: Object.freeze(['gimpo', 'incheon']),
  day: Object.freeze(['metro', 'outside']),
})
const STANDARD = new Set(['staria', 'carnival_limousine'])
const PREMIUM = new Set(['g90', 'sprinter_319'])
export function vehicleTier(id) {
  return STANDARD.has(id) ? 'standard' : PREMIUM.has(id) ? 'premium' : null
}
export function regionalRate(service, region, vehicle) {
  const tier = vehicleTier(vehicle)
  return tier && SERVICE_REGIONS[service]?.includes(region) ? REGIONAL_RATES[region][tier] : null
}

// Only canonical airport IDs or explicitly named airport terminals qualify.
// A hotel, station, or other airport-adjacent business does not qualify.
export function airportOf(place) {
  if (!place) return null
  if (['curated:icn-t1', 'curated:icn-t2'].includes(place.id)) return 'incheon'
  if (place.id === 'curated:gimpo') return 'gimpo'
  const name = String(place.name || '').normalize('NFKC').trim()
  if (/^(?:incheon(?: international)? airport|인천(?:국제)?공항)(?:\s*(?:[-—–,·]\s*)?(?:terminal\s*[12]|제?\s*[12]\s*(?:여객)?터미널))?$/i.test(name)) return 'incheon'
  if (/^(?:gimpo(?: international)? airport|김포(?:국제)?공항)(?:\s*(?:[-—–,·]\s*)?(?:international terminal|domestic terminal|국제선(?:\s*터미널)?|국내선(?:\s*터미널)?))?$/i.test(name)) return 'gimpo'
  return null
}
// Prefer verified administrative region, otherwise parse the province in
// canonical Korean/English addresses. Ambiguous or missing data is quoted.
export function areaOf(place) {
  if (!place) return null
  const address = String(place.address || '').normalize('NFKC').trim()
  const fields = address.split(',').map(x => x.trim()).filter(Boolean)
  const korean = address.replace(/^(?:대한민국|한국)\s*,?\s*/, '').split(/\s+/)[0]
  const province = place.administrativeArea || (/[가-힣]/.test(korean) ? korean : fields.filter(x => !/^(?:south korea|republic of korea|korea|\d{5})$/i.test(x)).at(-1))
  const normalized = String(province || '').toLowerCase().replace(/\s+/g,' ').replace(/\s+\d{5}$/,'').trim()
  if (/^(?:서울(?:특별시)?|인천(?:광역시)?|경기(?:도)?|seoul(?:-si)?|incheon(?:-si)?|gyeonggi(?:-do| province)?)$/.test(normalized)) return 'metro'
  if (/^(?:부산(?:광역시)?|대구(?:광역시)?|대전(?:광역시)?|광주(?:광역시)?|울산(?:광역시)?|세종(?:특별자치시)?|강원(?:도|특별자치도)?|충청[남북]도|전라[남북]도|전북(?:특별자치도)?|경상[남북]도|제주(?:도|특별자치도)?|busan|daegu|daejeon|gwangju|ulsan|sejong|gangwon(?:-do| state| province| special self-governing province)?|(?:north|south) (?:chungcheong|jeolla|gyeongsang)(?: province)?|chungcheong(?:nam|buk)-do|jeolla(?:nam|buk)-do|gyeongsang(?:nam|buk)-do|jeju(?:-do| province| special self-governing province)?|jeonbuk(?:-do| state| special self-governing province)?)$/.test(normalized)) return 'outside'
  return null
}
export function routeRegion({service,pickupPlace,destinationPlace,stops=[]}) {
  const places = [pickupPlace, ...stops.map(stop => stop.place), destinationPlace]
  if (places.some(place => !place)) return null
  const areas = places.map(areaOf)
  if (areas.some(area => !area)) return null
  if (service === 'day') return areas.includes('outside') ? 'outside' : 'metro'
  if (service !== 'airport' || areas.includes('outside')) return null
  const airports = new Set(places.map(airportOf).filter(Boolean))
  const endpoint = airportOf(pickupPlace) || airportOf(destinationPlace)
  return endpoint && airports.size === 1 ? endpoint : null
}
export function withinOperatingWindow(time, duration) {
  if (!/^\d{2}:\d{2}$/.test(time || '')) return false
  const [h,m] = time.split(':').map(Number)
  const start = h*60+m
  return h<24 && m<60 && start>=540 && start+duration*60<=1080
}
export function journeyRate(journey, extras=0) {
  const duration = journey.service === 'airport' ? 3 : journey.service === 'day' ? 9 : null
  const region = routeRegion(journey)
  const base = regionalRate(journey.service, region, journey.vehicle)
  if (base === null || duration === null || !withinOperatingWindow(journey.time,duration)) return {region,base:null,total:null,quoteRequired:true}
  return {region,base,total:base+extras,quoteRequired:false}
}

// Legacy hourly requests remain compatible; public fixed services use regional rates.
export function bookingRate(journey, extras=0) {
  if (journey.service !== 'hourly') return journeyRate(journey, extras)
  const service = catalog.services.find(s => s.id === journey.service)
  const vehicle = catalog.vehicles.find(v => v.id === journey.vehicle)
  if (!service || !vehicle || vehicle.quoteRequired) return {region:null,base:null,total:null,quoteRequired:true}
  const base = service.price + vehicle.surcharge
  return {region:null,base,total:base+extras,quoteRequired:false}
}
export const REGION_LABELS = Object.freeze({gimpo:'Gimpo Airport',incheon:'Incheon Airport',metro:'Seoul Metropolitan Area',outside:'Outside Metropolitan Area'})

// Published additional-charge rates only. Billing increments, daytime
// extensions and service-specific mileage allowances are not yet settled.
// Do not automatically add these rates to a reservation total.
export const OVERTIME_RATE_BANDS = Object.freeze([
  Object.freeze({ start: '06:00', end: '09:00', standard: 50000, premium: 70000 }),
  Object.freeze({ start: '18:00', end: '22:00', standard: 50000, premium: 70000 }),
  Object.freeze({ start: '22:00', end: '06:00', standard: 80000, premium: 100000 }),
])
export const EXCESS_MILEAGE_RATE = Object.freeze({ thresholdKm: 125, perKm: 500 })

// Return only the rate groups represented in the selected itinerary.
// Unpriced legacy or unknown vehicles must not inherit an unrelated rate.
export function overtimeTiers(vehicleIds) {
  const selected = new Set(vehicleIds.map(vehicleTier))
  return ['standard', 'premium'].filter(tier => selected.has(tier))
}

// Presentation only: retain actual selected model names without exposing rate-tier peers.
export function selectedVehicleLabel(id) {
  switch (id) {
    case 'g90': return 'G90L'
    case 'staria': return 'Staria'
    case 'carnival_limousine': return 'Carnival'
    case 'sprinter_319': case 'sprinter_519': return 'Sprinter'
    default: return catalog.vehicles.find(v => v.id === id)?.name ?? id
  }
}
export function overtimeVehicleLabel(vehicleIds) {
  const order = ['carnival_limousine','staria','g90','sprinter_319','sprinter_519']
  const selected = new Set(vehicleIds)
  return [...new Set([...order.filter(id => selected.has(id)), ...vehicleIds.filter(id => !order.includes(id))].map(selectedVehicleLabel))].join(' / ')
}
// Aggregate only base rates already calculated by bookingRate; extras stay separate.
export function vehicleBaseRows(pricedDays) {
  const groups = new Map()
  for (const {day,rate} of pricedDays) {
    const row = groups.get(day.vehicle)
    if (row) { row.count++; row.base = row.base === null || rate.base === null ? null : row.base + rate.base }
    else groups.set(day.vehicle,{vehicle:day.vehicle,count:1,base:rate.base})
  }
  return [...groups.values()]
}
