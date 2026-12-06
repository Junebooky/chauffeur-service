"""Read-only mobile booking audit. All API calls are intercepted; no production booking or email."""
from pathlib import Path
import subprocess, json, time, urllib.request
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
BASE='http://127.0.0.1:4189'
PLACES=json.loads((ROOT/'server/popular-places.json').read_text())
VEHICLES=json.loads((ROOT/'src/catalog.json').read_text())['vehicles']
def audit(browser, label, lang, legacy=False, width=390, height=844):
    page=browser.new_page(viewport={'width':width,'height':height},is_mobile=True,has_touch=True,locale='ko-KR' if lang=='ko' else 'en-US',timezone_id='Asia/Seoul',reduced_motion='reduce')
    errors=[]
    submitted=[]
    resolved=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    if legacy: page.add_init_script("Object.defineProperty(AbortSignal,'timeout',{value:undefined,configurable:true}); Object.defineProperty(Crypto.prototype,'randomUUID',{value:undefined,configurable:true}); Object.defineProperty(Object,'hasOwn',{value:undefined,configurable:true})")
    def route(r):
        req=r.request
        url=req.url
        if '/api/availability?' in url:
            from urllib.parse import urlparse,parse_qs
            q=parse_qs(urlparse(url).query)
            dates=q['dates'][0].split(',')
            times=q['times'][0].split(',')
            vehicles=[{'id':v['id'],'available':True} for v in VEHICLES]
            return r.fulfill(json={'bookingSubmissionReady':True,'usdRate':0.000749,'days':[{'date':d,'time':t,'vehicles':vehicles} for d,t in zip(dates,times)]})
        if '/api/places/' in url:
            body=req.post_data_json or {}
            def localized(p):
                name=p['nameKo'] if lang=='ko' else p['name']
                address=p['addressKo'] if lang=='ko' else p['address']
                return {'id':p['id'],'name':name,'address':address,'displayAddress':address,'latitude':p['latitude'],'longitude':p['longitude'],'source':'popular'}
            if url.endswith('/resolve'):
                resolved.append(body['id'])
                return r.fulfill(json=localized(next(p for p in PLACES if p['id']==body['id'])))
            # Simulate complete Places search failure, including HTML proxy errors.
            return r.fulfill(status=503,content_type='text/html',body='Service unavailable')
        if url.endswith('/api/reservations'):
            body=req.post_data_json
            submitted.append(body)
            price=220000+sum({'nameSign':50000,'englishDriver':100000}.get(o,0) for o in body['options'])
            days=[dict(d,total=price) for d in body['journeys']]
            return r.fulfill(status=201,json={'reference':'CH-AUDIT-ONLY','status':'pending','total':price*len(days),'quoteRequired':False,'journeys':days,**{k:body[k] for k in ['date','time','vehicle','service']}})
        return r.fulfill(json={'rate':0.000749,'results':[]})
    page.route('**/api/**',route)
    def check_layout(stage):
        close=page.locator('.booking-glass-close')
        expect(close).to_be_visible()
        close.scroll_into_view_if_needed()
        assert close.evaluate("""el => {
          const a=el.getBoundingClientRect();
          const b=el.nextElementSibling.getBoundingClientRect();
          return a.width>=44 && a.height>=44 && a.bottom<=b.top+1 &&
            a.left>=-1 && a.right<=innerWidth+1;
        }"""), 'Close overlaps booking content: '+stage
        assert page.locator('.booking-panel').evaluate("el => el.scrollWidth<=el.clientWidth+2"), 'Booking panel horizontal overflow: '+stage
        actions=page.locator('.booking-outer-buttons')
        if stage in ('vehicle','details'):
            actions.scroll_into_view_if_needed()
            assert actions.evaluate("""el => {
              const back=el.querySelector('.booking-back-btn'), next=el.querySelector('button[type=submit]');
              if(!back || !next)return false;
              const a=back.getBoundingClientRect(),b=next.getBoundingClientRect();
              return Math.abs(a.top-b.top)<=1 && Math.abs(a.bottom-b.bottom)<=1 &&
                a.right+5<=b.left && a.height>=44 && b.height>=44 &&
                a.left>=-1 && b.right<=innerWidth+1 &&
                back.scrollWidth<=back.clientWidth+2 && next.scrollWidth<=next.clientWidth+2;
            }"""), 'Mobile action buttons not in one accessible row: '+stage

    try:
        page.goto(BASE+'/'+lang+'/',wait_until='domcontentloaded')
        expect(page.locator('[data-search-fallback]')).to_have_count(0)
        root=page.locator('.journey-scroll')
        expect(root).to_have_css('scroll-snap-type','y mandatory')
        expect(root).to_have_css('scroll-padding-top','0px')
        # Native scrolling should settle at the next chapter, not mid-page.
        root.evaluate("el => el.scrollTo({top: el.querySelector('#collection').offsetTop - 20, behavior: 'instant'})")
        page.wait_for_function("""() => {const r=document.querySelector('.journey-scroll');return Math.abs(r.scrollTop-r.querySelector('#collection').offsetTop)<3}""")
        root.evaluate("el => el.scrollTo({top:0,behavior:'instant'})")
        page.wait_for_function("() => document.querySelector('.journey-scroll').scrollTop < 3")
        page.locator('.hero-book-link').tap()
        page.locator('.booking-glass-trigger').tap()
        expect(page.locator('.booking-panel')).to_be_visible()
        expect(root).to_have_css('scroll-snap-type','none')
        check_layout('schedule')
        next_month=page.locator('.calendar-heading button').last
        month=page.locator('.calendar-heading').inner_text()
        next_month.tap()
        assert page.locator('.calendar-heading').inner_text()!=month
        page.locator('.calendar-heading button').first.tap()
        expect(page.locator('.calendar-heading')).to_have_text(month)
        print(label,'opened booking',flush=True)
        pickup=page.locator('input[name="pickup"]')
        pickup.tap()
        first=page.get_by_role('option').filter(has_text=PLACES[0]['nameKo' if lang=='ko' else 'name']).first
        expect(first).to_be_visible()
        expect(page.locator('.address-sheet-dialog')).to_be_visible()
        search=page.locator('.address-sheet-search input')
        search.tap()
        search.fill('인천' if lang=='ko' else 'incheon')
        expect(page.get_by_role('option').filter(has_text=PLACES[1]['nameKo' if lang=='ko' else 'name']).first).to_be_visible()
        expect(first).to_be_visible()
        expect(page.locator('.address-retry')).to_be_visible()
        first.tap()
        expect(page.locator('.address-sheet-dialog')).to_have_count(0)
        expect(page.locator('.address-help.resolved')).to_have_count(1)
        dest=page.locator('input[name="destination"]')
        dest.tap()
        page.get_by_role('option').filter(has_text=PLACES[5]['nameKo' if lang=='ko' else 'name']).first.tap()
        expect(page.locator('.address-help.resolved')).to_have_count(2)
        print(label,'both locations confirmed',flush=True)
        cta=page.locator('.booking-outer-buttons button[type="submit"]')
        cta.tap()
        expect(page.locator('.fleet-selector')).to_be_visible()
        check_layout('vehicle')
        stage=page.locator('.fleet-stage.is-single-vehicle')
        expect(stage.locator('.fleet-car')).to_have_count(1)
        expect(stage.locator('.fleet-car')).to_have_attribute('aria-pressed','true')
        expect(stage.locator('.fleet-car img')).to_have_attribute('alt','Staria Limousine')
        page.get_by_role('button',name='Next vehicle').tap()
        expect(stage.locator('.fleet-car')).to_have_count(1)
        page.get_by_role('button',name='Previous vehicle').tap()
        expect(stage.locator('.fleet-car img')).to_have_attribute('alt','Staria Limousine')
        overtime=page.locator('#booking-vehicle-overtime-trigger')
        rates=page.locator('#booking-vehicle-overtime-panel')
        expect(overtime).to_have_attribute('aria-expanded','false')
        overtime.tap()
        expect(rates).to_be_visible()
        page.get_by_role('button',name='Select Genesis G90L (03)').tap()
        expect(rates.locator('[data-rate-tier="premium"]')).to_have_count(3)
        expect(stage.locator('.fleet-car')).to_have_count(1)
        expect(stage.locator('.fleet-car img')).to_have_attribute('alt','Genesis G90L')
        expect(rates.locator('thead th').last).to_have_text('G90L')
        expect(page.locator('[data-service-vehicle="g90"]')).to_contain_text('400,000')
        expect(page.locator('.summary-lines')).not_to_contain_text('Vehicle Upgrade')
        expect(rates.locator('[data-rate-tier="standard"]')).to_have_count(0)
        expect(rates.locator('tbody tr').first).to_contain_text('70,000')
        expect(rates.locator('tbody tr').last).to_contain_text('100,000')
        page.get_by_role('button',name='Select Staria Limousine (01)').tap()
        expect(rates.locator('[data-rate-tier="standard"]')).to_have_count(3)
        expect(stage.locator('.fleet-car')).to_have_count(1)
        expect(rates.locator('thead th').last).to_have_text('스타리아' if lang=='ko' else 'Staria')
        expect(page.locator('[data-service-vehicle="staria"]')).to_contain_text('220,000')
        expect(rates.locator('tbody tr').first).to_contain_text('50,000')
        expect(rates.locator('tbody tr').last).to_contain_text('80,000')
        expect(rates).to_contain_text('125 km')
        assert rates.evaluate("el => el.scrollWidth <= el.clientWidth+2"), 'Vehicle rate table overflow'
        overtime.tap()
        expect(rates).to_be_hidden()
        sign=page.get_by_role('switch').filter(has_text='피켓 서비스' if lang=='ko' else 'Picket Service')
        driver=page.get_by_role('switch').filter(has_text='영어 가능 의전기사' if lang=='ko' else 'English-Speaking Chauffeur')
        expect(sign).to_have_attribute('aria-checked','false')
        sign.tap()
        expect(sign).to_have_attribute('aria-checked','true')
        driver.tap()
        expect(driver).to_have_attribute('aria-checked','true')
        sign.tap()
        expect(sign).to_have_attribute('aria-checked','false')
        sign.tap()
        cta.tap()
        expect(page.locator('input[name="name"]')).to_be_visible()
        check_layout('details')
        summary_rates=page.locator('#booking-details-overtime-panel')
        summary_trigger=page.locator('#booking-details-overtime-trigger')
        expect(summary_rates).to_be_hidden()
        summary_trigger.tap()
        expect(summary_rates).to_be_visible()
        expect(summary_rates.locator('[data-rate-tier="standard"]')).to_have_count(3)
        expect(summary_rates.locator('[data-rate-tier="premium"]')).to_have_count(0)
        expect(summary_rates).to_contain_text('500')
        assert summary_rates.evaluate("el => el.scrollWidth<=el.clientWidth+2"), 'Details rate table overflow'
        summary_trigger.tap()
        expect(summary_rates).to_be_hidden()
        expect(page.locator('label.consent')).to_contain_text('초과시간 및 주행거리 요금' if lang=='ko' else 'overtime and excess mileage charges may apply')
        page.locator('input[name="name"]').fill('Mobile Audit')
        page.locator('input[name="email"]').fill('audit@example.invalid')
        page.locator('input[name="phone"]').fill('+82 10 1234 5678')
        page.locator('input[name="consent"]').check()
        expect(cta).to_be_enabled()
        cta.tap()
        expect(page.locator('.booking-confirmation-reference')).to_contain_text('CH-AUDIT-ONLY')
        assert len(submitted)==1 and submitted[0]['consent'] is True
        assert submitted[0]['additionalPricingVersion']=='overtime-v1'
        assert set(submitted[0]['options'])=={'nameSign','englishDriver'}
        expect(page.locator('.booking-confirmation-stats')).to_contain_text('370,000')
        assert len(resolved)==0, 'Curated selection must not depend on Places resolve API'
        assert not errors,errors
        print(label,'PASS complete mobile touch booking including mocked POST and confirmation',flush=True)
    finally:
        page.close()
server=subprocess.Popen(['node','node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4189','--strictPort'],cwd=ROOT)
try:
    for _ in range(100):
        try:
            with urllib.request.urlopen(BASE+'/en/',timeout=1) as r:
                if r.status==200:break
        except OSError: time.sleep(.1)
    else: raise RuntimeError('Preview did not start')
    with sync_playwright() as p:
        for engine in [p.chromium,p.webkit]:
            browser=engine.launch()
            try:
                for lang in ['en','ko']:audit(browser,engine.name+' '+lang,lang)
                audit(browser,engine.name+' legacy API simulation EN','en',True)
                audit(browser,engine.name+' legacy API simulation KO','ko',True)
                audit(browser,engine.name+' compact EN 360','en',False,360,800)
                audit(browser,engine.name+' compact KO 360','ko',False,360,800)
            finally:browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
