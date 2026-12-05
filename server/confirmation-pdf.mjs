import { silverHeader as banner, serviceTime, routePoints } from './confirmation-layout.mjs'
import { additionalPolicyRows } from '../src/additional-pricing-policy.mjs'
import { bookingOptionName } from '../src/booking-options.mjs'
import { documentCopy, documentDate } from '../src/i18n/document-copy.mjs'
// Branded A4 confirmation: same banner asset, palette and itinerary hierarchy as the email.
// A lightweight server PDF renderer, without a browser or network dependencies.
import catalog from '../src/catalog.json' with { type:'json' }
const W=595,H=842,M=30,R=W-M,C=100,PRICE=104,TW=R-PRICE-C-12
const palette={dark:'#1d1d1f',olive:'#424245',lightOlive:'#68686d',ink:'#1d1d1f',body:'#424245',muted:'#68686d',rule:'#d2d2d7',footer:'#f5f5f7',white:'#ffffff'}
const rgb=h=>[1,3,5].map(i=>(parseInt(h.slice(i,i+2),16)/255).toFixed(4)).join(' ')
const clean=s=>String(s??'').replace(/[\x00-\x1f\x7f]/g,' ').replace(/\s+/g,' ').trim()
const nameOf=(items,id)=>items.find(x=>x.id===id)?.name||String(id??'')
const money=n=>n==null?'Quote on request':'KRW '+Number(n).toLocaleString('en-US')
const date=s=>{const d=new Date(s+'T00:00:00Z');return Number.isNaN(d.getTime())?clean(s):new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(d)}
const ascii=c=>/^[\x20-\x7e\xb7]$/.test(c)
const normal=s=>clean(s).replace(/[–—]/g,'-').replace(/[‘’]/g,"'").replace(/[“”]/g,'"')
const latin=s=>Buffer.from(s,'latin1').toString('hex')
const utf16=s=>Buffer.from(s,'utf16le').swap16().toString('hex')
// Standard Helvetica and Helvetica-Bold AFM advance widths, plus Symbol arrow.
// This allows word wrapping and exact right alignment without a browser.
const regular=[278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584]
const boldWidths=[278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584]
const glyph=(c,bold)=>c==='→'?987:c==='·'?278:ascii(c)?(bold?boldWidths:regular)[c.charCodeAt(0)-32]:1000
const measure=(s,size,bold=false)=>Array.from(s).reduce((n,c)=>n+glyph(c,bold)*size/1000,0)
const wrap=(value,width,size,bold=false)=>{
 const words=normal(value).split(' ').filter(Boolean),out=[];let line=''
 for(const word of words){
  const joined=line?line+' '+word:word
  if(measure(joined,size,bold)<=width){line=joined;continue}
  if(line){out.push(line);line=''}
  for(const c of word){
   if(line&&measure(line+c,size,bold)>width){out.push(line);line=''}
   line+=c
  }
 }
 if(line)out.push(line)
 return out
}
function jpegSize(buf){
 if(!buf||buf[0]!==255||buf[1]!==216)return null
 for(let p=2;p+8<buf.length;){
  if(buf[p++]!==255)return null
  while(buf[p]===255)p++
  const marker=buf[p++]
  if(marker===0xda||marker===0xd9)return null
  const n=buf.readUInt16BE(p)
  if(n<2||p+n>buf.length)return null
  if([0xc0,0xc1,0xc2].includes(marker)&&n>=8)return {height:buf.readUInt16BE(p+3),width:buf.readUInt16BE(p+5),components:buf[p+7]}
  p+=n
 }
 return null
}
export function buildConfirmationPdf(snapshot){
 const locale=snapshot.preferredLocale==='ko'?'ko':'en',t=s=>documentCopy(locale,s)
 const objects=[null],add=value=>{objects.push(Buffer.isBuffer(value)?value:Buffer.from(value,'ascii'));return objects.length-1}
 const font=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
 const bold=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')
 const desc=add('<< /Type /FontDescriptor /FontName /HYSMyeongJo-Medium /Flags 6 /FontBBox [0 -160 1000 880] /ItalicAngle 0 /Ascent 880 /Descent -160 /CapHeight 700 /StemV 80 >>')
 const cid=add('<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HYSMyeongJo-Medium /CIDSystemInfo << /Registry (Adobe) /Ordering (Korea1) /Supplement 2 >> /FontDescriptor '+desc+' 0 R /DW 1000 >>')
 const cjk=add('<< /Type /Font /Subtype /Type0 /BaseFont /HYSMyeongJo-Medium /Encoding /UniKS-UCS2-H /DescendantFonts ['+cid+' 0 R] >>')
 const dimensions=jpegSize(banner)
 const image=dimensions&&dimensions.components===3?add(Buffer.concat([Buffer.from('<< /Type /XObject /Subtype /Image /Width '+dimensions.width+' /Height '+dimensions.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+banner.length+' >>\nstream\n'),banner,Buffer.from('\nendstream')])):null
 const symbol=add('<< /Type /Font /Subtype /Type1 /BaseFont /Symbol >>')
 const pagesId=add(''),pageIds=[]
 let commands=[],y=0
 const rect=(x,b,w,h,color)=>commands.push(rgb(color)+' rg '+x+' '+b+' '+w+' '+h+' re f')
 const stroke=(x1,y1,x2,y2,color=palette.rule,width=.6)=>commands.push(rgb(color)+' RG '+width+' w '+x1+' '+y1+' m '+x2+' '+y2+' l S')
 const rounded=(x,b,w,h,r,fill,border=palette.rule)=>{
  const k=r*.55228475, a=x+w, z=b+h
  commands.push(rgb(fill)+' rg '+rgb(border)+' RG .6 w '+(x+r)+' '+b+' m '+(a-r)+' '+b+' l '+(a-r+k)+' '+b+' '+a+' '+(b+r-k)+' '+a+' '+(b+r)+' c '+a+' '+(z-r)+' l '+a+' '+(z-r+k)+' '+(a-r+k)+' '+z+' '+(a-r)+' '+z+' c '+(x+r)+' '+z+' l '+(x+r-k)+' '+z+' '+x+' '+(z-r+k)+' '+x+' '+(z-r)+' c '+x+' '+(b+r)+' l '+x+' '+(b+r-k)+' '+(x+r-k)+' '+b+' '+(x+r)+' '+b+' c h B')
 }
 const dot=(x,y,r=2.1)=>{
  const k=r*.55228475
  commands.push(rgb('#77777c')+' rg '+(x+r)+' '+y+' m '+(x+r)+' '+(y+k)+' '+(x+k)+' '+(y+r)+' '+x+' '+(y+r)+' c '+(x-k)+' '+(y+r)+' '+(x-r)+' '+(y+k)+' '+(x-r)+' '+y+' c '+(x-r)+' '+(y-k)+' '+(x-k)+' '+(y-r)+' '+x+' '+(y-r)+' c '+(x+k)+' '+(y-r)+' '+(x+r)+' '+(y-k)+' '+(x+r)+' '+y+' c f')
 }
 const line=(value,x,b,size=10,color=palette.ink,heavy=false)=>{
  const t=normal(value);let cursor=x,run='',kind=''
  const flush=()=>{if(!run)return;const f=kind==='arrow'?'F4':kind==='latin'?(heavy?'F2':'F1'):'F3';const encoded=kind==='arrow'?'ae'.repeat(run.length):kind==='latin'?latin(run):utf16(run);commands.push('BT /'+f+' '+size+' Tf '+rgb(kind==='arrow'?palette.olive:color)+' rg 1 0 0 1 '+cursor.toFixed(2)+' '+b.toFixed(2)+' Tm <'+encoded+'> Tj ET');cursor+=measure(run,size,heavy);run=''}
  for(const c of t){const next=c==='→'?'arrow':ascii(c)?'latin':'cjk';if(run&&next!==kind)flush();kind=next;run+=c}flush()
 }
 const rule=(b,color=palette.rule)=>rect(M,b,R-M,.6,color)
 const footer=()=>{
  rect(0,0,W,38,palette.footer)
  line('J Production | CHAUFFEUR | '+snapshot.reference,M,16,8,palette.muted)
  line('Page '+(pageIds.length+1),R-39,16,8,palette.muted)
 }
 const finish=()=>{
  footer()
  const bytes=Buffer.from(commands.join('\n'),'ascii')
  const stream=add(Buffer.concat([Buffer.from('<< /Length '+bytes.length+' >>\nstream\n'),bytes,Buffer.from('\nendstream')]))
  pageIds.push(add('<< /Type /Page /Parent '+pagesId+' 0 R /MediaBox [0 0 '+W+' '+H+'] /Resources << /Font << /F1 '+font+' 0 R /F2 '+bold+' 0 R /F3 '+cjk+' 0 R /F4 '+symbol+' 0 R >>'+(image?' /XObject << /Banner '+image+' 0 R >>':'')+' >> /Contents '+stream+' 0 R >>'))
 }
 const start=first=>{
  commands=[]
  if(first){
   if(image){const iw=340,bh=iw*dimensions.height/dimensions.width;commands.push('q '+iw+' 0 0 '+bh.toFixed(2)+' '+(W-iw)+' '+(H-bh).toFixed(2)+' cm /Banner Do Q')}
   line('J Chauffeur',M,H-26,15,palette.ink,true)
   line(t('RESERVATION CONFIRMED'),M,H-45,8,palette.muted,true)
   if(locale==='ko')line(t('Your journey is confirmed.'),M,H-75,22,palette.ink)
   else{line('Your journey',M,H-70,25,palette.ink);line('is confirmed.',M,H-96,25,palette.ink)}
   line(locale==='ko'?t('Thank you for choosing CHAUFFEUR. We look forward to welcoming you.'):'Thank you for choosing J Chauffeur.',M,H-113,9,palette.muted)
   rounded(M,H-156,R-M,32,8,palette.footer,'#f5f5f7')
   const dates=snapshot.journeys.map(d=>locale==='ko'?documentDate(locale,d.date):date(d.date))
   const range=dates[0]===dates.at(-1)?dates[0]:dates[0]+' - '+dates.at(-1)
   line(t('Reference'),M+10,H-136,8,palette.muted)
   line(snapshot.reference,M+10,H-148,10,palette.ink,true)
   stroke(M+145,H-151,M+145,H-129)
   line(t('DATES'),M+155,H-136,8,palette.muted)
   line(range+' ('+snapshot.journeys.length+(locale==='ko'?'일':snapshot.journeys.length===1?' day':' days')+')',M+155,H-148,9,palette.ink,true)
   line(t('Confirmed'),R-10-measure(t('Confirmed'),9,true),H-143,9,palette.ink,true)
   y=H-178
  }else{
   line('J Chauffeur | '+t('RESERVATION CONFIRMED'),M,H-25,11,palette.ink,true)
   line(t('Reference')+' '+snapshot.reference+' | '+t('Itinerary continued'),M,H-44,9,palette.muted)
   rule(H-55);y=H-72
  }
 }
 const ensure=h=>{if(y-h<53){finish();start(false)}}
 const para=(value,size=10,color=palette.body,heavy=false,leading=size+4)=>{
  for(const row of wrap(value,R-M,size,heavy)){ensure(leading);line(row,M,y,size,color,heavy);y-=leading}
 }
 const heading=(s)=>{ensure(24);line(s,M,y,10,palette.olive,true);y-=20}
 start(true)
 heading(t('GUEST DETAILS'))
 para(snapshot.name,14,palette.ink,true,17)
 const contact=[snapshot.email,snapshot.phone,snapshot.contactMethod?t('Preferred contact')+': '+snapshot.contactMethod:'',snapshot.messengerContact].filter(Boolean).join(' · ')
 if(contact)para(contact,9,palette.muted,false,12)
 y-=4
 heading(t('DAILY ITINERARY')+' · '+snapshot.journeys.length+(locale==='ko'?'일':' '+(snapshot.journeys.length===1?'DAY':'DAYS')))
 const linesFor=d=>{
  const lines=[]
  const addLines=(value,size,color,heavy=false,space=0,route=false,indent=0)=>{
   const rows=wrap(value,TW-indent-8,size,heavy)
   rows.forEach((t,i)=>lines.push({t,size,color,heavy,leading:size+3,space:i===0?space:0,route:route&&i===0,indent}))
  }
  addLines(serviceTime(d)+' KST',12,palette.ink,true)
  addLines(nameOf(catalog.services,d.service)+' · '+nameOf(catalog.vehicles,d.vehicle),10,palette.body,false,2)
  if(d.flight)addLines(t('Flight')+' '+d.flight,9,palette.muted,false,2)
  for(const p of routePoints(d)){
   addLines(p.name,10,palette.ink,true,2,true,12)
   if(p.address&&p.address!==p.name)addLines(p.address,8.5,palette.muted,false,0,false,12)
  }
  return lines
 }
 for(const [i,d] of snapshot.journeys.entries()){
  const rows=linesFor(d),height=rows.reduce((n,r)=>n+r.leading+r.space,0)+16
  ensure(Math.min(height,650))
  const label='DAY '+String(i+1).padStart(2,'0'),cost=money(d.total)
  const fits=y-height>=53
  if(fits){
   rounded(M,y-height+7,R-M,height+3,8,'#fafafb','#e1e1e5')
   stroke(C-11,y-height+15,C-11,y+2,'#e1e1e5')
  }
  line(label,M+9,y-2,10,palette.ink,true)
  const dayDate=locale==='ko'?documentDate(locale,d.date):date(d.date)
  line(dayDate,M+9,y-16,8.5,palette.muted)
  line(cost,R-10-measure(cost,10,true),y-2,10,palette.ink,true)
  let previousDot=null
  for(const r of rows){
   if(y-r.space-r.leading<53){finish();start(false);line(label+' CONT.',M,y,8,palette.olive,true);previousDot=null}
   y-=r.space
   if(r.route){
    const centerY=y+3
    if(previousDot!==null)stroke(C+3,previousDot,C+3,centerY,'#bfc0c5')
    dot(C+3,centerY)
    previousDot=centerY
   }
   line(r.t,C+r.indent,y,r.size,r.color,r.heavy)
   y-=r.leading
  }
  y-=16
 }
 const options=(snapshot.options||[]).map(id=>t(bookingOptionName(id) || String(id??''))).join(', ')||t('None')
 const notes=[snapshot.paymentMethod==='on_site'?t('Payment on the day of your service.'):t('Payment as agreed with our team.'),t('We will share your chauffeur and vehicle details before your journey.'),t('For questions or changes, please reply to your confirmation email.')]
 const summaryHeight=wrap(t('Add-ons')+': '+options,R-M,9).length*13+44+notes.reduce((n,t)=>n+wrap(t,R-M,9).length*13,0)+14
 ensure(Math.min(summaryHeight,650))
 para(t('Add-ons')+': '+options,9,palette.body,false,13)
 y-=4;rule(y);y-=24
 const total=money(snapshot.total)
 line(t('Confirmed service total')+' · '+(snapshot.taxIncluded?t('Tax included'):t('Tax excluded')),M,y,10,palette.body)
 line(total,R-measure(total,17,true),y,17,palette.ink,true)
 y-=24
 const rates=additionalPolicyRows(snapshot.additionalPricingPolicy)
 if(!rates)para(t('Additional rates were not recorded for this reservation. Please contact our team for confirmation.'),9,palette.muted,false,13)
 if(rates){
  const notice=t('Additional charges are not included in the service total and may apply based on actual usage. Rates exclude tax.')
  const unknown=t('Overtime rates for other vehicles are available on request.')
  // Keep the disclosure together, starting a continuation page if needed.
  const height=42+(rates.groups.length?27+rates.groups[0].rows.length*18:0)+24+wrap(notice,R-M,9).length*13+(rates.unknown?wrap(unknown,R-M,9).length*13:0)
  ensure(height);y-=8;heading(t('ADDITIONAL CHARGES')+' · '+t('Overtime & Mileage'))
  const rateRow=(label,amount)=>{line(label,M,y,10,palette.body);line(amount,R-measure(amount,10),y,10,palette.ink);y-=10;rule(y);y-=8}
  if(rates.groups.length){
   const colWidth=(R-M-175)/rates.groups.length
   for(const [i,g] of rates.groups.entries()){const label=t(g.label);line(label,R-colWidth*(rates.groups.length-i-1)-measure(label,9,true),y,9,palette.ink,true)}
   line('Time (KST)',M,y,9,palette.muted);y-=15;rule(y);y-=12
   for(const [i,row] of rates.groups[0].rows.entries()){
    line(row.label,M,y,10,palette.body)
    for(const [j,g] of rates.groups.entries()){const amount=g.rows[i].amount+t(g.rows[i].unit);line(amount,R-colWidth*(rates.groups.length-j-1)-measure(amount,10),y,10,palette.ink)}
    y-=10;rule(y);y-=8
   }
  }
  rounded(M,y-9,R-M,21,5,palette.footer,'#f5f5f7')
  line(t(rates.mileage.label)+' '+rates.mileage.distance+' km',M+9,y,10,palette.body)
  const mileage=rates.mileage.amount+t(rates.mileage.unit)
  line(mileage,R-9-measure(mileage,10,true),y,10,palette.ink,true);y-=21
  if(rates.unknown)para(unknown,9,palette.muted,false,13)
  para(notice,9,palette.muted,false,13)
 }
 ensure(24+notes.reduce((n,text)=>n+wrap(text,R-M,9).length*13,0));y-=5;heading(t('Payment & Information'))
 for(const note of notes)para(note,9,palette.muted,false,13)
 finish()
 objects[pagesId]=Buffer.from('<< /Type /Pages /Count '+pageIds.length+' /Kids ['+pageIds.map(id=>id+' 0 R').join(' ')+'] >>')
 const root=add('<< /Type /Catalog /Pages '+pagesId+' 0 R >>')
 const chunks=[Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n','latin1')],offsets=[0];let len=chunks[0].length
 for(let i=1;i<objects.length;i++){offsets[i]=len;const chunk=Buffer.concat([Buffer.from(i+' 0 obj\n'),objects[i],Buffer.from('\nendobj\n')]);chunks.push(chunk);len+=chunk.length}
 chunks.push(Buffer.from('xref\n0 '+objects.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+objects.length+' /Root '+root+' 0 R >>\nstartxref\n'+len+'\n%%EOF\n'))
 return Buffer.concat(chunks)
}
