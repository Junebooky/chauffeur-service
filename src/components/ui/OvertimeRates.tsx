import { useEffect, useRef, useState } from 'react'
import { Plus, Minus } from 'lucide-react'
import { useLocale } from '../../i18n/provider'
import { OVERTIME_RATE_BANDS, EXCESS_MILEAGE_RATE } from '../../regional-pricing.mjs'
import { money } from '../../utils'

/** Shared additional-charge disclosure; never modifies the booking total. */
export default function OvertimeRates() {
  const { t } = useLocale()
  const [expanded, setExpanded] = useState(false)
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!expanded || !panel.current) return
    const el = panel.current
    const section = el.closest<HTMLElement>('#services')
    if (section && matchMedia('(min-width: 1024px)').matches) {
      // Scroll the pricing section, not the section-snapping journey root.
      const remaining = el.getBoundingClientRect().bottom - section.getBoundingClientRect().bottom + 20
      if (remaining > 0) section.scrollBy({ top: remaining, behavior: 'instant' })
    } else {
      el.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    }
  }, [expanded])

  return (
    <div className="pricing-overtime shrink-0 border-y border-white/20">
      <button
        id="pricing-overtime-trigger"
        type="button"
        aria-expanded={expanded}
        aria-controls="pricing-overtime-panel"
        onClick={() => setExpanded(value => !value)}
        className="flex min-h-[48px] w-full items-center justify-between gap-4 px-1 py-2 text-left focus-visible:outline-offset-[-3px]"
      >
        <span className="min-w-0">
          <span className="block !font-sans text-[13px] font-normal text-white/90 sm:text-sm">{t('Overtime & Mileage Rates')}</span>
          <span className="block !font-sans text-[11px] font-light text-white/65">{t('View additional service charges')}</span>
        </span>
        {expanded ? <Minus size={17} strokeWidth={1.3} className="shrink-0 text-white/70" aria-hidden="true" /> : <Plus size={17} strokeWidth={1.3} className="shrink-0 text-white/70" aria-hidden="true" />}
      </button>
      <div id="pricing-overtime-panel" ref={panel} hidden={!expanded} role="region" aria-labelledby="pricing-overtime-trigger" className="scroll-mt-[calc(var(--header)+12px)] px-1 pb-3">
        <table className="w-full table-fixed border-collapse !font-sans text-[11px] sm:text-xs">
          <thead className="text-white/70">
            <tr className="border-b border-white/15">
              <th scope="col" className="w-[32%] py-2 text-left font-normal">{t('Time (KST)')}</th>
              <th scope="col" className="w-[34%] px-1 py-2 text-right font-normal">{t('Carnival / Staria')}</th>
              <th scope="col" className="w-[34%] py-2 text-right font-normal">{t('G90L / Sprinter')}</th>
            </tr>
          </thead>
          <tbody className="text-white/90">
            {OVERTIME_RATE_BANDS.map(band => (
              <tr key={band.start} className="border-b border-white/10">
                <th scope="row" className="py-2 text-left font-normal tabular-nums">{band.start}–{band.end}</th>
                <td className="px-1 py-2 text-right font-light tabular-nums whitespace-nowrap">{money(band.standard)}{t('/h')}</td>
                <td className="py-2 text-right font-light tabular-nums whitespace-nowrap">{money(band.premium)}{t('/h')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex items-center justify-between gap-3 py-3">
          <div>
            <span className="block !font-sans text-xs font-normal text-white/90">{t('Excess Mileage')}</span>
            <span className="block !font-sans text-[11px] font-light text-white/65">{t('Beyond')} {EXCESS_MILEAGE_RATE.thresholdKm} km · {t('All vehicles')}</span>
          </div>
          <span className="shrink-0 !font-sans text-sm font-light tabular-nums text-white/90">{money(EXCESS_MILEAGE_RATE.perKm)}{t('/km')}</span>
        </div>
        <p className="!m-0 !font-sans text-[10.5px] font-light text-white/65">{t('KRW · TAX excluded')}</p>
      </div>
    </div>
  )
}
