export function bookingOptionLabels(ids: unknown, locale?: 'en'|'ko', picketServiceDate?: string | null): string[]
export function bookingOptionName(id: unknown): string | undefined
import type { PricingPlace } from './regional-pricing.mjs'
export function picketEligibleDates(journeys: {date:string;pickupPlace?:PricingPlace|null}[]): string[]
export function resolvePicketDate(options:string[],journeys:{date:string;pickupPlace?:PricingPlace|null}[],requested?:unknown):string|null
export function bookingExtrasForDate(options:string[],date:string,picketDate:string|null):number
