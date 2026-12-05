import { silverHeader, SILVER_CID, serviceTime, routePoints } from './confirmation-layout.mjs'
import { additionalPolicyRows } from '../src/additional-pricing-policy.mjs'
import { bookingOptionName } from '../src/booking-options.mjs'
import { documentCopy, documentDate } from '../src/i18n/document-copy.mjs'
// Operator notification for saved (pending) booking requests.
// The admin email is private: only the server reads the recipient address.
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import catalog from '../src/catalog.json' with { type: 'json' }
import nodemailer from 'nodemailer'

const EMAIL_HEADER_BG_PATH = resolve(import.meta.dirname, 'assets/email-header-bg.jpg')
const EMAIL_HEADER_CID = 'chauffeur-email-header'
const EMAIL_HEADER_BUFFER = existsSync(EMAIL_HEADER_BG_PATH)
  ? readFileSync(EMAIL_HEADER_BG_PATH)
  : null

export const DEFAULT_OPERATOR_EMAIL = 'topcs2026@gmail.com'

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char])

const readableMoney = (value) => value === null || value === undefined
  ? 'Quote on request'
  : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'KRW', maximumFractionDigits: 0 }).format(value)

const prettyDate = (value) => {
  const [year, month, day] = String(value ?? '').split('-').map(Number)
  if (!year || !month || !day) return String(value ?? '')
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, month - 1, day)))
}

const safeMailto = (email, reference) =>
  'mailto:' + encodeURIComponent(email).replace(/%40/g, '@') +
  '?subject=' + encodeURIComponent('CHAUFFEUR · ' + reference)

function dayRow(day, index, locale = 'en') {
  const t = s => documentCopy(locale,s)
  const pickup = day.pickupPlace?.name || day.pickup || ''
  const destination = day.destinationPlace?.name || day.destination || ''
  const stops = Array.isArray(day.stops) ? day.stops : []
  const flightText = day.flight
    ? '<div style="padding:7px 0 0;font-size:11px;color:#7e8582">' + t('Flight') + ' ' +
      escapeHtml(day.flight) + '</div>'
    : ''
  const stopText = stops.length
    ? '<div style="padding:7px 0 0;font-size:11px;color:#7e8582">' + t('Via') + ' ' +
      stops.map((stop) => escapeHtml(stop.place?.name || stop.location)).join(' · ') + '</div>'
    : ''
  return `<tr><td style="padding:19px 0;border-bottom:1px solid #e7eae6;vertical-align:top;width:76px">
      <span style="font-size:10px;letter-spacing:1px;font-weight:700;color:#899766">DAY ${String(index + 1).padStart(2, '0')}</span>
    </td><td style="padding:19px 0;border-bottom:1px solid #e7eae6">
      <div style="font-size:13px;font-weight:650;color:#1d2422">${escapeHtml(locale === 'ko' ? documentDate(locale,day.date) : prettyDate(day.date))} · ${escapeHtml(day.time || '')} KST</div>
      <div style="padding-top:6px;font-size:12px;color:#59625d">${escapeHtml(day.service)} · ${escapeHtml(day.vehicle)}</div>
      <div style="padding-top:10px;font-size:12px;color:#222b26;line-height:1.6">${escapeHtml(pickup)} <span style="color:#899766">→</span> ${escapeHtml(destination)}</div>
      <div style="font-size:10px;color:#89908b;line-height:1.6">${escapeHtml(day.pickup || '')} → ${escapeHtml(day.destination || '')}</div>
      ${flightText}${stopText}
    </td><td align="right" style="padding:19px 0 19px 12px;border-bottom:1px solid #e7eae6;white-space:nowrap;vertical-align:top;font-size:12px;color:#424b45">${escapeHtml(readableMoney(day.total))}</td></tr>`
}

