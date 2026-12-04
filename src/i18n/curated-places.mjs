// Shared presentation lookup. The server still verifies every curated ID against its own catalog.
import popular from '../../server/popular-places.json' with { type: 'json' }
import { normalizePlaceQuery, stationSearchContext, isStationPrediction, stationDisplayAddress } from '../../server/station-search.mjs'

export function curatedLabels(id, locale = 'en') {
  const place = popular.find(p => p.id === id)
  if (!place) return null
  const isStation = isStationPrediction(place)
  const name = locale === 'ko' ? place.nameKo || place.name : place.name
  const address = locale === 'ko' ? place.addressKo || place.address : place.address
  return { name, address, isStation, displayAddress: locale === 'ko' ? address : stationDisplayAddress(address, isStation) }
}

export function curatedSearchTerms(place, includeAddress = true) {
  return [place.name, place.nameKo, ...(includeAddress ? [place.address, place.addressKo] : []), ...place.aliases].filter(Boolean)
}

export function curatedPlaceForLocale(id, locale = 'en') {
  const place = popular.find(p => p.id === id)
  if (!place) return null
  return { id: place.id, latitude: place.latitude, longitude: place.longitude,
    ...curatedLabels(id, locale), source: 'popular', accuracy: 'building' }
}

/** Search the shared, curated directory without a network request. */
export function searchCuratedPlaces(query, locale = 'en') {
  const context = stationSearchContext(query)
  const q = normalizePlaceQuery(query.trim())
  const input = normalizePlaceQuery(context.input)
  const matches = popular.filter(place => curatedSearchTerms(place).some(alias => {
    const key = normalizePlaceQuery(alias)
    return !q || key.includes(q) || (context.station && !context.exit && key.includes(input))
  }))
  const exact = q.length >= 2 ? matches.filter(place => curatedSearchTerms(place, false).some(alias => {
    const key = normalizePlaceQuery(alias)
    return key === q || (context.station && !context.exit && key === input)
  })) : []
  return [...exact, ...matches.filter(place => !exact.includes(place))]
    .slice(0, 6).map(place => ({ id: place.id, ...curatedLabels(place.id, locale) }))
}
