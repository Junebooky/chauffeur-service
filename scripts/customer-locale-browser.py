"""Customer locale smoke and responsive layout checks against the built Vite app.
Run after npm run build: python scripts/customer-locale-browser.py
No production API or reservation write is used.
"""
from pathlib import Path
import subprocess
import json
import time
import urllib.request
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'test-results' / 'customer-locale'
OUT.mkdir(parents=True, exist_ok=True)
BASE = 'http://127.0.0.1:4188'
POPULAR = json.loads((ROOT / 'server' / 'popular-places.json').read_text())
def api_route(route):
    url = route.request.url
    if '/api/places/' in url:
        body = route.request.post_data_json or {}
        ko = body.get('locale') == 'ko'
        def localized(place):
            name = place['nameKo'] if ko else place['name']
            address = place['addressKo'] if ko else place['address']
            return {'id':place['id'],'name':name,'address':address,'displayAddress':address,'latitude':place['latitude'],'longitude':place['longitude'],'source':'popular'}
        if url.endswith('/resolve'):
            return route.fulfill(json=localized(next(p for p in POPULAR if p['id']==body['id'])))
        return route.fulfill(json={'mode':'popular','results':[localized(p) for p in POPULAR[:6]],'notice':None})
    return route.fulfill(json={'rate':0.000749,'country':None,'results':[]})
def check_controls(page):
    # Only visible text in the booking panel; carousel and scroll containers may intentionally extend offscreen.
    problems = page.locator('.booking-stepper-label, .booking-time-heading, .address-field > label, .booking-outer-buttons button').evaluate_all("""nodes => nodes.filter(el => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && (el.scrollWidth > el.clientWidth + 2 || r.left < -2 || r.right > innerWidth + 2);
    }).map(el => el.textContent.trim())""")
    assert not problems, f'Overflow in booking controls: {problems}'
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 2"), 'Horizontal page overflow'

def switch_locale(page):
    button = page.locator('.language-switcher')
    if button.is_visible():
        button.click()
    else:
        page.locator('.mobile-menu-toggle').click()
        page.locator('.mobile-language-switch').click()

