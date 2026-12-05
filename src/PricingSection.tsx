import { useLocale } from './i18n/provider'
import { useEffect, useRef, useState } from 'react'
import catalog from './catalog.json'
import { regionalRate, SERVICE_REGIONS, REGION_LABELS } from './regional-pricing.mjs'
import { money } from './utils'
import { customQuoteEmail } from './contact'
import SectionEyebrow from './components/ui/SectionEyebrow'
import DisplayHeading from './components/ui/DisplayHeading'
import OvertimeRates from './components/ui/OvertimeRates'
import { trackContactClick, trackPricingSelect } from './analytics.mjs'

type PricingSectionProps = {
  onSelectService: (serviceId: string) => void
  goTo: (index: number) => void
  usdRate?: number
}

const airportService = catalog.services.find((service) => service.id === 'airport')!
const scheduleService = catalog.services.find((service) => service.id === 'day')!

/** Regional rates are shared with the reservation engine. */
const PRICE_TIERS = [
  {
    id: 'standard',
    label: 'Carnival · Staria',
    category: 'STANDARD FLEET',
    representativeVehicleId: 'carnival_limousine',
  },
  {
    id: 'premium',
    label: 'Genesis G90L · Mercedes-Benz Sprinter',
    category: 'PREMIUM FLEET',
    representativeVehicleId: 'g90',
  },
] as const

const CUSTOM_SERVICE_EXAMPLES = [
  'Executive Golf Tour',
  'Private Sightseeing Tour',
  'K-Beauty & Wellness Tour',
  'Corporate Roadshows Tour',
] as const

const PRICING_PLANS = [
  {
    id: 'pickup',
    serviceId: 'airport',
    lines: ['Pick-up', 'Service'] as const,
    image: '/media/price/price_airport.png',
    alt: 'Private jet parked on an illuminated runway at night',
    eyebrow: `SERVICE · ${airportService.unit.toUpperCase()}`,
    subtitle: 'Airport arrivals & departures',
  },
  {
    id: 'schedule',
    serviceId: 'day',
    lines: ['Schedule', 'Service'] as const,
    image: '/media/price/price_full.png',
    alt: 'Scenic mountain highway at sunset',
    eyebrow: `SERVICE · ${scheduleService.unit.toUpperCase()}`,
    subtitle: 'Dedicated service for your schedule',
  },
  {
    id: 'custom',
    serviceId: null,
    lines: ['Custom'] as const,
    image: '/media/price/price_custom.png',
    alt: 'Illuminated luxury hotel entrance at night',
    eyebrow: 'BESPOKE ITINERARY',
    subtitle: 'Tailored to your plans',
  },
] as const

const BEAM_GRADIENT =
  'bg-[conic-gradient(from_0deg,transparent_0deg,transparent_58deg,rgba(246,234,216,0.25)_72deg,rgba(255,250,242,0.92)_86deg,#ffffff_90deg,rgba(255,250,242,0.92)_94deg,rgba(246,234,216,0.25)_108deg,transparent_122deg,transparent_238deg,rgba(246,234,216,0.25)_252deg,rgba(255,250,242,0.92)_266deg,#ffffff_270deg,rgba(255,250,242,0.92)_274deg,rgba(246,234,216,0.25)_288deg,transparent_302deg,transparent_360deg)]'

const BEAM_MASK_STYLE = {
  WebkitMask:
    'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
  WebkitMaskComposite: 'xor',
  mask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
  maskComposite: 'exclude',
} as const

