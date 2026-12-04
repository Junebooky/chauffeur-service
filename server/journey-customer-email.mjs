import catalog from '../src/catalog.json' with {type:'json'}
import { bookingOptionName } from '../src/booking-options.mjs'
import { documentCopy,documentDate } from '../src/i18n/document-copy.mjs'
import { additionalPolicyRows } from '../src/additional-pricing-policy.mjs'

// Customer-facing design only. Operator notifications and stored prices are untouched.
// Table markup and inline styles are the baseline; the decorative image/route line
// may be omitted by an email client without removing any reservation information.
const P={ink:'#292827',muted:'#66635f',head:'#eceae7',label:'#f7f6f4',line:'#d8d5d1',route:'#fcfbfa',dot:'#8b8781',dark:'#151516'}
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
const table=(rows,style='')=>'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;table-layout:fixed;'+style+'">'+rows+'</table>'
const money=n=>n==null?'Quote on request':'₩'+Number(n).toLocaleString('en-US',{maximumFractionDigits:0})
const carName=id=>catalog.vehicles.find(x=>x.id===id)?.name||id
const serviceOf=id=>catalog.services.find(x=>x.id===id||x.name===id)
const dateOf=(locale,date)=>{
 if(locale==='ko')return documentDate(locale,date)
 const d=new Date(String(date)+'T00:00:00Z')
 return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(d):String(date??'')
}
const background='https://www.jpchauffeurkorea.com/media/reservation/bg_reservation.png'
const dayNumber=i=>String(i+1).padStart(2,'0')
function locations(day){
 const place=(label,raw,metadata)=>{
  const name=metadata?.name||raw||metadata?.address||''
  const address=[...new Set([raw,metadata?.address].filter(v=>v&&v!==name))].join(' · ')
  return {label,name,address}
 }
 return [place('Pick-up',day.pickup,day.pickupPlace),
  ...(Array.isArray(day.stops)?day.stops:[]).map(s=>typeof s==='string'?place('Via',s):place('Via',s?.location,s?.place)),
  place('Drop-off',day.destination,day.destinationPlace)]
}
function routeMarkup(day,t){
 const route=locations(day)
 return table(route.map((point,i)=>{
  const last=i===route.length-1
  // Exactly one simple filled dot per stop. Decorative connecting line is progressive enhancement.
  const rail=last?'':'background-image:linear-gradient('+P.line+','+P.line+');background-repeat:no-repeat;background-size:1px 100%;background-position:center;'
  return '<tr><td width="16" valign="top" align="center" style="width:16px;padding:3px 0;font-size:10px;line-height:17px;color:'+P.dot+';'+rail+'"><span style="background:'+P.route+'">●</span></td><td style="padding:2px 0 9px 7px;vertical-align:top;overflow-wrap:anywhere;word-break:break-word"><div style="font-size:10px;color:'+P.muted+';line-height:1.4">'+esc(t(point.label))+'</div><div style="font-size:13px;line-height:1.45;font-weight:500;color:'+P.ink+'">'+esc(point.name)+'</div>'+(point.address&&point.address!==point.name?'<div style="font-size:11px;line-height:1.5;color:'+P.muted+'">'+esc(point.address)+'</div>':'')+'</td></tr>'
 }).join(''))
}
function field(label,value){
 return '<tr><td width="29%" style="background:'+P.label+';color:'+P.muted+';padding:9px 10px;font-size:11px;border-bottom:1px solid '+P.line+';border-right:1px solid '+P.line+';vertical-align:top">'+esc(label)+'</td><td style="padding:9px 11px;font-size:13px;line-height:1.5;color:'+P.ink+';border-bottom:1px solid '+P.line+';overflow-wrap:anywhere;word-break:break-word">'+esc(value)+'</td></tr>'
}
function serviceLabel(day,t){
 const s=serviceOf(day.service)
 return t(s?.name||day.service||'')+(s?.duration?' · '+s.duration+' '+t('Hours'):'')
}
function itinerary(days,t,locale,declined){
 const compact=days.length>=3
 const route=d=>'<div style="background:'+P.route+';padding:9px 10px 3px">'+routeMarkup(d,t)+'</div>'
 const daily=d=>declined?'': '<tr><td colspan="2" style="background:'+P.label+';padding:9px 10px;border-top:1px solid '+P.line+'">'+table('<tr><td style="font-size:11px;color:'+P.muted+'">'+esc(t('Daily total'))+'</td><td align="right" style="font-size:14px;color:'+P.ink+'">'+esc(money(d.total))+'</td></tr>')+'</td></tr>'
 if(!compact)return days.map((d,i)=>table(
 '<tr><td colspan="2" style="padding:11px 10px;background:'+P.head+';font-size:12px;color:'+P.ink+';border-bottom:1px solid '+P.line+'">'+table('<tr><td width="27%" style="font-size:11px;letter-spacing:1px">DAY '+dayNumber(i)+'</td><td align="right" style="font-size:12px">'+esc(dateOf(locale,d.date))+'</td></tr>')+'</td></tr>'+
 field(t('Service'),serviceLabel(d,t))+field(t('Vehicle'),t(carName(d.vehicle)))+field(t('Pick-up time'),String(d.time||'').slice(0,5)+' KST')+(d.flight?field(t('Flight no.'),d.flight):'')+
 '<tr><td colspan="2">'+route(d)+'</td></tr>'+daily(d),'border:1px solid '+P.line+';margin-bottom:14px;')).join('')
 const rows=days.map((d,i)=>'<tr><td width="26%" valign="top" style="width:26%;padding:12px 8px;background:'+P.label+';border-right:1px solid '+P.line+';border-bottom:1px solid '+P.line+';color:'+P.ink+';overflow-wrap:anywhere;word-break:break-word"><div style="font-size:10px;letter-spacing:1px;color:'+P.muted+'">DAY '+dayNumber(i)+'</div><div style="margin-top:5px;font-size:14px;line-height:1.4">'+esc(dateOf(locale,d.date))+'</div><div style="font-size:11px;color:'+P.muted+';margin-top:4px">'+esc(String(d.time||'').slice(0,5))+' KST</div>'+(!declined?'<div style="font-size:12px;margin-top:11px;color:'+P.ink+'">'+esc(money(d.total))+'</div>':'')+'</td><td valign="top" style="padding:10px 8px;border-bottom:1px solid '+P.line+';overflow-wrap:anywhere;word-break:break-word"><div style="font-size:12px;line-height:1.5;color:'+P.ink+'">'+esc(serviceLabel(d,t))+'</div><div style="font-size:12px;line-height:1.5;color:'+P.ink+';font-weight:500">'+esc(t(carName(d.vehicle)))+'</div>'+(d.flight?'<div style="font-size:11px;color:'+P.muted+';line-height:1.5">'+esc(t('Flight no.'))+' · '+esc(d.flight)+'</div>':'')+'<div style="border-top:1px solid '+P.line+';margin-top:7px;padding-top:7px;background:'+P.route+'">'+routeMarkup(d,t)+'</div></td></tr>').join('')
 return table('<tr><td width="26%" style="background:'+P.head+';padding:10px 8px;color:'+P.muted+';font-size:10px;letter-spacing:.6px;border-right:1px solid '+P.line+'">'+esc(t('DATE'))+'</td><td style="background:'+P.head+';padding:10px 8px;color:'+P.muted+';font-size:10px;letter-spacing:.6px">'+esc(t('JOURNEY DETAILS'))+'</td></tr>'+rows,'border:1px solid '+P.line+';')
}
function rateReference(policy,t){
 const rates=additionalPolicyRows(policy)
 if(!rates)return {html:'',lines:[]}
 const lines=[]
 rates.groups.forEach((group,i)=>{
  const tier=policy.groups[i]?.tier
  const cars=[...new Set(policy.days.filter(d=>d.tier===tier).map(d=>t(carName(d.vehicle))))]
  // Merge only genuinely identical historical rates, not all morning/evening bands.
  const combined=[]
  group.rows.forEach(row=>{
   const found=combined.find(r=>r.amount===row.amount&&r.unit===row.unit)
   const label=row.label.replace(/ KST$/,'')
   if(found)found.labels.push(label);else combined.push({labels:[label],amount:row.amount,unit:row.unit})
  })
  lines.push((cars.join(' / ')||t(group.label))+': '+combined.map(r=>r.labels.join(' / ')+' · '+r.amount+t(r.unit)).join('; '))
 })
 if(rates.unknown)lines.push(t('Overtime rates for other vehicles are available on request.'))
 lines.push(t(rates.mileage.label)+' '+rates.mileage.distance+' km · '+rates.mileage.amount+t(rates.mileage.unit))
 const notice=t('Additional charges are not included in the service total and may apply based on actual usage. Rates exclude tax.')
 const html='<div style="margin-top:22px;padding-top:11px;border-top:1px solid '+P.line+';font-size:11px;line-height:1.65;color:'+P.muted+'"><div style="font-weight:500;margin-bottom:5px">'+esc(t('ADDITIONAL CHARGES'))+' · '+esc(t('Reference only'))+' · KST</div>'+lines.map(line=>'<div style="margin:3px 0">'+esc(line)+'</div>').join('')+'<div style="margin-top:5px">'+esc(notice)+'</div></div>'
 return {html,lines:[t('ADDITIONAL CHARGES')+' · KST',...lines,notice]}
}
export function renderJourneyCustomerEmail({reference,total,details,headerBanner,attachments,declined=false}){
 const locale=details.preferredLocale==='ko'?'ko':'en',t=s=>documentCopy(locale,s)
 const days=Array.isArray(details.journeys)?details.journeys:[]
 const options=Array.isArray(details.options)&&details.options.length?details.options.map(id=>t(bookingOptionName(id)||id)).join(', '):t('None')
 const status=t(declined?'UNABLE TO CONFIRM':'RESERVATION CONFIRMED')
 const title=t(declined?"We're unable to confirm your booking.":'Your journey is confirmed.')
 const intro=t(declined?'Thank you for considering CHAUFFEUR. Unfortunately, we are unable to accommodate your requested itinerary. We apologize for the inconvenience.':'Thank you for choosing CHAUFFEUR. We look forward to welcoming you.')
 const tax=t(details.taxIncluded===true?'Tax included':'Tax excluded')
 const payment=t(details.paymentMethod==='on_site'?'Payment on the day of your service.':'Payment as agreed with our team.')
 const alternative=t('If your plans are flexible, please reply with alternative dates or times. We would be happy to review a new request.')
 const rate=declined?{html:'',lines:[]}:rateReference(details.additionalPricingPolicy,t)
 const heading=s=>'<div style="margin:23px 0 10px;font-size:11px;letter-spacing:1.2px;font-weight:500;color:'+P.muted+'">'+esc(s)+'</div>'
 const subject='[CHAUFFEUR] '+t(declined?'Booking Request Update':'Booking Confirmed')+' · '+reference
 const introHtml='<div style="font-size:11px;letter-spacing:1px;color:'+P.muted+'">'+esc(t('GUEST DETAILS'))+'</div><div style="font-size:19px;font-weight:400;color:'+P.ink+';margin:6px 0 9px">'+esc(details.name)+'</div><div style="font-size:13px;line-height:1.7;color:'+P.muted+'">'+esc(intro)+'</div>'
 const period=days.length>1?'<div style="margin:17px 0 0;border-top:1px solid '+P.line+';border-bottom:1px solid '+P.line+';padding:9px 0;font-size:12px;line-height:1.5;color:'+P.muted+'">'+esc(t('Journey period'))+' · '+esc(dateOf(locale,days[0].date))+' – '+esc(dateOf(locale,days[days.length-1].date))+' · '+days.length+' '+esc(t('Days'))+'</div>':''
 const totals=declined?'':'<div style="border-top:1px solid '+P.line+';border-bottom:1px solid '+P.line+';margin-top:19px;padding:17px 0">'+table('<tr><td style="font-size:12px;line-height:1.6;color:'+P.muted+'">'+esc(t('Confirmed service total'))+'<br><span style="font-size:11px">'+esc(tax)+'</span></td><td width="49%" align="right" style="font-size:23px;line-height:1.3;letter-spacing:-.5px;color:'+P.ink+';overflow-wrap:anywhere">'+esc(money(total))+'</td></tr>')+'</div>'
 const information=declined?heading(t('ALTERNATIVE ARRANGEMENTS'))+'<div style="font-size:13px;color:'+P.muted+';line-height:1.7">'+esc(alternative)+'</div>':heading(t('SERVICE INFORMATION'))+'<div style="font-size:12px;color:'+P.muted+';line-height:1.75">'+esc(payment)+'<br>'+esc(t('We will share the vehicle and chauffeur details before your journey.'))+'<br>'+esc(t('Your reservation confirmation is attached.'))+'</div>'
 const body=introHtml+period+heading(t(declined?'REQUESTED ITINERARY':'DAILY ITINERARY')+' · '+days.length+(locale==='ko'?'일':days.length===1?' DAY':' DAYS'))+itinerary(days,t,locale,declined)+
 '<div style="padding-top:9px;font-size:12px;line-height:1.6;color:'+P.muted+'">'+esc(t(declined?'Requested add-ons':'Add-ons'))+': '+esc(options)+'</div>'+totals+information+
 '<p style="font-size:12px;line-height:1.7;color:'+P.muted+';margin:20px 0 0">'+esc(t('If you have questions or need to make changes, simply reply to this email.'))+'<br><br>'+esc(t('Warm regards,'))+'<br><span style="color:'+P.ink+'">'+esc(t('The CHAUFFEUR Team'))+'</span></p>'+rate.html
 // The first (existing) inline image carries the logo. The public reservation
 // background is decorative only; blocked remote images fall back to dark charcoal.
 const hero='<tr><td bgcolor="'+P.dark+'" style="background-color:'+P.dark+';color:#fff;padding:0">'+headerBanner+'</td></tr><tr><td bgcolor="'+P.dark+'" background="'+background+'" style="background-color:'+P.dark+';background-image:linear-gradient(rgba(0,0,0,.25),rgba(0,0,0,.25)),url('+background+');background-size:cover;background-position:center right;padding:23px 24px 25px;color:#fff"><div style="font-size:10px;letter-spacing:1.8px;color:#d1d0cf">'+esc(status)+'</div><div style="font-size:27px;font-weight:300;line-height:1.22;letter-spacing:-.5px;margin:9px 0 17px;color:#fff">'+esc(title)+'</div><div style="font-size:12px;color:#ddd">'+esc(t('Reference'))+' · '+esc(reference)+'</div></td></tr>'
 const html='<!doctype html><html lang="'+locale+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:14px 8px;background:#efeeec;font-family:Helvetica Neue,Arial,Helvetica,sans-serif;color:'+P.ink+'"><table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:640px;background:#fff;border-collapse:collapse;border:1px solid '+P.line+'">'+hero+'<tr><td style="padding:23px 18px 25px">'+body+'</td></tr><tr><td style="background:#f7f6f4;border-top:1px solid '+P.line+';padding:14px 18px;color:'+P.muted+';font-size:10px;line-height:1.6">J Production · Team of Premium Chauffeur Service · '+esc(reference)+'</td></tr></table></body></html>'
 const text=[title,t('Reference')+': '+reference,t('GUEST DETAILS')+': '+String(details.name||''),intro,'',...days.flatMap((d,i)=>['DAY '+dayNumber(i)+' · '+dateOf(locale,d.date)+' · '+d.time+' KST',serviceLabel(d,t)+' · '+t(carName(d.vehicle)),...(d.flight?[t('Flight no.')+': '+d.flight]:[]),...locations(d).map(p=>t(p.label)+': '+p.name+(p.address&&p.address!==p.name?' — '+p.address:'')),...(!declined?[t('Daily total')+': '+money(d.total)]:[]),'']),t(declined?'Requested add-ons':'Add-ons')+': '+options,...(declined?[alternative]:[t('Confirmed service total')+' · '+tax+': '+money(total),payment,t('Your reservation confirmation is attached.'),t('We will share the vehicle and chauffeur details before your journey.'),...rate.lines]),t('Please reply to this email with any questions.'),t('The CHAUFFEUR Team')].join('\n')
 return {subject,html,text,attachments,replyTo:undefined}
}