def check_pricing_window(page, width, locale):
    nav = page.locator('.desktop-nav button').nth(1)
    if nav.is_visible():
        nav.click()
    else:
        page.locator('.mobile-menu-toggle').click()
        page.locator('#mobile-nav button').nth(2).click()
    cards = page.locator('#services .pricing-carousel-track article')
    if width < 1024:
        expect(cards.nth(0).locator('.pricing-matrix')).to_be_visible()
        title = cards.nth(0).locator('.pricing-mobile-art .chauffeur-display-heading')
        expect(title).to_be_visible()
        assert title.evaluate("el => getComputedStyle(el).fontFamily.includes('Pretendard') && Number(getComputedStyle(el).fontWeight)<=200"), 'Mobile card title must use shared light sans typography'
        expect(page.locator('.pricing-carousel-markers')).to_be_visible()
        page.wait_for_function("""() => {const section=document.querySelector('#services');return Math.abs(section.getBoundingClientRect().top)<3}""")
        assert page.locator('#pricing-overtime-trigger').evaluate("el => { const r=el.getBoundingClientRect(); return r.top>=0 && r.bottom<=innerHeight+2 }"), 'Overtime trigger not in initial pricing viewport'
        assert page.locator('.pricing-carousel-markers').evaluate("el => { const r=el.getBoundingClientRect(); return r.top>=0 && r.bottom<=innerHeight+2 }"), 'Carousel controls not in initial pricing viewport'
    else:
        expect(page.locator('.pricing-matrix')).to_have_count(0)
    for index, duration in enumerate([3,9]):
        card = cards.nth(index)
        window = card.locator('.pricing-service-window')
        if width >= 1024:
            card.hover()
        else:
            page.locator('.pricing-carousel-marker').nth(index).click()
        expect(window).to_be_visible()
        expect(window).to_have_text('(오전 9시 – 오후 6시)' if locale == 'ko' else '(9 AM – 6 PM)')
        expect(card.locator('strong.tabular-nums')).to_have_count(4)
        if width < 1024:
            assert card.locator('.pricing-matrix').evaluate("el => el.scrollWidth <= el.clientWidth+2"), 'Mobile price matrix overflows'
            for price in (['200,000','220,000','350,000','400,000'] if index == 0 else ['430,000','480,000','800,000','900,000']):
                expect(card.locator('.pricing-matrix')).to_contain_text(price)
        expect(window.locator('..')).to_contain_text(f'{duration}시간' if locale == 'ko' else f'{duration} HOURS')
        assert window.evaluate("el => el.getBoundingClientRect().right <= el.parentElement.getBoundingClientRect().right + 2"), 'Service time label overflow'
    expect(cards.nth(2).locator('.pricing-service-window')).to_have_count(0)
    page.screenshot(path=str(OUT/f'{width}-{locale}-pricing-window.png'))
    trigger = page.locator('#pricing-overtime-trigger')
    panel = page.locator('#pricing-overtime-panel')
    expect(trigger).to_have_attribute('aria-expanded','false')
    expect(panel).to_be_hidden()
    expect(trigger).to_contain_text('초과시간 및 거리 요금' if locale == 'ko' else 'Overtime & Mileage Rates')
    trigger.click()
    expect(trigger).to_have_attribute('aria-expanded','true')
    expect(panel).to_be_visible()
    expect(panel.locator('tbody tr')).to_have_count(3)
    for index, (time_band, standard, premium) in enumerate([('06:00–09:00','50,000','70,000'),('18:00–22:00','50,000','70,000'),('22:00–06:00','80,000','100,000')]):
        row = panel.locator('tbody tr').nth(index)
        expect(row).to_contain_text(time_band)
        expect(row.locator('td').nth(0)).to_contain_text(standard)
        expect(row.locator('td').nth(1)).to_contain_text(premium)
    expect(panel).to_contain_text('125 km')
    expect(panel).to_contain_text('500')
    assert panel.evaluate("el => { const r=el.getBoundingClientRect(); return r.left>=-2 && r.right<=innerWidth+2 && el.scrollWidth<=el.clientWidth+2 }"), 'Overtime panel horizontal overflow'
    page.wait_for_function("""() => {const el=document.querySelector('#pricing-overtime-panel');const r=el.getBoundingClientRect();return r.top>=0 && r.bottom<=innerHeight+3} """)
    if width < 1024:
        assert panel.evaluate("el => !!el.closest('#services .pricing-overtime')"), 'Rates must expand inside pricing section'
        assert trigger.evaluate("el => getComputedStyle(el).outlineStyle==='none' && getComputedStyle(el.parentElement).borderLeftWidth==='0px' && getComputedStyle(el.parentElement).backgroundColor==='rgba(0, 0, 0, 0)'"), 'Mobile rate disclosure has a box or focus outline'
        expect(trigger.locator('.rate-disclosure-description')).to_be_hidden()
        assert panel.evaluate("el => el.getBoundingClientRect().top >= document.querySelector('#pricing-overtime-trigger').getBoundingClientRect().bottom-2"), 'Inline panel must follow trigger'
    page.screenshot(path=str(OUT/f'{width}-{locale}-overtime-expanded.png'))
    expect(page.locator('.pricing-overtime-sheet')).to_have_count(0)
    trigger.click()
    expect(panel).to_be_hidden()
    expect(trigger).to_have_attribute('aria-expanded','false')

def open_booking(page):
    nav = page.locator('.desktop-nav button').nth(2)
    if nav.is_visible():
        nav.click()
    else:
        page.locator('.mobile-menu-toggle').click()
        page.locator('#mobile-nav button').nth(3).click()
    page.locator('.booking-glass-trigger').click()
    expect(page.locator('.booking-panel')).to_be_visible()