export function buildOperatorEmail({ reference, status = 'pending', total, details, audience = 'operator' }) {
  const customer = audience === 'customer'
  const locale = customer && details.preferredLocale === 'ko' ? 'ko' : 'en'
  const t = s => documentCopy(locale,s)
  const paymentText = s => t(s)
  const payment = paymentText(details.paymentMethod === 'on_site' ? 'Payment on the day of your service.' : 'Payment as agreed with our team.')
  const taxLabel = t(details.taxIncluded === true ? 'Tax included' : 'Tax excluded')
  const days = Array.isArray(details.journeys) ? details.journeys : []
  const options = Array.isArray(details.options) && details.options.length
    ? details.options.map((id) =>
        t(bookingOptionName(id) || id)).join(', ')
    : t('None')
  const name = String(details.name || '')
  const email = String(details.email || '')
  const phone = String(details.phone || '')
  const method = String(details.contactMethod || 'email')
  const messenger = String(details.messengerContact || '')
  const subject = `[CHAUFFEUR] ${customer ? t('Booking Confirmed') : 'New Booking Request'} · ${reference}`
  const plainDays = days.map((day, i) =>
    `Day ${String(i + 1).padStart(2, '0')} · ${(locale === 'ko' ? documentDate(locale,day.date) : prettyDate(day.date))} · ${day.time} KST\n` +
    `${day.service} · ${day.vehicle}\n${day.pickup} → ${day.destination}\n` +
    `${day.flight ? t('Flight')+': '+day.flight+'\n' : ''}${(day.stops || []).map((stop) => t('Stop') + ': ' + (stop.location||stop.place?.name||stop)).join('\n')}\n` +
    `${readableMoney(day.total)}`
  ).join('\n\n')
  const rates = additionalPolicyRows(details.additionalPricingPolicy)
  const rateNotice = t('Additional charges are not included in the service total and may apply based on actual usage. Rates exclude tax.')
  const acknowledgementNotice = !customer && rates && !rates.acknowledged ? t('Customer acknowledgement not recorded; confirm these rates with the guest.') : ''
  const mileageLabel = rates ? t(rates.mileage.label)+' '+rates.mileage.distance+' km' : ''
  const rateLines = rates ? [
    '', t('ADDITIONAL CHARGES'),
    ...rates.groups.flatMap(group=>[t(group.label),...group.rows.map(row=>row.label+': '+row.amount+t(row.unit))]),
    ...(rates.unknown?[t('Overtime rates for other vehicles are available on request.')]:[]),
    mileageLabel+': '+rates.mileage.amount+t(rates.mileage.unit), rateNotice,
    ...(acknowledgementNotice?[acknowledgementNotice]:[])
  ] : []
  const rateRow = (label,amount) => '<tr><td style="padding:6px 0;border-bottom:1px solid #e7eae6;font-size:11px;color:#59625d">'+escapeHtml(label)+'</td><td align="right" style="padding:6px 0 6px 8px;border-bottom:1px solid #e7eae6;font-size:12px;white-space:nowrap">'+escapeHtml(amount)+'</td></tr>'
  const rateHtml = rates ? '<div style="margin-top:12px;padding-top:16px;border-top:1px solid #d7ded4"><div style="font-size:12px;letter-spacing:1px;font-weight:700;color:#899766">'+t('ADDITIONAL CHARGES')+'</div><table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">'+
    rates.groups.map(group=>'<tr><th colspan="2" align="left" style="padding:12px 0 4px;font-size:12px;color:#424b45">'+escapeHtml(t(group.label))+'</th></tr>'+group.rows.map(row=>rateRow(row.label,row.amount+t(row.unit))).join('')).join('')+
    rateRow(mileageLabel,rates.mileage.amount+t(rates.mileage.unit))+'</table>'+
    (rates.unknown?'<p style="font-size:11px;color:#717b73">'+t('Overtime rates for other vehicles are available on request.')+'</p>':'')+
    '<p style="font-size:11px;color:#717b73;line-height:1.6">'+rateNotice+'</p>'+
    (acknowledgementNotice?'<p style="font-size:11px;color:#717b73">'+acknowledgementNotice+'</p>':'')+'</div>' : ''
  const englishText = [
    customer ? 'J Production · Team of Premium Chauffeur Service — Reservation confirmed' : 'J Production · Team of Premium Chauffeur Service — New reservation request',
    'Reference: ' + reference,
    customer ? 'Status: Confirmed' : 'Status: ' + status + ' (awaiting confirmation)',
    customer ? 'Dear ' + name + ', thank you for choosing CHAUFFEUR. Your journey is confirmed.' : undefined,
    '', 'GUEST',
    'Name: ' + name,
    'Email: ' + email,
    phone ? 'Phone: ' + phone : undefined,
    method ? 'Preferred contact: ' + method : undefined,
    messenger ? 'Messenger: ' + messenger : '',
    '', 'ITINERARY', plainDays,
    '', 'Add-ons: ' + options,
    (customer ? 'Confirmed service total, ' + taxLabel.toLowerCase() : 'Estimated total, tax excluded') + ': ' + readableMoney(total),
    ...rateLines,
    '', customer ? payment + ' Your reservation confirmation is attached. We will share the vehicle and chauffeur details before your journey. Please reply to this email with any questions.' : 'This is a pending request. No booking has been confirmed or payment taken.',
  ].filter((line) => line !== undefined).join('\n')
  const text = locale === 'ko' ? [
    'J Production · Team of Premium Chauffeur Service — 예약 확정',
    t('Reference') + ': ' + reference,
    t('Status') + ': ' + t('Confirmed'),
    name + ' 고객님, CHAUFFEUR를 이용해 주셔서 감사합니다.',
    '', t('GUEST DETAILS'), t('Name') + ': ' + name, t('Email') + ': ' + email, ...(phone?[t('Phone')+': '+phone]:[]), ...(method?[t('Preferred contact')+': '+method]:[]), ...(messenger?[messenger]:[]),
    '', t('DAILY ITINERARY'), plainDays,
    '', t('Add-ons') + ': ' + options,
    t('Confirmed service total') + ' · ' + taxLabel + ': ' + readableMoney(total),
    ...rateLines,
    '', payment, t('Your reservation confirmation is attached.'), t('We will share the vehicle and chauffeur details before your journey.'), t('Please reply to this email with any questions.'),
  ].join('\n') : englishText
  const selectedHeader = customer ? silverHeader : EMAIL_HEADER_BUFFER
  const attachments = selectedHeader
    ? [{
        filename: customer ? 'liquid-silver-header.jpg' : 'j-production-header.jpg',
        content: selectedHeader,
        contentType: 'image/jpeg',
        cid: EMAIL_HEADER_CID,
        contentDisposition: 'inline',
      }]
    : []
  const headerBanner = attachments.length
    ? `<img src="cid:${EMAIL_HEADER_CID}" width="640" height="130" alt="J Production — Team of Premium Chauffeur Service" style="display:block;width:100%;max-width:640px;height:auto;aspect-ratio:640/130;background:#171b1d;color:#171b1d;border:0">`
    : `<div style="padding:26px 36px 0"><div style="font-size:20px;font-weight:200;color:#f4f5f7;letter-spacing:0.02em">J Production</div><div style="margin-top:4px;font-size:10px;letter-spacing:1.2px;color:#c4cbd4">Team of Premium Chauffeur Service</div></div>`
  const operatorHtml = `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"></head>
<body style="margin:0;padding:24px 12px;background:#f0f2ef;font-family:'Helvetica Neue',Arial,Helvetica,sans-serif;color:#202723">
<table role="presentation" align="center" cellpadding="0" cellspacing="0" width="100%" style="max-width:640px;background:#ffffff;border:1px solid #e1e5df;border-collapse:collapse">
<tr><td style="background:#171b1d;color:#ffffff;padding:0">
  ${headerBanner}
  <div style="padding:10px 36px 30px">
    <div style="font-size:10px;letter-spacing:2px;color:#b8c6a6">${customer ? t('RESERVATION CONFIRMED') : 'NEW RESERVATION REQUEST'}</div>
    <div style="margin-top:8px;font-size:27px;font-weight:200;letter-spacing:-0.01em">${customer ? t('Your journey is confirmed.') : 'A new journey awaits.'}</div>
    <div style="margin-top:16px;font-size:12px;color:#d5dcd5">${t('Reference')} <strong style="color:#ffffff;font-weight:400;letter-spacing:0.04em">${escapeHtml(reference)}</strong> &nbsp;·&nbsp; ${customer ? t('Confirmed') : 'Pending confirmation'}</div>
  </div>
</td></tr>
<tr><td style="padding:28px 36px 31px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
    <tr><td style="font-size:12px;letter-spacing:1px;font-weight:700;color:#899766;padding-bottom:14px">${t('GUEST DETAILS')}</td></tr>
    <tr><td style="font-size:18px;font-weight:600;padding-bottom:5px">${escapeHtml(name)}</td></tr>
    <tr><td style="font-size:12px;color:#555e59;line-height:1.9">${customer ? t('Thank you for choosing CHAUFFEUR. We look forward to welcoming you.') : 'Email: ' + escapeHtml(email) + '<br>Phone: ' + escapeHtml(phone) + '<br>Preferred contact: ' + escapeHtml(method) + (messenger ? '<br>Messenger: ' + escapeHtml(messenger) : '')}</td></tr>
    <tr><td style="font-size:12px;letter-spacing:1px;font-weight:700;color:#899766;padding:28px 0 7px">${t('DAILY ITINERARY')} · ${days.length}${locale === 'ko' ? '일' : ' ' + (days.length === 1 ? 'DAY' : 'DAYS')}</td></tr>
  </table>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
    ${days.map((day,index)=>dayRow(day,index,locale)).join('')}
  </table>
  <div style="padding-top:18px;font-size:12px;color:#646e66">${t('Add-ons')}: ${escapeHtml(options)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;border-top:1px solid #d7ded4">
    <tr><td style="padding:19px 0;font-size:12px;color:#6f7572">${customer ? t('Confirmed service total') + ' · ' + taxLabel : 'Estimated total · Tax excluded'}</td>
      <td align="right" style="padding:19px 0;font-size:19px;font-weight:700;white-space:nowrap">${escapeHtml(readableMoney(total))}</td></tr>
  </table>
  ${rateHtml}
  <p style="margin:9px 0 20px;font-size:11px;line-height:1.6;color:#717b73">${customer ? escapeHtml(payment) + ' ' + t('Your reservation confirmation is attached.') + ' ' + t('We will share the vehicle and chauffeur details before your journey.') : 'This request is saved but not confirmed. Review the schedule, vehicle availability and guest details before responding.'}</p>
  ${customer ? '<p style="font-size:12px;line-height:1.7;color:#555e59">'+t('If you have questions or need to make changes, simply reply to this email.')+'<br><br>'+t('Warm regards,')+'<br>'+t('The CHAUFFEUR Team')+'</p>' : `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="#1d2320" style="padding:13px 20px"><a href="${escapeHtml(safeMailto(email, reference))}" style="color:#ffffff;text-decoration:none;font-size:12px;font-weight:bold">Reply to guest →</a></td></tr></table>`}
</td></tr>
<tr><td style="background:#f7f8f6;border-top:1px solid #e5e7e2;padding:16px 36px;font-size:10px;color:#8b938d">J Production · Team of Premium Chauffeur Service · ${escapeHtml(reference)}${customer ? '' : '<br>Please treat guest contact information as confidential.'}</td></tr>
</table></body></html>`
  const customerDay = (day,index) => {
    const points = routePoints(day)
    const route = points.map((p,i)=>`<tr><td width="15" valign="top" style="padding:4px 0 0;color:#77777c;font-size:11px;border-left:${i===points.length-1?'0':'1px solid #d2d2d7'}">●</td><td style="padding:2px 0 8px 7px;line-height:1.45;overflow-wrap:anywhere"><strong style="font-size:12px;color:#1d1d1f">${escapeHtml(p.name)}</strong>${p.address&&p.address!==p.name?`<div style="font-size:11px;color:#68686d">${escapeHtml(p.address)}</div>`:''}</td></tr>`).join('')
    return `<tr><td style="padding:5px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fafafb;border:1px solid #e1e1e5;border-radius:12px"><tr><td valign="top" width="22%" style="padding:12px 8px 12px 12px;border-right:1px solid #e1e1e5"><strong style="font-size:12px">DAY ${String(index+1).padStart(2,'0')}</strong><div style="color:#68686d;font-size:11px;padding-top:5px">${escapeHtml(locale==='ko'?documentDate(locale,day.date):prettyDate(day.date))}</div></td><td valign="top" style="padding:12px 12px 5px;min-width:0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td valign="top" style="font-size:13px;font-weight:700">${escapeHtml(serviceTime(day))} <span style="font-size:10px;font-weight:400">KST</span></td><td align="right" valign="top" style="font-size:12px;font-weight:700;white-space:nowrap;padding-left:5px">${escapeHtml(readableMoney(day.total))}</td></tr></table><div style="font-size:11px;color:#424245;padding:4px 0">${escapeHtml(day.service)} · ${escapeHtml(day.vehicle)}</div>${day.flight?`<div style="font-size:11px;color:#68686d;padding:2px 0 7px">${t('Flight')}: ${escapeHtml(day.flight)}</div>`:''}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:5px">${route}</table></td></tr></table></td></tr>`
  }
  const dates = days.map(d=>d.date)
  const dateRange = dates.length ? (locale==='ko'?documentDate(locale,dates[0]):prettyDate(dates[0])) + (dates.length>1?' – '+(locale==='ko'?documentDate(locale,dates.at(-1)):prettyDate(dates.at(-1))):'') : ''
  const contact = [email,phone,method ? t('Preferred contact')+': '+method : '',messenger].filter(Boolean).map(escapeHtml).join(' · ')
  const customerRates = rates ? '<div style="padding:16px 0;border-top:1px solid #d2d2d7"><div style="font-size:15px;font-weight:600;padding-bottom:10px">'+t('ADDITIONAL CHARGES')+' · '+t('Overtime & Mileage')+'</div><table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:11px"><tr><th align="left" style="color:#68686d;padding:6px 0">Time (KST)</th>'+rates.groups.map(g=>'<th align="right" style="padding:6px 0 6px 4px">'+escapeHtml(t(g.label))+'</th>').join('')+'</tr>'+ (rates.groups.length?rates.groups[0].rows.map((r,i)=>'<tr><td style="padding:7px 0;border-top:1px solid #e5e5ea">'+escapeHtml(r.label.replace(' KST',''))+'</td>'+rates.groups.map(g=>'<td align="right" style="padding:7px 0 7px 4px;border-top:1px solid #e5e5ea;white-space:nowrap">'+escapeHtml(g.rows[i].amount+t(g.rows[i].unit))+'</td>').join('')+'</tr>').join(''):'')+'</table><table width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px;background:#f5f5f7;border-radius:8px"><tr><td style="padding:9px;font-size:11px">'+escapeHtml(mileageLabel)+'</td><td align="right" style="padding:9px;font-size:12px;font-weight:600">'+escapeHtml(rates.mileage.amount+t(rates.mileage.unit))+'</td></tr></table>'+ (rates.unknown?'<p style="font-size:11px;color:#68686d">'+t('Overtime rates for other vehicles are available on request.')+'</p>':'')+'<p style="font-size:11px;color:#68686d;line-height:1.5">'+rateNotice+'</p></div>' : '<p style="font-size:11px;color:#68686d">'+t('Additional rates were not recorded for this reservation. Please contact our team for confirmation.')+'</p>'
  const downloadHtml = details.downloads ? '<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:14px auto"><tr><td bgcolor="#1d1d1f" style="border-radius:28px;padding:11px 18px"><a href="'+escapeHtml(details.downloads.pdf)+'" style="display:block;color:#ffffff;text-decoration:none;font-size:12px;font-weight:600">'+t('Download PDF')+'</a></td><td width="10"></td><td bgcolor="#f5f5f7" style="border-radius:28px;padding:11px 18px"><a href="'+escapeHtml(details.downloads.png)+'" style="display:block;color:#1d1d1f;text-decoration:none;font-size:12px;font-weight:600">'+t('Download PNG')+'</a></td></tr></table>' : '<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:14px auto"><tr><td bgcolor="#1d1d1f" style="border-radius:28px;padding:11px 18px;color:#ffffff;font-size:12px;font-weight:600">'+t('Download PDF')+'</td><td width="10"></td><td bgcolor="#f5f5f7" style="border-radius:28px;padding:11px 18px;color:#1d1d1f;font-size:12px;font-weight:600">'+t('Download PNG')+'</td></tr></table>'
  const customerHtml = `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#fff;color:#1d1d1f;font-family:-apple-system,BlinkMacSystemFont,Helvetica Neue,Arial,sans-serif"><table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#fff"><tr><td style="padding:16px 20px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td width="48%" valign="middle" style="padding:8px 0"><div style="font-size:17px;font-weight:700">J Chauffeur</div><div style="font-size:9px;letter-spacing:1.5px;color:#68686d;margin-top:14px">${t('RESERVATION CONFIRMED')}</div><div style="font-size:27px;font-weight:500;line-height:1.1;letter-spacing:-.8px;margin-top:8px">${t('Your journey is confirmed.')}</div></td><td width="52%" valign="top">${attachments.length?`<img src="cid:${SILVER_CID}" width="310" alt="" style="display:block;width:100%;max-width:310px;height:auto;border:0">`:''}</td></tr></table><p style="font-size:12px;color:#68686d;margin:4px 0 16px">${t('Thank you for choosing CHAUFFEUR. We look forward to welcoming you.')}</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f7;border-radius:12px"><tr><td style="padding:12px;font-size:11px;color:#68686d">${t('Reference')}<div style="font-size:13px;font-weight:700;color:#1d1d1f;padding-top:4px">${escapeHtml(reference)}</div></td><td style="padding:12px;font-size:11px;color:#68686d">${t('DATES')}<div style="font-size:12px;font-weight:600;color:#1d1d1f;padding-top:4px">${escapeHtml(dateRange)}</div></td><td align="right" style="padding:12px;font-size:11px;font-weight:600">${t('Confirmed')}</td></tr></table><div style="padding:16px 0;border-bottom:1px solid #e5e5ea"><div style="font-size:11px;color:#68686d">${t('GUEST DETAILS')}</div><div style="font-size:14px;font-weight:600;margin:5px 0">${escapeHtml(name)}</div><div style="font-size:11px;color:#68686d;overflow-wrap:anywhere">${contact}</div></div><div style="font-size:19px;letter-spacing:-.4px;padding:15px 0 8px;font-weight:600">${locale==='ko'?t('DAILY ITINERARY'):'Journey Ledger'} <span style="font-size:10px;font-weight:400;color:#68686d"> · ${days.length} · KST</span></div><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${days.map(customerDay).join('')}</table><div style="padding:12px 0;font-size:12px"><strong>${t('Add-ons')}</strong> · ${escapeHtml(options)}</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #d2d2d7"><tr><td style="padding:13px 0;font-size:13px;font-weight:600">${t('Confirmed service total')}<div style="font-size:11px;color:#68686d;font-weight:400">${taxLabel}</div></td><td align="right" style="font-size:21px;font-weight:700;white-space:nowrap">${escapeHtml(readableMoney(total))}</td></tr></table>${customerRates}<div style="border-top:1px solid #d2d2d7;padding:13px 0"><strong style="font-size:13px">${t('Payment & Information')}</strong><p style="font-size:12px;line-height:1.6;margin:6px 0;color:#424245">${escapeHtml(payment)}<br>${t('We will share your vehicle and chauffeur details before your journey.')}<br>${t('Please reply to this email with any questions.')}</p></div><div style="border-top:1px solid #e5e5ea;padding:15px 0;text-align:center;font-size:11px;color:#68686d">${downloadHtml}${t('Your reservation confirmation is attached.')}<br><br>J Production · CHAUFFEUR</div></td></tr></table></body></html>`
  return { subject, html: customer ? customerHtml : operatorHtml, text, replyTo: customer ? undefined : email, attachments }
}