export default function PricingSection({
  onSelectService,
  goTo,
}: PricingSectionProps) {
  const { t } = useLocale()
  const trackRef = useRef<HTMLDivElement>(null)
  const pendingTargetRef = useRef<number | null>(null)
  const pendingClearTimerRef = useRef(0)
  const settledIndexRef = useRef(0)
  const [activePlanIndex, setActivePlanIndex] = useState(0)
  const [statusAnnouncement, setStatusAnnouncement] = useState('')
  const [mobilePricing, setMobilePricing] = useState(() => matchMedia('(max-width: 1023px)').matches)
  useEffect(() => {
    const media = matchMedia('(max-width: 1023px)')
    const update = () => setMobilePricing(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    const track = trackRef.current
    if (!track) return

    const nearestIndex = () => {
      const slides = Array.from(track.children) as HTMLElement[]
      if (!slides.length) return 0
      const trackRect = track.getBoundingClientRect()
      const trackCenter = trackRect.left + trackRect.width / 2
      let bestIndex = 0
      let bestDist = Infinity
      slides.forEach((slide, index) => {
        const slideRect = slide.getBoundingClientRect()
        const slideCenter = slideRect.left + slideRect.width / 2
        const dist = Math.abs(slideCenter - trackCenter)
        if (dist < bestDist) {
          bestDist = dist
          bestIndex = index
        }
      })
      return bestIndex
    }

    let raf = 0
    let settleTimer = 0
    const hasScrollEnd = 'onscrollend' in window

    const clearPending = () => {
      pendingTargetRef.current = null
      window.clearTimeout(pendingClearTimerRef.current)
    }

    const handleSettle = () => {
      clearPending()
      const index = nearestIndex()
      setActivePlanIndex(index)
      if (index !== settledIndexRef.current) {
        settledIndexRef.current = index
        setStatusAnnouncement(
          `Slide ${index + 1} of ${PRICING_PLANS.length}: ${PRICING_PLANS[index].lines.join(' ')}`,
        )
      }
    }

    const handleScroll = () => {
      if (pendingTargetRef.current === null) {
        cancelAnimationFrame(raf)
        raf = requestAnimationFrame(() => {
          setActivePlanIndex(nearestIndex())
        })
      }
      window.clearTimeout(settleTimer)
      settleTimer = window.setTimeout(handleSettle, 140)
    }

    track.addEventListener('scroll', handleScroll, { passive: true })
    track.addEventListener('touchstart', clearPending, { passive: true })
    track.addEventListener('pointerdown', clearPending, { passive: true })
    track.addEventListener('wheel', clearPending, { passive: true })
    if (hasScrollEnd) track.addEventListener('scrollend', handleSettle)

    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(settleTimer)
      window.clearTimeout(pendingClearTimerRef.current)
      track.removeEventListener('scroll', handleScroll)
      track.removeEventListener('touchstart', clearPending)
      track.removeEventListener('pointerdown', clearPending)
      track.removeEventListener('wheel', clearPending)
      if (hasScrollEnd) track.removeEventListener('scrollend', handleSettle)
    }
  }, [])

  const scrollToPlan = (index: number) => {
    const track = trackRef.current
    const slide = track?.children[index] as HTMLElement | undefined
    setActivePlanIndex(index)
    if (!track || !slide) return
    const trackRect = track.getBoundingClientRect()
    const slideRect = slide.getBoundingClientRect()
    const targetLeft = Math.max(
      0,
      track.scrollLeft + (slideRect.left - trackRect.left) - (trackRect.width - slideRect.width) / 2,
    )
    window.clearTimeout(pendingClearTimerRef.current)
    if (Math.abs(targetLeft - track.scrollLeft) < 2) {
      pendingTargetRef.current = null
      return
    }
    pendingTargetRef.current = index
    pendingClearTimerRef.current = window.setTimeout(() => {
      pendingTargetRef.current = null
    }, 500)
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    track.scrollTo({
      left: targetLeft,
      behavior: reduce ? 'auto' : 'smooth',
    })
  }

  const navigateToReservation = (serviceId: 'airport' | 'day' | null) => {
    const planId =
      serviceId === 'airport'
        ? 'pickup'
        : serviceId === 'day'
          ? 'schedule'
          : 'custom'
    trackPricingSelect(planId, serviceId)
    if (serviceId === null) {
      trackContactClick('pricing_custom', 'email')
      window.location.href = customQuoteEmail()
      return
    }
    onSelectService(serviceId)
    goTo(3)
  }

  return (
    <section
      id="services"
      aria-labelledby="services-title"
      className="relative flex min-h-dvh w-full snap-start snap-always flex-col overflow-x-hidden overflow-y-auto bg-[#050608] px-[clamp(20px,4.5vw,84px)] pt-[calc(var(--header)+24px)] pb-[max(3.5rem,calc(env(safe-area-inset-bottom,0px)+2rem))] antialiased select-none lg:h-dvh lg:pb-5"
    >
      {/* Full-bleed architectural lighting background */}
      <img
        src="/media/price/bg_price.png"
        alt=""
        aria-hidden="true"
        loading="lazy"
        decoding="async"
        draggable={false}
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center brightness-115 contrast-105"
      />

      {/* Content Wrapper */}
      <div className="pricing-layout relative z-10 mx-auto flex w-full max-w-[1380px] shrink-0 flex-col gap-9 lg:min-h-full lg:gap-4">
        {/* Section Header positioned higher up */}
        <div className="pricing-heading pl-1">
          <div className="pricing-eyebrow mb-3.5">
            <SectionEyebrow linePosition="after">PRICING PLANS</SectionEyebrow>
          </div>
          <h2
            id="services-title"
            className="!m-0 !font-sans !text-[clamp(34px,3.6vw,56px)] !font-thin !tracking-[-0.018em] !leading-[1.1] !text-[#f4f5f7]"
          >
            Tailored Chauffeur Services
          </h2>
          <p className="!mt-3 !font-sans !text-[clamp(12.5px,1.04vw,16px)] !font-extralight !tracking-[0.01em] !text-[#d1d5db]/85">
            {t("Choose a pick-up, plan your schedule, or tell us what you have in mind.")}
          </p>
        </div>

        {/* Three equally sized editorial cards; horizontal touch carousel on mobile. */}
        <div
          role="region"
          aria-roledescription="carousel"
          aria-label="Pricing plans"
          className="shrink-0 lg:my-auto"
        >
          <div
            ref={trackRef}
            tabIndex={0}
            role="group"
            aria-label="Pricing plan slides"
            className="pricing-carousel-track relative -mx-[clamp(20px,4.5vw,84px)] flex w-auto snap-x snap-mandatory gap-4 overflow-x-auto px-[clamp(20px,4.5vw,84px)] pb-2 lg:mx-0 lg:grid lg:w-full lg:snap-none lg:grid-cols-3 lg:gap-7 lg:overflow-visible lg:p-0 xl:gap-8"
          >
            {PRICING_PLANS.map((plan, index) => (
              <article
                key={plan.id}
                role="group"
                aria-roledescription="slide"
                aria-label={`${index + 1} of ${PRICING_PLANS.length}`}
                className="pricing-plan-card group relative flex min-h-[clamp(380px,49dvh,525px)] w-[82dvw] max-w-[360px] shrink-0 snap-center snap-always flex-col justify-between rounded-[18px] border border-[#e5dfd5]/35 bg-[#050608] shadow-[0_26px_60px_rgba(0,0,0,0.84),inset_0_1px_0_rgba(255,250,242,0.26)] transition-all duration-300 hover:-translate-y-1 hover:border-[#f4f5f7]/30 focus-within:-translate-y-1 focus-within:border-[#f4f5f7]/40 lg:h-[clamp(400px,49dvh,525px)] lg:w-auto lg:max-w-none lg:shrink lg:snap-none"
              >
                {/* Clockwise Border Beam Halo (subtle soft bloom on hover/focus, active slide only on mobile) */}
                <span
                  aria-hidden="true"
                  style={BEAM_MASK_STYLE}
                  className={`pointer-events-none absolute -inset-[1px] z-20 overflow-hidden rounded-[19px] p-[1.5px] opacity-0 blur-[2px] transition-opacity duration-300 group-hover:opacity-45 group-focus-within:opacity-45 ${activePlanIndex === index ? 'max-lg:opacity-40' : 'max-lg:opacity-0'
                    }`}
                >
                  <span
                    className={`absolute top-1/2 left-1/2 aspect-square w-[260%] motion-safe:animate-border-beam ${activePlanIndex === index ? '' : 'max-lg:[animation-play-state:paused]'
                      } ${BEAM_GRADIENT}`}
                  />
                </span>

                {/* Clockwise Border Beam Crisp 1px Ring (on hover/focus, active slide only on mobile) */}
                <span
                  aria-hidden="true"
                  style={BEAM_MASK_STYLE}
                  className={`pointer-events-none absolute inset-0 z-30 overflow-hidden rounded-[18px] p-[1px] opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-within:opacity-100 ${activePlanIndex === index ? 'max-lg:opacity-95' : 'max-lg:opacity-0'
                    }`}
                >
                  <span
                    className={`absolute top-1/2 left-1/2 aspect-square w-[260%] motion-safe:animate-border-beam ${activePlanIndex === index ? '' : 'max-lg:[animation-play-state:paused]'
                      } ${BEAM_GRADIENT}`}
                  />
                </span>

                {/* Desktop editorial artwork and hover drawer remain unchanged. */}
                {!mobilePricing && <div className="relative flex h-full w-full flex-col justify-between overflow-clip rounded-[17px]">
                  <img
                    src={plan.image}
                    alt={plan.alt}
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-[79%] w-full object-cover object-center transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                  />

                  {/* Seamless gradient fade between the top #050608 header area and the card artwork */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,#050608_0%,#050608_21%,rgba(5,6,8,0.78)_34%,rgba(5,6,8,0)_49%)]"
                  />

                  <header className="relative z-10 px-6 pt-7 sm:px-8 sm:pt-8">
                    <span
                      aria-hidden="true"
                      className="mb-4 block h-px w-8 bg-[#f4f5f7]/80"
                    />
                    <h3 className="!m-0 !font-sans !font-thin">
                      <button
                        type="button"
                        onClick={() => navigateToReservation(plan.serviceId)}
                        className="text-left !font-sans !text-[clamp(22px,2vw,31px)] !font-thin !leading-[1.18] !tracking-[-0.012em] !text-[#f4f5f7] focus-visible:outline-offset-4 focus-visible:outline-white/80"
                      >
                        {plan.lines.map((line) => (
                          <span key={line} className="block">
                            {line}
                          </span>
                        ))}
                      </button>
                    </h3>
                  </header>

                  {/* Hover/focus drawer; on touch devices both rates stay visible. */}
                  <div className="pointer-events-auto relative z-10 mt-auto translate-y-full bg-[linear-gradient(180deg,rgba(5,6,8,0)_0%,rgba(5,6,8,0.87)_25%,rgba(5,6,8,0.97)_100%)] px-6 pt-6 pb-4 opacity-0 transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100 sm:px-8 sm:pb-5 [@media(hover:none)]:translate-y-0 [@media(hover:none)]:opacity-100">
                    <div className="border-t border-white/20 pt-4">
                      <span className="block whitespace-nowrap !font-sans text-[9px] sm:text-[10px] !font-normal tracking-[0.12em] text-white/75 uppercase">
                        {t(plan.eyebrow)}
                        {plan.serviceId !== null && (
                          <span className="pricing-service-window ml-1 whitespace-nowrap normal-case tracking-normal text-white/65">{t('(9 AM – 6 PM)')}</span>
                        )}
                      </span>
                      {plan.serviceId !== null ? (
                        <>
                          <div className="mt-2.5 flex flex-col gap-2">
                            {PRICE_TIERS.map((tier) => (
                              <div key={tier.id} className="flex flex-col gap-1 border-b border-white/15 pb-2 last:border-b-0 last:pb-0">
                                <p className="!m-0 !font-sans text-[12px] !font-light leading-tight text-white">{tier.label}</p>
                                <span className="!font-sans text-[8px] font-normal tracking-[0.13em] text-white/55">{t(tier.category)}</span>
                                {SERVICE_REGIONS[plan.serviceId!].map((region) => {
                                  const price = regionalRate(plan.serviceId, region, tier.representativeVehicleId)
                                  return (
                                    <div key={region} className="flex items-baseline justify-between gap-2">
                                      <span className="min-w-0 !font-sans text-[11px] !font-light leading-tight text-white/75">{t(REGION_LABELS[region])}</span>
                                      <strong className="shrink-0 !font-sans text-[clamp(14px,1.2vw,18px)] !font-extralight tracking-[-0.025em] text-white tabular-nums">
                                        {price === null ? t('Ask for rate') : money(price)}
                                      </strong>
                                    </div>
                                  )
                                })}
                              </div>
                            ))}
                          </div>
                          <p className="!mt-3 !mb-0 !font-sans text-[10.5px] !font-light text-white/70">
                            {t("KRW · TAX excluded")}
                          </p>
                        </>
                      ) : (
                        <>
                          <strong className="mt-3 block !font-sans text-[clamp(24px,2vw,30px)] !font-extralight tracking-[-0.02em] text-white">
                            {t("Tailored Quote")}
                          </strong>
                          <ul className="!mt-2 !mb-0 !list-none !pl-0 flex flex-col gap-1.5 !font-sans text-[12px] !font-light leading-[1.4] text-white/75">
                            {CUSTOM_SERVICE_EXAMPLES.map((example) => (
                              <li key={example}>{t(example)}</li>
                            ))}
                          </ul>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => navigateToReservation(plan.serviceId)}
                        aria-label={plan.serviceId === null ? 'Email us for a custom quote' : `Plan your ${plan.lines.join(' ').toLowerCase()} journey`}
                        className="relative z-40 mt-3 inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 py-2 !font-sans text-[13px] !font-light text-white/90 transition-colors hover:text-white hover:underline focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white lg:min-h-0 lg:py-0 lg:text-[11px]"
                      >
                        {t(plan.serviceId === null ? 'Email us for a custom quote' : 'Plan your journey')}
                        <span aria-hidden="true">→</span>
                      </button>
                    </div>
                  </div>
                </div>}
                {mobilePricing && (
                  <div className="pricing-mobile-card">
                    <header className="pricing-mobile-art">
                      <img src={plan.image} alt={plan.alt} loading="lazy" decoding="async" draggable={false} />
                      <div className="pricing-mobile-art-copy">
                        <DisplayHeading as="h3">{t(plan.lines.join(' '))}</DisplayHeading>
                        <p>{t(plan.eyebrow)}{plan.serviceId !== null && <span className="pricing-service-window"> {t('(9 AM – 6 PM)')}</span>}</p>
                      </div>
                    </header>
                    <div className="pricing-mobile-body">
                      {plan.serviceId !== null ? (
                        <>
                          <table className="pricing-matrix" aria-label={t('Regional pricing')}>
                            <thead><tr>
                              <th scope="col">{t('Region')}</th>
                              {PRICE_TIERS.map(tier => <th scope="col" key={tier.id}>
                                <span>{t(tier.id === 'standard' ? 'Standard' : 'Premium')}</span>
                                <small>{t(tier.id === 'standard' ? 'Carnival / Staria' : 'G90L / Sprinter')}</small>
                              </th>)}
                            </tr></thead>
                            <tbody>
                              {SERVICE_REGIONS[plan.serviceId!].map(region => <tr key={region}>
                                <th scope="row">{t(REGION_LABELS[region])}</th>
                                {PRICE_TIERS.map(tier => {
                                  const price = regionalRate(plan.serviceId, region, tier.representativeVehicleId)
                                  return <td key={tier.id}><strong className="tabular-nums">{price === null ? t('Ask for rate') : money(price)}</strong></td>
                                })}
                              </tr>)}
                            </tbody>
                          </table>
                          <p className="pricing-mobile-tax">{t('KRW · TAX excluded')}</p>
                        </>
                      ) : (
                        <div className="pricing-mobile-custom">
                          <strong>{t('Tailored Quote')}</strong>
                          <ul>{CUSTOM_SERVICE_EXAMPLES.map(example => <li key={example}>{t(example)}</li>)}</ul>
                        </div>
                      )}
                      <button type="button" className="pricing-mobile-cta" onClick={() => { navigateToReservation(plan.serviceId) }}
                        aria-label={plan.serviceId === null ? 'Email us for a custom quote' : `Plan your ${plan.lines.join(' ').toLowerCase()} journey`}>
                        {t(plan.serviceId === null ? 'Email us for a custom quote' : 'Plan your journey')} <span aria-hidden="true">→</span>
                      </button>
                    </div>
                  </div>
                )}
              </article>
            ))}
          </div>
          <p className="sr-only" role="status" aria-live="polite">
            {statusAnnouncement}
          </p>
          <nav
            className="pricing-carousel-markers mt-4 flex items-center justify-center gap-1 lg:hidden"
            aria-label="Choose a pricing plan"
          >
            {PRICING_PLANS.map((plan, index) => (
              <button
                key={plan.id}
                type="button"
                className="pricing-carousel-marker"
                aria-label={`Show ${plan.lines.join(' ')} (${index + 1} of ${PRICING_PLANS.length})`}
                aria-current={activePlanIndex === index ? 'true' : undefined}
                onClick={() => scrollToPlan(index)}
              >
                <span className="pricing-carousel-marker-dot" aria-hidden="true" />
              </button>
            ))}
          </nav>
        </div>
        <OvertimeRates />
      </div>
    </section>
  )
}