server = subprocess.Popen(['node', 'node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4188', '--strictPort'], cwd=ROOT)
try:
    for _ in range(100):
        try:
            with urllib.request.urlopen(BASE + '/en/', timeout=1) as r:
                if r.status == 200: break
        except OSError: time.sleep(.1)
    else: raise RuntimeError('Preview server not ready')
    with sync_playwright() as p:
        browser = p.chromium.launch(args=['--no-sandbox'])
        # Block JS to inspect the real initial HTML, not a fast React render.
        for width, height in [(1440,900),(390,844),(360,800)]:
            for lang in ['en','ko']:
                page = browser.new_page(viewport={'width':width,'height':height}, java_script_enabled=False, is_mobile=width<500, has_touch=width<500)
                page.goto(BASE+'/'+lang+'/', wait_until='load')
                expect(page.locator('[data-search-fallback] .hero-heading h1')).to_have_text('Premium Chauffeur Service')
                expect(page.locator('[data-search-fallback] .hero-backdrop-img')).to_be_visible()
                hero = page.locator('[data-search-fallback] .hero-stage').bounding_box()
                overview = page.locator('.initial-search-overview').bounding_box()
                assert hero and hero['height'] >= height-2, 'First paint hero is shorter than viewport'
                assert overview and overview['y'] >= hero['y']+hero['height']-2, 'SEO overview leaks into first viewport'
                expect(page.locator('.initial-search-overview a[href*="/services/"]').first).to_be_attached()
                page.screenshot(path=str(OUT/f'{width}-{lang}-initial-hero.png'))
                page.close()
        # Korean browsers and previous Korean selections must not change root.
        for width, height in [(1440,900),(390,844)]:
            page = browser.new_page(viewport={'width':width,'height':height}, locale='ko-KR', timezone_id='Asia/Seoul', reduced_motion='reduce', is_mobile=width<500, has_touch=width<500)
            page.route('**/api/**', api_route)
            page.add_init_script("localStorage.setItem('chauffeur.locale', 'ko')")
            requests = []
            page.on('request', lambda req: requests.append(req.url))
            page.goto(BASE+'/?utm_source=locale-test', wait_until='domcontentloaded')
            expect(page.locator('html')).to_have_attribute('lang','en')
            expect(page).to_have_title('JP Chauffeur Korea | Private Chauffeur Service in Seoul')
            expect(page).to_have_url(BASE+'/en/?utm_source=locale-test')
            expect(page.locator('[data-search-fallback]')).to_have_count(0)
            expect(page.locator('.hero-book-link')).to_contain_text('Book Now')
            assert not any('/api/locale' in url for url in requests), requests
            page.goto(BASE+'/ko/', wait_until='domcontentloaded')
            expect(page.locator('html')).to_have_attribute('lang','ko')
            expect(page.locator('[data-search-fallback]')).to_have_count(0)
            expect(page.locator('.hero-book-link')).to_contain_text('예약하기')
            check_pricing_window(page, width, 'ko')
            page.reload(wait_until='domcontentloaded')
            expect(page.locator('html')).to_have_attribute('lang','ko')
            page.goto(BASE+'/', wait_until='domcontentloaded')
            expect(page.locator('html')).to_have_attribute('lang','en')
            expect(page).to_have_url(BASE+'/en/')
            page.close()
            print(f'PASS {width}x{height}: English root in Korean browser; explicit Korean URL', flush=True)
        for width, height in [(1440,900),(1024,768),(390,844),(360,800)]:
            page = browser.new_page(viewport={'width':width,'height':height}, locale='en-US', reduced_motion='reduce', is_mobile=width<500, has_touch=width<500)
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.route('**/api/**', api_route)
            page.goto(BASE+'/en/', wait_until='domcontentloaded')
            expect(page).to_have_title('JP Chauffeur Korea | Private Chauffeur Service in Seoul')
            expect(page.locator('html')).to_have_attribute('lang','en')
            expect(page.locator('[data-search-fallback]')).to_have_count(0)
            expect(page.locator('.hero-heading h1')).to_contain_text('Chauffeur Service')
            expect(page.locator('.hero-book-link')).to_contain_text('Book Now')
            subtitle = page.locator('.hero-subtitle')
            expect(subtitle).to_have_text('A discreet, safe, and refined travel experience for business and personal occasions.')
            if width <= 520:
                assert 'experience for' in subtitle.inner_text(), 'Mobile subtitle missing word spacing'
            else:
                assert subtitle.locator('.hero-subtitle-break').evaluate("(el) => getComputedStyle(el).display !== 'none'"), 'Desktop subtitle line break missing'
            page.screenshot(path=str(OUT/f'{width}-en-hero.png'))
            check_pricing_window(page, width, 'en')
            open_booking(page)
            pickup = page.locator('input[name="pickup"]')
            expect(pickup).to_be_visible()
            if width < 500:
                pickup.tap()
                page.locator('.address-sheet-search input').fill('Incheon Airport')
                page.get_by_role('option', name='Incheon Airport — Terminal 1', exact=False).click()
            else:
                pickup.fill('Incheon Airport')
            expect(page.locator('.booking-stepper-label').nth(1)).to_have_text('Vehicle')
            check_controls(page)
            page.screenshot(path=str(OUT/f'{width}-en-booking.png'))
            switch_locale(page)
            expect(page.locator('html')).to_have_attribute('lang','ko')
            expect(page).to_have_title('JP Chauffeur Korea | 프리미엄 의전 차량 서비스')
            expect(page.locator('.booking-stepper-label').nth(1)).to_have_text('차량 선택')
            expect(pickup).to_have_value(('인천국제공항 제1여객터미널' if page.locator('html').get_attribute('lang') == 'ko' else 'Incheon Airport — Terminal 1') if width < 500 else 'Incheon Airport')
            expect(pickup).to_have_attribute('placeholder','승차 장소를 입력하세요')
            assert '/ko/' in page.url
            check_controls(page)
            page.screenshot(path=str(OUT/f'{width}-ko-booking.png'))
            switch_locale(page)
            expect(page.locator('html')).to_have_attribute('lang','en')
            expect(pickup).to_have_value(('인천국제공항 제1여객터미널' if page.locator('html').get_attribute('lang') == 'ko' else 'Incheon Airport — Terminal 1') if width < 500 else 'Incheon Airport')
            check_controls(page)
            assert not errors, errors
            if width < 500:
                pickup.tap()
                expect(page.get_by_role('option', name='Incheon Airport — Terminal 1', exact=False)).to_be_visible()
                page.locator('.address-sheet-title button').click()
                switch_locale(page)
                pickup.tap()
            else:
                pickup.fill('')
                pickup.click()
                expect(page.get_by_role('option', name='Incheon Airport — Terminal 1', exact=False)).to_be_visible()
                switch_locale(page)
                pickup.click()
            option = page.get_by_role('option', name='인천국제공항 제1여객터미널', exact=False)
            expect(option).to_be_visible()
            expect(option).to_contain_text('인천광역시 중구 공항로 272')
            assert page.locator('.address-popup').evaluate("(el) => { const r=el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth+2 && el.scrollWidth <= el.clientWidth+2 }")
            page.screenshot(path=str(OUT/f'{width}-ko-popular-places.png'))
            option.click()
            expect(pickup).to_have_value('인천국제공항 제1여객터미널')
            expect(page.locator('.address-help.resolved').first).to_contain_text('인천광역시 중구 공항로 272')
            switch_locale(page)
            expect(pickup).to_have_value('Incheon Airport — Terminal 1')
            switch_locale(page)
            expect(pickup).to_have_value('인천국제공항 제1여객터미널')
            page.close()
            print(f'PASS {width}x{height}: EN/KO, booking state and visible controls', flush=True)
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
