import catalog from './catalog.json' with { type: 'json' }
import { documentCopy } from './i18n/document-copy.mjs'
// Retired add-ons may still appear on saved historical reservations.
// Never use this display lookup to validate or price new bookings.
export function bookingOptionName(id) {
  return catalog.options.find(option => option.id === id)?.name
    ?? (id === 'extraStop' ? 'Additional Stop' : undefined)
}
export function bookingOptionLabels(ids, locale='en') {
  if (!Array.isArray(ids)) return []
  return [...new Set(ids)].map(id => bookingOptionName(id)).filter(Boolean).map(name => documentCopy(locale,name))
}
