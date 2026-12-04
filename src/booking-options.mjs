import catalog from './catalog.json' with { type: 'json' }
import { documentCopy } from './i18n/document-copy.mjs'
export function bookingOptionLabels(ids, locale='en') {
  if (!Array.isArray(ids)) return []
  return [...new Set(ids)].map(id => catalog.options.find(option => option.id === id)?.name).filter(Boolean).map(name => documentCopy(locale,name))
}
