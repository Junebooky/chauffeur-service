import { curatedLabels, curatedPlaceForLocale, searchCuratedPlaces } from './i18n/curated-places.mjs'
import { useLocale } from './i18n/provider'
import { newBookingId, withBookingTimeout } from './booking-compat.mjs'
import { Fragment, useEffect, useLayoutEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, LoaderCircle, MapPin, Navigation, Search, TrainFront, X } from 'lucide-react'

export type Place = {
  id: string
  name: string
  address: string
  latitude: number
  longitude: number
  source: string
  selectionToken?: string
  administrativeArea?: string
  displayAddress?: string
  isStation?: boolean
}
type Suggestion = Pick<Place, 'id' | 'name' | 'address' | 'displayAddress' | 'isStation'>
type DisplaySuggestion = Suggestion & { fromTrip?: boolean }
const normalizeQuery = (text: string) =>
  text.normalize('NFKC').normalize('NFD').replace(/\p{M}/gu, '')
    .toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

type Props = {
  name: string
  label: string
  value: string
  place: Place | null
  placeholder?: string
  rightIcon?: 'pin' | 'nav' | 'none'
  labelIcon?: boolean
  /** Verified places selected in this booking; never stored between sessions. */
  recentPlaces?: Place[]
  onChange: (value: string, place: Place | null) => void
}
export default function AddressSearch({
  name,
  label,
  value: committedValue,
  place: committedPlace,
  placeholder = 'Airport, hotel or address in any language',
  rightIcon = 'none',
  labelIcon = true,
  recentPlaces = [],
  onChange,
}: Props) {
  const { locale, t } = useLocale()
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDialogElement>(null)
  const mobileInput = useRef<HTMLInputElement>(null)
  const [mobile, setMobile] = useState(() => matchMedia('(max-width: 1023px) and (pointer: coarse)').matches)
  const [draft, setDraft] = useState('')
  const session = useRef(newBookingId())
  const requestVersion = useRef(0)
  const justCompletedComposition = useRef(false)
  const composing = useRef(false)
  const [open, setOpen] = useState(false)
  const value = mobile && open ? draft : committedValue
  const place = mobile && open ? null : committedPlace
  const [loading, setLoading] = useState(false)
  const [resolving, setResolving] = useState(false)
  const [results, setResults] = useState<Suggestion[]>([])
  const [mode, setMode] = useState('popular')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [highlight, setHighlight] = useState(-1)
  const [retry, setRetry] = useState(0)
  const [position, setPosition] = useState({
    left: 0,
    top: 0,
    width: 0,
    maxHeight: 280,
  })

  useEffect(() => {
    const media = matchMedia('(max-width: 1023px) and (pointer: coarse)')
    const change = () => { requestVersion.current++; setResolving(false); setOpen(false); setMobile(media.matches) }
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])

  const dismiss = () => {
    requestVersion.current++
    composing.current = false
    setResolving(false)
    setOpen(false)
  }
  const openSheet = () => {
    setDraft(committedPlace ? '' : committedValue)
    setOpen(true)
  }
  useLayoutEffect(() => {
    const dialog = sheet.current
    if (!mobile || !open || !dialog) return
    dialog.showModal()
    return () => { if (dialog.open) dialog.close() }
  }, [mobile, open])

  // The bundled directory remains usable even when the Places API fails.
  // Reservation submission still canonicalizes curated IDs on the server.
  const selectedLabels = place ? curatedLabels(place.id, locale) : null
  const queryKey = normalizeQuery(value.trim())
  const seenRecent = new Set<string>()
  const recentMatches = recentPlaces.filter((candidate) => {
    if (!candidate?.id || seenRecent.has(candidate.id) || candidate.id === place?.id)
      return false
    seenRecent.add(candidate.id)
    return !queryKey || [candidate.name, candidate.address, candidate.displayAddress || '', ...(['en', 'ko'].flatMap(lang => { const labels = curatedLabels(candidate.id, lang); return labels ? [labels.name, labels.address] : [] }))]
      .some((text) => normalizeQuery(text).includes(queryKey))
  }).slice(0, 6)
  const recentIds = new Set(recentMatches.map((candidate) => candidate.id))
  const localResults = searchCuratedPlaces(value, locale)
  const localIds = new Set(localResults.map(result => result.id))
  const visibleResults: DisplaySuggestion[] = [
    ...recentMatches.map((candidate) => ({
      id: candidate.id,
      name: candidate.name,
      address: candidate.address,
      displayAddress: candidate.displayAddress,
      isStation: candidate.isStation,
      ...curatedLabels(candidate.id, locale),
      fromTrip: true,
    })),
    ...localResults.filter(result => !recentIds.has(result.id)),
    ...(!loading ? results.filter((result) => !recentIds.has(result.id) && !localIds.has(result.id)).map(result => ({ ...result, ...curatedLabels(result.id, locale) })) : []),
  ]

  useEffect(() => {
    input.current?.setCustomValidity(
      committedValue && !committedPlace
        ? t('Choose a place from the suggestions to confirm its address.')
        : '',
    )
  }, [committedValue, committedPlace, t])
  useEffect(() => {
    // Important: do not block search while a Korean IME composition is active.
    // Some browsers keep composition open until a click/blur; blocking it
    // causes an apparent 'search only after clicking again' delay.
    if (!open || place) return
    const controller = new AbortController()
    setError('')
    setNotice('')
    setResults([])
    setMode('popular')
    setHighlight(-1)
    // An empty or single-character query never requires the network.
    if (queryKey.length < 2) {
      setLoading(false)
      return
    }
    setLoading(true)
    let timeout = 0
    // Live suggestions appear during ongoing Korean composition, not only
    // after it ends. Debounce keeps paid Google requests bounded.
    const delay = justCompletedComposition.current
      ? 0
      : /\p{Script=Hangul}/u.test(value) ? 130 : 250
    justCompletedComposition.current = false
    const timer = setTimeout(() => {
      timeout = window.setTimeout(() => {
        controller.abort()
        setLoading(false)
        setError('Live address search is temporarily unavailable. Please retry or choose a popular location.')
      }, 9000)
      fetch('/api/places/search', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: value, sessionToken: session.current, locale }),
      })
        .then(async (response) => {
          if (!(response.headers.get('content-type') || '').includes('application/json'))
            throw new Error('Address search is unavailable. Please try again.')
          const data = await response.json()
          if (!response.ok)
            throw new Error(data.error || 'Address search is unavailable.')
          if (!Array.isArray(data.results) || !['popular', 'google'].includes(data.mode))
            throw new Error('Address search is unavailable. Please try again.')
          return data
        })
        .then((data) => {
          if (!controller.signal.aborted) {
            setResults(data.results)
            setMode(data.mode)
            setNotice(data.notice || '')
          }
        })
        .catch((err) => {
          if (!controller.signal.aborted)
            setError(
              err instanceof TypeError
                ? 'Address search is unavailable. Please try again.'
                : err.message,
            )
        })
        .finally(() => {
          window.clearTimeout(timeout)
          if (!controller.signal.aborted) setLoading(false)
        })
    }, delay)
    return () => {
      clearTimeout(timer)
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [value, queryKey, open, place, locale, retry])
  useEffect(() => {
    if (!open) return
    const reposition = () => {
      const rect = input.current?.getBoundingClientRect()
      if (!rect) return
      const viewportHeight = window.visualViewport?.height || innerHeight
      const viewportWidth = window.visualViewport?.width || innerWidth
      const offsetTop = window.visualViewport?.offsetTop || 0
      const offsetLeft = window.visualViewport?.offsetLeft || 0
      if (mobile) {
        setPosition({ left: offsetLeft, top: offsetTop, width: viewportWidth, maxHeight: viewportHeight })
        return
      }
      const minTop = offsetTop + 8
      const bottom = offsetTop + viewportHeight - 8
      const below = bottom - rect.bottom - 6
      const above = rect.top - minTop - 6
      const upwards = below < 180 && above > below
      const available = upwards ? above : below
      const maxHeight = Math.max(0, Math.min(430, viewportHeight - 16, Math.max(100, available)))
      const width = Math.max(0, Math.min(rect.width, viewportWidth - 24))
      const left = Math.max(offsetLeft + 12, Math.min(rect.left, offsetLeft + viewportWidth - width - 12))
      const preferredTop = upwards ? rect.top - maxHeight - 6 : rect.bottom + 6
      setPosition({ left, width, top: Math.max(minTop, Math.min(preferredTop, bottom - maxHeight)), maxHeight })
    }
    const outside = (e: PointerEvent) => {
      if (mobile) return
      if (
        !input.current?.contains(e.target as Node) &&
        !popup.current?.contains(e.target as Node)
      )
        setOpen(false)
    }
    reposition()
    window.addEventListener('scroll', reposition, true)
    window.addEventListener('resize', reposition)
    window.visualViewport?.addEventListener('resize', reposition)
    window.visualViewport?.addEventListener('scroll', reposition)
    document.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('scroll', reposition, true)
      window.removeEventListener('resize', reposition)
      window.visualViewport?.removeEventListener('resize', reposition)
      window.visualViewport?.removeEventListener('scroll', reposition)
      document.removeEventListener('pointerdown', outside)
    }
  }, [open, mobile])

  useEffect(() => {
    if (open && highlight >= 0)
      document
        .getElementById(`${id}-option-${highlight}`)
        ?.scrollIntoView({ block: 'nearest' })
  }, [highlight, open, id])

  const updateQuery = (next: string) => {
    if (next === value && !place) return
    // Typing invalidates any in-flight selection. The request effect aborts
    // stale lookups so old results cannot replace newer Korean input.
    requestVersion.current++
    setResolving(false)
    setResults([])
    setMode('popular')
    setNotice('')
    setError('')
    if (mobile) setDraft(next)
    else onChange(next, null)
    setOpen(true)
  }

  const select = async (suggestion: Suggestion) => {
    if (resolving) return
    const version = ++requestVersion.current
    const local = curatedPlaceForLocale(suggestion.id, locale)
    if (local) {
      // Only known catalog IDs can take this path; the server re-resolves
      // these IDs independently at reservation submission.
      onChange(local.name, local)
      setOpen(false)
      session.current = newBookingId()
      return
    }
    setResolving(true)
    setError('')
    try {
      const selected = await withBookingTimeout(10000, async (signal) => {
        const response = await fetch('/api/places/resolve', {
          method: 'POST',
          signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: suggestion.id,
            sessionToken: session.current,
            locale,
          }),
        })
        if (!(response.headers.get('content-type') || '').includes('application/json'))
          throw new Error('Address confirmation is unavailable. Please try again.')
        const selected = await response.json()
        if (!response.ok)
          throw new Error(selected.error || 'We could not confirm this address.')
        return selected
      })
      if (version !== requestVersion.current) return
      onChange(selected.name, selected)
      setOpen(false)
      session.current = newBookingId()
    } catch (err) {
      if (version === requestVersion.current)
        setError(
          err instanceof Error
            ? err.message
            : 'Please select the location again.',
        )
    } finally {
      if (version === requestVersion.current) setResolving(false)
    }
  }
  const renderSearchInput = (inSheet: boolean) => (
    <input
          ref={inSheet ? mobileInput : input}
          id={inSheet ? `${id}-sheet-input` : id}
          name={inSheet ? undefined : name}
          aria-label={inSheet ? t(label) : undefined}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open && !place}
          aria-controls={`${id}-list`}
          aria-activedescendant={
            highlight >= 0 ? `${id}-option-${highlight}` : undefined
          }
          aria-describedby={`${id}-help`}
          required={!inSheet}
          maxLength={180}
          autoComplete="off"
          spellCheck={false}
          value={selectedLabels?.name || value}
          placeholder={t(placeholder)}
          onFocus={() => {
            if (!place) setOpen(true)
          }}
          onBlur={(event) => {
            // Mobile keyboards can transiently blur the input with no new
            // focused element. Let the outside pointer handler dismiss it.
            if (!inSheet && event.relatedTarget && !popup.current?.contains(event.relatedTarget)) setOpen(false)
          }}
          onCompositionStart={() => {
            composing.current = true
          }}
          onInput={(event) => {
            // input fires for intermediate Hangul syllables even when the
            // compositionend event is deferred until the next mouse click.
            if (composing.current || (event.nativeEvent as InputEvent).isComposing)
              updateQuery(event.currentTarget.value)
          }}
          onCompositionEnd={(event) => {
            composing.current = false
            // If the final committed value is new, request it immediately.
            // If onInput already synchronized it, keep the existing request:
            // restarting it would just add latency and extra Google calls.
            if (event.currentTarget.value !== value) {
              justCompletedComposition.current = true
              updateQuery(event.currentTarget.value)
            }
          }}
          onChange={(event) => {
            // onInput has already synchronized each composing character.
            if (!composing.current && !(event.nativeEvent as InputEvent).isComposing)
              updateQuery(event.currentTarget.value)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Escape') {
              e.preventDefault()
              dismiss()
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              setOpen(true)
              setHighlight((previous) =>
                visibleResults.length
                  ? (previous +
                      (e.key === 'ArrowDown' ? 1 : -1) +
                      visibleResults.length) %
                    visibleResults.length
                  : -1,
              )
            }
            if (e.key === 'Enter' && open && !place) {
              e.preventDefault()
              if (visibleResults[highlight]) void select(visibleResults[highlight])
            }
          }}
        />
  )
  return (
    <div className={`field address-field ${committedPlace ? 'has-place' : ''}`}>
      <label htmlFor={id}>
        {labelIcon && <MapPin size={13} aria-hidden="true" />} {t(label)}
      </label>
      <div className="address-control">
        {mobile ? (
          <input ref={input} id={id} name={name} readOnly inputMode="none"
            role="button" aria-haspopup="dialog" aria-expanded={open}
            aria-describedby={`${id}-help`} value={committedPlace ? (curatedLabels(committedPlace.id, locale)?.name || committedValue) : committedValue}
            placeholder={t(placeholder)} onClick={openSheet}
            onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openSheet() } }}
          />
        ) : renderSearchInput(false)}
        {committedPlace ? (
          <Check size={15} className="address-check" aria-hidden="true" />
        ) : rightIcon === 'nav' ? (
          <Navigation
            size={15}
            className="address-end-icon"
            aria-hidden="true"
          />
        ) : rightIcon === 'pin' ? (
          <MapPin size={15} className="address-end-icon" aria-hidden="true" />
        ) : null}
      </div>
      <p
        id={`${id}-help`}
        className={`address-help ${committedPlace ? 'resolved' : ''}`}
      >
        {committedPlace
          ? (curatedLabels(committedPlace.id, locale)?.displayAddress || committedPlace.displayAddress || committedPlace.address)
          : t('English, Korean or your own language · South Korea')}
      </p>
      {open &&
        !place &&
        createPortal(
          (() => {
            const content = <div
            ref={popup}
            className={`address-popup${mobile ? ' address-popup-sheet' : ''}`}
            style={mobile ? undefined : position}
            data-native-scroll
          >
            {mobile && <div className="address-sheet-header">
              <div className="address-sheet-title"><h2 id={`${id}-sheet-title`}>{t(label)}</h2><button type="button" aria-label={t('Close location search')} onClick={dismiss}><X size={21} /></button></div>
              <div className="address-sheet-search"><Search size={18} aria-hidden="true" />{renderSearchInput(true)}{value && <button type="button" aria-label={t('Clear search')} onClick={() => { updateQuery(''); mobileInput.current?.focus() }}><X size={16} /></button>}</div>
            </div>}
            <div className={`address-popup-heading ${recentMatches.length ? 'is-trip-recent' : ''}`}>
              {recentMatches.length
                ? <span className="address-trip-heading-rule" aria-hidden="true" />
                : <Search size={12} />}
              {' '}
              {recentMatches.length
                ? t('RECENT FROM THIS TRIP')
                : mode === 'google'
                  ? t('PLACES IN SOUTH KOREA')
                  : queryKey ? t('SUGGESTED PLACES') : t('POPULAR LOCATIONS')}
            </div>
            <div role="status" className="address-status">
              {loading || resolving ? (
                <>
                  <LoaderCircle size={12} className="spin" />{' '}
                  {resolving
                    ? t('Confirming address…')
                    : t('Finding your destination…')}
                </>
              ) : (
                t(error || notice || 'Select a location to confirm its address.')
              )}
              {!loading && !resolving && (error || notice) && value.trim() && (
                <button type="button" className="address-retry" onPointerDown={event => event.preventDefault()} onClick={() => setRetry(n => n + 1)}>{t('Retry')}</button>
              )}
            </div>
            <div
              className="address-results-list"
              id={`${id}-list`}
              role="listbox"
              aria-label={locale === 'ko' ? `${t(label)} 검색 결과` : `${label} suggestions`}
            >
              {visibleResults.map((result, index) => (
                <Fragment key={`${result.fromTrip ? 'trip' : 'search'}-${result.id}`}>
                  {index === recentMatches.length && recentMatches.length > 0 && (
                    <div className="address-popup-heading address-more-places-heading" role="presentation">
                      {mode === 'google' ? t('PLACES IN SOUTH KOREA') : t('SUGGESTED PLACES')}
                    </div>
                  )}
                  <div
                    id={`${id}-option-${index}`}
                    role="option"
                    aria-selected={highlight === index}
                    aria-disabled={resolving}
                    className={`address-result ${highlight === index ? 'highlighted' : ''}`}
                    onPointerDown={(e) => { if (e.pointerType === 'mouse') e.preventDefault() }}
                    onMouseEnter={() => setHighlight(index)}
                    onClick={() => {
                      if (!resolving) void select(result)
                    }}
                  >
                    {result.isStation
                      ? <TrainFront size={14} aria-hidden="true" />
                      : <MapPin size={14} aria-hidden="true" />}
                    <span>
                      {result.name}
                      <small>{result.displayAddress || result.address}</small>
                    </span>
                  </div>
                </Fragment>
              ))}
              {!loading && !visibleResults.length && !error && (
                <p className="address-empty">
                  {t("No matches. Try a hotel, airport terminal or a more specific address.")}
                </p>
              )}
            </div>
            {mode === 'google' && (
              <div className="places-attribution">
                <img
                  src="https://maps.gstatic.com/mapfiles/api-3/images/powered-by-google-on-white3.png"
                  alt="Powered by Google"
                />
              </div>
            )}
          </div>
            return mobile ? <dialog ref={sheet} className="address-sheet-dialog" aria-labelledby={`${id}-sheet-title`} style={{ left: position.left, top: position.top, width: position.width || '100vw', height: position.maxHeight === 280 ? '100dvh' : position.maxHeight }} onCancel={event => { event.preventDefault(); dismiss() }}>{content}</dialog> : content
          })(),
          document.body,
        )}
    </div>
  )
}
