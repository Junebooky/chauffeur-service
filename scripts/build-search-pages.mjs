// Generate crawlable bilingual service pages and sitemap from reviewed content.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ga4InlineSnippet } from '../server/analytics-snippet.mjs'
import { homeSchema, serviceSchema, jsonLdScript } from '../server/public-schema.mjs'
const root=fileURLToPath(new URL('../',import.meta.url))
const domain='https://www.jpchauffeurkorea.com'
const pages=JSON.parse(readFileSync(join(root,'seo/service-pages.json'),'utf8'))
const catalog=JSON.parse(readFileSync(join(root,'src/catalog.json'),'utf8'))
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const pathFor=(slug,lang)=>'/' + (lang==='ko'?'ko/':'')+'services/'+slug+'/'
const urlFor=(slug,lang)=>domain+pathFor(slug,lang)
const vehicles=catalog.vehicles.filter(v=>v.bookable!==false)
const locale={
 en:{home:'Home',services:'Services',reserve:'Request a reservation',fleet:'Vehicle options',passengers:'passengers',other:'Explore other services',contact:'Contact our team',notice:'Vehicle and itinerary requests are subject to review and confirmation.',language:'한국어'},
 ko:{home:'홈',services:'서비스',reserve:'예약 요청하기',fleet:'차량 선택',passengers:'인승 (카탈로그 기준)',other:'다른 서비스 살펴보기',contact:'문의하기',notice:'차량 및 일정은 운영팀 검토 후 확정됩니다.',language:'English'}
}
function validate(){
 const slugs=new Set()
 for(const p of pages){
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.slug)||slugs.has(p.slug))throw Error('Invalid or duplicate SEO slug')
  slugs.add(p.slug)
  if(!catalog.services.some(s=>s.id===p.service&&s.id!=='hourly'))throw Error('Invalid service: '+p.slug)
  for(const lang of ['en','ko']){
   const c=p[lang]
   if(!c||![c.title,c.description,c.intro].every(x=>typeof x==='string'&&x.trim())||!Array.isArray(c.sections)||c.sections.length<2||c.sections.some(s=>!Array.isArray(s)||s.length!==2||s.some(x=>typeof x!=='string'||!x.trim())))throw Error('Incomplete translation: '+p.slug)
  }
 }
}
const style=':root{color-scheme:dark;background:#101211;color:#e9eae7;font:16px/1.75 system-ui,sans-serif}*{box-sizing:border-box}body{margin:0}a{color:inherit;text-underline-offset:.25em}header,main,footer{max-width:1050px;margin:auto;padding:28px 24px}header{display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #383b38}header a{text-decoration:none}main{max-width:900px}h1,h2{font-family:Georgia,serif;font-weight:400;line-height:1.2}h1{font-size:clamp(32px,6vw,57px);margin:35px 0 22px}h2{font-size:27px;margin:35px 0 12px}p{color:#c3c7c2}nav{display:flex;gap:18px;flex-wrap:wrap}.vehicles{display:grid;grid-template-columns:repeat(auto-fit,minmax(185px,1fr));gap:12px}.vehicle{border:1px solid #353a36;padding:16px;border-radius:8px}.vehicle img{width:100%;height:100px;object-fit:contain}.vehicle strong{display:block}.cta{display:inline-block;margin:16px 0;padding:12px 24px;background:#e3e6e2;color:#121412;border-radius:6px;text-decoration:none}.small{font-size:13px;color:#a9b0aa}footer{border-top:1px solid #383b38}';
function render(p,lang){
 const c=p[lang],l=locale[lang],canonical=urlFor(p.slug,lang),alt=lang==='en'?'ko':'en';
 const schema=serviceSchema({url:canonical,lang,title:c.title,description:c.description});
 return '<!doctype html><html lang="'+lang+'"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(c.title)+' | JP Chauffeur Korea</title><meta name="description" content="'+esc(c.description)+'"><link rel="canonical" href="'+canonical+'"><link rel="alternate" hreflang="en" href="'+urlFor(p.slug,'en')+'"><link rel="alternate" hreflang="ko" href="'+urlFor(p.slug,'ko')+'"><link rel="alternate" hreflang="x-default" href="'+urlFor(p.slug,'en')+'"><meta property="og:type" content="website"><meta property="og:title" content="'+esc(c.title)+'"><meta property="og:description" content="'+esc(c.description)+'"><meta property="og:url" content="'+canonical+'"><link rel="icon" href="/media/brand/favicon-jp.png">'+jsonLdScript(schema)+'<style>'+style+'</style>'+ga4InlineSnippet({pageType:'service_page',locale:lang,slug:p.slug})+'</head><body><header><a href="/'+lang+'/">JP CHAUFFEUR KOREA</a><nav><a href="/'+lang+'/">'+l.home+'</a><a href="'+pathFor(p.slug,alt)+'" lang="'+alt+'">'+l.language+'</a></nav></header><main><p class="small">'+l.services+'</p><h1>'+esc(c.title)+'</h1><p>'+esc(c.intro)+'</p><a class="cta" href="/'+lang+'/#reservation">'+l.reserve+'</a>'+c.sections.map(s=>'<section><h2>'+esc(s[0])+'</h2><p>'+esc(s[1])+'</p></section>').join('')+'<section><h2>'+l.fleet+'</h2><div class="vehicles">'+vehicles.map(v=>'<div class="vehicle"><img loading="lazy" src="'+esc(v.image)+'" alt="'+esc(v.name)+'"><strong>'+esc(v.name)+'</strong><span>'+esc(v.passengers)+' '+l.passengers+'</span></div>').join('')+'</div><p class="small">'+l.notice+'</p></section><section><h2>'+l.other+'</h2><ul>'+pages.filter(q=>q.slug!==p.slug).map(q=>'<li><a href="'+pathFor(q.slug,lang)+'">'+esc(q[lang].title)+'</a></li>').join('')+'</ul></section><a class="cta" href="/'+lang+'/#reservation">'+l.reserve+'</a></main><footer><a href="mailto:topcs2026@gmail.com">'+l.contact+'</a> · <a href="/'+(lang==='ko'?'ko/':'')+'journal/">'+(lang==='ko'?'이용 가이드':'Travel guides')+'</a> · JP Chauffeur Korea</footer></body></html>'
}
export function buildSearchPages(outDir=join(root,'dist')){
 validate()
 mkdirSync(outDir,{recursive:true})
 const locations=[domain+'/']
 // Preserve existing or multilingual build-generated URLs, without blindly
 // advertising routes that have not been implemented. Existing XML is trusted
 // repository output; only retain same-origin locations.
 try{const prior=readFileSync(join(outDir,'sitemap.xml'),'utf8');for(const match of prior.matchAll(/<loc>([^<]+)<\/loc>/g)){const u=new URL(match[1]);if(u.origin===domain&&!/^\/(?:admin|api)(?:\/|$)/.test(u.pathname)&&!/^\/en\/?$/.test(u.pathname))locations.push(u.href)}}catch{}
 for(const p of pages)for(const lang of ['en','ko']){
  const path=pathFor(p.slug,lang),dir=join(outDir,path.slice(1));mkdirSync(dir,{recursive:true});writeFileSync(join(dir,'index.html'),render(p,lang));locations.push(domain+path)
 }
 // Initial customer HTML mirrors the hero before the SPA mounts; the
 // accessible overview remains below the first viewport.
 for(const [folder,lang] of [['','en'],['en','en'],['ko','ko']]){
  const file=join(outDir,folder,'index.html')
  let source
  try{source=readFileSync(file,'utf8')}catch{continue}
  const title=lang==='ko'?'JP Chauffeur Korea | 프리미엄 의전 차량 서비스':'JP Chauffeur Korea | Private Chauffeur Service in Seoul'
  const intro=lang==='ko'?'인천공항 픽업 및 샌딩, 기업 VIP 의전, 맞춤 이동 일정을 요청하세요. 운영팀이 예약 요청을 검토한 후 확정 안내를 제공합니다.':'Request private airport transfers, executive transportation and chauffeur-driven itineraries in South Korea. Our team reviews each reservation request before confirmation.'
  const links=pages.map(p=>'<li><a href="'+pathFor(p.slug,lang)+'">'+esc(p[lang].title)+'</a></li>').join('')
  const journal='/'+(lang==='ko'?'ko/':'')+'journal/'
  const ko=lang==='ko'
  const home='/'+lang+'/'
  const other='/'+(ko?'en':'ko')+'/'
  // The initial HTML uses the live Hero's existing styles and first image.
  // Keep crawlable information below the fold and usable without JavaScript.
  const arrow='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-7-7 7 7-7 7"/></svg>'
  const globe='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20"/></svg>'
  const menu='<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>'
  const fallback='<div id="root"><div data-search-fallback>'+
   '<header class="site-header"><a class="brand" href="'+home+'" aria-label="Chauffeur home"><img class="brand-mark" src="/media/brand/logo_brand.webp" alt="" width="38" height="38"><span class="brand-lockup"><span class="brand-wordmark">CHAUFFEUR</span><small class="brand-byline">Team of Premium Chauffeur Service</small></span></a>'+
   '<nav class="desktop-nav" aria-label="Main navigation"><a href="#initial-fleet">'+(ko?'차량 안내':'The collection')+'</a><a href="#initial-services">'+(ko?'서비스 안내':'Our services')+'</a><a href="#reservation">'+(ko?'예약하기':'Your journey')+'</a><a href="mailto:topcs2026@gmail.com">'+(ko?'문의하기':'Concierge')+' ↗</a></nav>'+
   '<div class="header-actions"><a class="language language-switcher" href="'+other+'" aria-label="'+(ko?'영어로 전환':'Switch to Korean')+'">'+globe+' '+lang.toUpperCase()+'</a><a class="icon-button mobile-menu-toggle" href="#initial-services" aria-label="'+(ko?'서비스 안내':'Explore services')+'">'+menu+'</a></div></header>'+
   '<main class="journey-scroll initial-journey-scroll" aria-label="Chauffeur experience"><section id="welcome" class="hero-track" aria-label="Welcome to Chauffeur"><div class="hero-stage"><div class="hero-backdrop" aria-hidden="true"><div class="hero-backdrop-track"><div class="hero-backdrop-slide"><img src="/media/hero/bg_005.png" alt="" fetchpriority="high" class="hero-backdrop-img"></div></div><div class="hero-backdrop-overlay"></div></div>'+
   '<div class="hero-heading"><h1>Premium<br /> Chauffeur Service</h1><p class="hero-subtitle">'+(ko?'비즈니스와 개인 일정에 맞춘':'A discreet, safe, and refined travel experience')+'<br class="hero-subtitle-break" /> '+(ko?'안전하고 품격 있는 의전 서비스.':'for business and personal occasions.')+'</p><a class="hero-book-link" href="#reservation"><span>'+ (ko?'예약하기':'Book Now')+'</span>'+arrow+'</a></div></div></section>'+
   '<section class="initial-search-overview" id="reservation"><h2>'+esc(title)+'</h2><p>'+esc(intro)+'</p><h3 id="initial-services">'+locale[lang].services+'</h3><ul>'+links+'</ul><h3 id="initial-fleet">'+locale[lang].fleet+'</h3><p>'+esc(vehicles.map(v=>v.name).join(' · '))+'</p><nav><a href="mailto:topcs2026@gmail.com">'+locale[lang].contact+'</a> · <a href="'+journal+'">Journal</a> · <a href="'+other+'" lang="'+(ko?'en':'ko')+'">'+locale[lang].language+'</a></nav></section></main></div></div>'
  let next=source.replace('<div id="root"></div>',fallback)
  // The English alias and root share the same canonical graph; Korean has its own page node.
  if(!next.includes('data-public-schema')&&next.includes('</head>')){
   const schema=homeSchema({url:domain+(lang==='ko'?'/ko/':'/'),lang,title,description:intro})
   next=next.replace('</head>',jsonLdScript(schema)+'</head>')
  }
  if(next!==source)writeFileSync(file,next)
 }
 const xml='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'+[...new Set(locations)].map(loc=>{
  const page=pages.find(p=>['en','ko'].some(l=>urlFor(p.slug,l)===loc))
  const path=new URL(loc).pathname
  const pair=page?[urlFor(page.slug,'en'),urlFor(page.slug,'ko')]:['/','/ko/'].includes(path)?[domain+'/',domain+'/ko/']:null
  const alternate=pair&&pair.every(u=>locations.includes(u))?'<xhtml:link rel="alternate" hreflang="en" href="'+esc(pair[0])+'"/><xhtml:link rel="alternate" hreflang="ko" href="'+esc(pair[1])+'"/><xhtml:link rel="alternate" hreflang="x-default" href="'+esc(page?pair[0]:domain+'/')+'"/>':''
  return '  <url><loc>'+esc(loc)+'</loc>'+alternate+'</url>'
 }).join('\n')+'\n</urlset>\n'
 writeFileSync(join(outDir,'sitemap.xml'),xml)
 let robots='User-agent: *\nDisallow: /api/\n\nSitemap: '+domain+'/sitemap.xml\n'
 try{robots=readFileSync(join(outDir,'robots.txt'),'utf8')}catch{}
 const journalSitemap='Sitemap: '+domain+'/journal/sitemap.xml'
 if(!robots.includes(journalSitemap))writeFileSync(join(outDir,'robots.txt'),robots.trimEnd()+'\n'+journalSitemap+'\n')
 return [...new Set(locations)]
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log('Search pages:',buildSearchPages().length,'sitemap URLs')
