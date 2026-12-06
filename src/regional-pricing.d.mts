export type PricingRegion = 'gimpo' | 'incheon' | 'metro' | 'outside'
export type PricingPlace = { id?: string; name?: string; address?: string; administrativeArea?: string }
export type PricingJourney = { service: string; vehicle: string; time: string; pickupPlace?: PricingPlace | null; destinationPlace?: PricingPlace | null; stops?: { place?: PricingPlace | null }[] }
export type JourneyRate = { region: PricingRegion | null; base: number | null; total: number | null; quoteRequired: boolean }
export const REGIONAL_RATES: Readonly<Record<PricingRegion, Readonly<{standard:number;premium:number}>>>
export const SERVICE_REGIONS: Readonly<Record<'airport' | 'day', readonly PricingRegion[]>>
export const REGION_LABELS: Readonly<Record<PricingRegion,string>>
export function regionalRate(service: string | null, region: PricingRegion | null, vehicle: string): number | null
export function vehicleTier(id: string): 'standard' | 'premium' | null
export function areaOf(place: PricingPlace | null): 'metro' | 'outside' | null
export function airportOf(place: PricingPlace | null): 'gimpo' | 'incheon' | null
export function routeRegion(journey: PricingJourney): PricingRegion | null
export function withinOperatingWindow(time: string, duration: number): boolean
export function journeyRate(journey: PricingJourney, extras?: number): JourneyRate
export function bookingRate(journey: PricingJourney, extras?: number): JourneyRate
export const OVERTIME_RATE_BANDS: readonly Readonly<{start: string; end: string; standard: number; premium: number}>[]
export const EXCESS_MILEAGE_RATE: Readonly<{thresholdKm: number; perKm: number}>
export function overtimeTiers(vehicleIds: readonly string[]): ('standard' | 'premium')[]

export function selectedVehicleLabel(id: string): string
export function overtimeVehicleLabel(vehicleIds: readonly string[]): string
export function vehicleBaseRows(pricedDays: readonly {day:{vehicle:string};rate:{base:number|null}}[]): {vehicle:string;count:number;base:number|null}[]
