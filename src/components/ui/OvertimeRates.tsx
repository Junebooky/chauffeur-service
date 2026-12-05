import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Plus, Minus, X } from 'lucide-react'
import { useLocale } from '../../i18n/provider'
import { OVERTIME_RATE_BANDS, EXCESS_MILEAGE_RATE, overtimeTiers, vehicleTier } from '../../regional-pricing.mjs'
import { money } from '../../utils'

/** Shared additional-charge disclosure; never modifies the booking total. */
type Props = {
  context?: 'pricing' | 'vehicle' | 'details'
  vehicleIds?: string[]
  vehicleLabel?: string
}

export default function OvertimeRates({ context = 'pricing', vehicleIds = [], vehicleLabel }: Props = {}) {
  const { t } = useLocale()
  const [expanded, setExpanded] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [mobileSheet, setMobileSheet] = useState(() => context === 'pricing' && matchMedia('(max-width: 1023px)').matches)
  useEffect(() => {
    if (context !== 'pricing') return
    const media = matchMedia('(max-width: 1023px)')
    const update = () => { setExpanded(false); setMobileSheet(media.matches) }
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [context])
  useLayoutEffect(() => {
    const el = dialog.current
    if (!mobileSheet || !expanded || !el) return
    el.showModal()
    return () => { if (el.open) el.close() }
  }, [mobileSheet, expanded])
  const closeSheet = () => { setExpanded(false); requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true })) }
  const tiers = context === 'pricing' ? ['standard', 'premium'] as const : overtimeTiers(vehicleIds)
  const unknown = context !== 'pricing' && vehicleIds.some(id => !vehicleTier(id))
  const id = context === 'pricing' ? 'pricing-overtime' : 'booking-' + context + '-overtime'
  const compact = context === 'details'
  const groupLabels = { standard: 'Carnival / Staria', premium: 'G90L / Sprinter' } as const

  useEffect(() => {
    if (mobileSheet || !expanded || !panel.current) return
    const el = panel.current
    const section = el.closest<HTMLElement>('#services')
    if (section && matchMedia('(min-width: 1024px)').matches) {
      // Scroll the pricing section, not the section-snapping journey root.
      const remaining = el.getBoundingClientRect().bottom - section.getBoundingClientRect().bottom + 20
      if (remaining > 0) section.scrollBy({ top: remaining, behavior: 'instant' })
    } else {
      el.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    }
  }, [expanded, mobileSheet])

  const ratePanel = (
    <div id={id + '-panel'} ref={panel} hidden={!expanded} role="region" aria-labelledby={id + (mobileSheet ? '-title' : '-trigger')} className="scroll-mt-[calc(var(--header)+12px)] px-1 pb-3">
        {tiers.length > 0 && <table className="w-full table-fixed border-collapse !font-sans text-[11px] sm:text-xs">
          <thead className="text-white/70">
            <tr className="border-b border-white/15">
              <th scope="col" className={tiers.length === 1 ? 'w-[50%] py-2 text-left font-normal' : 'w-[32%] py-2 text-left font-normal'}>{t('Time (KST)')}</th>
              {tiers.map(tier => <th key={tier} scope="col" className="px-1 py-2 text-right font-normal">{t(groupLabels[tier])}</th>)}
            </tr>
          </thead>
          <tbody className="text-white/90">
            {OVERTIME_RATE_BANDS.map(band => (
              <tr key={band.start} className="border-b border-white/10">
                <th scope="row" className="py-2 text-left font-normal tabular-nums">{band.start}–{band.end}</th>
                {tiers.map(tier => <td key={tier} data-rate-tier={tier} className="px-1 py-2 text-right font-light tabular-nums whitespace-nowrap">{money(band[tier])}{t('/h')}</td>)}
              </tr>
            ))}
          </tbody>
        </table>}
        {unknown && <p className="!m-0 py-2 text-xs text-white/70">{t('Overtime rates for other vehicles are available on request.')}</p>}
        <div className="flex items-center justify-between gap-3 py-3">
          <div>
            <span className="block !font-sans text-xs font-normal text-white/90">{t('Excess Mileage')}</span>
            <span className="block !font-sans text-[11px] font-light text-white/65">{t('Beyond')} {EXCESS_MILEAGE_RATE.thresholdKm} km · {t('All vehicles')}</span>
          </div>
          <span className="shrink-0 !font-sans text-sm font-light tabular-nums text-white/90">{money(EXCESS_MILEAGE_RATE.perKm)}{t('/km')}</span>
        </div>
        <p className="!m-0 !font-sans text-[10.5px] font-light text-white/65">{t('KRW · TAX excluded')}</p>
      </div>
  )
  return (
    <div className={context === 'pricing' ? 'pricing-overtime shrink-0 border-y border-white/20' : 'booking-overtime shrink-0 min-w-0 border-t border-white/15'} data-rate-context={context}>
      {compact && <p className="!m-0 pt-2 !font-sans text-[11px] font-light leading-relaxed text-white/70">{t('Overtime and excess mileage charges may apply.')}</p>}
      <button
        ref={trigger}
        id={id + '-trigger'}
        type="button"
        aria-expanded={expanded}
        aria-controls={id + '-panel'}
        onClick={() => setExpanded(value => !value)}
        className="flex min-h-[48px] w-full items-center justify-between gap-4 px-1 py-2 text-left focus-visible:outline-offset-[-3px]"
      >
        <span className="min-w-0">
          <span className="block !font-sans text-[13px] font-normal text-white/90 sm:text-sm">{t(compact ? 'View additional rates' : 'Overtime & Mileage Rates')}</span>
          {!compact && <span className="block !font-sans text-[11px] font-light text-white/65">{vehicleLabel || t('View additional service charges')}</span>}
        </span>
        {expanded ? <Minus size={17} strokeWidth={1.3} className="shrink-0 text-white/70" aria-hidden="true" /> : <Plus size={17} strokeWidth={1.3} className="shrink-0 text-white/70" aria-hidden="true" />}
      </button>
      {mobileSheet ? (expanded && createPortal(
        <dialog ref={dialog} className="pricing-overtime-sheet" aria-labelledby={id + '-title'} onCancel={event => { event.preventDefault(); closeSheet() }} onClick={event => { if (event.target === event.currentTarget) closeSheet() }}>
          <div className="pricing-overtime-sheet-inner">
            <div className="pricing-overtime-sheet-handle" aria-hidden="true" />
            <header><h3 id={id + '-title'}>{t('Overtime & Mileage Rates')}</h3><button type="button" aria-label={t('Close rates')} onClick={closeSheet}><X size={20} /></button></header>
            {ratePanel}
          </div>
        </dialog>, document.body
      )) : ratePanel}
    </div>
  )
}