export function createOperatorNotifier({
  host = process.env.SMTP_HOST || 'smtp.gmail.com',
  port = Number(process.env.SMTP_PORT || 465),
  secure = (process.env.SMTP_SECURE || 'true').toLowerCase() === 'true',
  user = process.env.SMTP_USER || '',
  appPassword = process.env.SMTP_APP_PASSWORD || '',
  from = process.env.SMTP_FROM_EMAIL || user,
  to = process.env.BOOKING_NOTIFICATION_TO || DEFAULT_OPERATOR_EMAIL,
  createTransport = nodemailer.createTransport,
  send,
} = {}) {
  // Google may display app passwords in groups of four. SMTP authentication
  // uses the sixteen characters without the intervening spaces.
  const password = String(appPassword).replace(/\s+/g, '')
  const username = String(user).trim()
  const sender = String(from).trim()
  const recipient = String(to).trim()
  const configured = Boolean(username && password && sender && recipient &&
    Number.isInteger(port) && port > 0 && port <= 65535)
  const enabled = Boolean(send || configured)

  // No transport is constructed in a missing-credential environment.
  const transport = configured && !send
    ? createTransport({
        host, port, secure,
        requireTLS: !secure,
        auth: { user: username, pass: password },
        connectionTimeout: 9000,
        greetingTimeout: 9000,
        socketTimeout: 15000,
      })
    : null

  const deliver = async (request) => {
    if (!enabled) return false
    const email = buildOperatorEmail(request)
    if (send) {
      await send({ to: recipient, ...email, reference: request.reference })
      return true
    }
    // Keep Message-ID stable for best-effort duplicate suppression. SMTP
    // cannot guarantee exactly-once delivery if a process crashes after send.
    const domain = username.split('@')[1] || 'gmail.com'
    const messageId = '<chauffeur.' +
      String(request.reference).replace(/[^a-zA-Z0-9-]/g, '') + '@' + domain + '>'
    const info = await transport.sendMail({
      from: { name: 'Chauffeur Service', address: sender },
      to: recipient,
      replyTo: email.replyTo,
      subject: email.subject,
      html: email.html,
      text: email.text,
      attachments: email.attachments,
      messageId,
    })
    if (Array.isArray(info?.accepted) &&
      !info.accepted.some((address) =>
        String(address).toLowerCase() === recipient.toLowerCase())) {
      throw new Error('Gmail SMTP did not accept the operator recipient.')
    }
    return true
  }
  return { enabled, deliver, to: recipient }
}

// Same branded layout; only the audience-specific wording differs.
export function buildCustomerConfirmation(snapshot, { downloads = null } = {}) {
  const journeys=snapshot.journeys.map(d=>({ ...d,
    service:catalog.services.find(s=>s.id===d.service)?.name||d.service,
    vehicle:catalog.vehicles.find(v=>v.id===d.vehicle)?.name||d.vehicle,
  }))
  return buildOperatorEmail({reference:snapshot.reference,status:'confirmed',total:snapshot.total,
    details:{...snapshot,journeys,downloads},audience:'customer'})
}
